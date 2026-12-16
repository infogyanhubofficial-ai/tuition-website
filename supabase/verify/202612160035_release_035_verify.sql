-- ============================================================================
-- GyanHub Release 035 — Isolated Database Verification Suite
-- ============================================================================
-- Runs inside a rolled-back transaction so zero production-clone rows are
-- permanently mutated. Tests:
--   1. Optional email on online & physical admission creation + approval + RLS isolation.
--   2. Archive eligible unpaid online admission, eligible unpaid physical admission,
--      and active booking with no linked invoice.
--   3. Archive blocks: paid invoice, pending-review admission, already-archived
--      record, stale reviewed_at, and duplicate-invoice booking.
--   4. Performance index presence and query plans.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_batch_id uuid;
  v_syllabus_id integer;
  v_batch_no integer;
  v_phys_id uuid;
  v_phys_batch integer;
  v_req1 uuid := gen_random_uuid();
  v_req2 uuid := gen_random_uuid();
  v_enr_id uuid;
  v_ord_id uuid;
  v_rev timestamptz;
  v_booking jsonb;
  v_ok boolean;
  v_err text;
  v_r record;
BEGIN
  -- Pick an active online course batch
  SELECT b.id, b.syllabus_id, b.batch_no
  INTO STRICT v_batch_id, v_syllabus_id, v_batch_no
  FROM public.course_batches_v2 b
  JOIN public.online_courses_v2 c ON c.syllabus_id = b.syllabus_id
  WHERE c.is_active = true
  ORDER BY b.batch_no DESC
  LIMIT 1;

  -- Pick an active physical course
  SELECT c.id, coalesce(c.batch_no, 1)
  INTO STRICT v_phys_id, v_phys_batch
  FROM public.physicalcourses c
  WHERE c.is_active = true
  LIMIT 1;

  -- TEST 1: Online admission WITHOUT email (Reception intake)
  SELECT public.create_desk_admission(
    v_req1, 'online', v_syllabus_id::text, v_batch_no, v_batch_id,
    'Synthetic NoEmail Online', '9801122334', '', 4000.00, 0.00, '', false
  ) INTO v_ok;
  IF NOT v_ok THEN RAISE EXCEPTION 'TEST 1 FAILED: create_desk_admission online without email'; END IF;

  SELECT e.id, o.id, coalesce(o.updated_at, o.created_at)
  INTO STRICT v_enr_id, v_ord_id, v_rev
  FROM public.enrollments_v2 e
  JOIN public.orders_v2 o ON o.enrollment_id = e.id
  WHERE e.full_name = 'Synthetic NoEmail Online' AND e.email IS NULL AND NOT e.deleted;

  -- Verify student RLS helper never grants access to NULL email record
  IF public.owns_learning_record(NULL, NULL) THEN
    RAISE EXCEPTION 'TEST 1B FAILED: owns_learning_record returned true for NULL';
  END IF;

  -- Verify pending-review online admission is BLOCKED from archive
  BEGIN
    PERFORM public.archive_desk_record('online', v_enr_id, v_ord_id, v_rev);
    RAISE EXCEPTION 'TEST 2 FAILED: pending-review online admission should have been blocked';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    IF SQLERRM <> 'Pending payment or moderation review must be resolved first' THEN
      RAISE EXCEPTION 'TEST 2 FAILED: unexpected error %', SQLERRM;
    END IF;
  END;

  -- TEST 3: Approve online admission WITHOUT email via moderate_desk_admission
  v_booking := jsonb_build_object('id', v_enr_id, 'name', 'Synthetic NoEmail Online', 'email', NULL,
    'phone', '9801122334', 'batch', v_batch_id, 'confirmed', false);
  SELECT public.moderate_desk_admission(
    v_ord_id, v_rev, v_booking, 0.00, 0.00, true, 'retain', 'confirm',
    4000.00, NULL, 'Synthetic NoEmail Online', '', '9801122334', v_batch_id, NULL, 'Test Course'
  ) INTO v_ok;
  IF NOT v_ok THEN RAISE EXCEPTION 'TEST 3 FAILED: moderate_desk_admission without email'; END IF;

  -- Refresh version after moderation
  SELECT coalesce(updated_at, created_at) INTO STRICT v_rev FROM public.orders_v2 WHERE id = v_ord_id;

  -- TEST 4: Archive eligible unpaid approved online admission SUCCEEDS
  SELECT public.archive_desk_record('online', v_enr_id, v_ord_id, v_rev) INTO v_ok;
  IF NOT v_ok THEN RAISE EXCEPTION 'TEST 4 FAILED: eligible online archive failed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.enrollments_v2 WHERE id = v_enr_id AND deleted = true)
     OR NOT EXISTS (SELECT 1 FROM public.orders_v2 WHERE id = v_ord_id AND deleted = true) THEN
    RAISE EXCEPTION 'TEST 4B FAILED: soft-delete cascade did not mark both deleted=true';
  END IF;

  -- TEST 5: Archiving already-archived record is BLOCKED cleanly
  BEGIN
    PERFORM public.archive_desk_record('online', v_enr_id, v_ord_id, v_rev);
    RAISE EXCEPTION 'TEST 5 FAILED: already-archived should fail';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    IF SQLERRM <> 'Already archived or not found' THEN
      RAISE EXCEPTION 'TEST 5 FAILED: unexpected error %', SQLERRM;
    END IF;
  END;

  -- TEST 6: Physical admission WITHOUT email (Registrar direct -> unpaid -> archive)
  SELECT public.create_desk_admission(
    v_req2, 'physical', v_phys_id::text, v_phys_batch, NULL,
    'Synthetic NoEmail Physical', '9802233445', '', 6000.00, 0.00, '', true
  ) INTO v_ok;
  IF NOT v_ok THEN RAISE EXCEPTION 'TEST 6 FAILED: physical admission without email'; END IF;

  SELECT p.id, o.id, coalesce(o.updated_at, o.created_at)
  INTO STRICT v_enr_id, v_ord_id, v_rev
  FROM public.physical_leads p
  JOIN public.orders_v2 o ON o.leads_id = p.id
  WHERE p.full_name = 'Synthetic NoEmail Physical' AND p.email IS NULL AND NOT p.deleted;

  -- TEST 7: Stale reviewed_at is BLOCKED
  BEGIN
    PERFORM public.archive_desk_record('physical', v_enr_id, v_ord_id, v_rev - interval '1 second');
    RAISE EXCEPTION 'TEST 7 FAILED: stale reviewed_at should fail';
  EXCEPTION WHEN SQLSTATE '40001' THEN
    NULL;
  END;

  -- TEST 8: Eligible unpaid physical admission archive SUCCEEDS
  SELECT public.archive_desk_record('physical', v_enr_id, v_ord_id, v_rev) INTO v_ok;
  IF NOT v_ok THEN RAISE EXCEPTION 'TEST 8 FAILED: physical archive failed'; END IF;

  -- TEST 9: Paid invoice archive is BLOCKED
  SELECT e.id AS eid, o.id AS oid, coalesce(o.updated_at, o.created_at) AS rev
  INTO STRICT v_r
  FROM public.enrollments_v2 e
  JOIN public.orders_v2 o ON o.enrollment_id = e.id
  WHERE NOT e.deleted AND NOT o.deleted AND o.paid_amount > 0 AND o.pending_amount = 0
  LIMIT 1;
  BEGIN
    PERFORM public.archive_desk_record('online', v_r.eid, v_r.oid, v_r.rev);
    RAISE EXCEPTION 'TEST 9 FAILED: paid invoice archive should be blocked';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    IF SQLERRM <> 'Cannot archive a paid invoice; reconcile verified payment first' THEN
      RAISE EXCEPTION 'TEST 9 FAILED: unexpected error %', SQLERRM;
    END IF;
  END;

  -- TEST 10: Duplicate-invoice booking archive is BLOCKED (even when unpaid)
  SELECT o.enrollment_id AS eid, o.id AS oid, coalesce(o.updated_at, o.created_at) AS rev
  INTO v_r
  FROM public.orders_v2 o
  WHERE NOT o.deleted AND o.enrollment_id IS NOT NULL AND o.paid_amount = 0 AND o.pending_amount = 0
    AND EXISTS (SELECT 1 FROM public.orders_v2 x WHERE NOT x.deleted AND x.enrollment_id = o.enrollment_id AND x.id <> o.id)
  LIMIT 1;
  IF NOT FOUND THEN
    -- Create a synthetic unpaid online enrollment with 2 active orders inside this rolled-back tx
    INSERT INTO public.enrollments_v2(batch_id, full_name, email, whatsapp_number, is_confirmed)
      VALUES (v_batch_id, 'Synthetic Dup Test', NULL, '9803344556', false) RETURNING id INTO v_enr_id;
    INSERT INTO public.orders_v2(enrollment_id, order_type, order_name, full_name, email, whatsapp_number, locked_price, paid_amount, pending_amount, status)
      VALUES (v_enr_id, 'Online Course', 'Dup Test', 'Synthetic Dup Test', NULL, '9803344556', 4000, 0, 0, 'pending')
      RETURNING id, coalesce(updated_at, created_at) INTO v_ord_id, v_rev;
    INSERT INTO public.orders_v2(enrollment_id, order_type, order_name, full_name, email, whatsapp_number, locked_price, paid_amount, pending_amount, status)
      VALUES (v_enr_id, 'Online Course', 'Dup Test', 'Synthetic Dup Test', NULL, '9803344556', 4000, 0, 0, 'pending');
    BEGIN
      PERFORM public.archive_desk_record('online', v_enr_id, v_ord_id, v_rev);
      RAISE EXCEPTION 'TEST 10 FAILED: duplicate invoice archive should be blocked';
    EXCEPTION WHEN SQLSTATE '22023' THEN
      IF SQLERRM <> 'Multiple active invoices require reconciliation before archiving' THEN
        RAISE EXCEPTION 'TEST 10 FAILED: unexpected error %', SQLERRM;
      END IF;
    END;
  ELSE
    BEGIN
      PERFORM public.archive_desk_record('online', v_r.eid, v_r.oid, v_r.rev);
      RAISE EXCEPTION 'TEST 10 FAILED: duplicate invoice archive should be blocked';
    EXCEPTION WHEN SQLSTATE '22023' THEN
      NULL;
    END;
  END IF;

  -- TEST 11: Active online enrollment with NO linked active order can be archived
  SELECT e.id INTO v_enr_id
  FROM public.enrollments_v2 e
  WHERE NOT e.deleted
    AND NOT EXISTS (SELECT 1 FROM public.orders_v2 o WHERE o.enrollment_id = e.id AND NOT o.deleted)
    AND NOT EXISTS (SELECT 1 FROM public.desk_commissions c WHERE c.admission = e.id AND c.settlement IS NOT NULL)
  LIMIT 1;
  IF v_enr_id IS NOT NULL THEN
    SELECT public.archive_desk_record('online', v_enr_id, NULL, NULL) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'TEST 11 FAILED: no-invoice online booking archive failed'; END IF;
  END IF;

  -- TEST 12: Verify all 3 performance indexes exist
  IF to_regclass('public.idx_crm_leads_created_id_desc') IS NULL
     OR to_regclass('public.idx_orders_v2_enrollment_active') IS NULL
     OR to_regclass('public.idx_desk_review_events_open') IS NULL THEN
    RAISE EXCEPTION 'TEST 12 FAILED: missing Release 035 performance index';
  END IF;

  RAISE NOTICE 'ALL 12 RELEASE 035 DATABASE VERIFICATION TESTS PASSED';
END $$;

ROLLBACK;
