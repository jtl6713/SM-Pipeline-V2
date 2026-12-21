-- Supabase production defaults grant service_role all privileges on new tables.
-- Preserve the retry history as append-only even with those defaults.
BEGIN;
REVOKE ALL ON public.studio_3094_qa_retry_history FROM service_role;
GRANT SELECT,INSERT ON public.studio_3094_qa_retry_history TO service_role;
COMMIT;
