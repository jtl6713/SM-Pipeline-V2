-- #5098: preserve verified oversized legacy preflight receipts in the
-- read-only management projection, without transferring their full signature.
-- SQL hashes the UTF-8 bytes of the original stored signature; the Worker
-- checks the digest of the complete current fingerprint before using it.
-- No canonical output rows, holds or provider state are changed.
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
       AND pg_catalog.jsonb_typeof(p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1' -> 'signature') = 'string'
      THEN pg_catalog.jsonb_build_object(
        'SM_Scheduling_Approval_Preflight_v1',
        CASE WHEN pg_catalog.octet_length(p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1' ->> 'signature') <= 4096
          THEN p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1'
          ELSE pg_catalog.jsonb_set(
            p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1',
            ARRAY['signature']::text[],
            pg_catalog.to_jsonb('sha256:' || pg_catalog.encode(
              pg_catalog.sha256(pg_catalog.convert_to(
                p.error_messages -> 'SM_Scheduling_Approval_Preflight_v1' ->> 'signature', 'UTF8'
              )), 'hex'
            )), false
          )
        END
      )
      ELSE '{}'::jsonb
    END
  END
$$;
REVOKE ALL ON FUNCTION public.studio_management_scan_error_messages(public.platform_outputs) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_management_scan_error_messages(public.platform_outputs) TO service_role;
NOTIFY pgrst, 'reload schema';
