-- Migration 046: Gmail IMAP Inbox & Threaded Reply (admin@gyanhub.com.np & info@gyanhub.com.np)
-- Safety:
--   - Strictly additive; zero changes to existing financial, admission, certificate, or MX/DNS settings.
--   - All new tables have Row Level Security (RLS) enabled with server-side service_role access only.
--   - Private Supabase Storage bucket `email-inbox-attachments` (`public = false`) stores incoming
--     student images/PDFs; never publicly accessible.
--   - 10-minute pg_cron job calls /api/email/inbox-sync via pg_net using existing Vault `email_sweep_secret`.
--   - Payment screenshots are flagged for Registrar review ONLY and NEVER mark any payment as paid.

BEGIN;

-- 1. Incoming & threaded outbound inbox messages (strictly admin@ and info@ aliases)
CREATE TABLE IF NOT EXISTS public.email_inbox_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gmail_uid bigint,
  gmail_folder text NOT NULL DEFAULT 'INBOX',
  message_id_header text NOT NULL UNIQUE,
  in_reply_to text,
  references_header text,
  thread_key text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  mailbox_alias text NOT NULL CHECK (mailbox_alias IN ('admin@gyanhub.com.np', 'info@gyanhub.com.np')),
  from_email text NOT NULL,
  from_name text,
  to_emails text[] NOT NULL DEFAULT '{}',
  cc_emails text[] NOT NULL DEFAULT '{}',
  subject text NOT NULL DEFAULT '(No subject)',
  snippet text,
  body_text text,
  body_html_sanitized text,
  received_at timestamptz NOT NULL DEFAULT now(),
  is_read boolean NOT NULL DEFAULT false,
  is_archived boolean NOT NULL DEFAULT false,
  needs_reply boolean NOT NULL DEFAULT false,
  has_payment_screenshot boolean NOT NULL DEFAULT false,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  linked_order_id uuid,
  linked_contact_id uuid,
  linked_student_name text,
  linked_course_name text,
  email_job_id uuid REFERENCES public.email_jobs(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_inbox_messages ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_inbox_messages_thread
  ON public.email_inbox_messages (thread_key, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_inbox_messages_received
  ON public.email_inbox_messages (is_archived, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_inbox_messages_filters
  ON public.email_inbox_messages (is_archived, is_read, needs_reply, has_payment_screenshot);

CREATE INDEX IF NOT EXISTS idx_inbox_messages_from_email
  ON public.email_inbox_messages (lower(from_email));

-- 2. Sync cursor & telemetry state per Gmail IMAP folder
CREATE TABLE IF NOT EXISTS public.email_inbox_sync_state (
  folder text PRIMARY KEY,
  last_uid bigint NOT NULL DEFAULT 0,
  last_synced_at timestamptz,
  last_status text NOT NULL DEFAULT 'idle',
  last_error text,
  imported_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_inbox_sync_state ENABLE ROW LEVEL SECURITY;

-- 3. Private Storage bucket for student email attachments (images & PDFs only, max 10MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'email-inbox-attachments',
  'email-inbox-attachments',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- 4. 10-minute pg_cron trigger via pg_net using existing Vault email_sweep_secret
CREATE OR REPLACE FUNCTION public.dispatch_inbox_sync_10m()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_secret text;
BEGIN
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
$fn$;

REVOKE ALL ON FUNCTION public.dispatch_inbox_sync_10m() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_inbox_sync_10m() TO service_role;

DO $scheduler$
DECLARE
  v_existing_job_id bigint;
BEGIN
  SELECT jobid INTO v_existing_job_id
    FROM cron.job
   WHERE jobname = 'gyanhub_email_inbox_sync_10m'
   LIMIT 1;

  IF v_existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_existing_job_id);
  END IF;

  PERFORM cron.schedule(
    'gyanhub_email_inbox_sync_10m',
    '*/10 * * * *',
    'SELECT public.dispatch_inbox_sync_10m();'
  );
END;
$scheduler$;

COMMIT;

/*
-- ============================================================================
-- ROLLBACK PROCEDURE (if ever needed)
-- ============================================================================
-- BEGIN;
-- SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'gyanhub_email_inbox_sync_10m';
-- DROP FUNCTION IF EXISTS public.dispatch_inbox_sync_10m();
-- DROP TABLE IF EXISTS public.email_inbox_messages;
-- DROP TABLE IF EXISTS public.email_inbox_sync_state;
-- COMMIT;
*/
