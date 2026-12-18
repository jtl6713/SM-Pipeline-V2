-- Keep Factory scan receipts for every signature the writer will stamp.
-- The previous 4096-byte ceiling used octet_length while the writer compared
-- JavaScript UTF-16 length, so a valid multibyte caption could be stored and
-- then omitted from the Factory projection. 262144 UTF-8 bytes covers a full
-- platform caption plus media URLs and still drops multi-megabyte historical
-- signatures that cannot match the current fingerprint.
CREATE OR REPLACE FUNCTION public.studio_management_scan_error_messages(p public.platform_outputs)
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
       AND pg_catalog.octet_length(COALESCE(p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1' ->> 'signature', '')) <= 262144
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
