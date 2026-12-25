BEGIN;

-- ============================================================================
-- Migration 050:
-- 1. Priya Mam Commission: directly editable Status (pending/payable/paid/excluded)
--    with explicit status_changed_by & status_changed_at audit columns.
--    Strictly isolated to public.desk_commissions (zero accounting/order/admission changes).
-- 2. Email Management Unread Alert Tracking: persistent read_at/read_by on
--    public.email_failures so all alert badges reflect unopened items only.
-- 3. Inbox Attachment Backfill Tracking: attachments_synced_at on
--    public.email_inbox_messages so previously-synced messages can safely
--    backfill missing attachments/inline images without creating duplicates.
-- ============================================================================

-- 1. Editable Status & Status Audit on desk_commissions
ALTER TABLE public.desk_commissions
  ADD COLUMN IF NOT EXISTS status_override text,
  ADD COLUMN IF NOT EXISTS status_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS status_changed_by text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.desk_commissions'::regclass
      AND conname = 'desk_commissions_status_override_check'
  ) THEN
    ALTER TABLE public.desk_commissions
      ADD CONSTRAINT desk_commissions_status_override_check
      CHECK (status_override IS NULL OR status_override IN ('pending', 'payable', 'paid', 'excluded'));
  END IF;
END $$;

-- Update desk_commission_status view (preserving exact order of existing 19 columns)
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
    WHEN c.status_override IS NOT NULL THEN c.status_override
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
  c.audit_log,
  c.status_override,
  c.status_changed_at,
  c.status_changed_by
FROM public.desk_commissions c
JOIN public.enrollments_v2 e ON e.id = c.admission
JOIN public.orders_v2 o ON o.id = c.invoice
LEFT JOIN public.course_batches_v2 b ON b.id = e.batch_id;

REVOKE ALL ON public.desk_commission_status FROM PUBLIC, anon, authenticated, service_role;

-- Update desk_commission_summary(registrar boolean) to include who changed status & when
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
            'statusChangedAt', status_changed_at,
            'statusChangedBy', status_changed_by,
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

-- Update admin_update_desk_commission with direct p_status support (pending/payable/paid/excluded)
-- while keeping backwards compatibility for callers omitting p_status.
CREATE OR REPLACE FUNCTION public.admin_update_desk_commission(
  p_admission uuid,
  p_amount integer DEFAULT NULL,
  p_eligibility text DEFAULT NULL,
  p_payment_action text DEFAULT 'keep',
  p_notes text DEFAULT NULL,
  p_clear_notes boolean DEFAULT false,
  p_actor text DEFAULT 'Registrar',
  p_status text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cur public.desk_commissions%ROWTYPE;
  prev_status text;
  next_amount integer;
  next_eligibility text;
  next_notes text;
  next_settlement uuid;
  next_paid_at timestamptz;
  next_paid_by text;
  next_status_override text;
  next_status_changed_at timestamptz;
  next_status_changed_by text;
  clean_actor text := coalesce(nullif(btrim(p_actor), ''), 'Registrar');
  clean_status text := lower(nullif(btrim(coalesce(p_status, '')), ''));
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

  SELECT eligibility_status INTO prev_status
  FROM public.desk_commission_status
  WHERE admission = p_admission;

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

  IF clean_status IS NOT NULL AND clean_status NOT IN ('pending', 'payable', 'paid', 'excluded') THEN
    RAISE EXCEPTION 'Status must be pending, payable, paid, or excluded.' USING ERRCODE = '22023';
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
  next_status_override := cur.status_override;
  next_status_changed_at := cur.status_changed_at;
  next_status_changed_by := cur.status_changed_by;

  IF clean_status IS NOT NULL THEN
    next_status_override := clean_status;
    IF clean_status = 'paid' THEN
      next_eligibility := 'approved';
      IF next_settlement IS NULL THEN
        next_settlement := gen_random_uuid();
        next_paid_at := stamp;
        next_paid_by := clean_actor;
      END IF;
    ELSIF clean_status = 'payable' THEN
      next_eligibility := 'approved';
      next_settlement := NULL;
      next_paid_at := NULL;
      next_paid_by := NULL;
    ELSIF clean_status = 'pending' THEN
      next_eligibility := 'pending';
      next_settlement := NULL;
      next_paid_at := NULL;
      next_paid_by := NULL;
    ELSIF clean_status = 'excluded' THEN
      next_eligibility := 'declined';
      next_settlement := NULL;
      next_paid_at := NULL;
      next_paid_by := NULL;
    END IF;
    IF clean_status IS DISTINCT FROM prev_status THEN
      next_status_changed_at := stamp;
      next_status_changed_by := clean_actor;
    END IF;
  ELSE
    IF p_payment_action = 'mark_paid' AND cur.settlement IS NULL THEN
      next_settlement := gen_random_uuid();
      next_paid_at := stamp;
      next_paid_by := clean_actor;
      next_status_override := 'paid';
      next_status_changed_at := stamp;
      next_status_changed_by := clean_actor;
    ELSIF p_payment_action = 'mark_unpaid' THEN
      next_settlement := NULL;
      next_paid_at := NULL;
      next_paid_by := NULL;
      IF next_status_override = 'paid' THEN
        next_status_override := NULL;
      END IF;
      next_status_changed_at := stamp;
      next_status_changed_by := clean_actor;
    END IF;
  END IF;

  audit_entry := jsonb_build_object(
    'at', stamp,
    'actor', clean_actor,
    'action', CASE WHEN p_clear_notes IS TRUE THEN 'delete_note' ELSE 'update' END,
    'before', jsonb_build_object(
      'status', prev_status,
      'amount', cur.amount,
      'eligibility', cur.eligibility,
      'paid', cur.settlement IS NOT NULL,
      'notes', cur.commission_notes
    ),
    'after', jsonb_build_object(
      'status', coalesce(clean_status, next_status_override, prev_status),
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
    status_override = next_status_override,
    status_changed_at = next_status_changed_at,
    status_changed_by = next_status_changed_by,
    updated_at = stamp,
    updated_by = clean_actor,
    audit_log = coalesce(audit_log, '[]'::jsonb) || jsonb_build_array(audit_entry)
  WHERE admission = p_admission;

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_admission,
    'status', coalesce(clean_status, next_status_override, prev_status),
    'amount', next_amount,
    'eligibility', next_eligibility,
    'paid', next_settlement IS NOT NULL,
    'notes', next_notes,
    'statusChangedAt', next_status_changed_at,
    'statusChangedBy', next_status_changed_by,
    'updatedAt', stamp,
    'updatedBy', clean_actor
  );
END $$;

REVOKE ALL ON FUNCTION public.admin_update_desk_commission(uuid, integer, text, text, text, boolean, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_desk_commission(uuid, integer, text, text, text, boolean, text, text)
  TO service_role;

-- 2. Persistent read state for Email Failures (Item 3: Unread-only alert badges)
ALTER TABLE public.email_failures
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS read_by text;

CREATE INDEX IF NOT EXISTS idx_email_failures_unread
  ON public.email_failures (created_at DESC)
  WHERE resolved_at IS NULL AND read_at IS NULL;

-- 3. Attachment sync tracking for already-synced Inbox messages (Item 4)
ALTER TABLE public.email_inbox_messages
  ADD COLUMN IF NOT EXISTS attachments_synced_at timestamptz;

NOTIFY pgrst, 'reload schema';

COMMIT;
