BEGIN;

CREATE OR REPLACE FUNCTION public.recover_desk_order_details(
    kind text,
    admission uuid,
    fee numeric,
    received numeric,
    learner text,
    address text,
    phone text,
    online_batch uuid,
    physical_batch integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    new_id uuid;
    version_at timestamptz;
BEGIN
    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR (kind = 'online' AND physical_batch IS NOT NULL)
       OR (kind = 'physical' AND online_batch IS NOT NULL)
    THEN
        RAISE EXCEPTION 'Invalid booking type'
            USING ERRCODE = '22023';
    END IF;

    new_id := public.recover_desk_order(
        kind, admission, fee, received
    );

    SELECT coalesce(o.updated_at, o.created_at)
    INTO STRICT version_at
    FROM public.orders_v2 o
    WHERE o.id = new_id;

    IF public.edit_desk_order_details(
        new_id,
        version_at,
        fee,
        received,
        learner,
        address,
        phone,
        online_batch,
        physical_batch,
        false
    ) IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Recovery edit failed';
    END IF;

    RETURN new_id;
END;
$function$;


CREATE OR REPLACE FUNCTION public.set_desk_confirmation(
    kind text,
    admission uuid,
    target uuid,
    reviewed_at timestamptz,
    expected_confirmed boolean,
    desired_confirmed boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
    current_confirmed boolean;
    active_orders integer;
BEGIN
    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR target IS NULL
       OR reviewed_at IS NULL
       OR expected_confirmed IS NULL
       OR desired_confirmed IS NULL
       OR expected_confirmed = desired_confirmed
    THEN
        RAISE EXCEPTION 'Invalid confirmation request'
            USING ERRCODE = '22023';
    END IF;

    SELECT * INTO o
    FROM public.orders_v2
    WHERE id = target
      AND deleted = false
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF reviewed_at IS DISTINCT FROM
        coalesce(o.updated_at, o.created_at)
    THEN
        RAISE EXCEPTION 'Order changed. Refresh first.'
            USING ERRCODE = '40001';
    END IF;

    IF o.pending_amount IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Resolve pending payment first'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        IF o.enrollment_id IS DISTINCT FROM admission
           OR o.leads_id IS NOT NULL
           OR o.order_type NOT IN ('enrollment', 'Online Course')
        THEN
            RAISE EXCEPTION 'Order link mismatch'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT coalesce(e.is_confirmed, false)
        INTO current_confirmed
        FROM public.enrollments_v2 e
        WHERE e.id = admission
          AND e.deleted = false
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Enrollment unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT count(*) INTO active_orders
        FROM public.orders_v2
        WHERE enrollment_id = admission
          AND deleted = false;

    ELSE

        IF o.leads_id IS DISTINCT FROM admission
           OR o.enrollment_id IS NOT NULL
           OR o.order_type <> 'Physical Class'
        THEN
            RAISE EXCEPTION 'Order link mismatch'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT coalesce(p.is_confirmed, false)
        INTO current_confirmed
        FROM public.physical_leads p
        WHERE p.id = admission
          AND p.deleted = false
          AND p.status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Physical booking unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT count(*) INTO active_orders
        FROM public.orders_v2
        WHERE leads_id = admission
          AND deleted = false;

    END IF;

    IF active_orders <> 1 THEN
        RAISE EXCEPTION 'Order history requires manual review'
            USING ERRCODE = '22023';
    END IF;

    IF current_confirmed IS DISTINCT FROM expected_confirmed THEN
        RAISE EXCEPTION 'Confirmation changed. Refresh first.'
            USING ERRCODE = '40001';
    END IF;

    IF desired_confirmed THEN

        RETURN public.confirm_desk_admission(
            target, reviewed_at
        );

    ELSE

        IF kind = 'online' THEN
            UPDATE public.enrollments_v2
            SET is_confirmed = false
            WHERE id = admission;
        ELSE
            UPDATE public.physical_leads
            SET is_confirmed = false
            WHERE id = admission;
        END IF;

        UPDATE public.orders_v2
        SET updated_at = clock_timestamp()
        WHERE id = target;

    END IF;

    RETURN true;
END;
$function$;


REVOKE ALL ON FUNCTION public.recover_desk_order_details(
    text, uuid, numeric, numeric,
    text, text, text, uuid, integer
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.recover_desk_order_details(
    text, uuid, numeric, numeric,
    text, text, text, uuid, integer
) TO service_role;


REVOKE ALL ON FUNCTION public.set_desk_confirmation(
    text, uuid, uuid, timestamptz, boolean, boolean
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.set_desk_confirmation(
    text, uuid, uuid, timestamptz, boolean, boolean
) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;