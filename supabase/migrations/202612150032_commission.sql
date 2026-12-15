BEGIN;

-- Admission reviews only. Keep ordinary invoice edits and confirmation guarded.
CREATE OR REPLACE FUNCTION public.moderate_desk_admission(
  target uuid, reviewed_at timestamptz, expected_booking jsonb,
  expected_paid numeric, expected_pending numeric, approve boolean,
  payment_decision text, confirmation_action text, fee numeric, received numeric,
  learner text, address text, phone text, online_batch uuid,
  physical_batch integer, new_order_name text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  o public.orders_v2%rowtype;
  e public.enrollments_v2%rowtype;
  p public.physical_leads%rowtype;
  booking jsonb;
  paid numeric;
  pending numeric;
  state text;
  final_confirmed boolean;
  digits text;
  audit jsonb;
  history text;
BEGIN
  SELECT * INTO o FROM public.orders_v2 WHERE id=target AND NOT deleted FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active invoice unavailable. Refresh the queue.' USING ERRCODE='P0002';
  END IF;
  IF reviewed_at IS NULL OR reviewed_at IS DISTINCT FROM coalesce(o.updated_at,o.created_at)
     OR expected_paid IS DISTINCT FROM o.paid_amount OR expected_pending IS DISTINCT FROM o.pending_amount THEN
    RAISE EXCEPTION 'Invoice or payment changed. Refresh and review again.' USING ERRCODE='40001';
  END IF;
  IF NOT EXISTS(SELECT FROM public.desk_review_events WHERE invoice=target AND resolution IS NULL)
     AND NOT public.desk_has_pending_request(o.notes) THEN
    RAISE EXCEPTION 'This request has already been resolved. Refresh the queue.' USING ERRCODE='40001';
  END IF;

  IF o.order_type IN ('Online Course','enrollment') AND o.enrollment_id IS NOT NULL AND o.leads_id IS NULL THEN
    SELECT * INTO e FROM public.enrollments_v2 WHERE id=o.enrollment_id AND NOT deleted FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Online booking unavailable.' USING ERRCODE='P0002'; END IF;
    booking := jsonb_build_object('id',e.id,'name',e.full_name,'email',e.email,'phone',e.whatsapp_number,
      'batch',e.batch_id,'confirmed',coalesce(e.is_confirmed,false));
  ELSIF o.order_type='Physical Class' AND o.leads_id IS NOT NULL AND o.enrollment_id IS NULL THEN
    SELECT * INTO p FROM public.physical_leads WHERE id=o.leads_id AND NOT deleted AND status<>'cancelled' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Physical booking unavailable or cancelled.' USING ERRCODE='P0002'; END IF;
    booking := jsonb_build_object('id',p.id,'name',p.full_name,'email',p.email,'phone',p.phone,
      'batch',p.batch_no,'confirmed',coalesce(p.is_confirmed,false),'course',p.course_id,
      'status',p.status,'fee',p.discount_price,'deposit',p.booking_amount);
  ELSE
    RAISE EXCEPTION 'Review the invoice linkage before moderation.' USING ERRCODE='22023';
  END IF;
  IF booking IS DISTINCT FROM expected_booking THEN
    RAISE EXCEPTION 'Booking changed. Refresh and review the original details.' USING ERRCODE='40001';
  END IF;
  IF EXISTS (SELECT FROM public.orders_v2 x WHERE NOT x.deleted AND x.id<>target
      AND (x.enrollment_id=e.id OR x.leads_id=p.id)) THEN
    RAISE EXCEPTION 'Multiple active invoices. Reconcile the booking first.' USING ERRCODE='22023';
  END IF;

  paid := o.paid_amount;
  pending := o.pending_amount;
  state := o.status;
  IF approve IS NULL OR payment_decision IS NULL OR confirmation_action IS NULL
     OR confirmation_action NOT IN ('keep','confirm','unconfirm') THEN
    RAISE EXCEPTION 'Choose an admission and payment decision.' USING ERRCODE='22023';
  END IF;
  final_confirmed := CASE confirmation_action
    WHEN 'confirm' THEN true WHEN 'unconfirm' THEN false
    ELSE (booking->>'confirmed')::boolean END;
  IF NOT approve THEN
    IF confirmation_action <> 'keep' OR
       num_nonnulls(fee,learner,address,phone,online_batch,physical_batch,new_order_name)>0 THEN
      RAISE EXCEPTION 'Declining details cannot change student or confirmation fields.' USING ERRCODE='22023';
    END IF;
    fee := o.locked_price;
  ELSE
    learner := btrim(learner);
    address := lower(btrim(address));
    phone := btrim(phone);
    new_order_name := btrim(new_order_name);
    digits := regexp_replace(phone,'[^0-9]','','g');
    IF num_nulls(learner,phone,address,new_order_name)>0 OR length(learner) NOT BETWEEN 1 AND 254
       OR length(new_order_name) NOT BETWEEN 1 AND 254
       OR concat(learner,address,phone,new_order_name) ~ '[[:cntrl:]|]'
       OR learner ~ '["—→]' OR address ~ '["—→]' THEN
      RAISE EXCEPTION 'Enter a name and invoice title. Remove control characters and audit separators.' USING ERRCODE='22023';
    END IF;
    IF phone !~ '^[+]?[0-9 ().-]+$' OR length(phone)>40 OR length(digits) NOT BETWEEN 7 AND 15 THEN
      RAISE EXCEPTION 'Enter a phone number with 7 to 15 digits.' USING ERRCODE='22023';
    END IF;
    IF length(address)>254 OR address IN ('unknown@gmail.com','student@example.com') OR
       ((e.id IS NOT NULL OR address<>'') AND address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN
      RAISE EXCEPTION 'Enter a valid email. Only physical bookings may omit it.' USING ERRCODE='22023';
    END IF;
    address := nullif(address,'');
  END IF;
  IF approve OR payment_decision<>'retain' OR received IS NOT NULL THEN
    IF fee IS NULL OR fee NOT BETWEEN 0 AND 99999999.99 OR round(fee,2)<>fee THEN
      RAISE EXCEPTION 'Enter a nonnegative fee with up to two decimals.' USING ERRCODE='22023';
    END IF;
    IF num_nulls(paid,pending,state)>0 OR paid NOT BETWEEN 0 AND 99999999.99
       OR pending NOT BETWEEN 0 AND 99999999.99 OR (pending>0 AND state<>'pending') THEN
      RAISE EXCEPTION 'Inconsistent payment history. Reconcile this invoice first.' USING ERRCODE='22023';
    END IF;
    -- Only correction accepts a replacement cumulative total. Never add a submitted total.
    IF payment_decision<>'correct' AND received IS NOT NULL THEN
      RAISE EXCEPTION 'Choose correction to change the verified total.' USING ERRCODE='22023';
    END IF;
    IF payment_decision IN ('verify','reject') THEN
      IF pending<=0 THEN RAISE EXCEPTION 'No pending payment. Retain or enter a corrected total.' USING ERRCODE='22023'; END IF;
      IF payment_decision='verify' THEN paid := paid + pending; END IF;
      pending := 0;
      -- Reject only the claim. An unpaid admission remains open for payment.
      state := CASE WHEN paid>0 THEN 'verified' ELSE 'pending' END;
    ELSIF payment_decision='correct' THEN
      paid := received;
      pending := 0;
      state := CASE WHEN paid>0 THEN 'verified' ELSE 'pending' END;
    ELSIF payment_decision<>'retain' THEN
      RAISE EXCEPTION 'Select a valid payment decision.' USING ERRCODE='22023';
    END IF;
    IF paid IS NULL OR paid NOT BETWEEN 0 AND fee OR round(paid,2)<>paid OR paid+pending>fee THEN
      RAISE EXCEPTION 'Verified total plus retained pending payment must fit the fee. Correct the amount or review the claim.' USING ERRCODE='22023';
    END IF;
    IF confirmation_action='confirm' AND o.status='rejected' AND state<>'verified' THEN
      RAISE EXCEPTION 'Resolve the previously rejected invoice before confirming.' USING ERRCODE='22023';
    END IF;

  END IF;
  IF approve THEN
    IF e.id IS NOT NULL THEN
      online_batch := coalesce(online_batch,e.batch_id);
      PERFORM 1 FROM public.course_batches_v2 b JOIN public.course_batches_v2 old ON b.syllabus_id=old.syllabus_id
        WHERE old.id=e.batch_id AND b.id=online_batch FOR SHARE OF b,old;
      IF NOT FOUND OR physical_batch IS NOT NULL THEN
        RAISE EXCEPTION 'Select an online batch from the same syllabus.' USING ERRCODE='22023';
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('online'||online_batch::text||address,0));
      IF EXISTS (SELECT FROM public.enrollments_v2 x WHERE NOT x.deleted AND x.id<>e.id
          AND x.batch_id=online_batch AND lower(btrim(x.email))=address) THEN
        RAISE EXCEPTION 'Duplicate enrollment' USING ERRCODE='23505';
      END IF;
      UPDATE public.enrollments_v2 SET full_name=learner,email=address,whatsapp_number=phone,
        batch_id=online_batch,is_confirmed=final_confirmed WHERE id=e.id;
    ELSE
      physical_batch := coalesce(physical_batch,p.batch_no);
      PERFORM 1 FROM public.physicalcourses c WHERE c.id=p.course_id AND
        (c.batch_no=physical_batch OR EXISTS (SELECT FROM public.physical_leads x
          WHERE NOT x.deleted AND x.course_id=c.id AND x.batch_no=physical_batch)) FOR SHARE;
      IF NOT FOUND OR physical_batch IS NULL OR physical_batch<1 OR online_batch IS NOT NULL THEN
        RAISE EXCEPTION 'Select a current or existing batch for this physical course.' USING ERRCODE='22023';
      END IF;
      digits := regexp_replace(digits,'^977([0-9]{10})$','\1');
      IF address IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('physical'||p.course_id::text||address,0));
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended(p.course_id::text||digits||lower(learner),1));
      IF EXISTS (SELECT FROM public.physical_leads x WHERE NOT x.deleted AND x.id<>p.id
          AND x.course_id=p.course_id AND x.batch_no=physical_batch AND (lower(btrim(x.email))=address OR
          (lower(btrim(x.full_name))=lower(learner) AND
           regexp_replace(regexp_replace(x.phone,'[^0-9]','','g'),'^977([0-9]{10})$','\1')=digits))) THEN
        RAISE EXCEPTION 'Duplicate walk-in' USING ERRCODE='23505';
      END IF;
      UPDATE public.physical_leads SET full_name=learner,email=address,phone=moderate_desk_admission.phone,
        batch_no=physical_batch,discount_price=fee,booking_amount=paid+pending,
        status=CASE WHEN paid>0 AND p.status<>'enrolled' THEN 'deposit_paid'
                    WHEN paid=0 AND p.status='deposit_paid' THEN 'booked' ELSE p.status END,
        is_confirmed=final_confirmed,updated_at=clock_timestamp()
        WHERE id=p.id;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Booking update failed.' USING ERRCODE='P0002'; END IF;
  END IF;

  IF NOT approve AND payment_decision<>'retain' AND p.id IS NOT NULL THEN
    UPDATE public.physical_leads SET booking_amount=paid+pending,
      status=CASE WHEN paid>0 AND p.status<>'enrolled' THEN 'deposit_paid'
                  WHEN paid=0 AND p.status='deposit_paid' THEN 'booked' ELSE p.status END,
      updated_at=clock_timestamp() WHERE id=p.id;
  END IF;
  -- Only the first resolution of the intake decides attribution approval.
  UPDATE public.desk_commissions SET eligibility=CASE WHEN approve THEN 'approved' ELSE 'declined' END
    WHERE admission=e.id AND invoice=o.id AND eligibility='pending' AND settlement IS NULL;
  audit := jsonb_build_object('at',clock_timestamp(),'details_accepted',approve,'booking',booking,'invoice_before',jsonb_build_object(
    'name',o.full_name,'email',o.email,'phone',o.whatsapp_number,'title',o.order_name,
    'fee',o.locked_price,'paid',o.paid_amount,'pending',o.pending_amount,'status',o.status),
    'payment',payment_decision,'paid',paid,'pending',pending,'status',state,
    'confirmation_action',confirmation_action,'confirmed',final_confirmed);
  IF approve THEN
    audit := audit || jsonb_build_object('name',learner,'email',address,'phone',phone,
      'title',new_order_name,'fee',fee,'batch',coalesce(online_batch::text,physical_batch::text));
  END IF;
  UPDATE public.desk_review_events SET resolution=audit WHERE invoice=target AND resolution IS NULL;
  history := concat_ws(E'\n',nullif(o.notes,''),format('[%s by Admin · %s] %s',
    CASE WHEN approve THEN 'Approved' ELSE 'Declined' END,clock_timestamp(),
    replace(audit::text,'|','\u007c')));
  history := public.desk_fit_history(target,history);
  UPDATE public.orders_v2 SET notes=history,updated_at=clock_timestamp(),
    full_name=CASE WHEN approve THEN learner ELSE o.full_name END,
    email=CASE WHEN approve THEN address ELSE o.email END,
    whatsapp_number=CASE WHEN approve THEN phone ELSE o.whatsapp_number END,
    order_name=coalesce(new_order_name,o.order_name),locked_price=coalesce(fee,o.locked_price),
    paid_amount=paid,pending_amount=pending,status=state WHERE id=target;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice update failed.' USING ERRCODE='P0002'; END IF;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.moderate_desk_admission(uuid,timestamptz,jsonb,numeric,numeric,boolean,text,text,numeric,numeric,text,text,text,uuid,integer,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_desk_admission(uuid,timestamptz,jsonb,numeric,numeric,boolean,text,text,numeric,numeric,text,text,text,uuid,integer,text)
  TO service_role;

-- One-time reconciliation. Retain ambiguous IDs privately, never infer a debt
-- from a mention inside a comment, update request or JSON resolution.
CREATE TABLE public.desk_commission_review (
  invoice uuid PRIMARY KEY, admission uuid, reason text NOT NULL,
  decision text, registrar text, evidence text, reviewed_at timestamptz
);
ALTER TABLE public.desk_commission_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.desk_commission_review FROM PUBLIC,anon,authenticated,service_role;

CREATE TEMP TABLE historical_intake ON COMMIT DROP AS
WITH candidates AS (
 SELECT o.id invoice,o.enrollment_id admission,o.created_at,o.notes,
  public.desk_audit_markers(o.notes) markers,e.remarks,
  regexp_replace(lower(o.notes),'[^a-z]','','g') folded,
  e.created_at booked, e.is_confirmed, e.deleted OR o.deleted archived,
  o.order_type,o.status,o.leads_id,
  (SELECT count(*) FROM public.orders_v2 x WHERE x.enrollment_id=o.enrollment_id) siblings,
  (SELECT count(*) FROM regexp_split_to_table(o.notes,E'\\n|\\|\\|') l
    WHERE btrim(l) ~* '^added by[[:space:]]') origins,
  (SELECT count(*) FROM regexp_split_to_table(o.notes,E'\\n|\\|\\|') l
    WHERE btrim(l) ~* '^Commission paid to Priya Mam$') paid_count
 FROM public.orders_v2 o LEFT JOIN public.enrollments_v2 e ON e.id=o.enrollment_id
 WHERE o.enrollment_id IS NOT NULL AND regexp_replace(lower(concat_ws(' ',o.notes,e.remarks)),'[^a-z]','','g')
   ~ '(addedby|priya|commiss|comission|reception)'
   AND NOT EXISTS(SELECT FROM public.desk_commissions c WHERE c.invoice=o.id)
), classified AS (
 SELECT *, (SELECT m FROM unnest(markers) WITH ORDINALITY a(m,n)
   WHERE m ~ '^\[(Approved|Declined) by Admin' ORDER BY n LIMIT 1) first_resolution
 FROM candidates
)
SELECT *,CASE
 WHEN booked IS NULL OR order_type NOT IN ('Online Course','enrollment') OR leads_id IS NOT NULL
      OR siblings<>1 THEN 'Check enrollment and invoice links'
 WHEN regexp_replace(lower(coalesce(remarks,'')),'[^a-z]','','g') ~ '(addedby|priya|commiss|comission|reception)'
   OR notes ~ '(�|â€|Â|Ã|â†)' OR notes ~ U&'[\00A0\200B-\200D\FEFF]'
   OR regexp_count(folded,'addedby')<>1 THEN 'Check legacy attribution or encoding'
 WHEN origins<>1 OR markers[1] !~ '^Added by Priya Mam( — .+)?$'
      OR NOT starts_with(btrim(notes),'Added by Priya Mam') THEN 'Uncertain original staff attribution'
 WHEN abs(extract(epoch FROM created_at-booked))>300 OR created_at IS NULL THEN 'Check booking and invoice timestamps'
 WHEN paid_count>1 OR regexp_count(folded,'(commiss|comission)')<>paid_count THEN 'Check possible prior settlement'
 WHEN paid_count=0 AND (archived OR status IS NULL OR status='rejected') THEN 'Inactive or rejected invoice'
 WHEN paid_count=0 AND regexp_count(folded,'(approved|declined)byadmin') <>
    (SELECT count(*) FROM unnest(markers) m WHERE m ~ '^\[(Approved|Declined) by Admin · [^]]+\]') THEN 'Check malformed decision'
 WHEN paid_count=0 AND first_resolution IS NOT NULL AND first_resolution !~ '^\[(Approved|Declined) by Admin · [^]]+\]' THEN 'Unrecognized decision format'
 WHEN paid_count=0 AND first_resolution IS NULL AND is_confirmed THEN 'Confirmed without admission decision'
 END reason
FROM classified;
INSERT INTO public.desk_commission_review(invoice,admission,reason) SELECT invoice,admission,reason FROM historical_intake WHERE reason IS NOT NULL;
INSERT INTO public.desk_commissions(admission,invoice,attribution,eligibility,created_at,settlement,paid_by)
SELECT admission,invoice,'historical',
 CASE WHEN first_resolution LIKE '[Declined%' THEN 'declined'
      WHEN first_resolution LIKE '[Approved%' OR paid_count=1 THEN 'approved' ELSE 'pending' END,
 created_at, CASE WHEN paid_count=1 THEN gen_random_uuid() END,
 CASE WHEN paid_count=1 THEN 'Historical marker' END
FROM historical_intake WHERE reason IS NULL;

-- Operator only, after a documented Registrar decision. No HTTP role may
-- manufacture historical credit. Paid evidence may only be recorded or excluded.
CREATE FUNCTION public.reconcile_desk_commission(target uuid, version_at timestamptz,
  outcome text, reviewer text, proof text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders_v2%rowtype; e public.enrollments_v2%rowtype; r public.desk_commission_review%rowtype;
BEGIN
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=target FOR UPDATE;
  SELECT * INTO STRICT r FROM public.desk_commission_review WHERE invoice=target FOR UPDATE;
  IF r.decision IS NOT NULL OR version_at IS NULL OR version_at IS DISTINCT FROM coalesce(o.updated_at,o.created_at) THEN
    RAISE EXCEPTION 'Refresh reconciliation evidence.' USING ERRCODE='40001';
  END IF;
  IF outcome IS NULL OR outcome NOT IN ('approve','paid','exclude') OR
     nullif(trim(reviewer),'') IS NULL OR nullif(trim(proof),'') IS NULL THEN
    RAISE EXCEPTION 'Record a Registrar, evidence and explicit decision.' USING ERRCODE='22023';
  END IF;
  IF outcome<>'exclude' THEN
    SELECT * INTO STRICT e FROM public.enrollments_v2 WHERE id=r.admission FOR UPDATE;
    IF o.enrollment_id IS DISTINCT FROM e.id OR o.leads_id IS NOT NULL OR o.order_type NOT IN ('Online Course','enrollment')
      OR EXISTS(SELECT FROM public.orders_v2 WHERE enrollment_id=e.id AND id<>target AND NOT deleted)
      OR (outcome='approve' AND (e.is_confirmed IS DISTINCT FROM true OR e.deleted OR o.deleted OR o.status IS NULL OR o.status NOT IN ('pending','verified')
        OR public.desk_has_pending_request(o.notes)
        OR EXISTS(SELECT FROM public.desk_review_events WHERE invoice=target AND resolution IS NULL)
        OR (SELECT CASE WHEN m ILIKE '[Declined%' THEN 'Declined' ELSE 'Approved' END FROM unnest(public.desk_audit_markers(o.notes)) WITH ORDINALITY a(m,n)
          WHERE m ~* '^\[(Approved|Declined) by Admin' ORDER BY n LIMIT 1) IS NOT DISTINCT FROM 'Declined'
        OR regexp_replace(lower(concat_ws(' ',o.notes,e.remarks)),'[^a-z]','','g') ~ '(commission|comission)paid')) THEN
      RAISE EXCEPTION 'Check admission eligibility, prior settlement and invoice links.' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.desk_commissions(admission,invoice,attribution,eligibility,created_at,settlement,paid_by)
      VALUES(e.id,target,'historical','approved',o.created_at,CASE WHEN outcome='paid' THEN gen_random_uuid() END,
        CASE WHEN outcome='paid' THEN 'Historical evidence reviewed by '||reviewer END);
  END IF;
  UPDATE public.desk_commission_review SET decision=outcome,registrar=reviewer,evidence=proof,reviewed_at=clock_timestamp()
    WHERE invoice=target;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_desk_commission(uuid,timestamptz,text,text,text)
 FROM PUBLIC,anon,authenticated,service_role;

-- Eligibility is re-evaluated at read and settlement, including later unconfirm/archive.
CREATE VIEW public.desk_commission_status AS
SELECT c.admission,c.invoice,c.amount,c.settlement,c.paid_at,c.paid_by,
 e.full_name,b.course_name,b.batch_no,e.created_at AS booked_at,coalesce(o.updated_at,o.created_at) AS version,
 CASE WHEN c.settlement IS NOT NULL THEN 'paid'
      WHEN c.eligibility='declined' OR e.deleted IS DISTINCT FROM false OR o.deleted IS DISTINCT FROM false
       OR o.status IS NULL OR o.status='rejected' OR o.enrollment_id IS DISTINCT FROM c.admission
       OR o.leads_id IS NOT NULL OR o.order_type NOT IN ('Online Course','enrollment') OR b.id IS NULL
       OR EXISTS(SELECT FROM public.orders_v2 x WHERE x.enrollment_id=e.id AND NOT x.deleted AND x.id<>o.id)
        THEN 'excluded'
      WHEN c.eligibility='approved' AND e.is_confirmed THEN 'payable' ELSE 'pending' END AS eligibility_status
FROM public.desk_commissions c JOIN public.enrollments_v2 e ON e.id=c.admission
 JOIN public.orders_v2 o ON o.id=c.invoice LEFT JOIN public.course_batches_v2 b ON b.id=e.batch_id;
REVOKE ALL ON public.desk_commission_status FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.desk_commission_summary(registrar boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('rate',100,'eligible',count(*),
   'pending',coalesce(sum(amount) FILTER(WHERE eligibility_status='pending'),0),
   'payable',coalesce(sum(amount) FILTER(WHERE eligibility_status='payable'),0),
   'rows',coalesce(jsonb_agg(jsonb_build_object('name',full_name,'course',course_name,'batch',batch_no,
     'date',booked_at,'amount',amount,'status',eligibility_status) ||
     CASE WHEN registrar THEN jsonb_build_object('id',admission,'version',version,'paidAt',paid_at,
       'settlement',settlement,'actor',paid_by) ELSE '{}'::jsonb END ORDER BY booked_at DESC,admission),'[]'::jsonb))
   || CASE WHEN registrar THEN jsonb_build_object('paid',coalesce(sum(amount) FILTER(WHERE eligibility_status='paid'),0))
      ELSE '{}'::jsonb END
 FROM public.desk_commission_status WHERE eligibility_status IN ('pending','payable')
    OR (registrar AND eligibility_status='paid')
$$;

CREATE FUNCTION public.settle_desk_commissions(selection jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  item record;
  requested integer;
  locked integer := 0;
  group_id uuid := gen_random_uuid();
  stamp timestamptz := clock_timestamp();
  total bigint;
BEGIN
  IF selection IS NULL OR jsonb_typeof(selection)<>'array' THEN
    RAISE EXCEPTION 'Select outstanding commissions.' USING ERRCODE='22023';
  END IF;
  requested := jsonb_array_length(selection);
  IF requested<1 OR requested<>(SELECT count(DISTINCT id) FROM jsonb_to_recordset(selection) AS s(id uuid)) THEN
    RAISE EXCEPTION 'Select each booking once.' USING ERRCODE='22023';
  END IF;
  -- Same lock order as moderation. A wait is followed by a fresh eligibility check.
  FOR item IN SELECT o.id FROM jsonb_to_recordset(selection) AS s(id uuid)
    JOIN public.desk_commissions c ON c.admission=s.id JOIN public.orders_v2 o ON o.id=c.invoice
    ORDER BY o.id FOR UPDATE OF o LOOP locked := locked+1; END LOOP;
  PERFORM e.id FROM jsonb_to_recordset(selection) AS s(id uuid)
    JOIN public.enrollments_v2 e ON e.id=s.id ORDER BY e.id FOR UPDATE OF e;
  PERFORM c.admission FROM jsonb_to_recordset(selection) AS s(id uuid)
    JOIN public.desk_commissions c ON c.admission=s.id ORDER BY c.admission FOR UPDATE OF c;
  IF locked<>requested OR requested<>(SELECT count(*) FROM jsonb_to_recordset(selection) AS s(id uuid,version timestamptz)
    JOIN public.desk_commission_status v ON v.admission=s.id AND v.version=s.version
    WHERE v.eligibility_status='payable') THEN
    RAISE EXCEPTION 'Selection changed, already paid or ineligible. Refresh before settling.' USING ERRCODE='40001';
  END IF;
  WITH settled AS (
    UPDATE public.desk_commissions c SET settlement=group_id,paid_at=stamp,paid_by='Registrar'
    FROM jsonb_to_recordset(selection) AS s(id uuid) WHERE c.admission=s.id AND c.settlement IS NULL
    RETURNING c.amount
  ) SELECT count(*),sum(amount) INTO locked,total FROM settled;
  IF locked<>requested THEN RAISE EXCEPTION 'Settlement changed.' USING ERRCODE='40001'; END IF;
  UPDATE public.orders_v2 o SET notes=public.desk_fit_history(o.id,concat_ws(E'\n',nullif(o.notes,''),'Commission paid to Priya Mam')),
    updated_at=clock_timestamp() FROM public.desk_commissions c WHERE c.invoice=o.id AND c.settlement=group_id;
  GET DIAGNOSTICS locked=ROW_COUNT;
  IF locked<>requested THEN RAISE EXCEPTION 'Could not append settlement history. Check note capacity.' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('count',locked,'total',total,'settlement',group_id);
END $$;
REVOKE ALL ON FUNCTION public.desk_commission_summary(boolean),public.settle_desk_commissions(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.desk_commission_summary(boolean),public.settle_desk_commissions(jsonb) TO service_role;
-- Read only the fields printed on a single, unambiguous active invoice.
CREATE FUNCTION public.desk_invoice(target uuid, admission uuid, kind text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders_v2%rowtype;
BEGIN
  SELECT * INTO o FROM public.orders_v2 WHERE id=target AND NOT deleted;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF kind='online' AND o.enrollment_id=admission AND o.leads_id IS NULL AND
     o.order_type IN ('Online Course','enrollment') AND EXISTS(
      SELECT FROM public.enrollments_v2 WHERE id=admission AND NOT deleted) THEN
    NULL;
  ELSIF kind='physical' AND o.leads_id=admission AND o.enrollment_id IS NULL AND
    o.order_type='Physical Class' AND EXISTS(
      SELECT FROM public.physical_leads WHERE id=admission AND NOT deleted AND status<>'cancelled') THEN
    NULL;
  ELSE RETURN NULL;
  END IF;
  IF EXISTS(SELECT FROM public.orders_v2 WHERE id<>target AND NOT deleted
    AND (enrollment_id=o.enrollment_id OR leads_id=o.leads_id)) THEN
    RAISE EXCEPTION 'Ambiguous booking link.' USING ERRCODE='22023';
  END IF;
  RETURN jsonb_build_object('id',o.id,'bill_no',o.bill_no,'full_name',o.full_name,'email',o.email,
    'whatsapp_number',o.whatsapp_number,'order_type',o.order_type,'order_name',o.order_name,
    'status',o.status,'created_at',o.created_at,'locked_price',o.locked_price,'paid_amount',o.paid_amount,
    'pending_amount',o.pending_amount,'remaining_amount',o.remaining_amount);
END $$;
REVOKE ALL ON FUNCTION public.desk_invoice(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.desk_invoice(uuid,uuid,text) TO service_role;

-- The definer of submit_desk_details can still use the checked legacy formatter.
REVOKE ALL ON FUNCTION public.request_desk_update(text,uuid,uuid,timestamptz,text,text,text,numeric,numeric,text),
 public.resolve_desk_change(uuid,timestamptz,boolean,numeric,numeric,text,text,text,uuid,integer,text,text)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.require_closed_review(target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE content text;
BEGIN
  SELECT notes INTO STRICT content FROM public.orders_v2 WHERE id=target AND NOT deleted FOR UPDATE;
  IF public.desk_has_pending_request(content) OR EXISTS(
    SELECT FROM public.desk_review_events WHERE invoice=target AND resolution IS NULL) THEN
    RAISE EXCEPTION 'Resolve the open request in Moderation first.' USING ERRCODE='P3201';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.require_closed_review(uuid) FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION public.edit_desk_order(uuid,timestamptz,numeric,numeric) RENAME TO legacy_edit_desk_order;
REVOKE ALL ON FUNCTION public.legacy_edit_desk_order(uuid,timestamptz,numeric,numeric) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.edit_desk_order(target uuid, reviewed_at timestamptz, fee numeric, received numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM public.require_closed_review(target);
  RETURN public.legacy_edit_desk_order(target,reviewed_at,fee,received);
END $$;
REVOKE ALL ON FUNCTION public.edit_desk_order(uuid,timestamptz,numeric,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.edit_desk_order(uuid,timestamptz,numeric,numeric) TO service_role;

ALTER FUNCTION public.confirm_desk_admission(uuid,timestamptz) RENAME TO legacy_confirm_desk_admission;
REVOKE ALL ON FUNCTION public.legacy_confirm_desk_admission(uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.confirm_desk_admission(target uuid, reviewed_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM public.require_closed_review(target);
  RETURN public.legacy_confirm_desk_admission(target,reviewed_at);
END $$;
REVOKE ALL ON FUNCTION public.confirm_desk_admission(uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_desk_admission(uuid,timestamptz) TO service_role;

ALTER FUNCTION public.set_desk_confirmation(text,uuid,uuid,timestamptz,boolean,boolean) RENAME TO legacy_set_desk_confirmation;
REVOKE ALL ON FUNCTION public.legacy_set_desk_confirmation(text,uuid,uuid,timestamptz,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.set_desk_confirmation(kind text, admission uuid, target uuid, reviewed_at timestamptz, expected_confirmed boolean, desired_confirmed boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM public.require_closed_review(target);
  RETURN public.legacy_set_desk_confirmation(kind,admission,target,reviewed_at,expected_confirmed,desired_confirmed);
END $$;
REVOKE ALL ON FUNCTION public.set_desk_confirmation(text,uuid,uuid,timestamptz,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_desk_confirmation(text,uuid,uuid,timestamptz,boolean,boolean) TO service_role;

ALTER FUNCTION public.verify_desk_payment(uuid,numeric,timestamptz,text) RENAME TO legacy_verify_desk_payment;
REVOKE ALL ON FUNCTION public.legacy_verify_desk_payment(uuid,numeric,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.verify_desk_payment(target uuid, expected numeric, reviewed_at timestamptz, decision text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders_v2%rowtype;
BEGIN
  PERFORM public.require_closed_review(target);
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=target AND NOT deleted;
  IF (o.enrollment_id IS NOT NULL OR o.leads_id IS NOT NULL) AND
     (EXISTS(SELECT FROM public.desk_review_events WHERE invoice=target)
       OR cardinality(public.desk_audit_markers(o.notes))>0) THEN
    IF num_nulls(decision,reviewed_at,expected,o.paid_amount,o.pending_amount,o.locked_price)>0
      OR decision NOT IN ('verify','reject') OR reviewed_at IS DISTINCT FROM coalesce(o.updated_at,o.created_at)
      OR o.status IS DISTINCT FROM 'pending' OR expected NOT BETWEEN 0.01 AND 99999999.99
      OR expected<>o.pending_amount OR o.paid_amount<0 OR o.locked_price NOT BETWEEN 0 AND 99999999.99
      OR o.paid_amount+expected>o.locked_price THEN
      RAISE EXCEPTION 'Review payment again.' USING ERRCODE='22023';
    END IF;
    IF o.enrollment_id IS NOT NULL THEN
      PERFORM FROM public.enrollments_v2 WHERE id=o.enrollment_id AND NOT deleted FOR UPDATE;
    ELSE
      PERFORM FROM public.physical_leads WHERE id=o.leads_id AND NOT deleted AND status<>'cancelled' FOR UPDATE;
    END IF;
    IF NOT FOUND OR public.desk_invoice(target,coalesce(o.enrollment_id,o.leads_id),
      CASE WHEN o.enrollment_id IS NULL THEN 'physical' ELSE 'online' END) IS NULL THEN
      RAISE EXCEPTION 'Review linked booking.' USING ERRCODE='22023';
    END IF;
    IF o.leads_id IS NOT NULL AND decision='verify' THEN
      UPDATE public.physical_leads SET status='deposit_paid',updated_at=clock_timestamp()
        WHERE id=o.leads_id AND status NOT IN ('enrolled','deposit_paid');
    END IF;
    UPDATE public.orders_v2 SET pending_amount=0,
      paid_amount=paid_amount+CASE WHEN decision='verify' THEN expected ELSE 0 END,
      status=CASE WHEN decision='verify' OR paid_amount>0 THEN 'verified' ELSE 'pending' END,
      notes=public.desk_fit_history(target,concat_ws(E'\n',nullif(o.notes,''),'[Desk activity] '||
        jsonb_build_object('type','decision','payment',decision,'amount',expected,'at',clock_timestamp())::text)),
      updated_at=clock_timestamp() WHERE id=target;
    RETURN true;
  END IF;
  RETURN public.legacy_verify_desk_payment(target,expected,reviewed_at,decision);
END $$;
REVOKE ALL ON FUNCTION public.verify_desk_payment(uuid,numeric,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.verify_desk_payment(uuid,numeric,timestamptz,text) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
