-- Migration 051: Concurrent Performance Indexes (Zero Write-Lock Deployment)
-- Target: Supabase PostgreSQL (zuktarghyexwodqnnxlu)
--
-- IMPORTANT EXECUTION NOTE:
--   CREATE INDEX CONCURRENTLY MUST run OUTSIDE a BEGIN/COMMIT transaction block.
--   Execute statements individually (or via psql autocommit) in Supabase SQL Editor.
--   No existing indexes are dropped. Every index is validated against live pg_indexes
--   and read-only EXPLAIN plans collected on 2026-12-26.
--
-- Rollback: supabase/rollback/202612260051_performance_indexes_concurrent.sql

-- 1. Orders lookup by authenticated user_id (replaces Seq Scan on orders_v2)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_v2_user_active
  ON public.orders_v2 (user_id, created_at DESC)
  WHERE user_id IS NOT NULL AND deleted IS NOT TRUE;

-- 2. Orders lookup for unlinked guest orders by normalized email (94.1% of orders_v2 have user_id IS NULL)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_v2_guest_email_lower
  ON public.orders_v2 (lower(btrim(email)), created_at DESC)
  WHERE user_id IS NULL AND deleted IS NOT TRUE AND email IS NOT NULL;

-- 3. Orders lookup for PostgREST exact email equality filter (Navbar & Student Dashboard)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_v2_guest_email_exact
  ON public.orders_v2 (email, created_at DESC)
  WHERE user_id IS NULL AND deleted IS NOT TRUE AND email IS NOT NULL;

-- 4. Enrollments lookup for unlinked guest records by normalized email (97.2% of enrollments_v2 have user_id IS NULL)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_enrollments_v2_guest_email_lower
  ON public.enrollments_v2 (lower(btrim(email)), created_at DESC)
  WHERE user_id IS NULL AND deleted IS NOT TRUE AND email IS NOT NULL;

-- 5. Enrollments lookup by active batch_id (accelerates published_batch_enrollment_count & batch joins)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_enrollments_v2_batch_active
  ON public.enrollments_v2 (batch_id)
  WHERE deleted IS NOT TRUE;

-- 6. CRM leads updated_at partial index (accelerates 4-date OR window & enrolledToday stats)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_crm_leads_updated_active
  ON public.crm_leads (updated_at DESC, id DESC)
  WHERE deleted_at IS NULL;

-- 7. CRM leads last_contacted_at partial index (eliminates Sort on Priya Mam default listing & contactedToday stats)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_crm_leads_last_contacted_active
  ON public.crm_leads (last_contacted_at DESC NULLS LAST, id DESC)
  WHERE deleted_at IS NULL;

-- 8. Certificates active syllabus count index (replaces Seq Scan on certificates WHERE deleted = false AND syllabus_id = ANY(...) AND status = 'active')
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_certificates_active_syllabus
  ON public.certificates (syllabus_id)
  WHERE deleted IS FALSE AND status = 'active';

-- 9. Support messages lookup by user_id (Navbar, Contact ChatBox, Dashboard ChatWidget)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_messages_user_created
  ON public.messages (user_id, created_at DESC);

-- 10. Email due-job existence check index for pg_cron 2-minute dispatcher
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_email_jobs_queued_due
  ON public.email_jobs (next_attempt_at, scheduled_at)
  WHERE status = 'queued';
