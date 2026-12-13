BEGIN;

CREATE OR REPLACE FUNCTION public.desk_validate_plain_note(
    addition text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
    SELECT coalesce(
        length(btrim(addition)) BETWEEN 1 AND 4000
        AND addition ~ '[^[:space:]]'
        AND position('||' in addition) = 0
        AND addition !~ E'[\r\n]'
        AND public.desk_plain_note(addition),
        false
    );
$function$;

CREATE OR REPLACE FUNCTION public.recover_desk_order_checked(
    kind text,
    admission uuid,
    fee numeric,
    received numeric,
    learner text,
    address text,
    phone text,
    online_batch uuid,
    physical_batch integer,
    expected jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    current_snapshot jsonb;
BEGIN

    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR expected IS NULL
       OR jsonb_typeof(expected) <> 'object'
    THEN
        RAISE EXCEPTION 'Invalid recovery snapshot'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        SELECT jsonb_build_object(
            'name', e.full_name,
            'email', e.email,
            'phone', e.whatsapp_number,
            'batch', b.batch_no,
            'batch_id', e.batch_id,
            'user_id', e.user_id,
            'remarks', e.remarks,
            'confirmed', coalesce(e.is_confirmed, false)
        )
        INTO current_snapshot
        FROM public.enrollments_v2 e
        JOIN public.course_batches_v2 b
          ON b.id = e.batch_id
        WHERE e.id = admission
          AND NOT e.deleted
        FOR UPDATE OF e FOR SHARE OF b;

    ELSE

        SELECT jsonb_build_object(
            'name', p.full_name,
            'email', p.email,
            'phone', p.phone,
            'batch', p.batch_no,
            'course_id', p.course_id,
            'remarks', p.remarks,
            'confirmed', coalesce(p.is_confirmed, false),
            'status', p.status,
            'updated_at', p.updated_at
        )
        INTO current_snapshot
        FROM public.physical_leads p
        WHERE p.id = admission
          AND NOT p.deleted
          AND p.status <> 'cancelled'
        FOR UPDATE OF p;

    END IF;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Admission unavailable'
            USING ERRCODE = 'P0002';
    END IF;

    IF kind = 'physical' THEN
        IF (expected->>'updated_at')::timestamptz
           IS DISTINCT FROM
           (current_snapshot->>'updated_at')::timestamptz
        THEN
            RAISE EXCEPTION 'Booking version changed'
                USING ERRCODE = '40001';
        END IF;

        expected := expected - 'updated_at';
        current_snapshot := current_snapshot - 'updated_at';
    END IF;

    IF current_snapshot IS DISTINCT FROM expected THEN
        RAISE EXCEPTION 'Booking changed. Refresh first.'
            USING ERRCODE = '40001';
    END IF;

    RETURN public.recover_desk_order_details(
        kind,
        admission,
        fee,
        received,
        learner,
        address,
        phone,
        online_batch,
        physical_batch
    );

END;
$function$;

REVOKE ALL ON FUNCTION public.recover_desk_order_checked(
    text, uuid, numeric, numeric,
    text, text, text, uuid, integer, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.recover_desk_order_checked(
    text, uuid, numeric, numeric,
    text, text, text, uuid, integer, jsonb
) TO service_role;

REVOKE ALL ON FUNCTION public.recover_desk_order_details(
    text, uuid, numeric, numeric,
    text, text, text, uuid, integer
) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.recover_desk_order(
    text, uuid, numeric, numeric
) FROM PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;