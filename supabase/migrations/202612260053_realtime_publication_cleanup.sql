-- Migration 053: Trim Unused Tables from supabase_realtime Publication
--
-- Audit Basis (verified against full repository + live pg_publication_tables on 2026-12-26):
--   Active Realtime subscribers in application code:
--     - public.orders_v2  (components/Navbar.tsx — user-scoped payment/order updates)  -> KEPT
--     - public.messages   (components/Navbar.tsx, app/dashboard/page.tsx, app/company/contact/page.tsx) -> KEPT
--   Tables in supabase_realtime with ZERO subscribers anywhere in the application:
--     - public.course_batches_v2
--     - public.enrollments_v2
--     - public.online_courses_v2
--     - public.syllabi_v2
--
-- Removing unused tables stops PostgreSQL logical replication from decoding and emitting
-- unnecessary WAL changes through realtime.list_changes while keeping all live features intact.
--
-- Rollback: supabase/rollback/202612260053_realtime_publication_cleanup.sql

BEGIN;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'course_batches_v2',
    'enrollments_v2',
    'online_courses_v2',
    'syllabi_v2'
  ] LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

COMMIT;
