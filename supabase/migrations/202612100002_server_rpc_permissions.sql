BEGIN;
CREATE OR REPLACE FUNCTION public.server_verified_email(account_id uuid, candidate_email text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT COALESCE(
        account_id IS NOT NULL
        AND candidate_email IS NOT NULL
        AND lower(btrim(candidate_email)) NOT IN (
            '',
            'unknown@gmail.com',
            'student@example.com'
        )
        AND EXISTS (
            SELECT 1
            FROM auth.users u
            WHERE u.id = account_id
            AND u.email_confirmed_at IS NOT NULL
            AND lower(btrim(u.email)) =
                lower(btrim(candidate_email))
        ),
        false
    );
$function$
;
CREATE OR REPLACE FUNCTION public.my_checkout_orders(item_name text, owner uuid, address text)
 RETURNS TABLE(id uuid, remaining_amount numeric, locked_price numeric, order_type text, pending_amount numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select o.id,o.remaining_amount,o.locked_price,o.order_type,o.pending_amount from public.orders_v2 o
 where public.server_verified_email(owner, address)
 and lower(btrim(address)) not in ('','unknown@gmail.com','student@example.com')
 and o.deleted is not true and o.order_name=item_name and o.remaining_amount>0 and
 (o.user_id=owner or (o.user_id is null and lower(btrim(address)) not in ('','unknown@gmail.com','student@example.com') and lower(btrim(o.email))=lower(btrim(address))))
 order by o.created_at desc limit 2
$function$
;
CREATE OR REPLACE FUNCTION public.reserve_learning_order(kind text, item uuid, learner text, address text, phone text, subject uuid, note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  order_id uuid; enrollment uuid; lead uuid; batch public.course_batches_v2%rowtype;
  physical public.physicalcourses%rowtype; title text; fee numeric;
begin
  address := lower(btrim(address));
  if nullif(address,'') is null or address in ('unknown@gmail.com','student@example.com') or length(address)>254 or position('@' in address)<2
    or nullif(btrim(learner),'') is null or nullif(btrim(phone),'') is null then raise exception 'Missing booking details'; end if;
  if subject is not null and not public.server_verified_email(subject, address) then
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
end $function$
;
CREATE OR REPLACE FUNCTION public.reserve_recording_order(owner uuid, address text, item_name text, fee numeric, learner text, phone text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare target uuid;
begin
 address := lower(btrim(address));
 if owner is null or address is null or address in ('','unknown@gmail.com','student@example.com')
 or fee is null or fee <= 0 or fee::text in ('NaN','Infinity','-Infinity')
 or nullif(btrim(item_name),'') is null or nullif(btrim(learner),'') is null
 or nullif(btrim(phone),'') is null
 or not public.server_verified_email(owner, address)
 then raise exception 'Invalid recording reservation'; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner::text||item_name,0));
 select o.id into target from public.orders_v2 o where o.user_id=owner and o.order_name=item_name and o.order_type='recording' and o.deleted is not true and o.remaining_amount>0 order by o.created_at desc limit 1;
 if target is null then
 insert into public.orders_v2(user_id,order_type,order_name,locked_price,paid_amount,full_name,email,whatsapp_number,status) values(owner,'recording',item_name,fee,0,learner,address,phone,'pending') returning id into target;
 end if;
 return target;
end $function$
;
ALTER FUNCTION public.server_verified_email(uuid,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.server_verified_email(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.server_verified_email(uuid,text) TO service_role;
COMMIT;
