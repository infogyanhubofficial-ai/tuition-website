BEGIN;

-- Called only after order authorization. Lock in the same order as verification.
-- Recheck inside the proof transaction, even after a successful preview.
CREATE FUNCTION public.checkout_service_state(target_order uuid, expected_version timestamptz)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  o public.orders_v2%ROWTYPE;
  confirmed boolean;
BEGIN
  SELECT * INTO o FROM public.orders_v2
    WHERE id = target_order AND deleted = false FOR UPDATE;
  IF NOT FOUND OR o.pending_amount <> 0 OR o.paid_amount < 0
     OR o.locked_price NOT BETWEEN 0.01 AND 99999999.99
     OR o.remaining_amount IS DISTINCT FROM o.locked_price - o.paid_amount
     OR o.remaining_amount <= 0 THEN RETURN 'blocked'; END IF;

  IF o.order_type IN ('Online Course','enrollment') AND o.leads_id IS NULL THEN
    SELECT e.is_confirmed INTO confirmed
      FROM public.enrollments_v2 e JOIN public.course_batches_v2 b ON b.id = e.batch_id
      WHERE e.id = o.enrollment_id AND NOT e.deleted
        AND (e.user_id IS NULL OR e.user_id = o.user_id)
      FOR SHARE OF e, b;
    IF NOT FOUND OR EXISTS (SELECT FROM public.orders_v2
      WHERE enrollment_id = o.enrollment_id AND id <> o.id AND NOT deleted)
      THEN RETURN 'blocked'; END IF;
  ELSIF o.order_type = 'Physical Class' AND o.enrollment_id IS NULL THEN
    SELECT p.is_confirmed INTO confirmed
      FROM public.physical_leads p JOIN public.physicalcourses c ON c.id = p.course_id
      WHERE p.id = o.leads_id AND NOT p.deleted AND p.status <> 'cancelled'
        AND p.batch_no IS NOT NULL
      FOR SHARE OF p, c;
    IF NOT FOUND OR EXISTS (SELECT FROM public.orders_v2
      WHERE leads_id = o.leads_id AND id <> o.id AND NOT deleted)
      THEN RETURN 'blocked'; END IF;
  ELSIF o.order_type IN ('recording','other') AND o.enrollment_id IS NULL AND o.leads_id IS NULL THEN
    RETURN 'standard';
  ELSE
    RETURN 'blocked';
  END IF;

  IF EXISTS (SELECT FROM public.desk_review_events WHERE invoice = o.id AND resolution IS NULL)
     OR public.desk_has_pending_request(o.notes) THEN RETURN 'blocked'; END IF;
  IF o.paid_amount = 0 THEN RETURN 'standard'; END IF;

  IF confirmed IS NOT TRUE OR o.status IS DISTINCT FROM 'verified'
     OR expected_version IS NULL OR expected_version IS DISTINCT FROM coalesce(o.updated_at,o.created_at)
     OR btrim(coalesce(o.order_name,'')) = '' THEN RETURN 'blocked'; END IF;
  IF length(btrim(coalesce(o.full_name,''))) < 3
     OR length(regexp_replace(regexp_replace(coalesce(o.whatsapp_number,''),'^[+]977',''),'[^0-9]','','g')) < 10
     OR coalesce(o.email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR lower(o.email) IN ('unknown@gmail.com','student@example.com')
     THEN RETURN 'contact'; END IF;
  RETURN 'remaining';
END $$;

-- Keep 007's original ownership, guest expiry, pricing and proof append logic private.
ALTER FUNCTION public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid)
  RENAME TO submit_checkout_payment_proof_007;
REVOKE ALL ON FUNCTION public.submit_checkout_payment_proof_007(uuid,uuid,text,numeric,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.submit_checkout_payment_proof(
  target_order uuid, account_id uuid, checkout_hash text, quoted_amount numeric,
  proof_file uuid, expected_version timestamptz DEFAULT NULL
) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  state text;
BEGIN
  state := public.checkout_service_state(target_order,expected_version);
  IF state IS NULL OR state NOT IN ('standard','remaining')
     OR (expected_version IS NOT NULL AND state <> 'remaining') THEN RETURN NULL; END IF;
  RETURN public.submit_checkout_payment_proof_007(target_order,account_id,checkout_hash,quoted_amount,proof_file);
END $$;

REVOKE ALL ON FUNCTION public.checkout_service_state(uuid,timestamptz),
  public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid,timestamptz)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_service_state(uuid,timestamptz),
  public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid,timestamptz)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
