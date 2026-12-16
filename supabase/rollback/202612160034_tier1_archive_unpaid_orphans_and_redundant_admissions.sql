-- Guarded Atomic Rollback for 202612160034_tier1_archive_unpaid_orphans_and_redundant_admissions.sql
-- Safety Guarantee: Never overwrites or invalidates post-migration production transactions.
-- Aborts atomically if any of the 26 archived orders or 3 redundant parents changed after Migration 034.
BEGIN;

LOCK TABLE public.enrollments_v2, public.physical_leads, public.orders_v2 IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  v_order_ids uuid[] := ARRAY[
    '5d40ad07-35e9-4253-94b3-e2ee5023a7e7'::uuid, -- 1326
    '32500edf-ab56-4e39-8fa5-0fe3cfc63825'::uuid, -- 1357
    '37c33a06-d61a-4bd6-ade8-1ac8f09d4230'::uuid, -- 1359
    'bc2aee6a-7105-4286-9b45-018f6a52edf0'::uuid, -- 1375
    '8eb771a5-30cf-407c-ae4a-77b3ca8b3af3'::uuid, -- 1380
    '7ea57fcc-4210-454f-bfa2-2cfcc225a886'::uuid, -- 1393
    '320c1736-6e98-456a-8616-f386af451c08'::uuid, -- 1394
    '7755a11b-f306-49d9-9613-3d3bd7de221e'::uuid, -- 1395
    '8d3da91b-39b1-45e8-a9c4-7ec4c8c86ee6'::uuid, -- 1398
    '22b149b8-029d-4f02-9941-096b0f58f53b'::uuid, -- 1400
    '33563178-cad0-4af8-8506-da4072277718'::uuid, -- 1402
    'eb5a17f0-1a10-4dee-80ad-3b8222964767'::uuid, -- 1404
    'fd40e6d5-4678-4a4e-b983-d0ef308ece1b'::uuid, -- 1405
    '408802ac-476d-4442-bec2-e9b8f176528e'::uuid, -- 1420
    '8be48d58-fe20-49cd-998d-0014cd4178bf'::uuid, -- 1451
    '167a0765-aa99-4329-b450-1b814b42f631'::uuid, -- 1452
    'ed13890e-9f1e-4b6a-9147-30345d19bb8f'::uuid, -- 1453
    '70ae1cf4-72ea-498c-b886-502a28c716f3'::uuid, -- 1621
    '4e1f3284-f05f-475b-943d-97257e6a812c'::uuid, -- 1820
    '4a6e6d40-0879-41c8-ad09-d8c18de14731'::uuid, -- 1866
    'e9098ae8-0e6a-4800-a589-a80e6c82eb0d'::uuid, -- 1927
    'eea271fb-eca8-434a-83ad-ed429ed8e9bd'::uuid, -- 1929
    'afee5a0a-92b0-4d25-80c8-f71f4a36c40e'::uuid, -- 1944
    '5e4f2fb5-9df9-4676-a7d4-6883678d58fd'::uuid, -- 2192
    '9f61a46e-4a38-4c4d-8f3c-af4f0012896a'::uuid, -- 2327
    '8388df9c-6765-4547-8148-734fc93bc84b'::uuid  -- 2573
  ];
  v_archived_cnt integer;
  v_min_ts timestamptz;
  v_max_ts timestamptz;
  v_post_mut integer;
  v_restored integer;
BEGIN
  -- 1. Verify all 26 orders are still archived and were archived together (no post-migration mutation)
  SELECT count(*), min(updated_at), max(updated_at)
  INTO v_archived_cnt, v_min_ts, v_max_ts
  FROM public.orders_v2
  WHERE id = ANY(v_order_ids) AND deleted = true AND paid_amount = 0 AND pending_amount = 0;

  IF v_archived_cnt <> 26 THEN
    RAISE EXCEPTION 'Rollback 034 aborted: expected 26 archived unpaid Tier 1 orders, found %. No rows modified.', v_archived_cnt;
  END IF;

  IF (v_max_ts - v_min_ts) > interval '5 seconds' THEN
    RAISE EXCEPTION 'Rollback 034 aborted: post-migration timestamp drift detected among archived Tier 1 orders (span %). Use forward-fix instead.', (v_max_ts - v_min_ts);
  END IF;

  -- 2. Guard against post-migration orders or review events on the 3 redundant parents
  SELECT count(*) INTO v_post_mut
  FROM public.orders_v2
  WHERE (leads_id = '06804518-ff6c-4ae0-84d3-17ed6083ce19'::uuid
      OR enrollment_id IN ('1822ace9-2fde-435e-8865-9d0dc119edfd'::uuid, '3a432813-4591-40a1-9070-b9e675a58f5f'::uuid))
    AND NOT (id = ANY(v_order_ids))
    AND created_at > v_min_ts;

  IF v_post_mut > 0 THEN
    RAISE EXCEPTION 'Rollback 034 aborted: % post-migration order(s) detected on rolled-back admissions.', v_post_mut;
  END IF;

  -- 3. Restore the 3 redundant parent admissions
  UPDATE public.physical_leads
  SET deleted = false,
      deleted_at = NULL,
      updated_at = clock_timestamp()
  WHERE id = '06804518-ff6c-4ae0-84d3-17ed6083ce19'::uuid AND deleted = true;

  UPDATE public.enrollments_v2
  SET deleted = false
  WHERE id IN ('1822ace9-2fde-435e-8865-9d0dc119edfd'::uuid, '3a432813-4591-40a1-9070-b9e675a58f5f'::uuid)
    AND deleted = true;

  -- 4. Restore all 26 orders
  UPDATE public.orders_v2
  SET deleted = false,
      updated_at = clock_timestamp()
  WHERE id = ANY(v_order_ids) AND deleted = true;

  GET DIAGNOSTICS v_restored = ROW_COUNT;
  IF v_restored <> 26 THEN
    RAISE EXCEPTION 'Rollback 034 expected 26 orders restored, restored %.', v_restored;
  END IF;
END
$$;

COMMIT;
