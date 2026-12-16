-- Regression Test Suite for Duplicate Physical Invoice Cleanup & Permanent Prevention
-- Runs inside BEGIN ... ROLLBACK so no test data persists.

BEGIN;

DO $$
DECLARE
  v_dupes integer;
  v_course_id uuid;
  v_batch_no integer;
  v_online_syllabus integer;
  v_online_batch_id uuid;
  v_online_batch_no integer;
  v_req1 uuid := gen_random_uuid();
  v_req2 uuid := gen_random_uuid();
  v_req_reg uuid := gen_random_uuid();
  v_req_online uuid := gen_random_uuid();
  v_lead_id uuid;
  v_order_id uuid;
  v_order_cnt integer;
  v_version timestamptz;
  v_inv jsonb;
  v_cleaned_lead uuid;
  v_cleaned_order uuid;
  v_cleaned_confirmed boolean;
  v_cleaned_ver timestamptz;
  v_ok boolean;
  v_unique_blocked boolean := false;
  v_retry_blocked boolean := false;
  v_erp_active_paid numeric;
  v_erp_archived_paid numeric;
BEGIN
  -- 0. Verify 0 duplicate active physical invoices exist
  SELECT count(*) INTO v_dupes
  FROM (
    SELECT leads_id FROM public.orders_v2
    WHERE leads_id IS NOT NULL AND deleted = false
    GROUP BY leads_id HAVING count(*) > 1
  ) s;
  IF v_dupes <> 0 THEN
    RAISE EXCEPTION 'FAIL [0]: Found % duplicate active physical leads.', v_dupes;
  END IF;
  RAISE NOTICE 'PASS [0]: Zero duplicate active physical invoices.';

  -- Pick a real physical course & batch
  SELECT id, coalesce(batch_no, 1) INTO STRICT v_course_id, v_batch_no
  FROM public.physicalcourses
  WHERE is_active = true
  LIMIT 1;

  -- 1. Create a physical admission via Reception (registrar = false) -> exactly 1 active invoice
  v_ok := public.create_desk_admission(
    v_req1, 'physical', v_course_id::text, v_batch_no, NULL,
    'Regression Test Student', '9800001122', 'regtest.phys@example.com',
    6000.00, 2000.00, 'Test reception intake', false
  );
  IF v_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL [1]: Reception physical admission failed.';
  END IF;

  SELECT id INTO STRICT v_lead_id
  FROM public.physical_leads
  WHERE email = 'regtest.phys@example.com' AND deleted = false;

  SELECT count(*), min(id::text)::uuid INTO v_order_cnt, v_order_id
  FROM public.orders_v2
  WHERE leads_id = v_lead_id AND deleted = false;

  IF v_order_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL [1]: Expected 1 active invoice, found %.', v_order_cnt;
  END IF;
  RAISE NOTICE 'PASS [1]: Reception physical admission created exactly 1 active invoice (%).', v_order_id;

  -- 2a. Idempotent retry with SAME request_id -> returns true, still 1 active invoice
  v_ok := public.create_desk_admission(
    v_req1, 'physical', v_course_id::text, v_batch_no, NULL,
    'Regression Test Student', '9800001122', 'regtest.phys@example.com',
    6000.00, 2000.00, 'Test reception intake', false
  );
  SELECT count(*) INTO v_order_cnt
  FROM public.orders_v2 WHERE leads_id = v_lead_id AND deleted = false;
  IF v_ok IS DISTINCT FROM true OR v_order_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL [2a]: Idempotent retry failed (ok=%, cnt=%).', v_ok, v_order_cnt;
  END IF;

  -- 2b. Duplicate submission with NEW request_id -> blocked by Existing lead (23505)
  BEGIN
    PERFORM public.create_desk_admission(
      v_req2, 'physical', v_course_id::text, v_batch_no, NULL,
      'Regression Test Student', '9800001122', 'regtest.phys@example.com',
      6000.00, 2000.00, 'Duplicate attempt', false
    );
  EXCEPTION WHEN unique_violation THEN
    v_retry_blocked := true;
  END;
  IF NOT v_retry_blocked THEN
    RAISE EXCEPTION 'FAIL [2b]: Duplicate lead submission was not blocked.';
  END IF;
  RAISE NOTICE 'PASS [2]: Idempotent retry succeeded and duplicate submission blocked.';

  -- 3. Confirm and unconfirm a PREVIOUSLY DUPLICATE (cleaned-up) physical admission!
  --    (Using Bibash Singh bill 2556 / leads_id or any confirmed cleaned-up physical lead)
  SELECT p.id, o.id, coalesce(p.is_confirmed, false), coalesce(o.updated_at, o.created_at)
  INTO STRICT v_cleaned_lead, v_cleaned_order, v_cleaned_confirmed, v_cleaned_ver
  FROM public.physical_leads p
  JOIN public.orders_v2 o ON o.leads_id = p.id AND o.deleted = false
  WHERE p.deleted = false
    AND p.is_confirmed = true
    AND o.pending_amount = 0
    AND EXISTS (
      SELECT 1 FROM public.orders_v2 arch
      WHERE arch.leads_id = p.id AND arch.deleted = true
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.desk_review_events ev
      WHERE ev.invoice = o.id AND ev.resolution IS NULL
    )
  ORDER BY o.bill_no ASC
  LIMIT 1;

  -- Unconfirm (the exact production bug scenario!)
  v_ok := public.set_desk_confirmation(
    'physical', v_cleaned_lead, v_cleaned_order, v_cleaned_ver, true, false
  );
  IF v_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL [3a]: Unconfirming cleaned-up physical admission failed.';
  END IF;

  -- Re-confirm
  SELECT coalesce(updated_at, created_at) INTO STRICT v_cleaned_ver
  FROM public.orders_v2 WHERE id = v_cleaned_order;
  v_ok := public.set_desk_confirmation(
    'physical', v_cleaned_lead, v_cleaned_order, v_cleaned_ver, false, true
  );
  IF v_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL [3b]: Re-confirming cleaned-up physical admission failed.';
  END IF;
  RAISE NOTICE 'PASS [3]: Unconfirm and re-confirm on cleaned-up physical admission (%) succeeded.', v_cleaned_lead;

  -- 4. Approve Reception intake & verify pending payment via Registrar moderate_desk_admission
  SELECT coalesce(updated_at, created_at) INTO STRICT v_version
  FROM public.orders_v2 WHERE id = v_order_id;
  v_ok := public.moderate_desk_admission(
    v_order_id,
    v_version,
    (SELECT jsonb_build_object(
      'id', p.id, 'name', p.full_name, 'email', p.email, 'phone', p.phone,
      'batch', p.batch_no, 'confirmed', coalesce(p.is_confirmed, false),
      'course', p.course_id, 'status', p.status,
      'fee', p.discount_price, 'deposit', p.booking_amount
    ) FROM public.physical_leads p WHERE p.id = v_lead_id),
    0.00, 2000.00, true, 'verify', 'confirm',
    6000.00, NULL, 'Regression Test Student', 'regtest.phys@example.com', '9800001122',
    NULL, v_batch_no, (SELECT order_name FROM public.orders_v2 WHERE id = v_order_id)
  );
  IF v_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL [4]: Registrar moderation / payment verification failed.';
  END IF;
  RAISE NOTICE 'PASS [4]: Reception intake moderation & payment verification succeeded.';

  -- 5. Edit student & financial details via edit_desk_order_details (verifies sync_physical_balance too)
  SELECT coalesce(updated_at, created_at) INTO STRICT v_version
  FROM public.orders_v2 WHERE id = v_order_id;
  v_ok := public.edit_desk_order_details(
    v_order_id, v_version, 6000.00, 3500.00,
    'Regression Test Student Edited', 'regtest.phys@example.com', '9800001122',
    NULL, v_batch_no, false
  );
  IF v_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL [5]: Editing physical admission details failed.';
  END IF;
  RAISE NOTICE 'PASS [5]: Edit student & payment details + sync_physical_balance succeeded.';

  -- 6 & 7. Open invoice via desk_invoice() for cleaned-up physical admission (no longer 22023!)
  v_inv := public.desk_invoice(v_cleaned_order, v_cleaned_lead, 'physical');
  IF v_inv IS NULL OR (v_inv->>'id')::uuid <> v_cleaned_order THEN
    RAISE EXCEPTION 'FAIL [7]: desk_invoice failed for cleaned-up admission.';
  END IF;
  RAISE NOTICE 'PASS [6/7]: desk_invoice returned active invoice (bill_no=%) for cleaned-up admission.', v_inv->>'bill_no';

  -- 8. Registrar manual physical admission (registrar = true) -> 1 verified invoice, confirmed lead
  v_ok := public.create_desk_admission(
    v_req_reg, 'physical', v_course_id::text, v_batch_no, NULL,
    'Registrar Test Student', '9800003344', 'regtest.registrar@example.com',
    5500.00, 5500.00, '', true
  );
  SELECT count(*) INTO v_order_cnt
  FROM public.orders_v2 o
  JOIN public.physical_leads p ON p.id = o.leads_id
  WHERE p.email = 'regtest.registrar@example.com' AND o.deleted = false AND o.status = 'verified' AND p.is_confirmed = true;
  IF v_ok IS DISTINCT FROM true OR v_order_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL [8]: Registrar physical admission failed (cnt=%).', v_order_cnt;
  END IF;
  RAISE NOTICE 'PASS [8]: Registrar physical admission created 1 verified active invoice.';

  -- 9 & 11. Verify archived invoices are excluded from active financial calculations
  SELECT coalesce(sum(paid_amount), 0) INTO v_erp_active_paid
  FROM public.orders_v2 WHERE leads_id = v_cleaned_lead AND deleted = false;
  SELECT coalesce(sum(paid_amount), 0) INTO v_erp_archived_paid
  FROM public.orders_v2 WHERE leads_id = v_cleaned_lead AND deleted = true;
  IF v_erp_active_paid <= 0 THEN
    RAISE EXCEPTION 'FAIL [9/11]: Cleaned-up admission lost active paid amount.';
  END IF;
  RAISE NOTICE 'PASS [9/11]: Active paid (Rs. %) separated cleanly from archived duplicate (Rs. %).', v_erp_active_paid, v_erp_archived_paid;

  -- 10. Direct duplicate INSERT into orders_v2 for same leads_id MUST fail with unique_violation (23505)
  BEGIN
    INSERT INTO public.orders_v2 (
      leads_id, order_type, order_name, locked_price, paid_amount, pending_amount, status, full_name, email, whatsapp_number
    ) VALUES (
      v_lead_id, 'Physical Class', 'Duplicate Test', 6000, 0, 0, 'pending', 'Dup', 'regtest.phys@example.com', '9800001122'
    );
  EXCEPTION WHEN unique_violation THEN
    v_unique_blocked := true;
  END;
  IF NOT v_unique_blocked THEN
    RAISE EXCEPTION 'FAIL [10]: Partial unique index did NOT block duplicate active physical invoice!';
  END IF;
  RAISE NOTICE 'PASS [10]: Partial unique index blocked duplicate active invoice insert (23505).';

  -- 11b. Soft-deleting physical lead cleanly cascades to its 1 active invoice
  UPDATE public.physical_leads SET deleted = true WHERE id = v_lead_id;
  SELECT count(*) INTO v_order_cnt FROM public.orders_v2 WHERE leads_id = v_lead_id AND deleted = false;
  IF v_order_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL [11b]: Soft-deleting physical lead left % active orders.', v_order_cnt;
  END IF;
  RAISE NOTICE 'PASS [11b]: Soft-deleting physical lead cleanly archived its 1 active invoice.';

  -- 12. Verify online admission workflow remains completely unaffected
  SELECT c.syllabus_id, b.id, b.batch_no
  INTO STRICT v_online_syllabus, v_online_batch_id, v_online_batch_no
  FROM public.online_courses_v2 c
  JOIN public.course_batches_v2 b ON b.syllabus_id = c.syllabus_id
  WHERE c.is_active = true AND b.is_active = true
  LIMIT 1;

  v_ok := public.create_desk_admission(
    v_req_online, 'online', v_online_syllabus::text, v_online_batch_no, v_online_batch_id,
    'Online Regression Student', '9800005566', 'regtest.online@example.com',
    4000.00, 1000.00, 'Online test', false
  );
  IF v_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL [12]: Online admission workflow failed.';
  END IF;
  RAISE NOTICE 'PASS [12]: Online admission workflow unaffected.';
END
$$;

ROLLBACK;
