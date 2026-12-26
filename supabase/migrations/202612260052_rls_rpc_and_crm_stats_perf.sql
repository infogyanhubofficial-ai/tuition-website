-- Migration 052: RLS Verified-Email InitPlan Helper, Fast student_learning_batches(),
--                Single-Pass CRM Desk Stats RPC, and Advisory-Locked Email Cron Dispatchers
--
-- Safety & Security Guarantees:
--   - Strictly additive / body optimization only; zero schema drops, zero RLS weakening.
--   - Preserves verified-email ownership (requires auth.users.email_confirmed_at IS NOT NULL
--     and blocks empty/placeholder addresses; never trusts unverified JWT email).
--   - Sensitive staff RPCs remain strictly service_role-only (REVOKE FROM PUBLIC, anon, authenticated).
--   - Preserves all existing financial, admission, payment, and email automation rules.
--
-- Rollback: supabase/rollback/202612260052_rls_rpc_and_crm_stats_perf.sql

BEGIN;

-- ============================================================================
-- 1. Statement-level InitPlan helper for verified caller email
--    Takes 0 arguments so PostgreSQL evaluates (SELECT public.current_verified_email())
--    ONCE per query instead of 1,525+ times per orders_v2 / enrollments_v2 scan.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_verified_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN NULL
    ELSE (
      SELECT lower(btrim(u.email))
      FROM auth.users u
      WHERE u.id = auth.uid()
        AND u.email_confirmed_at IS NOT NULL
        AND lower(btrim(u.email)) NOT IN ('', 'unknown@gmail.com', 'student@example.com')
      LIMIT 1
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.current_verified_email()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_verified_email()
  TO authenticated, service_role;

-- ============================================================================
-- 2. Optimize is_verified_email() & owns_learning_record() using InitPlan
--    100% identical security semantics; eliminates per-row auth.users lookups.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_verified_email(
  candidate_email text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    candidate_email IS NOT NULL
    AND lower(btrim(candidate_email)) NOT IN ('', 'unknown@gmail.com', 'student@example.com')
    AND lower(btrim(candidate_email)) = (SELECT public.current_verified_email()),
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.is_verified_email(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified_email(text)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.owns_learning_record(
  owner_id uuid,
  record_email text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT auth.uid()) IS NOT NULL
    AND (
      owner_id = (SELECT auth.uid())
      OR (
        owner_id IS NULL
        AND record_email IS NOT NULL
        AND lower(btrim(record_email)) = (SELECT public.current_verified_email())
      )
    ),
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.owns_learning_record(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_learning_record(uuid, text)
  TO authenticated;

-- ============================================================================
-- 3. Optimize student_learning_batches() (historically ~610 ms avg)
--    Precomputes caller uid + verified email once and enables partial index scans
--    on enrollments_v2 and orders_v2. Identical output columns and payment gating.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.student_learning_batches()
RETURNS TABLE(
  id uuid,
  syllabus_id integer,
  batch_no integer,
  start_datetime timestamptz,
  timing text,
  google_classroom_link text,
  whatsapp_group_link text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH caller AS (
    SELECT
      auth.uid() AS uid,
      public.current_verified_email() AS verified_email
  ),
  my_enrollments AS (
    SELECT e.id, e.batch_id, e.is_confirmed
    FROM public.enrollments_v2 e
    CROSS JOIN caller c
    WHERE c.uid IS NOT NULL
      AND e.deleted IS NOT TRUE
      AND e.user_id = c.uid
    UNION ALL
    SELECT e.id, e.batch_id, e.is_confirmed
    FROM public.enrollments_v2 e
    CROSS JOIN caller c
    WHERE c.uid IS NOT NULL
      AND c.verified_email IS NOT NULL
      AND e.deleted IS NOT TRUE
      AND e.user_id IS NULL
      AND lower(btrim(e.email)) = c.verified_email
  )
  SELECT DISTINCT
    b.id,
    b.syllabus_id,
    b.batch_no,
    b.start_datetime::timestamptz,
    b.timing::text,
    CASE WHEN e.is_confirmed AND payment.full_payment THEN b.google_classroom_link END,
    CASE WHEN e.is_confirmed AND payment.full_payment THEN b.whatsapp_group_link END
  FROM my_enrollments e
  JOIN public.course_batches_v2 b ON b.id = e.batch_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(
      bool_and(
        COALESCE(
          o.remaining_amount <= 0
          AND o.pending_amount = 0
          AND lower(o.status) IN ('confirmed', 'verified'),
          FALSE
        )
      ),
      FALSE
    ) AS full_payment
    FROM public.orders_v2 o
    WHERE o.enrollment_id = e.id
      AND o.deleted IS NOT TRUE
  ) payment;
$$;

REVOKE ALL ON FUNCTION public.student_learning_batches()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_learning_batches()
  TO authenticated;

-- ============================================================================
-- 4. Single-pass CRM Desk KPI Stats RPC (replaces 6 parallel HEAD + 6 cutoff queries)
--    Strictly service_role-only (invoked by /api/admissions/crm-stats after PIN session check).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.crm_desk_stats_052(
  p_start_today timestamptz,
  p_today date,
  p_course_ids integer[] DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_mode text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_show_paid boolean DEFAULT false,
  p_search text DEFAULT NULL,
  p_search_course_ids integer[] DEFAULT NULL,
  p_limit_window integer DEFAULT 2000
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH windowed AS (
    SELECT
      l.id,
      l.course_id,
      l.interested_course_ids,
      l.priority,
      l.learning_mode,
      l.lead_status,
      l.payment_status,
      l.name,
      l.phone_number,
      l.last_contacted_at,
      l.follow_up_date,
      l.updated_at
    FROM public.crm_leads l
    WHERE l.deleted_at IS NULL
      AND (p_show_paid IS TRUE OR l.payment_status IS NULL OR l.payment_status <> 'paid')
    ORDER BY l.effective_import_at DESC, l.id DESC
    LIMIT CASE WHEN p_limit_window IS NOT NULL AND p_limit_window > 0 THEN p_limit_window ELSE NULL END
  ),
  filtered AS (
    SELECT w.*
    FROM windowed w
    WHERE (
      p_course_ids IS NULL
      OR cardinality(p_course_ids) = 0
      OR w.course_id = ANY(p_course_ids)
      OR (w.interested_course_ids IS NOT NULL AND w.interested_course_ids && p_course_ids)
    )
    AND (p_priority IS NULL OR w.priority = p_priority)
    AND (p_mode IS NULL OR w.learning_mode = p_mode)
    AND (p_status IS NULL OR w.lead_status = p_status)
    AND (
      p_search IS NULL
      OR btrim(p_search) = ''
      OR w.name ILIKE '%' || p_search || '%'
      OR w.phone_number ILIKE '%' || p_search || '%'
      OR (
        p_search_course_ids IS NOT NULL
        AND cardinality(p_search_course_ids) > 0
        AND w.course_id = ANY(p_search_course_ids)
      )
    )
  )
  SELECT jsonb_build_object(
    'newLeads', count(*) FILTER (WHERE lead_status = 'new'),
    'contactedToday', count(*) FILTER (WHERE last_contacted_at >= p_start_today),
    'followupsToday', count(*) FILTER (WHERE follow_up_date = p_today),
    'overdue', count(*) FILTER (WHERE follow_up_date < p_today),
    'enrolledToday', count(*) FILTER (WHERE lead_status = 'enrolled' AND updated_at >= p_start_today),
    'highPriority', count(*) FILTER (WHERE priority = 'high')
  )
  FROM filtered;
$$;

REVOKE ALL ON FUNCTION public.crm_desk_stats_052(
  timestamptz, date, integer[], text, text, text, boolean, text, integer[], integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_desk_stats_052(
  timestamptz, date, integer[], text, text, text, boolean, text, integer[], integer
) TO service_role;

-- ============================================================================
-- 5. Advisory-locked Email Cron Dispatchers (prevent overlapping pg_net calls)
-- ============================================================================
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
  -- Non-blocking lock ensures overlapping cron ticks never fire duplicate worker requests
  IF NOT pg_try_advisory_xact_lock(78044001) THEN
    RETURN false;
  END IF;

  SELECT global_enabled
    INTO v_global_enabled
    FROM public.email_settings
   WHERE id = 1;

  IF v_global_enabled IS NOT TRUE THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.email_jobs
     WHERE status = 'queued'
       AND next_attempt_at <= now()
       AND scheduled_at <= now()
     LIMIT 1
  ) INTO v_has_due;

  IF v_has_due IS NOT TRUE THEN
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
    url := 'https://www.gyanhub.com.np/api/email/sweep',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || trim(v_secret),
      'Content-Type', 'application/json'
    ),
    body := '{"source":"supabase_pg_cron"}'::jsonb,
    timeout_milliseconds := 45000
  );

  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.dispatch_due_email_jobs_if_any()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_due_email_jobs_if_any()
  TO service_role;

CREATE OR REPLACE FUNCTION public.dispatch_inbox_sync_10m()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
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
$fn$;

REVOKE ALL ON FUNCTION public.dispatch_inbox_sync_10m()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_inbox_sync_10m()
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
