BEGIN;

-- Admission reviews only. Keep ordinary invoice edits and confirmation guarded.
CREATE FUNCTION public.moderate_desk_admission(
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
  IF NOT public.desk_has_pending_request(o.notes) THEN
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
    IF payment_decision <> 'retain' OR confirmation_action <> 'keep' OR
       num_nonnulls(fee,received,learner,address,phone,online_batch,physical_batch,new_order_name)>0 THEN
      RAISE EXCEPTION 'Declining cannot change booking or payment details.' USING ERRCODE='22023';
    END IF;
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

  audit := jsonb_build_object('booking',booking,'invoice_before',jsonb_build_object(
    'name',o.full_name,'email',o.email,'phone',o.whatsapp_number,'title',o.order_name,
    'fee',o.locked_price,'paid',o.paid_amount,'pending',o.pending_amount,'status',o.status),
    'payment',payment_decision,'paid',paid,'pending',pending,'status',state,
    'confirmation_action',confirmation_action,'confirmed',final_confirmed);
  IF approve THEN
    audit := audit || jsonb_build_object('name',learner,'email',address,'phone',phone,
      'title',new_order_name,'fee',fee,'batch',coalesce(online_batch::text,physical_batch::text));
  END IF;
  history := concat_ws(E'\n',nullif(o.notes,''),format('[%s by Admin · %s] %s',
    CASE WHEN approve THEN 'Approved' ELSE 'Declined' END,clock_timestamp(),
    replace(audit::text,'|','\u007c')));
  IF length(history)>20000 THEN
    RAISE EXCEPTION 'Audit history would exceed 20,000 characters. Arrange archival review first.' USING ERRCODE='22023';
  END IF;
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
NOTIFY pgrst, 'reload schema';
COMMIT;
