-- Rollback for Migration 052: Restores prior definitions of is_verified_email(),
-- owns_learning_record(), student_learning_batches(), dispatch_due_email_jobs_if_any(),
-- and dispatch_inbox_sync_10m(), and drops crm_desk_stats_052() + current_verified_email().

BEGIN;

DROP FUNCTION IF EXISTS public.crm_desk_stats_052(
  timestamptz, date, integer[], text, text, text, boolean, text, integer[], integer
);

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
    auth.uid() IS NOT NULL
    AND lower(btrim(candidate_email)) NOT IN (
      '',
      'unknown@gmail.com',
      'student@example.com'
    )
    AND EXISTS (
      SELECT 1
      FROM auth.users u
      WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
      AND lower(btrim(u.email)) = lower(btrim(candidate_email))
    ),
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.is_verified_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified_email(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.owns_learning_record(owner_id uuid, record_email text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    auth.uid() IS NOT NULL
    AND (owner_id = auth.uid() OR (owner_id IS NULL AND public.is_verified_email(record_email))),
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.owns_learning_record(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_learning_record(uuid, text) TO authenticated;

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
  SELECT DISTINCT b.id, b.syllabus_id, b.batch_no, b.start_datetime::timestamptz, b.timing::text,
    CASE WHEN e.is_confirmed AND payment.full_payment THEN b.google_classroom_link END,
    CASE WHEN e.is_confirmed AND payment.full_payment THEN b.whatsapp_group_link END
  FROM public.enrollments_v2 e
  JOIN public.course_batches_v2 b ON b.id = e.batch_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(
      bool_and(COALESCE(o.remaining_amount <= 0 AND o.pending_amount = 0 AND lower(o.status) IN ('confirmed', 'verified'), FALSE)),
      FALSE
    ) AS full_payment
    FROM public.orders_v2 o
    WHERE o.enrollment_id = e.id AND o.deleted IS NOT TRUE
  ) payment
  WHERE e.deleted IS NOT TRUE AND public.owns_learning_record(e.user_id, e.email);
$$;

REVOKE ALL ON FUNCTION public.student_learning_batches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_learning_batches() TO authenticated;

DROP FUNCTION IF EXISTS public.current_verified_email();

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
  SELECT global_enabled INTO v_global_enabled FROM public.email_settings WHERE id = 1;
  IF v_global_enabled IS NOT TRUE THEN RETURN false; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.email_jobs
    WHERE status = 'queued' AND scheduled_at <= now() AND next_attempt_at <= now()
    LIMIT 1
  ) INTO v_has_due;
  IF v_has_due IS NOT TRUE THEN RETURN false; END IF;
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'email_sweep_secret' LIMIT 1;
  IF v_secret IS NULL OR length(trim(v_secret)) < 16 THEN RETURN false; END IF;
  PERFORM net.http_post(
    url := 'https://www.gyanhub.com.np/api/email/sweep',
    headers := jsonb_build_object('Authorization', 'Bearer ' || trim(v_secret), 'Content-Type', 'application/json'),
    body := '{"source":"supabase_pg_cron"}'::jsonb,
    timeout_milliseconds := 45000
  );
  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.dispatch_due_email_jobs_if_any() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_due_email_jobs_if_any() TO service_role;

CREATE OR REPLACE FUNCTION public.dispatch_inbox_sync_10m()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_secret text;
BEGIN
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'email_sweep_secret' LIMIT 1;
  IF v_secret IS NULL OR length(trim(v_secret)) < 16 THEN RETURN false; END IF;
  PERFORM net.http_post(
    url := 'https://www.gyanhub.com.np/api/email/inbox-sync',
    headers := jsonb_build_object('Authorization', 'Bearer ' || trim(v_secret), 'Content-Type', 'application/json'),
    body := '{"source":"supabase_pg_cron_10m"}'::jsonb,
    timeout_milliseconds := 30000
  );
  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.dispatch_inbox_sync_10m() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_inbox_sync_10m() TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
