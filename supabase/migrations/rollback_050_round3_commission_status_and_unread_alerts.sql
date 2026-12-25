BEGIN;

-- Rollback for Migration 050 (non-destructive to financial/admission/email data).
DROP INDEX IF EXISTS public.idx_email_failures_unread;
DROP FUNCTION IF EXISTS public.admin_update_desk_commission(uuid, integer, text, text, text, boolean, text, text);

ALTER TABLE public.desk_commissions
  DROP CONSTRAINT IF EXISTS desk_commissions_status_override_check;

NOTIFY pgrst, 'reload schema';

COMMIT;
