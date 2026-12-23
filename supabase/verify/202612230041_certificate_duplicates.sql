-- psql -X -v ON_ERROR_STOP=1 -d certificate041test -f <this file>
-- Use a disposable, empty registry with migrations 039/041, roles, a synthetic
-- storage.objects table (id, metadata, timestamps, delete marker) and syllabi 15/16.
-- Every fixture and constraint change below is rolled back.
begin;
set local plpgsql.check_asserts = on;
do $$
declare fn regprocedure;
begin
  if current_database() <> 'certificate041test' or exists (select from public.certificates) then
    raise exception 'Use an empty, isolated certificate041test registry';
  end if;
  foreach fn in array array[
    'public.certificate_duplicate_preview()'::regprocedure,
    'public.trash_older_certificate_duplicates(text,integer)'::regprocedure
  ] loop
    assert not has_function_privilege('anon',fn,'execute');
    assert not has_function_privilege('authenticated',fn,'execute');
    assert has_function_privilege('service_role',fn,'execute');
  end loop;
end $$;

-- Also exercise nullable legacy imports even when the current schema forbids them.
alter table public.certificates alter column name drop not null,
  alter column email drop not null, alter column syllabus_id drop not null;
insert into public.certificates(id,name,email,syllabus_id,created_at,issue_date) values
  (1, E'  Ram \t Sharma ', ' RAM@gmail.com ', 15, '2026-04-01', '2026-08-01'),
  (2, 'ram sharma', 'ram@gmail.com', 15, '2026-04-02', '2026-01-01'),
  (3, 'Ram Sharma', 'ram@gmail.com', 16, '2026-04-01', '2026-08-01'),
  (4, 'Ram Sharma', 'ram2@gmail.com', 15, '2026-04-01', '2026-08-01');
insert into storage.objects(bucket_id,name,metadata)
  values ('certificates','fixture/2.jpg','{"size":128,"mimetype":"image/jpeg"}'),
         ('certificates','fixture/8.jpg','{"size":128,"mimetype":"image/jpeg"}');
update public.certificates set certificate_code='SYNTH-'||id,certificate_image='fixture/'||id||'.jpg';
do $$
begin
  assert public.certificate_duplicate_preview()->'ids' = '[1]'::jsonb, 'Ram example';
end $$;
insert into public.certificates(id,name,email,syllabus_id,created_at) values
  (5,'Different Name','ram@gmail.com',15,'2025-06-01'),
  (6,'Ram Sharma','ram@gmail.com',15,'2028-01-01'),
  (7,'Asha','asha@example.invalid',15,'2026-01-01 01:00:00.000002'),
  (8,'ASHA','ASHA@example.invalid',15,'2026-01-01 01:00:00.000002'),
  (9,'Asha','asha@example.invalid',15,'2026-01-01 01:00:00.000001'),
  (10,'Ram Sharma','ram@gmail.com',null,'2026-01-01'),
  (11,'Ram Sharma','ram@gmail.com',null,'2026-01-02'),
  (12,null,'ram@gmail.com',15,'2026-01-01'),
  (13,null,'ram@gmail.com',15,'2026-01-02'),
  (14,'Ram Sharma',null,15,'2026-01-01'),
  (15,'Ram Sharma',null,15,'2026-01-02'),
  (16,E'\t ','ram@gmail.com',15,'2026-01-01'),
  (17,'','ram@gmail.com',15,'2026-01-02'),
  (18,'Ram Sharma','  ',15,'2026-01-01'),
  (19,'Ram Sharma',E'\n',15,'2026-01-02'),
  (20,'Test','unknown@gmail.com',15,'2026-01-01'),
  (21,'Test','UNKNOWN@gmail.com',15,'2026-01-02'),
  (22,'Test','student@example.com',15,'2026-01-01'),
  (23,'Test','student@example.com',15,'2026-01-02'),
  (24,'Pending','pending@example.invalid',15,null),
  (25,'Pending','pending@example.invalid',15,'2026-01-02'),
  (26,'Pending','pending@example.invalid',15,'2026-01-03'),
  (27,'A||B','c@example.invalid',15,'2026-01-01'),
  (28,'A','b||c@example.invalid',15,'2026-01-01');
update public.certificates set deleted=true where id=6;
update public.certificates set certificate_code='SYNTH-'||id,
  certificate_image='fixture/'||id||'.jpg', updated_at='2026-12-01'::timestamp - id * interval '1 day',
  issue_date=coalesce(issue_date,'2026-01-01'::date);
do $$
declare
  token text := public.certificate_duplicate_preview()->>'version';
  plan jsonb;
begin
  update public.certificates set status='revoked' where id=8;
  plan := public.certificate_duplicate_preview();
  assert plan->'ids'='[1]'::jsonb and plan->'reviewIds' @> '[7,8,9]'::jsonb;
  assert public.trash_older_certificate_duplicates(token,3) is null;
  update public.certificates set status='suspended' where id=8;
  assert public.certificate_duplicate_preview()->'ids'='[1]'::jsonb;
  update public.certificates set status='active',issue_date=null where id=8;
  assert public.certificate_duplicate_preview()->'ids'='[1]'::jsonb;
  update public.certificates set issue_date='2026-01-01',certificate_code=' ' where id=8;
  assert public.certificate_duplicate_preview()->'ids'='[1]'::jsonb;
  update public.certificates set certificate_code='SYNTH-8',certificate_image=null where id=8;
  assert public.certificate_duplicate_preview()->'ids'='[1]'::jsonb;
  update public.certificates set certificate_image='fixture/missing.jpg' where id=8;
  assert public.certificate_duplicate_preview()->'ids'='[1]'::jsonb;
  update public.certificates set certificate_image='fixture/8.jpg' where id=8;
  update storage.objects set is_delete_marker=true where name='fixture/8.jpg';
  assert public.certificate_duplicate_preview()->'ids'='[1]'::jsonb;
  update storage.objects set is_delete_marker=false where name='fixture/8.jpg';
  assert (select count(*)=1 from public.certificates where deleted);
end $$;
create temporary table original on commit drop as select * from public.certificates;
grant select on original to service_role;
set local role service_role;
do $$
declare
  plan jsonb := public.certificate_duplicate_preview();
  token text := plan->>'version';
  moved integer;
begin
  assert plan->'ids' = '[1,7,9]'::jsonb, 'extra rows, not matching groups or keepers';
  assert plan->>'reviewGroups' = '1' and plan->'reviewIds'='[24,25,26]'::jsonb, 'ambiguous creation times';
  assert public.trash_older_certificate_duplicates(null,3) is null;
  assert public.trash_older_certificate_duplicates(token,2) is null;
  assert public.trash_older_certificate_duplicates(token,0) is null;
  -- Switch which Ram certificate is latest without changing the number of extras.
  update public.certificates set created_at='2026-06-01' where id=1;
  assert public.trash_older_certificate_duplicates(token,3) is null, 'stale confirmation';
  assert (select array_agg(id) from public.certificates where deleted) = array[6];
  update public.certificates set created_at='2026-04-01' where id=1;
  moved := public.trash_older_certificate_duplicates(token,3);
  assert moved = 3;
  assert (select array_agg(id order by id) from public.certificates where deleted) = array[1,6,7,9];
  assert not exists (
    select from original o left join public.certificates c using(id)
    where case when o.id in (1,7,9) then
      (to_jsonb(o)-'deleted'-'updated_at') is distinct from (to_jsonb(c)-'deleted'-'updated_at')
      else to_jsonb(o) is distinct from to_jsonb(c) end
  ), 'Keepers, other syllabi, unrelated fields or already-trashed records changed';
  assert public.certificate_duplicate_preview()->'ids' = '[]'::jsonb;
  assert public.trash_older_certificate_duplicates(token,3) is null, 'replay';
  update public.certificates set deleted=false where id=1;
  assert public.certificate_duplicate_preview()->'ids' = '[1]'::jsonb, 'restore';
end $$;
reset role;

-- The JSON result and transaction must cover more than one 1,000-row REST page.
insert into public.certificates(id,name,email,syllabus_id,created_at,certificate_code,issue_date,certificate_image)
  select n,'Large group','large@example.invalid',16,'2026-01-01','SYNTH-'||n,'2026-01-01','fixture/8.jpg'
  from generate_series(1000,2001) n;
set local role service_role;
do $$
declare plan jsonb := public.certificate_duplicate_preview();
begin
  assert jsonb_array_length(plan->'ids')=1002;
  assert public.trash_older_certificate_duplicates(plan->>'version',1002)=1002;
  assert (select array_agg(id) from public.certificates where id>=1000 and not deleted)=array[2001];
  raise notice 'PASS 041 permissions, normalization, identity, chronology, incomplete rows, stale preview, cleanup, restore, replay and pagination';
end $$;
rollback;
