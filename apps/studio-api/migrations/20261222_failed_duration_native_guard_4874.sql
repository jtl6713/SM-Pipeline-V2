-- #4874: prove the installed ordinary native claim accepts the same held
-- correction INSIDE the reservation transaction. No provider request.
-- A historical stricter claim definition may reject the publishing-only hold;
-- do not leave an open corrective claim stranded in that case.
CREATE OR REPLACE FUNCTION public.studio_4874_reserve_duration_correction_guarded(
 p_output_id uuid,p_old_claim_id uuid,p_new_claim_id uuid,p_expected_updated_at timestamptz,
 p_renderer_commit text,p_verified_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' SET statement_timeout='10s'
AS $fn$
DECLARE saved jsonb; current_row jsonb; n public.studio_render_claims_4403%ROWTYPE; native jsonb;
BEGIN
 saved:=public.studio_4874_reserve_duration_correction(p_output_id,p_old_claim_id,p_new_claim_id,p_expected_updated_at,p_renderer_commit,p_verified_at);
 IF saved->>'accepted' IS DISTINCT FROM 'true' THEN RETURN saved; END IF;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE id=p_output_id;
 SELECT * INTO n FROM public.studio_render_claims_4403 WHERE claim_id=p_new_claim_id AND output_id=p_output_id;
 IF NOT FOUND OR n.state IS DISTINCT FROM 'claimed' OR n.retry_of IS DISTINCT FROM p_old_claim_id
 OR current_row->>'do_not_publish' IS DISTINCT FROM 'true' OR current_row->>'auto_publish_enabled' IS DISTINCT FROM 'false'
 OR current_row->>'publish_hold_reason' IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.'
 THEN RAISE EXCEPTION 'duration_correction_native_identity_unverified'; END IF;
 -- The ordinary native claim's idempotent branch never launches a renderer.
 -- All native source, provider, creative, and hold checks run before it.
 native:=public.studio_4403_render_claim(p_output_id,p_new_claim_id,current_row,n.group_key,n.payload,'claim');
 IF native->>'accepted' IS DISTINCT FROM 'true' OR native->>'replayed' IS DISTINCT FROM 'true'
 OR native->'claim'->>'claim_id' IS DISTINCT FROM p_new_claim_id::text
 OR native->'claim'->>'state' IS DISTINCT FROM 'claimed'
 THEN RAISE EXCEPTION 'duration_correction_native_replay_denied'; END IF;
 RETURN saved||jsonb_build_object('native_claim_revalidated',true);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4874_reserve_duration_correction_guarded(uuid,uuid,uuid,timestamptz,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4874_reserve_duration_correction_guarded(uuid,uuid,uuid,timestamptz,text,timestamptz) TO service_role;
