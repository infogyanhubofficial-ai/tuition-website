BEGIN;

CREATE OR REPLACE FUNCTION public.edit_desk_order_details(
    target uuid,
    reviewed_at timestamptz,
    fee numeric,
    received numeric,
    learner text,
    address text,
    phone text,
    online_batch uuid,
    physical_batch integer,
    confirm_admission boolean DEFAULT false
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

    IF learner IS NULL
       OR length(trim(learner)) NOT BETWEEN 1 AND 254
       OR phone IS NULL
       OR length(trim(phone)) NOT BETWEEN 1 AND 40
       OR address IS NULL
       OR length(address) > 254
       OR confirm_admission IS NULL
    THEN
        RAISE EXCEPTION 'Invalid student details'
            USING ERRCODE = '22023';
    END IF;

    PERFORM public.edit_desk_order(
        target, reviewed_at, fee, received
    );

    IF o.order_type IN ('enrollment', 'Online Course')
       AND o.enrollment_id IS NOT NULL
       AND o.leads_id IS NULL
    THEN
        IF physical_batch IS NOT NULL
           OR trim(address) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
        THEN
            RAISE EXCEPTION 'Invalid online details'
                USING ERRCODE = '22023';
        END IF;

        UPDATE public.enrollments_v2 e
        SET full_name = trim(learner),
            email = trim(address),
            whatsapp_number = trim(phone),
            batch_id = coalesce(online_batch, e.batch_id),
            is_confirmed = CASE
                WHEN confirm_admission THEN true
                ELSE e.is_confirmed
            END
        WHERE e.id = o.enrollment_id
          AND e.deleted = false
          AND (
              online_batch IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM public.course_batches_v2 old_batch
                  JOIN public.course_batches_v2 new_batch
                    ON new_batch.syllabus_id =
                       old_batch.syllabus_id
                  WHERE old_batch.id = e.batch_id
                    AND new_batch.id = online_batch
              )
          );

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid enrollment or batch'
                USING ERRCODE = 'P0002';
        END IF;

    ELSIF o.order_type = 'Physical Class'
          AND o.leads_id IS NOT NULL
          AND o.enrollment_id IS NULL
    THEN
        IF online_batch IS NOT NULL
           OR (physical_batch IS NOT NULL
               AND physical_batch < 1)
        THEN
            RAISE EXCEPTION 'Invalid physical batch'
                USING ERRCODE = '22023';
        END IF;

        UPDATE public.physical_leads p
        SET full_name = trim(learner),
            email = nullif(trim(address), ''),
            phone = trim(edit_desk_order_details.phone),
            batch_no = coalesce(physical_batch, p.batch_no),
            is_confirmed = CASE
                WHEN confirm_admission THEN true
                ELSE p.is_confirmed
            END
        WHERE p.id = o.leads_id
          AND p.deleted = false
          AND p.status <> 'cancelled';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid physical admission'
                USING ERRCODE = 'P0002';
        END IF;

    ELSE
        RAISE EXCEPTION 'Unsupported admission link'
            USING ERRCODE = '22023';
    END IF;

    IF confirm_admission
       AND (o.status IS NULL OR o.status = 'rejected')
    THEN
        RAISE EXCEPTION 'Order cannot be confirmed'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.orders_v2
    SET full_name = trim(learner),
        email = nullif(trim(address), ''),
        whatsapp_number = trim(phone),
        updated_at = clock_timestamp()
    WHERE id = target;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.edit_desk_order_details(
    uuid, timestamptz, numeric, numeric,
    text, text, text, uuid, integer, boolean
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.edit_desk_order_details(
    uuid, timestamptz, numeric, numeric,
    text, text, text, uuid, integer, boolean
) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;