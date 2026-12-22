-- Only after both witnesses are OFF and no protected deployment is active.
-- Candidate rollback; never automatically run on an ambiguous deployment.
BEGIN;
SET LOCAL lock_timeout='750ms';
SET LOCAL statement_timeout='15s';
DROP FUNCTION public.studio_home_scoped_revision_5098(text[]);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['platform_outputs','idea_candidates','content_profiles','content_items','production_requests','carousel_slides','exception_recovery_messages'] LOOP
   EXECUTE format('DROP TRIGGER home5098_i ON public.%I',t);
   EXECUTE format('DROP TRIGGER home5098_u ON public.%I',t);
   EXECUTE format('DROP TRIGGER home5098_d ON public.%I',t);
   EXECUTE format('DROP TRIGGER home5098_t ON public.%I',t);
 END LOOP;
END $$;
DROP FUNCTION studio_home_revision_5098.capture();
DROP FUNCTION studio_home_revision_5098.stamp(integer[]);
DROP FUNCTION studio_home_revision_5098.profile_slot(uuid);
DROP TABLE studio_home_revision_5098.quarantine;
DROP TABLE studio_home_revision_5098.stripes;
DROP SCHEMA studio_home_revision_5098;
COMMIT;
