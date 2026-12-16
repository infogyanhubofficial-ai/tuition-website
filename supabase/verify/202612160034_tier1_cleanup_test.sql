-- Verification Test Suite for Migration 034 (Runs inside rolled-back transaction)
BEGIN;

DO $$
DECLARE
  v_cnt integer;
  v_paid numeric;
  v_dup_blocked boolean := false;
BEGIN
  -- 1. All 26 Tier 1 bills are soft-archived (not hard-deleted)
  SELECT count(*) INTO v_cnt FROM public.orders_v2
  WHERE bill_no IN (
    1326, 1357, 1359, 1375, 1380, 1393, 1394, 1395, 1398, 1400, 1402, 1404, 1405,
    1420, 1451, 1452, 1453, 1621, 1820, 1866, 1927, 1929, 1944, 2192, 2327, 2573
  ) AND deleted = true;
  IF v_cnt <> 26 THEN
    RAISE EXCEPTION 'FAIL [1]: Expected 26 archived Tier 1 orders, found %.', v_cnt;
  END IF;
  RAISE NOTICE 'PASS [1]: All 26 Tier 1 orders soft-archived (zero hard deletes).';

  -- 2. Confirmed paid-in-full counterparts remain active & confirmed
  SELECT count(*) INTO v_cnt FROM public.orders_v2 WHERE bill_no IN (2420, 2554, 2630) AND deleted = false;
  IF v_cnt <> 3 THEN
    RAISE EXCEPTION 'FAIL [2]: Confirmed counterpart orders missing (found %).', v_cnt;
  END IF;
  RAISE NOTICE 'PASS [2]: All 3 confirmed paid-in-full counterparts (2420, 2554, 2630) remain active.';

  -- 3. Genuine GIS enrollments (95 active in sid=6, 49 active in sid=16) & certificates (568) intact
  SELECT count(*) INTO v_cnt FROM public.certificates WHERE syllabus_id IN (6, 13, 16) AND deleted = false;
  IF v_cnt <> 568 THEN
    RAISE EXCEPTION 'FAIL [3]: GIS active certificates count changed (expected 568, got %).', v_cnt;
  END IF;
  RAISE NOTICE 'PASS [3]: All 568 active GIS certificates intact.';

  -- 4. Standalone GIS recordings (5 rows) intact
  SELECT count(*) INTO v_cnt FROM public.orders_v2
  WHERE bill_no IN (1006, 1040, 1227, 1549, 1564) AND deleted = false AND order_type = 'recording';
  IF v_cnt <> 5 THEN
    RAISE EXCEPTION 'FAIL [4]: Standalone GIS recording orders changed (found %).', v_cnt;
  END IF;
  RAISE NOTICE 'PASS [4]: All 5 standalone GIS recording orders intact.';

  -- 5. Tier 2A (5 online duplicates) and Tier 2B (paid orphans + Surya 2575) remain untouched
  SELECT count(*) INTO v_cnt FROM public.orders_v2
  WHERE bill_no IN (1030, 1035, 1031, 1036, 1037, 2261, 2262, 2392, 2429, 2592, 2593, 1769, 1651, 1731, 1824, 1925, 2575)
    AND deleted = false;
  IF v_cnt <> 17 THEN
    RAISE EXCEPTION 'FAIL [5]: Tier 2A/2B records unexpectedly modified (expected 17 active, found %).', v_cnt;
  END IF;
  RAISE NOTICE 'PASS [5]: All Tier 2A & Tier 2B records remain untouched.';

  -- 6. Migration 033 physical duplicate prevention remains active (23505)
  BEGIN
    INSERT INTO public.orders_v2 (leads_id, order_type, order_name, locked_price, paid_amount, pending_amount, status, full_name, email, whatsapp_number)
    VALUES ('6e4b4180-db4c-466b-b492-50cad2ec0ed2'::uuid, 'Physical Class', 'Procurement and E-bidding', 6000, 0, 0, 'pending', 'Dup Test', 'dup@example.com', '9800000000');
  EXCEPTION WHEN unique_violation THEN
    v_dup_blocked := true;
  END;
  IF NOT v_dup_blocked THEN
    RAISE EXCEPTION 'FAIL [6]: Migration 033 partial unique index did not block duplicate physical invoice.';
  END IF;
  RAISE NOTICE 'PASS [6]: Migration 033 partial unique index still enforces physical invoice uniqueness (23505).';
END
$$;

ROLLBACK;
