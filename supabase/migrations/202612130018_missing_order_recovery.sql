BEGIN;

CREATE OR REPLACE FUNCTION public.recover_desk_order(
    kind text,
    admission uuid,
    fee numeric,
    received numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    e public.enrollments_v2%ROWTYPE;
    p public.physical_leads%ROWTYPE;
    course_title text;
    new_id uuid;
BEGIN
    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR fee IS NULL
       OR received IS NULL
       OR fee NOT BETWEEN 0 AND 99999999.99
       OR received NOT BETWEEN 0 AND fee
       OR round(fee, 2) <> fee
       OR round(received, 2) <> received
    THEN
        RAISE EXCEPTION 'Invalid recovery details'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        SELECT * INTO e
        FROM public.enrollments_v2
        WHERE id = admission
          AND deleted = false
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active enrollment not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2
            WHERE enrollment_id = admission
        ) THEN
            RAISE EXCEPTION 'Existing order history requires review'
                USING ERRCODE = '23505';
        END IF;

        SELECT b.course_name INTO STRICT course_title
        FROM public.course_batches_v2 b
        WHERE b.id = e.batch_id;

        INSERT INTO public.orders_v2 (
            enrollment_id,
            user_id,
            full_name,
            email,
            whatsapp_number,
            order_type,
            order_name,
            locked_price,
            paid_amount,
            pending_amount,
            status,
            notes
        )
        VALUES (
            e.id,
            e.user_id,
            e.full_name,
            e.email,
            e.whatsapp_number,
            'Online Course',
            course_title,
            fee,
            received,
            0,
            CASE
                WHEN received > 0 THEN 'verified'
                ELSE 'pending'
            END,
            e.remarks
        )
        RETURNING id INTO new_id;

    ELSE

        SELECT * INTO p
        FROM public.physical_leads
        WHERE id = admission
          AND deleted = false
          AND status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active physical booking not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2
            WHERE leads_id = admission
        ) THEN
            RAISE EXCEPTION 'Existing order history requires review'
                USING ERRCODE = '23505';
        END IF;

        INSERT INTO public.orders_v2 (
            leads_id,
            full_name,
            email,
            whatsapp_number,
            order_type,
            order_name,
            locked_price,
            paid_amount,
            pending_amount,
            status,
            notes
        )
        VALUES (
            p.id,
            p.full_name,
            p.email,
            p.phone,
            'Physical Class',
            p.course_title,
            fee,
            received,
            0,
            CASE
                WHEN received > 0 THEN 'verified'
                ELSE 'pending'
            END,
            p.remarks
        )
        RETURNING id INTO new_id;

    END IF;

    RETURN new_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.recover_desk_order(
    text, uuid, numeric, numeric
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.recover_desk_order(
    text, uuid, numeric, numeric
) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;