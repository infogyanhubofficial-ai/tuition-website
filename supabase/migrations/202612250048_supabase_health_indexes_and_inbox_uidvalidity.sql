-- Migration 048: Supabase Performance Indexes + Inbox UIDVALIDITY Tracking
-- Safety:
--   - Strictly additive; preserves all existing tables, RLS policies, and financial records.
--   - Addresses sequential scans observed in pg_stat_user_tables (certificates, orders_v2,
--     enrollments_v2, course_batches_v2) and accelerates M2 payment reminder stage lookups
--     and Official Inbox unread counting.

BEGIN;

-- Track IMAP UIDVALIDITY per Gmail folder so UID resets are handled safely without missing mail
ALTER TABLE public.email_inbox_sync_state
  ADD COLUMN IF NOT EXISTS uid_validity bigint;

-- Accelerate Payment Reminder stage & cooldown queries on email_jobs
CREATE INDEX IF NOT EXISTS idx_email_jobs_m2_order_status
  ON public.email_jobs (source_event_id, template_slug, status, sent_at DESC)
  WHERE template_slug = 'm2_payment_reminder' AND source_event_id IS NOT NULL;

-- Accelerate Official Inbox unread badge and active thread listing
CREATE INDEX IF NOT EXISTS idx_email_inbox_messages_active_unread
  ON public.email_inbox_messages (is_archived, is_read, received_at DESC);

-- Reduce sequential scans on high-read Command Center tables
CREATE INDEX IF NOT EXISTS idx_certificates_deleted_created
  ON public.certificates (deleted, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_v2_deleted_created
  ON public.orders_v2 (deleted, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_enrollments_v2_deleted_id
  ON public.enrollments_v2 (deleted, id);

CREATE INDEX IF NOT EXISTS idx_course_batches_v2_batch_no
  ON public.course_batches_v2 (batch_no DESC);

COMMIT;

/*
-- ============================================================================
-- ROLLBACK PROCEDURE (if ever needed)
-- ============================================================================
-- BEGIN;
-- DROP INDEX IF EXISTS public.idx_email_jobs_m2_order_status;
-- DROP INDEX IF EXISTS public.idx_email_inbox_messages_active_unread;
-- DROP INDEX IF EXISTS public.idx_certificates_deleted_created;
-- DROP INDEX IF EXISTS public.idx_orders_v2_deleted_created;
-- DROP INDEX IF EXISTS public.idx_enrollments_v2_deleted_id;
-- DROP INDEX IF EXISTS public.idx_course_batches_v2_batch_no;
-- ALTER TABLE public.email_inbox_sync_state DROP COLUMN IF EXISTS uid_validity;
-- COMMIT;
*/
