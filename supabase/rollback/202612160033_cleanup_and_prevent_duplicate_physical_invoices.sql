-- Single Atomic Rollback for 202612160033_cleanup_and_prevent_duplicate_physical_invoices.sql
-- Safety Guarantee: Never modifies any post-migration admission, payment, accounting, or VAT row,
-- and ABORTS atomically if any of the 102 affected leads received post-migration transactions.
BEGIN;

LOCK TABLE public.physical_leads, public.orders_v2 IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  v_archive_ids uuid[] := ARRAY[
  'f61b5a55-1764-41c9-84aa-9381c9f5a880'::uuid,
  '9e4d907f-6f57-4129-b3d1-aeba9d627089'::uuid,
  '8ad47b80-6a37-431e-96b2-254ca3d96e84'::uuid,
  '4a5f3660-36da-4046-87da-5795bc735517'::uuid,
  'd4842303-a3af-4f6b-9f2b-e0578967e897'::uuid,
  'f01e7c53-8af0-492e-b944-5c0ffe3e873e'::uuid,
  '3ea32161-1349-4f2b-bd6e-0c8352bb9ed2'::uuid,
  '99a32e92-997e-49ea-bffb-43244533b22b'::uuid,
  'fbc12885-8cb8-4d17-85ed-b6146f8bfb1c'::uuid,
  'cab6e74a-0666-4ff1-8d2c-a008fdf4f534'::uuid,
  'c5bf9437-659b-4783-8f0a-6dff77f399d5'::uuid,
  '5a620d6c-278b-4e36-92bb-185c82a9ea9b'::uuid,
  'f5d6a45d-7bb6-40d6-9f8c-137aeed2ea6d'::uuid,
  '421b4723-2ccc-41c7-b4c2-67057741c463'::uuid,
  '94911e50-81de-4ad7-804e-3361c5c050d7'::uuid,
  '66e637ef-c490-4ce6-8c14-7367e0650249'::uuid,
  'b910653e-3409-48bd-ae27-f280175b9b0d'::uuid,
  '8b083d1c-6e70-461d-aaa5-380b0326d9a9'::uuid,
  '6a8133f1-ad9b-4b9b-b2a2-8dd62e0592e4'::uuid,
  'ceb7b1a4-5e61-41de-8274-2b1816696717'::uuid,
  '94e400eb-9bc7-495c-9834-79a003ec6299'::uuid,
  '838dfed2-5059-4e35-b533-541db5e47151'::uuid,
  'ba762ec6-2beb-452e-923b-313efa81bce4'::uuid,
  '649c8010-cc97-4b96-a23f-0fee90d05dda'::uuid,
  '27c8b288-51b0-4d82-8376-0bbf4e73576b'::uuid,
  '469d48af-08ab-4af1-bfb4-af4781499ea5'::uuid,
  '667251e9-c5f3-4350-add3-4a716318e083'::uuid,
  '2d52a7f1-3c4f-4a16-8c43-ee2d848bbf31'::uuid,
  'b5fb73cf-1cd2-4c28-82f2-673e6357e5d4'::uuid,
  '6f81ead7-fa50-42e0-bc05-24000a51e775'::uuid,
  '8b64e0e4-6cb7-45ab-92e9-fa6b4c9f066a'::uuid,
  '747dd269-4fc2-4b22-83a2-291dc3dbdb29'::uuid,
  '09b650a2-873d-4f3d-8569-cd51225a4136'::uuid,
  'a8536153-adbe-4ebe-ad6a-3a0a3433e344'::uuid,
  'e56ec58d-2c18-46b8-b73e-51bcbfa0bfa6'::uuid,
  'f91d9ca0-559c-4656-960a-b38be49a4d83'::uuid,
  '8e33efe7-6f2e-428f-9b9d-13a011adb79c'::uuid,
  '7ad7ee11-0698-4e55-8218-db4c9fe4df91'::uuid,
  '3846f450-6dcf-4121-ac73-15a4af9ae465'::uuid,
  'fdfc7d25-2e8b-453d-b211-96b8fdc40ccc'::uuid,
  '46fc5d2c-fb3a-47a0-8241-985f0d868f98'::uuid,
  '62778cc0-5221-414c-a303-d185be2cc7be'::uuid,
  'ccce7cf1-ad82-47c8-b152-bb9d92473ed2'::uuid,
  '72d500b7-abb5-441d-b990-6c7a777f459c'::uuid,
  '9f76ae1c-4f70-479d-9d1a-3bfc2579a2ed'::uuid,
  '0c5e08ae-1cb8-4e40-aaad-bd1a0ad15297'::uuid,
  'fb8ed022-019c-47a2-958e-de2e5f582b7f'::uuid,
  '79090ad0-5991-4114-bab7-fe70dddac3be'::uuid,
  'a667b60c-c51a-4546-8f4d-0bbc4fe8993e'::uuid,
  '5ac04ef0-90aa-4d6e-a9bb-8b441bb73f92'::uuid,
  '9d82bb91-a53e-46c4-be79-4feb1fa9a0f8'::uuid,
  'c7294929-cf1e-4d5c-82d1-e33f71f1ef16'::uuid,
  'b22fa8af-030d-4a93-944a-b5ae4ce50354'::uuid,
  '27641278-5c00-45ba-a07f-b22952ca4861'::uuid,
  '99176b87-e9e4-4a8a-ab22-08d418863fdc'::uuid,
  'cd3c9e1e-e320-4231-b7f0-7a580b319795'::uuid,
  '971c5b81-4752-4c38-97e5-43222b3d7837'::uuid,
  'fa9daeb8-d6fc-4379-8bda-7d4837c53581'::uuid,
  '7dcc4227-3f2b-4485-a2cf-614ce03b8dcf'::uuid,
  '3d867420-602e-4c25-b1d2-24ef9c8f9bc1'::uuid,
  'bf0a1548-6862-42bf-a6bc-59e56b6914d3'::uuid,
  '24dde609-417a-488d-997a-2e16315c8af5'::uuid,
  '47c5cdc1-2b01-451a-bc14-c45c46e92408'::uuid,
  '9f3017d3-37be-43d8-89b1-eb04958302da'::uuid,
  'c92ae648-4fb0-4fb1-b148-e37e83ee1fea'::uuid,
  '3b7d76dd-fd4b-4744-ba62-e76bae583807'::uuid,
  'e761e11d-dbe6-4cdf-8417-2470cd40b7a0'::uuid,
  '855cbe59-69df-4527-8d8f-739d1994a652'::uuid,
  '262e8d1b-f98f-4886-89a9-7d9b555017b8'::uuid,
  '0adb2300-ea00-484f-b232-ff842f257431'::uuid,
  '2458f08c-0f66-409c-abe8-cd1b78e5640f'::uuid,
  '25ae05bf-54d9-4f9e-b571-9155359baf6e'::uuid,
  '837dc047-7ec7-4d2b-9878-2ef1b0fdec1a'::uuid,
  '8dc1fa20-473b-4519-9cdc-9e3fdb4ecfed'::uuid,
  'ba7e3c39-e48b-45cd-bc5f-3c49b4d12b50'::uuid,
  '732e2669-3f2d-409c-a519-0cd04a9204c4'::uuid,
  '9edb1421-4693-4bcc-a7e4-e629e9f58f92'::uuid,
  '2c3e1e88-8c5b-414a-9b0f-88f665c22f59'::uuid,
  '870b70de-2cae-44dc-aad3-226522c19a9a'::uuid,
  'f49ce141-2656-4ca9-abc6-aae8657bb907'::uuid,
  'a65dde6e-3a80-4a28-8f0a-12368dbea9ae'::uuid,
  '531221c8-2c02-48a1-9a8e-815dd7bdb3c0'::uuid,
  '644ec46c-546f-42cc-9377-bd64860c8c2e'::uuid,
  '1490ef37-deed-4216-b8f0-d9e8bac2dcfb'::uuid,
  '7dab83e1-beaa-454e-a2bf-65efa7940936'::uuid,
  '6e8a79f4-8cbf-4196-a47b-4ab5f8a1c2a6'::uuid,
  'b0b8f81b-1ad6-4a71-affd-a09763fd7ea0'::uuid,
  '22d3b960-9db8-4c5c-9a1c-1b865c15ef58'::uuid,
  '48cae851-182c-4e4e-874a-4fbd0263e505'::uuid,
  '1f1fd955-ea29-485e-9cc6-3931f55d123a'::uuid,
  '549bb1ad-156d-46c4-b510-6045d653a704'::uuid,
  '39b46e1b-1d55-473f-b688-983dc0eead9f'::uuid,
  '4bde4e0f-b8ec-4855-ab34-2473d59f8447'::uuid,
  'a6529a00-412a-44d6-a146-1f4613257acb'::uuid,
  '08a42138-de57-41d3-b33b-cc81d9e42796'::uuid,
  'c8076e9c-be90-4e8a-b892-eddb3ecd2551'::uuid,
  '1b5786dc-51e3-4a4b-9024-b3e33ecc636d'::uuid,
  '703fb46b-b885-43ec-a0ed-7d4193ce4ebd'::uuid,
  'd4cd1e6c-5c53-4b23-8feb-94bdf06250ae'::uuid,
  '9dba09af-5aed-44ce-82c8-7c070c062397'::uuid,
  '57c1b707-7fa2-4411-a006-67f3d95c2588'::uuid,
  'bc35ead6-f74d-4a29-ae19-551da3a80045'::uuid
  ];
  v_archived_cnt integer;
  v_migration_ts timestamptz;
  v_post_mig_orders integer;
  v_post_mig_events integer;
  v_restored integer;
BEGIN
  -- 1. Verify all 102 pinned archived rows exist and are still archived
  SELECT count(*), max(updated_at)
  INTO v_archived_cnt, v_migration_ts
  FROM public.orders_v2
  WHERE id = ANY(v_archive_ids) AND deleted = true;

  IF v_archived_cnt <> 102 THEN
    RAISE EXCEPTION 'Rollback aborted: expected 102 archived pinned rows, found %. No rows modified.', v_archived_cnt;
  END IF;

  -- 2. Post-migration transaction guard: abort if any of the 102 affected leads had
  --    new orders or retained-order mutations after Migration 033 committed.
  SELECT count(*) INTO v_post_mig_orders
  FROM public.orders_v2 o
  WHERE o.leads_id IN (SELECT leads_id FROM public.orders_v2 WHERE id = ANY(v_archive_ids))
    AND NOT (o.id = ANY(v_archive_ids))
    AND (o.created_at > v_migration_ts OR o.updated_at > v_migration_ts + interval '2 seconds');

  IF v_post_mig_orders > 0 THEN
    RAISE EXCEPTION 'Rollback aborted: % post-migration order mutation(s) detected on affected physical leads. Use forward-fix instead of rollback to protect live transactions.', v_post_mig_orders;
  END IF;

  SELECT count(*) INTO v_post_mig_events
  FROM public.desk_review_events e
  JOIN public.orders_v2 o ON o.id = e.invoice
  WHERE o.leads_id IN (SELECT leads_id FROM public.orders_v2 WHERE id = ANY(v_archive_ids))
    AND e.submitted_at > v_migration_ts;

  IF v_post_mig_events > 0 THEN
    RAISE EXCEPTION 'Rollback aborted: % post-migration review event(s) detected on affected physical leads. Use forward-fix instead of rollback.', v_post_mig_events;
  END IF;

  -- 3. Safe to roll back: drop partial unique index, restore trigger, and restore the exact 102 archived rows
  DROP INDEX IF EXISTS public.orders_v2_one_active_physical_lead_idx;

  UPDATE public.orders_v2
  SET deleted = false,
      updated_at = clock_timestamp()
  WHERE id = ANY(v_archive_ids)
    AND deleted = true;

  GET DIAGNOSTICS v_restored = ROW_COUNT;
  IF v_restored <> 102 THEN
    RAISE EXCEPTION 'Rollback expected 102 rows restored, restored %.', v_restored;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.create_order_from_physical_lead() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  INSERT INTO public.orders_v2 (
    leads_id, order_type, order_name, locked_price, paid_amount, pending_amount, status, full_name, email, whatsapp_number
  )
  VALUES (
    NEW.id, 'Physical Class', NEW.course_title, NEW.course_price, 0, 0, 'pending', NEW.full_name, NEW.email, NEW.phone
  );
  RETURN NEW;
END;
$$;

COMMIT;
