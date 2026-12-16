-- Migration 034: Tier 1 Safe Archival of 26 Audited Unpaid Orphaned & Redundant Records
-- Scope:
--   - 2 GIS unpaid orphaned invoices on already soft-deleted online enrollments (1326, 1359)
--   - 15 Procurement unpaid orphaned invoices on already soft-deleted physical leads (1357, 1393, 1394, 1395, 1398, 1400, 1402, 1404, 1451, 1452, 1453, 1621, 1927, 1929, 1944)
--   - 6 Procurement unpaid orphaned invoices on already soft-deleted online enrollments (1375, 1380, 1405, 1420, 1820, 1866)
--   - 3 Procurement redundant unpaid unconfirmed active admissions with confirmed paid-in-full counterparts (2192->2554, 2327->2420, 2573->2630)
-- Guarantees:
--   - Single atomic transaction with SHARE ROW EXCLUSIVE locks
--   - Exact UUID + bill_no + updated_at + zero-paid/zero-pending + zero-dependency + counterpart verification
--   - Soft-archive only (deleted = true); zero hard deletes; zero changes to gyanhub_accounting, vat_bills, or RLS
BEGIN;

LOCK TABLE public.enrollments_v2, public.physical_leads, public.orders_v2 IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  v_pre_paid_sum numeric;
  v_post_paid_sum numeric;
  v_matched integer;
  v_counterparts integer;
  v_dep_cnt integer;
  v_ord_archived integer;
  v_enr_archived integer;
  v_lead_archived integer;
  v_still_active integer;
BEGIN
  SELECT coalesce(sum(paid_amount), 0) INTO v_pre_paid_sum
  FROM public.orders_v2
  WHERE deleted = false;

  -- Exact pinned manifest of all 26 audited Tier 1 records (from pre-release-033-20261216-184525.dump + Migration 033)
  CREATE TEMP TABLE _tier1_manifest (
    bill_no          integer PRIMARY KEY,
    order_id         uuid NOT NULL UNIQUE,
    parent_id        uuid NOT NULL,
    kind             text NOT NULL CHECK (kind IN ('online', 'physical')),
    parent_deleted   boolean NOT NULL,
    locked_price     numeric(12,2) NOT NULL,
    expected_upd_utc timestamptz NOT NULL
  ) ON COMMIT DROP;

  INSERT INTO _tier1_manifest (bill_no, order_id, parent_id, kind, parent_deleted, locked_price, expected_upd_utc) VALUES
    (1326, '5d40ad07-35e9-4253-94b3-e2ee5023a7e7'::uuid, 'bb8fe81d-baa7-413d-8a34-4645ac742786'::uuid, 'online',   true,  2500.00, '2026-06-30T12:46:35.406250Z'::timestamptz),
    (1357, '32500edf-ab56-4e39-8fa5-0fe3cfc63825'::uuid, 'd334aa57-079d-4314-8ddd-175c9a39fc14'::uuid, 'physical', true,  7500.00, '2026-07-04T21:07:25.253000Z'::timestamptz),
    (1359, '37c33a06-d61a-4bd6-ade8-1ac8f09d4230'::uuid, 'c29320c3-b4ee-478c-828f-4c166a00360e'::uuid, 'online',   true,  2500.00, '2026-07-04T21:06:51.181000Z'::timestamptz),
    (1375, 'bc2aee6a-7105-4286-9b45-018f6a52edf0'::uuid, 'f95a26dc-737a-4520-93b7-7b89d36271d1'::uuid, 'online',   true,  3999.00, '2026-07-08T02:41:36.327975Z'::timestamptz),
    (1380, '8eb771a5-30cf-407c-ae4a-77b3ca8b3af3'::uuid, 'd086185c-80f6-4e2c-9387-570d960a2818'::uuid, 'online',   true,  3999.00, '2026-07-09T01:11:33.789456Z'::timestamptz),
    (1393, '7ea57fcc-4210-454f-bfa2-2cfcc225a886'::uuid, '46b09ddd-8820-4736-8678-d541f90da244'::uuid, 'physical', true,  6000.00, '2026-07-09T17:22:07.227993Z'::timestamptz),
    (1394, '320c1736-6e98-456a-8616-f386af451c08'::uuid, '5778d535-2fda-4d02-a688-e1714e1c3126'::uuid, 'physical', true,  6000.00, '2026-07-09T17:38:01.995678Z'::timestamptz),
    (1395, '7755a11b-f306-49d9-9613-3d3bd7de221e'::uuid, '2d002ae0-add7-4c09-9172-1570d17db08d'::uuid, 'physical', true,  7500.00, '2026-07-09T17:42:44.269085Z'::timestamptz),
    (1398, '8d3da91b-39b1-45e8-a9c4-7ec4c8c86ee6'::uuid, 'acd4fded-e37c-4589-8b5b-8e3ac405b000'::uuid, 'physical', true,  6000.00, '2026-07-09T18:10:14.589000Z'::timestamptz),
    (1400, '22b149b8-029d-4f02-9941-096b0f58f53b'::uuid, 'ee39e330-2564-49d6-bb17-6c0d843bec71'::uuid, 'physical', true,  6000.00, '2026-07-09T18:11:04.673863Z'::timestamptz),
    (1402, '33563178-cad0-4af8-8506-da4072277718'::uuid, 'e0972903-15a9-4cfe-ad4c-152d32598467'::uuid, 'physical', true,  6000.00, '2026-07-09T18:11:34.531051Z'::timestamptz),
    (1404, 'eb5a17f0-1a10-4dee-80ad-3b8222964767'::uuid, '14d596b0-843f-4a8a-b3b8-6c333f312208'::uuid, 'physical', true,  7500.00, '2026-07-10T09:20:18.518461Z'::timestamptz),
    (1405, 'fd40e6d5-4678-4a4e-b983-d0ef308ece1b'::uuid, '07e1f9ba-842e-47a3-81e1-d78ffed60e48'::uuid, 'online',   true,  3999.00, '2026-07-10T10:50:55.404254Z'::timestamptz),
    (1420, '408802ac-476d-4442-bec2-e9b8f176528e'::uuid, '80c23bb5-c57e-4106-bba5-7a36447fd377'::uuid, 'online',   true,  3999.00, '2026-07-11T15:35:37.490988Z'::timestamptz),
    (1451, '8be48d58-fe20-49cd-998d-0014cd4178bf'::uuid, '18e087ed-86b8-48bc-aeab-3fce94e821b7'::uuid, 'physical', true,  7500.00, '2026-07-13T15:25:36.623734Z'::timestamptz),
    (1452, '167a0765-aa99-4329-b450-1b814b42f631'::uuid, '1db68844-c868-4814-91fd-5d12cf24ae57'::uuid, 'physical', true,  7500.00, '2026-07-13T15:27:48.022594Z'::timestamptz),
    (1453, 'ed13890e-9f1e-4b6a-9147-30345d19bb8f'::uuid, 'd95cc2b9-990e-4b5d-8848-ebd2a2d44853'::uuid, 'physical', true,  6000.00, '2026-07-13T15:29:01.210534Z'::timestamptz),
    (1621, '70ae1cf4-72ea-498c-b886-502a28c716f3'::uuid, '23cad59b-9f3a-46fd-84be-816d188f7b5d'::uuid, 'physical', true,  5000.00, '2026-08-02T16:03:15.460000Z'::timestamptz),
    (1820, '4e1f3284-f05f-475b-943d-97257e6a812c'::uuid, 'f80ff14b-663b-430f-b38f-898f639225f7'::uuid, 'online',   true,  3999.00, '2026-08-16T14:49:25.052205Z'::timestamptz),
    (1866, '4a6e6d40-0879-41c8-ad09-d8c18de14731'::uuid, '585ae7fb-be00-4e2c-9458-12bdfe3ac995'::uuid, 'online',   true,  3999.00, '2026-08-19T03:10:27.222218Z'::timestamptz),
    (1927, 'e9098ae8-0e6a-4800-a589-a80e6c82eb0d'::uuid, 'fee9bb60-00e7-48d1-bcb1-31b742482aec'::uuid, 'physical', true,  6000.00, '2026-08-24T16:25:10.364500Z'::timestamptz),
    (1929, 'eea271fb-eca8-434a-83ad-ed429ed8e9bd'::uuid, '72405f02-766c-496c-bbdd-2c51749b4bb5'::uuid, 'physical', true,  6000.00, '2026-08-24T16:25:59.689794Z'::timestamptz),
    (1944, 'afee5a0a-92b0-4d25-80c8-f71f4a36c40e'::uuid, 'a2e222b1-08e7-4dfa-8d94-e9d98d7b22b0'::uuid, 'physical', true,  6000.00, '2026-08-26T04:23:29.232065Z'::timestamptz),
    (2192, '5e4f2fb5-9df9-4676-a7d4-6883678d58fd'::uuid, '06804518-ff6c-4ae0-84d3-17ed6083ce19'::uuid, 'physical', false, 6000.00, '2026-10-08T03:36:50.112747Z'::timestamptz),
    (2327, '9f61a46e-4a38-4c4d-8f3c-af4f0012896a'::uuid, '1822ace9-2fde-435e-8865-9d0dc119edfd'::uuid, 'online',   false, 3999.00, '2026-11-08T05:07:45.696513Z'::timestamptz),
    (2573, '8388df9c-6765-4547-8148-734fc93bc84b'::uuid, '3a432813-4591-40a1-9070-b9e675a58f5f'::uuid, 'online',   false, 3999.00, '2026-12-03T20:05:40.582122Z'::timestamptz);

  -- 1. Stale-record, zero-paid, zero-pending, and parent-state verification
  SELECT count(*) INTO v_matched
  FROM _tier1_manifest m
  JOIN public.orders_v2 o ON o.id = m.order_id
  LEFT JOIN public.enrollments_v2 e ON m.kind = 'online' AND e.id = m.parent_id AND o.enrollment_id = m.parent_id
  LEFT JOIN public.physical_leads p ON m.kind = 'physical' AND p.id = m.parent_id AND o.leads_id = m.parent_id
  WHERE o.deleted = false
    AND o.bill_no = m.bill_no
    AND o.locked_price = m.locked_price
    AND o.paid_amount = 0
    AND o.pending_amount = 0
    AND o.updated_at = m.expected_upd_utc
    AND (
      (m.kind = 'online'   AND e.id IS NOT NULL AND e.deleted = m.parent_deleted AND e.is_confirmed = false)
      OR
      (m.kind = 'physical' AND p.id IS NOT NULL AND p.deleted = m.parent_deleted AND p.is_confirmed = false)
    );

  IF v_matched <> 26 THEN
    RAISE EXCEPTION 'Aborting Migration 034 (stale/changed record detected): only % of 26 pinned Tier 1 records matched expected snapshot.', v_matched;
  END IF;

  -- 2. Verify all 3 confirmed paid-in-full counterparts exist and remain active & confirmed
  SELECT count(*) INTO v_counterparts
  FROM (
    SELECT 1 FROM public.physical_leads p
    JOIN public.orders_v2 o ON o.leads_id = p.id AND o.deleted = false
    WHERE p.id = 'c60efd4d-6ca3-455e-85fa-8385386ac42b'::uuid AND p.deleted = false AND p.is_confirmed = true AND o.bill_no = 2554 AND o.paid_amount = 6000
    UNION ALL
    SELECT 1 FROM public.enrollments_v2 e
    JOIN public.orders_v2 o ON o.enrollment_id = e.id AND o.deleted = false
    WHERE e.id = 'f0125215-9bcb-40ae-813d-90f5b20717c5'::uuid AND e.deleted = false AND e.is_confirmed = true AND o.bill_no = 2420 AND o.paid_amount = 4000
    UNION ALL
    SELECT 1 FROM public.enrollments_v2 e
    JOIN public.orders_v2 o ON o.enrollment_id = e.id AND o.deleted = false
    WHERE e.id = '0b36ce34-3533-4889-b0cb-3668e795b6df'::uuid AND e.deleted = false AND e.is_confirmed = true AND o.bill_no = 2630 AND o.paid_amount = 4000
  ) cp;

  IF v_counterparts <> 3 THEN
    RAISE EXCEPTION 'Aborting Migration 034: only % of 3 confirmed counterpart admissions verified active.', v_counterparts;
  END IF;

  -- 3. Verify zero dependent financial/review/receipt/commission/checkout records
  SELECT
    (SELECT count(*) FROM public.desk_commissions dc WHERE dc.invoice IN (SELECT order_id FROM _tier1_manifest)) +
    (SELECT count(*) FROM public.desk_receipts dr WHERE dr.invoice IN (SELECT order_id FROM _tier1_manifest)) +
    (SELECT count(*) FROM public.desk_review_events dre WHERE dre.invoice IN (SELECT order_id FROM _tier1_manifest)) +
    (SELECT count(*) FROM public.desk_history_pages dhp WHERE dhp.invoice IN (SELECT order_id FROM _tier1_manifest)) +
    (SELECT count(*) FROM public.guest_checkout_sessions gcs WHERE gcs.order_id IN (SELECT order_id FROM _tier1_manifest))
  INTO v_dep_cnt;

  IF v_dep_cnt <> 0 THEN
    RAISE EXCEPTION 'Aborting Migration 034: found % unexpected dependent record(s) linked to pinned Tier 1 orders.', v_dep_cnt;
  END IF;

  -- 4. Soft-archive the 23 orphaned unpaid orders whose parents are already deleted
  UPDATE public.orders_v2 o
  SET deleted = true,
      updated_at = clock_timestamp()
  FROM _tier1_manifest m
  WHERE o.id = m.order_id
    AND m.parent_deleted = true
    AND o.deleted = false;
  GET DIAGNOSTICS v_ord_archived = ROW_COUNT;
  IF v_ord_archived <> 23 THEN
    RAISE EXCEPTION 'Aborting Migration 034: expected 23 orphaned orders archived, updated %.', v_ord_archived;
  END IF;

  -- 5. Soft-archive the 1 redundant unpaid physical admission (Raj Shree 2192; trigger cascades order 2192)
  UPDATE public.physical_leads
  SET deleted = true,
      deleted_at = clock_timestamp(),
      updated_at = clock_timestamp()
  WHERE id = '06804518-ff6c-4ae0-84d3-17ed6083ce19'::uuid
    AND deleted = false;
  GET DIAGNOSTICS v_lead_archived = ROW_COUNT;
  IF v_lead_archived <> 1 THEN
    RAISE EXCEPTION 'Aborting Migration 034: expected 1 redundant physical lead archived, updated %.', v_lead_archived;
  END IF;

  -- 6. Soft-archive the 2 redundant unpaid online enrollments (Yogendra 2327, Nirmal 2573) and their 2 orders
  UPDATE public.enrollments_v2
  SET deleted = true
  WHERE id IN (
    '1822ace9-2fde-435e-8865-9d0dc119edfd'::uuid,
    '3a432813-4591-40a1-9070-b9e675a58f5f'::uuid
  )
    AND deleted = false;
  GET DIAGNOSTICS v_enr_archived = ROW_COUNT;
  IF v_enr_archived <> 2 THEN
    RAISE EXCEPTION 'Aborting Migration 034: expected 2 redundant online enrollments archived, updated %.', v_enr_archived;
  END IF;

  UPDATE public.orders_v2
  SET deleted = true,
      updated_at = clock_timestamp()
  WHERE id IN (
    '9f61a46e-4a38-4c4d-8f3c-af4f0012896a'::uuid,
    '8388df9c-6765-4547-8148-734fc93bc84b'::uuid
  )
    AND deleted = false;

  -- 7. Post-verify: all 26 pinned orders are now archived & verified paid total is 100% unchanged
  SELECT count(*) INTO v_still_active
  FROM public.orders_v2 o
  JOIN _tier1_manifest m ON m.order_id = o.id
  WHERE o.deleted = false;
  IF v_still_active <> 0 THEN
    RAISE EXCEPTION 'Aborting Migration 034: % pinned Tier 1 orders remained active.', v_still_active;
  END IF;

  SELECT coalesce(sum(paid_amount), 0) INTO v_post_paid_sum
  FROM public.orders_v2
  WHERE deleted = false;
  IF v_post_paid_sum <> v_pre_paid_sum THEN
    RAISE EXCEPTION 'Aborting Migration 034: active paid_amount changed from % to %.', v_pre_paid_sum, v_post_paid_sum;
  END IF;
END
$$;

COMMIT;
