BEGIN;

-- ============================================================================
-- Migration 049:
-- 1. Full Registrar management of Priya Mam commission records & notes
--    (strictly isolated to public.desk_commissions — NEVER modifies or deletes
--     admissions, orders, payments, or accounting entries).
-- 2. Scoped, append-only, idempotent Admission Notes for Priya Mam
--    with explicit attribution ("Notes added by Priya Mam").
-- ============================================================================

-- 1A. Relax rigid amount=100 check on desk_commissions so authorized admins
--     can edit commission amounts safely (0..1,000,000), and add commission-only
--     notes, audit trail, and soft-delete columns.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.desk_commissions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* 'amount\s*=\s*100'
  LOOP
    EXECUTE format('ALTER TABLE public.desk_commissions DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.desk_commissions'::regclass
      AND conname = 'desk_commissions_amount_range_check'
  ) THEN
    ALTER TABLE public.desk_commissions
      ADD CONSTRAINT desk_commissions_amount_range_check
      CHECK (amount >= 0 AND amount <= 1000000);
  END IF;
END $$;

ALTER TABLE public.desk_commissions
  ADD COLUMN IF NOT EXISTS commission_notes text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by text,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by text,
  ADD COLUMN IF NOT EXISTS audit_log jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 1B. Extend desk_commission_status view additively (preserving all existing
--     columns and order) with confirmation flag, raw eligibility, notes, audit.
CREATE OR REPLACE VIEW public.desk_commission_status AS
SELECT
  c.admission,
  c.invoice,
  c.amount,
  c.settlement,
  c.paid_at,
  c.paid_by,
  e.full_name,
  b.course_name,
  b.batch_no,
  e.created_at AS booked_at,
  coalesce(o.updated_at, o.created_at) AS version,
  CASE
    WHEN c.deleted_at IS NOT NULL THEN 'deleted'
    WHEN c.settlement IS NOT NULL THEN 'paid'
    WHEN c.eligibility = 'declined'
      OR e.deleted IS DISTINCT FROM false
      OR o.deleted IS DISTINCT FROM false
      OR o.status IS NULL
      OR o.status = 'rejected'
      OR o.enrollment_id IS DISTINCT FROM c.admission
      OR o.leads_id IS NOT NULL
      OR o.order_type NOT IN ('Online Course', 'enrollment')
      OR b.id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.orders_v2 x
        WHERE x.enrollment_id = e.id AND NOT x.deleted AND x.id <> o.id
      )
      THEN 'excluded'
    WHEN c.eligibility = 'approved' AND e.is_confirmed THEN 'payable'
    ELSE 'pending'
  END AS eligibility_status,
  c.eligibility AS raw_eligibility,
  c.commission_notes,
  c.updated_at AS commission_updated_at,
  c.updated_by,
  coalesce(e.is_confirmed, false) AS admission_confirmed,
  c.deleted_at,
  c.audit_log
FROM public.desk_commissions c
JOIN public.enrollments_v2 e ON e.id = c.admission
JOIN public.orders_v2 o ON o.id = c.invoice
LEFT JOIN public.course_batches_v2 b ON b.id = e.batch_id;

REVOKE ALL ON public.desk_commission_status FROM PUBLIC, anon, authenticated, service_role;

-- 1C. Update desk_commission_summary(registrar boolean):
--     - Priya Mam (registrar=false): sees active pending/payable records only.
--     - Registrar (registrar=true): sees ALL non-deleted Priya Mam commission
--       records (pending, payable, paid, excluded/unconfirmed) plus notes & metadata.
CREATE OR REPLACE FUNCTION public.desk_commission_summary(registrar boolean)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'rate', 100,
    'eligible', count(*) FILTER (WHERE eligibility_status IN ('pending', 'payable', 'paid')),
    'pending', coalesce(sum(amount) FILTER (WHERE eligibility_status = 'pending'), 0),
    'payable', coalesce(sum(amount) FILTER (WHERE eligibility_status = 'payable'), 0),
    'rows', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'name', full_name,
          'course', coalesce(course_name, 'Online Course'),
          'batch', batch_no,
          'date', booked_at,
          'amount', amount,
          'status', eligibility_status
        ) || CASE
          WHEN registrar THEN jsonb_build_object(
            'id', admission,
            'invoice', invoice,
            'version', version,
            'paidAt', paid_at,
            'settlement', settlement,
            'actor', paid_by,
            'rawEligibility', raw_eligibility,
            'confirmed', admission_confirmed,
            'notes', commission_notes,
            'updatedAt', commission_updated_at,
            'updatedBy', updated_by,
            'auditCount', coalesce(jsonb_array_length(audit_log), 0)
          )
          ELSE '{}'::jsonb
        END
        ORDER BY booked_at DESC, admission
      ),
      '[]'::jsonb
    )
  ) || CASE
    WHEN registrar THEN jsonb_build_object(
      'paid', coalesce(sum(amount) FILTER (WHERE eligibility_status = 'paid'), 0),
      'excluded', count(*) FILTER (WHERE eligibility_status = 'excluded'),
      'totalRecords', count(*)
    )
    ELSE '{}'::jsonb
  END
  FROM public.desk_commission_status
  WHERE deleted_at IS NULL
    AND (
      eligibility_status IN ('pending', 'payable')
      OR (registrar AND eligibility_status IN ('paid', 'excluded'))
    );
$$;

REVOKE ALL ON FUNCTION public.desk_commission_summary(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.desk_commission_summary(boolean) TO service_role;

-- 1D. Admin-only commission editor: works regardless of whether admission is
--     confirmed or unconfirmed. Strictly scoped to public.desk_commissions.
CREATE OR REPLACE FUNCTION public.admin_update_desk_commission(
  p_admission uuid,
  p_amount integer DEFAULT NULL,
  p_eligibility text DEFAULT NULL,
  p_payment_action text DEFAULT 'keep',
  p_notes text DEFAULT NULL,
  p_clear_notes boolean DEFAULT false,
  p_actor text DEFAULT 'Registrar'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cur public.desk_commissions%ROWTYPE;
  next_amount integer;
  next_eligibility text;
  next_notes text;
  next_settlement uuid;
  next_paid_at timestamptz;
  next_paid_by text;
  clean_actor text := coalesce(nullif(btrim(p_actor), ''), 'Registrar');
  stamp timestamptz := clock_timestamp();
  audit_entry jsonb;
BEGIN
  IF p_admission IS NULL THEN
    RAISE EXCEPTION 'Commission record ID is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO cur
  FROM public.desk_commissions
  WHERE admission = p_admission
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Commission record not found.' USING ERRCODE = 'P0002';
  END IF;

  next_amount := coalesce(p_amount, cur.amount);
  IF next_amount < 0 OR next_amount > 1000000 THEN
    RAISE EXCEPTION 'Commission amount must be between NPR 0 and NPR 1,000,000.' USING ERRCODE = '22023';
  END IF;

  next_eligibility := coalesce(nullif(btrim(p_eligibility), ''), cur.eligibility);
  IF next_eligibility NOT IN ('pending', 'approved', 'declined') THEN
    RAISE EXCEPTION 'Eligibility must be pending, approved, or declined.' USING ERRCODE = '22023';
  END IF;

  IF p_payment_action IS NULL OR p_payment_action NOT IN ('keep', 'mark_paid', 'mark_unpaid') THEN
    RAISE EXCEPTION 'Invalid payment status action.' USING ERRCODE = '22023';
  END IF;

  IF p_clear_notes IS TRUE THEN
    next_notes := NULL;
  ELSIF p_notes IS NOT NULL THEN
    IF length(p_notes) > 4000 THEN
      RAISE EXCEPTION 'Commission note cannot exceed 4000 characters.' USING ERRCODE = '22023';
    END IF;
    next_notes := nullif(btrim(p_notes), '');
  ELSE
    next_notes := cur.commission_notes;
  END IF;

  next_settlement := cur.settlement;
  next_paid_at := cur.paid_at;
  next_paid_by := cur.paid_by;

  IF p_payment_action = 'mark_paid' AND cur.settlement IS NULL THEN
    next_settlement := gen_random_uuid();
    next_paid_at := stamp;
    next_paid_by := clean_actor;
  ELSIF p_payment_action = 'mark_unpaid' THEN
    next_settlement := NULL;
    next_paid_at := NULL;
    next_paid_by := NULL;
  END IF;

  audit_entry := jsonb_build_object(
    'at', stamp,
    'actor', clean_actor,
    'action', CASE WHEN p_clear_notes IS TRUE THEN 'delete_note' ELSE 'update' END,
    'before', jsonb_build_object(
      'amount', cur.amount,
      'eligibility', cur.eligibility,
      'paid', cur.settlement IS NOT NULL,
      'notes', cur.commission_notes
    ),
    'after', jsonb_build_object(
      'amount', next_amount,
      'eligibility', next_eligibility,
      'paid', next_settlement IS NOT NULL,
      'notes', next_notes
    )
  );

  UPDATE public.desk_commissions
  SET
    amount = next_amount,
    eligibility = next_eligibility,
    commission_notes = next_notes,
    settlement = next_settlement,
    paid_at = next_paid_at,
    paid_by = next_paid_by,
    updated_at = stamp,
    updated_by = clean_actor,
    audit_log = coalesce(audit_log, '[]'::jsonb) || jsonb_build_array(audit_entry)
  WHERE admission = p_admission;

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_admission,
    'amount', next_amount,
    'eligibility', next_eligibility,
    'paid', next_settlement IS NOT NULL,
    'notes', next_notes,
    'updatedAt', stamp
  );
END $$;

REVOKE ALL ON FUNCTION public.admin_update_desk_commission(uuid, integer, text, text, text, boolean, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_desk_commission(uuid, integer, text, text, text, boolean, text)
  TO service_role;

-- 1E. Admin-only commission soft-delete: removes ONLY Priya Mam's commission
--     record. NEVER deletes or modifies enrollments_v2, orders_v2, payments,
--     or gyanhub_accounting.
CREATE OR REPLACE FUNCTION public.admin_delete_desk_commission(
  p_admission uuid,
  p_reason text DEFAULT NULL,
  p_actor text DEFAULT 'Registrar'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cur public.desk_commissions%ROWTYPE;
  clean_actor text := coalesce(nullif(btrim(p_actor), ''), 'Registrar');
  clean_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  stamp timestamptz := clock_timestamp();
BEGIN
  IF p_admission IS NULL THEN
    RAISE EXCEPTION 'Commission record ID is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO cur
  FROM public.desk_commissions
  WHERE admission = p_admission
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Commission record not found or already deleted.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.desk_commissions
  SET
    deleted_at = stamp,
    deleted_by = clean_actor,
    updated_at = stamp,
    updated_by = clean_actor,
    audit_log = coalesce(audit_log, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'at', stamp,
        'actor', clean_actor,
        'action', 'delete_commission_record',
        'reason', clean_reason,
        'before', jsonb_build_object(
          'amount', cur.amount,
          'eligibility', cur.eligibility,
          'paid', cur.settlement IS NOT NULL,
          'notes', cur.commission_notes
        )
      )
    )
  WHERE admission = p_admission;

  RETURN jsonb_build_object('ok', true, 'id', p_admission, 'deletedAt', stamp);
END $$;

REVOKE ALL ON FUNCTION public.admin_delete_desk_commission(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_desk_commission(uuid, text, text)
  TO service_role;

-- ============================================================================
-- 2. Priya Mam Portal: Scoped, append-only, idempotent admission note writer.
--    Always attributes entries clearly with "Notes added by Priya Mam".
--    NEVER alters admission status, orders/payments, commissions, or accounting.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.append_priya_admission_note(
  p_kind text,
  p_admission uuid,
  p_target uuid,
  p_note text,
  p_request_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean_note text;
  formatted_entry text;
  previous_notes text;
  result text;
  digest_value bytea;
  stamp timestamptz := clock_timestamp();
  npt_stamp text;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('online', 'physical')
     OR p_admission IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Invalid admission note target.' USING ERRCODE = '22023';
  END IF;

  clean_note := btrim(regexp_replace(coalesce(p_note, ''), E'[\r\n\t]+', ' ', 'g'));
  clean_note := regexp_replace(clean_note, '\|\|', '/', 'g');
  clean_note := regexp_replace(clean_note, '[[:cntrl:]]', '', 'g');

  IF length(clean_note) < 1 OR length(clean_note) > 1500 THEN
    RAISE EXCEPTION 'Note must be between 1 and 1500 characters.' USING ERRCODE = '22023';
  END IF;

  IF NOT public.desk_plain_note(clean_note) THEN
    RAISE EXCEPTION 'Note cannot start with a reserved system audit marker.' USING ERRCODE = '22023';
  END IF;

  npt_stamp := to_char(stamp AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD HH12:MI AM') || ' NPT';
  formatted_entry := 'Notes added by Priya Mam (' || npt_stamp || '): ' || clean_note;

  -- Idempotency check using admission_requests so double-clicks/refreshes never duplicate.
  digest_value := sha256(
    convert_to(jsonb_build_array('priya_note', p_kind, p_admission, p_target, clean_note)::text, 'UTF8')
  );
  INSERT INTO public.admission_requests(request_id, fingerprint, created_at)
  VALUES (p_request_id, digest_value, stamp)
  ON CONFLICT DO NOTHING;

  IF NOT FOUND THEN
    IF EXISTS (
      SELECT 1 FROM public.admission_requests r
      WHERE r.request_id = p_request_id AND r.fingerprint = digest_value
    ) THEN
      -- Safe idempotent replay: return current persisted notes without appending again.
      IF p_target IS NOT NULL THEN
        SELECT coalesce(o.notes, '') INTO result
        FROM public.orders_v2 o
        WHERE o.id = p_target AND NOT o.deleted;
        RETURN coalesce(result, '');
      ELSIF p_kind = 'online' THEN
        SELECT coalesce(e.remarks, '') INTO result
        FROM public.enrollments_v2 e
        WHERE e.id = p_admission AND NOT e.deleted;
        RETURN coalesce(result, '');
      ELSE
        SELECT coalesce(p.remarks, '') INTO result
        FROM public.physical_leads p
        WHERE p.id = p_admission AND NOT p.deleted AND p.status <> 'cancelled';
        RETURN coalesce(result, '');
      END IF;
    END IF;
    RAISE EXCEPTION 'Conflicting duplicate note submission.' USING ERRCODE = '23505';
  END IF;

  IF p_target IS NOT NULL THEN
    SELECT o.notes INTO previous_notes
    FROM public.orders_v2 o
    WHERE o.id = p_target
      AND NOT o.deleted
      AND (
        (p_kind = 'online' AND o.enrollment_id = p_admission AND o.leads_id IS NULL
          AND o.order_type IN ('enrollment', 'Online Course'))
        OR
        (p_kind = 'physical' AND o.leads_id = p_admission AND o.enrollment_id IS NULL
          AND o.order_type = 'Physical Class')
      )
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active order unavailable for this admission.' USING ERRCODE = 'P0002';
    END IF;

    IF p_kind = 'online' THEN
      PERFORM 1 FROM public.enrollments_v2 e WHERE e.id = p_admission AND NOT e.deleted FOR SHARE;
    ELSE
      PERFORM 1 FROM public.physical_leads p WHERE p.id = p_admission AND NOT p.deleted AND p.status <> 'cancelled' FOR SHARE;
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Admission unavailable.' USING ERRCODE = 'P0002';
    END IF;

    result := concat_ws(E'\n', nullif(previous_notes, ''), formatted_entry);

    IF length(result) > 20000
       OR public.desk_audit_markers(result) IS DISTINCT FROM public.desk_audit_markers(previous_notes)
    THEN
      RAISE EXCEPTION 'Note history limit reached or audit history mismatch.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.orders_v2
    SET notes = result,
        updated_at = stamp
    WHERE id = p_target;

    RETURN result;
  END IF;

  -- Fallback when admission has no linked order yet (updates remarks only).
  IF p_kind = 'online' THEN
    SELECT e.remarks INTO previous_notes
    FROM public.enrollments_v2 e
    WHERE e.id = p_admission AND NOT e.deleted
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Enrollment unavailable.' USING ERRCODE = 'P0002';
    END IF;

    IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE enrollment_id = p_admission AND NOT deleted) THEN
      RAISE EXCEPTION 'Order now exists. Refresh first.' USING ERRCODE = '40001';
    END IF;
  ELSE
    SELECT p.remarks INTO previous_notes
    FROM public.physical_leads p
    WHERE p.id = p_admission AND NOT p.deleted AND p.status <> 'cancelled'
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Physical admission unavailable.' USING ERRCODE = 'P0002';
    END IF;

    IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE leads_id = p_admission AND NOT deleted) THEN
      RAISE EXCEPTION 'Order now exists. Refresh first.' USING ERRCODE = '40001';
    END IF;
  END IF;

  result := concat_ws(E'\n', nullif(previous_notes, ''), formatted_entry);

  IF length(result) > 20000
     OR public.desk_audit_markers(result) IS DISTINCT FROM public.desk_audit_markers(previous_notes)
  THEN
    RAISE EXCEPTION 'Note history limit reached or audit history mismatch.' USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'online' THEN
    UPDATE public.enrollments_v2 SET remarks = result WHERE id = p_admission;
  ELSE
    UPDATE public.physical_leads SET remarks = result WHERE id = p_admission;
  END IF;

  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.append_priya_admission_note(text, uuid, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_priya_admission_note(text, uuid, uuid, text, uuid)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
