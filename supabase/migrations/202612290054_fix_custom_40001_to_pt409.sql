-- =============================================================================
-- Migration 054: Replace custom SQLSTATE '40001' with 'PT409' across all 15
-- optimistic-concurrency / stale-state PL/pgSQL RPC functions.
--
-- Root Cause Addressed:
--   PostgreSQL reserves SQLSTATE 40001 for engine-level serialization_failure.
--   PostgREST 14.5 (via Haskell hasql-transaction) automatically retries any
--   transaction returning SQLSTATE 40001 indefinitely. Raising 40001 from custom
--   optimistic-concurrency business checks (e.g., "Confirmation changed. Refresh
--   first.") trapped a single stale call in a 68,073-error / 19-hour infinite
--   retry storm on Dec 28-29, 2026.
--
-- Fix:
--   Replace ONLY custom USING ERRCODE = '40001' with USING ERRCODE = 'PT409'.
--   PostgREST maps PT409 directly to HTTP 409 Conflict with ZERO automatic retry,
--   preserving 100% of optimistic concurrency, row locking, atomicity,
--   SECURITY DEFINER, search_path = '', ownership, and exact GRANT/REVOKE ACLs.
--   Genuine PostgreSQL engine serialization failures (if any ever occur) remain
--   completely unaffected.
--
-- Export Baseline: 2026-12-29 13:32:09+05:45 NPT (exact live pg_get_functiondef)
-- Rollback Script: supabase/rollback/202612290054_fix_custom_40001_to_pt409.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Function: public.append_desk_plain_note(kind text, admission uuid, target uuid, addition text)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 2 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.append_desk_plain_note(kind text, admission uuid, target uuid, addition text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    result text;
    previous_notes text;
BEGIN
    addition := btrim(addition);

    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR NOT public.desk_validate_plain_note(addition)
       OR position('||' in addition) > 0
       OR addition ~ E'[\r\n]'
    THEN
        RAISE EXCEPTION 'Invalid ordinary note'
            USING ERRCODE = '22023';
    END IF;

    IF target IS NOT NULL THEN

        SELECT o.notes INTO previous_notes
        FROM public.orders_v2 o
        WHERE o.id = target
          AND NOT o.deleted
          AND (
              (
                  kind = 'online'
                  AND o.enrollment_id = admission
                  AND o.leads_id IS NULL
                  AND o.order_type IN (
                      'enrollment', 'Online Course'
                  )
              )
              OR
              (
                  kind = 'physical'
                  AND o.leads_id = admission
                  AND o.enrollment_id IS NULL
                  AND o.order_type = 'Physical Class'
              )
          )
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Order unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        IF kind = 'online' THEN

            PERFORM 1
            FROM public.enrollments_v2 e
            WHERE e.id = admission
              AND NOT e.deleted
            FOR UPDATE;

        ELSE

            PERFORM 1
            FROM public.physical_leads p
            WHERE p.id = admission
              AND NOT p.deleted
              AND p.status <> 'cancelled'
            FOR UPDATE;

        END IF;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Admission unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        IF (
            SELECT count(*)
            FROM public.orders_v2
            WHERE NOT deleted
              AND (
                  (kind = 'online' AND enrollment_id = admission)
                  OR
                  (kind = 'physical' AND leads_id = admission)
              )
        ) <> 1 THEN
            RAISE EXCEPTION 'Duplicate active orders require review'
                USING ERRCODE = '22023';
        END IF;

        result := concat_ws(
            ' || ',
            nullif(previous_notes, ''),
            addition
        );

        IF length(result) > 20000
           OR public.desk_audit_markers(result)
              IS DISTINCT FROM
              public.desk_audit_markers(previous_notes)
        THEN
            RAISE EXCEPTION 'Invalid note history'
                USING ERRCODE = '22023';
        END IF;

        UPDATE public.orders_v2
        SET notes = result,
            updated_at = clock_timestamp()
        WHERE id = target;

        RETURN result;

    END IF;

    IF kind = 'online' THEN

        SELECT e.remarks INTO previous_notes
        FROM public.enrollments_v2 e
        WHERE e.id = admission
          AND NOT e.deleted
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Enrollment unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.orders_v2
            WHERE enrollment_id = admission
              AND NOT deleted
        ) THEN
            RAISE EXCEPTION 'Order now exists. Refresh first.'
                USING ERRCODE = 'PT409';
        END IF;

    ELSE

        SELECT p.remarks INTO previous_notes
        FROM public.physical_leads p
        WHERE p.id = admission
          AND NOT p.deleted
          AND p.status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Physical booking unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.orders_v2
            WHERE leads_id = admission
              AND NOT deleted
        ) THEN
            RAISE EXCEPTION 'Order now exists. Refresh first.'
                USING ERRCODE = 'PT409';
        END IF;

    END IF;

    result := concat_ws(
        ' || ',
        nullif(previous_notes, ''),
        addition
    );

    IF length(result) > 20000
       OR public.desk_audit_markers(result)
          IS DISTINCT FROM
          public.desk_audit_markers(previous_notes)
    THEN
        RAISE EXCEPTION 'Invalid note history'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        UPDATE public.enrollments_v2
        SET remarks = result
        WHERE id = admission;

    ELSE

        UPDATE public.physical_leads
        SET remarks = result
        WHERE id = admission;

    END IF;

    RETURN result;
END;
$function$;

ALTER FUNCTION public.append_desk_plain_note(kind text, admission uuid, target uuid, addition text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.append_desk_plain_note(kind text, admission uuid, target uuid, addition text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.append_desk_plain_note(kind text, admission uuid, target uuid, addition text) TO service_role;

-- -----------------------------------------------------------------------------
-- Function: public.append_priya_admission_note(p_kind text, p_admission uuid, p_target uuid, p_note text, p_request_id uuid)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 2 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.append_priya_admission_note(p_kind text, p_admission uuid, p_target uuid, p_note text, p_request_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

                                                                                                                                                                                                                                                                                                                                                                                                                                  IF p_kind = 'online' THEN
                                                                                                                                                                                                                                                                                                                                                                                                                                      SELECT e.remarks INTO previous_notes
                                                                                                                                                                                                                                                                                                                                                                                                                                          FROM public.enrollments_v2 e
                                                                                                                                                                                                                                                                                                                                                                                                                                              WHERE e.id = p_admission AND NOT e.deleted
                                                                                                                                                                                                                                                                                                                                                                                                                                                  FOR UPDATE;

                                                                                                                                                                                                                                                                                                                                                                                                                                                      IF NOT FOUND THEN
                                                                                                                                                                                                                                                                                                                                                                                                                                                            RAISE EXCEPTION 'Enrollment unavailable.' USING ERRCODE = 'P0002';
                                                                                                                                                                                                                                                                                                                                                                                                                                                                END IF;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                    IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE enrollment_id = p_admission AND NOT deleted) THEN
                                                                                                                                                                                                                                                                                                                                                                                                                                                                          RAISE EXCEPTION 'Order now exists. Refresh first.' USING ERRCODE = 'PT409';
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
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        RAISE EXCEPTION 'Order now exists. Refresh first.' USING ERRCODE = 'PT409';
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
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               END $function$;

ALTER FUNCTION public.append_priya_admission_note(p_kind text, p_admission uuid, p_target uuid, p_note text, p_request_id uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.append_priya_admission_note(p_kind text, p_admission uuid, p_target uuid, p_note text, p_request_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.append_priya_admission_note(p_kind text, p_admission uuid, p_target uuid, p_note text, p_request_id uuid) TO service_role;

-- -----------------------------------------------------------------------------
-- Function: public.archive_desk_record(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 4 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_desk_record(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  o public.orders_v2%ROWTYPE;
  parent_id uuid;
  parent_kind text;
  active_count bigint;
BEGIN
  IF kind IS NULL OR kind NOT IN ('online', 'physical', 'order')
     OR (kind = 'order' AND (admission IS NOT NULL OR target IS NULL OR reviewed_at IS NULL))
     OR (kind <> 'order' AND admission IS NULL)
     OR (target IS NOT NULL AND reviewed_at IS NULL)
     OR (target IS NULL AND reviewed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Invalid archive request' USING ERRCODE = '22023';
  END IF;

  -- Support archiving an active booking that has no active linked invoice
  IF target IS NULL THEN
    IF kind = 'online' THEN
      PERFORM id FROM public.enrollments_v2 WHERE id = admission AND deleted = false FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE enrollment_id = admission AND deleted = false) THEN
        RAISE EXCEPTION 'Active invoice exists for this booking; refresh before archiving' USING ERRCODE = 'PT409';
      END IF;
      IF EXISTS (SELECT 1 FROM public.desk_commissions dc WHERE dc.admission = archive_desk_record.admission AND dc.settlement IS NOT NULL) THEN
        RAISE EXCEPTION 'Cannot archive an invoice with settled commission' USING ERRCODE = '22023';
      END IF;
      UPDATE public.enrollments_v2 SET deleted = true WHERE id = admission;
      RETURN true;
    ELSE
      PERFORM id FROM public.physical_leads WHERE id = admission AND deleted = false FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM public.orders_v2 WHERE leads_id = admission AND deleted = false) THEN
        RAISE EXCEPTION 'Active invoice exists for this booking; refresh before archiving' USING ERRCODE = 'PT409';
      END IF;
      UPDATE public.physical_leads SET deleted = true WHERE id = admission;
      RETURN true;
    END IF;
  END IF;

  SELECT * INTO o FROM public.orders_v2 WHERE id = target AND deleted = false FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Already archived or not found' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(o.updated_at, o.created_at) IS DISTINCT FROM reviewed_at THEN
    RAISE EXCEPTION 'Record changed since last refresh' USING ERRCODE = 'PT409';
  END IF;

  -- Distinct, specific pending-state diagnostics
  IF EXISTS (SELECT 1 FROM public.desk_review_events WHERE invoice = target AND resolution IS NULL) THEN
    RAISE EXCEPTION 'Open moderation request must be resolved first' USING ERRCODE = '22023';
  END IF;
  IF public.desk_has_pending_request(o.notes) THEN
    RAISE EXCEPTION 'Legacy pending note request must be resolved first' USING ERRCODE = '22023';
  END IF;
  IF coalesce(o.pending_amount, 0) <> 0 THEN
    RAISE EXCEPTION 'Pending payment requires review before archiving' USING ERRCODE = '22023';
  END IF;

  IF coalesce(o.paid_amount, 0) > 0 THEN
    RAISE EXCEPTION 'Cannot archive a paid invoice; reconcile verified payment first' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.desk_commissions WHERE invoice = target AND settlement IS NOT NULL) THEN
    RAISE EXCEPTION 'Cannot archive an invoice with settled commission' USING ERRCODE = '22023';
  END IF;

  IF o.enrollment_id IS NOT NULL AND o.leads_id IS NULL AND o.order_type IN ('enrollment', 'Online Course') THEN
    parent_id := o.enrollment_id; parent_kind := 'online';
  ELSIF o.leads_id IS NOT NULL AND o.enrollment_id IS NULL AND o.order_type = 'Physical Class' THEN
    parent_id := o.leads_id; parent_kind := 'physical';
  ELSIF o.enrollment_id IS NULL AND o.leads_id IS NULL AND kind = 'order' THEN
    UPDATE public.orders_v2 SET deleted = true, updated_at = clock_timestamp() WHERE id = target;
    RETURN true;
  ELSE
    RAISE EXCEPTION 'Invalid invoice linkage' USING ERRCODE = '22023';
  END IF;

  IF kind <> 'order' AND (kind IS DISTINCT FROM parent_kind OR admission IS DISTINCT FROM parent_id) THEN
    RAISE EXCEPTION 'Booking linkage changed' USING ERRCODE = 'PT409';
  END IF;

  IF parent_kind = 'online' THEN
    PERFORM id FROM public.enrollments_v2 WHERE id = parent_id AND deleted = false FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active booking not found' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_count FROM public.orders_v2 WHERE enrollment_id = parent_id AND deleted = false;
    IF active_count <> 1 THEN
      RAISE EXCEPTION 'Multiple active invoices require reconciliation before archiving' USING ERRCODE = '22023';
    END IF;
    UPDATE public.enrollments_v2 SET deleted = true WHERE id = parent_id;
  ELSE
    PERFORM id FROM public.physical_leads WHERE id = parent_id AND deleted = false FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active booking not found' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_count FROM public.orders_v2 WHERE leads_id = parent_id AND deleted = false;
    IF active_count <> 1 THEN
      RAISE EXCEPTION 'Multiple active invoices require reconciliation before archiving' USING ERRCODE = '22023';
    END IF;
    UPDATE public.physical_leads SET deleted = true WHERE id = parent_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.orders_v2 WHERE id = target AND deleted = true) THEN
    RAISE EXCEPTION 'Linked archive failed' USING ERRCODE = '22023';
  END IF;
  RETURN true;
END;
$function$;

ALTER FUNCTION public.archive_desk_record(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.archive_desk_record(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.archive_desk_record(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone) TO service_role;

-- -----------------------------------------------------------------------------
-- Function: public.legacy_confirm_desk_admission(target uuid, reviewed_at timestamp with time zone)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres}
-- Replaced 1 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.legacy_confirm_desk_admission(target uuid, reviewed_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
BEGIN
    SELECT *
    INTO o
    FROM public.orders_v2
    WHERE id = target
      AND deleted = false
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF reviewed_at IS NULL
       OR reviewed_at IS DISTINCT FROM
          COALESCE(o.updated_at, o.created_at)
    THEN
        RAISE EXCEPTION 'Order changed. Refresh first.'
            USING ERRCODE = 'PT409';
    END IF;

    IF o.pending_amount IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Review pending payment first'
            USING ERRCODE = '22023';
    END IF;

    IF o.status IS NULL OR o.status = 'rejected' THEN
        RAISE EXCEPTION 'Order requires separate review'
            USING ERRCODE = '22023';
    END IF;

    IF o.paid_amount IS NULL
       OR o.locked_price IS NULL
       OR o.paid_amount < 0
       OR o.locked_price < 0
       OR o.paid_amount > o.locked_price
    THEN
        RAISE EXCEPTION 'Invalid financial state'
            USING ERRCODE = '22023';
    END IF;

    IF o.order_type IN ('enrollment', 'Online Course')
       AND o.enrollment_id IS NOT NULL
       AND o.leads_id IS NULL
    THEN
        UPDATE public.enrollments_v2
        SET is_confirmed = true
        WHERE id = o.enrollment_id
          AND deleted = false;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active enrollment not found'
                USING ERRCODE = 'P0002';
        END IF;

    ELSIF o.order_type = 'Physical Class'
       AND o.leads_id IS NOT NULL
       AND o.enrollment_id IS NULL
    THEN
        UPDATE public.physical_leads
        SET is_confirmed = true
        WHERE id = o.leads_id
          AND deleted = false
          AND status <> 'cancelled';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active physical admission not found'
                USING ERRCODE = 'P0002';
        END IF;

    ELSE
        RAISE EXCEPTION 'Invalid admission linkage'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.orders_v2
    SET updated_at = clock_timestamp()
    WHERE id = target;

    RETURN true;
END;
$function$;

ALTER FUNCTION public.legacy_confirm_desk_admission(target uuid, reviewed_at timestamp with time zone) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legacy_confirm_desk_admission(target uuid, reviewed_at timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Function: public.legacy_edit_desk_order(target uuid, reviewed_at timestamp with time zone, fee numeric, received numeric)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres}
-- Replaced 1 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.legacy_edit_desk_order(target uuid, reviewed_at timestamp with time zone, fee numeric, received numeric)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
BEGIN
    SELECT *
    INTO o
    FROM public.orders_v2
    WHERE id = target
      AND deleted = false
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF reviewed_at IS NULL
       OR reviewed_at IS DISTINCT FROM
          COALESCE(o.updated_at, o.created_at)
    THEN
        RAISE EXCEPTION 'Order changed. Refresh first.'
            USING ERRCODE = 'PT409';
    END IF;

    IF o.pending_amount IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Review pending payment first'
            USING ERRCODE = '22023';
    END IF;

    IF fee IS NULL
       OR received IS NULL
       OR fee NOT BETWEEN 0 AND 99999999.99
       OR received NOT BETWEEN 0 AND fee
       OR round(fee, 2) <> fee
       OR round(received, 2) <> received
    THEN
        RAISE EXCEPTION 'Invalid financial amounts'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.orders_v2
    SET locked_price = fee,
        paid_amount = received,
        updated_at = clock_timestamp()
    WHERE id = target;

    RETURN true;
END;
$function$;

ALTER FUNCTION public.legacy_edit_desk_order(target uuid, reviewed_at timestamp with time zone, fee numeric, received numeric) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legacy_edit_desk_order(target uuid, reviewed_at timestamp with time zone, fee numeric, received numeric) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Function: public.legacy_set_desk_confirmation(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, expected_confirmed boolean, desired_confirmed boolean)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres}
-- Replaced 2 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.legacy_set_desk_confirmation(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, expected_confirmed boolean, desired_confirmed boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
    current_confirmed boolean;
    active_orders integer;
BEGIN
    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR target IS NULL
       OR reviewed_at IS NULL
       OR expected_confirmed IS NULL
       OR desired_confirmed IS NULL
       OR expected_confirmed = desired_confirmed
    THEN
        RAISE EXCEPTION 'Invalid confirmation request'
            USING ERRCODE = '22023';
    END IF;

    SELECT * INTO o
    FROM public.orders_v2
    WHERE id = target
      AND deleted = false
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF reviewed_at IS DISTINCT FROM
        coalesce(o.updated_at, o.created_at)
    THEN
        RAISE EXCEPTION 'Order changed. Refresh first.'
            USING ERRCODE = 'PT409';
    END IF;

    IF o.pending_amount IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Resolve pending payment first'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        IF o.enrollment_id IS DISTINCT FROM admission
           OR o.leads_id IS NOT NULL
           OR o.order_type NOT IN ('enrollment', 'Online Course')
        THEN
            RAISE EXCEPTION 'Order link mismatch'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT coalesce(e.is_confirmed, false)
        INTO current_confirmed
        FROM public.enrollments_v2 e
        WHERE e.id = admission
          AND e.deleted = false
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Enrollment unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT count(*) INTO active_orders
        FROM public.orders_v2
        WHERE enrollment_id = admission
          AND deleted = false;

    ELSE

        IF o.leads_id IS DISTINCT FROM admission
           OR o.enrollment_id IS NOT NULL
           OR o.order_type <> 'Physical Class'
        THEN
            RAISE EXCEPTION 'Order link mismatch'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT coalesce(p.is_confirmed, false)
        INTO current_confirmed
        FROM public.physical_leads p
        WHERE p.id = admission
          AND p.deleted = false
          AND p.status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Physical booking unavailable'
                USING ERRCODE = 'P0002';
        END IF;

        SELECT count(*) INTO active_orders
        FROM public.orders_v2
        WHERE leads_id = admission
          AND deleted = false;

    END IF;

    IF active_orders <> 1 THEN
        RAISE EXCEPTION 'Order history requires manual review'
            USING ERRCODE = '22023';
    END IF;

    IF current_confirmed IS DISTINCT FROM expected_confirmed THEN
        RAISE EXCEPTION 'Confirmation changed. Refresh first.'
            USING ERRCODE = 'PT409';
    END IF;

    IF desired_confirmed THEN

        RETURN public.confirm_desk_admission(
            target, reviewed_at
        );

    ELSE

        IF kind = 'online' THEN
            UPDATE public.enrollments_v2
            SET is_confirmed = false
            WHERE id = admission;
        ELSE
            UPDATE public.physical_leads
            SET is_confirmed = false
            WHERE id = admission;
        END IF;

        UPDATE public.orders_v2
        SET updated_at = clock_timestamp()
        WHERE id = target;

    END IF;

    RETURN true;
END;
$function$;

ALTER FUNCTION public.legacy_set_desk_confirmation(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, expected_confirmed boolean, desired_confirmed boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legacy_set_desk_confirmation(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, expected_confirmed boolean, desired_confirmed boolean) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Function: public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 3 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  o public.orders_v2%rowtype;
  e public.enrollments_v2%rowtype;
  p public.physical_leads%rowtype;
  booking jsonb;
  paid numeric;
  pending numeric;
  state text;
  final_confirmed boolean;
  digits text;
  norm_digits text;
  audit jsonb;
  history text;
BEGIN
  SELECT * INTO o FROM public.orders_v2 WHERE id = target AND NOT deleted FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active invoice unavailable. Refresh the queue.' USING ERRCODE = 'P0002';
  END IF;
  IF reviewed_at IS NULL OR reviewed_at IS DISTINCT FROM coalesce(o.updated_at, o.created_at)
     OR expected_paid IS DISTINCT FROM o.paid_amount OR expected_pending IS DISTINCT FROM o.pending_amount THEN
    RAISE EXCEPTION 'Invoice or payment changed. Refresh and review again.' USING ERRCODE = 'PT409';
  END IF;
  IF NOT EXISTS (SELECT FROM public.desk_review_events WHERE invoice = target AND resolution IS NULL)
     AND NOT public.desk_has_pending_request(o.notes) THEN
    RAISE EXCEPTION 'This request has already been resolved. Refresh the queue.' USING ERRCODE = 'PT409';
  END IF;

  IF o.order_type IN ('Online Course', 'enrollment') AND o.enrollment_id IS NOT NULL AND o.leads_id IS NULL THEN
    SELECT * INTO e FROM public.enrollments_v2 WHERE id = o.enrollment_id AND NOT deleted FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Online booking unavailable.' USING ERRCODE = 'P0002'; END IF;
    booking := jsonb_build_object('id', e.id, 'name', e.full_name, 'email', e.email, 'phone', e.whatsapp_number,
      'batch', e.batch_id, 'confirmed', coalesce(e.is_confirmed, false));
  ELSIF o.order_type = 'Physical Class' AND o.leads_id IS NOT NULL AND o.enrollment_id IS NULL THEN
    SELECT * INTO p FROM public.physical_leads WHERE id = o.leads_id AND NOT deleted AND status <> 'cancelled' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Physical booking unavailable or cancelled.' USING ERRCODE = 'P0002'; END IF;
    booking := jsonb_build_object('id', p.id, 'name', p.full_name, 'email', p.email, 'phone', p.phone,
      'batch', p.batch_no, 'confirmed', coalesce(p.is_confirmed, false), 'course', p.course_id,
      'status', p.status, 'fee', p.discount_price, 'deposit', p.booking_amount);
  ELSE
    RAISE EXCEPTION 'Review the invoice linkage before moderation.' USING ERRCODE = '22023';
  END IF;
  IF booking IS DISTINCT FROM expected_booking THEN
    RAISE EXCEPTION 'Booking changed. Refresh and review the original details.' USING ERRCODE = 'PT409';
  END IF;
  IF EXISTS (SELECT FROM public.orders_v2 x WHERE NOT x.deleted AND x.id <> target
      AND (x.enrollment_id = e.id OR x.leads_id = p.id)) THEN
    RAISE EXCEPTION 'Multiple active invoices. Reconcile the booking first.' USING ERRCODE = '22023';
  END IF;

  paid := o.paid_amount;
  pending := o.pending_amount;
  state := o.status;
  IF approve IS NULL OR payment_decision IS NULL OR confirmation_action IS NULL
     OR confirmation_action NOT IN ('keep', 'confirm', 'unconfirm') THEN
    RAISE EXCEPTION 'Choose an admission and payment decision.' USING ERRCODE = '22023';
  END IF;
  final_confirmed := CASE confirmation_action
    WHEN 'confirm' THEN true WHEN 'unconfirm' THEN false
    ELSE (booking->>'confirmed')::boolean END;
  IF NOT approve THEN
    IF confirmation_action <> 'keep' OR
       num_nonnulls(fee, learner, address, phone, online_batch, physical_batch, new_order_name) > 0 THEN
      RAISE EXCEPTION 'Declining details cannot change student or confirmation fields.' USING ERRCODE = '22023';
    END IF;
    fee := o.locked_price;
  ELSE
    learner := btrim(learner);
    address := lower(btrim(coalesce(address, '')));
    phone := btrim(phone);
    new_order_name := btrim(new_order_name);
    digits := regexp_replace(phone, '[^0-9]', '', 'g');
    norm_digits := regexp_replace(digits, '^977([0-9]{10})$', '\1');
    IF num_nulls(learner, phone, new_order_name) > 0 OR length(learner) NOT BETWEEN 1 AND 254
       OR length(new_order_name) NOT BETWEEN 1 AND 254
       OR concat(learner, address, phone, new_order_name) ~ '[[:cntrl:]|]'
       OR learner ~ '["—→]' OR address ~ '["—→]' THEN
      RAISE EXCEPTION 'Enter a name and invoice title. Remove control characters and audit separators.' USING ERRCODE = '22023';
    END IF;
    IF phone !~ '^[+]?[0-9 ().-]+$' OR length(phone) > 40 OR length(digits) NOT BETWEEN 7 AND 15 THEN
      RAISE EXCEPTION 'Enter a phone number with 7 to 15 digits.' USING ERRCODE = '22023';
    END IF;
    IF length(address) > 254 OR address IN ('unknown@gmail.com', 'student@example.com') OR
       (address <> '' AND address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN
      RAISE EXCEPTION 'Enter a valid email address or leave it blank.' USING ERRCODE = '22023';
    END IF;
    address := nullif(address, '');
  END IF;

  IF approve OR payment_decision <> 'retain' OR received IS NOT NULL THEN
    IF fee IS NULL OR fee NOT BETWEEN 0 AND 99999999.99 OR round(fee, 2) <> fee THEN
      RAISE EXCEPTION 'Enter a nonnegative fee with up to two decimals.' USING ERRCODE = '22023';
    END IF;
    IF num_nulls(paid, pending, state) > 0 OR paid NOT BETWEEN 0 AND 99999999.99
       OR pending NOT BETWEEN 0 AND 99999999.99 OR (pending > 0 AND state <> 'pending') THEN
      RAISE EXCEPTION 'Inconsistent payment history. Reconcile this invoice first.' USING ERRCODE = '22023';
    END IF;
    IF payment_decision <> 'correct' AND received IS NOT NULL THEN
      RAISE EXCEPTION 'Choose correction to change the verified total.' USING ERRCODE = '22023';
    END IF;
    IF payment_decision IN ('verify', 'reject') THEN
      IF pending <= 0 THEN RAISE EXCEPTION 'No pending payment. Retain or enter a corrected total.' USING ERRCODE = '22023'; END IF;
      IF payment_decision = 'verify' THEN paid := paid + pending; END IF;
      pending := 0;
      state := CASE WHEN paid > 0 THEN 'verified' ELSE 'pending' END;
    ELSIF payment_decision = 'correct' THEN
      paid := received;
      pending := 0;
      state := CASE WHEN paid > 0 THEN 'verified' ELSE 'pending' END;
    ELSIF payment_decision <> 'retain' THEN
      RAISE EXCEPTION 'Select a valid payment decision.' USING ERRCODE = '22023';
    END IF;
    IF paid IS NULL OR paid NOT BETWEEN 0 AND fee OR round(paid, 2) <> paid OR paid + pending > fee THEN
      RAISE EXCEPTION 'Verified total plus retained pending payment must fit the fee. Correct the amount or review the claim.' USING ERRCODE = '22023';
    END IF;
    IF confirmation_action = 'confirm' AND o.status = 'rejected' AND state <> 'verified' THEN
      RAISE EXCEPTION 'Resolve the previously rejected invoice before confirming.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF approve THEN
    IF e.id IS NOT NULL THEN
      online_batch := coalesce(online_batch, e.batch_id);
      PERFORM 1 FROM public.course_batches_v2 b JOIN public.course_batches_v2 old ON b.syllabus_id = old.syllabus_id
        WHERE old.id = e.batch_id AND b.id = online_batch FOR SHARE OF b, old;
      IF NOT FOUND OR physical_batch IS NOT NULL THEN
        RAISE EXCEPTION 'Select an online batch from the same syllabus.' USING ERRCODE = '22023';
      END IF;
      IF address IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('online' || online_batch::text || address, 0));
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('online' || online_batch::text || norm_digits || lower(learner), 1));
      IF EXISTS (
        SELECT FROM public.enrollments_v2 x
        WHERE NOT x.deleted AND x.id <> e.id AND x.batch_id = online_batch
          AND (
            (address IS NOT NULL AND lower(btrim(x.email)) = address)
            OR (
              lower(btrim(x.full_name)) = lower(learner)
              AND regexp_replace(regexp_replace(coalesce(x.whatsapp_number, ''), '[^0-9]', '', 'g'), '^977([0-9]{10})$', '\1') = norm_digits
            )
          )
      ) THEN
        RAISE EXCEPTION 'Duplicate enrollment' USING ERRCODE = '23505';
      END IF;
      UPDATE public.enrollments_v2 SET full_name = learner, email = address, whatsapp_number = phone,
        batch_id = online_batch, is_confirmed = final_confirmed WHERE id = e.id;
    ELSE
      physical_batch := coalesce(physical_batch, p.batch_no);
      PERFORM 1 FROM public.physicalcourses c WHERE c.id = p.course_id AND
        (c.batch_no = physical_batch OR EXISTS (SELECT FROM public.physical_leads x
          WHERE NOT x.deleted AND x.course_id = c.id AND x.batch_no = physical_batch)) FOR SHARE;
      IF NOT FOUND OR physical_batch IS NULL OR physical_batch < 1 OR online_batch IS NOT NULL THEN
        RAISE EXCEPTION 'Select a current or existing batch for this physical course.' USING ERRCODE = '22023';
      END IF;
      IF address IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('physical' || p.course_id::text || address, 0));
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('physical' || p.course_id::text || norm_digits || lower(learner), 1));
      IF EXISTS (SELECT FROM public.physical_leads x WHERE NOT x.deleted AND x.id <> p.id
          AND x.course_id = p.course_id AND x.batch_no = physical_batch AND (
          (address IS NOT NULL AND lower(btrim(x.email)) = address) OR
          (lower(btrim(x.full_name)) = lower(learner) AND
           regexp_replace(regexp_replace(x.phone, '[^0-9]', '', 'g'), '^977([0-9]{10})$', '\1') = norm_digits))) THEN
        RAISE EXCEPTION 'Duplicate walk-in' USING ERRCODE = '23505';
      END IF;
      UPDATE public.physical_leads SET full_name = learner, email = address, phone = moderate_desk_admission.phone,
        batch_no = physical_batch, discount_price = fee, booking_amount = paid + pending,
        status = CASE WHEN paid > 0 AND p.status <> 'enrolled' THEN 'deposit_paid'
                      WHEN paid = 0 AND p.status = 'deposit_paid' THEN 'booked' ELSE p.status END,
        is_confirmed = final_confirmed, updated_at = clock_timestamp()
        WHERE id = p.id;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Booking update failed.' USING ERRCODE = 'P0002'; END IF;
  END IF;

  IF NOT approve AND payment_decision <> 'retain' AND p.id IS NOT NULL THEN
    UPDATE public.physical_leads SET booking_amount = paid + pending,
      status = CASE WHEN paid > 0 AND p.status <> 'enrolled' THEN 'deposit_paid'
                    WHEN paid = 0 AND p.status = 'deposit_paid' THEN 'booked' ELSE p.status END,
      updated_at = clock_timestamp() WHERE id = p.id;
  END IF;

  UPDATE public.desk_commissions SET eligibility = CASE WHEN approve THEN 'approved' ELSE 'declined' END
    WHERE admission = e.id AND invoice = o.id AND eligibility = 'pending' AND settlement IS NULL;

  audit := jsonb_build_object('at', clock_timestamp(), 'details_accepted', approve, 'booking', booking, 'invoice_before', jsonb_build_object(
    'name', o.full_name, 'email', o.email, 'phone', o.whatsapp_number, 'title', o.order_name,
    'fee', o.locked_price, 'paid', o.paid_amount, 'pending', o.pending_amount, 'status', o.status),
    'payment', payment_decision, 'paid', paid, 'pending', pending, 'status', state,
    'confirmation_action', confirmation_action, 'confirmed', final_confirmed);
  IF approve THEN
    audit := audit || jsonb_build_object('name', learner, 'email', address, 'phone', phone,
      'title', new_order_name, 'fee', fee, 'batch', coalesce(online_batch::text, physical_batch::text));
  END IF;
  UPDATE public.desk_review_events SET resolution = audit WHERE invoice = target AND resolution IS NULL;
  history := concat_ws(E'\n', nullif(o.notes, ''), format('[%s by Admin · %s] %s',
    CASE WHEN approve THEN 'Approved' ELSE 'Declined' END, clock_timestamp(),
    replace(audit::text, '|', '\u007c')));
  history := public.desk_fit_history(target, history);
  UPDATE public.orders_v2 SET notes = history, updated_at = clock_timestamp(),
    full_name = CASE WHEN approve THEN learner ELSE o.full_name END,
    email = CASE WHEN approve THEN address ELSE o.email END,
    whatsapp_number = CASE WHEN approve THEN phone ELSE o.whatsapp_number END,
    order_name = coalesce(new_order_name, o.order_name), locked_price = coalesce(fee, o.locked_price),
    paid_amount = paid, pending_amount = pending, status = state WHERE id = target;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice update failed.' USING ERRCODE = 'P0002'; END IF;
  RETURN true;
END $function$;

ALTER FUNCTION public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.moderate_desk_admission(target uuid, reviewed_at timestamp with time zone, expected_booking jsonb, expected_paid numeric, expected_pending numeric, approve boolean, payment_decision text, confirmation_action text, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text) TO service_role;

-- -----------------------------------------------------------------------------
-- Function: public.reconcile_desk_commission(target uuid, version_at timestamp with time zone, outcome text, reviewer text, proof text)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres}
-- Replaced 1 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconcile_desk_commission(target uuid, version_at timestamp with time zone, outcome text, reviewer text, proof text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE o public.orders_v2%rowtype; e public.enrollments_v2%rowtype; r public.desk_commission_review%rowtype;
BEGIN
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=target FOR UPDATE;
  SELECT * INTO STRICT r FROM public.desk_commission_review WHERE invoice=target FOR UPDATE;
  IF r.decision IS NOT NULL OR version_at IS NULL OR version_at IS DISTINCT FROM coalesce(o.updated_at,o.created_at) THEN
    RAISE EXCEPTION 'Refresh reconciliation evidence.' USING ERRCODE = 'PT409';
  END IF;
  IF outcome IS NULL OR outcome NOT IN ('approve','paid','exclude') OR
     nullif(trim(reviewer),'') IS NULL OR nullif(trim(proof),'') IS NULL THEN
    RAISE EXCEPTION 'Record a Registrar, evidence and explicit decision.' USING ERRCODE='22023';
  END IF;
  IF outcome<>'exclude' THEN
    SELECT * INTO STRICT e FROM public.enrollments_v2 WHERE id=r.admission FOR UPDATE;
    IF o.enrollment_id IS DISTINCT FROM e.id OR o.leads_id IS NOT NULL OR o.order_type NOT IN ('Online Course','enrollment')
      OR EXISTS(SELECT FROM public.orders_v2 WHERE enrollment_id=e.id AND id<>target AND NOT deleted)
      OR (outcome='approve' AND (e.is_confirmed IS DISTINCT FROM true OR e.deleted OR o.deleted OR o.status IS NULL OR o.status NOT IN ('pending','verified')
        OR public.desk_has_pending_request(o.notes)
        OR EXISTS(SELECT FROM public.desk_review_events WHERE invoice=target AND resolution IS NULL)
        OR (SELECT CASE WHEN m ILIKE '[Declined%' THEN 'Declined' ELSE 'Approved' END FROM unnest(public.desk_audit_markers(o.notes)) WITH ORDINALITY a(m,n)
          WHERE m ~* '^\[(Approved|Declined) by Admin' ORDER BY n LIMIT 1) IS NOT DISTINCT FROM 'Declined'
        OR regexp_replace(lower(concat_ws(' ',o.notes,e.remarks)),'[^a-z]','','g') ~ '(commission|comission)paid')) THEN
      RAISE EXCEPTION 'Check admission eligibility, prior settlement and invoice links.' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.desk_commissions(admission,invoice,attribution,eligibility,created_at,settlement,paid_by)
      VALUES(e.id,target,'historical','approved',o.created_at,CASE WHEN outcome='paid' THEN gen_random_uuid() END,
        CASE WHEN outcome='paid' THEN 'Historical evidence reviewed by '||reviewer END);
  END IF;
  UPDATE public.desk_commission_review SET decision=outcome,registrar=reviewer,evidence=proof,reviewed_at=clock_timestamp()
    WHERE invoice=target;
END $function$;

ALTER FUNCTION public.reconcile_desk_commission(target uuid, version_at timestamp with time zone, outcome text, reviewer text, proof text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.reconcile_desk_commission(target uuid, version_at timestamp with time zone, outcome text, reviewer text, proof text) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Function: public.recover_desk_order_checked(kind text, admission uuid, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, expected jsonb)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 2 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recover_desk_order_checked(kind text, admission uuid, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, expected jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    current_snapshot jsonb;
BEGIN

    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR expected IS NULL
       OR jsonb_typeof(expected) <> 'object'
    THEN
        RAISE EXCEPTION 'Invalid recovery snapshot'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        SELECT jsonb_build_object(
            'name', e.full_name,
            'email', e.email,
            'phone', e.whatsapp_number,
            'batch', b.batch_no,
            'batch_id', e.batch_id,
            'user_id', e.user_id,
            'remarks', e.remarks,
            'confirmed', coalesce(e.is_confirmed, false)
        )
        INTO current_snapshot
        FROM public.enrollments_v2 e
        JOIN public.course_batches_v2 b
          ON b.id = e.batch_id
        WHERE e.id = admission
          AND NOT e.deleted
        FOR UPDATE OF e FOR SHARE OF b;

    ELSE

        SELECT jsonb_build_object(
            'name', p.full_name,
            'email', p.email,
            'phone', p.phone,
            'batch', p.batch_no,
            'course_id', p.course_id,
            'remarks', p.remarks,
            'confirmed', coalesce(p.is_confirmed, false),
            'status', p.status,
            'updated_at', p.updated_at
        )
        INTO current_snapshot
        FROM public.physical_leads p
        WHERE p.id = admission
          AND NOT p.deleted
          AND p.status <> 'cancelled'
        FOR UPDATE OF p;

    END IF;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Admission unavailable'
            USING ERRCODE = 'P0002';
    END IF;

    IF kind = 'physical' THEN
        IF (expected->>'updated_at')::timestamptz
           IS DISTINCT FROM
           (current_snapshot->>'updated_at')::timestamptz
        THEN
            RAISE EXCEPTION 'Booking version changed'
                USING ERRCODE = 'PT409';
        END IF;

        expected := expected - 'updated_at';
        current_snapshot := current_snapshot - 'updated_at';
    END IF;

    IF current_snapshot IS DISTINCT FROM expected THEN
        RAISE EXCEPTION 'Booking changed. Refresh first.'
            USING ERRCODE = 'PT409';
    END IF;

    RETURN public.recover_desk_order_details(
        kind,
        admission,
        fee,
        received,
        learner,
        address,
        phone,
        online_batch,
        physical_batch
    );

END;
$function$;

ALTER FUNCTION public.recover_desk_order_checked(kind text, admission uuid, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, expected jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.recover_desk_order_checked(kind text, admission uuid, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, expected jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.recover_desk_order_checked(kind text, admission uuid, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, expected jsonb) TO service_role;

-- -----------------------------------------------------------------------------
-- Function: public.report_desk_payment(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, request_id uuid, amount numeric)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 1 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_desk_payment(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, request_id uuid, amount numeric)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  o public.orders_v2%rowtype;
  receipt public.desk_receipts%rowtype;
  history text;
  stamp timestamptz := clock_timestamp();
BEGIN
  IF request_id IS NULL OR amount IS NULL OR amount NOT BETWEEN 0.01 AND 99999999.99 OR round(amount,2)<>amount THEN
    RAISE EXCEPTION 'Enter a positive amount with up to two decimals.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=target AND NOT deleted FOR UPDATE;
  SELECT * INTO receipt FROM public.desk_receipts r WHERE r.request_id=report_desk_payment.request_id;
  IF FOUND THEN
    IF receipt.invoice=target AND receipt.reviewed_at=reviewed_at AND receipt.amount=amount AND
      ((kind='online' AND o.enrollment_id=admission) OR (kind='physical' AND o.leads_id=admission)) THEN
      RETURN true;
    END IF;
    RAISE EXCEPTION 'Conflicting payment retry.' USING ERRCODE='23505';
  END IF;
  IF reviewed_at IS NULL OR reviewed_at IS DISTINCT FROM coalesce(o.updated_at,o.created_at) THEN
    RAISE EXCEPTION 'Invoice changed. Refresh and check pending reports.' USING ERRCODE = 'PT409';
  END IF;
  IF kind='online' AND o.order_type IN ('Online Course','enrollment') AND admission=o.enrollment_id AND o.leads_id IS NULL THEN
    PERFORM id FROM public.enrollments_v2 WHERE id=admission AND NOT deleted FOR UPDATE;
  ELSIF kind='physical' AND o.order_type='Physical Class' AND admission=o.leads_id AND o.enrollment_id IS NULL THEN
    PERFORM id FROM public.physical_leads WHERE id=admission AND NOT deleted AND status<>'cancelled' FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'Invalid invoice link.' USING ERRCODE='22023';
  END IF;
  IF NOT FOUND OR EXISTS(SELECT FROM public.orders_v2 x WHERE NOT x.deleted AND x.id<>target
    AND (x.enrollment_id=o.enrollment_id OR x.leads_id=o.leads_id)) THEN
    RAISE EXCEPTION 'Missing booking or duplicate invoice. Contact Registrar.' USING ERRCODE='22023';
  END IF;
  IF num_nulls(o.status,o.paid_amount,o.pending_amount,o.locked_price)>0 OR o.status NOT IN ('pending','verified')
    OR (o.pending_amount>0 AND o.status<>'pending') OR o.paid_amount<0 OR o.pending_amount<0
    OR o.locked_price NOT BETWEEN 0 AND 99999999.99 OR o.paid_amount+o.pending_amount+amount>o.locked_price THEN
    RAISE EXCEPTION 'Review the invoice and report only the balance after pending payments.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.desk_receipts(request_id,invoice,amount,reported_at,reviewed_at) VALUES(request_id,target,amount,stamp,reviewed_at);
  INSERT INTO public.desk_review_events(invoice,activity,changes)
    VALUES(target,'payment',jsonb_build_object('request',request_id,'reported',amount));
  history := concat_ws(E'\n',nullif(o.notes,''),'[Update Request by Priya Mam ┬╖ '||
    to_char(stamp AT TIME ZONE 'Asia/Kathmandu','YYYY-MM-DD HH24:MI:SS')||'] ΓÇö Payment: '||
    jsonb_build_object('id',request_id,'amount',amount,'at',stamp)::text);
  history := public.desk_fit_history(target,history);
  UPDATE public.orders_v2 SET pending_amount=o.pending_amount+amount,status='pending',
    notes=history,updated_at=clock_timestamp() WHERE id=target;
  RETURN true;
END $function$;

ALTER FUNCTION public.report_desk_payment(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, request_id uuid, amount numeric) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.report_desk_payment(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, request_id uuid, amount numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_desk_payment(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, request_id uuid, amount numeric) TO service_role;

-- -----------------------------------------------------------------------------
-- Function: public.request_desk_update(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric, received numeric, reason text)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres}
-- Replaced 1 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_desk_update(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric, received numeric, reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  o public.orders_v2%ROWTYPE;
  changes text[] := ARRAY[]::text[];
  value text;
  audit_line text;
  result text;
  active_orders integer;
BEGIN
  learner := btrim(learner);
  address := btrim(address);
  phone := btrim(phone);
  reason := regexp_replace(reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');

  IF kind IS NULL
     OR kind NOT IN ('online', 'physical')
     OR admission IS NULL
     OR target IS NULL
     OR reviewed_at IS NULL
     OR learner IS NULL
     OR length(learner) NOT BETWEEN 1 AND 254
     OR learner !~ '[^[:space:]]'
     OR address IS NULL
     OR length(address) > 254
     OR phone IS NULL
     OR length(phone) NOT BETWEEN 1 AND 40
     OR phone !~ '^[+]?[0-9 ().-]+$'
     OR regexp_replace(phone, '[^0-9]', '', 'g') !~ '^[0-9]{7,15}$'
     OR reason IS NULL
     OR length(reason) > 1000
     OR fee IS NULL
     OR received IS NULL
     OR fee NOT BETWEEN 0 AND 99999999.99
     OR received NOT BETWEEN 0 AND fee
     OR round(fee, 2) <> fee
     OR round(received, 2) <> received
  THEN
    RAISE EXCEPTION 'Invalid update request' USING ERRCODE = '22023';
  END IF;

  IF address <> ''
     AND address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  THEN
    RAISE EXCEPTION 'Invalid email' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO o FROM public.orders_v2 WHERE id = target AND NOT deleted FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active order unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF reviewed_at IS DISTINCT FROM coalesce(o.updated_at, o.created_at) THEN
    RAISE EXCEPTION 'Order changed. Refresh first.' USING ERRCODE = 'PT409';
  END IF;

  IF kind = 'online' THEN
    IF o.enrollment_id IS DISTINCT FROM admission
       OR o.leads_id IS NOT NULL
       OR o.order_type NOT IN ('enrollment', 'Online Course') THEN
      RAISE EXCEPTION 'Order link mismatch' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM public.enrollments_v2 WHERE id = admission AND NOT deleted FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Enrollment unavailable' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_orders FROM public.orders_v2 WHERE enrollment_id = admission AND NOT deleted;
  ELSE
    IF o.leads_id IS DISTINCT FROM admission
       OR o.enrollment_id IS NOT NULL
       OR o.order_type <> 'Physical Class' THEN
      RAISE EXCEPTION 'Order link mismatch' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM public.physical_leads WHERE id = admission AND NOT deleted AND status <> 'cancelled' FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Physical booking unavailable' USING ERRCODE = 'P0002';
    END IF;
    SELECT count(*) INTO active_orders FROM public.orders_v2 WHERE leads_id = admission AND NOT deleted;
  END IF;

  IF active_orders <> 1 THEN
    RAISE EXCEPTION 'Duplicate order history requires review' USING ERRCODE = '22023';
  END IF;

  FOREACH value IN ARRAY ARRAY[learner, address, phone, reason, o.full_name, o.email, o.whatsapp_number]
  LOOP
    IF value ~ E'[\r\n]'
       OR position('|' IN value) > 0
       OR position('"' IN value) > 0
       OR position(chr(8212) IN value) > 0
       OR position(chr(8594) IN value) > 0
       OR value ~ '[[:cntrl:]]' THEN
      RAISE EXCEPTION 'Invalid audit text' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  IF learner IS DISTINCT FROM coalesce(o.full_name, '') THEN
    changes := array_append(changes, format('Name: "%s" ' || chr(8594) || ' "%s"', coalesce(o.full_name, ''), learner));
  END IF;
  IF address IS DISTINCT FROM coalesce(o.email, '') THEN
    changes := array_append(changes, format('Email: "%s" ' || chr(8594) || ' "%s"', coalesce(o.email, ''), address));
  END IF;
  IF phone IS DISTINCT FROM coalesce(o.whatsapp_number, '') THEN
    changes := array_append(changes, format('Contact: "%s" ' || chr(8594) || ' "%s"', coalesce(o.whatsapp_number, ''), phone));
  END IF;
  IF fee IS DISTINCT FROM o.locked_price THEN
    changes := array_append(changes, format('Locked Fee: Rs.%s ' || chr(8594) || ' Rs.%s', o.locked_price, fee));
  END IF;
  IF received IS DISTINCT FROM o.paid_amount THEN
    changes := array_append(changes, format('Paid Fee: Rs.%s ' || chr(8594) || ' Rs.%s', o.paid_amount, received));
  END IF;

  IF cardinality(changes) = 0 AND reason = '' THEN
    RAISE EXCEPTION 'No requested changes' USING ERRCODE = '22023';
  END IF;

  audit_line := '[Update Request by Priya Mam ' || chr(183) || ' ' ||
    to_char(clock_timestamp() AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD HH24:MI:SS') || ']';
  IF cardinality(changes) > 0 THEN
    audit_line := audit_line || ' ' || chr(8212) || ' ' || array_to_string(changes, ' | ');
  END IF;
  IF reason <> '' THEN
    audit_line := audit_line || ' ' || chr(8212) || ' Note: ' || reason;
  END IF;

  result := concat_ws(E'\n', nullif(o.notes, ''), audit_line);
  IF length(result) > 20000 THEN
    RAISE EXCEPTION 'Note history exceeds limit' USING ERRCODE = '22023';
  END IF;
  IF public.desk_audit_markers(result) IS DISTINCT FROM array_append(public.desk_audit_markers(o.notes), audit_line) THEN
    RAISE EXCEPTION 'Invalid audit history' USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders_v2 SET notes = result, updated_at = clock_timestamp() WHERE id = target;
  RETURN true;
END $function$;

ALTER FUNCTION public.request_desk_update(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric, received numeric, reason text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.request_desk_update(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric, received numeric, reason text) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Function: public.resolve_desk_change(target uuid, reviewed_at timestamp with time zone, approve boolean, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text, resolution text)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres}
-- Replaced 1 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_desk_change(target uuid, reviewed_at timestamp with time zone, approve boolean, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text, resolution text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
BEGIN
    SELECT * INTO o
    FROM public.orders_v2
    WHERE id = target
      AND deleted = false
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active order not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF reviewed_at IS NULL
       OR reviewed_at IS DISTINCT FROM
          coalesce(o.updated_at, o.created_at)
    THEN
        RAISE EXCEPTION 'Order changed. Refresh first.'
            USING ERRCODE = 'PT409';
    END IF;

    IF approve IS NULL
       OR resolution IS NULL
       OR length(trim(resolution)) NOT BETWEEN 1 AND 500
    THEN
        RAISE EXCEPTION 'Invalid resolution'
            USING ERRCODE = '22023';
    END IF;

    IF NOT public.desk_has_pending_request(o.notes) THEN
        RAISE EXCEPTION 'No pending request'
            USING ERRCODE = '22023';
    END IF;

    IF resolution ~ E'[\r\n]'
       OR position('||' in resolution) > 0
       OR (
           approve AND
           resolution NOT LIKE '[Approved by Admin%'
       )
       OR (
           NOT approve AND
           resolution NOT LIKE '[Declined by Admin%'
       )
    THEN
        RAISE EXCEPTION 'Invalid resolution marker'
            USING ERRCODE = '22023';
    END IF;

    IF approve THEN

        IF new_order_name IS NULL
           OR length(trim(new_order_name)) NOT BETWEEN 1 AND 254
        THEN
            RAISE EXCEPTION 'Invalid order name'
                USING ERRCODE = '22023';
        END IF;

        IF o.enrollment_id IS NOT NULL
           OR o.leads_id IS NOT NULL
        THEN

            PERFORM public.edit_desk_order_details(
                target,
                reviewed_at,
                fee,
                received,
                learner,
                address,
                phone,
                online_batch,
                physical_batch,
                true
            );

        ELSE

            IF online_batch IS NOT NULL
               OR physical_batch IS NOT NULL
               OR learner IS NULL
               OR length(trim(learner)) NOT BETWEEN 1 AND 254
               OR address IS NULL
               OR length(address) > 254
               OR phone IS NULL
               OR length(trim(phone)) NOT BETWEEN 1 AND 40
            THEN
                RAISE EXCEPTION 'Invalid order details'
                    USING ERRCODE = '22023';
            END IF;

            PERFORM public.edit_desk_order(
                target,
                reviewed_at,
                fee,
                received
            );

            UPDATE public.orders_v2
            SET full_name = trim(learner),
                email = nullif(trim(address), ''),
                whatsapp_number = trim(phone)
            WHERE id = target;

        END IF;

        UPDATE public.orders_v2
        SET order_name = trim(new_order_name)
        WHERE id = target;

    END IF;

    UPDATE public.orders_v2
    SET notes = concat_ws(
            E'\n',
            nullif(o.notes, ''),
            trim(resolution)
        ),
        updated_at = clock_timestamp()
    WHERE id = target;

    RETURN true;
END;
$function$;

ALTER FUNCTION public.resolve_desk_change(target uuid, reviewed_at timestamp with time zone, approve boolean, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text, resolution text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.resolve_desk_change(target uuid, reviewed_at timestamp with time zone, approve boolean, fee numeric, received numeric, learner text, address text, phone text, online_batch uuid, physical_batch integer, new_order_name text, resolution text) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Function: public.save_desk_booking_notes(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, previous_notes text, new_notes text)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 5 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_desk_booking_notes(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, previous_notes text, new_notes text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    o public.orders_v2%ROWTYPE;
    old_notes text;
BEGIN

    IF kind IS NULL
       OR kind NOT IN ('online', 'physical')
       OR admission IS NULL
       OR new_notes IS NULL
       OR length(new_notes) > 20000
       OR previous_notes IS NULL
    THEN
        RAISE EXCEPTION 'Invalid booking notes'
            USING ERRCODE = '22023';
    END IF;

    IF public.desk_audit_markers(previous_notes)
       IS DISTINCT FROM
       public.desk_audit_markers(new_notes)
    THEN
        RAISE EXCEPTION 'Approval history cannot be edited'
            USING ERRCODE = '22023';
    END IF;

    IF target IS NOT NULL THEN

        SELECT * INTO o
        FROM public.orders_v2
        WHERE id = target
          AND deleted = false
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active order not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF reviewed_at IS NULL
           OR reviewed_at IS DISTINCT FROM
              coalesce(o.updated_at, o.created_at)
           OR previous_notes IS DISTINCT FROM
              coalesce(o.notes, '')
        THEN
            RAISE EXCEPTION 'Notes changed. Refresh first.'
                USING ERRCODE = 'PT409';
        END IF;

        IF kind = 'online' THEN

            IF o.enrollment_id IS DISTINCT FROM admission
               OR o.leads_id IS NOT NULL
               OR NOT EXISTS (
                   SELECT 1
                   FROM public.enrollments_v2
                   WHERE id = admission
                     AND deleted = false
               )
            THEN
                RAISE EXCEPTION 'Invalid online booking'
                    USING ERRCODE = 'P0002';
            END IF;

        ELSE

            IF o.leads_id IS DISTINCT FROM admission
               OR o.enrollment_id IS NOT NULL
               OR NOT EXISTS (
                   SELECT 1
                   FROM public.physical_leads
                   WHERE id = admission
                     AND deleted = false
                     AND status <> 'cancelled'
               )
            THEN
                RAISE EXCEPTION 'Invalid physical booking'
                    USING ERRCODE = 'P0002';
            END IF;

        END IF;

        UPDATE public.orders_v2
        SET notes = new_notes,
            updated_at = clock_timestamp()
        WHERE id = target;

        RETURN true;

    END IF;

    IF reviewed_at IS NOT NULL THEN
        RAISE EXCEPTION 'Invalid missing-order version'
            USING ERRCODE = '22023';
    END IF;

    IF kind = 'online' THEN

        SELECT remarks INTO old_notes
        FROM public.enrollments_v2
        WHERE id = admission
          AND deleted = false
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Booking not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2
            WHERE enrollment_id = admission
              AND deleted = false
        ) THEN
            RAISE EXCEPTION 'Order now exists. Refresh first.'
                USING ERRCODE = 'PT409';
        END IF;

        IF previous_notes IS DISTINCT FROM
           coalesce(old_notes, '')
        THEN
            RAISE EXCEPTION 'Notes changed. Refresh first.'
                USING ERRCODE = 'PT409';
        END IF;

        UPDATE public.enrollments_v2
        SET remarks = new_notes
        WHERE id = admission;

    ELSE

        SELECT remarks INTO old_notes
        FROM public.physical_leads
        WHERE id = admission
          AND deleted = false
          AND status <> 'cancelled'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Booking not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.orders_v2
            WHERE leads_id = admission
              AND deleted = false
        ) THEN
            RAISE EXCEPTION 'Order now exists. Refresh first.'
                USING ERRCODE = 'PT409';
        END IF;

        IF previous_notes IS DISTINCT FROM
           coalesce(old_notes, '')
        THEN
            RAISE EXCEPTION 'Notes changed. Refresh first.'
                USING ERRCODE = 'PT409';
        END IF;

        UPDATE public.physical_leads
        SET remarks = new_notes
        WHERE id = admission;

    END IF;

    RETURN true;

END;
$function$;

ALTER FUNCTION public.save_desk_booking_notes(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, previous_notes text, new_notes text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.save_desk_booking_notes(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, previous_notes text, new_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_desk_booking_notes(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, previous_notes text, new_notes text) TO service_role;

-- -----------------------------------------------------------------------------
-- Function: public.settle_desk_commissions(selection jsonb)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 2 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_desk_commissions(selection jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  item record;
  requested integer;
  locked integer := 0;
  group_id uuid := gen_random_uuid();
  stamp timestamptz := clock_timestamp();
  total bigint;
BEGIN
  IF selection IS NULL OR jsonb_typeof(selection)<>'array' THEN
    RAISE EXCEPTION 'Select outstanding commissions.' USING ERRCODE='22023';
  END IF;
  requested := jsonb_array_length(selection);
  IF requested<1 OR requested<>(SELECT count(DISTINCT id) FROM jsonb_to_recordset(selection) AS s(id uuid)) THEN
    RAISE EXCEPTION 'Select each booking once.' USING ERRCODE='22023';
  END IF;
  -- Same lock order as moderation. A wait is followed by a fresh eligibility check.
  FOR item IN SELECT o.id FROM jsonb_to_recordset(selection) AS s(id uuid)
    JOIN public.desk_commissions c ON c.admission=s.id JOIN public.orders_v2 o ON o.id=c.invoice
    ORDER BY o.id FOR UPDATE OF o LOOP locked := locked+1; END LOOP;
  PERFORM e.id FROM jsonb_to_recordset(selection) AS s(id uuid)
    JOIN public.enrollments_v2 e ON e.id=s.id ORDER BY e.id FOR UPDATE OF e;
  PERFORM c.admission FROM jsonb_to_recordset(selection) AS s(id uuid)
    JOIN public.desk_commissions c ON c.admission=s.id ORDER BY c.admission FOR UPDATE OF c;
  IF locked<>requested OR requested<>(SELECT count(*) FROM jsonb_to_recordset(selection) AS s(id uuid,version timestamptz)
    JOIN public.desk_commission_status v ON v.admission=s.id AND v.version=s.version
    WHERE v.eligibility_status='payable') THEN
    RAISE EXCEPTION 'Selection changed, already paid or ineligible. Refresh before settling.' USING ERRCODE = 'PT409';
  END IF;
  WITH settled AS (
    UPDATE public.desk_commissions c SET settlement=group_id,paid_at=stamp,paid_by='Registrar'
    FROM jsonb_to_recordset(selection) AS s(id uuid) WHERE c.admission=s.id AND c.settlement IS NULL
    RETURNING c.amount
  ) SELECT count(*),sum(amount) INTO locked,total FROM settled;
  IF locked<>requested THEN RAISE EXCEPTION 'Settlement changed.' USING ERRCODE = 'PT409'; END IF;
  UPDATE public.orders_v2 o SET notes=public.desk_fit_history(o.id,concat_ws(E'\n',nullif(o.notes,''),'Commission paid to Priya Mam')),
    updated_at=clock_timestamp() FROM public.desk_commissions c WHERE c.invoice=o.id AND c.settlement=group_id;
  GET DIAGNOSTICS locked=ROW_COUNT;
  IF locked<>requested THEN RAISE EXCEPTION 'Could not append settlement history. Check note capacity.' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('count',locked,'total',total,'settlement',group_id);
END $function$;

ALTER FUNCTION public.settle_desk_commissions(selection jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.settle_desk_commissions(selection jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.settle_desk_commissions(selection jsonb) TO service_role;

-- -----------------------------------------------------------------------------
-- Function: public.submit_desk_details(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric)
-- Owner: postgres | SECURITY DEFINER: true | ACL: {postgres=X/postgres,service_role=X/postgres}
-- Replaced 1 custom ERRCODE '40001' -> 'PT409' (non-retryable HTTP 409)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_desk_details(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE o public.orders_v2%rowtype;
BEGIN
  SELECT * INTO STRICT o FROM public.orders_v2 WHERE id=target AND NOT deleted FOR UPDATE;
  IF reviewed_at IS NULL OR reviewed_at IS DISTINCT FROM coalesce(o.updated_at,o.created_at) THEN
    RAISE EXCEPTION 'Invoice changed. Refresh and reopen.' USING ERRCODE = 'PT409';
  END IF;
  IF length(o.notes)>17500 THEN
    UPDATE public.orders_v2 SET notes=public.desk_fit_history(target,o.notes,2500),updated_at=clock_timestamp()
      WHERE id=target RETURNING updated_at INTO reviewed_at;
  END IF;
  PERFORM public.request_desk_update(kind,admission,target,reviewed_at,learner,address,phone,fee,o.paid_amount,'');
  INSERT INTO public.desk_review_events(invoice,activity,changes)
    VALUES(target,'details',jsonb_strip_nulls(jsonb_build_object(
      'full_name',nullif(trim(learner),coalesce(o.full_name,'')),
      'email',nullif(trim(address),coalesce(o.email,'')),
      'whatsapp_number',nullif(trim(phone),coalesce(o.whatsapp_number,'')),
      'locked_price',nullif(fee,o.locked_price))));
  RETURN true;
END $function$;

ALTER FUNCTION public.submit_desk_details(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.submit_desk_details(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_desk_details(kind text, admission uuid, target uuid, reviewed_at timestamp with time zone, learner text, address text, phone text, fee numeric) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
