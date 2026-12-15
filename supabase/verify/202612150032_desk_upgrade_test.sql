BEGIN;
SET LOCAL plpgsql.check_asserts=on;
DO $$
DECLARE fn oid;
BEGIN
 IF inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet OR inet_server_port()<>55481
    OR current_database()<>'gyanhub_upgrade_32' OR NOT EXISTS (
      SELECT FROM public.course_batches_v2 WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND course_name='Synthetic')
 THEN RAISE EXCEPTION 'Local synthetic fixture only'; END IF;
 FOR fn IN SELECT oid FROM pg_proc WHERE proname IN ('submit_desk_details','report_desk_payment','desk_commission_summary','settle_desk_commissions') LOOP
   ASSERT NOT has_function_privilege('anon',fn,'execute') AND NOT has_function_privilege('authenticated',fn,'execute')
     AND has_function_privilege('service_role',fn,'execute');
 END LOOP;
 ASSERT NOT has_table_privilege('authenticated','public.desk_commissions','select');
 ASSERT NOT has_table_privilege('anon','public.desk_commission_status','select');
 RAISE NOTICE 'PASS restricted RPCs, ledger, dashboard';
END $$;
DO $$
DECLARE
  k uuid; n uuid; b uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; a uuid; kind text;
  course text; code text; o public.orders_v2%rowtype; prev public.orders_v2%rowtype;
  before_count integer; initial jsonb; selected jsonb:='[]'; snap jsonb; bad numeric;
  draft text; history text; saved jsonb;
BEGIN
 SELECT count(*) INTO before_count FROM public.desk_commissions;
 initial:=public.desk_commission_summary(true);
 FOR i IN 1..5 LOOP
   k:=gen_random_uuid();
   kind:=CASE WHEN i=1 THEN 'physical' ELSE 'online' END;
   course:=CASE WHEN i=1 THEN 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' ELSE '1' END;
   FOR retry IN 1..2 LOOP
     PERFORM public.create_desk_admission(k,kind,course,1,CASE WHEN i<>1 THEN b END,
       k::text,'9866666666',k||'@example.org',1000,100,'',i=5);
   END LOOP;
   SELECT * INTO STRICT o FROM public.orders_v2 WHERE full_name=k::text;
   a:=coalesce(o.leads_id,o.enrollment_id);
   ASSERT (SELECT count(*) FROM public.desk_commissions)=before_count+least(i-1,3);
   IF i=5 THEN
     PERFORM public.submit_desk_details(kind,a,o.id,o.updated_at,'Changed',o.email,'9866666666',1200);
     ASSERT NOT EXISTS(SELECT FROM public.desk_commissions WHERE admission=a);
     RAISE NOTICE 'PASS update-only exclusion';
     CONTINUE;
   END IF;
   ASSERT (SELECT count(*) FROM public.desk_receipts WHERE invoice=o.id)=1;
   history:=o.notes;
   FOREACH draft IN ARRAY ARRAY['First note','Edited note',''] LOOP
      PERFORM public.save_desk_booking_notes(kind,a,o.id,o.updated_at,o.notes,
          concat_ws(E'\n',history,nullif(draft,'')));
      SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
      ASSERT o.paid_amount=0 AND o.pending_amount=100 AND o.locked_price=1000 AND starts_with(o.notes,history);
   END LOOP;
   ASSERT o.notes=history;
   BEGIN
     PERFORM public.save_desk_booking_notes(kind,a,o.id,o.updated_at,o.notes,'removed');
     RAISE EXCEPTION 'Audit edited';
   EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
   PERFORM public.submit_desk_details(kind,a,o.id,o.updated_at,'Requested',o.email,'9866666666',1200);
   SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
   ASSERT o.full_name=k::text AND o.locked_price=1000 AND o.notes LIKE '%Update Request%';
   prev:=o; n:=gen_random_uuid();
   PERFORM public.report_desk_payment(kind,a,o.id,o.updated_at,n,250);
   SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
   ASSERT o.paid_amount=0 AND o.pending_amount=350 AND starts_with(o.notes,prev.notes);
   BEGIN
     PERFORM public.report_desk_payment(kind,a,o.id,o.updated_at,n,250);
     RAISE EXCEPTION 'Duplicate accepted';
   EXCEPTION WHEN unique_violation THEN NULL; END;
   BEGIN
     PERFORM public.report_desk_payment(kind,a,o.id,prev.updated_at,gen_random_uuid(),50);
     RAISE EXCEPTION 'Stale report accepted';
   EXCEPTION WHEN serialization_failure THEN NULL; END;
   FOREACH bad IN ARRAY ARRAY[0,-1,0.001,651] LOOP
     BEGIN
       PERFORM public.report_desk_payment(kind,a,o.id,o.updated_at,gen_random_uuid(),bad);
       RAISE EXCEPTION 'Bad payment accepted';
     EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
   END LOOP;
   PERFORM public.report_desk_payment(kind,a,o.id,o.updated_at,gen_random_uuid(),650);
   SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
   ASSERT (SELECT count(*) FROM public.desk_review_events WHERE invoice=o.id AND resolution IS NULL)=4;
   ASSERT o.paid_amount=0 AND o.pending_amount=1000 AND (SELECT sum(amount) FROM public.desk_receipts WHERE invoice=o.id)=1000;
   snap:=jsonb_build_object('id',a,'name',o.full_name,'email',o.email,'phone',o.whatsapp_number,'confirmed',false);
   IF i=1 THEN
     SELECT snap||jsonb_build_object('batch',batch_no,'course',course_id,'status',status,'fee',discount_price,'deposit',booking_amount)
       INTO snap FROM public.physical_leads WHERE id=a;
   ELSE
     snap:=snap||jsonb_build_object('batch',b);
     ASSERT (SELECT eligibility_status FROM public.desk_commission_status WHERE admission=a)='pending';
   END IF;
   IF i IN (1,4) THEN
     PERFORM public.moderate_desk_admission(o.id,o.updated_at,snap,0,1000,false,'verify','keep',
       NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
     ASSERT EXISTS(SELECT FROM public.orders_v2 WHERE id=o.id AND paid_amount=1000 AND full_name=k::text);
     ASSERT NOT EXISTS(SELECT FROM public.desk_commission_status WHERE admission=a AND eligibility_status IN ('pending','payable'));
   ELSE
     PERFORM public.moderate_desk_admission(o.id,o.updated_at,snap,0,1000,true,'reject','confirm',
       1200,NULL,'Reviewed '||k,o.email,'9866666666',NULL,NULL,'Course');
     SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
     ASSERT o.status='pending' AND o.pending_amount=0 AND o.paid_amount=0 AND NOT public.desk_has_pending_request(o.notes);
     selected:=selected||jsonb_build_array(jsonb_build_object('id',a,'version',o.updated_at));
   END IF;
   ASSERT (SELECT count(*) FROM public.desk_review_events WHERE invoice=o.id AND resolution IS NOT NULL)=4;
   RAISE NOTICE 'PASS notes, immutable audit, payment aggregation, replay and mixed decision %',i;
 END LOOP;
 ASSERT (public.desk_commission_summary(false)->>'payable')::int=(initial->>'payable')::int+200;
 BEGIN
   PERFORM public.settle_desk_commissions(selected||selected);
   RAISE EXCEPTION 'Duplicate selection';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.settle_desk_commissions(jsonb_set(selected,'{1,version}','"2000-01-01"'));
   RAISE EXCEPTION 'Stale batch';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 SELECT jsonb_agg(jsonb_build_array(o2.id,o2.paid_amount,o2.pending_amount,o2.locked_price) ORDER BY o2.id)
   INTO saved FROM public.orders_v2 o2 WHERE o2.enrollment_id IN (SELECT id FROM jsonb_to_recordset(selected) s(id uuid));
 ASSERT (public.settle_desk_commissions(selected)->>'total')::int=200;
 ASSERT (public.desk_commission_summary(true)->>'paid')::int=(initial->>'paid')::int+200;
 ASSERT (public.desk_commission_summary(false)->>'payable')::int=(initial->>'payable')::int;
 ASSERT NOT (public.desk_commission_summary(false) ? 'paid');
 ASSERT saved=(SELECT jsonb_agg(jsonb_build_array(o2.id,o2.paid_amount,o2.pending_amount,o2.locked_price) ORDER BY o2.id)
   FROM public.orders_v2 o2 WHERE o2.enrollment_id IN (SELECT id FROM jsonb_to_recordset(selected) s(id uuid))
     AND o2.notes LIKE '%Commission paid to Priya Mam' AND NOT public.desk_has_pending_request(o2.notes));
 BEGIN
   PERFORM public.settle_desk_commissions(selected);
   RAISE EXCEPTION 'Double settlement';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 RAISE NOTICE 'PASS settlement, stale selection, financial isolation, paid history';
 -- Simulate historical parents without invoices in this rollback-only fixture.
 ALTER TABLE public.physical_leads DISABLE TRIGGER trg_create_order_from_physical_lead;
 FOREACH kind IN ARRAY ARRAY['physical','online'] LOOP
   a:=gen_random_uuid();
   IF kind='physical' THEN
     INSERT INTO public.physical_leads(id,course_id,course_code,course_title,category,full_name,phone,course_price,status)
       SELECT a,course_id,course_code,course_title,category,a::text,phone,course_price,'booked' FROM public.physical_leads LIMIT 1;
   ELSE
     INSERT INTO public.enrollments_v2(id,batch_id,full_name,email,whatsapp_number) VALUES(a,b,a::text,a||'@example.org','9866666666');
   END IF;
   PERFORM public.save_desk_booking_notes(kind,a,NULL,NULL,'','first');
   PERFORM public.save_desk_booking_notes(kind,a,NULL,NULL,'first','edited');
   PERFORM public.save_desk_booking_notes(kind,a,NULL,NULL,'edited','');
   RAISE NOTICE 'PASS missing invoice notes %',kind;
 END LOOP;
END $$;
ALTER TABLE public.physical_leads ENABLE TRIGGER trg_create_order_from_physical_lead;
DO $$
DECLARE k uuid:=gen_random_uuid(); a uuid; o public.orders_v2%rowtype; v timestamptz;
  snap jsonb; action text; history text; key_id uuid; fn oid;
BEGIN
  FOR fn IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND
    (proname LIKE 'legacy_%desk%' OR proname IN ('resolve_desk_change','request_desk_update',
    'reconcile_desk_commission','sync_physical_balance','desk_fit_history','require_closed_review')) LOOP
    ASSERT NOT has_function_privilege('service_role',fn,'execute')
      AND NOT has_function_privilege('anon',fn,'execute') AND NOT has_function_privilege('authenticated',fn,'execute');
  END LOOP;
  ASSERT NOT has_function_privilege('authenticated','public.desk_invoice(uuid,uuid,text)','execute');
  ASSERT NOT has_table_privilege('service_role','public.desk_history_pages','select');
  ASSERT NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relname LIKE 'desk_%'
    AND relkind='r' AND NOT relrowsecurity);
  RAISE NOTICE 'PASS legacy and operator grants, RLS and private history';

  PERFORM public.create_desk_admission(k,'physical','cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    1,NULL,k::text,'0123456789','',950,0,'',false);
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE full_name=k::text;
  a:=o.leads_id;
  FOREACH action IN ARRAY ARRAY['reject','verify','correct'] LOOP
    key_id:=gen_random_uuid(); v:=o.updated_at;
    PERFORM public.report_desk_payment('physical',a,o.id,v,key_id,120.25);
    PERFORM public.report_desk_payment('physical',a,o.id,v,key_id,120.25);
    SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
    ASSERT o.pending_amount=120.25 AND EXISTS(SELECT FROM public.physical_leads WHERE id=a
      AND booking_amount=o.paid_amount+120.25);
    BEGIN
      PERFORM public.verify_desk_payment(o.id,120.25,o.updated_at,'verify');
      RAISE EXCEPTION 'Unmoderated payment';
    EXCEPTION WHEN SQLSTATE 'P3201' THEN NULL; END;
    BEGIN
      PERFORM public.confirm_desk_admission(o.id,o.updated_at);
      RAISE EXCEPTION 'Unmoderated confirmation';
    EXCEPTION WHEN SQLSTATE 'P3201' THEN NULL; END;
    SELECT jsonb_build_object('id',id,'name',full_name,'email',email,'phone',phone,'batch',batch_no,
      'confirmed',is_confirmed,'course',course_id,'status',status,'fee',discount_price,'deposit',booking_amount)
      INTO snap FROM public.physical_leads WHERE id=a;
    PERFORM public.moderate_desk_admission(o.id,o.updated_at,snap,o.paid_amount,120.25,true,
      CASE WHEN action='correct' THEN action ELSE 'retain' END,'keep',950,CASE WHEN action='correct' THEN 180 END,
      k::text,'','0123456789',NULL,NULL,'Physical');
    SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
    IF action<>'correct' THEN
      PERFORM public.verify_desk_payment(o.id,120.25,o.updated_at,action);
      SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
    END IF;
    ASSERT o.status<>'rejected' AND o.pending_amount=0 AND o.paid_amount=
      CASE action WHEN 'verify' THEN 120.25 WHEN 'reject' THEN 0 ELSE 180 END;
    ASSERT EXISTS(SELECT FROM public.physical_leads WHERE id=a AND NOT is_confirmed AND booking_amount=o.paid_amount
      AND status=CASE WHEN action='reject' THEN 'booked' ELSE 'deposit_paid' END);
    ASSERT (public.desk_invoice(o.id,a,'physical')->>'remaining_amount')::numeric=950-o.paid_amount;
    RAISE NOTICE 'PASS physical replay, sync and independent payment %',action;
  END LOOP;

  history:=E'Added by Priya Mam\n[Approved by Admin · old] '||repeat('x',19850)||E'\n[Approved by Admin · new] {}\nordinary';
  UPDATE public.orders_v2 SET notes=history WHERE id=o.id RETURNING * INTO o;
  PERFORM public.report_desk_payment('physical',a,o.id,o.updated_at,gen_random_uuid(),10);
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
  ASSERT o.notes LIKE '%ordinary%' AND public.desk_has_pending_request(o.notes)
    AND EXISTS(SELECT FROM public.desk_history_pages WHERE invoice=o.id AND starts_with(content,history));
  UPDATE public.orders_v2 SET notes=repeat('x',19999) WHERE id=o.id RETURNING * INTO o;
  key_id:=gen_random_uuid();
  BEGIN
    PERFORM public.report_desk_payment('physical',a,o.id,o.updated_at,key_id,10);
    RAISE EXCEPTION 'Overflow';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT NOT EXISTS(SELECT FROM public.desk_receipts WHERE request_id=key_id)
    AND EXISTS(SELECT FROM public.orders_v2 WHERE id=o.id AND notes=o.notes AND pending_amount=10);
  RAISE NOTICE 'PASS complete history rollover and atomic overflow refusal';

  k:=gen_random_uuid();
  PERFORM public.create_desk_admission(k,'online','1',1,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    k::text,'0123456789',k||'@example.org',1000,0,'',false);
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE full_name=k::text;
  a:=o.enrollment_id;
  SELECT jsonb_build_object('id',id,'name',full_name,'email',email,'phone',whatsapp_number,'batch',batch_id,
    'confirmed',false) INTO snap FROM public.enrollments_v2 WHERE id=a;
  ASSERT o.notes='Added by Priya Mam';
  PERFORM public.moderate_desk_admission(o.id,o.updated_at,snap,0,0,true,'retain','confirm',1000,NULL,
    o.full_name,o.email,o.whatsapp_number,NULL,NULL,'Online');
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
  PERFORM public.submit_desk_details('online',a,o.id,o.updated_at,'Proposed',o.email,o.whatsapp_number,1000);
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
  PERFORM public.moderate_desk_admission(o.id,o.updated_at,snap||'{"confirmed":true}',0,0,false,'retain','keep',
    NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
  ASSERT (SELECT eligibility_status FROM public.desk_commission_status WHERE admission=a)='payable';
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
  PERFORM public.set_desk_confirmation('online',a,o.id,o.updated_at,true,false);
  ASSERT (SELECT eligibility_status FROM public.desk_commission_status WHERE admission=a)='pending';
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
  PERFORM public.set_desk_confirmation('online',a,o.id,o.updated_at,false,true);
  ASSERT (SELECT eligibility_status FROM public.desk_commission_status WHERE admission=a)='payable';
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=o.id;
  PERFORM public.archive_desk_record('online',a,o.id,o.updated_at);
  ASSERT (SELECT eligibility_status FROM public.desk_commission_status WHERE admission=a)='excluded';
  ASSERT public.desk_invoice(o.id,a,'online') IS NULL;
  RAISE NOTICE 'PASS marker intake, later decline, unconfirm, reconfirm, archive and invoice denial';
END $$;

ROLLBACK;
