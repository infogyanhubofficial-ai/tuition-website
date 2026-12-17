BEGIN;
DO $$
DECLARE fn oid;
BEGIN
  IF inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet OR inet_server_port()<>55481
    OR current_database() NOT IN ('gyanhub_moderation_test','gyanhub_moderation_review') OR NOT EXISTS (
      SELECT FROM public.course_batches_v2 WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND course_name='Synthetic')
    THEN RAISE EXCEPTION 'Synthetic moderation fixture required'; END IF;
  SELECT oid INTO STRICT fn FROM pg_proc WHERE proname='moderate_desk_admission';
  ASSERT NOT has_function_privilege('anon',fn,'execute') AND NOT has_function_privilege('authenticated',fn,'execute')
    AND has_function_privilege('service_role',fn,'execute');
END $$;

CREATE FUNCTION pg_temp.snapshot(o public.orders_v2) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('id',p.id,'name',p.full_name,'email',p.email,'phone',p.phone,'batch',p.batch_no,
    'confirmed',p.is_confirmed,'course',p.course_id,'status',p.status,'fee',p.discount_price,'deposit',p.booking_amount)
  FROM public.physical_leads p WHERE p.id=o.leads_id
  UNION ALL
  SELECT jsonb_build_object('id',e.id,'name',e.full_name,'email',e.email,'phone',e.whatsapp_number,
    'batch',e.batch_id,'confirmed',e.is_confirmed)
  FROM public.enrollments_v2 e WHERE e.id=o.enrollment_id
$$;
CREATE FUNCTION pg_temp.review(o public.orders_v2, decision text, confirmation text,
  total numeric DEFAULT NULL, price numeric DEFAULT 1200, batch integer DEFAULT 1)
RETURNS boolean LANGUAGE sql AS $$
  SELECT public.moderate_desk_admission(o.id,coalesce(o.updated_at,o.created_at),pg_temp.snapshot(o),
    o.paid_amount,o.pending_amount,true,decision,confirmation,price,total,'Reviewed '||o.id,
    CASE WHEN o.leads_id IS NULL THEN o.id||'@example.org' ELSE '' END,'9876543210',NULL,
    CASE WHEN o.leads_id IS NOT NULL THEN batch END,'Reviewed invoice')
$$;

-- Throw after the parent write to prove the whole review rolls back.
CREATE FUNCTION pg_temp.fail_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.locked_price=1199 THEN RAISE EXCEPTION 'Synthetic invoice failure' USING ERRCODE='P5001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fail_invoice BEFORE UPDATE ON public.orders_v2 FOR EACH ROW EXECUTE FUNCTION pg_temp.fail_invoice();
INSERT INTO public.course_batches_v2(id,syllabus_id,course_name,batch_no)
  VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',1,'Synthetic moderation',2);
SET LOCAL ROLE service_role;
DO $$
DECLARE
  o public.orders_v2%rowtype;
  original public.orders_v2%rowtype;
  key uuid;
  mode text;
  action text;
  confirmation text;
  markers text[];
  audit jsonb;
  amount numeric;
  before_booking jsonb;
BEGIN
  FOREACH mode IN ARRAY ARRAY['physical','online'] LOOP
    FOREACH action IN ARRAY ARRAY['retain','verify','reject','correct','zero','decline'] LOOP
      key := gen_random_uuid();
      amount := CASE WHEN action='zero' THEN 0 ELSE 250.25 END;
      PERFORM public.create_desk_admission(key,mode,
        CASE WHEN mode='online' THEN '1' ELSE 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' END,1,
        CASE WHEN mode='online' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid END,
        key::text,'0123456789',CASE WHEN mode='online' THEN key||'@example.org' ELSE '' END,
        1000,amount,CASE WHEN action='zero' THEN '' ELSE 'front desk' END,false);
      SELECT * INTO STRICT o FROM public.orders_v2 WHERE full_name=key::text;
      IF action='zero' THEN
        ASSERT o.notes='Added by Priya Mam' AND public.desk_has_pending_request(o.notes);
      END IF;
      original := o;
      before_booking := pg_temp.snapshot(o);
      ASSERT before_booking->>'confirmed'='false' AND o.pending_amount=amount AND o.paid_amount=0;
      ASSERT mode='online' OR o.email IS NULL;
      IF amount>0 THEN
        BEGIN
          PERFORM public.edit_desk_order(o.id,o.updated_at,1000,250);
          RAISE EXCEPTION 'Ordinary edit bypassed pending guard';
        EXCEPTION WHEN SQLSTATE 'P3201' THEN
          ASSERT SQLERRM='Resolve the open request in Moderation first.';
        END;
        BEGIN
          PERFORM pg_temp.review(o,'retain','confirm',NULL,100);
          RAISE EXCEPTION 'Pending overflow';
        EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
      END IF;
      IF mode='physical' THEN
        BEGIN
          PERFORM pg_temp.review(o,'retain','confirm',NULL,1200,2147483647);
          RAISE EXCEPTION 'Invalid physical batch accepted';
        EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
      END IF;
      BEGIN
        PERFORM public.moderate_desk_admission(o.id,o.updated_at,'{}',0,amount,false,'retain','keep',
          NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
        RAISE EXCEPTION 'Stale booking accepted';
      EXCEPTION WHEN serialization_failure THEN NULL; END;
      BEGIN
        PERFORM pg_temp.review(o,'correct','confirm',111,1199);
        RAISE EXCEPTION 'Expected synthetic invoice failure';
      EXCEPTION WHEN SQLSTATE 'P5001' THEN NULL; END;
      ASSERT pg_temp.snapshot(o)=before_booking AND (SELECT x=o FROM public.orders_v2 x WHERE id=o.id);
      IF action='decline' THEN
        PERFORM public.moderate_desk_admission(o.id,o.updated_at,before_booking,0,amount,false,'retain','keep',
          NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
      ELSE
        PERFORM pg_temp.review(o,CASE WHEN action='zero' THEN 'retain' ELSE action END,
          CASE WHEN action='verify' THEN 'keep' ELSE 'confirm' END,CASE WHEN action='correct' THEN 130.75 END);
      END IF;
      SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=original.id;
      ASSERT NOT public.desk_has_pending_request(o.notes) AND starts_with(o.notes,original.notes);
      IF action='decline' THEN
        ASSERT pg_temp.snapshot(o)=before_booking AND o.notes LIKE '%[Declined by Admin%'
          AND o.pending_amount=amount AND o.paid_amount=0 AND o.locked_price=1000;
      ELSE
        ASSERT o.paid_amount=(CASE action WHEN 'correct' THEN 130.75 WHEN 'verify' THEN amount ELSE 0 END);
        ASSERT o.pending_amount=(CASE WHEN action='retain' THEN amount ELSE 0 END);
        ASSERT o.locked_price=1200 AND o.remaining_amount=1200-o.paid_amount AND o.order_name='Reviewed invoice';
        ASSERT pg_temp.snapshot(o)->>'name'=o.full_name AND pg_temp.snapshot(o)->>'phone'=o.whatsapp_number
          AND (pg_temp.snapshot(o)->>'email') IS NOT DISTINCT FROM o.email
          AND (pg_temp.snapshot(o)->>'confirmed')::boolean=(action<>'verify');
        IF mode='physical' THEN
          ASSERT (pg_temp.snapshot(o)->>'fee')::numeric=o.locked_price
            AND (pg_temp.snapshot(o)->>'deposit')::numeric=o.paid_amount+o.pending_amount;
        END IF;
      END IF;
      BEGIN
        PERFORM pg_temp.review(original,'retain','confirm');
        RAISE EXCEPTION 'Stale invoice accepted';
      EXCEPTION WHEN serialization_failure THEN NULL; END;
      BEGIN
        PERFORM pg_temp.review(o,'retain','confirm');
        RAISE EXCEPTION 'Repeat review accepted';
      EXCEPTION WHEN serialization_failure THEN NULL; END;
      IF action='reject' THEN
        ASSERT o.status='pending' AND o.pending_amount=0 AND o.paid_amount=0;
      END IF;
      IF action IN ('retain','correct') THEN
        -- 031/032 separate detail requests from receipts. No implicit change to paid totals.
        FOREACH confirmation IN ARRAY ARRAY['keep','unconfirm'] LOOP
          original := o;
          PERFORM public.submit_desk_details(mode,coalesce(o.enrollment_id,o.leads_id),o.id,o.updated_at,
            o.full_name,coalesce(o.email,''),o.whatsapp_number,1201);
          SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=original.id;
          ASSERT public.desk_has_pending_request(o.notes) AND starts_with(o.notes,original.notes);
          PERFORM pg_temp.review(o,'retain',confirmation);
          SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=original.id;
          ASSERT o.paid_amount=original.paid_amount AND o.pending_amount=original.pending_amount
            AND o.status=original.status AND NOT public.desk_has_pending_request(o.notes);
          ASSERT (pg_temp.snapshot(o)->>'confirmed')::boolean=(confirmation='keep');
          markers := public.desk_audit_markers(o.notes);
          audit := split_part(markers[cardinality(markers)],'] ',2)::jsonb;
          ASSERT audit->>'confirmation_action'=confirmation AND audit->>'payment'='retain'
            AND audit->>'confirmed'=pg_temp.snapshot(o)->>'confirmed';
          ASSERT NOT public.desk_has_pending_request(o.notes||' || plain follow-up');
        END LOOP;
      END IF;
      IF action='verify' THEN
        original := o;
        before_booking := pg_temp.snapshot(o);
        PERFORM public.submit_desk_details(mode,coalesce(o.enrollment_id,o.leads_id),o.id,o.updated_at,
          'Requested',coalesce(o.email,''),'9876543210',1300);
        SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=original.id;
        ASSERT pg_temp.snapshot(o)=before_booking AND o.full_name=original.full_name AND o.paid_amount=amount
          AND o.locked_price=1200 AND o.notes LIKE '%Update Request%'
          AND EXISTS (SELECT FROM public.desk_review_events WHERE invoice=o.id AND resolution IS NULL);
        IF mode='online' THEN
          BEGIN
            PERFORM public.moderate_desk_admission(o.id,o.updated_at,before_booking,amount,0,true,'correct','confirm',
              1300,400,'Moved',o.email,'9876543210',gen_random_uuid(),NULL,'New invoice');
            RAISE EXCEPTION 'Unknown online batch accepted';
          EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
          PERFORM public.moderate_desk_admission(o.id,o.updated_at,before_booking,amount,0,true,'correct','confirm',
            1300,400,'Moved',o.email,'9876543210','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',NULL,'New invoice');
          ASSERT pg_temp.snapshot(o)->>'batch'='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        ELSE
          PERFORM pg_temp.review(o,'correct','confirm',400,1300);
        END IF;
        SELECT * INTO STRICT original FROM public.orders_v2 WHERE id=o.id;
        ASSERT original.paid_amount=400 AND original.pending_amount=0 AND starts_with(original.notes,o.notes);
      END IF;
      RAISE NOTICE 'PASS % %',mode,action;
    END LOOP;
  END LOOP;
END $$;
ROLLBACK;
