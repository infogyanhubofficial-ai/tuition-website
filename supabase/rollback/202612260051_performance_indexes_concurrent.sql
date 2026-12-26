-- Rollback for Migration 051: Concurrent Performance Indexes
-- Run outside a BEGIN/COMMIT transaction block.

DROP INDEX CONCURRENTLY IF EXISTS public.idx_email_jobs_queued_due;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_messages_user_created;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_certificates_active_syllabus;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_crm_leads_last_contacted_active;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_crm_leads_updated_active;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_enrollments_v2_batch_active;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_enrollments_v2_guest_email_lower;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_orders_v2_guest_email_exact;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_orders_v2_guest_email_lower;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_orders_v2_user_active;
