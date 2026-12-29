-- =============================================================================
-- Migration 055: Configurable Inbox Sync Interval (Default 30 min; supports 30/60m)
--
-- Purpose:
--   Reduce unnecessary background Gmail IMAP sync invocations from 144/day (10m)
--   to 48/day (30m) — or 24/day (60m) via set_inbox_sync_interval(60) — while
--   preserving overlap protection (pg_try_advisory_xact_lock), incremental UID
--   sync, message deduplication, and instant on-demand manual "Refresh Inbox".
--
-- Rollback Script: supabase/rollback/202612290055_configurable_inbox_sync_interval.sql
-- =============================================================================

BEGIN;

ALTER TABLE public.email_settings
  ADD COLUMN IF NOT EXISTS inbox_sync_interval_minutes integer NOT NULL DEFAULT 30
  CHECK (inbox_sync_interval_minutes IN (10, 15, 30, 60));

CREATE OR REPLACE FUNCTION public.dispatch_inbox_sync_10m()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_secret text;
  v_interval_min integer := 30;
  v_last_sync timestamptz;
BEGIN
  -- Overlap guard: prevents concurrent cron invocations from double-firing
  IF NOT pg_try_advisory_xact_lock(78046001) THEN
    RETURN false;
  END IF;

  SELECT coalesce(inbox_sync_interval_minutes, 30)
    INTO v_interval_min
    FROM public.email_settings
   WHERE id = 1
   LIMIT 1;

  -- Skip dispatch if a sync (manual or scheduled) already succeeded recently
  SELECT max(last_synced_at)
    INTO v_last_sync
    FROM public.email_inbox_sync_state;

  IF v_last_sync IS NOT NULL
     AND v_last_sync > now() - make_interval(mins => greatest(v_interval_min - 2, 1))
  THEN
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
    body := jsonb_build_object(
      'source', 'supabase_pg_cron_scheduled',
      'interval_minutes', v_interval_min
    ),
    timeout_milliseconds := 25000
  );

  RETURN true;
END;
$function$;

ALTER FUNCTION public.dispatch_inbox_sync_10m() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.dispatch_inbox_sync_10m() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.dispatch_inbox_sync_10m() TO service_role;

-- Safe helper to switch between 30-minute and 60-minute (or 10/15m) intervals without manual SQL editing
CREATE OR REPLACE FUNCTION public.set_inbox_sync_interval(p_minutes integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_cron text;
  v_jobid bigint;
BEGIN
  IF p_minutes IS NULL OR p_minutes NOT IN (10, 15, 30, 60) THEN
    RAISE EXCEPTION 'Allowed inbox sync intervals are 10, 15, 30, or 60 minutes.'
      USING ERRCODE = '22023';
  END IF;

  v_cron := CASE p_minutes
    WHEN 60 THEN '0 * * * *'
    ELSE '*/' || p_minutes::text || ' * * * *'
  END;

  UPDATE public.email_settings
     SET inbox_sync_interval_minutes = p_minutes,
         updated_at = now()
   WHERE id = 1;

  SELECT jobid INTO v_jobid
    FROM cron.job
   WHERE jobname = 'gyanhub_email_inbox_sync_10m'
   LIMIT 1;

  IF v_jobid IS NOT NULL THEN
    PERFORM cron.alter_job(v_jobid, schedule := v_cron);
  END IF;

  RETURN v_cron;
END;
$function$;

ALTER FUNCTION public.set_inbox_sync_interval(integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.set_inbox_sync_interval(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_inbox_sync_interval(integer) TO service_role;

-- Apply the default 30-minute schedule to the existing cron job if pg_cron is present
DO $cron_update$
DECLARE
  v_jobid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    SELECT jobid INTO v_jobid
      FROM cron.job
     WHERE jobname = 'gyanhub_email_inbox_sync_10m'
     LIMIT 1;

    IF v_jobid IS NOT NULL THEN
      PERFORM cron.alter_job(v_jobid, schedule := '*/30 * * * *');
    END IF;
  END IF;
END
$cron_update$;

NOTIFY pgrst, 'reload schema';

COMMIT;
