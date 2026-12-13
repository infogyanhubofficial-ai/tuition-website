BEGIN;

CREATE OR REPLACE FUNCTION public.desk_audit_markers(content text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
    SELECT coalesce(
        array_agg(s.line ORDER BY s.pos),
        ARRAY[]::text[]
    )
    FROM (
        SELECT
            regexp_replace(
                part,
                '^[[:space:]]+|[[:space:]]+$',
                '',
                'g'
            ) AS line,
            pos
        FROM regexp_split_to_table(
            coalesce(content, ''),
            E'\\n|[[:space:]]*\\|\\|[[:space:]]*'
        ) WITH ORDINALITY AS t(part, pos)
    ) s
    WHERE s.line ~* '^(\[?Update Request|Added by[[:space:]]|\[Approved by Admin|\[Declined by Admin)';
$function$;

CREATE OR REPLACE FUNCTION public.desk_has_pending_request(content text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
    marker text;
    pending boolean := false;
    has_request boolean := false;
BEGIN
    FOREACH marker IN ARRAY public.desk_audit_markers(content)
    LOOP
        IF marker ~* '^\[?Update Request' THEN
            pending := true;
            has_request := true;

        ELSIF marker ~* '^Added by[[:space:]]' THEN
            IF NOT has_request THEN
                pending := true;
            END IF;

        ELSIF marker LIKE '[Approved by Admin%'
           OR marker LIKE '[Declined by Admin%'
        THEN
            pending := false;
        END IF;
    END LOOP;

    RETURN pending;
END;
$function$;

REVOKE ALL ON FUNCTION public.desk_audit_markers(text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.desk_has_pending_request(text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.desk_audit_markers(text)
TO service_role;

GRANT EXECUTE ON FUNCTION public.desk_has_pending_request(text)
TO service_role;



CREATE OR REPLACE FUNCTION public.save_desk_booking_notes(
    kind text,
    admission uuid,
    target uuid,
    reviewed_at timestamptz,
    previous_notes text,
    new_notes text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
    old_notes text;
BEGIN

    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR new_notes IS NULL
       OR length(new_notes) > 20000
       OR previous_notes IS NULL
    THEN
        RAISE EXCEPTION 'Invalid booking notes'
            USING ERRCODE = '22023';
    END IF;

    IF public.desk_audit_markers(previous_notes)
       IS DISTINCT FROM
       public.desk_audit_markers(new_notes)
    THEN
        RAISE EXCEPTION 'Approval history cannot be edited'
            USING ERRCODE = '22023';
    END IF;

    IF target IS NOT NULL THEN

        SELECT * INTO o
        FROM public.orders_v2
        WHERE id = target
          AND deleted = false
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active order not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF reviewed_at IS NULL
           OR reviewed_at IS DISTINCT FROM
              coalesce(o.updated_at, o.created_at)
           OR previous_notes IS DISTINCT FROM
              coalesce(o.notes, '')
        THEN
            RAISE EXCEPTION 'Notes changed. Refresh first.'
                USING ERRCODE = '40001';
        END IF;

        IF kind = 'online' THEN

            IF o.enrollment_id IS DISTINCT FROM admission
               OR o.leads_id IS NOT NULL
               OR NOT EXISTS (
                   SELECT 1
                   FROM public.enrollments_v2
                   WHERE id = admission
                     AND deleted = false
               )
            THEN
                RAISE EXCEPTION 'Invalid online booking'
                    USING ERRCODE = 'P0002';
            END IF;

        ELSE

            IF o.leads_id IS DISTINCT FROM admission
               OR o.enrollment_id IS NOT NULL
               OR NOT EXISTS (
                   SELECT 1
                   FROM public.physical_leads
                   WHERE id = admission
                     AND deleted = false
                     AND status <> 'cancelled'
               )
            THEN
                RAISE EXCEPTION 'Invalid physical booking'
                    USING ERRCODE = 'P0002';
            END IF;

        END IF;

        UPDATE public.orders_v2
        SET notes = new_notes,
            updated_at = clock_timestamp()
        WHERE id = target;

        RETURN true;

    END IF;

    IF reviewed_at IS NOT NULL THEN
        RAISE EXCEPTION 'Invalid missing-order version'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        SELECT remarks INTO old_notes
        FROM public.enrollments_v2
        WHERE id = admission
          AND deleted = false
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Booking not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2
            WHERE enrollment_id = admission
              AND deleted = false
        ) THEN
            RAISE EXCEPTION 'Order now exists. Refresh first.'
                USING ERRCODE = '40001';
        END IF;

        IF previous_notes IS DISTINCT FROM
           coalesce(old_notes, '')
        THEN
            RAISE EXCEPTION 'Notes changed. Refresh first.'
                USING ERRCODE = '40001';
        END IF;

        UPDATE public.enrollments_v2
        SET remarks = new_notes
        WHERE id = admission;

    ELSE

        SELECT remarks INTO old_notes
        FROM public.physical_leads
        WHERE id = admission
          AND deleted = false
          AND status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Booking not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2
            WHERE leads_id = admission
              AND deleted = false
        ) THEN
            RAISE EXCEPTION 'Order now exists. Refresh first.'
                USING ERRCODE = '40001';
        END IF;

        IF previous_notes IS DISTINCT FROM
           coalesce(old_notes, '')
        THEN
            RAISE EXCEPTION 'Notes changed. Refresh first.'
                USING ERRCODE = '40001';
        END IF;

        UPDATE public.physical_leads
        SET remarks = new_notes
        WHERE id = admission;

    END IF;

    RETURN true;

END;
$function$;

REVOKE ALL ON FUNCTION public.save_desk_booking_notes(
    text, uuid, uuid, timestamptz, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.save_desk_booking_notes(
    text, uuid, uuid, timestamptz, text, text
) TO service_role;






CREATE OR REPLACE FUNCTION public.resolve_desk_change(
    target uuid,
    reviewed_at timestamptz,
    approve boolean,
    fee numeric,
    received numeric,
    learner text,
    address text,
    phone text,
    online_batch uuid,
    physical_batch integer,
    new_order_name text,
    resolution text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
BEGIN
    SELECT * INTO o
    FROM public.orders_v2
    WHERE id = target
      AND deleted = false
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF reviewed_at IS NULL
       OR reviewed_at IS DISTINCT FROM
          coalesce(o.updated_at, o.created_at)
    THEN
        RAISE EXCEPTION 'Order changed. Refresh first.'
            USING ERRCODE = '40001';
    END IF;

    IF approve IS NULL
       OR resolution IS NULL
       OR length(trim(resolution)) NOT BETWEEN 1 AND 500
    THEN
        RAISE EXCEPTION 'Invalid resolution'
            USING ERRCODE = '22023';
    END IF;

    IF NOT public.desk_has_pending_request(o.notes) THEN
        RAISE EXCEPTION 'No pending request'
            USING ERRCODE = '22023';
    END IF;

    IF resolution ~ E'[\r\n]'
       OR position('||' in resolution) > 0
       OR (
           approve AND
           resolution NOT LIKE '[Approved by Admin%'
       )
       OR (
           NOT approve AND
           resolution NOT LIKE '[Declined by Admin%'
       )
    THEN
        RAISE EXCEPTION 'Invalid resolution marker'
            USING ERRCODE = '22023';
    END IF;

    IF approve THEN

        IF new_order_name IS NULL
           OR length(trim(new_order_name)) NOT BETWEEN 1 AND 254
        THEN
            RAISE EXCEPTION 'Invalid order name'
                USING ERRCODE = '22023';
        END IF;

        IF o.enrollment_id IS NOT NULL
           OR o.leads_id IS NOT NULL
        THEN

            PERFORM public.edit_desk_order_details(
                target,
                reviewed_at,
                fee,
                received,
                learner,
                address,
                phone,
                online_batch,
                physical_batch,
                true
            );

        ELSE

            IF online_batch IS NOT NULL
               OR physical_batch IS NOT NULL
               OR learner IS NULL
               OR length(trim(learner)) NOT BETWEEN 1 AND 254
               OR address IS NULL
               OR length(address) > 254
               OR phone IS NULL
               OR length(trim(phone)) NOT BETWEEN 1 AND 40
            THEN
                RAISE EXCEPTION 'Invalid order details'
                    USING ERRCODE = '22023';
            END IF;

            PERFORM public.edit_desk_order(
                target,
                reviewed_at,
                fee,
                received
            );

            UPDATE public.orders_v2
            SET full_name = trim(learner),
                email = nullif(trim(address), ''),
                whatsapp_number = trim(phone)
            WHERE id = target;

        END IF;

        UPDATE public.orders_v2
        SET order_name = trim(new_order_name)
        WHERE id = target;

    END IF;

    UPDATE public.orders_v2
    SET notes = concat_ws(
            E'\n',
            nullif(o.notes, ''),
            trim(resolution)
        ),
        updated_at = clock_timestamp()
    WHERE id = target;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.resolve_desk_change(
    uuid, timestamptz, boolean, numeric, numeric,
    text, text, text, uuid, integer, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.resolve_desk_change(
    uuid, timestamptz, boolean, numeric, numeric,
    text, text, text, uuid, integer, text, text
) TO service_role;




NOTIFY pgrst, 'reload schema';
COMMIT;
