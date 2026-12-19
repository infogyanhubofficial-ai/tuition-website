-- Run against the disposable PostgreSQL fixture with one active syllabus.
-- No storage uploads or published certificates. Roll back every reservation.
begin;
set local statement_timeout='30s';
do $$
declare
  rel text;
  r text;
  fn regprocedure;
  roster jsonb;
  job uuid:=gen_random_uuid();
  row1 jsonb;
  claim jsonb;
  n int;
  before_count bigint;
  course int;
  code1 text;
begin
  foreach rel in array array['public.certificate_jobs','public.certificate_job_items'] loop
    assert (select relrowsecurity from pg_class where oid=rel::regclass);
    foreach r in array array['anon','authenticated'] loop
      assert not has_table_privilege(r, rel, 'select,insert,update,delete');
    end loop;
    assert has_table_privilege('service_role',rel,'select');
    assert not has_table_privilege('service_role',rel,'insert,update,delete');
  end loop;
  foreach fn in array array[
    'public.start_certificate_job(uuid,text,jsonb)'::regprocedure,
    'public.claim_certificate_item(uuid)'::regprocedure,
    'public.finish_certificate_item(uuid,integer,uuid,text,boolean)'::regprocedure,
    'public.retry_certificate_items(uuid,integer)'::regprocedure,
    'public.certificate_job_progress(uuid)'::regprocedure
  ] loop
    assert not has_function_privilege('anon',fn,'execute');
    assert not has_function_privilege('authenticated',fn,'execute');
    assert has_function_privilege('service_role',fn,'execute');
  end loop;

  select count(*) into before_count from public.certificates;
  select id into strict course from public.syllabi_v2
    where coalesce(status,'active')='active' and course_code ~ '[A-Za-z0-9]' order by id limit 1;
  select jsonb_agg(jsonb_build_object('name','QA '||g,'email',job||'-'||g||'@example.invalid',
    'syllabus_id',course,'issue_date','2091-03-11')) into roster from generate_series(1,1001) g;
  assert public.start_certificate_job(job,'issue',roster)=job;
  assert public.start_certificate_job(gen_random_uuid(),'issue',
    (select jsonb_agg(x order by x desc) from jsonb_array_elements(roster) x))=job;
  assert (select count(distinct code)=1001 from public.certificate_job_items where job_id=job);
  assert (public.certificate_job_progress(job)->>'remaining')::int=1001;
  select code into code1 from public.certificate_job_items where job_id=job and position=1;
  assert (select split_part(code,'-',-1)::int=split_part(code1,'-',-1)::int+1000
    from public.certificate_job_items where job_id=job and position=1001);

  row1:=public.claim_certificate_item(job);
  assert row1->>'code'=code1;
  assert not public.finish_certificate_item(job,1,gen_random_uuid());
  begin
    perform public.finish_certificate_item(job,1,(row1->>'lease')::uuid);
    raise exception 'Unexpected publication';
  exception when raise_exception then
    assert sqlerrm='Storage object missing';
  end;
  update public.certificate_job_items set available_at=now()-interval '1 second'
    where job_id=job and position=1;
  claim:=public.claim_certificate_item(job);
  assert claim->>'code'=code1 and claim->>'lease'<>row1->>'lease';
  assert not public.finish_certificate_item(job,1,(row1->>'lease')::uuid,'Old reply');
  assert public.finish_certificate_item(job,1,(claim->>'lease')::uuid,'Mock failure',true);
  assert public.retry_certificate_items(job,1)=1;
  assert public.retry_certificate_items(job)=0;
  assert (select code=code1 and attempts=2 and retries=0 and state='queued'
    from public.certificate_job_items where job_id=job and position=1);
  assert (select count(*)=before_count from public.certificates);
  raise notice 'PASS 039 grants, 1001 reservations, replay, stale workers, private object check and retry';
end $$;
rollback;
