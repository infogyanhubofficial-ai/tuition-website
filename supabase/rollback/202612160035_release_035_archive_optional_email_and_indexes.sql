-- ============================================================================
-- GyanHub Release 035 — Guarded Rollback
-- ============================================================================
-- Safely drops the 3 Release 035 indexes and restores NOT NULL on
-- enrollments_v2.email ONLY if zero enrollments have NULL email (prevents
-- breaking legitimate post-migration email-less admissions).
-- ============================================================================

BEGIN;

DROP INDEX IF EXISTS public.idx_crm_leads_created_id_desc;
DROP INDEX IF EXISTS public.idx_orders_v2_enrollment_active;
DROP INDEX IF EXISTS public.idx_desk_review_events_open;

DO $$
DECLARE
  null_email_count bigint;
BEGIN
  SELECT count(*) INTO null_email_count
  FROM public.enrollments_v2
  WHERE email IS NULL;

  IF null_email_count > 0 THEN
    RAISE EXCEPTION 'Rollback aborted: % enrollments_v2 rows have NULL email created after Migration 035. Do not restore NOT NULL without reconciling those records first.', null_email_count
      USING ERRCODE = '40001';
  END IF;

  ALTER TABLE public.enrollments_v2
    ALTER COLUMN email SET NOT NULL;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
