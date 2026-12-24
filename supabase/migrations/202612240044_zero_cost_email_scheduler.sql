-- Migration 044: Zero-Cost Empty-Queue-Aware Email Scheduler (Supabase pg_cron + pg_net + Vault)
-- Purpose:
--   Provides 2-minute scheduling precision for GyanHub scheduled emails and retries at Rs. 0/month
--   WITHOUT requiring Vercel Pro crons and WITHOUT consuming Vercel CPU when the queue is empty.
-- Compatibility:
--   - Compatible with pg_cron in pg_catalog, pg_net in extensions (schema `net`), and supabase_vault in vault.
--   - Does NOT reinstall or relocate existing extensions.
-- Safety:
--   - Strictly additive; does not alter any financial, admission, certificate, or email table rows.
--   - Reuses the single authoritative /api/email/sweep processor (zero parallel duplicate workers).
--   - Reads `email_sweep_secret` from Supabase Vault (never hardcodes secrets in SQL or Git).
--   - Fails safely if email_settings row is missing, global_enabled is not true, or Vault secret is missing.

BEGIN;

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
  -- 1. Respect global kill switch (fails safely if settings row is missing or NULL)
  SELECT global_enabled
    INTO v_global_enabled
    FROM public.email_settings
   WHERE id = 1;

  IF v_global_enabled IS NOT TRUE THEN
    RETURN false;
  END IF;

  -- 2. Indexed, bounded O(1) due-job check (0 Vercel CPU & 0 HTTP calls when queue is empty!)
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

  -- 3. Read sweep secret from Supabase Vault (never stored in SQL or Git)
  SELECT decrypted_secret
    INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'email_sweep_secret'
   LIMIT 1;

  IF v_secret IS NULL OR length(trim(v_secret)) < 16 THEN
    RETURN false;
  END IF;

  -- 4. Wake the single authoritative queue processor via pg_net
  PERFORM net.http_post(
    url := 'https://www.gyanhub.com.np/api/email/sweep',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || trim(v_secret),
      'Content-Type', 'application/json'
    ),
    body := '{"source":"supabase_pg_cron"}'::jsonb,
    timeout_milliseconds := 15000
  );

  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.dispatch_due_email_jobs_if_any() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_due_email_jobs_if_any() TO service_role;

-- Schedule every 2 minutes (idempotent: unschedules prior job with same name if present)
DO $scheduler$
DECLARE
  v_existing_job_id bigint;
BEGIN
  SELECT jobid INTO v_existing_job_id
    FROM cron.job
   WHERE jobname = 'gyanhub_email_due_sweep_2m'
   LIMIT 1;

  IF v_existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_existing_job_id);
  END IF;

  PERFORM cron.schedule(
    'gyanhub_email_due_sweep_2m',
    '*/2 * * * *',
    'SELECT public.dispatch_due_email_jobs_if_any();'
  );
END;
$scheduler$;

COMMIT;
