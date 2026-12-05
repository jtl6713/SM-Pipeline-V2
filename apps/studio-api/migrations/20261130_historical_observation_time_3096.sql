-- #3096 evidence time comes from the canonical database, not a host clock.
CREATE OR REPLACE FUNCTION public.studio_3096_historical_observation_time()
RETURNS timestamptz LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $fn$ SELECT pg_catalog.transaction_timestamp(); $fn$;
REVOKE ALL ON FUNCTION public.studio_3096_historical_observation_time() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_historical_observation_time() TO service_role;
NOTIFY pgrst,'reload schema';
