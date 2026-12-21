-- #4891 exact automated correction is not a human rejection (#2563).
-- Preserve the existing production Meta review provenance trigger. New exact
-- narration corrections are held In Production with no human review decision;
-- the durable marker/revision fences all ordinary paths regardless of status.
-- Schema only; no existing outputs, receipts, holds or assets are mutated.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_4891_stage_review_narration(
 p_revision uuid,p_record text,p_number int,p_profile uuid,p_content uuid,
 p_expected_updated_at timestamptz,p_actor text,p_intent jsonb,p_provider_evidence jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_narration_correction_4891%ROWTYPE;
 bag jsonb; marker jsonb; hold_reason text; hold_source text; stamp timestamptz:=clock_timestamp();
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

 -- Preserve the exact prior hold provenance when the production stamp trigger
 -- acquires the new correction hold. Never invent or overwrite discordant evidence.
 hold_reason:=o.publish_hold_reason; hold_source:=o.publish_hold_source;
 IF nullif(btrim(hold_reason),'') IS NULL OR nullif(btrim(hold_source),'') IS NULL
 OR (bag ? 'Publish_Hold_Reason' AND bag->>'Publish_Hold_Reason' IS DISTINCT FROM hold_reason)
 OR (bag ? 'Publish_Hold_Source' AND bag->>'Publish_Hold_Source' IS DISTINCT FROM hold_source)
 THEN RETURN jsonb_build_object('accepted',false,'reason','hold_provenance_unverified'); END IF;
 bag:=bag || jsonb_build_object('Publish_Hold_Reason',hold_reason,'Publish_Hold_Source',hold_source);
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
 -- Automated rework is not a human Factory reject. Use the held operational stage.
 UPDATE public.platform_outputs p SET output_status='In Production',review_status=NULL,
   do_not_publish=true,auto_publish_enabled=false,publish_retry_eligible=false,
   error_messages=bag||jsonb_build_object('Studio_Narration_Correction_4891',marker),updated_at=stamp
 WHERE p.id=o.id RETURNING p.* INTO o;
 IF o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false
 OR o.publish_retry_eligible IS DISTINCT FROM false OR o.output_status IS DISTINCT FROM 'In Production'
 OR o.review_status IS NOT NULL OR o.render_status IS DISTINCT FROM 'Rendered'
 OR o.publish_hold_reason IS DISTINCT FROM hold_reason OR o.publish_hold_source IS DISTINCT FROM hold_source
 OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.error_messages->'Studio_Narration_Correction_4891' IS DISTINCT FROM marker
 THEN RAISE EXCEPTION '4891 staged admission not verified: %',concat_ws(',',
  CASE WHEN o.do_not_publish IS DISTINCT FROM true THEN 'hold' END,
  CASE WHEN o.auto_publish_enabled IS DISTINCT FROM false THEN 'auto_publish' END,
  CASE WHEN o.publish_retry_eligible IS DISTINCT FROM false THEN 'retry' END,
  CASE WHEN o.output_status IS DISTINCT FROM 'In Production' THEN 'output_status' END,
  CASE WHEN o.review_status IS NOT NULL THEN 'review_status' END,
  CASE WHEN o.render_status IS DISTINCT FROM 'Rendered' THEN 'render_status' END,
  CASE WHEN o.publish_hold_reason IS DISTINCT FROM hold_reason THEN 'hold_reason' END,
  CASE WHEN o.publish_hold_source IS DISTINCT FROM hold_source THEN 'hold_source' END,
  CASE WHEN o.publish_status IS DISTINCT FROM 'Not Ready' THEN 'publish_status' END,
  CASE WHEN o.error_messages->'Studio_Narration_Correction_4891' IS DISTINCT FROM marker THEN 'marker' END); END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'state','held_pending_narration','replayed',false);
END $$;

CREATE OR REPLACE FUNCTION public.studio_4891_review_narration_receipt(p_revision uuid)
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
   -- Existing legacy, already staged receipts remain protected; new admissions
   -- always use truthful automated rework status and no human decision.
   AND ((o.output_status='In Production' AND o.review_status IS NULL)
     OR (o.output_status='Changes Requested' AND o.review_status='Changes Requested')) AND o.render_status='Rendered'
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
-- Fence by immutable correction marker rather than one presentation status.
DROP TRIGGER studio_4891_guard_staged_narration ON public.platform_outputs;
CREATE TRIGGER studio_4891_guard_staged_narration BEFORE UPDATE ON public.platform_outputs
 FOR EACH ROW WHEN ((OLD.error_messages->'Studio_Narration_Correction_4891'->>'state')='held_pending_narration')
 EXECUTE FUNCTION public.studio_4891_guard_staged_narration();
COMMIT;
