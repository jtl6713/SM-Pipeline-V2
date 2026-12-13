-- #3094 / #2593 follow-up to 20261213_quality_complete_fanout_lifecycle_gate.sql.
-- The first migration REVOKEs generic PUBLIC/anon/authenticated EXECUTE.
-- Triggers and their invoked validation function run as the authorized writer,
-- so the Supabase Data API service_role MUST explicitly execute them.
-- Production independently verified at 06:22 UTC: service_role=true,
-- anon=false, authenticated=false. No permission on table/data is changed.
GRANT EXECUTE ON FUNCTION public.studio_quality_committed_fanout_20261213(uuid,uuid,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.studio_guard_fanout_promotion_20261213() TO service_role;
GRANT EXECUTE ON FUNCTION public.studio_guard_fanout_factory_20261213() TO service_role;
