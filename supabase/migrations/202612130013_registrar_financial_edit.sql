BEGIN;

CREATE OR REPLACE FUNCTION public.edit_desk_order(
    target uuid,
    reviewed_at timestamptz,
    fee numeric,
    received numeric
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
        RAISE EXCEPTION 'Active order not found'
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

    IF fee IS NULL
       OR received IS NULL
       OR fee NOT BETWEEN 0 AND 99999999.99
       OR received NOT BETWEEN 0 AND fee
       OR round(fee, 2) <> fee
       OR round(received, 2) <> received
    THEN
        RAISE EXCEPTION 'Invalid financial amounts'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.orders_v2
    SET locked_price = fee,
        paid_amount = received,
        updated_at = clock_timestamp()
    WHERE id = target;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.edit_desk_order(
    uuid, timestamptz, numeric, numeric
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.edit_desk_order(
    uuid, timestamptz, numeric, numeric
) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;