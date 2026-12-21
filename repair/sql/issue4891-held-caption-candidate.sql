-- #4891 held caption-only candidate. NOT a production migration.
-- Exactly the 26 inventoried held outputs. No provider, rerender or hold release.
BEGIN;
CREATE TABLE public.factory_held_caption_4891 (
 operation_id uuid PRIMARY KEY, output_id uuid UNIQUE NOT NULL, output_number int NOT NULL,
 profile_id uuid NOT NULL, content_item_id uuid NOT NULL, expected_updated_at timestamptz NOT NULL,
 caption_sha256 text NOT NULL, artifact_sha256 text NOT NULL, review_receipt_id text NOT NULL,
 original_hold jsonb NOT NULL, applied_at timestamptz NOT NULL
);
ALTER TABLE public.factory_held_caption_4891 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.factory_held_caption_4891 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.factory_held_caption_4891 TO service_role;
CREATE POLICY held_caption_service_4891 ON public.factory_held_caption_4891 FOR ALL TO service_role USING(true) WITH CHECK(true);
-- Same source-review trust boundary as narration: only the protected release
-- authority may install an independently reviewed immutable receipt.
CREATE TABLE public.factory_held_caption_review_4891 (
 review_receipt_id text PRIMARY KEY CHECK(review_receipt_id ~ '^[A-Za-z0-9_-]{8,128}$'),
 output_id uuid NOT NULL REFERENCES public.platform_outputs(id),
 profile_id uuid NOT NULL, content_item_id uuid NOT NULL, market_name text NOT NULL,
 caption_sha256 text NOT NULL CHECK(caption_sha256 ~ '^[a-f0-9]{64}$'),
 artifact_sha256 text NOT NULL CHECK(artifact_sha256 ~ '^[a-f0-9]{64}$'),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[a-f0-9]{64}$'),
 reviewed_by text NOT NULL CHECK(length(btrim(reviewed_by)) BETWEEN 1 AND 300),
 reviewed_at timestamptz NOT NULL
);
ALTER TABLE public.factory_held_caption_review_4891 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.factory_held_caption_review_4891 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.factory_held_caption_review_4891 TO service_role;
CREATE POLICY held_caption_review_read_4891 ON public.factory_held_caption_review_4891 FOR SELECT TO service_role USING(true);
CREATE FUNCTION public.studio_4891_held_caption_artifact(p_output uuid)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' STABLE AS $$
 SELECT encode(sha256(convert_to(jsonb_build_object('id',o.id,'profile',o.content_profile_id,'content',o.content_item_id,
 'final',o.final_file_url,'preview',o.studio_preview_url,'publish_asset',o.publish_asset_url,'thumbnail',o.thumbnail_url,
 'revision',o.asset_set_revision,'job',o.remotion_job_id,'manifest',o.creative_render_manifest,
 'selected',o.selected_assets,'clips',o.render_clip_list)::text,'UTF8')),'hex')
 FROM public.platform_outputs o WHERE o.id=p_output AND coalesce(o.final_file_url,'')<>'' AND coalesce(o.thumbnail_url,'')<>''
$$;
CREATE FUNCTION public.studio_4891_held_caption_receipt(p_operation uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' STABLE AS $$
 SELECT jsonb_build_object('operation_id',r.operation_id,'output_number',r.output_number,'caption_sha256',r.caption_sha256,
 'artifact_sha256',r.artifact_sha256,'publishing_authorized',false,'review_required',true,'verified',
 o.output_number=r.output_number AND o.content_item_id=r.content_item_id AND o.content_profile_id=r.profile_id
 AND encode(sha256(convert_to(o.output_caption,'UTF8')),'hex')=r.caption_sha256
 AND public.studio_4891_held_caption_artifact(o.id)=r.artifact_sha256
 AND EXISTS(SELECT 1 FROM public.factory_held_caption_review_4891 q WHERE q.review_receipt_id=r.review_receipt_id
 AND q.output_id=r.output_id AND q.profile_id=r.profile_id AND q.content_item_id=r.content_item_id
 AND q.caption_sha256=r.caption_sha256 AND q.artifact_sha256=r.artifact_sha256)
 AND o.do_not_publish AND o.auto_publish_enabled IS FALSE AND o.publish_status='Not Ready'
 AND o.output_status='Ready for Review' AND o.render_status='Rendered' AND o.review_status IS NULL
 AND r.original_hold=jsonb_build_object('source',o.publish_hold_source,'reason',o.publish_hold_reason)
 AND o.published_at IS NULL AND coalesce(o.platform_post_url,'')=''
 AND o.scheduled_post_date IS NULL AND o.studio_scheduled_at IS NULL AND o.youtube_scheduled_publish_at IS NULL)
 FROM public.factory_held_caption_4891 r JOIN public.platform_outputs o ON o.id=r.output_id WHERE operation_id=p_operation
$$;
CREATE FUNCTION public.studio_4891_fill_held_caption(p_operation uuid,p_number int,p_output uuid,p_profile uuid,p_content uuid,
 p_expected_updated_at timestamptz,p_proof jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_held_caption_4891%ROWTYPE;
 caption text; market text; caption_hash text; artifact_hash text; bag jsonb; stamp timestamptz:=clock_timestamp();
BEGIN
 IF p_number IS NULL OR p_number NOT IN (12914,12915,12916,12919,12922,12926,12928,12933,12934,12935,12938,12939,
 12999,13000,13001,13002,13003,13004,13005,13009,13011,13012,13013,13014,13015,13016)
 OR p_operation IS NULL OR p_output IS NULL OR p_profile IS NULL OR p_content IS NULL OR p_expected_updated_at IS NULL
 OR jsonb_typeof(p_proof) IS DISTINCT FROM 'object' OR octet_length(p_proof::text)>2500
 OR coalesce(p_proof->>'review_receipt_id','') !~ '^[A-Za-z0-9_-]{8,128}$'
 OR coalesce(p_proof->>'caption_sha256','') !~ '^[a-f0-9]{64}$'
 OR coalesce(p_proof->>'artifact_sha256','') !~ '^[a-f0-9]{64}$'
 OR p_proof->'caption_verified' IS DISTINCT FROM 'true'::jsonb OR p_proof->'visuals_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_proof->'narration_verified' IS DISTINCT FROM 'true'::jsonb OR p_proof->'rights_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_proof->'branding_verified' IS DISTINCT FROM 'true'::jsonb OR p_proof->'location_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_proof->>'provider_outcome' IS DISTINCT FROM 'confirmed_no_external_post'
 THEN RETURN jsonb_build_object('accepted',false,'reason','exact_review_evidence_required'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output AND output_number=p_number FOR UPDATE;
 IF NOT FOUND OR o.content_profile_id IS DISTINCT FROM p_profile OR o.content_item_id IS DISTINCT FROM p_content
 THEN RETURN jsonb_build_object('accepted',false,'reason','identity_unverified'); END IF;
 SELECT * INTO r FROM public.factory_held_caption_4891 WHERE operation_id=p_operation;
 IF FOUND THEN
  IF r.output_id IS DISTINCT FROM p_output OR r.output_number IS DISTINCT FROM p_number OR r.profile_id IS DISTINCT FROM p_profile
  OR r.content_item_id IS DISTINCT FROM p_content OR r.expected_updated_at IS DISTINCT FROM p_expected_updated_at
  OR r.caption_sha256 IS DISTINCT FROM p_proof->>'caption_sha256' OR r.artifact_sha256 IS DISTINCT FROM p_proof->>'artifact_sha256'
  OR r.review_receipt_id IS DISTINCT FROM p_proof->>'review_receipt_id'
  THEN RETURN jsonb_build_object('accepted',false,'reason','changed_replay'); END IF;
  RETURN jsonb_build_object('accepted',public.studio_4891_held_caption_receipt(p_operation)->'verified'='true'::jsonb,'replayed',true);
 END IF;
 SELECT btrim(c.extras->>'Caption'),p.market_name INTO caption,market FROM public.content_items c
 JOIN public.content_profiles p ON p.id=c.content_profile_id WHERE c.id=p_content AND p.id=p_profile;
 IF NOT FOUND OR coalesce(market,'')='' OR market IS DISTINCT FROM p_proof->>'market'
 OR coalesce(octet_length(caption),0) NOT BETWEEN 1 AND 4000
 THEN RETURN jsonb_build_object('accepted',false,'reason','parent_copy_unverified'); END IF;
 caption_hash:=encode(sha256(convert_to(caption,'UTF8')),'hex');
 artifact_hash:=public.studio_4891_held_caption_artifact(o.id);
 IF caption_hash IS DISTINCT FROM p_proof->>'caption_sha256' OR artifact_hash IS DISTINCT FROM p_proof->>'artifact_sha256'
 THEN RETURN jsonb_build_object('accepted',false,'reason','reviewed_copy_or_artifact_changed'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.factory_held_caption_review_4891 q
 WHERE q.review_receipt_id=p_proof->>'review_receipt_id' AND q.output_id=p_output
 AND q.profile_id=p_profile AND q.content_item_id=p_content AND q.market_name=market
 AND q.caption_sha256=caption_hash AND q.artifact_sha256=artifact_hash)
 THEN RETURN jsonb_build_object('accepted',false,'reason','trusted_review_missing_or_changed'); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF o.updated_at IS DISTINCT FROM p_expected_updated_at OR coalesce(btrim(o.output_caption),'')<>''
 OR o.output_status IS DISTINCT FROM 'Ready for Review' OR o.render_status IS DISTINCT FROM 'Rendered' OR o.review_status IS NOT NULL
 OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false
 OR o.publish_hold_source IS DISTINCT FROM 'pipeline'
 OR o.publish_hold_reason IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.'
 OR coalesce(o.test_run_id,'')<>'' OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>''
 OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
 OR o.publish_next_retry_at IS NOT NULL OR o.publish_retry_eligible IS TRUE
 OR coalesce(o.platform_publish_response,'{}'::jsonb)<>'{}'::jsonb
 OR coalesce(o.youtube_stage,'') NOT IN ('','Not Started','Not Ready')
 OR coalesce(o.tiktok_draft_status,'') NOT IN ('','Not Started','Not Ready')
 OR coalesce(o.fb_publish_status,'') NOT IN ('','Not Started','Not Ready')
 OR coalesce(o.ig_carousel_status,'') NOT IN ('','Not Started','Not Ready')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID','IG_Container_ID','IG_Media_ID',
 'IG_Story_Container_ID','FB_Video_ID','TikTok_Publish_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At',
 'Publish_Locked_At','Publish_Locked_By','SM_Factory_Supabase_Approval_Receipt','SM_Factory_Held_Review_Receipt',
 'Studio_Render_Review_Hold_ID','Studio_Narration_Correction_4891']) k WHERE coalesce(bag->>k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k WHERE coalesce(bag->>k,'0') NOT IN ('','0'))
 OR lower(coalesce(bag->>'Studio_Render_Review_Hold_Active','false')) NOT IN ('','false','0')
 OR bag->'Studio_R4_Render_Claim_4403'->>'state' IN ('claimed','attached')
 OR bag->'Studio_Selected_Photo_Render_Claim'->>'state' IN ('claimed','attached')
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 c WHERE c.output_id=o.id AND c.state IN ('claimed','attached'))
 OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 m WHERE m.output_id=o.id AND m.state IN ('accepted','claimed','attached','needs_attention'))
 OR EXISTS(SELECT 1 FROM public.factory_narration_correction_4891 c WHERE c.output_id=o.id)
 OR (o.platform='TikTok' AND EXISTS(SELECT 1 FROM public.tiktok_handoff_claims t WHERE t.output_record_id=o.airtable_record_id))
 OR EXISTS(SELECT 1 FROM public.factory_held_caption_4891 c WHERE c.output_id=o.id)
 THEN RETURN jsonb_build_object('accepted',false,'reason','held_row_changed_or_protected'); END IF;
 INSERT INTO public.factory_held_caption_4891(operation_id,output_id,output_number,profile_id,content_item_id,expected_updated_at,
 caption_sha256,artifact_sha256,review_receipt_id,original_hold,applied_at)
 VALUES(p_operation,p_output,p_number,p_profile,p_content,p_expected_updated_at,caption_hash,artifact_hash,p_proof->>'review_receipt_id',
 jsonb_build_object('source',o.publish_hold_source,'reason',o.publish_hold_reason),stamp);
 -- Intentionally no status, scheduling, metadata bag, parent, or media mutation.
 UPDATE public.platform_outputs SET output_caption=caption,updated_at=stamp WHERE id=p_output;
 IF public.studio_4891_held_caption_receipt(p_operation)->'verified' IS DISTINCT FROM 'true'::jsonb
 THEN RAISE EXCEPTION 'held caption readback failed'; END IF;
 RETURN jsonb_build_object('accepted',true,'replayed',false,'output_number',p_number,'publishing_authorized',false,'review_required',true);
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_held_caption_artifact(uuid),public.studio_4891_held_caption_receipt(uuid),
public.studio_4891_fill_held_caption(uuid,int,uuid,uuid,uuid,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_held_caption_artifact(uuid),public.studio_4891_held_caption_receipt(uuid),
public.studio_4891_fill_held_caption(uuid,int,uuid,uuid,uuid,timestamptz,jsonb) TO service_role;
COMMIT;
