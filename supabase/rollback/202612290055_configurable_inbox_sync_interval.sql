-- =============================================================================
-- Rollback 055: Restore exact pre-Migration-055 10-minute inbox sync schedule
-- and original dispatch_inbox_sync_10m() definition exported 2026-12-29 13:32 NPT.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.dispatch_inbox_sync_10m()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_secret text;
BEGIN
  IF NOT pg_try_advisory_xact_lock(78046001) THEN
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
    url := 'https://www.gyanhub.com.np/api/email/inbox-sync',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || trim(v_secret),
      'Content-Type', 'application/json'
    ),
    body := '{"source":"supabase_pg_cron_10m"}'::jsonb,
    timeout_milliseconds := 30000
  );

  RETURN true;
END;
$function$;

ALTER FUNCTION public.dispatch_inbox_sync_10m() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.dispatch_inbox_sync_10m() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.dispatch_inbox_sync_10m() TO service_role;

DROP FUNCTION IF EXISTS public.set_inbox_sync_interval(integer);

DO $cron_rollback$
DECLARE
  v_jobid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    SELECT jobid INTO v_jobid
      FROM cron.job
     WHERE jobname = 'gyanhub_email_inbox_sync_10m'
     LIMIT 1;

    IF v_jobid IS NOT NULL THEN
      PERFORM cron.alter_job(v_jobid, schedule := '*/10 * * * *');
    END IF;
  END IF;
END
$cron_rollback$;

ALTER TABLE public.email_settings
  DROP COLUMN IF EXISTS inbox_sync_interval_minutes;

NOTIFY pgrst, 'reload schema';

COMMIT;
