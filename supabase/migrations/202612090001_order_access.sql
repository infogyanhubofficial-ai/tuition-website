-- GyanHub migration 3: corrected draft; test in isolated database before production.
begin;
do $$ begin
 if to_regprocedure('public.is_verified_email(text)') is null or to_regprocedure('public.is_admin()') is null then
  raise exception 'Apply migration 1 first';
 end if;
 if not exists (select 1 from storage.buckets where id='order-proofs' and public is false) then
  raise exception 'Apply migration 2 first';
 end if;
end $$;
-- Service callers supply the authenticated subject, or NULL for a guest reservation.
create or replace function public.reserve_learning_order(kind text, item uuid, learner text, address text, phone text, subject uuid, note text default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  order_id uuid; enrollment uuid; lead uuid; batch public.course_batches_v2%rowtype;
  physical public.physicalcourses%rowtype; title text; fee numeric;
begin
  address := lower(btrim(address));
  if nullif(address,'') is null or address in ('unknown@gmail.com','student@example.com') or length(address)>254 or position('@' in address)<2
    or nullif(btrim(learner),'') is null or nullif(btrim(phone),'') is null then raise exception 'Missing booking details'; end if;
  if subject is not null and not exists (select 1 from auth.users u where u.id=subject and u.email_confirmed_at is not null and lower(btrim(u.email))=address) then
    raise exception 'Verified account email required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(kind||item::text||address,0));
  if kind='online' then
    select * into strict batch from public.course_batches_v2 where id=item and is_active;
    select coalesce(c.name,s.name),c.fee into strict title,fee from public.online_courses_v2 c join public.syllabi_v2 s on s.id=c.syllabus_id
      where c.syllabus_id=batch.syllabus_id and c.is_active and c.active_batch_no=batch.batch_no;
    if fee is null or fee <= 0 or fee::text in ('NaN','Infinity','-Infinity') then raise exception 'Invalid course fee'; end if;
    select id into enrollment from public.enrollments_v2 where batch_id=item and deleted is not true and lower(btrim(email))=address
      and (user_id is null or user_id=subject) order by created_at desc limit 1;
    if enrollment is null then
      insert into public.enrollments_v2(batch_id,user_id,full_name,email,whatsapp_number,remarks)
      values(item,subject,btrim(learner),address,btrim(phone),note) returning id into enrollment;
    end if;
    select id into order_id from public.orders_v2 where enrollment_id=enrollment and deleted is not true order by created_at desc limit 1;
    if order_id is null then
      insert into public.orders_v2(enrollment_id,user_id,order_type,order_name,locked_price,paid_amount,full_name,email,whatsapp_number,status)
      values(enrollment,subject,'Online Course',title,fee,0,btrim(learner),address,btrim(phone),'pending') returning id into order_id;
    end if;
  elsif kind='physical' then
    select * into strict physical from public.physicalcourses where id=item and is_active;
    select id into lead from public.physical_leads where course_id=item and deleted is not true and lower(btrim(email))=address and batch_no=physical.batch_no order by created_at desc limit 1;
    if lead is null then
      fee := coalesce(physical.discount_price,physical.price);
      if fee is null or fee <= 0 or fee::text in ('NaN','Infinity','-Infinity') then raise exception 'Invalid course fee'; end if;
      insert into public.physical_leads(course_id,course_code,start_date,course_title,category,full_name,phone,email,office_location,course_price,discount_price,booking_amount,source,status,remarks,batch_no)
      values(item,physical.course_code,physical.start_date,physical.title,physical.category,btrim(learner),btrim(phone),address,physical.location,fee,fee,round(fee*0.1),'Website','new','Initiated Booking',physical.batch_no) returning id into lead;
      -- Existing trigger creates the order. Only adjust the newly inserted reservation.
      update public.orders_v2 set user_id=subject where leads_id=lead and deleted is not true returning id into strict order_id;
    else
      select id into strict order_id from public.orders_v2 where leads_id=lead and deleted is not true order by created_at desc limit 1;
    end if;
  else raise exception 'Unsupported booking type'; end if;
  if not exists (select 1 from public.orders_v2 o where o.id=order_id and o.deleted is not true
    and (o.user_id=subject or (o.user_id is null and lower(btrim(o.email))=address))) then
    raise exception 'Reservation unavailable';
  end if;
  return order_id;
end $$;
revoke all on function public.reserve_learning_order(text,uuid,text,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_learning_order(text,uuid,text,text,text,uuid,text) to service_role;

create or replace function public.owns_learning_record(owner_id uuid,record_email text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and (owner_id=auth.uid() or
   (owner_id is null and public.is_verified_email(record_email))),false)
$$;
revoke all on function public.owns_learning_record(uuid,text) from public,anon;
grant execute on function public.owns_learning_record(uuid,text) to authenticated;

do $$declare t text; owner_col text; cols text; pol text;
begin
 foreach t in array array['orders_v2','enrollments_v2','physical_leads'] loop
  owner_col:='user_id';
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on table public.%I from public,anon,authenticated',t);
  select string_agg(quote_ident(column_name),',') into cols from information_schema.columns where table_schema='public' and table_name=t;
  execute format('revoke select (%1$s),insert (%1$s),update (%1$s),references (%1$s) on public.%2$I from public,anon,authenticated',cols,t);
  execute format('grant select,insert,update,delete on public.%I to authenticated,service_role',t);
  foreach pol in array array['learning_admin_allow','learning_owner_read','learning_authenticated_read','learning_owner_allow','learning_insert_guard','learning_update_guard','learning_delete_guard'] loop
   execute format('drop policy if exists %I on public.%I',pol,t);
  end loop;
  execute format('create policy learning_admin_allow on public.%I for all to authenticated using(public.is_admin()) with check(public.is_admin())',t);
  if t='physical_leads' then
   execute 'create policy learning_owner_read on public.physical_leads as restrictive for select to anon using(false)';
   execute 'create policy learning_authenticated_read on public.physical_leads as restrictive for select to authenticated using(public.is_admin())';
   execute 'create policy learning_insert_guard on public.physical_leads as restrictive for insert to public with check(public.is_admin())';
   execute 'create policy learning_update_guard on public.physical_leads as restrictive for update to public using(public.is_admin()) with check(public.is_admin())';
   execute 'create policy learning_delete_guard on public.physical_leads as restrictive for delete to public using(public.is_admin())';
   continue;
  end if;
  execute format('create policy learning_owner_read on public.%I as restrictive for select to anon using(false)',t);
  execute format('create policy learning_authenticated_read on public.%I as restrictive for select to authenticated using(public.is_admin() or (deleted is not true and public.owns_learning_record(%s,email)))',t,owner_col);
  execute format('create policy learning_owner_allow on public.%I for select to authenticated using(public.owns_learning_record(%s,email))',t,owner_col);
  execute format('create policy learning_insert_guard on public.%I as restrictive for insert to public with check(public.is_admin())',t);
  execute format('create policy learning_update_guard on public.%I as restrictive for update to public using(public.is_admin()) with check(public.is_admin())',t);
  execute format('create policy learning_delete_guard on public.%I as restrictive for delete to public using(public.is_admin())',t);
 end loop;
end $$;
create or replace function public.my_checkout_orders(item_name text,owner uuid,address text)
returns table(id uuid,remaining_amount numeric,locked_price numeric,order_type text,pending_amount numeric)
language sql stable security invoker set search_path='' as $$
 select o.id,o.remaining_amount,o.locked_price,o.order_type,o.pending_amount from public.orders_v2 o
 where exists (select 1 from auth.users u where u.id=owner and u.email_confirmed_at is not null and lower(btrim(u.email))=lower(btrim(address)))
 and lower(btrim(address)) not in ('','unknown@gmail.com','student@example.com')
 and o.deleted is not true and o.order_name=item_name and o.remaining_amount>0 and
 (o.user_id=owner or (o.user_id is null and lower(btrim(address)) not in ('','unknown@gmail.com','student@example.com') and lower(btrim(o.email))=lower(btrim(address))))
 order by o.created_at desc limit 2
$$;
create or replace function public.reserve_recording_order(owner uuid,address text,item_name text,fee numeric,learner text,phone text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare target uuid;
begin
 address := lower(btrim(address));
 if owner is null or address is null or address in ('','unknown@gmail.com','student@example.com')
 or fee is null or fee <= 0 or fee::text in ('NaN','Infinity','-Infinity')
 or nullif(btrim(item_name),'') is null or nullif(btrim(learner),'') is null
 or nullif(btrim(phone),'') is null
 or not exists (select 1 from auth.users u where u.id=owner and u.email_confirmed_at is not null and lower(btrim(u.email))=address)
 then raise exception 'Invalid recording reservation'; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner::text||item_name,0));
 select o.id into target from public.orders_v2 o where o.user_id=owner and o.order_name=item_name and o.order_type='recording' and o.deleted is not true and o.remaining_amount>0 order by o.created_at desc limit 1;
 if target is null then
 insert into public.orders_v2(user_id,order_type,order_name,locked_price,paid_amount,full_name,email,whatsapp_number,status) values(owner,'recording',item_name,fee,0,learner,address,phone,'pending') returning id into target;
 end if;
 return target;
end $$;
revoke all on function public.my_checkout_orders(text,uuid,text),public.reserve_recording_order(uuid,text,text,numeric,text,text) from public,anon,authenticated;
grant execute on function public.my_checkout_orders(text,uuid,text),public.reserve_recording_order(uuid,text,text,numeric,text,text) to service_role;
-- Public content and command-only objects in the supplied catalog.
do $$declare t text; cols text;
begin
 foreach t in array array['crm_leads','vat_bills','outgoing_vat_bills','orders_syllabus_15_export'] loop
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  select string_agg(quote_ident(column_name),',') into cols from information_schema.columns where table_schema='public' and table_name=t;
  execute format('revoke select (%1$s),insert (%1$s),update (%1$s),references (%1$s) on public.%2$I from public,anon,authenticated',cols,t);
  if t <> 'orders_syllabus_15_export' then
   execute format('alter table public.%I enable row level security',t);
   execute format('grant select,insert,update,delete on public.%I to authenticated,service_role',t);
   execute format('drop policy if exists command_admin_allow on public.%I',t);
   execute format('create policy command_admin_allow on public.%I for all to authenticated using(public.is_admin()) with check(public.is_admin())',t);
  end if;
 end loop;
end $$;
alter table public.crm_leads enable row level security;
revoke all on table public.crm_leads from public,anon;
revoke truncate,trigger,references on table public.crm_leads from authenticated;
grant select,insert,update,delete on table public.crm_leads to authenticated;
drop policy if exists command_only_leads on public.crm_leads;
create policy command_only_leads on public.crm_leads as restrictive for all to public using(public.is_admin()) with check(public.is_admin());
drop policy if exists command_only_vat on public.vat_bills;
create policy command_only_vat on public.vat_bills as restrictive for all to public using(public.is_admin()) with check(public.is_admin());
drop policy if exists command_only_outgoing_vat on public.outgoing_vat_bills;
create policy command_only_outgoing_vat on public.outgoing_vat_bills as restrictive for all to public using(public.is_admin()) with check(public.is_admin());
revoke all on public.orders_syllabus_15_export from public,anon,authenticated;
revoke execute on function public.get_latest_enrollment_id_for_checkout(text) from public, anon, authenticated;

drop policy if exists published_story on public.gyanhub_stories;
create policy published_story on public.gyanhub_stories as restrictive for select to public using(status='published' or author_id=auth.uid() or public.is_admin());
drop policy if exists public_review_submission on public.reviews;
create policy public_review_submission on public.reviews as restrictive for insert to public with check(status='pending' or public.is_admin());
drop policy if exists published_syllabus on public.syllabi_v2;
create policy published_syllabus on public.syllabi_v2 as restrictive for select to public using(status='active' or public.is_admin());
drop policy if exists published_online_course on public.online_courses_v2;
create policy published_online_course on public.online_courses_v2 as restrictive for select to public using(is_active or public.is_admin());
drop policy if exists published_physical_course on public.physicalcourses;
create policy published_physical_course on public.physicalcourses as restrictive for select to public using(is_active or public.is_admin());
drop policy if exists published_recording on public.recordings;
create policy published_recording on public.recordings as restrictive for select to public using(is_active or public.is_admin());
revoke select on public.recordings from public,anon,authenticated;
revoke select(recording_link) on public.recordings from public,anon,authenticated;
grant select(category,course_hours,course_name,cover_pic_url,created_at,demo_video_url,description,difficulty_level,discount,enrolled_students,faqs,id,is_active,learning_outcomes,rating,standard_fee,syllabus_url,updated_at) on public.recordings to anon,authenticated;
revoke select on public.course_batches_v2 from public,anon,authenticated;
revoke select(online_class_link,google_classroom_link,whatsapp_group_link) on public.course_batches_v2 from public,anon,authenticated;
grant select(id,syllabus_id,batch_no,course_name,start_datetime,timing,is_active,created_at) on public.course_batches_v2 to anon,authenticated;
create or replace function public.student_learning_batches()
returns table(id uuid,syllabus_id integer,batch_no integer,start_datetime timestamptz,timing text,google_classroom_link text,whatsapp_group_link text)
language sql stable security definer set search_path='' as $$
 select distinct b.id,b.syllabus_id,b.batch_no,b.start_datetime::timestamptz,b.timing::text,
 case when e.is_confirmed and payment.full_payment then b.google_classroom_link end,
 case when e.is_confirmed and payment.full_payment then b.whatsapp_group_link end
 from public.enrollments_v2 e join public.course_batches_v2 b on b.id=e.batch_id
 cross join lateral (select coalesce(bool_and(coalesce(o.remaining_amount<=0 and o.pending_amount=0 and lower(o.status) in ('confirmed','verified'),false)),false) full_payment
 from public.orders_v2 o where o.enrollment_id=e.id and o.deleted is not true) payment
 where e.deleted is not true and public.owns_learning_record(e.user_id,e.email)
$$;
revoke all on function public.student_learning_batches() from public,anon;
grant execute on function public.student_learning_batches() to authenticated;
create or replace function public.published_batch_enrollment_count(batch uuid) returns bigint language sql stable security definer set search_path='' as $$
 select count(*) from public.enrollments_v2 e join public.course_batches_v2 b on b.id=e.batch_id where b.id=batch and b.is_active and e.is_confirmed and e.deleted is not true
$$;
revoke all on function public.published_batch_enrollment_count(uuid) from public;
grant execute on function public.published_batch_enrollment_count(uuid) to anon,authenticated;
revoke execute on function public.submit_vat_bill_payment(text,uuid,numeric,text) from public,anon,authenticated;
drop policy if exists receipt_uploads_server_only on storage.objects;
create policy receipt_uploads_server_only on storage.objects as restrictive for insert to anon,authenticated with check(bucket_id not in ('others','VATBILLS','vat_bill_receipts'));
revoke execute on function public.activate_premium_subscription(p_user_id uuid, p_transaction_id uuid, p_months_to_add integer) from public,anon,authenticated;
alter function public.activate_premium_subscription(p_user_id uuid, p_transaction_id uuid, p_months_to_add integer) set search_path=pg_catalog,public,pg_temp;
revoke execute on function public.assign_latest_batch_no() from public,anon,authenticated;
alter function public.assign_latest_batch_no() set search_path=pg_catalog,public,pg_temp;
revoke execute on function public.auto_fetch_tutor_avatar() from public,anon,authenticated;
alter function public.auto_fetch_tutor_avatar() set search_path=pg_catalog,public,pg_temp;
revoke execute on function public.check_rapid_fire_access(p_user_id uuid) from public,anon,authenticated;
alter function public.check_rapid_fire_access(p_user_id uuid) set search_path=pg_catalog,public,pg_temp;
revoke execute on function public.get_active_exam_session(p_user_id uuid) from public,anon,authenticated;
alter function public.get_active_exam_session(p_user_id uuid) set search_path=pg_catalog,public,pg_temp;
alter function public.get_latest_enrollment_id_for_checkout(search_email text) set search_path=pg_catalog,public,pg_temp;
alter function public.get_public_vat_bill(p_bill_no text, p_token uuid) set search_path=pg_catalog,public,pg_temp;
revoke execute on function public.get_user_leaderboard_rank(p_user_id uuid, p_timeframe text) from public,anon,authenticated;
alter function public.get_user_leaderboard_rank(p_user_id uuid, p_timeframe text) set search_path=pg_catalog,public,pg_temp;
revoke execute on function public.get_user_weaknesses(p_user_id uuid) from public,anon,authenticated;
alter function public.get_user_weaknesses(p_user_id uuid) set search_path=pg_catalog,public,pg_temp;
revoke execute on function public.handle_new_user() from public,anon,authenticated;
alter function public.handle_new_user() set search_path=pg_catalog,public,pg_temp;
-- Keep the hardened is_admin search_path from migration 1.
revoke execute on function public.log_question_attempt(p_user_id uuid, p_questions_added integer) from public,anon,authenticated;
alter function public.log_question_attempt(p_user_id uuid, p_questions_added integer) set search_path=pg_catalog,public,pg_temp;
revoke execute on function public.rls_auto_enable() from public,anon,authenticated;
revoke execute on function public.submit_and_grade_exam(p_session_id uuid, p_user_answers jsonb) from public,anon,authenticated;
alter function public.submit_and_grade_exam(p_session_id uuid, p_user_answers jsonb) set search_path=pg_catalog,public,pg_temp;
alter function public.submit_vat_bill_payment(p_bill_no text, p_token uuid, p_amount numeric, p_screenshot_url text) set search_path=pg_catalog,public,pg_temp;
-- TRUNCATE is independent of row policies. Browser clients only require row operations.
revoke truncate,trigger,references on public.contact_inquiries, public.course_batches_v2, public.crm_leads, public.enrollments_v2, public.gyanhub_accounting, public.gyanhub_stories, public.messages, public.newsletter_subscribers, public.online_courses_v2, public.online_tutors, public.orders_v2, public.outgoing_vat_bills, public.physical_leads, public.physicalcourses, public.recordings, public.reviews, public.syllabi_v2, public.tutors, public.vat_bills from public,anon,authenticated;
-- Both login entry points already call this RPC. The supplied export has no existing definition.
create or replace function public.link_guest_bookings() returns void language plpgsql security definer set search_path='' as $$
declare account uuid := auth.uid(); address text;
begin
 select lower(btrim(u.email)) into address from auth.users u where u.id=account and u.email_confirmed_at is not null;
 if address is null or address in ('','unknown@gmail.com','student@example.com') then return; end if;
 update public.enrollments_v2 set user_id=account where user_id is null and deleted is not true and lower(btrim(email))=address;
 update public.orders_v2 set user_id=account where user_id is null and deleted is not true and lower(btrim(email))=address;
end $$;
revoke all on function public.link_guest_bookings() from public,anon;
grant execute on function public.link_guest_bookings() to authenticated;
commit;
