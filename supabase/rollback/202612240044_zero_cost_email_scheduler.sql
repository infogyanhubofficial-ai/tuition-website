-- Rollback for Migration 044: Remove pg_cron job and helper function cleanly.
BEGIN;

DO $rollback$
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
END;
$rollback$;

DROP FUNCTION IF EXISTS public.dispatch_due_email_jobs_if_any();

COMMIT;
