-- #4324 selected-photo Story mix: original source remains immutable.
-- Apply only after exact Runner release; service_role grants remain unchanged.
BEGIN;
ALTER TABLE public.factory_scoped_mix_4324 ADD COLUMN IF NOT EXISTS source_snapshot jsonb;
CREATE OR REPLACE FUNCTION public.studio_4324_accept_scoped_mix(p_expected jsonb,p_revision uuid,p_actor text,p_mix jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 bag jsonb; marker jsonb; source_snapshot jsonb; source_identity jsonb; prior_claim jsonb; proof jsonb; prior_marker jsonb; prior_id text; stamp timestamptz:=clock_timestamp(); filename text; k text;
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
 OR coalesce(o.publish_hold_source,'')<>'' OR coalesce(o.publish_hold_reason,'')<>''
 OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
 OR coalesce(o.platform,'') NOT IN ('Instagram','Facebook','TikTok','YouTube')
 OR coalesce(o.studio_output_type,'') NOT IN ('Reel','Short','Video Draft','Story')
 OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
 OR coalesce(o.output_filename,'') NOT LIKE 'studio-%.mp4'
 OR coalesce(o.render_total_frames,0)<=0 OR jsonb_typeof(o.render_clip_list) IS DISTINCT FROM 'array'
 OR coalesce(bag->>'Composition_ID','')='' OR coalesce(bag->>'Studio_Output_Directives_JSON','')=''
 OR bag ? 'Studio_Render_Review_Hold_ID' OR lower(coalesce(bag->>'Studio_Render_Review_Hold_Active','')) IN ('true','1')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','SM_Factory_Supabase_Approval_Receipt']) a(k) WHERE coalesce(bag->>a.k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) a(k) WHERE coalesce(bag->>a.k,'0') NOT IN ('','0'))
 OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 x WHERE x.output_id=o.id AND x.state<>'completed')
 THEN RETURN jsonb_build_object('accepted',false,'reason','selected output changed, is protected, lacks a supported render package, or already has a revision'); END IF;
 IF jsonb_array_length(o.render_clip_list)=0 OR jsonb_array_length(o.render_clip_list)>100
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid render package'); END IF;
 -- A completed versioned Story can be remixed, but only from its exact
 -- terminal, uploaded source. Never adopt an unresolved provider claim or
 -- regenerate its selected-photo package. Preserve the source identity.
 IF bag ? 'Studio_Selected_Photo_Render_Claim' OR bag ? 'Studio_Selected_Photo_Render_Receipt'
 OR bag ? 'Studio_Selected_Photo_Source_Receipt'
 OR coalesce(o.selected_assets,'{}'::jsonb) ? 'selected_photo_render_identity'
 OR coalesce(o.remotion_props,'{}'::jsonb) ? 'selected_photo_render_identity' THEN
   source_identity:=o.selected_assets->'selected_photo_render_identity';
   prior_claim:=bag->'Studio_Selected_Photo_Render_Claim';
   prior_marker:=bag->'Studio_Scoped_Mix_4324';
   IF jsonb_typeof(bag->'Studio_Media_Contract_Receipt_JSON')='object' THEN
     proof:=bag->'Studio_Media_Contract_Receipt_JSON';
   ELSE
     BEGIN
       proof:=(bag->>'Studio_Media_Contract_Receipt_JSON')::jsonb;
     EXCEPTION WHEN invalid_text_representation THEN
       RETURN jsonb_build_object('accepted',false,'reason','Original Story media receipt is invalid');
     END;
   END IF;
   IF o.studio_output_type IS DISTINCT FROM 'Story'
   OR jsonb_typeof(source_identity) IS DISTINCT FROM 'object'
   OR o.remotion_props->'selected_photo_render_identity' IS DISTINCT FROM source_identity
   OR source_identity->>'content_profile_id' IS DISTINCT FROM o.content_profile_id::text
   OR coalesce(source_identity->>'production_request_id','') !~ '^rec[A-Za-z0-9]{14} Do not change
 -- audio intent, mute a required stem, or change the verified source package.
 IF (o.studio_effective_background_music_mode='Yes' AND (p_mix->>'music')::numeric<=0)
 OR (o.studio_effective_voiceover_mode='Yes' AND (p_mix->>'voice')::numeric<=0)
 OR coalesce(o.remotion_props->>'sceneVoiceoverAuthority','false')='true'
 OR o.studio_effective_background_music_mode NOT IN ('Yes','No') OR o.studio_effective_background_music_mode IS NULL
 OR o.studio_effective_voiceover_mode NOT IN ('Yes','No') OR o.studio_effective_voiceover_mode IS NULL
 OR (o.studio_effective_background_music_mode='No' AND o.studio_effective_voiceover_mode='No')
 THEN RETURN jsonb_build_object('accepted',false,'reason','mix would invalidate the required audio contract'); END IF;
 filename:=left(regexp_replace(o.output_filename,'(-mix-[a-f0-9-]{36})?[.]mp4$',''),140)||'-mix-'||p_revision::text||'.mp4';
 marker:=jsonb_build_object('revision_id',p_revision,'state','accepted','accepted_at',stamp,'mix',p_mix);
 IF source_snapshot IS NOT NULL THEN
   marker:=marker||jsonb_build_object('source_identity',source_identity,'previous_claim_id',prior_id);
   -- Old claim is now historical, retained on the new durable receipt. Never
   -- let it own the new job or overwrite a sibling. Leave selected_assets intact.
   bag:=bag-ARRAY['Studio_Selected_Photo_Render_Claim','Studio_Selected_Photo_Render_Receipt','Studio_Selected_Photo_Source_Receipt'];
 END IF;
 INSERT INTO public.factory_scoped_mix_4324(revision_id,output_id,output_record_id,actor,mix,state,previous_final,previous_preview,previous_job,accepted_at,source_snapshot)
 VALUES(p_revision,o.id,o.airtable_record_id,p_actor,p_mix,'accepted',o.final_file_url,o.studio_preview_url,o.remotion_job_id,stamp,source_snapshot);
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
   OR coalesce(source_identity->>'selection_revision','') !~ '^[0-9a-f-]{36} Do not change
 -- audio intent, mute a required stem, or enter selected-photo-specific ownership.
 IF (o.studio_effective_background_music_mode='Yes' AND (p_mix->>'music')::numeric<=0)
 OR (o.studio_effective_voiceover_mode='Yes' AND (p_mix->>'voice')::numeric<=0)
 OR coalesce(o.remotion_props->>'sceneVoiceoverAuthority','false')='true'
 OR o.studio_effective_background_music_mode NOT IN ('Yes','No') OR o.studio_effective_background_music_mode IS NULL
 OR o.studio_effective_voiceover_mode NOT IN ('Yes','No') OR o.studio_effective_voiceover_mode IS NULL
 OR (o.studio_effective_background_music_mode='No' AND o.studio_effective_voiceover_mode='No')
 THEN RETURN jsonb_build_object('accepted',false,'reason','mix would invalidate the required audio contract'); END IF;
 filename:=left(regexp_replace(o.output_filename,'(-mix-[a-f0-9-]{36})?[.]mp4$',''),140)||'-mix-'||p_revision::text||'.mp4';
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
   OR jsonb_typeof(source_identity->'selected_ids') IS DISTINCT FROM 'array'
   OR o.final_file_storage_status IS DISTINCT FROM 'Uploaded'
   OR coalesce(o.remotion_job_id,'') !~ '^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32} Do not change
 -- audio intent, mute a required stem, or enter selected-photo-specific ownership.
 IF (o.studio_effective_background_music_mode='Yes' AND (p_mix->>'music')::numeric<=0)
 OR (o.studio_effective_voiceover_mode='Yes' AND (p_mix->>'voice')::numeric<=0)
 OR coalesce(o.remotion_props->>'sceneVoiceoverAuthority','false')='true'
 OR o.studio_effective_background_music_mode NOT IN ('Yes','No') OR o.studio_effective_background_music_mode IS NULL
 OR o.studio_effective_voiceover_mode NOT IN ('Yes','No') OR o.studio_effective_voiceover_mode IS NULL
 OR (o.studio_effective_background_music_mode='No' AND o.studio_effective_voiceover_mode='No')
 THEN RETURN jsonb_build_object('accepted',false,'reason','mix would invalidate the required audio contract'); END IF;
 filename:=left(regexp_replace(o.output_filename,'(-mix-[a-f0-9-]{36})?[.]mp4$',''),140)||'-mix-'||p_revision::text||'.mp4';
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
   OR jsonb_typeof(o.remotion_props->'clips') IS DISTINCT FROM 'array'
   OR o.remotion_props->>'filename' IS DISTINCT FROM o.output_filename
   OR proof->>'job_id' IS DISTINCT FROM o.remotion_job_id
   OR proof->>'preview_url' IS DISTINCT FROM o.studio_preview_url
   OR coalesce(proof->>'drive_file_id','')=''
   OR position('/'||(proof->>'drive_file_id')||'/' in o.final_file_url)=0
   OR coalesce(proof->>'sha256','') !~ '^[a-f0-9]{64} Do not change
 -- audio intent, mute a required stem, or enter selected-photo-specific ownership.
 IF (o.studio_effective_background_music_mode='Yes' AND (p_mix->>'music')::numeric<=0)
 OR (o.studio_effective_voiceover_mode='Yes' AND (p_mix->>'voice')::numeric<=0)
 OR coalesce(o.remotion_props->>'sceneVoiceoverAuthority','false')='true'
 OR o.studio_effective_background_music_mode NOT IN ('Yes','No') OR o.studio_effective_background_music_mode IS NULL
 OR o.studio_effective_voiceover_mode NOT IN ('Yes','No') OR o.studio_effective_voiceover_mode IS NULL
 OR (o.studio_effective_background_music_mode='No' AND o.studio_effective_voiceover_mode='No')
 THEN RETURN jsonb_build_object('accepted',false,'reason','mix would invalidate the required audio contract'); END IF;
 filename:=left(regexp_replace(o.output_filename,'(-mix-[a-f0-9-]{36})?[.]mp4$',''),140)||'-mix-'||p_revision::text||'.mp4';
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
   OR jsonb_typeof(proof->'size_bytes') IS DISTINCT FROM 'number'
   OR proof->'renderer_terminal_proof'->>'ok' IS DISTINCT FROM 'true'
   OR proof->'renderer_terminal_proof'->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
   OR proof->'renderer_terminal_proof'->>'status' IS DISTINCT FROM 'completed'
   OR proof->'renderer_terminal_proof'->>'job_id' IS DISTINCT FROM o.remotion_job_id
   OR proof->'renderer_terminal_proof'->'artifact'->>'sha256' IS DISTINCT FROM proof->>'sha256'
   OR proof->'renderer_terminal_proof'->'artifact'->>'size_bytes' IS DISTINCT FROM proof->>'size_bytes'
   OR proof->'r2_preview_proof'->>'schema' IS DISTINCT FROM 'studio.r2-render-preview.1'
   OR proof->'r2_preview_proof'->>'key' IS DISTINCT FROM bag->>'Studio_Preview_R2_Key'
   OR coalesce(proof->'r2_preview_proof'->>'key','') NOT LIKE '%/jobs/'||o.remotion_job_id||'.mp4'
   OR proof->'r2_preview_proof'->>'sha256' IS DISTINCT FROM proof->>'sha256'
   OR proof->'r2_preview_proof'->>'size_bytes' IS DISTINCT FROM proof->>'size_bytes'
   OR proof->'contract'->>'frames' IS DISTINCT FROM o.render_total_frames::text
   THEN RETURN jsonb_build_object('accepted',false,'reason','Selected-photo Story needs exact completed source media and ownership proof before remix'); END IF;
   IF jsonb_array_length(source_identity->'selected_ids')=0
   OR jsonb_array_length(o.remotion_props->'clips')=0
   OR jsonb_array_length(o.remotion_props->'clips')>100
   OR (proof->>'size_bytes')::numeric<=1000
   THEN RETURN jsonb_build_object('accepted',false,'reason','Invalid original Story render package'); END IF;
   IF prior_claim IS NOT NULL THEN
     IF prior_claim->>'schema' IS DISTINCT FROM 'studio.selected-photo.render-claim.1'
     OR prior_claim->>'state' IS DISTINCT FROM 'attached'
     OR prior_claim->>'job_id' IS DISTINCT FROM o.remotion_job_id
     OR prior_claim->'identity' IS DISTINCT FROM source_identity
     OR prior_claim->>'status_url' IS DISTINCT FROM bag->>'Remotion_Status_URL'
     OR prior_claim->>'claim_id' IS DISTINCT FROM proof->'renderer_terminal_proof'->>'claim_id'
     OR coalesce(prior_claim->>'claim_id','') !~ '^[0-9a-f-]{36} Do not change
 -- audio intent, mute a required stem, or enter selected-photo-specific ownership.
 IF (o.studio_effective_background_music_mode='Yes' AND (p_mix->>'music')::numeric<=0)
 OR (o.studio_effective_voiceover_mode='Yes' AND (p_mix->>'voice')::numeric<=0)
 OR coalesce(o.remotion_props->>'sceneVoiceoverAuthority','false')='true'
 OR o.studio_effective_background_music_mode NOT IN ('Yes','No') OR o.studio_effective_background_music_mode IS NULL
 OR o.studio_effective_voiceover_mode NOT IN ('Yes','No') OR o.studio_effective_voiceover_mode IS NULL
 OR (o.studio_effective_background_music_mode='No' AND o.studio_effective_voiceover_mode='No')
 THEN RETURN jsonb_build_object('accepted',false,'reason','mix would invalidate the required audio contract'); END IF;
 filename:=left(regexp_replace(o.output_filename,'(-mix-[a-f0-9-]{36})?[.]mp4$',''),140)||'-mix-'||p_revision::text||'.mp4';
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
     THEN RETURN jsonb_build_object('accepted',false,'reason','Original selected-photo render claim is not settled'); END IF;
     prior_id:=prior_claim->>'claim_id';
   ELSE
     prior_id:=prior_marker->>'revision_id';
     IF prior_marker->>'state' IS DISTINCT FROM 'completed'
     OR prior_marker->>'job_id' IS DISTINCT FROM o.remotion_job_id
     OR prior_marker->'source_identity' IS DISTINCT FROM source_identity
     OR prior_id IS DISTINCT FROM proof->'renderer_terminal_proof'->>'claim_id'
     OR NOT EXISTS (SELECT 1 FROM public.factory_scoped_mix_4324 x
       WHERE x.revision_id::text=prior_id AND x.output_id=o.id AND x.state='completed'
         AND x.job_id=o.remotion_job_id AND x.payload=o.remotion_props)
     THEN RETURN jsonb_build_object('accepted',false,'reason','Previous Story mix is not independently verified'); END IF;
   END IF;
   source_snapshot:=jsonb_build_object('identity',source_identity,'props',o.remotion_props,
      'claim',prior_claim,'prior_claim_id',prior_id,'proof',proof,
      'legacy_render_receipt',bag->'Studio_Selected_Photo_Render_Receipt',
      'legacy_source_receipt',bag->'Studio_Selected_Photo_Source_Receipt');
 END IF;
 -- Only audio mixing of an existing generated video is allowed. Do not change
 -- audio intent, mute a required stem, or enter selected-photo-specific ownership.
 IF (o.studio_effective_background_music_mode='Yes' AND (p_mix->>'music')::numeric<=0)
 OR (o.studio_effective_voiceover_mode='Yes' AND (p_mix->>'voice')::numeric<=0)
 OR coalesce(o.remotion_props->>'sceneVoiceoverAuthority','false')='true'
 OR o.studio_effective_background_music_mode NOT IN ('Yes','No') OR o.studio_effective_background_music_mode IS NULL
 OR o.studio_effective_voiceover_mode NOT IN ('Yes','No') OR o.studio_effective_voiceover_mode IS NULL
 OR (o.studio_effective_background_music_mode='No' AND o.studio_effective_voiceover_mode='No')
 THEN RETURN jsonb_build_object('accepted',false,'reason','mix would invalidate the required audio contract'); END IF;
 filename:=left(regexp_replace(o.output_filename,'(-mix-[a-f0-9-]{36})?[.]mp4$',''),140)||'-mix-'||p_revision::text||'.mp4';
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
COMMIT;
