BEGIN;

-- STEP 211: Protect pending financial and CRM reviews.

CREATE OR REPLACE FUNCTION public.guard_order_archive()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF OLD.deleted = false AND NEW.deleted = true THEN

        IF OLD.pending_amount IS DISTINCT FROM 0
           OR NEW.pending_amount IS DISTINCT FROM 0 THEN
            RAISE EXCEPTION 'Review pending payments before archiving'
                USING ERRCODE = '22023';
        END IF;

        IF public.desk_has_pending_request(OLD.notes)
           OR public.desk_has_pending_request(NEW.notes) THEN
            RAISE EXCEPTION 'Resolve pending CRM request before archiving'
                USING ERRCODE = '22023';
        END IF;

    END IF;

    RETURN NEW;
END;
$function$;

-- STEP 212: Protect online enrollment archives.

CREATE OR REPLACE FUNCTION public.handle_enrollment_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    active_count integer;
BEGIN
    IF OLD.deleted = false AND NEW.deleted = true THEN

        PERFORM o.id
        FROM public.orders_v2 o
        WHERE o.enrollment_id = OLD.id
          AND o.deleted = false
        ORDER BY o.id
        FOR UPDATE;

        SELECT count(*) INTO active_count
        FROM public.orders_v2 o
        WHERE o.enrollment_id = OLD.id
          AND o.deleted = false;

        IF active_count > 1 THEN
            RAISE EXCEPTION 'Duplicate active orders require review'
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

-- STEP 213: Protect physical booking archives.

CREATE OR REPLACE FUNCTION public.handle_physical_lead_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    active_count integer;
BEGIN
    IF OLD.deleted = false AND NEW.deleted = true THEN

        PERFORM o.id
        FROM public.orders_v2 o
        WHERE o.leads_id = OLD.id
          AND o.deleted = false
        ORDER BY o.id
        FOR UPDATE;

        SELECT count(*) INTO active_count
        FROM public.orders_v2 o
        WHERE o.leads_id = OLD.id
          AND o.deleted = false;

        IF active_count > 1 THEN
            RAISE EXCEPTION 'Duplicate active orders require review'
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

-- STEP 214: Prevent permanent record deletion.

CREATE OR REPLACE FUNCTION public.guard_learning_hard_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    RAISE EXCEPTION 'Permanent deletion prohibited; use reviewed archive'
        USING ERRCODE = '22023';
END;
$function$;

CREATE TRIGGER trg_prevent_order_hard_delete
BEFORE DELETE ON public.orders_v2
FOR EACH ROW
EXECUTE FUNCTION public.guard_learning_hard_delete();

CREATE TRIGGER trg_prevent_enrollment_hard_delete
BEFORE DELETE ON public.enrollments_v2
FOR EACH ROW
EXECUTE FUNCTION public.guard_learning_hard_delete();

CREATE TRIGGER trg_prevent_physical_lead_hard_delete
BEFORE DELETE ON public.physical_leads
FOR EACH ROW
EXECUTE FUNCTION public.guard_learning_hard_delete();

-- STEP 215: Restrict direct function execution.

REVOKE ALL ON FUNCTION public.guard_order_archive()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.handle_enrollment_soft_delete()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.handle_physical_lead_soft_delete()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.guard_learning_hard_delete()
FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;