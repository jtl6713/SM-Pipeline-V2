-- Read-only receipt projection for Past Due, Failure, In Production, Factory,
-- and profile-summary management scans. Drop the three historical documents
-- Home already excludes, but keep a compact scheduling preflight so Factory
-- review cards can still verify a short signature. Oversized signatures are
-- omitted: they cannot match the current compact signature and must not be
-- downloaded on every inventory scan. Exact action reads stay on error_messages.
CREATE FUNCTION public.studio_management_scan_error_messages(p public.platform_outputs)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN pg_catalog.jsonb_typeof(p.error_messages) IS DISTINCT FROM 'object' THEN p.error_messages
    ELSE (
      p.error_messages - ARRAY[
        'SM_Scheduling_Approval_Preflight_v1',
        'Studio_3466_Owner_Creative_Copy_Repair_v1',
        'Studio_3466_Grand_Central_Rights_Responsibility_v1'
      ]::text[]
    ) || CASE
      WHEN pg_catalog.jsonb_typeof(p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1') = 'object'
       AND pg_catalog.octet_length(COALESCE(p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1' ->> 'signature', '')) <= 4096
      THEN pg_catalog.jsonb_build_object(
        'SM_Scheduling_Approval_Preflight_v1',
        p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1'
      )
      ELSE '{}'::jsonb
    END
  END
$$;
REVOKE ALL ON FUNCTION public.studio_management_scan_error_messages(public.platform_outputs) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_management_scan_error_messages(public.platform_outputs) TO service_role;
NOTIFY pgrst, 'reload schema';
