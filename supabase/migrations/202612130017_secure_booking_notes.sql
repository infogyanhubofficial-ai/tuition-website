BEGIN;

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

NOTIFY pgrst, 'reload schema';

COMMIT;