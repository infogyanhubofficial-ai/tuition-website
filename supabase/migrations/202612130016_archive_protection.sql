BEGIN;

CREATE OR REPLACE FUNCTION public.handle_enrollment_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF OLD.deleted = false AND NEW.deleted = true THEN

        PERFORM o.id
        FROM public.orders_v2 o
        WHERE o.enrollment_id = OLD.id
          AND o.deleted = false
        ORDER BY o.id
        FOR UPDATE;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2 o
            WHERE o.enrollment_id = OLD.id
              AND o.deleted = false
              AND o.pending_amount IS DISTINCT FROM 0
        ) THEN
            RAISE EXCEPTION 'Review pending payments before archiving'
                USING ERRCODE = '22023';
        END IF;

        NEW.deleted_at := clock_timestamp();

        UPDATE public.orders_v2
        SET deleted = true,
            updated_at = clock_timestamp()
        WHERE enrollment_id = OLD.id
          AND deleted = false;

    END IF;

    RETURN NEW;
END;
$function$;


CREATE OR REPLACE FUNCTION public.handle_physical_lead_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF OLD.deleted = false AND NEW.deleted = true THEN

        PERFORM o.id
        FROM public.orders_v2 o
        WHERE o.leads_id = OLD.id
          AND o.deleted = false
        ORDER BY o.id
        FOR UPDATE;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2 o
            WHERE o.leads_id = OLD.id
              AND o.deleted = false
              AND o.pending_amount IS DISTINCT FROM 0
        ) THEN
            RAISE EXCEPTION 'Review pending payments before archiving'
                USING ERRCODE = '22023';
        END IF;

        NEW.deleted_at := clock_timestamp();

        UPDATE public.orders_v2
        SET deleted = true,
            updated_at = clock_timestamp()
        WHERE leads_id = OLD.id
          AND deleted = false;

    END IF;

    RETURN NEW;
END;
$function$;


CREATE OR REPLACE FUNCTION public.guard_order_archive()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF OLD.deleted = false AND NEW.deleted = true
       AND (
           OLD.pending_amount IS DISTINCT FROM 0
           OR NEW.pending_amount IS DISTINCT FROM 0
       )
    THEN
        RAISE EXCEPTION 'Review pending payments before archiving'
            USING ERRCODE = '22023';
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_order_archive
ON public.orders_v2;

CREATE TRIGGER trg_guard_order_archive
BEFORE UPDATE OF deleted
ON public.orders_v2
FOR EACH ROW
EXECUTE FUNCTION public.guard_order_archive();

NOTIFY pgrst, 'reload schema';

COMMIT;