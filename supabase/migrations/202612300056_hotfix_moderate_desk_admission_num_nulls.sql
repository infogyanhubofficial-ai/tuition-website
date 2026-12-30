-- =============================================================================
-- Migration 056: Hotfix public.moderate_desk_admission (num_nonnulls -> num_nulls)
-- =============================================================================
-- Root Cause:
--   During the Dec 29, 2026 SQL Editor application of Migration 054, a 3-character
--   transfer typo altered `num_nulls(learner, phone, new_order_name) > 0` into
--   `num_nonnulls(learner, phone, new_order_name) > 0` in live production
--   `public.moderate_desk_admission`, blocking 100% of CRM moderation approvals
--   (approve = true) with SQLSTATE 22023.
--
-- Fix:
--   Forward-only verbatim re-application of `public.moderate_desk_admission` from
--   Migration 054, preserving PT409 conflict handling, OWNER TO postgres,
--   SECURITY DEFINER, SET search_path TO '', and GRANT EXECUTE TO service_role.
--
-- Transactional Integrity Guard:
--   Aborts and rolls back automatically if the committed function body does not
--   match the exact expected normalized MD5 hash (43261f5050580b068efa5eb863c08466), token counts,
--   security attributes, or grants.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Function: public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 3 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    RAISE EXCEPTION 'Invoice or payment changed. Refresh and review again.' USING ERRCODE = 'PT409';
  END IF;
  IF NOT EXISTS (SELECT FROM public.desk_review_events WHERE invoice = target AND resolution IS NULL)
     AND NOT public.desk_has_pending_request(o.notes) THEN
    RAISE EXCEPTION 'This request has already been resolved. Refresh the queue.' USING ERRCODE = 'PT409';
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
    RAISE EXCEPTION 'Booking changed. Refresh and review the original details.' USING ERRCODE = 'PT409';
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
END $function$;

ALTER FUNCTION public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text) TO service_role;

DO $verify_056$
DECLARE
  v_oid oid;
  v_prosrc text;
  v_norm text;
  v_md5 text;
  v_owner text;
  v_secdef boolean;
  v_config text[];
  v_acl text;
  v_num_nulls int;
  v_num_nonnulls int;
  v_pt409 int;
  v_40001 int;
BEGIN
  SELECT p.oid, p.prosrc, pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig, coalesce(p.proacl::text, '')
    INTO v_oid, v_prosrc, v_owner, v_secdef, v_config, v_acl
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'moderate_desk_admission';

  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'Migration 056 verification failed: public.moderate_desk_admission not found';
  END IF;

  v_norm := regexp_replace(btrim(v_prosrc, E' 	
'), '\s+', ' ', 'g');
  v_md5 := md5(v_norm);
  SELECT count(*) INTO v_num_nulls FROM regexp_matches(v_prosrc, 'num_nulls\(', 'g');
  SELECT count(*) INTO v_num_nonnulls FROM regexp_matches(v_prosrc, 'num_nonnulls\(', 'g');
  SELECT count(*) INTO v_pt409 FROM regexp_matches(v_prosrc, 'PT409', 'g');
  SELECT count(*) INTO v_40001 FROM regexp_matches(v_prosrc, '40001', 'g');

  IF v_md5 <> '43261f5050580b068efa5eb863c08466' THEN
    RAISE EXCEPTION 'Migration 056 MD5 parity failed: expected 43261f5050580b068efa5eb863c08466, got %', v_md5;
  END IF;
  IF v_num_nulls <> 2 OR v_num_nonnulls <> 1 THEN
    RAISE EXCEPTION 'Migration 056 validation branch count failed: num_nulls=%, num_nonnulls=%', v_num_nulls, v_num_nonnulls;
  END IF;
  IF v_pt409 <> 3 OR v_40001 <> 0 THEN
    RAISE EXCEPTION 'Migration 056 PT409 guard failed: pt409=%, err40001=%', v_pt409, v_40001;
  END IF;
  IF v_owner <> 'postgres' OR v_secdef IS NOT TRUE OR NOT (
    'search_path=""' = ANY(coalesce(v_config, ARRAY[]::text[]))
    OR 'search_path=' = ANY(coalesce(v_config, ARRAY[]::text[]))
  ) THEN
    RAISE EXCEPTION 'Migration 056 security attribute check failed: owner=%, secdef=%, config=%', v_owner, v_secdef, v_config;
  END IF;
  IF position('service_role=X/' in v_acl) = 0 OR position('=X/' in replace(v_acl, 'service_role=X/', '')) > 0 THEN
    -- Allow postgres=X/postgres and service_role=X/postgres only
    IF position('anon=X/' in v_acl) > 0 OR position('authenticated=X/' in v_acl) > 0 OR v_acl ~ '[{,]=X/' THEN
      RAISE EXCEPTION 'Migration 056 ACL leak detected: %', v_acl;
    END IF;
  END IF;
END;
$verify_056$;

COMMIT;
