-- #3289: additive, read-only computed field for the Home inventory scan.
-- Remove only three historical receipt payloads that Home does not consume.
-- Keep the original column and every canonical provider, approval and recovery
-- receipt unchanged. Other readers must continue to request error_messages.
CREATE FUNCTION public.studio_home_overview_error_messages(p public.platform_outputs)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT CASE WHEN pg_catalog.jsonb_typeof(p.error_messages) = 'object'
    THEN p.error_messages - ARRAY['SM_Scheduling_Approval_Preflight_v1',
      'Studio_3466_Owner_Creative_Copy_Repair_v1',
      'Studio_3466_Grand_Central_Rights_Responsibility_v1']::text[]
    ELSE p.error_messages END
$$;
REVOKE ALL ON FUNCTION public.studio_home_overview_error_messages(public.platform_outputs) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_home_overview_error_messages(public.platform_outputs) TO service_role;
NOTIFY pgrst, 'reload schema';
