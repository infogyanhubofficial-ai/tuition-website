-- Migration 047: Unified Email Failure Tracking (All Stages) + Resolution Audit
-- Safety:
--   - Strictly additive; preserves all existing financial, admission, certificate, and email tables.
--   - Row Level Security (RLS) enabled; server-side service_role access only.
--   - Records failures at EVERY stage: validation, server_error, network_error, quota_exhausted,
--     provider_rejected, bounced, complained, suppressed, scheduler_failure, sweep_failure,
--     gmail_sync_failure, and uncertain.
--   - Emails waiting for tomorrow's free quota remain status='queued' ("Delayed"), NOT "Failed".

BEGIN;

CREATE TABLE IF NOT EXISTS public.email_failures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES public.email_jobs(id) ON DELETE SET NULL,
  campaign_id uuid REFERENCES public.email_campaigns(id) ON DELETE SET NULL,
  order_id uuid,
  stage text NOT NULL CHECK (
    stage IN (
      'validation',
      'server_error',
      'network_error',
      'quota_exhausted',
      'provider_rejected',
      'bounced',
      'complained',
      'suppressed',
      'scheduler_failure',
      'sweep_failure',
      'gmail_sync_failure',
      'uncertain'
    )
  ),
  source_page text NOT NULL DEFAULT 'Email Management',
  recipient_email text,
  recipient_name text,
  subject text,
  template_slug text,
  provider text,
  raw_error text NOT NULL,
  plain_reason text NOT NULL,
  recommended_action text NOT NULL,
  attempts integer NOT NULL DEFAULT 1,
  is_uncertain boolean NOT NULL DEFAULT false,
  resolved_at timestamptz,
  resolved_by text,
  resolution_note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_failures ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_email_failures_unresolved
  ON public.email_failures (created_at DESC)
  WHERE resolved_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_email_failures_job_id
  ON public.email_failures (job_id)
  WHERE job_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_email_failures_stage
  ON public.email_failures (stage, created_at DESC);

COMMIT;

/*
-- ============================================================================
-- ROLLBACK PROCEDURE (if ever needed)
-- ============================================================================
-- BEGIN;
-- DROP INDEX IF EXISTS public.idx_email_failures_unresolved;
-- DROP INDEX IF EXISTS public.idx_email_failures_job_id;
-- DROP INDEX IF EXISTS public.idx_email_failures_stage;
-- DROP TABLE IF EXISTS public.email_failures;
-- COMMIT;
*/
