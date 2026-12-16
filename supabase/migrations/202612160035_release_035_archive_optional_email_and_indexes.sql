-- ============================================================================
-- GyanHub Release 035 — Archive Hardening, Optional Email & Performance Indexes
-- ============================================================================
-- Atomic migration:
--   1. Allow NULL email on enrollments_v2 (optional email for online admissions)
--      and update create_desk_admission, moderate_desk_admission,
--      request_desk_update, and edit_desk_order_details without fake emails.
--   2. Harden archive_desk_record with explicit payment/commission/review
--      protections, clear error messages, and support for active bookings
--      without a linked active invoice.
--   3. Add targeted indexes for CRM latest-2000/today queries, active online
--      order lookups (commission/moderation/archive), and open review events.
-- ============================================================================

BEGIN;

-- 1. Optional email on online admissions (never use placeholder emails)
ALTER TABLE public.enrollments_v2
  ALTER COLUMN email DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.create_desk_admission(
  request_id uuid, kind text, course text, batch_no integer, batch_id uuid,
  learner text, phone text, address text, fee numeric, reported numeric, note text,
  registrar boolean DEFAULT false
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  physical public.physicalcourses%rowtype;
  item uuid;
  admission uuid;
  title text;
  digits text;
  norm_digits text;
  digest_value bytea;
  linked public.orders_v2%rowtype;
BEGIN
  address := lower(nullif(btrim(address), ''));
  learner := btrim(learner);
  phone := btrim(phone);
  digits := regexp_replace(phone, '[^0-9]', '', 'g');
  norm_digits := regexp_replace(digits, '^977([0-9]{10})$', '\1');
  note := btrim(coalesce(note, ''));

  IF registrar IS NULL OR request_id IS NULL OR kind IS NULL OR kind NOT IN ('online', 'physical')
    OR course IS NULL OR batch_no IS NULL OR batch_no < 1
    OR learner IS NULL OR learner !~ '[^[:space:]]' OR length(learner) > 254
    OR phone IS NULL OR phone !~ '^[+]?[0-9 ().-]+$' OR length(phone) > 40
    OR length(digits) NOT BETWEEN 7 AND 15
    OR (kind = 'online' AND batch_id IS NULL)
    OR (kind = 'physical' AND batch_id IS NOT NULL)
    OR (address IS NOT NULL AND (
      address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      OR address IN ('unknown@gmail.com', 'student@example.com')
      OR length(address) > 254
    ))
    OR fee IS NULL OR reported IS NULL OR fee NOT BETWEEN 0 AND 99999999.99
    OR reported NOT BETWEEN 0 AND fee OR fee <> round(fee, 2) OR reported <> round(reported, 2)
    OR length(note) > 2000 OR NOT public.desk_plain_note(note) THEN
    RAISE EXCEPTION 'Invalid admission' USING ERRCODE = '22023';
  END IF;

  IF position('||' IN note) > 0 OR note ~ E'[\r\n]' THEN
    RAISE EXCEPTION 'Admission note must be a single line' USING ERRCODE = '22023';
  END IF;

  digest_value := sha256(convert_to(jsonb_build_array(kind, course, batch_no, batch_id,
      learner, phone, address, fee, reported, note, registrar)::text, 'UTF8'));
  INSERT INTO public.admission_requests VALUES (request_id, digest_value, now())
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    IF EXISTS (SELECT FROM public.admission_requests r WHERE r.request_id = create_desk_admission.request_id
      AND r.fingerprint = digest_value) THEN RETURN true; END IF;
    RAISE EXCEPTION 'Conflicting retry' USING ERRCODE = '23505';
  END IF;

  note := CASE WHEN registrar THEN NULL
               WHEN note = '' THEN 'Added by Priya Mam'
               ELSE 'Added by Priya Mam — ' || note END;
  item := CASE WHEN kind = 'online' THEN batch_id ELSE course::uuid END;

  -- Serialize same email (if provided) and same normalized phone + name within the same batch/course.
  IF address IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(kind || item::text || address, 0));
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(kind || item::text || norm_digits || lower(learner), 1));

  IF kind = 'online' THEN
    SELECT c.name INTO STRICT title FROM public.online_courses_v2 c
      JOIN public.course_batches_v2 b ON b.syllabus_id = c.syllabus_id
      WHERE b.id = item AND b.batch_no = create_desk_admission.batch_no
        AND c.syllabus_id = course::integer FOR SHARE OF b, c;
    IF EXISTS (
      SELECT FROM public.enrollments_v2 e
      WHERE NOT e.deleted AND e.batch_id = item
        AND (
          (address IS NOT NULL AND lower(btrim(e.email)) = address)
          OR (
            lower(btrim(e.full_name)) = lower(learner)
            AND regexp_replace(regexp_replace(coalesce(e.whatsapp_number, ''), '[^0-9]', '', 'g'), '^977([0-9]{10})$', '\1') = norm_digits
          )
        )
    ) THEN
      RAISE EXCEPTION 'Existing enrollment' USING ERRCODE = '23505';
    END IF;
    INSERT INTO public.enrollments_v2(batch_id, full_name, email, whatsapp_number, is_confirmed)
      VALUES (item, learner, address, phone, false) RETURNING id INTO admission;
    INSERT INTO public.orders_v2(enrollment_id, order_type, order_name, full_name, email,
        whatsapp_number, locked_price, paid_amount, pending_amount, status, notes)
      VALUES (admission, 'Online Course', title, learner, address, phone, fee, 0, reported, 'pending', note);
    SELECT * INTO STRICT linked FROM public.orders_v2 o WHERE o.enrollment_id = admission;
  ELSE
    SELECT * INTO STRICT physical FROM public.physicalcourses c WHERE c.id = item FOR SHARE;
    IF physical.batch_no IS DISTINCT FROM batch_no AND NOT EXISTS (
        SELECT FROM public.physical_leads p WHERE p.course_id = item AND NOT p.deleted
          AND p.batch_no = create_desk_admission.batch_no) THEN
      RAISE EXCEPTION 'Unknown batch' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT FROM public.physical_leads p WHERE NOT p.deleted AND p.course_id = item
      AND p.batch_no = create_desk_admission.batch_no AND
      ((address IS NOT NULL AND lower(btrim(p.email)) = address) OR (lower(btrim(p.full_name)) = lower(learner)
        AND regexp_replace(regexp_replace(p.phone, '[^0-9]', '', 'g'), '^977([0-9]{10})$', '\1') = norm_digits))) THEN
      RAISE EXCEPTION 'Existing lead' USING ERRCODE = '23505';
    END IF;
    INSERT INTO public.physical_leads(course_id, course_code, course_title, category, full_name,
        phone, email, office_location, course_price, discount_price, booking_amount, source, status,
        batch_no, remarks, is_confirmed)
      VALUES (item, coalesce(physical.course_code, ''), physical.title, physical.category, learner,
        phone, address, coalesce(physical.location, 'Kathmandu'), physical.price, fee, reported,
        'Walk-in', 'booked', batch_no, note, false) RETURNING id INTO admission;
    SELECT * INTO STRICT linked FROM public.orders_v2 o WHERE o.leads_id = admission FOR UPDATE;
    IF linked.status IS DISTINCT FROM 'pending' OR linked.paid_amount <> 0 OR linked.pending_amount <> 0 THEN
      RAISE EXCEPTION 'Unexpected initial order';
    END IF;
    UPDATE public.orders_v2 SET locked_price = fee, pending_amount = reported, notes = note
      WHERE id = linked.id RETURNING * INTO STRICT linked;
  END IF;

  IF linked.deleted OR linked.status IS DISTINCT FROM 'pending' OR linked.paid_amount <> 0
    OR linked.user_id IS NOT NULL OR linked.email IS DISTINCT FROM address
    OR linked.whatsapp_number IS DISTINCT FROM phone OR linked.full_name IS DISTINCT FROM learner
    OR linked.pending_amount <> reported OR linked.locked_price <> fee
    OR (kind = 'online' AND (linked.leads_id IS NOT NULL OR linked.order_type <> 'Online Course'))
    OR (kind = 'physical' AND (linked.enrollment_id IS NOT NULL OR linked.order_type <> 'Physical Class'
      OR linked.leads_id IS DISTINCT FROM admission)) THEN
    RAISE EXCEPTION 'Unexpected order';
  END IF;

  IF NOT registrar THEN
    INSERT INTO public.desk_review_events(invoice, activity, changes)
      VALUES (linked.id, 'intake', jsonb_build_object('name', learner, 'phone', phone, 'email', address,
        'fee', fee, 'reported', reported, 'request', request_id));
    IF kind = 'online' THEN
      INSERT INTO public.desk_commissions(admission, invoice, attribution) VALUES (admission, linked.id, 'intake');
    END IF;
    IF reported > 0 THEN
      INSERT INTO public.desk_receipts(request_id, invoice, amount) VALUES (request_id, linked.id, reported);
    END IF;
    IF reported > 0 OR note <> 'Added by Priya Mam' THEN
      UPDATE public.orders_v2 SET notes = note || E'\n[Desk activity] ' ||
        replace(jsonb_build_object('type', 'intake', 'at', clock_timestamp(), 'amount', reported,
          'phone', phone, 'email', address)::text, '|', '\u007c') WHERE id = linked.id;
    END IF;
  END IF;

  IF registrar THEN
    UPDATE public.orders_v2 SET paid_amount = reported, pending_amount = 0, status = 'verified'
      WHERE id = linked.id RETURNING * INTO STRICT linked;
    IF linked.status IS DISTINCT FROM 'verified' OR linked.paid_amount <> reported OR linked.pending_amount <> 0 THEN
      RAISE EXCEPTION 'Manual verification failed';
    END IF;
    IF kind = 'online' THEN
      UPDATE public.enrollments_v2 SET is_confirmed = true WHERE id = admission;
    ELSE
      UPDATE public.physical_leads SET is_confirmed = true, remarks = 'Manually added by Admin' WHERE id = admission;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing admission'; END IF;
  END IF;

  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.create_desk_admission(uuid, text, text, integer, uuid, text, text, text, numeric, numeric, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_desk_admission(uuid, text, text, integer, uuid, text, text, text, numeric, numeric, text, boolean)
  TO service_role;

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
  norm_digits text;
  audit jsonb;
  history text;
BEGIN
  SELECT * INTO o FROM public.orders_v2 WHERE id = target AND NOT deleted FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active invoice unavailable. Refresh the queue.' USING ERRCODE = 'P0002';
  END IF;
  IF reviewed_at IS NULL OR reviewed_at IS DISTINCT FROM coalesce(o.updated_at, o.created_at)
     OR expected_paid IS DISTINCT FROM o.paid_amount OR expected_pending IS DISTINCT FROM o.pending_amount THEN
    RAISE EXCEPTION 'Invoice or payment changed. Refresh and review again.' USING ERRCODE = '40001';
  END IF;
  IF NOT EXISTS (SELECT FROM public.desk_review_events WHERE invoice = target AND resolution IS NULL)
     AND NOT public.desk_has_pending_request(o.notes) THEN
    RAISE EXCEPTION 'This request has already been resolved. Refresh the queue.' USING ERRCODE = '40001';
  END IF;

  IF o.order_type IN ('Online Course', 'enrollment') AND o.enrollment_id IS NOT NULL AND o.leads_id IS NULL THEN
    SELECT * INTO e FROM public.enrollments_v2 WHERE id = o.enrollment_id AND NOT deleted FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Online booking unavailable.' USING ERRCODE = 'P0002'; END IF;
    booking := jsonb_build_object('id', e.id, 'name', e.full_name, 'email', e.email, 'phone', e.whatsapp_number,
      'batch', e.batch_id, 'confirmed', coalesce(e.is_confirmed, false));
  ELSIF o.order_type = 'Physical Class' AND o.leads_id IS NOT NULL AND o.enrollment_id IS NULL THEN
    SELECT * INTO p FROM public.physical_leads WHERE id = o.leads_id AND NOT deleted AND status <> 'cancelled' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Physical booking unavailable or cancelled.' USING ERRCODE = 'P0002'; END IF;
    booking := jsonb_build_object('id', p.id, 'name', p.full_name, 'email', p.email, 'phone', p.phone,
      'batch', p.batch_no, 'confirmed', coalesce(p.is_confirmed, false), 'course', p.course_id,
      'status', p.status, 'fee', p.discount_price, 'deposit', p.booking_amount);
  ELSE
    RAISE EXCEPTION 'Review the invoice linkage before moderation.' USING ERRCODE = '22023';
  END IF;
  IF booking IS DISTINCT FROM expected_booking THEN
    RAISE EXCEPTION 'Booking changed. Refresh and review the original details.' USING ERRCODE = '40001';
  END IF;
  IF EXISTS (SELECT FROM public.orders_v2 x WHERE NOT x.deleted AND x.id <> target
      AND (x.enrollment_id = e.id OR x.leads_id = p.id)) THEN
    RAISE EXCEPTION 'Multiple active invoices. Reconcile the booking first.' USING ERRCODE = '22023';
  END IF;

  paid := o.paid_amount;
  pending := o.pending_amount;
  state := o.status;
  IF approve IS NULL OR payment_decision IS NULL OR confirmation_action IS NULL
     OR confirmation_action NOT IN ('keep', 'confirm', 'unconfirm') THEN
    RAISE EXCEPTION 'Choose an admission and payment decision.' USING ERRCODE = '22023';
  END IF;
  final_confirmed := CASE confirmation_action
    WHEN 'confirm' THEN true WHEN 'unconfirm' THEN false
    ELSE (booking->>'confirmed')::boolean END;
  IF NOT approve THEN
    IF confirmation_action <> 'keep' OR
       num_nonnulls(fee, learner, address, phone, online_batch, physical_batch, new_order_name) > 0 THEN
      RAISE EXCEPTION 'Declining details cannot change student or confirmation fields.' USING ERRCODE = '22023';
    END IF;
    fee := o.locked_price;
  ELSE
    learner := btrim(learner);
    address := lower(btrim(coalesce(address, '')));
    phone := btrim(phone);
    new_order_name := btrim(new_order_name);
    digits := regexp_replace(phone, '[^0-9]', '', 'g');
    norm_digits := regexp_replace(digits, '^977([0-9]{10})$', '\1');
    IF num_nulls(learner, phone, new_order_name) > 0 OR length(learner) NOT BETWEEN 1 AND 254
       OR length(new_order_name) NOT BETWEEN 1 AND 254
       OR concat(learner, address, phone, new_order_name) ~ '[[:cntrl:]|]'
       OR learner ~ '["—→]' OR address ~ '["—→]' THEN
      RAISE EXCEPTION 'Enter a name and invoice title. Remove control characters and audit separators.' USING ERRCODE = '22023';
    END IF;
    IF phone !~ '^[+]?[0-9 ().-]+$' OR length(phone) > 40 OR length(digits) NOT BETWEEN 7 AND 15 THEN
      RAISE EXCEPTION 'Enter a phone number with 7 to 15 digits.' USING ERRCODE = '22023';
    END IF;
    IF length(address) > 254 OR address IN ('unknown@gmail.com', 'student@example.com') OR
       (address <> '' AND address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN
      RAISE EXCEPTION 'Enter a valid email address or leave it blank.' USING ERRCODE = '22023';
    END IF;
    address := nullif(address, '');
  END IF;

  IF approve OR payment_decision <> 'retain' OR received IS NOT NULL THEN
    IF fee IS NULL OR fee NOT BETWEEN 0 AND 99999999.99 OR round(fee, 2) <> fee THEN
      RAISE EXCEPTION 'Enter a nonnegative fee with up to two decimals.' USING ERRCODE = '22023';
    END IF;
    IF num_nulls(paid, pending, state) > 0 OR paid NOT BETWEEN 0 AND 99999999.99
       OR pending NOT BETWEEN 0 AND 99999999.99 OR (pending > 0 AND state <> 'pending') THEN
      RAISE EXCEPTION 'Inconsistent payment history. Reconcile this invoice first.' USING ERRCODE = '22023';
    END IF;
    IF payment_decision <> 'correct' AND received IS NOT NULL THEN
      RAISE EXCEPTION 'Choose correction to change the verified total.' USING ERRCODE = '22023';
    END IF;
    IF payment_decision IN ('verify', 'reject') THEN
      IF pending <= 0 THEN RAISE EXCEPTION 'No pending payment. Retain or enter a corrected total.' USING ERRCODE = '22023'; END IF;
      IF payment_decision = 'verify' THEN paid := paid + pending; END IF;
      pending := 0;
      state := CASE WHEN paid > 0 THEN 'verified' ELSE 'pending' END;
    ELSIF payment_decision = 'correct' THEN
      paid := received;
      pending := 0;
      state := CASE WHEN paid > 0 THEN 'verified' ELSE 'pending' END;
    ELSIF payment_decision <> 'retain' THEN
      RAISE EXCEPTION 'Select a valid payment decision.' USING ERRCODE = '22023';
    END IF;
    IF paid IS NULL OR paid NOT BETWEEN 0 AND fee OR round(paid, 2) <> paid OR paid + pending > fee THEN
      RAISE EXCEPTION 'Verified total plus retained pending payment must fit the fee. Correct the amount or review the claim.' USING ERRCODE = '22023';
    END IF;
    IF confirmation_action = 'confirm' AND o.status = 'rejected' AND state <> 'verified' THEN
      RAISE EXCEPTION 'Resolve the previously rejected invoice before confirming.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF approve THEN
    IF e.id IS NOT NULL THEN
      online_batch := coalesce(online_batch, e.batch_id);
      PERFORM 1 FROM public.course_batches_v2 b JOIN public.course_batches_v2 old ON b.syllabus_id = old.syllabus_id
        WHERE old.id = e.batch_id AND b.id = online_batch FOR SHARE OF b, old;
      IF NOT FOUND OR physical_batch IS NOT NULL THEN
        RAISE EXCEPTION 'Select an online batch from the same syllabus.' USING ERRCODE = '22023';
      END IF;
      IF address IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('online' || online_batch::text || address, 0));
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('online' || online_batch::text || norm_digits || lower(learner), 1));
      IF EXISTS (
        SELECT FROM public.enrollments_v2 x
        WHERE NOT x.deleted AND x.id <> e.id AND x.batch_id = online_batch
          AND (
            (address IS NOT NULL AND lower(btrim(x.email)) = address)
            OR (
              lower(btrim(x.full_name)) = lower(learner)
              AND regexp_replace(regexp_replace(coalesce(x.whatsapp_number, ''), '[^0-9]', '', 'g'), '^977([0-9]{10})$', '\1') = norm_digits
            )
          )
      ) THEN
        RAISE EXCEPTION 'Duplicate enrollment' USING ERRCODE = '23505';
      END IF;
      UPDATE public.enrollments_v2 SET full_name = learner, email = address, whatsapp_number = phone,
        batch_id = online_batch, is_confirmed = final_confirmed WHERE id = e.id;
    ELSE
      physical_batch := coalesce(physical_batch, p.batch_no);
      PERFORM 1 FROM public.physicalcourses c WHERE c.id = p.course_id AND
        (c.batch_no = physical_batch OR EXISTS (SELECT FROM public.physical_leads x
          WHERE NOT x.deleted AND x.course_id = c.id AND x.batch_no = physical_batch)) FOR SHARE;
      IF NOT FOUND OR physical_batch IS NULL OR physical_batch < 1 OR online_batch IS NOT NULL THEN
        RAISE EXCEPTION 'Select a current or existing batch for this physical course.' USING ERRCODE = '22023';
      END IF;
      IF address IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('physical' || p.course_id::text || address, 0));
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('physical' || p.course_id::text || norm_digits || lower(learner), 1));
      IF EXISTS (SELECT FROM public.physical_leads x WHERE NOT x.deleted AND x.id <> p.id
          AND x.course_id = p.course_id AND x.batch_no = physical_batch AND (
          (address IS NOT NULL AND lower(btrim(x.email)) = address) OR
          (lower(btrim(x.full_name)) = lower(learner) AND
           regexp_replace(regexp_replace(x.phone, '[^0-9]', '', 'g'), '^977([0-9]{10})$', '\1') = norm_digits))) THEN
        RAISE EXCEPTION 'Duplicate walk-in' USING ERRCODE = '23505';
      END IF;
      UPDATE public.physical_leads SET full_name = learner, email = address, phone = moderate_desk_admission.phone,
        batch_no = physical_batch, discount_price = fee, booking_amount = paid + pending,
        status = CASE WHEN paid > 0 AND p.status <> 'enrolled' THEN 'deposit_paid'
                      WHEN paid = 0 AND p.status = 'deposit_paid' THEN 'booked' ELSE p.status END,
        is_confirmed = final_confirmed, updated_at = clock_timestamp()
        WHERE id = p.id;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Booking update failed.' USING ERRCODE = 'P0002'; END IF;
  END IF;

  IF NOT approve AND payment_decision <> 'retain' AND p.id IS NOT NULL THEN
    UPDATE public.physical_leads SET booking_amount = paid + pending,
      status = CASE WHEN paid > 0 AND p.status <> 'enrolled' THEN 'deposit_paid'
                    WHEN paid = 0 AND p.status = 'deposit_paid' THEN 'booked' ELSE p.status END,
      updated_at = clock_timestamp() WHERE id = p.id;
  END IF;

  UPDATE public.desk_commissions SET eligibility = CASE WHEN approve THEN 'approved' ELSE 'declined' END
    WHERE admission = e.id AND invoice = o.id AND eligibility = 'pending' AND settlement IS NULL;

  audit := jsonb_build_object('at', clock_timestamp(), 'details_accepted', approve, 'booking', booking, 'invoice_before', jsonb_build_object(
    'name', o.full_name, 'email', o.email, 'phone', o.whatsapp_number, 'title', o.order_name,
    'fee', o.locked_price, 'paid', o.paid_amount, 'pending', o.pending_amount, 'status', o.status),
    'payment', payment_decision, 'paid', paid, 'pending', pending, 'status', state,
    'confirmation_action', confirmation_action, 'confirmed', final_confirmed);
  IF approve THEN
    audit := audit || jsonb_build_object('name', learner, 'email', address, 'phone', phone,
      'title', new_order_name, 'fee', fee, 'batch', coalesce(online_batch::text, physical_batch::text));
  END IF;
  UPDATE public.desk_review_events SET resolution = audit WHERE invoice = target AND resolution IS NULL;
  history := concat_ws(E'\n', nullif(o.notes, ''), format('[%s by Admin · %s] %s',
    CASE WHEN approve THEN 'Approved' ELSE 'Declined' END, clock_timestamp(),
    replace(audit::text, '|', '\u007c')));
  history := public.desk_fit_history(target, history);
  UPDATE public.orders_v2 SET notes = history, updated_at = clock_timestamp(),
    full_name = CASE WHEN approve THEN learner ELSE o.full_name END,
    email = CASE WHEN approve THEN address ELSE o.email END,
    whatsapp_number = CASE WHEN approve THEN phone ELSE o.whatsapp_number END,
    order_name = coalesce(new_order_name, o.order_name), locked_price = coalesce(fee, o.locked_price),
    paid_amount = paid, pending_amount = pending, status = state WHERE id = target;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice update failed.' USING ERRCODE = 'P0002'; END IF;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.moderate_desk_admission(uuid, timestamptz, jsonb, numeric, numeric, boolean, text, text, numeric, numeric, text, text, text, uuid, integer, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_desk_admission(uuid, timestamptz, jsonb, numeric, numeric, boolean, text, text, numeric, numeric, text, text, text, uuid, integer, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.request_desk_update(
  kind text, admission uuid, target uuid, reviewed_at timestamptz,
  learner text, address text, phone text, fee numeric, received numeric, reason text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  o public.orders_v2%ROWTYPE;
  changes text[] := ARRAY[]::text[];
  value text;
  audit_line text;
  result text;
  active_orders integer;
BEGIN
  learner := btrim(learner);
  address := btrim(address);
  phone := btrim(phone);
  reason := regexp_replace(reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');

  IF kind IS NULL
     OR kind NOT IN ('online', 'physical')
     OR admission IS NULL
     OR target IS NULL
     OR reviewed_at IS NULL
     OR learner IS NULL
     OR length(learner) NOT BETWEEN 1 AND 254
     OR learner !~ '[^[:space:]]'
     OR address IS NULL
     OR length(address) > 254
     OR phone IS NULL
     OR length(phone) NOT BETWEEN 1 AND 40
     OR phone !~ '^[+]?[0-9 ().-]+$'
     OR regexp_replace(phone, '[^0-9]', '', 'g') !~ '^[0-9]{7,15}$'
     OR reason IS NULL
     OR length(reason) > 1000
     OR fee IS NULL
     OR received IS NULL
     OR fee NOT BETWEEN 0 AND 99999999.99
     OR received NOT BETWEEN 0 AND fee
     OR round(fee, 2) <> fee
     OR round(received, 2) <> received
  THEN
    RAISE EXCEPTION 'Invalid update request' USING ERRCODE = '22023';
  END IF;

  IF address <> ''
     AND address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  THEN
    RAISE EXCEPTION 'Invalid email' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO o FROM public.orders_v2 WHERE id = target AND NOT deleted FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active order unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF reviewed_at IS DISTINCT FROM coalesce(o.updated_at, o.created_at) THEN
    RAISE EXCEPTION 'Order changed. Refresh first.' USING ERRCODE = '40001';
  END IF;

  IF kind = 'online' THEN
    IF o.enrollment_id IS DISTINCT FROM admission
       OR o.leads_id IS NOT NULL
       OR o.order_type NOT IN ('enrollment', 'Online Course') THEN
      RAISE EXCEPTION 'Order link mismatch' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM public.enrollments_v2 WHERE id = admission AND NOT deleted FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Enrollment unavailable' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_orders FROM public.orders_v2 WHERE enrollment_id = admission AND NOT deleted;
  ELSE
    IF o.leads_id IS DISTINCT FROM admission
       OR o.enrollment_id IS NOT NULL
       OR o.order_type <> 'Physical Class' THEN
      RAISE EXCEPTION 'Order link mismatch' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM public.physical_leads WHERE id = admission AND NOT deleted AND status <> 'cancelled' FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Physical booking unavailable' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_orders FROM public.orders_v2 WHERE leads_id = admission AND NOT deleted;
  END IF;

  IF active_orders <> 1 THEN
    RAISE EXCEPTION 'Duplicate order history requires review' USING ERRCODE = '22023';
  END IF;

  FOREACH value IN ARRAY ARRAY[learner, address, phone, reason, o.full_name, o.email, o.whatsapp_number]
  LOOP
    IF value ~ E'[\r\n]'
       OR position('|' IN value) > 0
       OR position('"' IN value) > 0
       OR position(chr(8212) IN value) > 0
       OR position(chr(8594) IN value) > 0
       OR value ~ '[[:cntrl:]]' THEN
      RAISE EXCEPTION 'Invalid audit text' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  IF learner IS DISTINCT FROM coalesce(o.full_name, '') THEN
    changes := array_append(changes, format('Name: "%s" ' || chr(8594) || ' "%s"', coalesce(o.full_name, ''), learner));
  END IF;
  IF address IS DISTINCT FROM coalesce(o.email, '') THEN
    changes := array_append(changes, format('Email: "%s" ' || chr(8594) || ' "%s"', coalesce(o.email, ''), address));
  END IF;
  IF phone IS DISTINCT FROM coalesce(o.whatsapp_number, '') THEN
    changes := array_append(changes, format('Contact: "%s" ' || chr(8594) || ' "%s"', coalesce(o.whatsapp_number, ''), phone));
  END IF;
  IF fee IS DISTINCT FROM o.locked_price THEN
    changes := array_append(changes, format('Locked Fee: Rs.%s ' || chr(8594) || ' Rs.%s', o.locked_price, fee));
  END IF;
  IF received IS DISTINCT FROM o.paid_amount THEN
    changes := array_append(changes, format('Paid Fee: Rs.%s ' || chr(8594) || ' Rs.%s', o.paid_amount, received));
  END IF;

  IF cardinality(changes) = 0 AND reason = '' THEN
    RAISE EXCEPTION 'No requested changes' USING ERRCODE = '22023';
  END IF;

  audit_line := '[Update Request by Priya Mam ' || chr(183) || ' ' ||
    to_char(clock_timestamp() AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD HH24:MI:SS') || ']';
  IF cardinality(changes) > 0 THEN
    audit_line := audit_line || ' ' || chr(8212) || ' ' || array_to_string(changes, ' | ');
  END IF;
  IF reason <> '' THEN
    audit_line := audit_line || ' ' || chr(8212) || ' Note: ' || reason;
  END IF;

  result := concat_ws(E'\n', nullif(o.notes, ''), audit_line);
  IF length(result) > 20000 THEN
    RAISE EXCEPTION 'Note history exceeds limit' USING ERRCODE = '22023';
  END IF;
  IF public.desk_audit_markers(result) IS DISTINCT FROM array_append(public.desk_audit_markers(o.notes), audit_line) THEN
    RAISE EXCEPTION 'Invalid audit history' USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders_v2 SET notes = result, updated_at = clock_timestamp() WHERE id = target;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.request_desk_update(text, uuid, uuid, timestamptz, text, text, text, numeric, numeric, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.edit_desk_order_details(
  target uuid, reviewed_at timestamptz, fee numeric, received numeric,
  learner text, address text, phone text, online_batch uuid,
  physical_batch integer, confirm_admission boolean DEFAULT false
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  o public.orders_v2%ROWTYPE;
BEGIN
  SELECT * INTO o FROM public.orders_v2 WHERE id = target AND deleted = false FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active order not found' USING ERRCODE = 'P0002';
  END IF;

  IF learner IS NULL
     OR length(trim(learner)) NOT BETWEEN 1 AND 254
     OR phone IS NULL
     OR length(trim(phone)) NOT BETWEEN 1 AND 40
     OR address IS NULL
     OR length(address) > 254
     OR confirm_admission IS NULL THEN
    RAISE EXCEPTION 'Invalid student details' USING ERRCODE = '22023';
  END IF;

  PERFORM public.edit_desk_order(target, reviewed_at, fee, received);

  IF o.order_type IN ('enrollment', 'Online Course')
     AND o.enrollment_id IS NOT NULL
     AND o.leads_id IS NULL THEN
    IF physical_batch IS NOT NULL
       OR (trim(address) <> '' AND trim(address) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') THEN
      RAISE EXCEPTION 'Invalid online details' USING ERRCODE = '22023';
    END IF;

    UPDATE public.enrollments_v2 e
    SET full_name = trim(learner),
        email = nullif(lower(trim(address)), ''),
        whatsapp_number = trim(phone),
        batch_id = coalesce(online_batch, e.batch_id),
        is_confirmed = CASE WHEN confirm_admission THEN true ELSE e.is_confirmed END
    WHERE e.id = o.enrollment_id
      AND e.deleted = false
      AND (
        online_batch IS NULL
        OR EXISTS (
          SELECT 1
          FROM public.course_batches_v2 old_batch
          JOIN public.course_batches_v2 new_batch ON new_batch.syllabus_id = old_batch.syllabus_id
          WHERE old_batch.id = e.batch_id AND new_batch.id = online_batch
        )
      );
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid enrollment or batch' USING ERRCODE = 'P0002';
    END IF;

  ELSIF o.order_type = 'Physical Class'
        AND o.leads_id IS NOT NULL
        AND o.enrollment_id IS NULL THEN
    IF online_batch IS NOT NULL OR (physical_batch IS NOT NULL AND physical_batch < 1) THEN
      RAISE EXCEPTION 'Invalid physical batch' USING ERRCODE = '22023';
    END IF;

    UPDATE public.physical_leads p
    SET full_name = trim(learner),
        email = nullif(lower(trim(address)), ''),
        phone = trim(edit_desk_order_details.phone),
        batch_no = coalesce(physical_batch, p.batch_no),
        is_confirmed = CASE WHEN confirm_admission THEN true ELSE p.is_confirmed END
    WHERE p.id = o.leads_id
      AND p.deleted = false
      AND p.status <> 'cancelled';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid physical admission' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported admission link' USING ERRCODE = '22023';
  END IF;

  IF confirm_admission AND (o.status IS NULL OR o.status = 'rejected') THEN
    RAISE EXCEPTION 'Order cannot be confirmed' USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders_v2
  SET full_name = trim(learner),
      email = nullif(lower(trim(address)), ''),
      whatsapp_number = trim(phone),
      updated_at = clock_timestamp()
  WHERE id = target;

  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.edit_desk_order_details(uuid, timestamptz, numeric, numeric, text, text, text, uuid, integer, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.edit_desk_order_details(uuid, timestamptz, numeric, numeric, text, text, text, uuid, integer, boolean)
  TO service_role;

-- 2. Harden archive_desk_record with clear domain protections & no-invoice booking support
CREATE OR REPLACE FUNCTION public.archive_desk_record(
  kind text, admission uuid, target uuid, reviewed_at timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  o public.orders_v2%ROWTYPE;
  parent_id uuid;
  parent_kind text;
  active_count bigint;
BEGIN
  IF kind IS NULL OR kind NOT IN ('online', 'physical', 'order')
     OR (kind = 'order' AND (admission IS NOT NULL OR target IS NULL OR reviewed_at IS NULL))
     OR (kind <> 'order' AND admission IS NULL)
     OR (target IS NOT NULL AND reviewed_at IS NULL)
     OR (target IS NULL AND reviewed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Invalid archive request' USING ERRCODE = '22023';
  END IF;

  -- Support archiving an active booking that has no active linked invoice
  IF target IS NULL THEN
    IF kind = 'online' THEN
      PERFORM id FROM public.enrollments_v2 WHERE id = admission AND deleted = false FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE enrollment_id = admission AND deleted = false) THEN
        RAISE EXCEPTION 'Active invoice exists for this booking; refresh before archiving' USING ERRCODE = '40001';
      END IF;
      IF EXISTS (SELECT 1 FROM public.desk_commissions dc WHERE dc.admission = archive_desk_record.admission AND dc.settlement IS NOT NULL) THEN
        RAISE EXCEPTION 'Cannot archive an invoice with settled commission' USING ERRCODE = '22023';
      END IF;
      UPDATE public.enrollments_v2 SET deleted = true WHERE id = admission;
      RETURN true;
    ELSE
      PERFORM id FROM public.physical_leads WHERE id = admission AND deleted = false FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE leads_id = admission AND deleted = false) THEN
        RAISE EXCEPTION 'Active invoice exists for this booking; refresh before archiving' USING ERRCODE = '40001';
      END IF;
      UPDATE public.physical_leads SET deleted = true WHERE id = admission;
      RETURN true;
    END IF;
  END IF;

  SELECT * INTO o FROM public.orders_v2 WHERE id = target AND deleted = false FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(o.updated_at, o.created_at) IS DISTINCT FROM reviewed_at THEN
    RAISE EXCEPTION 'Record changed since last refresh' USING ERRCODE = '40001';
  END IF;
  IF coalesce(o.pending_amount, 0) <> 0
     OR public.desk_has_pending_request(o.notes)
     OR EXISTS (SELECT 1 FROM public.desk_review_events WHERE invoice = target AND resolution IS NULL) THEN
    RAISE EXCEPTION 'Pending payment or moderation review must be resolved first' USING ERRCODE = '22023';
  END IF;
  IF coalesce(o.paid_amount, 0) > 0 THEN
    RAISE EXCEPTION 'Cannot archive a paid invoice; reconcile verified payment first' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.desk_commissions WHERE invoice = target AND settlement IS NOT NULL) THEN
    RAISE EXCEPTION 'Cannot archive an invoice with settled commission' USING ERRCODE = '22023';
  END IF;

  IF o.enrollment_id IS NOT NULL AND o.leads_id IS NULL AND o.order_type IN ('enrollment', 'Online Course') THEN
    parent_id := o.enrollment_id; parent_kind := 'online';
  ELSIF o.leads_id IS NOT NULL AND o.enrollment_id IS NULL AND o.order_type = 'Physical Class' THEN
    parent_id := o.leads_id; parent_kind := 'physical';
  ELSIF o.enrollment_id IS NULL AND o.leads_id IS NULL AND kind = 'order' THEN
    UPDATE public.orders_v2 SET deleted = true, updated_at = clock_timestamp() WHERE id = target;
    RETURN true;
  ELSE
    RAISE EXCEPTION 'Invalid invoice linkage' USING ERRCODE = '22023';
  END IF;

  IF kind <> 'order' AND (kind IS DISTINCT FROM parent_kind OR admission IS DISTINCT FROM parent_id) THEN
    RAISE EXCEPTION 'Booking linkage changed' USING ERRCODE = '40001';
  END IF;

  IF parent_kind = 'online' THEN
    PERFORM id FROM public.enrollments_v2 WHERE id = parent_id AND deleted = false FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active booking not found' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_count FROM public.orders_v2 WHERE enrollment_id = parent_id AND deleted = false;
    IF active_count <> 1 THEN
      RAISE EXCEPTION 'Multiple active invoices require reconciliation before archiving' USING ERRCODE = '22023';
    END IF;
    UPDATE public.enrollments_v2 SET deleted = true WHERE id = parent_id;
  ELSE
    PERFORM id FROM public.physical_leads WHERE id = parent_id AND deleted = false FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active booking not found' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_count FROM public.orders_v2 WHERE leads_id = parent_id AND deleted = false;
    IF active_count <> 1 THEN
      RAISE EXCEPTION 'Multiple active invoices require reconciliation before archiving' USING ERRCODE = '22023';
    END IF;
    UPDATE public.physical_leads SET deleted = true WHERE id = parent_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.orders_v2 WHERE id = target AND deleted = true) THEN
    RAISE EXCEPTION 'Linked archive failed' USING ERRCODE = '22023';
  END IF;
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.archive_desk_record(text, uuid, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_desk_record(text, uuid, uuid, timestamptz)
  TO service_role;

-- 3. Performance indexes for CRM latest-2000/today queries, active online orders, and open reviews
CREATE INDEX IF NOT EXISTS idx_crm_leads_created_id_desc
  ON public.crm_leads (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_orders_v2_enrollment_active
  ON public.orders_v2 (enrollment_id)
  WHERE enrollment_id IS NOT NULL AND deleted = false;

CREATE INDEX IF NOT EXISTS idx_desk_review_events_open
  ON public.desk_review_events (invoice)
  WHERE resolution IS NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
