BEGIN;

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

NOTIFY pgrst, 'reload schema';

COMMIT;