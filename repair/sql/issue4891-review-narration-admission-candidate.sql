-- #4891 candidate only: stage an isolated narration/caption correction for a
-- never-dispatched review output. NOT a production migration or a render launch.
-- The scheduled/already-approved case is deliberately excluded. Original media,
-- shared parent, siblings, schedule fields and existing hold provenance survive.
BEGIN;
CREATE TABLE public.factory_narration_correction_4891 (
 revision_id uuid PRIMARY KEY,
 output_id uuid NOT NULL UNIQUE REFERENCES public.platform_outputs(id),
 output_record_id text NOT NULL,
 output_number int NOT NULL,
 content_item_id uuid NOT NULL,
 profile_id uuid NOT NULL,
 actor text NOT NULL,
 expected_updated_at timestamptz NOT NULL,
 intent jsonb NOT NULL CHECK (jsonb_typeof(intent)='object'),
 provider_evidence jsonb NOT NULL CHECK (jsonb_typeof(provider_evidence)='object'),
 original_copy jsonb NOT NULL,
 original_artifact jsonb NOT NULL,
 original_hold jsonb NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state text NOT NULL DEFAULT 'held_pending_narration' CHECK(state='held_pending_narration')
);
-- Candidate fixture index; production rollout must confirm an existing equivalent
-- or install it via the protected low-impact index migration before admission.
CREATE INDEX IF NOT EXISTS studio_4891_tiktok_handoff_output_idx ON public.tiktok_handoff_claims(output_record_id);
ALTER TABLE public.factory_narration_correction_4891 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.factory_narration_correction_4891 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.factory_narration_correction_4891 TO service_role;
CREATE POLICY factory_narration_correction_service_4891 ON public.factory_narration_correction_4891
 FOR ALL TO service_role USING(true) WITH CHECK(true);

-- Only rows explicitly owned by the staged receipt enter this protection.
-- A future independently tested Runner transaction must extend the state machine
-- before a staged correction can launch or complete. No generic hold escape.
CREATE FUNCTION public.studio_4891_guard_staged_narration() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF OLD.error_messages->'Studio_Narration_Correction_4891'->>'state' IS DISTINCT FROM 'held_pending_narration' THEN RETURN NEW; END IF;
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.airtable_record_id IS DISTINCT FROM OLD.airtable_record_id
 OR NEW.content_item_id IS DISTINCT FROM OLD.content_item_id OR NEW.content_profile_id IS DISTINCT FROM OLD.content_profile_id
 OR NEW.output_number IS DISTINCT FROM OLD.output_number OR NEW.platform IS DISTINCT FROM OLD.platform
 OR NEW.format IS DISTINCT FROM OLD.format OR NEW.output_title IS DISTINCT FROM OLD.output_title
 OR NEW.studio_effective_voiceover_mode IS DISTINCT FROM OLD.studio_effective_voiceover_mode
 OR NEW.output_status IS DISTINCT FROM 'Changes Requested' OR NEW.review_status IS DISTINCT FROM 'Changes Requested'
 OR NEW.render_status IS DISTINCT FROM 'Rendered' OR NEW.publish_status IS DISTINCT FROM 'Not Ready'
 OR NEW.do_not_publish IS DISTINCT FROM true OR NEW.auto_publish_enabled IS DISTINCT FROM false
 OR NEW.publish_retry_eligible IS DISTINCT FROM false
 OR NEW.publish_hold_source IS DISTINCT FROM OLD.publish_hold_source OR NEW.publish_hold_reason IS DISTINCT FROM OLD.publish_hold_reason
 OR NEW.scheduled_post_date IS NOT NULL OR NEW.studio_scheduled_at IS NOT NULL OR NEW.youtube_scheduled_publish_at IS NOT NULL
 OR NEW.published_at IS NOT NULL OR coalesce(NEW.platform_post_url,'')<>''
 OR NEW.platform_publish_response IS DISTINCT FROM OLD.platform_publish_response
 OR NEW.publish_next_retry_at IS NOT NULL OR NEW.youtube_stage IS DISTINCT FROM OLD.youtube_stage
 OR NEW.tiktok_draft_status IS DISTINCT FROM OLD.tiktok_draft_status OR NEW.fb_publish_status IS DISTINCT FROM OLD.fb_publish_status
 OR NEW.ig_carousel_status IS DISTINCT FROM OLD.ig_carousel_status
 OR NEW.output_caption IS DISTINCT FROM OLD.output_caption OR NEW.output_hashtags IS DISTINCT FROM OLD.output_hashtags
 OR NEW.final_file_url IS DISTINCT FROM OLD.final_file_url OR NEW.studio_preview_url IS DISTINCT FROM OLD.studio_preview_url
 OR NEW.publish_asset_url IS DISTINCT FROM OLD.publish_asset_url OR NEW.thumbnail_url IS DISTINCT FROM OLD.thumbnail_url
 OR NEW.remotion_job_id IS DISTINCT FROM OLD.remotion_job_id OR NEW.remotion_props IS DISTINCT FROM OLD.remotion_props
 OR NEW.selected_assets IS DISTINCT FROM OLD.selected_assets OR NEW.render_clip_list IS DISTINCT FROM OLD.render_clip_list
 OR NEW.creative_render_manifest IS DISTINCT FROM OLD.creative_render_manifest
 OR NEW.asset_set_revision IS DISTINCT FROM OLD.asset_set_revision
 OR NEW.error_messages IS DISTINCT FROM OLD.error_messages
 THEN RAISE EXCEPTION '4891 pending narration correction owns selected output' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_guard_staged_narration() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER studio_4891_guard_staged_narration BEFORE UPDATE ON public.platform_outputs
 FOR EACH ROW WHEN (OLD.do_not_publish AND OLD.output_status='Changes Requested'
 AND OLD.review_status='Changes Requested' AND OLD.render_status='Rendered')
 EXECUTE FUNCTION public.studio_4891_guard_staged_narration();

CREATE FUNCTION public.studio_4891_stage_review_narration(
 p_revision uuid,p_record text,p_number int,p_profile uuid,p_content uuid,
 p_expected_updated_at timestamptz,p_actor text,p_intent jsonb,p_provider_evidence jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_narration_correction_4891%ROWTYPE;
 bag jsonb; marker jsonb; stamp timestamptz:=clock_timestamp();
BEGIN
 IF p_revision IS NULL OR coalesce(p_record,'') !~ '^rec[A-Za-z0-9]{14}$'
 OR p_number IS NULL OR p_number<=0 OR p_profile IS NULL OR p_content IS NULL OR p_expected_updated_at IS NULL
 OR coalesce(length(btrim(p_actor)),0) NOT BETWEEN 1 AND 300
 OR jsonb_typeof(p_intent) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_provider_evidence) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_identity'); END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_intent))<>3
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['caption','hashtags','narration']) k
   WHERE jsonb_typeof(p_intent->k) IS DISTINCT FROM 'string' OR octet_length(btrim(p_intent->>k)) NOT BETWEEN 1 AND 4000)
 OR octet_length(p_intent->>'hashtags')>500
 OR p_provider_evidence->>'outcome' IS DISTINCT FROM 'confirmed_no_external_post'
 OR p_provider_evidence->>'source' IS DISTINCT FROM 'canonical_never_dispatched'
 OR p_provider_evidence->>'output_record_id' IS DISTINCT FROM p_record
 OR p_provider_evidence->>'observed_updated_at' IS NULL
 OR (p_provider_evidence->>'observed_updated_at')::timestamptz IS DISTINCT FROM p_expected_updated_at
 OR octet_length(p_provider_evidence::text)>1500
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_intent_or_provider_evidence'); END IF;

 SELECT * INTO o FROM public.platform_outputs WHERE airtable_record_id=p_record FOR UPDATE;
 IF NOT FOUND OR o.output_number IS DISTINCT FROM p_number OR o.content_profile_id IS DISTINCT FROM p_profile
 OR o.content_item_id IS DISTINCT FROM p_content
 THEN RETURN jsonb_build_object('accepted',false,'reason','identity_changed'); END IF;
 SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE revision_id=p_revision;
 IF FOUND THEN
  IF r.output_id IS DISTINCT FROM o.id OR r.actor IS DISTINCT FROM p_actor
  OR r.expected_updated_at IS DISTINCT FROM p_expected_updated_at OR r.intent IS DISTINCT FROM p_intent
  OR r.provider_evidence IS DISTINCT FROM p_provider_evidence
  THEN RETURN jsonb_build_object('accepted',false,'reason','revision_conflict'); END IF;
  RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'state',r.state,'replayed',true);
 END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF o.updated_at IS DISTINCT FROM p_expected_updated_at
 OR o.output_status IS DISTINCT FROM 'Ready for Review' OR o.render_status IS DISTINCT FROM 'Rendered'
 OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Review Sent','Ready for Review')
 OR o.publish_status IS DISTINCT FROM 'Not Ready'
 OR o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS DISTINCT FROM false
 OR o.studio_effective_voiceover_mode IS DISTINCT FROM 'Yes'
 OR coalesce(o.test_run_id,'')<>'' OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>''
 OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
 OR o.publish_next_retry_at IS NOT NULL
 OR coalesce(o.publish_hold_reason,'') NOT IN ('','Recovery fanout requires separate safety verification before publishing.')
 OR (coalesce(o.publish_hold_reason,'')='' AND coalesce(o.publish_hold_source,'')<>'')
 OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')='' OR coalesce(o.remotion_job_id,'')=''
 OR o.platform NOT IN ('Instagram','Facebook','TikTok','YouTube')
 OR coalesce(o.platform_publish_response,'{}'::jsonb)<>'{}'::jsonb
 OR coalesce(o.youtube_stage,'') NOT IN ('','Not Started','Not Ready')
 OR coalesce(o.tiktok_draft_status,'') NOT IN ('','Not Started','Not Ready')
 OR coalesce(o.fb_publish_status,'') NOT IN ('','Not Started','Not Ready')
 OR coalesce(o.ig_carousel_status,'') NOT IN ('','Not Started','Not Ready')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID',
   'IG_Container_ID','IG_Media_ID','IG_Story_Container_ID','FB_Video_ID','TikTok_Publish_ID',
   'Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At',
   'Publish_Locked_By','SM_Factory_Supabase_Approval_Receipt','Studio_Render_Review_Hold_ID',
   'Studio_Narration_Correction_4891']) k WHERE coalesce(bag->>k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k
   WHERE coalesce(bag->>k,'0') NOT IN ('','0'))
 OR lower(coalesce(bag->>'Studio_Render_Review_Hold_Active','false')) NOT IN ('','false','0')
 OR bag->'Studio_R4_Render_Claim_4403'->>'state' IN ('claimed','attached')
 OR bag->'Studio_Selected_Photo_Render_Claim'->>'state' IN ('claimed','attached')
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 c WHERE c.output_id=o.id AND c.state IN ('claimed','attached'))
 OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 m WHERE m.output_id=o.id AND m.state IN ('accepted','claimed','attached','needs_attention'))
 OR EXISTS(SELECT 1 FROM public.factory_narration_correction_4891 c WHERE c.output_id=o.id)
 OR (o.platform='TikTok' AND EXISTS(SELECT 1 FROM public.tiktok_handoff_claims t WHERE t.output_record_id=p_record))
 OR NOT EXISTS(SELECT 1 FROM public.content_items c WHERE c.id=p_content AND c.content_profile_id=p_profile)
 THEN RETURN jsonb_build_object('accepted',false,'reason','changed_protected_or_provider_evidence'); END IF;

 -- Only the compact receipt stores the requested creative text. The live old
 -- caption/video remain unchanged; nobody may mistake staged intent for QA.
 marker:=jsonb_build_object('revision_id',p_revision,'state','held_pending_narration','publishing_authorized',false);
 INSERT INTO public.factory_narration_correction_4891(revision_id,output_id,output_record_id,output_number,content_item_id,profile_id,
 actor,expected_updated_at,intent,provider_evidence,original_copy,original_artifact,original_hold,accepted_at)
 VALUES(p_revision,o.id,p_record,p_number,p_content,p_profile,p_actor,p_expected_updated_at,p_intent,p_provider_evidence,
   jsonb_build_object('caption',o.output_caption,'hashtags',o.output_hashtags),
   jsonb_build_object('final',o.final_file_url,'preview',o.studio_preview_url,'publish_asset',o.publish_asset_url,
     'thumbnail',o.thumbnail_url,'render_job',o.remotion_job_id),
   jsonb_build_object('do_not_publish',o.do_not_publish,'source',o.publish_hold_source,'reason',o.publish_hold_reason),stamp);
 UPDATE public.platform_outputs p SET output_status='Changes Requested',review_status='Changes Requested',
   do_not_publish=true,auto_publish_enabled=false,publish_retry_eligible=false,
   error_messages=bag||jsonb_build_object('Studio_Narration_Correction_4891',marker),updated_at=stamp
 WHERE p.id=o.id RETURNING p.* INTO o;
 IF o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false
 OR o.publish_retry_eligible IS DISTINCT FROM false OR o.output_status IS DISTINCT FROM 'Changes Requested'
 OR o.review_status IS DISTINCT FROM 'Changes Requested' OR o.render_status IS DISTINCT FROM 'Rendered'
 OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.error_messages->'Studio_Narration_Correction_4891' IS DISTINCT FROM marker
 THEN RAISE EXCEPTION '4891 staged admission not verified'; END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'state','held_pending_narration','replayed',false);
END $$;

-- Compact independent readback; no parent or sibling payload transfer.
CREATE FUNCTION public.studio_4891_review_narration_receipt(p_revision uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' STABLE AS $$
 SELECT jsonb_build_object('revision_id',r.revision_id,'output_record_id',r.output_record_id,
   'output_number',r.output_number,'profile_id',r.profile_id,'content_item_id',r.content_item_id,
   'actor',r.actor,'expected_updated_at',r.expected_updated_at,
   'intent_sha256',jsonb_build_object('caption',encode(sha256(convert_to(r.intent->>'caption','UTF8')),'hex'),
      'hashtags',encode(sha256(convert_to(r.intent->>'hashtags','UTF8')),'hex'),
      'narration',encode(sha256(convert_to(r.intent->>'narration','UTF8')),'hex')),
   'provider_evidence',r.provider_evidence,
   'state',r.state,'publishing_authorized',false,'verified',
   o.airtable_record_id=r.output_record_id AND o.output_number=r.output_number AND o.content_item_id=r.content_item_id
   AND o.content_profile_id=r.profile_id AND o.do_not_publish AND o.auto_publish_enabled IS FALSE
   AND o.publish_retry_eligible IS FALSE AND o.publish_status='Not Ready'
   AND o.output_status='Changes Requested' AND o.review_status='Changes Requested' AND o.render_status='Rendered'
   AND o.error_messages->'Studio_Narration_Correction_4891'->>'revision_id'=r.revision_id::text
   AND o.error_messages->'Studio_Narration_Correction_4891'->>'state'=r.state
   AND o.scheduled_post_date IS NULL AND o.studio_scheduled_at IS NULL AND o.youtube_scheduled_publish_at IS NULL
   AND o.published_at IS NULL AND coalesce(o.platform_post_url,'')=''
   AND jsonb_build_object('caption',o.output_caption,'hashtags',o.output_hashtags)=r.original_copy
   AND jsonb_build_object('final',o.final_file_url,'preview',o.studio_preview_url,'publish_asset',o.publish_asset_url,
      'thumbnail',o.thumbnail_url,'render_job',o.remotion_job_id)=r.original_artifact
   AND o.publish_hold_source IS NOT DISTINCT FROM r.original_hold->>'source'
   AND o.publish_hold_reason IS NOT DISTINCT FROM r.original_hold->>'reason')
 FROM public.factory_narration_correction_4891 r JOIN public.platform_outputs o ON o.id=r.output_id
 WHERE r.revision_id=p_revision
$$;
REVOKE ALL ON FUNCTION public.studio_4891_stage_review_narration(uuid,text,int,uuid,uuid,timestamptz,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.studio_4891_review_narration_receipt(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_stage_review_narration(uuid,text,int,uuid,uuid,timestamptz,text,jsonb,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.studio_4891_review_narration_receipt(uuid) TO service_role;
COMMIT;
