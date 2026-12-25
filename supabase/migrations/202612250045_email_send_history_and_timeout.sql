-- Migration 045: Send History Enforcement (One-Time A1/A2/Certificate Guard, Resend Audit Log,
--                Payment Reminder Sequence, and 45s pg_net Scheduler Timeout)
-- Safety:
--   - Strictly additive; preserves all existing financial, admission, certificate, and email history rows.
--   - Enforces one-time sending for A1 (Booking Confirmed), A2 (Fully Enrolled), and A5 (Certificate Ready)
--     at the PostgreSQL database level across manual, automatic, and scheduled sends.
--   - Permits explicitly audited "Resend anyway" overrides (`is_resend_override = true`) logged to
--     `public.email_resend_audit_log` (RLS enabled).
--   - Raises pg_net timeout in `public.dispatch_due_email_jobs_if_any()` from 15s to 45s.

BEGIN;

-- 1. Additive columns on public.email_jobs
ALTER TABLE public.email_jobs
  ADD COLUMN IF NOT EXISTS one_time_scope_key text,
  ADD COLUMN IF NOT EXISTS is_resend_override boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS initiated_by text,
  ADD COLUMN IF NOT EXISTS reminder_sequence integer;

-- 2. Backfill one_time_scope_key for existing A1, A2, and A5 jobs
UPDATE public.email_jobs
   SET one_time_scope_key =
         lower(trim(template_slug)) || '::' ||
         lower(trim(recipient_email)) || '::' ||
         lower(trim(COALESCE(NULLIF(variables->>'course_name', ''), 'general'))) || '::' ||
         lower(trim(COALESCE(
           NULLIF(variables->>'batch_name', ''),
           NULLIF(variables->>'certificate_number', ''),
           NULLIF(variables->>'certificate_code', ''),
           'default'
         )))
 WHERE one_time_scope_key IS NULL
   AND template_slug IN ('a1_booking_confirmed_due', 'a2_fully_enrolled', 'a5_certificate_ready');

-- 3. Safely mark any historical duplicate one-time rows (keeping the earliest active row as canonical)
WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY one_time_scope_key
           ORDER BY created_at ASC, id ASC
         ) AS rn
    FROM public.email_jobs
   WHERE one_time_scope_key IS NOT NULL
     AND status IN ('queued', 'processing', 'sent', 'delivered')
)
UPDATE public.email_jobs j
   SET is_resend_override = true
  FROM ranked r
 WHERE j.id = r.id
   AND r.rn > 1;

-- 4. Database-enforced unique partial index for one-time emails (normal sends)
CREATE UNIQUE INDEX IF NOT EXISTS uq_email_jobs_one_time_active
  ON public.email_jobs (one_time_scope_key)
  WHERE one_time_scope_key IS NOT NULL
    AND is_resend_override = false
    AND status IN ('queued', 'processing', 'sent', 'delivered');

-- Lookup index for Send History & Payment Reminder sequence queries
CREATE INDEX IF NOT EXISTS idx_email_jobs_history_lookup
  ON public.email_jobs (template_slug, recipient_email, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_jobs_source_event_reminder
  ON public.email_jobs (template_slug, source_event_id, status)
  WHERE source_event_id IS NOT NULL;

-- 5. Audited "Resend anyway" log table (RLS enabled — server-side service_role access only)
CREATE TABLE IF NOT EXISTS public.email_resend_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  original_job_id uuid REFERENCES public.email_jobs(id) ON DELETE SET NULL,
  new_job_id uuid REFERENCES public.email_jobs(id) ON DELETE SET NULL,
  template_slug text NOT NULL,
  recipient_email text NOT NULL,
  course_name text,
  batch_name text,
  one_time_scope_key text,
  reason text NOT NULL CHECK (length(trim(reason)) >= 3),
  resent_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_resend_audit_log ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_email_resend_audit_created
  ON public.email_resend_audit_log (created_at DESC);

-- 6. Raise pg_net HTTP sweep timeout from 15000ms to 45000ms (preserves all Migration 044 safety checks)
CREATE OR REPLACE FUNCTION public.dispatch_due_email_jobs_if_any()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_global_enabled boolean;
  v_has_due boolean := false;
  v_secret text;
BEGIN
  SELECT global_enabled
    INTO v_global_enabled
    FROM public.email_settings
   WHERE id = 1;

  IF v_global_enabled IS NOT TRUE THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.email_jobs
     WHERE status = 'queued'
       AND scheduled_at <= now()
       AND next_attempt_at <= now()
     LIMIT 1
  ) INTO v_has_due;

  IF v_has_due IS NOT TRUE THEN
    RETURN false;
  END IF;

  SELECT decrypted_secret
    INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'email_sweep_secret'
   LIMIT 1;

  IF v_secret IS NULL OR length(trim(v_secret)) < 16 THEN
    RETURN false;
  END IF;

  PERFORM net.http_post(
    url := 'https://www.gyanhub.com.np/api/email/sweep',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || trim(v_secret),
      'Content-Type', 'application/json'
    ),
    body := '{"source":"supabase_pg_cron"}'::jsonb,
    timeout_milliseconds := 45000
  );

  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.dispatch_due_email_jobs_if_any() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_due_email_jobs_if_any() TO service_role;

COMMIT;

/*
-- ============================================================================
-- ROLLBACK PROCEDURE (if ever needed — preserves all sent email rows)
-- ============================================================================
-- BEGIN;
-- DROP INDEX IF EXISTS public.uq_email_jobs_one_time_active;
-- DROP INDEX IF EXISTS public.idx_email_jobs_history_lookup;
-- DROP INDEX IF EXISTS public.idx_email_jobs_source_event_reminder;
-- DROP TABLE IF EXISTS public.email_resend_audit_log;
-- ALTER TABLE public.email_jobs
--   DROP COLUMN IF EXISTS one_time_scope_key,
--   DROP COLUMN IF EXISTS is_resend_override,
--   DROP COLUMN IF EXISTS initiated_by,
--   DROP COLUMN IF EXISTS reminder_sequence;
-- -- Restore timeout_milliseconds := 15000 in public.dispatch_due_email_jobs_if_any() if desired.
-- COMMIT;
*/
