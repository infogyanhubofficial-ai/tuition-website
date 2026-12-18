-- Local synthetic database only.
begin;
set local plpgsql.check_asserts = on;
do $$
declare
  course integer;
  review uuid;
begin
  if current_database() <> 'ghpreview' or inet_server_port() <> 56317 or
     inet_server_addr() is distinct from '127.0.0.1'::inet then raise exception 'Local fixture required'; end if;
  select id into strict course from public.syllabi_v2 order by id limit 1;
  assert not has_column_privilege('anon','public.reviews','email','select');
  assert not has_column_privilege('authenticated','public.reviews','improvements_suggested','select');
  assert has_column_privilege('anon','public.reviews','testimonial','select');
  begin
    insert into public.reviews (syllabus_id) values (course);
    raise exception 'Missing rating accepted';
  exception when check_violation then null; end;
  insert into public.reviews(syllabus_id,overall_rating,private_feedback) values(course,5,true) returning id into review;
  begin
    update public.reviews set status='approved', private_feedback=false where id=review;
    raise exception 'Private review published';
  exception when check_violation then null; end;
  update public.reviews set status='rejected' where id=review;
  insert into public.reviews(syllabus_id,overall_rating) values(course,5) returning id into review;
  update public.reviews set status='approved' where id=review;
  set local role anon;
  insert into public.reviews(overall_rating, status) values (4,'pending');
  begin
    insert into public.reviews(syllabus_id,overall_rating,status) values(course,5,'pending');
    raise exception 'Direct public insert accepted';
  exception when insufficient_privilege then null; end;
  assert exists (select 1 from public.reviews where id=review and status='approved');
end $$;
rollback;
