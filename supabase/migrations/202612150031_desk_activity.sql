BEGIN;

CREATE OR REPLACE FUNCTION public.desk_audit_markers(content text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
    SELECT coalesce(
        array_agg(s.line ORDER BY s.pos),
        ARRAY[]::text[]
    )
    FROM (
        SELECT
            regexp_replace(
                part,
                '^[[:space:]]+|[[:space:]]+$',
                '',
                'g'
            ) AS line,
            pos
        FROM regexp_split_to_table(
            coalesce(content, ''),
            E'\\n|[[:space:]]*\\|\\|[[:space:]]*'
        ) WITH ORDINALITY AS t(part, pos)
    ) s
    WHERE s.line ~* '^(\[?Update Request|Added by[[:space:]]|\[Approved by Admin|\[Declined by Admin|Commission paid to Priya Mam|\[Desk activity)';
$function$;


-- No API table grants. Only the desk operations below can create these rows.
CREATE TABLE public.desk_review_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice uuid NOT NULL REFERENCES public.orders_v2(id),
  activity text NOT NULL CHECK(activity IN ('intake','details','payment')),
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  submitted_by text NOT NULL DEFAULT 'priya_mam' CHECK(submitted_by='priya_mam'),
  changes jsonb NOT NULL,
  resolution jsonb
);
CREATE INDEX desk_review_invoice ON public.desk_review_events(invoice,id);
ALTER TABLE public.desk_review_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.desk_review_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.desk_review_events TO service_role;

CREATE TABLE public.desk_receipts (
  request_id uuid PRIMARY KEY,
  invoice uuid NOT NULL REFERENCES public.orders_v2(id),
  amount numeric(10,2) NOT NULL CHECK(amount>0 AND amount<=99999999.99),
  reviewed_at timestamptz,
  reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reported_by text NOT NULL DEFAULT 'priya_mam' CHECK(reported_by='priya_mam')
);
CREATE TABLE public.desk_commissions (
  admission uuid PRIMARY KEY REFERENCES public.enrollments_v2(id),
  invoice uuid NOT NULL UNIQUE REFERENCES public.orders_v2(id),
  staff text NOT NULL DEFAULT 'priya_mam' CHECK(staff='priya_mam'),
  amount integer NOT NULL DEFAULT 100 CHECK(amount=100),
  attribution text NOT NULL CHECK(attribution IN ('intake','historical')),
  eligibility text NOT NULL DEFAULT 'pending' CHECK(eligibility IN ('pending','approved','declined')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  paid_at timestamptz,
  paid_by text,
  settlement uuid,
  CHECK ((settlement IS NULL AND paid_at IS NULL AND paid_by IS NULL)
      OR (settlement IS NOT NULL AND paid_by IS NOT NULL AND (paid_at IS NOT NULL OR attribution='historical')))
);
ALTER TABLE public.desk_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.desk_commissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.desk_receipts,public.desk_commissions FROM PUBLIC,anon,authenticated,service_role;

-- Keep 021's intake validation, idempotency, reservation locks and trigger checks.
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
  if not registrar then
    insert into public.desk_review_events(invoice,activity,changes)
      values(linked.id,'intake',jsonb_build_object('name',learner,'phone',phone,'email',address,
        'fee',fee,'reported',reported,'request',request_id));
    if kind='online' then
      insert into public.desk_commissions(admission,invoice,attribution) values(admission,linked.id,'intake');
    end if;
    if reported>0 then
      insert into public.desk_receipts(request_id,invoice,amount) values(request_id,linked.id,reported);
    end if;
    -- Keep the legacy marker intact. Never infer money from this presentation snapshot.
    if reported>0 or note<>'Added by Priya Mam' then
      update public.orders_v2 set notes=note||E'\n[Desk activity] '||
        replace(jsonb_build_object('type','intake','at',clock_timestamp(),'amount',reported,
          'phone',phone,'email',address)::text,'|','\u007c') where id=linked.id;
    end if;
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


-- 028 defines the protected cascade handlers but assumes base triggers exist.
-- Keep existing installations and attach only missing handlers.
DO $$
BEGIN
  IF NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.enrollments_v2'::regclass
    AND tgfoid='public.handle_enrollment_soft_delete()'::regprocedure) THEN
    CREATE TRIGGER desk_enrollment_archive BEFORE UPDATE OF deleted ON public.enrollments_v2
      FOR EACH ROW EXECUTE FUNCTION public.handle_enrollment_soft_delete();
  END IF;
  IF NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.physical_leads'::regclass
    AND tgfoid='public.handle_physical_lead_soft_delete()'::regprocedure) THEN
    CREATE TRIGGER desk_physical_archive BEFORE UPDATE OF deleted ON public.physical_leads
      FOR EACH ROW EXECUTE FUNCTION public.handle_physical_lead_soft_delete();
  END IF;
END $$;

-- The short notes projection may roll over. Store the complete pre-compaction
-- stream, including any legacy free text, in the same locked transaction.
CREATE TABLE public.desk_history_pages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice uuid NOT NULL REFERENCES public.orders_v2(id),
  archived_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  content text NOT NULL
);
CREATE INDEX desk_history_invoice ON public.desk_history_pages(invoice,id);
ALTER TABLE public.desk_history_pages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.desk_history_pages FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.desk_fit_history(target uuid, content text, reserve integer DEFAULT 0)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE compact text;
BEGIN
  IF coalesce(length(content),0)+reserve<=20000 THEN RETURN content; END IF;
  WITH lines AS (
    SELECT part,n,btrim(part) AS marker FROM regexp_split_to_table(content,E'\\n|\\|\\|')
      WITH ORDINALITY AS t(part,n)
  ), boundary AS (
    SELECT max(n) AS closed FROM lines WHERE marker ~ '^\[(Approved|Declined) by Admin'
  )
  SELECT string_agg(part,E'\n' ORDER BY n) INTO compact FROM lines,boundary
    WHERE closed IS NULL OR n>=closed OR marker !~* '^(\[?Update Request|\[(Approved|Declined) by Admin|\[Desk activity)';
  IF length(compact)+reserve>20000 OR
     public.desk_has_pending_request(compact) IS DISTINCT FROM public.desk_has_pending_request(content) THEN
    RAISE EXCEPTION 'Notes full. Resolve open requests or archive ordinary notes with Registrar before retrying.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.desk_history_pages(invoice,content) VALUES(target,content);
  RETURN compact;
END $$;
REVOKE ALL ON FUNCTION public.desk_fit_history(uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;

-- All financial writers, including verification and checkout, use this invariant.
CREATE FUNCTION public.sync_physical_balance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.deleted OR NEW.leads_id IS NULL OR NEW.order_type<>'Physical Class' OR
    (NEW.locked_price,NEW.paid_amount,NEW.pending_amount) IS NOT DISTINCT FROM
    (OLD.locked_price,OLD.paid_amount,OLD.pending_amount) THEN RETURN NEW; END IF;
  PERFORM FROM public.physical_leads WHERE id=NEW.leads_id AND NOT deleted AND status<>'cancelled' FOR UPDATE;
  IF NOT FOUND OR NEW.enrollment_id IS NOT NULL OR EXISTS(SELECT FROM public.orders_v2
      WHERE leads_id=NEW.leads_id AND id<>NEW.id AND NOT deleted) THEN
    RAISE EXCEPTION 'Check active physical booking and invoice links.' USING ERRCODE='22023';
  END IF;
  UPDATE public.physical_leads SET discount_price=NEW.locked_price,
    booking_amount=NEW.paid_amount+NEW.pending_amount,updated_at=clock_timestamp()
    WHERE id=NEW.leads_id AND (discount_price,booking_amount) IS DISTINCT FROM
      (NEW.locked_price,NEW.paid_amount+NEW.pending_amount);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_physical_balance() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER sync_physical_balance AFTER UPDATE OF locked_price,paid_amount,pending_amount
  ON public.orders_v2 FOR EACH ROW EXECUTE FUNCTION public.sync_physical_balance();

-- Reception detail changes cannot propose money received or write ordinary notes.
CREATE FUNCTION public.submit_desk_details(kind text, admission uuid, target uuid, reviewed_at timestamptz,
  learner text, address text, phone text, fee numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders_v2%rowtype;
BEGIN
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=target AND NOT deleted FOR UPDATE;
  IF reviewed_at IS NULL OR reviewed_at IS DISTINCT FROM coalesce(o.updated_at,o.created_at) THEN
    RAISE EXCEPTION 'Invoice changed. Refresh and reopen.' USING ERRCODE='40001';
  END IF;
  IF length(o.notes)>17500 THEN
    UPDATE public.orders_v2 SET notes=public.desk_fit_history(target,o.notes,2500),updated_at=clock_timestamp()
      WHERE id=target RETURNING updated_at INTO reviewed_at;
  END IF;
  PERFORM public.request_desk_update(kind,admission,target,reviewed_at,learner,address,phone,fee,o.paid_amount,'');
  INSERT INTO public.desk_review_events(invoice,activity,changes)
    VALUES(target,'details',jsonb_strip_nulls(jsonb_build_object(
      'full_name',nullif(trim(learner),coalesce(o.full_name,'')),
      'email',nullif(trim(address),coalesce(o.email,'')),
      'whatsapp_number',nullif(trim(phone),coalesce(o.whatsapp_number,'')),
      'locked_price',nullif(fee,o.locked_price))));
  RETURN true;
END $$;

CREATE FUNCTION public.report_desk_payment(kind text, admission uuid, target uuid, reviewed_at timestamptz,
  request_id uuid, amount numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  o public.orders_v2%rowtype;
  receipt public.desk_receipts%rowtype;
  history text;
  stamp timestamptz := clock_timestamp();
BEGIN
  IF request_id IS NULL OR amount IS NULL OR amount NOT BETWEEN 0.01 AND 99999999.99 OR round(amount,2)<>amount THEN
    RAISE EXCEPTION 'Enter a positive amount with up to two decimals.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=target AND NOT deleted FOR UPDATE;
  SELECT * INTO receipt FROM public.desk_receipts r WHERE r.request_id=report_desk_payment.request_id;
  IF FOUND THEN
    IF receipt.invoice=target AND receipt.reviewed_at=reviewed_at AND receipt.amount=amount AND
      ((kind='online' AND o.enrollment_id=admission) OR (kind='physical' AND o.leads_id=admission)) THEN
      RETURN true;
    END IF;
    RAISE EXCEPTION 'Conflicting payment retry.' USING ERRCODE='23505';
  END IF;
  IF reviewed_at IS NULL OR reviewed_at IS DISTINCT FROM coalesce(o.updated_at,o.created_at) THEN
    RAISE EXCEPTION 'Invoice changed. Refresh and check pending reports.' USING ERRCODE='40001';
  END IF;
  IF kind='online' AND o.order_type IN ('Online Course','enrollment') AND admission=o.enrollment_id AND o.leads_id IS NULL THEN
    PERFORM id FROM public.enrollments_v2 WHERE id=admission AND NOT deleted FOR UPDATE;
  ELSIF kind='physical' AND o.order_type='Physical Class' AND admission=o.leads_id AND o.enrollment_id IS NULL THEN
    PERFORM id FROM public.physical_leads WHERE id=admission AND NOT deleted AND status<>'cancelled' FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'Invalid invoice link.' USING ERRCODE='22023';
  END IF;
  IF NOT FOUND OR EXISTS(SELECT FROM public.orders_v2 x WHERE NOT x.deleted AND x.id<>target
    AND (x.enrollment_id=o.enrollment_id OR x.leads_id=o.leads_id)) THEN
    RAISE EXCEPTION 'Missing booking or duplicate invoice. Contact Registrar.' USING ERRCODE='22023';
  END IF;
  IF num_nulls(o.status,o.paid_amount,o.pending_amount,o.locked_price)>0 OR o.status NOT IN ('pending','verified')
    OR (o.pending_amount>0 AND o.status<>'pending') OR o.paid_amount<0 OR o.pending_amount<0
    OR o.locked_price NOT BETWEEN 0 AND 99999999.99 OR o.paid_amount+o.pending_amount+amount>o.locked_price THEN
    RAISE EXCEPTION 'Review the invoice and report only the balance after pending payments.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.desk_receipts(request_id,invoice,amount,reported_at,reviewed_at) VALUES(request_id,target,amount,stamp,reviewed_at);
  INSERT INTO public.desk_review_events(invoice,activity,changes)
    VALUES(target,'payment',jsonb_build_object('request',request_id,'reported',amount));
  history := concat_ws(E'\n',nullif(o.notes,''),'[Update Request by Priya Mam · '||
    to_char(stamp AT TIME ZONE 'Asia/Kathmandu','YYYY-MM-DD HH24:MI:SS')||'] — Payment: '||
    jsonb_build_object('id',request_id,'amount',amount,'at',stamp)::text);
  history := public.desk_fit_history(target,history);
  UPDATE public.orders_v2 SET pending_amount=o.pending_amount+amount,status='pending',
    notes=history,updated_at=clock_timestamp() WHERE id=target;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.submit_desk_details(text,uuid,uuid,timestamptz,text,text,text,numeric),
 public.report_desk_payment(text,uuid,uuid,timestamptz,uuid,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_desk_details(text,uuid,uuid,timestamptz,text,text,text,numeric),
 public.report_desk_payment(text,uuid,uuid,timestamptz,uuid,numeric) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
