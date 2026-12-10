-- #4324 selected-photo Story mix: original source remains immutable.
-- Apply only after exact Runner release; service_role grants remain unchanged.
BEGIN;
ALTER TABLE public.factory_scoped_mix_4324 ADD COLUMN IF NOT EXISTS source_snapshot jsonb,
 ADD COLUMN IF NOT EXISTS artifact_reservation jsonb;
CREATE OR REPLACE FUNCTION public.studio_4324_accept_scoped_mix(p_expected jsonb,p_revision uuid,p_actor text,p_mix jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 bag jsonb; marker jsonb; source_snapshot jsonb; source_identity jsonb; prior_claim jsonb; prior_reservation jsonb; proof jsonb; prior_marker jsonb; prior_id text; stamp timestamptz:=clock_timestamp(); filename text; k text;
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
   prior_reservation:=bag->'Studio_Selected_Photo_R5_Artifact_Reservation';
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
   bag:=bag-ARRAY['Studio_Selected_Photo_Render_Claim','Studio_Selected_Photo_Render_Receipt','Studio_Selected_Photo_Source_Receipt','Studio_Selected_Photo_R5_Artifact_Reservation'];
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
     IF prior_reservation->>'schema' IS DISTINCT FROM 'studio.selected-photo-r5-artifact.1'
     OR prior_reservation->>'job_id' IS DISTINCT FROM o.remotion_job_id
     OR prior_reservation->>'output_id' IS DISTINCT FROM o.id::text
     OR prior_reservation->'identity' IS DISTINCT FROM source_identity
     OR prior_reservation->>'drive_id' IS DISTINCT FROM proof->>'drive_file_id'
     OR prior_reservation->>'sha256' IS DISTINCT FROM proof->>'sha256'
     OR prior_reservation->>'size_bytes' IS DISTINCT FROM proof->>'size_bytes'
     THEN RETURN jsonb_build_object('accepted',false,'reason','Original Story artifact reservation is not settled'); END IF;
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
      'claim',prior_claim,'prior_claim_id',prior_id,'proof',proof,'reservation',prior_reservation,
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

CREATE OR REPLACE FUNCTION public.studio_4324_scoped_mix_launch(p_revision uuid,p_expected jsonb,p_phase text,p_payload jsonb,p_job text,p_status text,p_render text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $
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
 IF r.source_snapshot IS NOT NULL THEN
  IF marker->'source_identity' IS DISTINCT FROM r.source_snapshot->'identity'
  OR o.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM r.source_snapshot->'identity'
  OR marker->>'previous_claim_id' IS DISTINCT FROM r.source_snapshot->>'prior_claim_id'
  OR o.error_messages ? 'Studio_Selected_Photo_Render_Claim'
  OR p_payload ? 'studio_selected_photo_admission_v1'
  OR (p_payload-ARRAY['filename','music','voiceover']) IS DISTINCT FROM
     ((r.source_snapshot->'props')-ARRAY['filename','music','voiceover','studio_selected_photo_admission_v1'])
  OR ((p_payload->'music')-ARRAY['volume','duckingEnabled','duckingMultiplier','duckFadeFrames'])
      IS DISTINCT FROM ((r.source_snapshot->'props'->'music')-ARRAY['volume','duckingEnabled','duckingMultiplier','duckFadeFrames'])
  OR ((p_payload->'voiceover')-'volume') IS DISTINCT FROM ((r.source_snapshot->'props'->'voiceover')-'volume')
  THEN RETURN jsonb_build_object('accepted',false,'reason','immutable Story source changed'); END IF;
 END IF;
 PERFORM set_config('studio.scoped_mix_write',p_revision::text,true);
 IF p_phase='claim' AND r.state='accepted' THEN
  UPDATE public.factory_scoped_mix_4324 SET state='claimed',payload=p_payload,last_checked_at=stamp WHERE revision_id=p_revision;
  UPDATE public.platform_outputs p SET error_messages=p.error_messages||jsonb_build_object('Studio_Scoped_Mix_4324',marker||'{"state":"claimed"}'::jsonb),updated_at=stamp WHERE p.id=o.id;
 ELSIF p_phase='attach' AND r.state='claimed' AND r.payload=p_payload
 AND coalesce(p_job,'') ~ '^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}
 AND p_status='http://127.0.0.1:3333/status/'||p_job
 AND p_render ~ ('^http://127[.]0[.]0[.]1:3333/out/managed-v1-'||p_job||'-[a-f0-9]{32}[.]mp4) THEN
  UPDATE public.factory_scoped_mix_4324 SET state='attached',job_id=p_job,status_url=p_status,last_checked_at=stamp WHERE revision_id=p_revision;
  UPDATE public.platform_outputs p SET remotion_job_id=p_job,remotion_props=p_payload,remotion_props_text=p_payload::text,
    render_status='Rendering',error_messages=p.error_messages||jsonb_build_object(
    'Studio_Scoped_Mix_4324',marker||jsonb_build_object('state','attached','job_id',p_job),
    'Remotion_Status_URL',p_status,'Render_Server_URL',p_render),updated_at=stamp WHERE p.id=o.id;
 ELSE PERFORM set_config('studio.scoped_mix_write','',true); RETURN jsonb_build_object('accepted',false); END IF;
 PERFORM set_config('studio.scoped_mix_write','',true);
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'phase',p_phase);
END $;

CREATE OR REPLACE FUNCTION public.studio_4324_reconcile_scoped_mix(p_revision uuid,p_expected jsonb,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $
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
   PERFORM set_config('studio.scoped_mix_write',p_revision::text,true);
   UPDATE public.platform_outputs p SET error_messages=p.error_messages||jsonb_build_object('Studio_Scoped_Mix_4324',marker||'{"state":"needs_attention"}'::jsonb),updated_at=stamp WHERE p.id=o.id;
   PERFORM set_config('studio.scoped_mix_write','',true);
  END IF;
 ELSIF p_action='complete' THEN
  IF jsonb_typeof(o.error_messages->'Studio_Media_Contract_Receipt_JSON')='object' THEN proof:=o.error_messages->'Studio_Media_Contract_Receipt_JSON';
  ELSE proof:=(o.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb; END IF;
  IF r.source_snapshot IS NOT NULL AND (
    marker->'source_identity' IS DISTINCT FROM r.source_snapshot->'identity'
    OR o.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM r.source_snapshot->'identity'
    OR proof->'contract'->'input_source_hashes' IS DISTINCT FROM r.source_snapshot->'proof'->'contract'->'input_source_hashes'
    OR r.artifact_reservation IS NULL
    OR proof->>'drive_file_id' IS DISTINCT FROM r.artifact_reservation->>'drive_id'
    OR proof->>'sha256' IS DISTINCT FROM r.artifact_reservation->>'sha256'
    OR proof->>'size_bytes' IS DISTINCT FROM r.artifact_reservation->>'size_bytes'
  ) THEN RETURN jsonb_build_object('accepted',false,'reason','scoped Story artifact or source proof changed'); END IF;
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
  OR coalesce(proof->>'sha256','') !~ '^[a-f0-9]{64} OR jsonb_typeof(proof->'encoded') IS DISTINCT FROM 'object'
  OR coalesce(proof->>'drive_file_id','')='' OR position('/'||(proof->>'drive_file_id')||'/' in o.final_file_url)=0
  OR o.remotion_props IS DISTINCT FROM r.payload OR r.payload->>'filename' IS DISTINCT FROM o.output_filename
  OR (o.error_messages->>'Studio_Preview_Updated_At')::timestamptz IS NULL
  OR (o.error_messages->>'Studio_Preview_Updated_At')::timestamptz<r.accepted_at
  OR proof->>'version' IS DISTINCT FROM '1'
  OR r.job_id IS NOT DISTINCT FROM r.previous_job
  OR jsonb_typeof(proof->'size_bytes') IS DISTINCT FROM 'number' OR (proof->>'size_bytes')::numeric<=1000
  OR proof->'renderer_terminal_proof'->>'ok' IS DISTINCT FROM 'true'
  OR proof->'renderer_terminal_proof'->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
  OR proof->'renderer_terminal_proof'->>'claim_id' IS DISTINCT FROM p_revision::text
  OR proof->'renderer_terminal_proof'->>'job_id' IS DISTINCT FROM r.job_id
  OR proof->'renderer_terminal_proof'->>'status' IS DISTINCT FROM 'completed'
  OR proof->'renderer_terminal_proof'->'artifact'->>'sha256' IS DISTINCT FROM proof->>'sha256'
  OR proof->'renderer_terminal_proof'->'artifact'->>'size_bytes' IS DISTINCT FROM proof->>'size_bytes'
  OR proof->'r2_preview_proof'->>'schema' IS DISTINCT FROM 'studio.r2-render-preview.1'
  OR proof->'r2_preview_proof'->>'key' IS DISTINCT FROM o.error_messages->>'Studio_Preview_R2_Key'
  OR coalesce(proof->'r2_preview_proof'->>'key','') NOT LIKE '%/jobs/'||r.job_id||'.mp4'
  OR proof->'r2_preview_proof'->>'sha256' IS DISTINCT FROM proof->>'sha256'
  OR proof->'r2_preview_proof'->>'size_bytes' IS DISTINCT FROM proof->>'size_bytes'
  OR proof->'contract'->>'frames' IS DISTINCT FROM o.render_total_frames::text
  OR coalesce((proof->'contract'->>'fps')::numeric,0)<=0
  OR jsonb_typeof(proof->'encoded'->'duration_seconds') IS DISTINCT FROM 'number'
  OR abs((proof->'encoded'->>'duration_seconds')::numeric-o.render_total_frames/(proof->'contract'->>'fps')::numeric)>greatest(1/(proof->'contract'->>'fps')::numeric,0.035)+0.005
  OR (proof->'encoded'->>'encoded_frames' IS NOT NULL AND proof->'encoded'->>'encoded_frames' IS DISTINCT FROM o.render_total_frames::text)
  OR proof->'encoded'->>'width' IS DISTINCT FROM proof->'contract'->>'width'
  OR proof->'encoded'->>'height' IS DISTINCT FROM proof->'contract'->>'height'
  OR proof->'contract'->'required_audio'->>'music' IS DISTINCT FROM (o.studio_effective_background_music_mode='Yes')::text
  OR proof->'contract'->'required_audio'->>'voiceover' IS DISTINCT FROM (o.studio_effective_voiceover_mode='Yes')::text
  OR proof->'encoded'->>'audio_streams' IS DISTINCT FROM '1'
  OR jsonb_typeof(proof->'encoded'->'peak_db') IS DISTINCT FROM 'number' OR (proof->'encoded'->>'peak_db')::numeric<=-35
  OR jsonb_typeof(proof->'encoded'->'mean_db') IS DISTINCT FROM 'number' OR (proof->'encoded'->>'mean_db')::numeric<=-50
  OR (o.studio_effective_background_music_mode='Yes' AND (
    abs(coalesce((r.payload->'music'->>'volume')::numeric,-1)-(r.mix->>'music')::numeric)>0.0001
    OR r.payload->'music'->>'duckingEnabled' IS DISTINCT FROM r.mix->>'ducking'
    OR r.payload->'music'->>'duckFadeFrames' IS DISTINCT FROM r.mix->>'fade'
    OR abs(coalesce((r.payload->'music'->>'duckingMultiplier')::numeric,-1)
      -CASE WHEN (r.mix->>'ducking')::boolean AND (r.mix->>'music')::numeric>0 THEN (r.mix->>'ducked')::numeric/(r.mix->>'music')::numeric ELSE 0 END)>0.0001))
  OR (o.studio_effective_voiceover_mode='Yes' AND (coalesce(r.payload->>'sceneVoiceoverAuthority','false')='true'
    OR abs(coalesce((r.payload->'voiceover'->>'volume')::numeric,-1)-(r.mix->>'voice')::numeric)>0.0001))
  THEN RETURN jsonb_build_object('accepted',false); END IF;
  PERFORM set_config('studio.scoped_mix_write',p_revision::text,true);
  UPDATE public.platform_outputs p SET do_not_publish=false,review_status='Review Sent',
   publish_hold_source=NULL,publish_hold_reason=NULL,
   publish_hold_release_actor='quality-agent-4324',publish_hold_release_note='Exact scoped mix and encoded media verified; fresh human review required',
   error_messages=p.error_messages||jsonb_build_object('Studio_Scoped_Mix_4324',marker||jsonb_build_object('state','completed','quality_checked_at',stamp)),
   updated_at=stamp WHERE p.id=o.id RETURNING p.* INTO o;
  IF o.do_not_publish IS DISTINCT FROM false OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.auto_publish_enabled IS TRUE
  THEN RAISE EXCEPTION 'scoped QA release not verified'; END IF;
  UPDATE public.factory_scoped_mix_4324 SET state='completed',completed_at=stamp,last_checked_at=stamp WHERE revision_id=p_revision;
  PERFORM set_config('studio.scoped_mix_write','',true);
 ELSE RETURN jsonb_build_object('accepted',false); END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'action',p_action);
END $;

CREATE OR REPLACE FUNCTION public.guard_scoped_mix_4324() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fence$
DECLARE old_marker jsonb:=OLD.error_messages->'Studio_Scoped_Mix_4324';
 new_marker jsonb:=NEW.error_messages->'Studio_Scoped_Mix_4324'; proof jsonb; k text;
BEGIN
 IF old_marker IS NULL THEN RETURN NEW; END IF;
 IF current_setting('studio.scoped_mix_write',true)=old_marker->>'revision_id' THEN RETURN NEW; END IF;
 IF old_marker->>'state'='completed' THEN
  IF new_marker IS NULL THEN RAISE EXCEPTION 'scoped mix isolation receipt cannot be erased'; END IF;
  RETURN NEW;
 END IF;
 IF old_marker ? 'source_identity' AND (
  NEW.selected_assets IS DISTINCT FROM OLD.selected_assets
  OR NEW.error_messages ? 'Studio_Selected_Photo_Render_Claim'
  OR NEW.error_messages ? 'Studio_Selected_Photo_R5_Artifact_Reservation'
 ) THEN RAISE EXCEPTION 'scoped Story source identity cannot change'; END IF;
 IF new_marker IS DISTINCT FROM old_marker OR NEW.do_not_publish IS DISTINCT FROM true
 OR NEW.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324'
 OR NEW.publish_status IS DISTINCT FROM 'Not Ready' OR NEW.auto_publish_enabled IS TRUE
 OR NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.platform_post_url IS DISTINCT FROM OLD.platform_post_url
 OR NEW.scheduled_post_date IS DISTINCT FROM OLD.scheduled_post_date OR NEW.studio_scheduled_at IS DISTINCT FROM OLD.studio_scheduled_at
 OR NEW.youtube_scheduled_publish_at IS DISTINCT FROM OLD.youtube_scheduled_publish_at
 OR coalesce(NEW.review_status,'') IN ('Approved','Final Approved')
 OR NEW.output_status NOT IN ('In Production','Ready for Review','Failed','Changes Requested')
 OR NEW.remotion_job_id IS DISTINCT FROM OLD.remotion_job_id
 OR NEW.remotion_props IS DISTINCT FROM OLD.remotion_props OR NEW.output_filename IS DISTINCT FROM OLD.output_filename
 OR NEW.content_item_id IS DISTINCT FROM OLD.content_item_id OR NEW.content_profile_id IS DISTINCT FROM OLD.content_profile_id
 OR NEW.render_clip_list IS DISTINCT FROM OLD.render_clip_list OR NEW.render_total_frames IS DISTINCT FROM OLD.render_total_frames
 OR NEW.creative_render_manifest IS DISTINCT FROM OLD.creative_render_manifest
 THEN RAISE EXCEPTION 'scoped mix owns this pending output'; END IF;
 FOR k IN SELECT unnest(ARRAY['Voiceover_Volume','Voiceover_Render_Volume','Music_Volume','Music_Ducked_Volume','Music_Ducking_Enabled','Music_Duck_Fade_Frames','Review_Decision_At']) LOOP
  IF NEW.error_messages->k IS DISTINCT FROM OLD.error_messages->k THEN RAISE EXCEPTION 'scoped mix input changed'; END IF;
 END LOOP;
 IF NEW.render_status='Rendered' OR NEW.final_file_url IS NOT NULL OR NEW.studio_preview_url IS NOT NULL THEN
  IF jsonb_typeof(NEW.error_messages->'Studio_Media_Contract_Receipt_JSON')='object' THEN proof:=NEW.error_messages->'Studio_Media_Contract_Receipt_JSON';
  ELSE proof:=(NEW.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb; END IF;
  IF old_marker->>'state' IS DISTINCT FROM 'attached' OR proof->>'job_id' IS DISTINCT FROM old_marker->>'job_id'
   OR proof->>'preview_url' IS DISTINCT FROM NEW.studio_preview_url
   OR coalesce(proof->>'drive_file_id','')='' OR position('/'||(proof->>'drive_file_id')||'/' in coalesce(NEW.final_file_url,''))=0
   THEN RAISE EXCEPTION 'scoped mix stale renderer artifact'; END IF;
 END IF;
 RETURN NEW;
END $fence$;

-- Reserve a single new Drive ID before upload; retries can only reuse it.
CREATE OR REPLACE FUNCTION public.studio_4324_reserve_story_mix_artifact(
 p_revision uuid,p_expected jsonb,p_candidate text,p_binding jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $reserve$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE; saved jsonb;
BEGIN
 SELECT * INTO o FROM public.platform_outputs WHERE id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected THEN RETURN jsonb_build_object('accepted',false); END IF;
 SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=p_revision AND output_id=o.id FOR UPDATE;
 IF NOT FOUND OR r.source_snapshot IS NULL OR r.state IS DISTINCT FROM 'attached'
 OR o.error_messages->'Studio_Scoped_Mix_4324'->>'revision_id' IS DISTINCT FROM p_revision::text
 OR o.error_messages->'Studio_Scoped_Mix_4324'->>'state' IS DISTINCT FROM 'attached'
 OR o.do_not_publish IS DISTINCT FROM true OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324'
 OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.auto_publish_enabled IS TRUE
 OR o.render_status IS DISTINCT FROM 'Rendering' OR o.remotion_job_id IS DISTINCT FROM r.job_id
 OR o.final_file_storage_status IS DISTINCT FROM 'Uploading'
 OR o.remotion_props IS DISTINCT FROM r.payload OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
 OR jsonb_typeof(p_binding) IS DISTINCT FROM 'object'
 OR p_binding->>'job_id' IS DISTINCT FROM r.job_id OR p_binding->>'filename' IS DISTINCT FROM o.output_filename
 OR coalesce(p_binding->>'folder_id','') !~ '^[A-Za-z0-9_-]{10,200}
 OR coalesce(p_binding->>'sha256','') !~ '^[a-f0-9]{64}
 OR jsonb_typeof(p_binding->'size_bytes') IS DISTINCT FROM 'number'
 OR p_binding ? 'drive_id' THEN RETURN jsonb_build_object('accepted',false); END IF;
 IF (p_binding->>'size_bytes')::numeric<=1000 THEN RETURN jsonb_build_object('accepted',false); END IF;
 IF r.artifact_reservation IS NOT NULL THEN
  IF r.artifact_reservation-'drive_id' IS DISTINCT FROM p_binding THEN RETURN jsonb_build_object('accepted',false); END IF;
  RETURN jsonb_build_object('accepted',true,'reservation',r.artifact_reservation);
 END IF;
 IF coalesce(p_candidate,'') !~ '^[A-Za-z0-9_-]{10,200}
 OR p_candidate IS NOT DISTINCT FROM r.source_snapshot->'proof'->>'drive_file_id'
 THEN RETURN jsonb_build_object('accepted',false); END IF;
 saved:=p_binding||jsonb_build_object('drive_id',p_candidate);
 UPDATE public.factory_scoped_mix_4324 SET artifact_reservation=saved WHERE revision_id=p_revision;
 RETURN jsonb_build_object('accepted',true,'reservation',saved);
END $reserve$;
REVOKE ALL ON FUNCTION public.studio_4324_reserve_story_mix_artifact(uuid,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4324_reserve_story_mix_artifact(uuid,jsonb,text,jsonb) TO service_role;
COMMIT;
