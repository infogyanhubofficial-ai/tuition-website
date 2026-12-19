begin;
set local lock_timeout = '6s';

alter table public.crm_leads
  add column reimported_at timestamptz,
  add column effective_import_at timestamptz generated always as (coalesce(reimported_at,created_at)) stored;

create index crm_recent_active_040 on public.crm_leads(effective_import_at desc,id desc) where deleted_at is null;

-- Mirror normalizePhone, including domestic landlines. Never guess partial numbers.
create function public.crm_phone_040(raw text) returns text
language plpgsql immutable strict parallel safe set search_path = '' as $$
declare n text := translate(btrim(raw),'०१२३४५६७८९','0123456789');
begin
  if n !~ '^\+?[0-9()[:space:].-]+$' then return null; end if;
  n := regexp_replace(n,'[()[:space:].-]','','g');
  if n ~ '^(\+977|00977)' then n := regexp_replace(n,'^(\+977|00977)','');
  elsif n like '977%' and length(n)>10 then n := substr(n,4);
  end if;
  if n ~ '^(9[678][0-9]{8}|0[1-9][0-9]{7})$' then return n; end if;
  return null;
end $$;
create index crm_identity_040 on public.crm_leads(course_id, public.crm_phone_040(phone_number));

create function public.import_crm_040(p_course integer,p_phones text[],p_preview boolean)
returns table(phone text,result text)
language plpgsql security definer set search_path = '' as $$
declare
  matches bigint[];
  lead public.crm_leads%rowtype;
  stamp timestamptz;
begin
  if p_preview is null or cardinality(p_phones) not between 1 and 80 or
      not exists(select 1 from public.syllabi_v2 where id=p_course)
    then raise exception 'Invalid import'; end if;
  -- Keep a fixed lock order across overlapping chunks, including identities not yet present.
  for phone in select distinct public.crm_phone_040(x) from unnest(p_phones) x order by 1 loop
    begin
      if phone is null then result := 'invalid'; return next; continue; end if;
      if not p_preview then
        perform pg_advisory_xact_lock(p_course, hashtext(phone));
      end if;
      select array_agg(l.id) into matches from public.crm_leads l
      where l.course_id=p_course and public.crm_phone_040(l.phone_number)=phone;
      if matches is null then
        result := 'ready';
        if not p_preview then
          insert into public.crm_leads(course_id,phone_number,lead_status) values (p_course,phone,'new')
            on conflict do nothing;
          result := case when found then 'added' else 'protected' end;
        end if;
      elsif cardinality(matches)>1 then result := 'protected';
      else
        select * into lead from public.crm_leads l where l.id=matches[1]
          and l.course_id=p_course and public.crm_phone_040(l.phone_number)=phone for update;
        stamp := clock_timestamp();
        if not found or lead.deleted_at is not null or lead.effective_import_at is null
          or jsonb_typeof(lead.call_notes) <> 'array' then result := 'protected';
        elsif (stamp at time zone 'Asia/Kathmandu')::date -
          (lead.effective_import_at at time zone 'Asia/Kathmandu')::date <= 15 then result := 'recent';
        elsif p_preview then result := 'refresh';
        else
          update public.crm_leads set lead_status='new',reimported_at=stamp,
            call_notes=coalesce(call_notes,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
              'note','Received again through Add Numbers · '||
                to_char(stamp at time zone 'Asia/Kathmandu','YYYY-MM-DD HH24:MI')||' NPT',
              'created_at',stamp))
            where id=lead.id;
          result := 'refreshed';
        end if;
      end if;
    exception when others then result := 'failed';
    end;
    return next;
  end loop;
end $$;

-- No changes to order/payment/admission rows. Missing entries mean Pending, revision 0.
create table public.order_operations (
  order_id uuid primary key references public.orders_v2(id),
  state text not null check (state in ('pending','confirmed')),
  version bigint not null check (version > 0),
  history jsonb not null check (jsonb_array_length(history)=version)
);
alter table public.order_operations enable row level security;
revoke all on public.order_operations from public,anon,authenticated,service_role;
grant select on public.order_operations to service_role;

create function public.change_order_operation_040(p_id uuid,p_state text,p_version bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare current_row public.order_operations%rowtype;
begin
  perform 1 from public.orders_v2 where id=p_id and deleted=false for update;
  if not found then return null; end if;
  select * into current_row from public.order_operations where order_id=p_id;
  if p_version is distinct from coalesce(current_row.version,0) then return null; end if;
  if coalesce(current_row.state,'pending')=p_state then return p_version; end if;
  insert into public.order_operations(order_id,state,version,history)
    values(p_id,p_state,p_version+1,coalesce(current_row.history,'[]'::jsonb)||
      jsonb_build_array(jsonb_build_object('actor','Registrar','at',clock_timestamp(),
        'from',coalesce(current_row.state,'pending'),'to',p_state)))
    on conflict(order_id) do update set state=excluded.state,version=excluded.version,history=excluded.history;
  return p_version+1;
end $$;

-- Duplicate review intentionally uses the older permissive last-ten-digits rule.
create function public.review_digits_040(raw text) returns text
language sql immutable strict parallel safe set search_path = '' as $$
  select nullif(right(case when d like '977%' and length(d)>10 then substr(d,4) else d end,10),'')
  from (select regexp_replace(raw,'[^0-9]','','g') d) s
$$;
create index crm_review_active_040 on public.crm_leads(public.review_digits_040(phone_number)) where deleted_at is null;
create function public.crm_duplicates_040(p_page integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  with bookings as materialized (
    select public.review_digits_040(e.whatsapp_number) digits,b.syllabus_id::text course,
      'enrollments_v2' src, e.id::text booking,
      coalesce('Batch '||b.batch_no,'Batch #'||b.id) batch
    from public.enrollments_v2 e join public.course_batches_v2 b on b.id=e.batch_id
    where not e.deleted
    union all
    select public.review_digits_040(p.phone), k.course,'physical_leads',p.id::text,
      coalesce('Batch '||p.batch_no,'Physical')
    from public.physical_leads p cross join lateral
      (values(p.course_id::text),(p.course_code::text)) k(course)
    where not p.deleted and k.course is not null
  ), matches as materialized (
    select distinct on (l.id) l.id,b.src,b.batch,b.course
    from bookings b join public.crm_leads l on public.review_digits_040(l.phone_number)=b.digits
    where l.deleted_at is null and b.course=any(array_prepend(l.course_id,l.interested_course_ids)::text[])
    order by l.id desc,array_position(array_prepend(l.course_id,l.interested_course_ids)::text[],b.course),
      b.src,b.booking desc
  ), page as (
    select * from matches order by id desc offset (p_page*50) limit 50
  )
  select jsonb_build_object(
    'ids',coalesce((select jsonb_agg(id order by id desc) from matches),'[]'),
    'rows',coalesce(jsonb_agg(jsonb_build_object(
      'lead',jsonb_build_object('id',l.id,'name',l.name,'phone_number',l.phone_number,
       'course_id',l.course_id,'interested_course_ids',l.interested_course_ids,
       'lead_status',l.lead_status,'created_at',l.created_at),
      'matchedIn',p.src,'matchedCourse',coalesce(s.name,'#'||p.course),'matchedBatch',p.batch)
      order by p.id desc),'[]'))
  from page p join public.crm_leads l on l.id=p.id left join public.syllabi_v2 s on s.id::text=p.course
$$;

create function public.crm_moderation_040(p_status text,p_priority text,p_course integer,p_page integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  with filtered as materialized (
    select l.id, coalesce((
      select max(case when pg_input_is_valid(n->>'created_at','timestamptz') then (n->>'created_at')::timestamptz end)
      from jsonb_array_elements(case when jsonb_typeof(l.call_notes)='array' then l.call_notes else '[]' end) n
    ),l.last_contacted_at,l.updated_at,l.created_at) stamp
    from public.crm_leads l where l.deleted_at is null
      and (p_status='all' or coalesce(l.lead_status,'new')=p_status)
      and (p_priority='all' or coalesce(l.priority,'normal')=p_priority)
      and (p_course is null or l.course_id=p_course or p_course=any(l.interested_course_ids))
  ), page as (
    select l.id,l.name,l.phone_number,l.course_id,l.lead_status,l.payment_status,l.learning_mode,l.priority,
      l.call_notes,l.last_contacted_at,l.follow_up_date,l.updated_at,l.created_at,l.interested_course_ids,f.stamp
    from (select * from filtered order by stamp desc nulls last,id offset (p_page*50) limit 50) f
    join public.crm_leads l using(id)
  ), events as (
    select invoice,jsonb_agg(jsonb_build_object('id',id,'activity',activity,'changes',changes) order by id) items
    from public.desk_review_events where resolution is null group by invoice
  ), orders as materialized (
    select o.id,o.full_name,o.email,o.whatsapp_number,o.order_name,o.locked_price,o.paid_amount,o.pending_amount,
      o.notes,o.created_at,o.updated_at,o.enrollment_id,o.leads_id,coalesce(e.items,'[]') desk_review_events
    from public.orders_v2 o left join events e on e.invoice=o.id
    where not o.deleted and (e.items is not null or
      (o.notes ~* '(Update Request|Added by[[:space:]])' and public.desk_has_pending_request(o.notes)))
  ), online as materialized (
    select e.id,e.full_name,e.email,e.whatsapp_number,e.is_confirmed,e.batch_id,b.syllabus_id,
      jsonb_build_object('id',b.id,'syllabus_id',b.syllabus_id,'batch_no',b.batch_no) course_batches_v2
    from public.enrollments_v2 e left join public.course_batches_v2 b on b.id=e.batch_id
    where not e.deleted and e.id in (select enrollment_id from orders)
  ), physical as materialized (
    select id,full_name,email,phone,batch_no,course_id,course_code,is_confirmed,status,discount_price,booking_amount
    from public.physical_leads where not deleted and id in (select leads_id from orders)
  )
  select jsonb_build_object(
    'total',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(p order by stamp desc nulls last,id) from page p),'[]'),
    'orders',coalesce((select jsonb_agg(o order by created_at desc,id) from orders o),'[]'),
    'online',(select jsonb_agg(e) from online e),
    'physical',(select jsonb_agg(p) from physical p),
    'batches',(select jsonb_agg(b) from (select id,syllabus_id,batch_no from public.course_batches_v2
      where syllabus_id in (select syllabus_id from online)) b),
    'physicalCourses',(select jsonb_agg(c) from (select id,batch_no from public.physicalcourses
      where id in (select course_id from physical)) c))
$$;

revoke all on function public.crm_phone_040(text) from public,anon,authenticated;
grant execute on function public.crm_phone_040(text) to service_role;
revoke all on function public.review_digits_040(text) from public,anon,authenticated;
grant execute on function public.review_digits_040(text) to service_role;
revoke all on function public.import_crm_040(integer,text[],boolean) from public,anon,authenticated;
grant execute on function public.import_crm_040(integer,text[],boolean) to service_role;
revoke all on function public.change_order_operation_040(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.change_order_operation_040(uuid,text,bigint) to service_role;
revoke all on function public.crm_duplicates_040(integer) from public,anon,authenticated;
grant execute on function public.crm_duplicates_040(integer) to service_role;
revoke all on function public.crm_moderation_040(text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.crm_moderation_040(text,text,integer,integer) to service_role;

notify pgrst,'reload schema';
commit;
