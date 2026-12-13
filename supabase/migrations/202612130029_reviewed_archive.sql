BEGIN;
CREATE FUNCTION public.archive_desk_record(kind text, admission uuid, target uuid, reviewed_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
    parent_id uuid;
    parent_kind text;
    active_count bigint;
BEGIN
    IF kind IS NULL OR kind NOT IN ('online','physical','order') OR target IS NULL OR reviewed_at IS NULL
       OR (kind = 'order' AND admission IS NOT NULL) OR (kind <> 'order' AND admission IS NULL) THEN
        RAISE EXCEPTION 'Invalid archive request' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO o FROM public.orders_v2 WHERE id = target AND deleted = false FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Active invoice not found' USING ERRCODE = 'P0002'; END IF;
    IF coalesce(o.updated_at,o.created_at) IS DISTINCT FROM reviewed_at THEN
        RAISE EXCEPTION 'Invoice changed' USING ERRCODE = '40001';
    END IF;
    IF o.pending_amount IS DISTINCT FROM 0 OR public.desk_has_pending_request(o.notes) THEN
        RAISE EXCEPTION 'Pending review' USING ERRCODE = '22023';
    END IF;
    IF o.enrollment_id IS NOT NULL AND o.leads_id IS NULL AND o.order_type IN ('enrollment','Online Course') THEN
        parent_id := o.enrollment_id; parent_kind := 'online';
    ELSIF o.leads_id IS NOT NULL AND o.enrollment_id IS NULL AND o.order_type = 'Physical Class' THEN
        parent_id := o.leads_id; parent_kind := 'physical';
    ELSIF o.enrollment_id IS NULL AND o.leads_id IS NULL AND kind = 'order' THEN
        UPDATE public.orders_v2 SET deleted = true, updated_at = clock_timestamp() WHERE id = target;
        RETURN true;
    ELSE
        RAISE EXCEPTION 'Invalid invoice linkage' USING ERRCODE = '22023';
    END IF;
    IF kind <> 'order' AND (kind IS DISTINCT FROM parent_kind OR admission IS DISTINCT FROM parent_id) THEN
        RAISE EXCEPTION 'Booking linkage changed' USING ERRCODE = '40001';
    END IF;
    IF parent_kind = 'online' THEN
        PERFORM id FROM public.enrollments_v2 WHERE id = parent_id AND deleted = false FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Active booking not found' USING ERRCODE = 'P0002'; END IF;
        SELECT count(*) INTO active_count FROM public.orders_v2 WHERE enrollment_id = parent_id AND deleted = false;
        IF active_count <> 1 THEN RAISE EXCEPTION 'Duplicate invoice review required' USING ERRCODE = '22023'; END IF;
        UPDATE public.enrollments_v2 SET deleted = true WHERE id = parent_id;
    ELSE
        PERFORM id FROM public.physical_leads WHERE id = parent_id AND deleted = false FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Active booking not found' USING ERRCODE = 'P0002'; END IF;
        SELECT count(*) INTO active_count FROM public.orders_v2 WHERE leads_id = parent_id AND deleted = false;
        IF active_count <> 1 THEN RAISE EXCEPTION 'Duplicate invoice review required' USING ERRCODE = '22023'; END IF;
        UPDATE public.physical_leads SET deleted = true WHERE id = parent_id;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.orders_v2 WHERE id = target AND deleted = true) THEN
        RAISE EXCEPTION 'Linked archive failed' USING ERRCODE = '22023';
    END IF;
    RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.archive_desk_record(text,uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.archive_desk_record(text,uuid,uuid,timestamptz) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;