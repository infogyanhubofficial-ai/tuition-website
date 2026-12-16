-- GyanHub: Single Atomic Transactional Cleanup & Permanent Prevention of Duplicate Physical Invoices
--
-- Design guarantees:
--   1. ZERO CONCURRENCY GAP: Cleanup, partial unique index creation, and idempotent trigger update
--      execute inside ONE transaction under SHARE ROW EXCLUSIVE locks on physical_leads and orders_v2.
--   2. STALE-RECORD PROTECTION: All 102 audited pairs (91 active + 11 soft-deleted leads) are pinned
--      by exact UUID, bill_no, locked_price, paid_amount, status, lead deleted flag, and updated_at
--      timestamp from the verified production backup. If ANY row changed since the backup, or if any
--      unexpected duplicate exists, the transaction aborts and rolls back atomically with zero writes.
--   3. SOFT-ARCHIVE ONLY: Never hard-deletes invoices or leads; preserves original IDs, bill numbers,
--      notes, payments, confirmation statuses, RLS policies, and triggers (trg_guard_order_archive).

BEGIN;

LOCK TABLE public.physical_leads, public.orders_v2 IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  v_over_two integer;
  v_current_dup_leads integer;
  v_matched_pairs integer;
  v_dep_count integer;
  v_archived_count integer;
  v_remaining_dupes integer;
  v_retained_active integer;
  v_target_ids uuid[];
  v_active_retain_ids uuid[];
BEGIN
  -- 1. Abort if any physical lead has >2 active invoices.
  SELECT count(*) INTO v_over_two
  FROM (
    SELECT o.leads_id
    FROM public.orders_v2 o
    WHERE o.leads_id IS NOT NULL AND o.deleted = false
    GROUP BY o.leads_id
    HAVING count(*) > 2
  ) s;

  IF v_over_two <> 0 THEN
    RAISE EXCEPTION 'Aborting: found % physical leads with >2 active invoices.', v_over_two;
  END IF;

  -- 2. Abort if total current duplicate physical leads differs from audited 102.
  SELECT count(*) INTO v_current_dup_leads
  FROM (
    SELECT o.leads_id
    FROM public.orders_v2 o
    WHERE o.leads_id IS NOT NULL AND o.deleted = false
    GROUP BY o.leads_id
    HAVING count(*) > 1
  ) s;

  IF v_current_dup_leads <> 102 THEN
    RAISE EXCEPTION 'Aborting: expected 102 duplicate physical leads, found %.', v_current_dup_leads;
  END IF;

  -- 3. Pin and verify all 102 audited pairs against live state (detects ANY stale/changed record).
  WITH expected(
    leads_id, lead_deleted,
    archive_id, archive_bill_no, archive_ver, archive_locked, archive_paid, archive_status,
    retain_id, retain_bill_no, retain_ver, retain_locked, retain_paid, retain_status
  ) AS (
    VALUES
    ('6e4b4180-db4c-466b-b492-50cad2ec0ed2'::uuid, 'f'::boolean, 'f61b5a55-1764-41c9-84aa-9381c9f5a880'::uuid, 1417, '2026-07-21 21:11:41.865+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '4de4283e-eeaa-4f32-a0dd-ac85c56442d1'::uuid, 1418, '2026-07-19 19:10:18.889+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('4f11b42e-05e8-4074-a493-5c7d4e4c54c6'::uuid, 'f'::boolean, '9e4d907f-6f57-4129-b3d1-aeba9d627089'::uuid, 1427, '2026-07-12 20:35:13.278794+05:45'::timestamptz, 10000.00::numeric, 0.00::numeric, 'pending', '49adb58a-2171-4c2c-af95-1eaeb5b6e30d'::uuid, 1428, '2026-07-12 20:38:11.41+05:45'::timestamptz, 7200.00::numeric, 700.00::numeric, 'verified'),
    ('2e7c66b1-219e-44a9-bdbd-f987164978af'::uuid, 'f'::boolean, '8ad47b80-6a37-431e-96b2-254ca3d96e84'::uuid, 1430, '2026-07-27 20:58:30.416+05:45'::timestamptz, 8000.00::numeric, 8000.00::numeric, 'verified', 'a368765a-0095-444f-b5bf-6fbf08d78d6f'::uuid, 1431, '2026-07-27 20:41:20.977+05:45'::timestamptz, 8000.00::numeric, 8000.00::numeric, 'verified'),
    ('923fa676-7bf9-48bb-9565-de7107b55493'::uuid, 'f'::boolean, '4a5f3660-36da-4046-87da-5795bc735517'::uuid, 1440, '2026-07-21 21:11:37.048+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '4788f1c6-3a04-463c-a609-ebf809842b14'::uuid, 1441, '2026-07-21 10:08:50.079+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('b8f1a3f9-5b76-47bd-bc2c-184ee4345b85'::uuid, 'f'::boolean, 'd4842303-a3af-4f6b-9f2b-e0578967e897'::uuid, 1442, '2026-07-21 21:11:34.744+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', 'ebfa8f1c-e235-49e5-9255-761c31d9e4b2'::uuid, 1443, '2026-07-21 10:08:42.152+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('616fff3b-9f78-480b-a29f-a11f7fef6d11'::uuid, 'f'::boolean, 'f01e7c53-8af0-492e-b944-5c0ffe3e873e'::uuid, 1447, '2026-07-18 11:11:20.348+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'b4f2fd9e-45db-4913-947b-880ac3e9beee'::uuid, 1448, '2026-07-18 11:11:20.348+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('538131fa-f5a9-4867-bedf-b9c29ed0c12a'::uuid, 'f'::boolean, '3ea32161-1349-4f2b-bd6e-0c8352bb9ed2'::uuid, 1449, '2026-07-19 08:05:11.019+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'b33610f5-c03e-480d-a5cc-b4939b63b5a4'::uuid, 1450, '2026-07-19 08:05:11.019+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('15ddf0ad-ce22-46fc-9375-81427dddc497'::uuid, 'f'::boolean, '99a32e92-997e-49ea-bffb-43244533b22b'::uuid, 1454, '2026-07-29 13:04:49.388+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'a74a9931-21ea-4523-861c-4fce67e93fdf'::uuid, 1455, '2026-07-29 13:04:49.388+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('3307a37c-fa16-40ab-b9f5-2db68733d1a0'::uuid, 'f'::boolean, 'fbc12885-8cb8-4d17-85ed-b6146f8bfb1c'::uuid, 1458, '2026-07-18 12:41:27.286+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '29359d03-37cb-4e3b-a8fc-441d3375d534'::uuid, 1459, '2026-07-17 09:49:53.483+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('bd434424-1348-4cf8-aea5-c7faedc6f02d'::uuid, 'f'::boolean, 'cab6e74a-0666-4ff1-8d2c-a008fdf4f534'::uuid, 1461, '2026-07-21 21:11:24.609+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '7f37edbd-dd28-4ccf-9117-12526451e582'::uuid, 1462, '2026-07-21 10:08:01.006+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('a1d85517-245f-4366-807d-88cef5165bad'::uuid, 'f'::boolean, 'c5bf9437-659b-4783-8f0a-6dff77f399d5'::uuid, 1470, '2026-07-18 12:41:32.998+05:45'::timestamptz, 6000.00::numeric, 600.00::numeric, 'verified', '2c403366-cd91-4360-b277-dcfd2f3f2990'::uuid, 1471, '2026-07-18 12:07:39.648+05:45'::timestamptz, 6000.00::numeric, 600.00::numeric, 'verified'),
    ('6f4a7b93-2044-4211-b313-b94a49c6f3d9'::uuid, 'f'::boolean, '5a620d6c-278b-4e36-92bb-185c82a9ea9b'::uuid, 1472, '2026-07-21 21:11:21.057+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '716f31cc-8f40-41f4-bf6d-386801a3f3a5'::uuid, 1473, '2026-07-21 10:07:18.624+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('03ac40dc-bff0-4eaf-814f-580601228938'::uuid, 'f'::boolean, 'f5d6a45d-7bb6-40d6-9f8c-137aeed2ea6d'::uuid, 1474, '2026-11-09 18:11:16.2+05:45'::timestamptz, 8000.00::numeric, 8000.00::numeric, 'verified', 'fdda08b5-6ebc-45b0-b053-afca52963236'::uuid, 1475, '2026-11-09 18:11:18.008+05:45'::timestamptz, 8000.00::numeric, 8000.00::numeric, 'verified'),
    ('ecc35f46-7736-4c1d-b738-46efd4a14f5e'::uuid, 'f'::boolean, '421b4723-2ccc-41c7-b4c2-67057741c463'::uuid, 1477, '2026-07-18 12:41:35.135+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '7f49a271-5667-4c08-803e-9a7b734a8e8a'::uuid, 1478, '2026-07-17 10:43:24.498+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('f8e8310d-de11-4dbb-8207-d486d4bff75a'::uuid, 'f'::boolean, '94911e50-81de-4ad7-804e-3361c5c050d7'::uuid, 1483, '2026-07-27 20:39:34.113+05:45'::timestamptz, 8000.00::numeric, 0.00::numeric, 'pending', '6305ef81-055e-4216-beed-6cae3b9eaf71'::uuid, 1484, '2026-07-27 20:39:34.113+05:45'::timestamptz, 8000.00::numeric, 0.00::numeric, 'verified'),
    ('7a6871a3-8540-412a-9f8f-f2dd06ac0adc'::uuid, 'f'::boolean, '66e637ef-c490-4ce6-8c14-7367e0650249'::uuid, 1487, '2026-07-16 11:43:56.538422+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'd0ffcbb8-5f54-4971-8716-47a11eab2305'::uuid, 1488, '2026-07-16 11:43:56.746763+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('5ff3ce93-43af-4640-a53c-6a9dbf8e8e04'::uuid, 'f'::boolean, 'b910653e-3409-48bd-ae27-f280175b9b0d'::uuid, 1489, '2026-07-20 23:43:26.965+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', 'c27ac7e6-d5a9-4f42-9736-ba8a89ba3ad4'::uuid, 1490, '2026-07-19 10:43:47.311+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('36fef9fb-3165-4f5a-bf15-8c3643c0227f'::uuid, 'f'::boolean, '8b083d1c-6e70-461d-aaa5-380b0326d9a9'::uuid, 1495, '2026-07-21 21:11:16.912+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '0922cb1e-489f-4395-90d3-95aed00f891f'::uuid, 1496, '2026-07-19 19:10:52.615+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('bbd3497c-64e7-4185-a221-78f94db90208'::uuid, 'f'::boolean, '6a8133f1-ad9b-4b9b-b2a2-8dd62e0592e4'::uuid, 1500, '2026-07-18 12:41:48.022+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '5b36d019-b938-4481-892b-d65521711ab7'::uuid, 1501, '2026-07-18 12:41:51.872+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('2fb08f8f-dcda-4225-a4d3-8f742f8ff89e'::uuid, 'f'::boolean, 'ceb7b1a4-5e61-41de-8274-2b1816696717'::uuid, 1508, '2026-07-21 21:11:13.168+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified', 'b02301af-77fe-4d16-b0a4-a5db27c1cfc0'::uuid, 1509, '2026-07-21 10:07:00.771+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('4b3d24fe-7da4-4fb1-904d-4bafad47d7be'::uuid, 'f'::boolean, '94e400eb-9bc7-495c-9834-79a003ec6299'::uuid, 1532, '2026-08-09 12:58:58.008+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'a59fbe28-08d5-4bb4-a62c-39b63542914c'::uuid, 1533, '2026-08-09 08:45:30.958+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('8721b95e-8907-4cb4-8846-81dc9e58cfc9'::uuid, 'f'::boolean, '838dfed2-5059-4e35-b533-541db5e47151'::uuid, 1536, '2026-08-03 21:32:27.826+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '4d2b5482-ad88-4428-9130-387e1ad56adb'::uuid, 1537, '2026-08-03 21:32:27.826+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('8ce60207-dd84-4f5e-a629-432d19eb227b'::uuid, 'f'::boolean, 'ba762ec6-2beb-452e-923b-313efa81bce4'::uuid, 1540, '2026-07-21 22:36:21.970598+05:45'::timestamptz, 10000.00::numeric, 0.00::numeric, 'pending', '7fe6cdad-7898-4cc8-b4f3-b7c6ece3bf4a'::uuid, 1541, '2026-07-23 13:58:24.795+05:45'::timestamptz, 8000.00::numeric, 500.00::numeric, 'verified'),
    ('c3c86155-f97c-4dff-a2f9-d094398c3f7f'::uuid, 'f'::boolean, '649c8010-cc97-4b96-a23f-0fee90d05dda'::uuid, 1542, '2026-07-26 22:21:57.368+05:45'::timestamptz, 8000.00::numeric, 8000.00::numeric, 'verified', '531ad24f-eac3-4d60-acc4-5048a950af74'::uuid, 1543, '2026-07-26 22:15:26.208+05:45'::timestamptz, 8000.00::numeric, 8000.00::numeric, 'verified'),
    ('3b80d676-4c0e-4e38-bb24-9cf6be2438c0'::uuid, 'f'::boolean, '27c8b288-51b0-4d82-8376-0bbf4e73576b'::uuid, 1582, '2026-07-26 22:10:46.225453+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending', 'b41d993e-fa01-4886-95fa-e96988df8cc2'::uuid, 1583, '2026-07-26 22:21:32.143+05:45'::timestamptz, 6000.00::numeric, 600.00::numeric, 'verified'),
    ('07985e2c-a0da-4d13-af15-5a6da8c50994'::uuid, 'f'::boolean, '469d48af-08ab-4af1-bfb4-af4781499ea5'::uuid, 1584, '2026-07-26 22:11:20.882081+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending', '5ab3295a-ed14-4c8a-8d1f-0ad8c4191f3f'::uuid, 1585, '2026-07-26 22:21:33.72+05:45'::timestamptz, 6000.00::numeric, 600.00::numeric, 'verified'),
    ('36a2c331-2909-4adc-bb97-cf03a62f74af'::uuid, 'f'::boolean, '667251e9-c5f3-4350-add3-4a716318e083'::uuid, 1589, '2026-07-26 22:17:56.48162+05:45'::timestamptz, 10000.00::numeric, 0.00::numeric, 'pending', '3336545d-2bdd-4e44-8792-0f119e4633a1'::uuid, 1590, '2026-07-26 22:17:56.606496+05:45'::timestamptz, 7000.00::numeric, 7000.00::numeric, 'verified'),
    ('60a2dfb2-c1fe-42ee-9748-30afc468399c'::uuid, 'f'::boolean, '2d52a7f1-3c4f-4a16-8c43-ee2d848bbf31'::uuid, 1600, '2026-08-02 21:53:55.482+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'f7c4012c-3e14-42ae-8cda-cfc97de1e45f'::uuid, 1601, '2026-08-02 09:10:15.592+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('0319c90b-3a54-40b9-a35f-fc1783d92a57'::uuid, 'f'::boolean, 'b5fb73cf-1cd2-4c28-82f2-673e6357e5d4'::uuid, 1615, '2026-08-02 21:54:08.896+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'ccded07d-693e-40ae-b020-35fe49b5e7d3'::uuid, 1616, '2026-08-02 09:10:34.071+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('d1b6145a-fcde-4fea-87f2-5a33b350513d'::uuid, 'f'::boolean, '6f81ead7-fa50-42e0-bc05-24000a51e775'::uuid, 1623, '2026-08-02 21:53:58.384+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '1732779b-a2f9-4d74-a8ec-153a6c100af3'::uuid, 1624, '2026-08-02 09:12:41.873+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('6a094967-a0af-46d4-a654-3b1479a4f3b7'::uuid, 'f'::boolean, '8b64e0e4-6cb7-45ab-92e9-fa6b4c9f066a'::uuid, 1626, '2026-08-03 17:01:24.808+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '17b117ea-871e-444f-99e9-ef3208b577ea'::uuid, 1627, '2026-08-03 09:37:10.192+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('43706793-5de0-4d5f-8600-d3065b57574c'::uuid, 'f'::boolean, '747dd269-4fc2-4b22-83a2-291dc3dbdb29'::uuid, 1628, '2026-08-03 17:01:28.177+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '4be8b73c-99e7-44af-9932-6ce68bf5d40f'::uuid, 1629, '2026-08-03 09:37:03.815+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('c11922a7-1834-4cdd-b28a-58bef302f764'::uuid, 'f'::boolean, '09b650a2-873d-4f3d-8569-cd51225a4136'::uuid, 1630, '2026-12-16 16:13:31.413042+05:45'::timestamptz, 5500.00::numeric, 0.00::numeric, 'pending', '28276251-6c68-4d8a-97c9-12a017dedad7'::uuid, 1631, '2026-08-03 09:36:50.188+05:45'::timestamptz, 5500.00::numeric, 0.00::numeric, 'verified'),
    ('8f1d8e2f-e6c2-4dc1-b83a-3e455f1862fa'::uuid, 'f'::boolean, 'a8536153-adbe-4ebe-ad6a-3a0a3433e344'::uuid, 1632, '2026-08-09 12:59:05.735+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '8e9ba1ab-2882-4d10-8d97-b6a270e92583'::uuid, 1633, '2026-08-04 07:41:35.279+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('6b77f2a2-4739-44ef-91d4-13306e60662f'::uuid, 'f'::boolean, 'e56ec58d-2c18-46b8-b73e-51bcbfa0bfa6'::uuid, 1640, '2026-08-03 17:01:26.648+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '34d1895b-f8e9-4ea7-9bee-4c13276545ce'::uuid, 1641, '2026-08-03 09:37:27.446+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('fb692e2c-a134-4627-95b2-64aa8fbfcdde'::uuid, 'f'::boolean, 'f91d9ca0-559c-4656-960a-b38be49a4d83'::uuid, 1642, '2026-08-03 09:37:56.787+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending', 'b81f41fe-2e70-40f6-a998-1f2596d9f445'::uuid, 1643, '2026-08-03 09:37:56.787+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'verified'),
    ('f6edb87e-fab6-42c5-bec0-114a57e885e3'::uuid, 'f'::boolean, '8e33efe7-6f2e-428f-9b9d-13a011adb79c'::uuid, 1644, '2026-08-16 10:36:57.745+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'e781da7d-8de3-4831-8ab1-229930b07961'::uuid, 1645, '2026-08-16 10:36:57.745+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('9a4446a6-d5c5-455e-a20b-75eb27390b90'::uuid, 'f'::boolean, '7ad7ee11-0698-4e55-8218-db4c9fe4df91'::uuid, 1647, '2026-08-09 12:59:03.751+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'a31ece04-3430-4663-b1bd-14ca4b21aa7e'::uuid, 1648, '2026-08-09 08:43:37.289+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('cabbc875-3be5-4406-8f9e-35974e43e1f2'::uuid, 'f'::boolean, '3846f450-6dcf-4121-ac73-15a4af9ae465'::uuid, 1653, '2026-07-30 16:36:01.500081+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'cc3dd40f-e7d4-4aeb-bdee-b3d3036f8313'::uuid, 1654, '2026-07-30 21:59:29.61+05:45'::timestamptz, 6000.00::numeric, 600.00::numeric, 'verified'),
    ('0487548d-e0d0-45a6-be31-fdfe353b57af'::uuid, 'f'::boolean, 'fdfc7d25-2e8b-453d-b211-96b8fdc40ccc'::uuid, 1656, '2026-07-30 21:10:21.278809+05:45'::timestamptz, 10000.00::numeric, 0.00::numeric, 'pending', 'effbe007-df23-4029-91e8-853fedc64e10'::uuid, 1657, '2026-07-30 21:10:21.51519+05:45'::timestamptz, 8000.00::numeric, 8000.00::numeric, 'verified'),
    ('498d7fa7-30b8-4bdc-b267-c6ad78b5677e'::uuid, 'f'::boolean, '46fc5d2c-fb3a-47a0-8241-985f0d868f98'::uuid, 1661, '2026-08-03 10:49:00.153+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '4d156c81-e54a-4d6f-8fe8-885b487715bd'::uuid, 1662, '2026-08-02 22:12:34.522+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('fe13f64b-153b-4e9b-add4-6099ed8ff96a'::uuid, 'f'::boolean, '62778cc0-5221-414c-a303-d185be2cc7be'::uuid, 1674, '2026-08-02 13:15:45.813874+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '8c86ba47-0c74-4872-b931-cabe9dac298c'::uuid, 1675, '2026-08-02 13:15:46.001357+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('0be4732e-adcf-4455-bdf7-3c4c0a4e59d3'::uuid, 'f'::boolean, 'ccce7cf1-ad82-47c8-b152-bb9d92473ed2'::uuid, 1676, '2026-08-02 14:53:58.026865+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'a2210242-c8d5-459f-a130-8662a3670bbd'::uuid, 1677, '2026-08-02 14:53:58.240237+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('266f8ad2-7252-4bef-be0f-e808546c2573'::uuid, 'f'::boolean, '72d500b7-abb5-441d-b990-6c7a777f459c'::uuid, 1685, '2026-08-03 07:24:04.737789+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '8a3bf43d-fd3f-44ea-b104-ec02f0248474'::uuid, 1686, '2026-08-03 07:24:05.123162+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('64a623ce-a825-4058-a9c8-e477edefb329'::uuid, 'f'::boolean, '9f76ae1c-4f70-479d-9d1a-3bfc2579a2ed'::uuid, 1693, '2026-08-03 14:40:41.729771+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'b5f66f0f-ab70-4800-a455-b59b3d51ebbf'::uuid, 1694, '2026-08-03 14:40:42.007346+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('e8e2a247-c30f-448d-b353-b0d766bb0810'::uuid, 'f'::boolean, '0c5e08ae-1cb8-4e40-aaad-bd1a0ad15297'::uuid, 1715, '2026-08-09 08:44:30.519861+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '2ebb02eb-e6a4-40cd-9e8a-870bb7c27295'::uuid, 1716, '2026-08-09 08:44:30.700029+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('de31e1f8-f4e5-4d87-91e6-edd8d68759ce'::uuid, 'f'::boolean, 'fb8ed022-019c-47a2-958e-de2e5f582b7f'::uuid, 1721, '2026-08-25 21:02:07.227+05:45'::timestamptz, 6000.00::numeric, 2500.00::numeric, 'verified', 'c32a85c3-dad1-4239-b498-8ab40d143057'::uuid, 1722, '2026-08-23 08:43:54.326+05:45'::timestamptz, 6000.00::numeric, 2500.00::numeric, 'verified'),
    ('adc7444d-cdfc-435e-88d7-7e0013301add'::uuid, 'f'::boolean, '79090ad0-5991-4114-bab7-fe70dddac3be'::uuid, 1749, '2026-08-22 09:20:48.257+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified', '6eb383dd-43c3-4145-888c-f690c0d5ec03'::uuid, 1750, '2026-08-21 08:33:17.365+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('84c3ac39-7aea-4a2a-ac11-c5aee05bdd78'::uuid, 'f'::boolean, 'a667b60c-c51a-4546-8f4d-0bbc4fe8993e'::uuid, 1754, '2026-08-22 09:20:49.921+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '91d5d465-6fad-44d5-9451-d7347bad04e0'::uuid, 1755, '2026-08-20 11:55:50.083+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('40d84713-9691-4b87-bbff-23a799952a7e'::uuid, 'f'::boolean, '5ac04ef0-90aa-4d6e-a9bb-8b441bb73f92'::uuid, 1756, '2026-08-22 09:20:51.745+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified', '0d850a16-5eaf-4f2a-85c2-5a738f60e7fe'::uuid, 1757, '2026-08-18 09:13:02.03+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('52ffa77b-9641-4e4f-9c2c-92b6fa41df58'::uuid, 'f'::boolean, '9d82bb91-a53e-46c4-be79-4feb1fa9a0f8'::uuid, 1758, '2026-08-12 17:03:55.204217+05:45'::timestamptz, 9000.00::numeric, 0.00::numeric, 'pending', '1c552e89-4803-47fc-839b-499298af23d2'::uuid, 1759, '2026-08-12 17:10:44.76+05:45'::timestamptz, 6500.00::numeric, 1000.00::numeric, 'verified'),
    ('83c67c55-fec2-4b24-a010-96b3570f2139'::uuid, 'f'::boolean, 'c7294929-cf1e-4d5c-82d1-e33f71f1ef16'::uuid, 1765, '2026-08-22 09:20:53.376+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'e02b7279-dff6-4e10-a1b3-8cb427587cea'::uuid, 1766, '2026-08-18 08:59:32.774+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('1dfb5131-f77a-4037-a203-da00f28c3019'::uuid, 'f'::boolean, 'b22fa8af-030d-4a93-944a-b5ae4ce50354'::uuid, 1767, '2026-08-22 09:20:55.409+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '84bca724-2f82-41ff-b707-a9bcbc9591a7'::uuid, 1768, '2026-08-18 09:16:00.137+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('a27d7422-50a2-4a8f-954e-1238c372d8b8'::uuid, 'f'::boolean, '27641278-5c00-45ba-a07f-b22952ca4861'::uuid, 1772, '2026-08-13 14:46:30.352031+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '03cadf22-8a83-4d7c-a06a-1e0770d7fd68'::uuid, 1773, '2026-08-13 14:46:30.578053+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('d69f29d1-af39-4ba1-875d-bd5e3a2c28a7'::uuid, 'f'::boolean, '99176b87-e9e4-4a8a-ab22-08d418863fdc'::uuid, 1774, '2026-08-13 16:15:44.490739+05:45'::timestamptz, 9000.00::numeric, 0.00::numeric, 'pending', '4f86fb10-b6d1-4e5a-8bcf-2bf40fc998a7'::uuid, 1775, '2026-08-17 14:27:03.053+05:45'::timestamptz, 6000.00::numeric, 500.00::numeric, 'verified'),
    ('59f26b59-0b0a-404a-8350-fb917b0e0885'::uuid, 'f'::boolean, 'cd3c9e1e-e320-4231-b7f0-7a580b319795'::uuid, 1776, '2026-08-13 16:16:31.989399+05:45'::timestamptz, 9000.00::numeric, 0.00::numeric, 'pending', 'eb7ee3c2-dcaf-4e3b-9f5f-94e6a2f6aeb0'::uuid, 1777, '2026-08-17 14:27:04.605+05:45'::timestamptz, 6500.00::numeric, 5000.00::numeric, 'verified'),
    ('842cf66b-fbf1-46b2-b1c3-a08303bd07a1'::uuid, 'f'::boolean, '971c5b81-4752-4c38-97e5-43222b3d7837'::uuid, 1786, '2026-08-22 09:20:56.962+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '32f36a16-8106-4d07-8c0d-9a8b20835ed1'::uuid, 1787, '2026-08-20 11:55:36.687+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('5f20308a-15d1-4d54-899e-afdebe443dde'::uuid, 'f'::boolean, 'fa9daeb8-d6fc-4379-8bda-7d4837c53581'::uuid, 1797, '2026-08-22 09:20:58.761+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '0c1f5020-5071-476c-9fa7-c48c2df4ea50'::uuid, 1798, '2026-08-21 08:30:48.971+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('f62ab165-64ca-492d-9c08-3108b5527c4a'::uuid, 'f'::boolean, '7dcc4227-3f2b-4485-a2cf-614ce03b8dcf'::uuid, 1803, '2026-08-25 21:02:08.892+05:45'::timestamptz, 6000.00::numeric, 5000.00::numeric, 'verified', '703e28bf-a1c7-4a48-b894-b2ebf04a938c'::uuid, 1804, '2026-08-24 09:25:10.118+05:45'::timestamptz, 6000.00::numeric, 5000.00::numeric, 'verified'),
    ('cfc1d7c1-1ce4-4852-b6e7-0745f54e1feb'::uuid, 'f'::boolean, '3d867420-602e-4c25-b1d2-24ef9c8f9bc1'::uuid, 1807, '2026-08-22 09:21:00.361+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'd4b1efd2-8c89-4cd6-b4f9-505bb010f2e4'::uuid, 1808, '2026-08-17 19:39:19.884+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('d290328a-f0e9-4af7-927d-d751a26b587a'::uuid, 'f'::boolean, 'bf0a1548-6862-42bf-a6bc-59e56b6914d3'::uuid, 1816, '2026-08-26 10:07:34.935+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '827c0915-75a5-4caa-9928-8687b374fc28'::uuid, 1817, '2026-08-26 10:07:34.935+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('7ab5c172-6db5-4466-8ace-ba6facd7b9c9'::uuid, 'f'::boolean, '24dde609-417a-488d-997a-2e16315c8af5'::uuid, 1818, '2026-08-23 19:06:20.79+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified', 'c7dcb5da-9e8a-46e3-93bd-20e3f5095906'::uuid, 1819, '2026-08-23 19:06:20.79+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('0392d345-fcd7-47de-9c53-698e42b9441e'::uuid, 'f'::boolean, '47c5cdc1-2b01-451a-bc14-c45c46e92408'::uuid, 1821, '2026-08-22 09:21:03.896+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified', '829f56ef-be5f-4458-97c0-a9063c105604'::uuid, 1822, '2026-08-19 08:14:37.568+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('edff474e-0f5a-4bfb-8005-cfe32739a05a'::uuid, 'f'::boolean, '9f3017d3-37be-43d8-89b1-eb04958302da'::uuid, 1830, '2026-08-22 09:21:05.593+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '4db6c478-466c-431d-8262-055e79a74c4f'::uuid, 1831, '2026-08-21 08:29:58.415+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('88b3a705-6129-40df-8c65-8d084ac8ed66'::uuid, 'f'::boolean, 'c92ae648-4fb0-4fb1-b148-e37e83ee1fea'::uuid, 1837, '2026-08-18 09:01:48.567234+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'a04a1404-d55b-404a-b8a0-62bd0d939c3e'::uuid, 1838, '2026-08-18 09:01:48.727113+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('f718ab02-9558-4f7f-a3af-ca6d6baf5fb5'::uuid, 'f'::boolean, '3b7d76dd-fd4b-4744-ba62-e76bae583807'::uuid, 1839, '2026-08-18 09:03:10.839728+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '0cc07ffa-ce0c-4058-92be-4222343d428c'::uuid, 1840, '2026-08-18 09:03:11.097998+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('09f5f82e-bde6-427c-b2fe-b67b3a5947cd'::uuid, 'f'::boolean, 'e761e11d-dbe6-4cdf-8417-2470cd40b7a0'::uuid, 1841, '2026-08-18 09:03:58.929242+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '055c52aa-a9fb-454f-969f-2d5827c871f1'::uuid, 1842, '2026-08-18 09:03:59.075786+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('b4df6ab5-4c26-42e4-b1b6-b8526dea67bb'::uuid, 'f'::boolean, '855cbe59-69df-4527-8d8f-739d1994a652'::uuid, 1843, '2026-08-18 09:05:44.167171+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '1fd9b4b1-9403-4c66-b27f-789d524f275a'::uuid, 1844, '2026-08-18 09:05:44.324184+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('2f85d08a-6d12-4281-ba73-6cf6cdd45beb'::uuid, 'f'::boolean, '262e8d1b-f98f-4886-89a9-7d9b555017b8'::uuid, 1845, '2026-08-18 09:12:51.721944+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'f47edd4d-d216-4d1f-b4c6-97f7d6833b9d'::uuid, 1846, '2026-08-18 09:12:51.901099+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('82658e77-b7f6-4264-97cb-87d35a833d3b'::uuid, 'f'::boolean, '0adb2300-ea00-484f-b232-ff842f257431'::uuid, 1847, '2026-08-26 10:07:20.198+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'a77a88d3-3558-462b-8fd8-4429f6eda945'::uuid, 1848, '2026-08-26 10:07:20.198+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('436946ab-ac4f-47fc-89bd-84d5e118510b'::uuid, 'f'::boolean, '2458f08c-0f66-409c-abe8-cd1b78e5640f'::uuid, 1855, '2026-08-22 09:21:23.048+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'd62467a0-be1f-4633-9420-5b4e3c0086bc'::uuid, 1856, '2026-08-22 09:21:24.896+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('ef4a00a8-b877-48e7-b67c-f12f132fe5f1'::uuid, 'f'::boolean, '25ae05bf-54d9-4f9e-b571-9155359baf6e'::uuid, 1858, '2026-08-18 12:48:40.678177+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '0b439820-de12-4994-af7e-c6dfe051876d'::uuid, 1859, '2026-08-18 12:48:40.937688+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('d50acac4-f310-4271-bd93-573e66152e74'::uuid, 'f'::boolean, '837dc047-7ec7-4d2b-9878-2ef1b0fdec1a'::uuid, 1860, '2026-09-01 10:18:34.116+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'fe0adf8b-05b7-4c49-b288-b664a364c7f6'::uuid, 1861, '2026-09-01 10:18:34.116+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('db46a931-b60a-4165-ac4b-52ecd59a70d7'::uuid, 'f'::boolean, '8dc1fa20-473b-4519-9cdc-9e3fdb4ecfed'::uuid, 1875, '2026-08-20 11:55:03.397613+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'b49c9dbc-625d-4243-b3fb-1b041c2e6e54'::uuid, 1876, '2026-08-20 11:55:04.123356+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('e1819812-ea9c-4c20-b704-b5016404dae4'::uuid, 'f'::boolean, 'ba7e3c39-e48b-45cd-bc5f-3c49b4d12b50'::uuid, 1903, '2026-08-23 14:56:30.504078+05:45'::timestamptz, 10000.00::numeric, 0.00::numeric, 'pending', 'f9ea2195-b8c3-4b2a-b155-6ce276002b2f'::uuid, 1904, '2026-08-25 21:02:15.635+05:45'::timestamptz, 9000.00::numeric, 500.00::numeric, 'verified'),
    ('3b808958-9d9c-48af-a03b-1243fe635e0f'::uuid, 'f'::boolean, '732e2669-3f2d-409c-a519-0cd04a9204c4'::uuid, 1906, '2026-08-23 14:59:45.907683+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '7b2b8944-48bc-48a5-9302-0e16857818aa'::uuid, 1907, '2026-08-23 14:59:46.073396+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('ade5052d-8735-4c63-a5fd-e20a02db0759'::uuid, 'f'::boolean, '9edb1421-4693-4bcc-a7e4-e629e9f58f92'::uuid, 1908, '2026-11-09 18:11:20.231+05:45'::timestamptz, 6000.00::numeric, 1000.00::numeric, 'verified', 'db731254-d953-448a-b575-d82be2222092'::uuid, 1909, '2026-09-01 10:33:56.431+05:45'::timestamptz, 6000.00::numeric, 1000.00::numeric, 'verified'),
    ('f547a14f-176d-48a1-aa35-2e7fce8a5457'::uuid, 'f'::boolean, '2c3e1e88-8c5b-414a-9b0f-88f665c22f59'::uuid, 1916, '2026-08-23 20:25:51.3201+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'd99e6fd7-c4b2-4f99-b9f5-88db1576395c'::uuid, 1917, '2026-08-23 20:25:51.649273+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('f8f97a38-9243-47f5-9fab-42e0d263ecb7'::uuid, 'f'::boolean, '870b70de-2cae-44dc-aad3-226522c19a9a'::uuid, 1922, '2026-11-09 18:11:26.504+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'c324c2f2-6cda-466b-b942-23d74ea45a86'::uuid, 1923, '2026-09-04 09:49:54.502+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('a42385aa-5e00-4ef4-9851-827dc8fde7a5'::uuid, 'f'::boolean, 'f49ce141-2656-4ca9-abc6-aae8657bb907'::uuid, 1934, '2026-11-09 18:11:24.703+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', 'edfb9ed1-847b-47b8-ba2a-a07ce6d8d0eb'::uuid, 1935, '2026-09-04 09:53:16.216+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('f684caf6-af41-4e64-b95b-74b3467711cc'::uuid, 'f'::boolean, 'a65dde6e-3a80-4a28-8f0a-12368dbea9ae'::uuid, 1936, '2026-11-09 18:11:23.168+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', 'b8bc736e-dbd4-457b-a081-55ebb6a2f9eb'::uuid, 1937, '2026-09-04 09:53:00.26+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('91e08513-fc6c-40ac-8407-ee0fa065fd12'::uuid, 'f'::boolean, '531221c8-2c02-48a1-9a8e-815dd7bdb3c0'::uuid, 1945, '2026-08-29 17:27:50.74+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'a436fcbf-b40c-476d-8d17-87929280bc51'::uuid, 1946, '2026-08-29 17:27:52.027+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('9ec57a10-2923-42de-845f-905cd68e51d8'::uuid, 'f'::boolean, '644ec46c-546f-42cc-9377-bd64860c8c2e'::uuid, 1947, '2026-11-09 18:11:29.792+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '5b236abc-7295-4f28-b453-87115b32eabd'::uuid, 1948, '2026-09-04 09:50:17.71+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('c3320bdf-3918-443f-a79f-de684c539c12'::uuid, 'f'::boolean, '1490ef37-deed-4216-b8f0-d9e8bac2dcfb'::uuid, 1949, '2026-11-09 18:11:28.296+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', 'f1435146-76b1-4bf7-9180-81f525c8710b'::uuid, 1950, '2026-09-05 10:54:56.473+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('3d201f3f-af31-406a-ba26-bd7e6bec799f'::uuid, 'f'::boolean, '7dab83e1-beaa-454e-a2bf-65efa7940936'::uuid, 1953, '2026-08-26 18:12:38.816386+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'b841c547-9385-4485-a03f-578da40e7a3f'::uuid, 1954, '2026-08-29 17:28:00.316+05:45'::timestamptz, 6000.00::numeric, 600.00::numeric, 'verified'),
    ('0c5a85d9-50b0-4505-b995-c6228a068535'::uuid, 'f'::boolean, '6e8a79f4-8cbf-4196-a47b-4ab5f8a1c2a6'::uuid, 1958, '2026-08-28 13:05:19.014599+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'c3feed81-67c2-4d8e-a341-012aaa18aade'::uuid, 1959, '2026-08-28 13:05:19.228276+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('2127aba1-2468-495f-a7f6-7d2bbb20aacc'::uuid, 'f'::boolean, 'b0b8f81b-1ad6-4a71-affd-a09763fd7ea0'::uuid, 1960, '2026-11-09 18:11:33.168+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified', '7b1086cf-641b-4c9c-aaed-a8e604c81f3f'::uuid, 1961, '2026-09-04 16:58:53.912+05:45'::timestamptz, 5500.00::numeric, 5500.00::numeric, 'verified'),
    ('d3a50a75-61f3-430b-ac73-1f70a4056928'::uuid, 'f'::boolean, '22d3b960-9db8-4c5c-9a1c-1b865c15ef58'::uuid, 1963, '2026-11-09 18:11:37+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified', '7e1cdaaf-779b-4a5b-965a-3c42410540b6'::uuid, 1964, '2026-09-03 17:28:53.279+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('6b592308-2c1a-496c-af49-67960d35e9f9'::uuid, 'f'::boolean, '48cae851-182c-4e4e-874a-4fbd0263e505'::uuid, 2555, '2026-12-01 15:13:57.521522+05:45'::timestamptz, 8000.00::numeric, 0.00::numeric, 'pending', '42f65dd6-ac2a-4740-b7d4-57439231658a'::uuid, 2556, '2026-12-15 00:05:22.987099+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('5c72c724-13d4-410f-93a0-8032f82083dd'::uuid, 'f'::boolean, '1f1fd955-ea29-485e-9cc6-3931f55d123a'::uuid, 2559, '2026-12-03 12:09:43.111976+05:45'::timestamptz, 8000.00::numeric, 0.00::numeric, 'pending', '0067c05c-9d50-4ae3-a6e5-1d214c74068a'::uuid, 2560, '2026-12-10 22:47:33.734+05:45'::timestamptz, 6000.00::numeric, 6000.00::numeric, 'verified'),
    ('631efe3e-46a2-4e86-9ec1-c08fd62edd21'::uuid, 'f'::boolean, '549bb1ad-156d-46c4-b510-6045d653a704'::uuid, 2601, '2026-12-06 09:06:23.273889+05:45'::timestamptz, 8000.00::numeric, 0.00::numeric, 'pending', '014b74dd-9708-469e-ba8d-f1c1888af5c5'::uuid, 2602, '2026-12-10 22:47:40.471+05:45'::timestamptz, 5000.00::numeric, 5000.00::numeric, 'verified'),
    ('acd4fded-e37c-4589-8b5b-8e3ac405b000'::uuid, 't'::boolean, '39b46e1b-1d55-473f-b688-983dc0eead9f'::uuid, 1397, '2026-07-09 23:55:14.589+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending', '8d3da91b-39b1-45e8-a9c4-7ec4c8c86ee6'::uuid, 1398, '2026-07-09 23:55:14.589+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending'),
    ('ee39e330-2564-49d6-bb17-6c0d843bec71'::uuid, 't'::boolean, '4bde4e0f-b8ec-4855-ab34-2473d59f8447'::uuid, 1399, '2026-07-09 23:56:04.516796+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '22b149b8-029d-4f02-9941-096b0f58f53b'::uuid, 1400, '2026-07-09 23:56:04.673863+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending'),
    ('e0972903-15a9-4cfe-ad4c-152d32598467'::uuid, 't'::boolean, 'a6529a00-412a-44d6-a146-1f4613257acb'::uuid, 1401, '2026-07-09 23:56:34.420373+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '33563178-cad0-4af8-8506-da4072277718'::uuid, 1402, '2026-07-09 23:56:34.531051+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending'),
    ('23cad59b-9f3a-46fd-84be-816d188f7b5d'::uuid, 't'::boolean, '08a42138-de57-41d3-b33b-cc81d9e42796'::uuid, 1620, '2026-08-02 21:48:15.46+05:45'::timestamptz, 5000.00::numeric, 0.00::numeric, 'pending', '70ae1cf4-72ea-498c-b886-502a28c716f3'::uuid, 1621, '2026-08-02 21:48:15.46+05:45'::timestamptz, 5000.00::numeric, 0.00::numeric, 'verified'),
    ('68bf7921-641e-49aa-b37b-c2e2bc99dbdd'::uuid, 't'::boolean, 'c8076e9c-be90-4e8a-b892-eddb3ecd2551'::uuid, 1650, '2026-07-30 15:49:54.036232+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '52e16f91-8e76-44c4-87ce-05c5fa9d4bb7'::uuid, 1651, '2026-07-30 21:59:32.534+05:45'::timestamptz, 6000.00::numeric, 600.00::numeric, 'verified'),
    ('6b4d7fc8-58c6-4045-8a10-f57e39e08d24'::uuid, 't'::boolean, '1b5786dc-51e3-4a4b-9024-b3e33ecc636d'::uuid, 1730, '2026-08-10 15:13:34.487168+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'a1083887-e1d4-46f7-8f1a-5b1632353584'::uuid, 1731, '2026-08-12 18:21:34.266+05:45'::timestamptz, 6000.00::numeric, 600.00::numeric, 'verified'),
    ('56b07605-0759-4726-886f-f3fae287adbd'::uuid, 't'::boolean, '703fb46b-b885-43ec-a0ed-7d4193ce4ebd'::uuid, 1823, '2026-08-17 09:50:27.633135+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '05260d26-798b-4226-896e-fee2ecea7c12'::uuid, 1824, '2026-08-17 14:27:58.748+05:45'::timestamptz, 4000.00::numeric, 1000.00::numeric, 'verified'),
    ('5c0ed49b-e090-46f6-907b-92f1f105157b'::uuid, 't'::boolean, 'd4cd1e6c-5c53-4b23-8feb-94bdf06250ae'::uuid, 1924, '2026-08-24 22:09:08.193402+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', '98de361f-2eac-4db2-97ae-85b384866b6e'::uuid, 1925, '2026-08-24 22:09:08.335274+05:45'::timestamptz, 4000.00::numeric, 4000.00::numeric, 'verified'),
    ('fee9bb60-00e7-48d1-bcb1-31b742482aec'::uuid, 't'::boolean, '9dba09af-5aed-44ce-82c8-7c070c062397'::uuid, 1926, '2026-08-24 22:10:10.105106+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'e9098ae8-0e6a-4800-a589-a80e6c82eb0d'::uuid, 1927, '2026-08-24 22:10:10.3645+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending'),
    ('72405f02-766c-496c-bbdd-2c51749b4bb5'::uuid, 't'::boolean, '57c1b707-7fa2-4411-a006-67f3d95c2588'::uuid, 1928, '2026-08-24 22:10:59.542392+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'eea271fb-eca8-434a-83ad-ed429ed8e9bd'::uuid, 1929, '2026-08-24 22:10:59.689794+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending'),
    ('a2e222b1-08e7-4dfa-8d94-e9d98d7b22b0'::uuid, 't'::boolean, 'bc35ead6-f74d-4a29-ae19-551da3a80045'::uuid, 1943, '2026-08-26 10:08:28.817284+05:45'::timestamptz, 7500.00::numeric, 0.00::numeric, 'pending', 'afee5a0a-92b0-4d25-80c8-f71f4a36c40e'::uuid, 1944, '2026-08-26 10:08:29.232065+05:45'::timestamptz, 6000.00::numeric, 0.00::numeric, 'pending')
  ),
  verified AS (
    SELECT e.archive_id, e.retain_id, e.lead_deleted
    FROM expected e
    JOIN public.physical_leads p
      ON p.id = e.leads_id
     AND p.deleted = e.lead_deleted
    JOIN public.orders_v2 o1
      ON o1.id = e.archive_id
     AND o1.leads_id = e.leads_id
     AND o1.deleted = false
     AND o1.order_type = 'Physical Class'
     AND o1.bill_no = e.archive_bill_no
     AND coalesce(o1.updated_at, o1.created_at) = e.archive_ver
     AND o1.locked_price = e.archive_locked
     AND o1.paid_amount = e.archive_paid
     AND o1.pending_amount = 0
     AND o1.status = e.archive_status
     AND (o1.notes IS NULL OR btrim(o1.notes) = '')
     AND NOT public.desk_has_pending_request(o1.notes)
     AND o1.user_id IS NULL
     AND cardinality(coalesce(o1.payment_screenshots, '{}')) = 0
    JOIN public.orders_v2 o2
      ON o2.id = e.retain_id
     AND o2.leads_id = e.leads_id
     AND o2.deleted = false
     AND o2.order_type = 'Physical Class'
     AND o2.bill_no = e.retain_bill_no
     AND coalesce(o2.updated_at, o2.created_at) = e.retain_ver
     AND o2.locked_price = e.retain_locked
     AND o2.paid_amount = e.retain_paid
     AND o2.pending_amount = 0
     AND o2.status = e.retain_status
  )
  SELECT
    count(*),
    array_agg(archive_id),
    array_agg(retain_id) FILTER (WHERE lead_deleted = false)
  INTO v_matched_pairs, v_target_ids, v_active_retain_ids
  FROM verified;

  IF v_matched_pairs <> 102 THEN
    RAISE EXCEPTION
      'Aborting (stale/changed record detected): only % of 102 pinned duplicate pairs matched expected production snapshot.',
      v_matched_pairs;
  END IF;

  -- 4. Verify zero dependent records reference any invoice being archived.
  SELECT (
    (SELECT count(*) FROM public.desk_commissions WHERE invoice = ANY(v_target_ids)) +
    (SELECT count(*) FROM public.desk_history_pages WHERE invoice = ANY(v_target_ids)) +
    (SELECT count(*) FROM public.desk_receipts WHERE invoice = ANY(v_target_ids)) +
    (SELECT count(*) FROM public.desk_review_events WHERE invoice = ANY(v_target_ids)) +
    (SELECT count(*) FROM public.guest_checkout_sessions WHERE order_id = ANY(v_target_ids))
  ) INTO v_dep_count;

  IF v_dep_count <> 0 THEN
    RAISE EXCEPTION 'Aborting: found % dependent records referencing target archive invoices.', v_dep_count;
  END IF;

  -- 5. Soft-archive the exact 102 duplicate trigger-created invoices (trg_guard_order_archive stays active).
  UPDATE public.orders_v2
  SET deleted = true,
      updated_at = clock_timestamp()
  WHERE id = ANY(v_target_ids)
    AND deleted = false;

  GET DIAGNOSTICS v_archived_count = ROW_COUNT;

  IF v_archived_count <> 102 THEN
    RAISE EXCEPTION 'Aborting: expected 102 archived rows, updated %.', v_archived_count;
  END IF;

  -- 6. Post-cleanup assertions inside the same transaction.
  SELECT count(*) INTO v_remaining_dupes
  FROM (
    SELECT o.leads_id
    FROM public.orders_v2 o
    WHERE o.leads_id IS NOT NULL AND o.deleted = false
    GROUP BY o.leads_id
    HAVING count(*) > 1
  ) s;

  IF v_remaining_dupes <> 0 THEN
    RAISE EXCEPTION 'Aborting: % duplicate active physical leads remain after cleanup.', v_remaining_dupes;
  END IF;

  SELECT count(*) INTO v_retained_active
  FROM public.orders_v2 o
  WHERE o.id = ANY(v_active_retain_ids)
    AND o.deleted = false;

  IF v_retained_active <> 91 THEN
    RAISE EXCEPTION 'Aborting: expected 91 active retained invoices, found %.', v_retained_active;
  END IF;
END
$$;

-- 7. Permanent DB-level uniqueness enforcement (same transaction -> ZERO concurrency gap).
CREATE UNIQUE INDEX IF NOT EXISTS orders_v2_one_active_physical_lead_idx
  ON public.orders_v2 (leads_id)
  WHERE leads_id IS NOT NULL AND deleted = false;

-- 8. Idempotent trigger function (locked search_path, skips pre-deleted leads, ON CONFLICT DO NOTHING).
CREATE OR REPLACE FUNCTION public.create_order_from_physical_lead() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $$
BEGIN
  IF COALESCE(NEW.deleted, false) = false THEN
    INSERT INTO public.orders_v2 (
      leads_id,
      order_type,
      order_name,
      locked_price,
      paid_amount,
      pending_amount,
      status,
      full_name,
      email,
      whatsapp_number
    )
    VALUES (
      NEW.id,
      'Physical Class',
      NEW.course_title,
      NEW.course_price,
      0,      -- Force paid_amount to 0
      0,      -- Force pending_amount to 0
      'pending',
      NEW.full_name,
      NEW.email,
      NEW.phone
    )
    ON CONFLICT (leads_id) WHERE leads_id IS NOT NULL AND deleted = false
    DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
