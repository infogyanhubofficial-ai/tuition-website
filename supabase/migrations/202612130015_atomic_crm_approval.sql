BEGIN;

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