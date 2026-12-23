-- Rollback for 202612230042_remaining_payment_guard.sql
-- Only run after quiescing writes and reverting app code that passes expected_version.
BEGIN;

DROP FUNCTION IF EXISTS public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid,timestamptz);

ALTER FUNCTION public.submit_checkout_payment_proof_007(uuid,uuid,text,numeric,uuid)
  RENAME TO submit_checkout_payment_proof;

REVOKE ALL ON FUNCTION public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid)
  TO service_role;

DROP FUNCTION IF EXISTS public.checkout_service_state(uuid,timestamptz);

NOTIFY pgrst, 'reload schema';
COMMIT;
