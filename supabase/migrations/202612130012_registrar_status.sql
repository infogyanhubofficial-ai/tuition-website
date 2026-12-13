BEGIN;

CREATE OR REPLACE FUNCTION public.confirm_desk_admission(
    target uuid,
    reviewed_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
BEGIN
    SELECT *
    INTO o
    FROM public.orders_v2
    WHERE id = target
      AND deleted = false
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF reviewed_at IS NULL
       OR reviewed_at IS DISTINCT FROM
          COALESCE(o.updated_at, o.created_at)
    THEN
        RAISE EXCEPTION 'Order changed. Refresh first.'
            USING ERRCODE = '40001';
    END IF;

    IF o.pending_amount IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Review pending payment first'
            USING ERRCODE = '22023';
    END IF;

    IF o.status IS NULL OR o.status = 'rejected' THEN
        RAISE EXCEPTION 'Order requires separate review'
            USING ERRCODE = '22023';
    END IF;

    IF o.paid_amount IS NULL
       OR o.locked_price IS NULL
       OR o.paid_amount < 0
       OR o.locked_price < 0
       OR o.paid_amount > o.locked_price
    THEN
        RAISE EXCEPTION 'Invalid financial state'
            USING ERRCODE = '22023';
    END IF;

    IF o.order_type IN ('enrollment', 'Online Course')
       AND o.enrollment_id IS NOT NULL
       AND o.leads_id IS NULL
    THEN
        UPDATE public.enrollments_v2
        SET is_confirmed = true
        WHERE id = o.enrollment_id
          AND deleted = false;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active enrollment not found'
                USING ERRCODE = 'P0002';
        END IF;

    ELSIF o.order_type = 'Physical Class'
       AND o.leads_id IS NOT NULL
       AND o.enrollment_id IS NULL
    THEN
        UPDATE public.physical_leads
        SET is_confirmed = true
        WHERE id = o.leads_id
          AND deleted = false
          AND status <> 'cancelled';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active physical admission not found'
                USING ERRCODE = 'P0002';
        END IF;

    ELSE
        RAISE EXCEPTION 'Invalid admission linkage'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.orders_v2
    SET updated_at = clock_timestamp()
    WHERE id = target;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.confirm_desk_admission(
    uuid, timestamptz
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.confirm_desk_admission(
    uuid, timestamptz
) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;