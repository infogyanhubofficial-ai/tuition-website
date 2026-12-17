-- Synthetic cluster only. Run psql with ON_ERROR_STOP and the fixture described in the handoff.
begin;
do $$
begin
  if inet_server_addr() is distinct from '127.0.0.1'::inet or inet_server_port()<>55481
    or current_database() not in ('gyanhub_admissions_fixture','gyanhub_acceptance_82') or not exists(
      select from public.course_batches_v2 where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and course_name='Synthetic' and syllabus_id=1 and batch_no=1)
    then raise exception 'Isolated fixture required'; end if;
end $$;

-- 032 requires approval before a payment-only decision. Keep reported money pending.
create function pg_temp.confirm_intake(o public.orders_v2) returns void language plpgsql as $$
declare snapshot jsonb; physical_batch integer;
begin
  begin
    perform public.verify_desk_payment(o.id,o.pending_amount,o.updated_at,'verify');
    raise exception 'Open review bypassed';
  exception when sqlstate 'P3201' then null; end;
  if o.enrollment_id is not null then
    select jsonb_build_object('id',id,'name',full_name,'email',email,'phone',whatsapp_number,'batch',batch_id,'confirmed',is_confirmed)
      into strict snapshot from public.enrollments_v2 where id=o.enrollment_id;
  else
    select jsonb_build_object('id',id,'name',full_name,'email',email,'phone',phone,'batch',batch_no,
      'confirmed',is_confirmed,'course',course_id,'status',status,'fee',discount_price,'deposit',booking_amount),batch_no
      into strict snapshot,physical_batch from public.physical_leads where id=o.leads_id;
  end if;
  perform public.moderate_desk_admission(o.id,o.updated_at,snapshot,0,o.pending_amount,true,'retain','confirm',
    o.locked_price,null,o.full_name,coalesce(o.email,''),o.whatsapp_number,null,physical_batch,o.order_name);
  if not exists(select from public.orders_v2 where id=o.id and paid_amount=0 and pending_amount=o.pending_amount)
    then raise exception 'Confirmation changed payment'; end if;
end $$;

create function pg_temp.fail_synthetic_order() returns trigger language plpgsql as $$
begin
  if new.full_name='Rollback fixture' then raise exception 'Synthetic failure' using errcode='P5001'; end if;
  return new;
end $$;
create trigger fail_synthetic_order before insert on public.orders_v2
  for each row execute function pg_temp.fail_synthetic_order();

do $$
declare
  b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  c text:='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  k uuid:=gen_random_uuid();
  key2 uuid:=gen_random_uuid();
  mail text:=k::text||'@example.org';
  learner text:='Fixture '||k;
  ord public.orders_v2%rowtype;
  bad numeric;
  fn record;
  n uuid:=gen_random_uuid();
begin
  -- 024/026 revoked the original append RPC. Exercise the guarded save instead.
  if exists(select from pg_proc where oid='public.append_desk_note(text,uuid,uuid,text)'::regprocedure
      and (has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute')
        or has_function_privilege('service_role',oid,'execute'))) then raise exception 'Legacy append granted'; end if;
  for fn in select oid from pg_proc where pronamespace='public'::regnamespace
      and proname in ('create_desk_admission','save_desk_booking_notes','append_desk_call','moderate_desk_admission','verify_desk_payment') loop
    if has_function_privilege('anon',fn.oid,'execute') or has_function_privilege('authenticated',fn.oid,'execute')
       or not has_function_privilege('service_role',fn.oid,'execute') then raise exception 'RPC privilege'; end if;
  end loop;
  for i in 1..2 loop
    perform public.create_desk_admission(k,'online','1',1,b,learner,'0000000000',mail,3000,300,'a');
    perform public.create_desk_admission(key2,'physical',c,1,null,learner,'0000000000','',2500,400,'b');
  end loop;
  select o.* into strict ord from public.orders_v2 o join public.enrollments_v2 e on e.id=o.enrollment_id
    where e.email=mail and not e.is_confirmed;
  if ord.paid_amount<>0 or ord.pending_amount<>300 or ord.remaining_amount<>3000 or ord.status<>'pending'
    then raise exception 'Online mismatch'; end if;
  perform public.save_desk_booking_notes('online',ord.enrollment_id,ord.id,ord.updated_at,ord.notes,ord.notes||E'
follow up');
  if not exists(select from public.orders_v2 x where x.id=ord.id and x.notes=ord.notes||E'
follow up'
      and position(' — a' in ord.notes)>0) then raise exception 'Note lost'; end if;
  select * into strict ord from public.orders_v2 where id=ord.id;
  perform pg_temp.confirm_intake(ord);
  select * into strict ord from public.orders_v2 where id=ord.id;
  begin
    perform public.verify_desk_payment(ord.id,300,ord.updated_at-interval '1 second','reject');
    raise exception 'Stale rejection';
  exception when invalid_parameter_value then null; end;
  perform public.verify_desk_payment(ord.id,300,ord.updated_at,'verify');
  if not exists(select from public.enrollments_v2 where id=ord.enrollment_id and is_confirmed)
    then raise exception 'Enrollment not confirmed'; end if;
  select o.* into strict ord from public.orders_v2 o join public.physical_leads p on p.id=o.leads_id
    where p.full_name=learner and not p.is_confirmed;
  if ord.paid_amount<>0 or ord.pending_amount<>400 or ord.remaining_amount<>2500 or ord.status<>'pending'
    then raise exception 'Physical mismatch'; end if;
  perform pg_temp.confirm_intake(ord);
  select * into strict ord from public.orders_v2 where id=ord.id;
  perform public.verify_desk_payment(ord.id,400,ord.updated_at,'verify');
  if not exists(select from public.physical_leads p join public.orders_v2 o on o.leads_id=p.id
      where o.id=ord.id and p.is_confirmed and o.paid_amount=400 and o.pending_amount=0 and o.status='verified')
    then raise exception 'Payment not verified'; end if;
  begin
    perform public.verify_desk_payment(ord.id,400,ord.updated_at,'verify');
    raise exception 'Double verification';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.create_desk_admission(gen_random_uuid(),'online','1',1,b,learner,'0000000000',mail,3000,300,'a');
    raise exception 'Duplicate accepted';
  exception when unique_violation then null; end;
  begin
    perform public.create_desk_admission(k,'online','1',1,b,learner,'0000000000',mail,3000,0,'a');
    raise exception 'Conflicting replay';
  exception when unique_violation then null; end;
  foreach bad in array array[-1,3001,0.005,'NaN'::numeric,'Infinity'::numeric] loop
    begin
      perform public.create_desk_admission(gen_random_uuid(),'online','1',1,b,learner,'0000000000',mail,3000,bad,'');
      raise exception 'Bad money accepted';
    exception when invalid_parameter_value then null; end;
  end loop;
  begin
    perform public.create_desk_admission(gen_random_uuid(),'physical',c,999,null,learner,'0000000000','',0,0,'');
    raise exception 'Bad physical batch';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.create_desk_admission(gen_random_uuid(),'online','2',1,b,learner,'0000000000',mail,0,0,'');
    raise exception 'Wrong syllabus';
  exception when no_data_found then null; end;
  -- 035 permits an absent address but still rejects malformed input.
  perform public.create_desk_admission(gen_random_uuid(),'online','1',1,b,'No email fixture','9800011111','',3000,0,'');
  if not exists(select from public.enrollments_v2 where full_name='No email fixture' and email is null)
    then raise exception 'Expected null email'; end if;
  begin
    perform public.create_desk_admission(gen_random_uuid(),'online','1',1,b,learner,'0000000000','bad-email',0,0,'');
    raise exception 'Malformed email accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.create_desk_admission(n,'online','1',1,b,'Rollback fixture','0000000000','rollback@example.org',0,0,'');
    raise exception 'Expected failure';
  exception when sqlstate 'P5001' then null; end;
  begin
    perform public.create_desk_admission(n,'physical',c,1,null,'Rollback fixture','0000000000','',0,0,'');
    raise exception 'Expected failure';
  exception when sqlstate 'P5001' then null; end;
  if exists(select from public.enrollments_v2 where full_name='Rollback fixture')
    or exists(select from public.physical_leads where full_name='Rollback fixture')
    or exists(select from public.admission_requests where request_id=n) then raise exception 'Partial write'; end if;
  perform public.append_desk_call(1,n,'Synthetic call',true);
  perform public.append_desk_call(1,n,'Synthetic call',true);
  if (select count(*) from public.crm_leads c cross join lateral jsonb_array_elements(c.call_notes) j
      where c.id=1 and j->>'id'=n::text)<>1 then raise exception 'Call log'; end if;
  raise notice 'PASS admission invariants, retries, validation, rollback, CRM and verification';
end $$;
do $$
declare
  owner_id uuid:=gen_random_uuid();
  owner_email text:=owner_id::text||'@example.org';
  other_id uuid:='22222222-2222-4222-8222-222222222222';
  batch uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  payment uuid;
begin
  -- Keep this rollback-only identity independent of the REST dashboard fixtures.
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
    values(owner_id,owner_email,now(),'{}','{}');
  update public.course_batches_v2 set google_classroom_link='fixture-link' where id=batch;
  insert into public.certificates(id,name,syllabus_id,email,certificate_code)
    values(8001,'Fixture owner',1,owner_email,'SYNTHETIC-8001');
  perform public.create_desk_admission(gen_random_uuid(),'online','1',1,batch,
    'Fixture owner','0000000000',owner_email,3000,3000,'',false);
  select id into strict payment from public.orders_v2 where email=owner_email;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  if exists(select from public.student_learning_batches() where google_classroom_link is not null)
    then raise exception 'Unverified classroom link visible'; end if;
  perform pg_temp.confirm_intake(o) from public.orders_v2 o where o.id=payment;
  perform public.verify_desk_payment(payment,3000,(select updated_at from public.orders_v2 where id=payment),'verify');
  if not exists(select from public.student_learning_batches() where google_classroom_link='fixture-link')
    or not exists(select from public.my_registry_certificates() where id=8001)
    or not exists(select from public.registry_holder(owner_email,'Fixture owner') where id=8001)
    then raise exception 'Owner access'; end if;
  perform set_config('request.jwt.claim.sub',other_id::text,true);
  if exists(select from public.student_learning_batches() where google_classroom_link='fixture-link')
    or exists(select from public.my_registry_certificates() where id=8001)
    then raise exception 'Other student access'; end if;
  raise notice 'PASS student learning links and certificate ownership';
end $$;
rollback;
