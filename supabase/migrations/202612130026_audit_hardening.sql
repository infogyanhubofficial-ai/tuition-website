BEGIN;

-- Ordinary note and structured request hardening.

-- Dedicated ordinary-note writer.
-- Existing approval workflow remains unchanged
-- until the structured request endpoint is ready.

CREATE OR REPLACE FUNCTION public.append_desk_plain_note(
    kind text,
    admission uuid,
    target uuid,
    addition text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    result text;
    previous_notes text;
BEGIN
    addition := btrim(addition);

    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR NOT public.desk_validate_plain_note(addition)
       OR position('||' in addition) > 0
       OR addition ~ E'[\r\n]'
    THEN
        RAISE EXCEPTION 'Invalid ordinary note'
            USING ERRCODE = '22023';
    END IF;

    IF target IS NOT NULL THEN

        SELECT o.notes INTO previous_notes
        FROM public.orders_v2 o
        WHERE o.id = target
          AND NOT o.deleted
          AND (
              (
                  kind = 'online'
                  AND o.enrollment_id = admission
                  AND o.leads_id IS NULL
                  AND o.order_type IN (
                      'enrollment', 'Online Course'
                  )
              )
              OR
              (
                  kind = 'physical'
                  AND o.leads_id = admission
                  AND o.enrollment_id IS NULL
                  AND o.order_type = 'Physical Class'
              )
          )
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Order unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        IF kind = 'online' THEN

            PERFORM 1
            FROM public.enrollments_v2 e
            WHERE e.id = admission
              AND NOT e.deleted
            FOR UPDATE;

        ELSE

            PERFORM 1
            FROM public.physical_leads p
            WHERE p.id = admission
              AND NOT p.deleted
              AND p.status <> 'cancelled'
            FOR UPDATE;

        END IF;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Admission unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        IF (
            SELECT count(*)
            FROM public.orders_v2
            WHERE NOT deleted
              AND (
                  (kind = 'online' AND enrollment_id = admission)
                  OR
                  (kind = 'physical' AND leads_id = admission)
              )
        ) <> 1 THEN
            RAISE EXCEPTION 'Duplicate active orders require review'
                USING ERRCODE = '22023';
        END IF;

        result := concat_ws(
            ' || ',
            nullif(previous_notes, ''),
            addition
        );

        IF length(result) > 20000
           OR public.desk_audit_markers(result)
              IS DISTINCT FROM
              public.desk_audit_markers(previous_notes)
        THEN
            RAISE EXCEPTION 'Invalid note history'
                USING ERRCODE = '22023';
        END IF;

        UPDATE public.orders_v2
        SET notes = result,
            updated_at = clock_timestamp()
        WHERE id = target;

        RETURN result;

    END IF;

    IF kind = 'online' THEN

        SELECT e.remarks INTO previous_notes
        FROM public.enrollments_v2 e
        WHERE e.id = admission
          AND NOT e.deleted
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Enrollment unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.orders_v2
            WHERE enrollment_id = admission
              AND NOT deleted
        ) THEN
            RAISE EXCEPTION 'Order now exists. Refresh first.'
                USING ERRCODE = '40001';
        END IF;

    ELSE

        SELECT p.remarks INTO previous_notes
        FROM public.physical_leads p
        WHERE p.id = admission
          AND NOT p.deleted
          AND p.status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Physical booking unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.orders_v2
            WHERE leads_id = admission
              AND NOT deleted
        ) THEN
            RAISE EXCEPTION 'Order now exists. Refresh first.'
                USING ERRCODE = '40001';
        END IF;

    END IF;

    result := concat_ws(
        ' || ',
        nullif(previous_notes, ''),
        addition
    );

    IF length(result) > 20000
       OR public.desk_audit_markers(result)
          IS DISTINCT FROM
          public.desk_audit_markers(previous_notes)
    THEN
        RAISE EXCEPTION 'Invalid note history'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        UPDATE public.enrollments_v2
        SET remarks = result
        WHERE id = admission;

    ELSE

        UPDATE public.physical_leads
        SET remarks = result
        WHERE id = admission;

    END IF;

    RETURN result;
END;
$function$;

REVOKE ALL ON FUNCTION public.append_desk_plain_note(
    text, uuid, uuid, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.append_desk_plain_note(
    text, uuid, uuid, text
) TO service_role;



CREATE OR REPLACE FUNCTION public.request_desk_update(
    kind text,
    admission uuid,
    target uuid,
    reviewed_at timestamptz,
    learner text,
    address text,
    phone text,
    fee numeric,
    received numeric,
    reason text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
    changes text[] := ARRAY[]::text[];
    value text;
    audit_line text;
    result text;
    active_orders integer;
BEGIN
    learner := btrim(learner);
    address := btrim(address);
    phone := btrim(phone);
    reason := regexp_replace(reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');

    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR target IS NULL
       OR reviewed_at IS NULL
       OR learner IS NULL
       OR length(learner) NOT BETWEEN 1 AND 254
        OR learner !~ '[^[:space:]]'
       OR address IS NULL
       OR length(address) > 254
       OR phone IS NULL
       OR length(phone) NOT BETWEEN 1 AND 40
        OR phone !~ '^[+]?[0-9 ().-]+$'
        OR regexp_replace(phone, '[^0-9]', '', 'g') !~ '^[0-9]{7,15}$'
       OR reason IS NULL
       OR length(reason) > 1000
       OR fee IS NULL
       OR received IS NULL
       OR fee NOT BETWEEN 0 AND 99999999.99
       OR received NOT BETWEEN 0 AND fee
       OR round(fee, 2) <> fee
       OR round(received, 2) <> received
    THEN
        RAISE EXCEPTION 'Invalid update request'
            USING ERRCODE = '22023';
    END IF;

    IF (kind = 'online' OR address <> '')
       AND address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    THEN
        RAISE EXCEPTION 'Invalid email'
            USING ERRCODE = '22023';
    END IF;

    SELECT * INTO o
    FROM public.orders_v2
    WHERE id = target
      AND NOT deleted
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active order unavailable'
            USING ERRCODE = 'P0002';
    END IF;

    IF reviewed_at IS DISTINCT FROM
       coalesce(o.updated_at, o.created_at)
    THEN
        RAISE EXCEPTION 'Order changed. Refresh first.'
            USING ERRCODE = '40001';
    END IF;

    IF kind = 'online' THEN

        IF o.enrollment_id IS DISTINCT FROM admission
           OR o.leads_id IS NOT NULL
           OR o.order_type NOT IN ('enrollment', 'Online Course')
        THEN
            RAISE EXCEPTION 'Order link mismatch'
                USING ERRCODE = '22023';
        END IF;

        PERFORM 1
        FROM public.enrollments_v2
        WHERE id = admission AND NOT deleted
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Enrollment unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT count(*) INTO active_orders
        FROM public.orders_v2
        WHERE enrollment_id = admission AND NOT deleted;

    ELSE

        IF o.leads_id IS DISTINCT FROM admission
           OR o.enrollment_id IS NOT NULL
           OR o.order_type <> 'Physical Class'
        THEN
            RAISE EXCEPTION 'Order link mismatch'
                USING ERRCODE = '22023';
        END IF;

        PERFORM 1
        FROM public.physical_leads
        WHERE id = admission
          AND NOT deleted
          AND status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Physical booking unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT count(*) INTO active_orders
        FROM public.orders_v2
        WHERE leads_id = admission AND NOT deleted;

    END IF;

    IF active_orders <> 1 THEN
        RAISE EXCEPTION 'Duplicate order history requires review'
            USING ERRCODE = '22023';
    END IF;

    FOREACH value IN ARRAY ARRAY[
        learner, address, phone, reason,
        o.full_name, o.email, o.whatsapp_number
    ]
    LOOP
        IF value ~ E'[\r\n]'
           OR position('|' in value) > 0
           OR position('"' in value) > 0
           OR position(chr(8212) in value) > 0
           OR position(chr(8594) in value) > 0
           OR value ~ '[[:cntrl:]]'
        THEN
            RAISE EXCEPTION 'Invalid audit text'
                USING ERRCODE = '22023';
        END IF;
    END LOOP;

    IF learner IS DISTINCT FROM coalesce(o.full_name, '') THEN
        changes := array_append(changes,
            format('Name: "%s" ' || chr(8594) || ' "%s"', coalesce(o.full_name,''), learner));
    END IF;

    IF address IS DISTINCT FROM coalesce(o.email, '') THEN
        changes := array_append(changes,
            format('Email: "%s" ' || chr(8594) || ' "%s"', coalesce(o.email,''), address));
    END IF;

    IF phone IS DISTINCT FROM coalesce(o.whatsapp_number, '') THEN
        changes := array_append(changes,
            format('Contact: "%s" ' || chr(8594) || ' "%s"', coalesce(o.whatsapp_number,''), phone));
    END IF;

    IF fee IS DISTINCT FROM o.locked_price THEN
        changes := array_append(changes,
            format('Locked Fee: Rs.%s ' || chr(8594) || ' Rs.%s', o.locked_price, fee));
    END IF;

    IF received IS DISTINCT FROM o.paid_amount THEN
        changes := array_append(changes,
            format('Paid Fee: Rs.%s ' || chr(8594) || ' Rs.%s', o.paid_amount, received));
    END IF;

    IF cardinality(changes) = 0 AND reason = '' THEN
        RAISE EXCEPTION 'No requested changes'
            USING ERRCODE = '22023';
    END IF;

    audit_line := '[Update Request by Priya Mam ' || chr(183) || ' ' ||
        to_char(
            clock_timestamp() AT TIME ZONE 'Asia/Kathmandu',
            'YYYY-MM-DD HH24:MI:SS'
        ) || ']';

    IF cardinality(changes) > 0 THEN
        audit_line := audit_line || ' ' || chr(8212) || ' ' ||
            array_to_string(changes, ' | ');
    END IF;

    IF reason <> '' THEN
        audit_line := audit_line || ' ' || chr(8212) || ' Note: ' || reason;
    END IF;

    result := concat_ws(E'\n', nullif(o.notes, ''), audit_line);

    IF length(result) > 20000 THEN
        RAISE EXCEPTION 'Note history exceeds limit'
            USING ERRCODE = '22023';
    END IF;

    IF public.desk_audit_markers(result)
       IS DISTINCT FROM
       array_append(public.desk_audit_markers(o.notes), audit_line)
    THEN
        RAISE EXCEPTION 'Invalid audit history'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.orders_v2
    SET notes = result,
        updated_at = clock_timestamp()
    WHERE id = target;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_desk_update(
    text, uuid, uuid, timestamptz,
    text, text, text, numeric, numeric, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.request_desk_update(
    text, uuid, uuid, timestamptz,
    text, text, text, numeric, numeric, text
) TO service_role;

REVOKE ALL ON FUNCTION public.append_desk_note(
    text, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;



NOTIFY pgrst, 'reload schema';

COMMIT;