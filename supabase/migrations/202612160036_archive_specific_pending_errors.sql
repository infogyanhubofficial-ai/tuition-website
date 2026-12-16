-- ============================================================================
-- GyanHub Hotfix Release 036 — Specific Pending-State Archive Diagnostics
-- ============================================================================
-- Splits the combined pending check in archive_desk_record into three distinct,
-- exact error messages so Registrar immediately knows whether an archive is
-- blocked by:
--   1. An unreviewed pending payment (pending_amount <> 0)
--   2. An open Reception moderation event (desk_review_events.resolution IS NULL)
--   3. A legacy pending note marker (desk_has_pending_request(notes))
--
-- Preserves all verified payment, settled commission, single-invoice,
-- soft-delete cascade, SECURITY DEFINER, search_path, and privilege guards.
-- Modifies zero existing data rows.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.archive_desk_record(
  kind text, admission uuid, target uuid, reviewed_at timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  o public.orders_v2%ROWTYPE;
  parent_id uuid;
  parent_kind text;
  active_count bigint;
BEGIN
  IF kind IS NULL OR kind NOT IN ('online', 'physical', 'order')
     OR (kind = 'order' AND (admission IS NOT NULL OR target IS NULL OR reviewed_at IS NULL))
     OR (kind <> 'order' AND admission IS NULL)
     OR (target IS NOT NULL AND reviewed_at IS NULL)
     OR (target IS NULL AND reviewed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Invalid archive request' USING ERRCODE = '22023';
  END IF;

  -- Support archiving an active booking that has no active linked invoice
  IF target IS NULL THEN
    IF kind = 'online' THEN
      PERFORM id FROM public.enrollments_v2 WHERE id = admission AND deleted = false FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE enrollment_id = admission AND deleted = false) THEN
        RAISE EXCEPTION 'Active invoice exists for this booking; refresh before archiving' USING ERRCODE = '40001';
      END IF;
      IF EXISTS (SELECT 1 FROM public.desk_commissions dc WHERE dc.admission = archive_desk_record.admission AND dc.settlement IS NOT NULL) THEN
        RAISE EXCEPTION 'Cannot archive an invoice with settled commission' USING ERRCODE = '22023';
      END IF;
      UPDATE public.enrollments_v2 SET deleted = true WHERE id = admission;
      RETURN true;
    ELSE
      PERFORM id FROM public.physical_leads WHERE id = admission AND deleted = false FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE leads_id = admission AND deleted = false) THEN
        RAISE EXCEPTION 'Active invoice exists for this booking; refresh before archiving' USING ERRCODE = '40001';
      END IF;
      UPDATE public.physical_leads SET deleted = true WHERE id = admission;
      RETURN true;
    END IF;
  END IF;

  SELECT * INTO o FROM public.orders_v2 WHERE id = target AND deleted = false FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(o.updated_at, o.created_at) IS DISTINCT FROM reviewed_at THEN
    RAISE EXCEPTION 'Record changed since last refresh' USING ERRCODE = '40001';
  END IF;

  -- Distinct, specific pending-state diagnostics
  IF EXISTS (SELECT 1 FROM public.desk_review_events WHERE invoice = target AND resolution IS NULL) THEN
    RAISE EXCEPTION 'Open moderation request must be resolved first' USING ERRCODE = '22023';
  END IF;
  IF public.desk_has_pending_request(o.notes) THEN
    RAISE EXCEPTION 'Legacy pending note request must be resolved first' USING ERRCODE = '22023';
  END IF;
  IF coalesce(o.pending_amount, 0) <> 0 THEN
    RAISE EXCEPTION 'Pending payment requires review before archiving' USING ERRCODE = '22023';
  END IF;

  IF coalesce(o.paid_amount, 0) > 0 THEN
    RAISE EXCEPTION 'Cannot archive a paid invoice; reconcile verified payment first' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.desk_commissions WHERE invoice = target AND settlement IS NOT NULL) THEN
    RAISE EXCEPTION 'Cannot archive an invoice with settled commission' USING ERRCODE = '22023';
  END IF;

  IF o.enrollment_id IS NOT NULL AND o.leads_id IS NULL AND o.order_type IN ('enrollment', 'Online Course') THEN
    parent_id := o.enrollment_id; parent_kind := 'online';
  ELSIF o.leads_id IS NOT NULL AND o.enrollment_id IS NULL AND o.order_type = 'Physical Class' THEN
    parent_id := o.leads_id; parent_kind := 'physical';
  ELSIF o.enrollment_id IS NULL AND o.leads_id IS NULL AND kind = 'order' THEN
    UPDATE public.orders_v2 SET deleted = true, updated_at = clock_timestamp() WHERE id = target;
    RETURN true;
  ELSE
    RAISE EXCEPTION 'Invalid invoice linkage' USING ERRCODE = '22023';
  END IF;

  IF kind <> 'order' AND (kind IS DISTINCT FROM parent_kind OR admission IS DISTINCT FROM parent_id) THEN
    RAISE EXCEPTION 'Booking linkage changed' USING ERRCODE = '40001';
  END IF;

  IF parent_kind = 'online' THEN
    PERFORM id FROM public.enrollments_v2 WHERE id = parent_id AND deleted = false FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active booking not found' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_count FROM public.orders_v2 WHERE enrollment_id = parent_id AND deleted = false;
    IF active_count <> 1 THEN
      RAISE EXCEPTION 'Multiple active invoices require reconciliation before archiving' USING ERRCODE = '22023';
    END IF;
    UPDATE public.enrollments_v2 SET deleted = true WHERE id = parent_id;
  ELSE
    PERFORM id FROM public.physical_leads WHERE id = parent_id AND deleted = false FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active booking not found' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_count FROM public.orders_v2 WHERE leads_id = parent_id AND deleted = false;
    IF active_count <> 1 THEN
      RAISE EXCEPTION 'Multiple active invoices require reconciliation before archiving' USING ERRCODE = '22023';
    END IF;
    UPDATE public.physical_leads SET deleted = true WHERE id = parent_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.orders_v2 WHERE id = target AND deleted = true) THEN
    RAISE EXCEPTION 'Linked archive failed' USING ERRCODE = '22023';
  END IF;
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.archive_desk_record(text, uuid, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_desk_record(text, uuid, uuid, timestamptz)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
