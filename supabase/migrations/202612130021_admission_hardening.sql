BEGIN;

CREATE OR REPLACE FUNCTION public.recover_desk_order(
    kind text,
    admission uuid,
    fee numeric,
    received numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    e public.enrollments_v2%ROWTYPE;
    p public.physical_leads%ROWTYPE;
    course_title text;
    new_id uuid;
BEGIN
    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR fee IS NULL
       OR received IS NULL
       OR fee NOT BETWEEN 0.01 AND 99999999.99
       OR received NOT BETWEEN 0 AND fee
       OR round(fee, 2) <> fee
       OR round(received, 2) <> received
    THEN
        RAISE EXCEPTION 'Invalid recovery details'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        SELECT * INTO e
        FROM public.enrollments_v2
        WHERE id = admission
          AND deleted = false
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active enrollment not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2
            WHERE enrollment_id = admission
        ) THEN
            RAISE EXCEPTION 'Existing order history requires review'
                USING ERRCODE = '23505';
        END IF;

        SELECT b.course_name INTO STRICT course_title
        FROM public.course_batches_v2 b
        WHERE b.id = e.batch_id;

        INSERT INTO public.orders_v2 (
            enrollment_id,
            user_id,
            full_name,
            email,
            whatsapp_number,
            order_type,
            order_name,
            locked_price,
            paid_amount,
            pending_amount,
            status,
            notes
        )
        VALUES (
            e.id,
            e.user_id,
            e.full_name,
            e.email,
            e.whatsapp_number,
            'Online Course',
            course_title,
            fee,
            received,
            0,
            CASE
                WHEN received = fee THEN 'verified'
                ELSE 'pending'
            END,
            e.remarks
        )
        RETURNING id INTO new_id;

    ELSE

        SELECT * INTO p
        FROM public.physical_leads
        WHERE id = admission
          AND deleted = false
          AND status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active physical booking not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2
            WHERE leads_id = admission
        ) THEN
            RAISE EXCEPTION 'Existing order history requires review'
                USING ERRCODE = '23505';
        END IF;

        INSERT INTO public.orders_v2 (
            leads_id,
            full_name,
            email,
            whatsapp_number,
            order_type,
            order_name,
            locked_price,
            paid_amount,
            pending_amount,
            status,
            notes
        )
        VALUES (
            p.id,
            p.full_name,
            p.email,
            p.phone,
            'Physical Class',
            p.course_title,
            fee,
            received,
            0,
            CASE
                WHEN received = fee THEN 'verified'
                ELSE 'pending'
            END,
            p.remarks
        )
        RETURNING id INTO new_id;

    END IF;

    RETURN new_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.recover_desk_order(
    text, uuid, numeric, numeric
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.recover_desk_order(
    text, uuid, numeric, numeric
) TO service_role;





-- Prevent ordinary notes from introducing reserved audit markers.
CREATE OR REPLACE FUNCTION public.desk_plain_note(content text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
    SELECT cardinality(
        public.desk_audit_markers(content)
    ) = 0;
$function$;

REVOKE ALL ON FUNCTION public.desk_plain_note(text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.desk_plain_note(text)
TO service_role;

create or replace function public.create_desk_admission(
  request_id uuid, kind text, course text, batch_no integer, batch_id uuid,
  learner text, phone text, address text, fee numeric, reported numeric, note text,
  registrar boolean default false
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  physical public.physicalcourses%rowtype;
  item uuid;
  admission uuid;
  title text;
  digits text;
  digest_value bytea;
  linked public.orders_v2%rowtype;
begin
  address := lower(nullif(btrim(address),''));
  learner := btrim(learner);
  phone := btrim(phone);
  digits := regexp_replace(phone,'[^0-9]','','g');
  note := btrim(coalesce(note,''));
  if registrar is null or request_id is null or kind is null or kind not in ('online','physical')
    or course is null or batch_no is null or batch_no < 1
    or learner is null or learner !~ '[^[:space:]]' or length(learner)>254
    or phone is null or phone !~ '^[+]?[0-9 ().-]+$' or length(phone)>40
    or length(digits) not between 7 and 15
    or (kind='online' and (address is null or batch_id is null))
    or (kind='physical' and batch_id is not null)
    or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or address in ('unknown@gmail.com','student@example.com') or length(address)>254
    or fee is null or reported is null or fee not between 0 and 99999999.99
    or reported not between 0 and fee or fee<>round(fee,2) or reported<>round(reported,2)
    or length(note)>2000 or not public.desk_plain_note(note) then
    raise exception 'Invalid admission' using errcode='22023';
  end if;

  if position('||' in note)>0 or note ~ E'[\r\n]' then
    raise exception 'Admission note must be a single line'
      using errcode='22023';
  end if;

  digest_value := sha256(convert_to(jsonb_build_array(kind,course,batch_no,batch_id,
      learner,phone,address,fee,reported,note,registrar)::text,'UTF8'));
  insert into public.admission_requests values(request_id,digest_value,now())
    on conflict do nothing;
  if not found then
    if exists(select from public.admission_requests r where r.request_id=create_desk_admission.request_id
      and r.fingerprint=digest_value) then return true; end if;
    raise exception 'Conflicting retry' using errcode='23505';
  end if;

  note := case when registrar then null
               when note='' then 'Added by Priya Mam'
               else 'Added by Priya Mam — '||note end;
  item := case when kind='online' then batch_id else course::uuid end;
  -- Share the website reservation lock for email owners. Also serialize walk-ins
  -- with and without email for the same normalized phone + name.
  if address is not null then
    perform pg_advisory_xact_lock(hashtextextended(kind||item::text||address,0));
  end if;
  if kind='online' then
    select c.name into strict title from public.online_courses_v2 c
      join public.course_batches_v2 b on b.syllabus_id=c.syllabus_id
      where b.id=item and b.batch_no=create_desk_admission.batch_no
        and c.syllabus_id=course::integer for share of b,c;
    if exists(select from public.enrollments_v2 e where not e.deleted and e.batch_id=item
      and lower(btrim(e.email))=address) then
      raise exception 'Existing enrollment' using errcode='23505';
    end if;
    insert into public.enrollments_v2(batch_id,full_name,email,whatsapp_number,is_confirmed)
      values(item,learner,address,phone,false) returning id into admission;
    insert into public.orders_v2(enrollment_id,order_type,order_name,full_name,email,
        whatsapp_number,locked_price,paid_amount,pending_amount,status,notes)
      values(admission,'Online Course',title,learner,address,phone,fee,0,reported,'pending',note);
    select * into strict linked from public.orders_v2 o where o.enrollment_id=admission;
  else
    select * into strict physical from public.physicalcourses c where c.id=item for share;
    if physical.batch_no is distinct from batch_no and not exists(
        select from public.physical_leads p where p.course_id=item and not p.deleted
          and p.batch_no=create_desk_admission.batch_no) then
      raise exception 'Unknown batch' using errcode='22023';
    end if;
    digits := regexp_replace(digits,'^977([0-9]{10})$','\1');
    perform pg_advisory_xact_lock(hashtextextended(item::text||digits||lower(learner),1));
    if exists(select from public.physical_leads p where not p.deleted and p.course_id=item
      and p.batch_no=create_desk_admission.batch_no and
      (lower(btrim(p.email))=address or (lower(btrim(p.full_name))=lower(learner)
        and regexp_replace(regexp_replace(p.phone,'[^0-9]','','g'),'^977([0-9]{10})$','\1')=digits))) then
      raise exception 'Existing lead' using errcode='23505';
    end if;
    insert into public.physical_leads(course_id,course_code,course_title,category,full_name,
        phone,email,office_location,course_price,discount_price,booking_amount,source,status,
        batch_no,remarks,is_confirmed)
      values(item,coalesce(physical.course_code,''),physical.title,physical.category,learner,
        phone,address,coalesce(physical.location,'Kathmandu'),physical.price,fee,reported,
        'Walk-in','booked',batch_no,note,false) returning id into admission;
    -- Missing or extra trigger output must abort the entire request.
    select * into strict linked from public.orders_v2 o where o.leads_id=admission for update;
    if linked.status is distinct from 'pending' or linked.paid_amount<>0 or linked.pending_amount<>0 then
      raise exception 'Unexpected initial order';
    end if;
    update public.orders_v2 set locked_price=fee,pending_amount=reported,notes=note
      where id=linked.id returning * into strict linked;
  end if;
  if linked.deleted or linked.status is distinct from 'pending' or linked.paid_amount<>0
    or linked.user_id is not null or linked.email is distinct from address
    or linked.whatsapp_number is distinct from phone or linked.full_name is distinct from learner
    or linked.pending_amount<>reported or linked.locked_price<>fee
    or (kind='online' and (linked.leads_id is not null or linked.order_type<>'Online Course'))
    or (kind='physical' and (linked.enrollment_id is not null or linked.order_type<>'Physical Class'
      or linked.leads_id is distinct from admission)) then
    raise exception 'Unexpected order';
  end if;
  -- The authenticated Registrar route alone opts into manual verification.
  if registrar then
    update public.orders_v2 set paid_amount=reported,pending_amount=0,status='verified'
      where id=linked.id returning * into strict linked;
    if linked.status is distinct from 'verified' or linked.paid_amount<>reported or linked.pending_amount<>0 then
      raise exception 'Manual verification failed';
    end if;
    if kind='online' then
      update public.enrollments_v2 set is_confirmed=true where id=admission;
    else
      update public.physical_leads set is_confirmed=true,remarks='Manually added by Admin' where id=admission;
    end if;
    if not found then raise exception 'Missing admission'; end if;
  end if;
  return true;
end $$;

REVOKE ALL ON FUNCTION public.create_desk_admission(
    uuid,text,text,integer,uuid,text,text,text,
    numeric,numeric,text,boolean
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_desk_admission(
    uuid,text,text,integer,uuid,text,text,text,
    numeric,numeric,text,boolean
) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;