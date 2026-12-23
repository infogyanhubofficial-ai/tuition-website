-- Guarded rollback for 202612230043_email_management_foundation.sql
-- Only run when no live email jobs/consents need preservation.
BEGIN;

DROP FUNCTION IF EXISTS public.suppress_contact_and_cancel_marketing(uuid, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.reserve_email_quota(text, text, text, integer, integer);
DROP FUNCTION IF EXISTS public.claim_email_jobs(integer, uuid, integer);

DROP TABLE IF EXISTS public.email_quota_usage;
DROP TABLE IF EXISTS public.email_deliveries;
DROP TABLE IF EXISTS public.email_jobs;
DROP TABLE IF EXISTS public.email_campaigns;
DROP TABLE IF EXISTS public.email_automation_rules;
DROP TABLE IF EXISTS public.email_templates;
DROP TABLE IF EXISTS public.email_settings;
DROP TABLE IF EXISTS public.email_consents;
DROP TABLE IF EXISTS public.email_contact_sources;
DROP TABLE IF EXISTS public.email_contacts;

NOTIFY pgrst, 'reload schema';
COMMIT;
