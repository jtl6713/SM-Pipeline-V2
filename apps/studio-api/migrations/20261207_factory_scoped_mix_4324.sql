-- #4324: one output's mix, durable renderer claim and independent QA receipt.
-- Apply only through protected release, before enabling the UI.
BEGIN;
CREATE TABLE public.factory_scoped_mix_4324 (
 revision_id uuid PRIMARY KEY, output_id uuid NOT NULL REFERENCES public.platform_outputs(id),
 output_record_id text NOT NULL, actor text NOT NULL, mix jsonb NOT NULL,
 state text NOT NULL CHECK(state IN ('accepted','claimed','attached','completed','needs_attention')),
 previous_final text NOT NULL, previous_preview text NOT NULL, previous_job text,
 payload jsonb, job_id text, status_url text, accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 last_checked_at timestamptz, completed_at timestamptz
);
CREATE UNIQUE INDEX factory_scoped_mix_one_pending_4324 ON public.factory_scoped_mix_4324(output_id)
 WHERE state IN ('accepted','claimed','attached','needs_attention');
ALTER TABLE public.factory_scoped_mix_4324 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.factory_scoped_mix_4324 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.factory_scoped_mix_4324 TO service_role;
CREATE FUNCTION public.studio_4324_accept_scoped_mix(p_expected jsonb,p_revision uuid,p_actor text,p_mix jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 bag jsonb; marker jsonb; stamp timestamptz:=clock_timestamp(); filename text; k text;
BEGIN
 IF p_revision IS NULL OR coalesce(length(p_actor),0) NOT BETWEEN 1 AND 300
 OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object' OR jsonb_typeof(p_mix) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid revision identity'); END IF;
 FOR k IN SELECT unnest(ARRAY['music','ducked','voice','fade']) LOOP
   IF jsonb_typeof(p_mix->k) IS DISTINCT FROM 'number' THEN RETURN jsonb_build_object('accepted',false,'reason','invalid mix'); END IF;
 END LOOP;
 IF jsonb_typeof(p_mix->'ducking') IS DISTINCT FROM 'boolean'
 OR (p_mix->>'music')::numeric NOT BETWEEN 0 AND 1 OR (p_mix->>'ducked')::numeric NOT BETWEEN 0 AND 1
 OR (p_mix->>'voice')::numeric NOT BETWEEN 0 AND 1.25 OR (p_mix->>'fade')::numeric NOT BETWEEN 0 AND 90
 OR (p_mix->>'fade')::numeric<>trunc((p_mix->>'fade')::numeric)
 OR ((p_mix->>'ducking')::boolean AND (p_mix->>'ducked')::numeric>(p_mix->>'music')::numeric)
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid mix'); END IF;
 SELECT p.* INTO o FROM public.platform_outputs p WHERE p.id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','output missing'); END IF;
 SELECT x.* INTO r FROM public.factory_scoped_mix_4324 x WHERE x.revision_id=p_revision;
 IF FOUND THEN
  IF r.output_id IS DISTINCT FROM o.id OR r.actor IS DISTINCT FROM p_actor OR r.mix IS DISTINCT FROM p_mix
   THEN RETURN jsonb_build_object('accepted',false,'reason','revision identity conflict'); END IF;
  RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'output_record_id',o.airtable_record_id,'state',r.state,'already_accepted',true);
 END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF to_jsonb(o) IS DISTINCT FROM p_expected
 OR o.airtable_record_id !~ '^rec[A-Za-z0-9]{14}$' OR o.content_item_id IS NULL
 OR o.output_status IS DISTINCT FROM 'Ready for Review' OR o.render_status IS DISTINCT FROM 'Rendered'
 OR coalesce(o.review_status,'') NOT IN ('','Review Sent','Ready for Review')
 OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR o.do_not_publish IS DISTINCT FROM false OR coalesce(o.auto_publish_enabled,false)
 OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
 OR coalesce(o.platform,'') NOT IN ('Instagram','Facebook','TikTok','YouTube')
 OR coalesce(o.studio_output_type,'') NOT IN ('Reel','Short','Video Draft','Story')
 OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
 OR coalesce(o.output_filename,'') NOT LIKE 'studio-%.mp4'
 OR coalesce(o.render_total_frames,0)<=0 OR jsonb_typeof(o.render_clip_list) IS DISTINCT FROM 'array'
 OR coalesce(bag->>'Composition_ID','')='' OR coalesce(bag->>'Studio_Output_Directives_JSON','')=''
 OR bag ? 'Studio_Selected_Photo_Render_Claim' OR bag ? 'Studio_Selected_Photo_Render_Receipt'
 OR bag ? 'Studio_Selected_Photo_Source_Receipt'
 OR bag ? 'Studio_Render_Review_Hold_ID' OR lower(coalesce(bag->>'Studio_Render_Review_Hold_Active','')) IN ('true','1')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','SM_Factory_Supabase_Approval_Receipt']) a(k) WHERE coalesce(bag->>a.k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) a(k) WHERE coalesce(bag->>a.k,'0') NOT IN ('','0'))
 OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 x WHERE x.output_id=o.id AND x.state<>'completed')
 THEN RETURN jsonb_build_object('accepted',false,'reason','selected output changed, is protected, lacks a supported render package, or already has a revision'); END IF;
 IF jsonb_array_length(o.render_clip_list)=0 OR jsonb_array_length(o.render_clip_list)>100
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid render package'); END IF;
 -- Only audio mixing of an existing generated video is allowed. Do not change
 -- audio intent, mute a required stem, or enter selected-photo-specific ownership.
 IF (o.studio_effective_background_music_mode='Yes' AND (p_mix->>'music')::numeric<=0)
 OR (o.studio_effective_voiceover_mode='Yes' AND (p_mix->>'voice')::numeric<=0)
 OR coalesce(o.remotion_props->>'sceneVoiceoverAuthority','false')='true'
 THEN RETURN jsonb_build_object('accepted',false,'reason','mix would invalidate the required audio contract'); END IF;
 filename:=left(regexp_replace(o.output_filename,'(-mix-[a-f0-9-]{36})?\\.mp4$',''),140)||'-mix-'||p_revision::text||'.mp4';
 marker:=jsonb_build_object('revision_id',p_revision,'state','accepted','accepted_at',stamp,'mix',p_mix);
 INSERT INTO public.factory_scoped_mix_4324(revision_id,output_id,output_record_id,actor,mix,state,previous_final,previous_preview,previous_job,accepted_at)
 VALUES(p_revision,o.id,o.airtable_record_id,p_actor,p_mix,'accepted',o.final_file_url,o.studio_preview_url,o.remotion_job_id,stamp);
 UPDATE public.platform_outputs p SET output_status='In Production',review_status='Changes Requested',
   render_status='Ready for Render',publish_status='Not Ready',do_not_publish=true,auto_publish_enabled=false,
   publish_hold_source='factory-scoped-mix-4324',publish_hold_reason='Selected-output mix requires independent QA',
   publish_hold_actor=p_actor,output_filename=filename,final_file_url=NULL,publish_asset_url=NULL,
   studio_preview_url=NULL,remotion_job_id=NULL,remotion_props=NULL,remotion_props_text=NULL,final_file_storage_status=NULL,
   error_messages=(bag-ARRAY['Final_File_ID','Final_File_Name','Output_URL','Remotion_Status_URL','Remotion_Props_JSON','Render_Server_URL',
    'Studio_Preview_R2_Key','Studio_Preview_Updated_At','Studio_Media_Contract_Receipt_JSON','Remotion_Error_Message','Final_File_Error_Message'])
   ||jsonb_build_object('Studio_Scoped_Mix_4324',marker,'Review_Decision_At',stamp,
    'Voiceover_Volume',p_mix->'voice','Voiceover_Render_Volume',p_mix->'voice','Music_Volume',p_mix->'music',
    'Music_Ducked_Volume',p_mix->'ducked','Music_Ducking_Enabled',p_mix->'ducking','Music_Duck_Fade_Frames',p_mix->'fade'),
   updated_at=stamp WHERE p.id=o.id RETURNING p.* INTO o;
 IF o.render_status IS DISTINCT FROM 'Ready for Render' OR o.do_not_publish IS DISTINCT FROM true
 OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324' OR o.remotion_job_id IS NOT NULL
 OR o.final_file_url IS NOT NULL OR o.studio_preview_url IS NOT NULL
 OR o.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM marker
 THEN RAISE EXCEPTION 'scoped mix admission not verified'; END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'output_record_id',o.airtable_record_id,'state','accepted');
END $$;

-- Runner uses this CAS before/after the host-local keyed render admission.
-- Claim is the immutable revision UUID. Same exact provider body may replay
-- after timeout; a different payload or job may never be attached.
CREATE FUNCTION public.studio_4324_scoped_mix_launch(p_revision uuid,p_expected jsonb,p_phase text,p_payload jsonb,p_job text,p_status text,p_render text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE; marker jsonb; stamp timestamptz:=clock_timestamp();
BEGIN
 SELECT p.* INTO o FROM public.platform_outputs p WHERE p.id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false); END IF;
 SELECT x.* INTO r FROM public.factory_scoped_mix_4324 x WHERE x.revision_id=p_revision AND x.output_id=o.id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false); END IF;
 marker:=o.error_messages->'Studio_Scoped_Mix_4324';
 IF to_jsonb(o) IS DISTINCT FROM p_expected OR marker->>'revision_id' IS DISTINCT FROM p_revision::text
 OR o.do_not_publish IS DISTINCT FROM true OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324'
 OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.auto_publish_enabled IS TRUE OR o.published_at IS NOT NULL
 OR coalesce(o.platform_post_url,'')<>'' OR o.output_status IS DISTINCT FROM 'In Production'
 OR o.review_status IS DISTINCT FROM 'Changes Requested' OR o.render_status IS DISTINCT FROM 'Ready for Render'
 OR coalesce(o.remotion_job_id,'')<>'' OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
 OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR p_payload->>'filename' IS DISTINCT FROM o.output_filename
 THEN RETURN jsonb_build_object('accepted',false); END IF;
 IF p_phase='claim' AND r.state='accepted' THEN
  UPDATE public.factory_scoped_mix_4324 SET state='claimed',payload=p_payload,last_checked_at=stamp WHERE revision_id=p_revision;
  UPDATE public.platform_outputs p SET error_messages=p.error_messages||jsonb_build_object('Studio_Scoped_Mix_4324',marker||'{"state":"claimed"}'::jsonb),updated_at=stamp WHERE p.id=o.id;
 ELSIF p_phase='attach' AND r.state='claimed' AND r.payload=p_payload
 AND coalesce(p_job,'') ~ '^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$'
 AND p_status='http://127.0.0.1:3333/status/'||p_job
 AND p_render ~ ('^http://127[.]0[.]0[.]1:3333/out/managed-v1-'||p_job||'-[a-f0-9]{32}[.]mp4$') THEN
  UPDATE public.factory_scoped_mix_4324 SET state='attached',job_id=p_job,status_url=p_status,last_checked_at=stamp WHERE revision_id=p_revision;
  UPDATE public.platform_outputs p SET remotion_job_id=p_job,remotion_props=p_payload,remotion_props_text=p_payload::text,
    render_status='Rendering',error_messages=p.error_messages||jsonb_build_object(
    'Studio_Scoped_Mix_4324',marker||jsonb_build_object('state','attached','job_id',p_job),
    'Remotion_Status_URL',p_status,'Render_Server_URL',p_render),updated_at=stamp WHERE p.id=o.id;
 ELSE RETURN jsonb_build_object('accepted',false); END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'phase',p_phase);
END $$;
CREATE FUNCTION public.studio_4324_reconcile_scoped_mix(p_revision uuid,p_expected jsonb,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 marker jsonb; proof jsonb; stamp timestamptz:=clock_timestamp();
BEGIN
 SELECT p.* INTO o FROM public.platform_outputs p WHERE p.id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false); END IF;
 SELECT x.* INTO r FROM public.factory_scoped_mix_4324 x WHERE x.revision_id=p_revision AND x.output_id=o.id FOR UPDATE;
 IF NOT FOUND OR r.state NOT IN ('accepted','claimed','attached') OR to_jsonb(o) IS DISTINCT FROM p_expected
 THEN RETURN jsonb_build_object('accepted',false); END IF;
 marker:=o.error_messages->'Studio_Scoped_Mix_4324';
 IF p_action='observe' THEN UPDATE public.factory_scoped_mix_4324 SET last_checked_at=stamp WHERE revision_id=p_revision;
 ELSIF p_action='attention' THEN
  UPDATE public.factory_scoped_mix_4324 SET state='needs_attention',last_checked_at=stamp WHERE revision_id=p_revision;
  IF marker->>'revision_id'=p_revision::text AND o.do_not_publish IS TRUE AND o.publish_hold_source='factory-scoped-mix-4324' THEN
   UPDATE public.platform_outputs p SET error_messages=p.error_messages||jsonb_build_object('Studio_Scoped_Mix_4324',marker||'{"state":"needs_attention"}'::jsonb),updated_at=stamp WHERE p.id=o.id;
  END IF;
 ELSIF p_action='complete' THEN
  IF jsonb_typeof(o.error_messages->'Studio_Media_Contract_Receipt_JSON')='object' THEN proof:=o.error_messages->'Studio_Media_Contract_Receipt_JSON';
  ELSE proof:=(o.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb; END IF;
  IF r.state IS DISTINCT FROM 'attached' OR marker->>'revision_id' IS DISTINCT FROM p_revision::text
  OR marker->>'job_id' IS DISTINCT FROM r.job_id OR o.remotion_job_id IS DISTINCT FROM r.job_id
  OR o.render_status IS DISTINCT FROM 'Rendered' OR o.output_status IS DISTINCT FROM 'Ready for Review'
  OR coalesce(o.review_status,'') NOT IN ('Review Sent','Changes Requested','Ready for Review')
  OR o.do_not_publish IS DISTINCT FROM true OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324'
  OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.auto_publish_enabled IS TRUE
  OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>''
  OR coalesce(o.final_file_url,'')='' OR o.final_file_url=r.previous_final
  OR coalesce(o.studio_preview_url,'')='' OR o.studio_preview_url=r.previous_preview
  OR proof->>'job_id' IS DISTINCT FROM r.job_id OR proof->>'preview_url' IS DISTINCT FROM o.studio_preview_url
  OR coalesce(proof->>'sha256','') !~ '^[a-f0-9]{64}$' OR jsonb_typeof(proof->'encoded') IS DISTINCT FROM 'object'
  OR coalesce(proof->>'drive_file_id','')='' OR position('/'||(proof->>'drive_file_id')||'/' in o.final_file_url)=0
  OR o.remotion_props IS DISTINCT FROM r.payload OR r.payload->>'filename' IS DISTINCT FROM o.output_filename
  OR (o.error_messages->>'Studio_Preview_Updated_At')::timestamptz<r.accepted_at
  THEN RETURN jsonb_build_object('accepted',false); END IF;
  UPDATE public.platform_outputs p SET do_not_publish=false,review_status='Review Sent',
   publish_hold_release_actor='quality-agent-4324',publish_hold_release_note='Exact scoped mix and encoded media verified; fresh human review required',
   error_messages=p.error_messages||jsonb_build_object('Studio_Scoped_Mix_4324',marker||jsonb_build_object('state','completed','quality_checked_at',stamp)),
   updated_at=stamp WHERE p.id=o.id RETURNING p.* INTO o;
  IF o.do_not_publish IS DISTINCT FROM false OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.auto_publish_enabled IS TRUE
  THEN RAISE EXCEPTION 'scoped QA release not verified'; END IF;
  UPDATE public.factory_scoped_mix_4324 SET state='completed',completed_at=stamp,last_checked_at=stamp WHERE revision_id=p_revision;
 ELSE RETURN jsonb_build_object('accepted',false); END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'action',p_action);
END $$;
REVOKE ALL ON FUNCTION public.studio_4324_accept_scoped_mix(jsonb,uuid,text,jsonb),
 public.studio_4324_scoped_mix_launch(uuid,jsonb,text,jsonb,text,text,text),
 public.studio_4324_reconcile_scoped_mix(uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4324_accept_scoped_mix(jsonb,uuid,text,jsonb),
 public.studio_4324_scoped_mix_launch(uuid,jsonb,text,jsonb,text,text,text),
 public.studio_4324_reconcile_scoped_mix(uuid,jsonb,text) TO service_role;
COMMIT;
