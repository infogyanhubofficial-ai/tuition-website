-- Certificate numbers are reserved here. Public/student records appear only after verification.
begin;
set local lock_timeout = '4s';
set local statement_timeout = '30s';

create table public.certificate_jobs (
  id uuid primary key,
  kind text not null check (kind in ('issue','regenerate')),
  fingerprint text not null,
  worker_key uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  touched_at timestamptz not null default now()
);
create unique index certificate_issuance_once on public.certificate_jobs(fingerprint) where kind='issue';
create index certificate_jobs_recent on public.certificate_jobs(touched_at desc, id);

create table public.certificate_job_items (
  job_id uuid not null references public.certificate_jobs(id),
  position integer not null,
  code text not null,
  target_id integer,
  snapshot jsonb not null,
  state text not null default 'queued' check (state in ('queued','running','done','failed')),
  attempts integer not null default 0,
  retries integer not null default 0,
  available_at timestamptz not null default now(),
  lease uuid,
  reason text,
  result_id integer,
  primary key (job_id,position),
  unique (job_id,code)
);
create unique index certificate_number_reserved on public.certificate_job_items(lower(code))
  where target_id is null;
create unique index certificate_replacement_in_progress on public.certificate_job_items(target_id)
  where target_id is not null and state in ('queued','running');
create index certificate_items_pending on public.certificate_job_items(job_id,available_at,position)
  where state in ('queued','running');
create index certificate_items_leased on public.certificate_job_items(available_at) where state='running';
alter table public.certificate_jobs enable row level security;
alter table public.certificate_job_items enable row level security;
revoke all on public.certificate_jobs, public.certificate_job_items from public, anon, authenticated, service_role;
grant select on public.certificate_jobs, public.certificate_job_items to service_role;

-- The exact same normalized roster recovers its existing job, even across tabs.
-- Serialize only reservation, never image generation or storage requests.
create function public.start_certificate_job(p_id uuid, p_kind text, p_rows jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  fingerprint_in text;
  prior public.certificate_jobs;
  n integer := jsonb_array_length(p_rows);
begin
  if n is null or n=0 or p_kind not in ('issue','regenerate') then raise exception 'Invalid batch'; end if;
  select encode(sha256(convert_to(jsonb_agg(x order by x)::text,'UTF8')),'hex')
    into fingerprint_in from jsonb_array_elements(p_rows) x;
  perform pg_advisory_xact_lock(394011,1);
  select * into prior from public.certificate_jobs where id=p_id;
  if found then
    if prior.kind<>p_kind or prior.fingerprint<>fingerprint_in then raise exception 'Request changed'; end if;
    return prior.id;
  end if;
  if p_kind='issue' then
    select * into prior from public.certificate_jobs where kind='issue' and fingerprint=fingerprint_in;
    if found then return prior.id; end if;
  end if;
  insert into public.certificate_jobs(id,kind,fingerprint) values(p_id,p_kind,fingerprint_in);
  if p_kind='regenerate' then
    insert into public.certificate_job_items(job_id,position,code,target_id,snapshot)
      select p_id,x.ordinality,c.certificate_code,c.id,to_jsonb(c)
      from jsonb_array_elements_text(p_rows) with ordinality x
      join public.certificates c on c.id=x.value::integer and c.deleted is false;
  else
    with roster as materialized (
      select x.ordinality as pos,x.value as student,
        regexp_replace(upper(btrim(s.course_code)),'[^A-Z0-9-]','','g') || '-' ||
        to_char((x.value->>'issue_date')::date,'YYYY') || '-' as prefix
      from jsonb_array_elements(p_rows) with ordinality x
      join public.syllabi_v2 s on s.id=(x.value->>'syllabus_id')::integer
      -- Registrars can issue credentials for past courses as before.
      where s.course_code ~ '[A-Za-z0-9]' and length(btrim(x.value->>'name'))>0
        and length(btrim(x.value->>'email'))>0
    ), previous as (
      select upper(certificate_code) as code from public.certificates
      union all select upper(i.code) from public.certificate_job_items i where target_id is null
    ), counters as (
      select p.prefix,coalesce(max(substring(split_part(v.code,'-',-1) from '^[0-9]+')::bigint),0) as last_no
      from (select distinct prefix from roster) p
      left join previous v on starts_with(v.code,p.prefix)
      group by p.prefix
    ), numbered as (
      select pos,student,prefix,(last_no+row_number() over(partition by prefix order by pos))::text as seq
      from roster join counters using(prefix)
    )
    insert into public.certificate_job_items(job_id,position,code,snapshot)
      select p_id,pos,prefix || lpad(seq,greatest(3,length(seq)),'0'),student from numbered;
  end if;
  if (select count(*) from public.certificate_job_items where job_id=p_id)<>n then
    raise exception 'Missing certificate or invalid course';
  end if;
  return p_id;
end $$;

-- A worker holds one short lease. An expired attempt can never publish over its successor.
create function public.claim_certificate_item(p_job uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.certificate_job_items;
begin
  perform pg_advisory_xact_lock(394011,2);
  update public.certificate_job_items set state='failed',lease=null,reason='Worker stopped before verification. Retry this item.'
    where job_id=p_job and state='running' and available_at<=now() and retries>=4;
  if (select count(*) from public.certificate_job_items where state='running' and available_at>now())>=2 then
    return null;
  end if;
  select * into i from public.certificate_job_items
    where job_id=p_job and state in ('queued','running') and available_at<=now()
    order by available_at,position limit 1 for update skip locked;
  if not found then return null; end if;
  update public.certificate_job_items set state='running',lease=gen_random_uuid(),
    attempts=attempts+1,retries=retries+1,available_at=now()+interval '100 seconds',reason=null
    where job_id=p_job and position=i.position returning * into i;
  update public.certificate_jobs set touched_at=now() where id=p_job;
  return to_jsonb(i);
end $$;

create function public.finish_certificate_item(p_job uuid,p_position int,p_lease uuid,p_problem text default null,p_permanent boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare i public.certificate_job_items; object_key text; c public.certificates; published_id int;
begin
  select * into i from public.certificate_job_items
    where job_id=p_job and position=p_position and lease=p_lease and state='running' and available_at>now()
    for update;
  if not found then return false; end if;
  if p_problem is not null then
    update public.certificate_job_items set
      state=case when retries>=4 or p_permanent then 'failed' else 'queued' end,
      reason=left(p_problem,200),lease=null,available_at=now()+make_interval(secs=>power(2,i.retries))
      where job_id=p_job and position=p_position;
  else
    -- Derive the object name from this exact claim. Never accept a caller-provided path.
    object_key:='generated/jobs/'||p_job||'/'||p_position||'-'||p_lease||'.jpg';
    if not exists (select 1 from storage.objects where bucket_id='certificates' and name=object_key) then
      raise exception 'Storage object missing';
    end if;
    if i.target_id is null then
      insert into public.certificates(name,email,syllabus_id,issue_date,certificate_code,certificate_image,updated_at)
        values(i.snapshot->>'name',i.snapshot->>'email',(i.snapshot->>'syllabus_id')::int,
               (i.snapshot->>'issue_date')::date,i.code,object_key,now()) returning id into published_id;
    else
      select * into c from public.certificates where id=i.target_id for update;
      if not found or to_jsonb(c) is distinct from i.snapshot then
        update public.certificate_job_items set state='failed',lease=null,
          reason='Certificate changed. Check the current record and start a new regeneration.'
          where job_id=p_job and position=p_position;
        update public.certificate_jobs set touched_at=now() where id=p_job;
        return false;
      end if;
      update public.certificates set certificate_image=object_key where id=i.target_id
        returning id into published_id;
    end if;
    update public.certificate_job_items set state='done',lease=null,result_id=published_id,reason=null
      where job_id=p_job and position=p_position;
  end if;
  update public.certificate_jobs set touched_at=now() where id=p_job;
  return true;
end $$;

create function public.retry_certificate_items(p_job uuid,p_position int default null)
returns int language plpgsql security definer set search_path='' as $$
declare n int;
begin
  update public.certificate_job_items set state='queued',retries=0,available_at=now(),reason=null
    where job_id=p_job and state='failed' and (p_position is null or position=p_position);
  get diagnostics n=row_count;
  if n>0 then update public.certificate_jobs set touched_at=now() where id=p_job; end if;
  return n;
end $$;

create function public.certificate_job_progress(p_job uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id',j.id,'kind',j.kind,'created',j.created_at,'touched',j.touched_at,
    'total',count(*),'done',count(*) filter(where i.state='done'),
    'failed',count(*) filter(where i.state='failed'),
    'running',count(*) filter(where i.state='running' and i.available_at>now()),
    'remaining',count(*) filter(where i.state in ('queued','running')),
    'next',min(i.available_at) filter(where i.state in ('queued','running')),
    'retries',sum(greatest(i.attempts-1,0)))
  from public.certificate_jobs j join public.certificate_job_items i on i.job_id=j.id
  where j.id=p_job group by j.id;
$$;

do $$
declare fn regprocedure;
begin
  foreach fn in array array[
    'public.start_certificate_job(uuid,text,jsonb)'::regprocedure,
    'public.claim_certificate_item(uuid)'::regprocedure,
    'public.finish_certificate_item(uuid,integer,uuid,text,boolean)'::regprocedure,
    'public.retry_certificate_items(uuid,integer)'::regprocedure,
    'public.certificate_job_progress(uuid)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated',fn);
    execute format('grant execute on function %s to service_role',fn);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
