-- Preserve original corrective timing and fenced one-time duration recovery.
BEGIN;
-- The existing unique pending index deliberately includes needs_attention.
-- A rejected, superseded attempt is historical (not completed/QA-approved)
-- and must not occupy the single active revision slot.
ALTER TABLE public.factory_scoped_mix_4324 DROP CONSTRAINT factory_scoped_mix_4324_state_check;
ALTER TABLE public.factory_scoped_mix_4324 ADD CONSTRAINT factory_scoped_mix_4324_state_check
 CHECK (state IN ('accepted','claimed','attached','completed','needs_attention','superseded'));
ALTER TABLE public.factory_scoped_mix_4324 ADD CONSTRAINT factory_corrective_superseded_2593_check
 CHECK (state<>'superseded' OR (mix ? 'corrective' AND job_id IS NOT NULL AND artifact_reservation IS NULL
 AND corrective_technical_qa IS NULL AND corrective_creative_qa IS NULL));
CREATE OR REPLACE FUNCTION public.studio_2593_accept_corrective_remix(
 p_expected jsonb,p_revision uuid,p_actor text,p_plan jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $fn$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 a public.media_assets%ROWTYPE; c public.content_items%ROWTYPE; pr public.content_profiles%ROWTYPE;
 bag jsonb; marker jsonb; m jsonb; payload jsonb; original jsonb; next_payload jsonb; clips jsonb;
 evidence jsonb; source jsonb; clip jsonb; selected jsonb; new_selection jsonb;
 previous jsonb; directives jsonb; filename text; master text; u text; key text;
 i int; n int; frames int; fps int; cursor_frames int:=0; approved boolean; wants_music boolean; wants_voice boolean;
 stamp timestamptz:=clock_timestamp();
BEGIN
 IF p_revision IS NULL OR coalesce(length(p_actor),0) NOT BETWEEN 1 AND 300
 OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object' OR jsonb_typeof(p_plan) IS DISTINCT FROM 'object'
 OR p_plan->>'revision_id' IS DISTINCT FROM p_revision::text OR p_plan->>'actor' IS DISTINCT FROM p_actor
 OR coalesce(length(p_plan->>'reason'),0) NOT BETWEEN 1 AND 1000
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid correction identity'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','missing output'); END IF;
 SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=p_revision;
 IF FOUND THEN
  IF r.output_id=o.id AND r.actor=p_actor AND r.mix->'corrective'->'plan'=p_plan
  THEN RETURN jsonb_build_object('accepted',true,'already_accepted',true,'revision_id',p_revision,'output_record_id',o.airtable_record_id,'state',r.state); END IF;
  RETURN jsonb_build_object('accepted',false,'reason','revision identity conflict');
 END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 previous:=to_jsonb(o);
 approved:=o.output_status='Approved for Publishing' AND o.review_status='Approved';
 IF previous IS DISTINCT FROM p_expected OR p_plan->>'output_record_id' IS DISTINCT FROM o.airtable_record_id
 OR p_plan->>'expected_job_id' IS DISTINCT FROM o.remotion_job_id
 OR o.airtable_record_id !~ '^rec[A-Za-z0-9]{14}$' OR o.content_item_id IS NULL OR o.content_profile_id IS NULL
 OR o.render_status IS DISTINCT FROM 'Rendered' OR coalesce(o.remotion_job_id,'')=''
 OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')='' OR coalesce(o.output_filename,'') NOT LIKE 'studio-%.mp4'
 OR coalesce(o.platform,'') NOT IN ('Instagram','Facebook','YouTube','TikTok')
 OR coalesce(o.studio_output_type,'') NOT IN ('Reel','Short','Slideshow Video','Video Draft')
 OR NOT (coalesce(approved,false) OR (o.output_status='Changes Requested' AND o.review_status='Changes Requested'))
 OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
 OR coalesce(previous->>'publish_retry_eligible','false')='true'
 OR coalesce(previous->>'platform_publish_response','') NOT IN ('','{}','null')
 OR coalesce(previous->>'platform_publish_response_text','')<>'' OR coalesce(previous->>'tiktok_draft_status','')<>''
 OR bag ? 'Studio_Scoped_Mix_4324' OR bag ? 'Studio_Render_Review_Hold_ID'
 OR lower(coalesce(bag->>'Studio_Render_Review_Hold_Active','')) IN ('true','1')
 OR bag ? 'SM_Factory_Held_Review_Receipt' OR bag ? 'SM_2618_Creative_QA_Hold'
 OR coalesce(bag->>'Factory_Review_Handoff_Safety_Hold_At','')<>''
 OR EXISTS(SELECT 1 FROM jsonb_each_text(bag) j(k,v) WHERE
    (k ~* '^(Platform_(Post|Media)_ID|Publish_(Started|Locked)_At|Publish_Locked_By|Studio_Publish_Dispatch_(At|Count)|IG_Story_(Container|Post)_ID|IG_(Carousel|Reel)_Container_ID|FB_(Post|Video|Reel)_ID|YouTube_(Video_ID|Upload_ID)|TikTok_(Publish_ID|Draft_ID|Draft_Publish_ID|Upload_ID)|Last_Publish_Attempt_At|.*(Publish|Draft|Story|Reel|Carousel)_Attempt_Count)$'
    OR k ~ '^Studio_(Selected_Photo_|Concurrent_Render_Claim|R4_Render_Claim_4403|Shared_Render_Receipt_4403)') AND coalesce(v,'') NOT IN ('','0','false','null'))
 OR coalesce(o.selected_assets,'{}'::jsonb) ? 'selected_photo_render_identity'
 OR coalesce(o.remotion_props,'{}'::jsonb) ? 'selected_photo_render_identity'
 OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 WHERE output_id=o.id AND state<>'completed')
 THEN RETURN jsonb_build_object('accepted',false,'reason','stale, published, active or unrelated protected video'); END IF;
 IF approved THEN
   source:=coalesce(bag->'SM_Creative_QA_Hold_2593',bag->'SM_Creative_QA_Hold');
   IF o.do_not_publish IS DISTINCT FROM true OR coalesce(o.publish_hold_source,'') !~ '^quality_assurance(_|$)'
   OR source->>'status' IS DISTINCT FROM 'failed' OR source->>'render_job_id' IS DISTINCT FROM o.remotion_job_id
   OR jsonb_typeof(bag->'SM_Factory_Supabase_Approval_Receipt') IS DISTINCT FROM 'object'
   THEN RETURN jsonb_build_object('accepted',false,'reason','approved video lacks exact QA hold'); END IF;
 ELSE
   IF o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS TRUE
   OR coalesce(o.publish_hold_source,'')<>'' OR coalesce(o.publish_hold_reason,'')<>''
   OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
   OR bag ? 'SM_Creative_QA_Hold_2593' OR bag ? 'SM_Creative_QA_Hold'
   THEN RETURN jsonb_build_object('accepted',false,'reason','unrelated hold or schedule'); END IF;
 END IF;
 original:=o.remotion_props; payload:=p_plan->'payload'; m:=p_plan->'mix'; evidence:=p_plan->'evidence';
 IF jsonb_typeof(original) IS DISTINCT FROM 'object' OR jsonb_typeof(payload) IS DISTINCT FROM 'object'
 OR original->>'compositionId' IS DISTINCT FROM 'ChicagoShiningPhotoSequence'
 OR original->>'width' IS DISTINCT FROM '1080' OR original->>'height' IS DISTINCT FROM '1920'
 OR original->>'filename' IS DISTINCT FROM o.output_filename
 OR original ? 'studio_selected_photo_admission_v1' OR original->>'sceneVoiceoverAuthority'='true'
 OR jsonb_typeof(original->'clips') IS DISTINCT FROM 'array' OR jsonb_typeof(payload->'clips') IS DISTINCT FROM 'array'
 OR jsonb_typeof(o.selected_assets->'selected_clips') IS DISTINCT FROM 'array'
 OR jsonb_typeof(evidence->'sources') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_plan->'required_audio'->'music') IS DISTINCT FROM 'boolean'
 OR jsonb_typeof(p_plan->'required_audio'->'voiceover') IS DISTINCT FROM 'boolean'
 OR jsonb_typeof(original->'durationInFrames') IS DISTINCT FROM 'number'
 OR jsonb_typeof(original->'fps') IS DISTINCT FROM 'number'
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid historical render package'); END IF;
 frames:=(original->>'durationInFrames')::int; fps:=(original->>'fps')::int;
 n:=jsonb_array_length(original->'clips');
 IF frames NOT BETWEEN 1 AND 10800 OR fps NOT BETWEEN 24 AND 60 OR n NOT BETWEEN 1 AND 40
 OR original->>'expectedClipCount' IS DISTINCT FROM n::text
 OR jsonb_array_length(payload->'clips')<>n OR jsonb_array_length(o.selected_assets->'selected_clips')<>n
 OR (o.render_total_frames IS NOT NULL AND o.render_total_frames<>frames)
 THEN RETURN jsonb_build_object('accepted',false,'reason','timing or source count conflict'); END IF;
 SELECT * INTO c FROM public.content_items WHERE id=o.content_item_id FOR SHARE;
 IF NOT FOUND OR c.content_profile_id IS DISTINCT FROM o.content_profile_id
 THEN RETURN jsonb_build_object('accepted',false,'reason','content ownership changed'); END IF;
 SELECT * INTO pr FROM public.content_profiles WHERE id=o.content_profile_id FOR SHARE;
 IF NOT FOUND OR pr.airtable_record_id IS DISTINCT FROM p_plan->>'profile'
 THEN RETURN jsonb_build_object('accepted',false,'reason','profile ownership changed'); END IF;
 wants_music:=(p_plan->'required_audio'->>'music')::boolean;
 wants_voice:=(p_plan->'required_audio'->>'voiceover')::boolean;
 FOR key IN SELECT unnest(ARRAY['music','ducked','voice','fade']) LOOP
  IF jsonb_typeof(m->key) IS DISTINCT FROM 'number' THEN RETURN jsonb_build_object('accepted',false,'reason','invalid mix'); END IF;
 END LOOP;
 IF NOT(wants_music OR wants_voice) OR jsonb_typeof(m->'ducking') IS DISTINCT FROM 'boolean'
 OR (m->>'music')::numeric NOT BETWEEN 0 AND 1 OR (m->>'ducked')::numeric NOT BETWEEN 0 AND (m->>'music')::numeric
 OR (m->>'voice')::numeric NOT BETWEEN 0 AND 1.25 OR (m->>'fade')::numeric NOT BETWEEN 0 AND 90
 OR (m->>'fade')::numeric<>trunc((m->>'fade')::numeric)
 OR (wants_music AND (m->>'music')::numeric<=0) OR (wants_voice AND (m->>'voice')::numeric<=0)
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid corrective audio mix'); END IF;
 filename:=left(regexp_replace(o.output_filename,'[.]mp4$',''),120)||'-correction-'||p_revision::text||'.mp4';
 next_payload:=jsonb_set(original,'{filename}',to_jsonb(filename))||'{"timingMode":"authoritative","durationIsExplicit":true}'::jsonb;
 IF wants_music THEN
   SELECT * INTO a FROM public.media_assets WHERE id=(evidence->'music'->>'asset_id')::uuid FOR SHARE;
   IF NOT FOUND OR a.asset_role IS DISTINCT FROM 'Music' OR a.asset_status IS DISTINCT FROM 'Available'
   OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false
   OR coalesce(a.metadata->>'rights_status','') NOT IN ('Owned','Licensed')
   OR a.metadata->>'rights_status' IS DISTINCT FROM evidence->'music'->>'rights'
   OR coalesce(a.metadata->>'content_profile_airtable_id',pr.airtable_record_id)<>pr.airtable_record_id
   OR a.google_drive_file_id IS DISTINCT FROM evidence->'music'->>'drive_id'
   OR coalesce(a.google_drive_file_id,'') !~ '^[A-Za-z0-9_-]{10,200}$'
   OR a.metadata->'music_duration_probe_v1'->>'drive_file_id' IS DISTINCT FROM a.google_drive_file_id
   OR a.metadata->'music_duration_probe_v1'->>'sha256' IS DISTINCT FROM evidence->'music'->>'sha256'
   OR coalesce(evidence->'music'->>'sha256','') !~ '^[a-f0-9]{64}$'
   OR coalesce((a.metadata->'music_duration_probe_v1'->>'duration_seconds')::numeric,0)<frames::numeric/fps
   THEN RETURN jsonb_build_object('accepted',false,'reason','canonical music evidence changed'); END IF;
   u:='https://drive.google.com/uc?export=download&id='||a.google_drive_file_id;
   -- Compute exactly as JS, including fractional ducking multiplier. Check
   -- the client number separately within a strict tolerance before retaining it.
   IF jsonb_typeof(payload->'music'->'duckingMultiplier') IS DISTINCT FROM 'number'
   OR abs((payload->'music'->>'duckingMultiplier')::numeric-
      CASE WHEN (m->>'ducking')::boolean THEN (m->>'ducked')::numeric/(m->>'music')::numeric ELSE 0 END)>0.000000001
   THEN RETURN jsonb_build_object('accepted',false,'reason','ducking mismatch'); END IF;
   next_payload:=jsonb_set(next_payload,'{music}',jsonb_build_object('url',u,'volume',m->'music','startFromSeconds',0,
      'duckingEnabled',m->'ducking','duckingMultiplier',payload->'music'->'duckingMultiplier','duckFadeFrames',m->'fade'));
 ELSE
   next_payload:=jsonb_set(next_payload,'{music}','{"url":"","volume":0,"startFromSeconds":0}'::jsonb);
 END IF;
 IF wants_voice THEN
   master:=c.extras->>'Voiceover_Google_Drive_File_ID';
   IF c.voiceover_status IS DISTINCT FROM 'Generated' OR c.extras->>'Voiceover_Normalization_Status' IS DISTINCT FROM 'Normalized'
   OR coalesce(master,'') !~ '^[A-Za-z0-9_-]{10,200}$' OR master IS DISTINCT FROM evidence->'voiceover'->>'drive_id'
   OR c.id::text IS DISTINCT FROM evidence->'voiceover'->>'content_id'
   OR coalesce((c.extras->>'Voiceover_Duration_Seconds')::numeric,0)<=0
   OR (c.extras->>'Voiceover_Duration_Seconds')::numeric>frames::numeric/fps
   OR (c.extras->>'Voiceover_Duration_Seconds')::numeric IS DISTINCT FROM (evidence->'voiceover'->>'duration_seconds')::numeric
   THEN RETURN jsonb_build_object('accepted',false,'reason','canonical narration evidence changed'); END IF;
   u:='https://drive.google.com/uc?export=download&id='||master;
   next_payload:=jsonb_set(jsonb_set(next_payload,'{voiceover}',jsonb_build_object('url',u,'volume',m->'voice')),'{voiceoverUrl}',to_jsonb(u));
 ELSE next_payload:=next_payload-ARRAY['voiceover','voiceoverUrl']; END IF;
 clips:='[]'::jsonb; new_selection:='[]'::jsonb;
 FOR i IN 0..n-1 LOOP
   clip:=original->'clips'->i; selected:=o.selected_assets->'selected_clips'->i;
   IF clip->>'order' IS DISTINCT FROM (i+1)::text OR clip->>'startFrame' IS DISTINCT FROM cursor_frames::text
   OR jsonb_typeof(clip->'durationFrames') IS DISTINCT FROM 'number' OR (clip->>'durationFrames')::int<1
   OR clip->>'mediaKind' IS DISTINCT FROM 'photo' OR clip->>'src' IS DISTINCT FROM clip->>'url'
   OR coalesce(clip->>'mediaAssetRecordId','') !~ '^rec[A-Za-z0-9]{14}$'
   OR clip->>'mediaAssetRecordId' IS DISTINCT FROM selected->>'media_asset_record_id'
   OR clip->>'googleDriveFileId' IS DISTINCT FROM selected->>'google_drive_file_id'
   OR clip->>'url' IS DISTINCT FROM selected->>'url' OR clip->>'order' IS DISTINCT FROM selected->>'order'
   THEN RETURN jsonb_build_object('accepted',false,'reason','ordered source changed'); END IF;
   cursor_frames:=cursor_frames+(clip->>'durationFrames')::int;
   SELECT x INTO source FROM jsonb_array_elements(evidence->'sources') x WHERE x->>'clip_id'=clip->>'id';
   IF FOUND THEN
     SELECT * INTO a FROM public.media_assets WHERE id=(source->>'asset_id')::uuid FOR SHARE;
     master:=coalesce(a.metadata->>'source_master_drive_id',
       substring(a.metadata->>'asset_description' from 'Source master Drive ID: ([A-Za-z0-9_-]{10,200})'));
     IF NOT FOUND OR a.airtable_record_id IS DISTINCT FROM clip->>'mediaAssetRecordId'
     OR a.airtable_record_id IS DISTINCT FROM source->>'asset_record_id' OR a.asset_role IS DISTINCT FROM 'Raw Photo'
     OR a.asset_status IS DISTINCT FROM 'Available' OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false
     OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned'
     OR a.metadata->>'content_profile_airtable_id' IS DISTINCT FROM pr.airtable_record_id
     OR coalesce(master,'') !~ '^[A-Za-z0-9_-]{10,200}$' OR master IS DISTINCT FROM source->>'master_drive_id'
     OR master IS NOT DISTINCT FROM a.google_drive_file_id OR master IS NOT DISTINCT FROM clip->>'googleDriveFileId'
     OR clip->>'googleDriveFileId' IS DISTINCT FROM source->>'previous_drive_id'
     OR original->>'watermarkRequired' IS DISTINCT FROM 'true' OR coalesce(original->>'watermarkUrl','')=''
     THEN RETURN jsonb_build_object('accepted',false,'reason','canonical master lineage changed'); END IF;
     u:='https://drive.google.com/uc?export=download&id='||master;
     clip:=clip||jsonb_build_object('src',u,'url',u,'googleDriveFileId',master);
     selected:=selected||jsonb_build_object('src',u,'url',u,'google_drive_file_id',master,'google_drive_url',u);
   END IF;
   clips:=clips||jsonb_build_array(clip);new_selection:=new_selection||jsonb_build_array(selected);
 END LOOP;
 IF cursor_frames<>frames OR (SELECT count(DISTINCT x->>'clip_id') FROM jsonb_array_elements(evidence->'sources') x)<>jsonb_array_length(evidence->'sources')
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(evidence->'sources') x WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(original->'clips') y WHERE y->>'id'=x->>'clip_id'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','source correction count conflict'); END IF;
 next_payload:=jsonb_set(next_payload,'{clips}',clips);
 IF next_payload IS DISTINCT FROM payload THEN RETURN jsonb_build_object('accepted',false,'reason','payload differs from canonical correction'); END IF;
 selected:=jsonb_set(o.selected_assets,'{selected_clips}',new_selection);
 IF jsonb_typeof(selected->'render_prep')='object' THEN
   selected:=jsonb_set(selected,'{render_prep}',selected->'render_prep'||jsonb_build_object('output_filename',filename,'render_total_frames',frames,'render_clip_list_json',clips::text));
 END IF;
 marker:=jsonb_build_object('revision_id',p_revision,'state','accepted','accepted_at',stamp,'mix',m,'corrective',true);
 -- Keep the old approval, schedule, source package, provider and artifact
 -- identities as immutable receipt history, not active authorization.
 INSERT INTO public.factory_scoped_mix_4324(revision_id,output_id,output_record_id,actor,mix,state,previous_final,previous_preview,previous_job,accepted_at)
 VALUES(p_revision,o.id,o.airtable_record_id,p_actor,m||jsonb_build_object('corrective',jsonb_build_object('plan',p_plan,'previous',previous,'selected_assets',selected)),
 'accepted',o.final_file_url,o.studio_preview_url,o.remotion_job_id,stamp);
 BEGIN directives:=(bag->>'Studio_Output_Directives_JSON')::jsonb; EXCEPTION WHEN OTHERS THEN directives:='{}'::jsonb; END;
 directives:=coalesce(directives,'{}'::jsonb)||jsonb_build_object('voiceover_mode',CASE WHEN wants_voice THEN 'Yes' ELSE 'No' END,
   'background_music_mode',CASE WHEN wants_music THEN 'Yes' ELSE 'No' END,'voiceover_duration_seconds',CASE WHEN wants_voice THEN (evidence->'voiceover'->>'duration_seconds')::numeric ELSE 0 END);
 UPDATE public.platform_outputs SET
   output_status='In Production',review_status='Changes Requested',render_status='Ready for Render',publish_status='Not Ready',
   do_not_publish=true,auto_publish_enabled=false,production_approved_at=NULL,publish_hold_source='factory-scoped-mix-4324',
   publish_hold_reason='Corrective video revision requires independent creative QA and fresh human review',publish_hold_actor=p_actor,
   scheduled_post_date=NULL,studio_scheduled_at=NULL,youtube_scheduled_publish_at=NULL,
   final_file_url=NULL,publish_asset_url=NULL,studio_preview_url=NULL,remotion_job_id=NULL,remotion_props=NULL,final_file_storage_status=NULL,
   output_filename=filename,render_total_frames=frames,render_clip_list=clips,selected_assets=selected,
   studio_effective_voiceover_mode=CASE WHEN wants_voice THEN 'Yes' ELSE 'No' END,
   studio_effective_background_music_mode=CASE WHEN wants_music THEN 'Yes' ELSE 'No' END,
   error_messages=(bag-ARRAY['Final_File_ID','Final_File_Name','Output_URL','Remotion_Status_URL','Remotion_Props_JSON','Render_Server_URL',
     'Studio_Preview_R2_Key','Studio_Preview_Updated_At','Studio_Media_Contract_Receipt_JSON','Remotion_Error_Message','Final_File_Error_Message',
     'SM_Factory_Supabase_Approval_Receipt','SM_Scheduling_Approval_Preflight_v1','Voiceover_URL','Music_URL'])
   ||jsonb_build_object('Studio_Scoped_Mix_4324',marker,'SM_Creative_QA_Hold',jsonb_build_object('status','failed','render_job_id',o.remotion_job_id,'correction_revision',p_revision),
    'Review_Decision_At',stamp,'Review_Notes',concat_ws(E'\n',nullif(bag->>'Review_Notes',''),'Studio review mix applied by '||p_actor||' at '||(to_jsonb(stamp)#>>'{}')||': '||(p_plan->>'reason')),'Output_Filename',filename,'Render_Total_Frames',frames,'Studio_Output_Directives_JSON',directives::text,
    'Voiceover_URL',payload->'voiceover'->>'url','Music_URL',payload->'music'->>'url','Voiceover_Volume',m->'voice','Voiceover_Render_Volume',m->'voice',
    'Music_Volume',m->'music','Music_Ducked_Volume',m->'ducked','Music_Ducking_Enabled',m->'ducking','Music_Duck_Fade_Frames',m->'fade'),
   updated_at=stamp WHERE id=o.id RETURNING * INTO o;
 IF o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS TRUE OR o.output_status IS DISTINCT FROM 'In Production'
 OR o.render_status IS DISTINCT FROM 'Ready for Render' OR o.review_status IS DISTINCT FROM 'Changes Requested' OR o.final_file_url IS NOT NULL OR o.remotion_job_id IS NOT NULL
 OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324' OR o.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM marker
 OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR o.studio_scheduled_at IS NOT NULL
 THEN RAISE EXCEPTION 'corrective admission readback failed'; END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'output_record_id',o.airtable_record_id,'state','accepted');
END $fn$;


-- Only an integrity-rejected, unharvested legacy corrective render may be
-- superseded. Preserve its immutable receipt; never reuse its provider key.
CREATE OR REPLACE FUNCTION public.studio_2593_retry_corrective_duration(
 p_expected jsonb,p_failed uuid,p_retry uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $retry$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 existing public.factory_scoped_mix_4324%ROWTYPE; marker jsonb; plan jsonb; next_mix jsonb;
 stamp timestamptz:=clock_timestamp(); frames int; fps int; cursor_frames int:=0; clip jsonb;
BEGIN
 IF p_failed IS NULL OR p_retry IS NULL OR p_retry=p_failed OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','identity'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','missing output'); END IF;
 SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=p_failed AND output_id=o.id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','missing failed receipt'); END IF;
 SELECT * INTO existing FROM public.factory_scoped_mix_4324 WHERE revision_id=p_retry;
 IF FOUND THEN
  IF existing.output_id=o.id AND existing.mix->'corrective'->>'duration_retry_of'=p_failed::text
  THEN RETURN jsonb_build_object('accepted',true,'already_accepted',true,'revision_id',p_retry,'state',existing.state); END IF;
  RETURN jsonb_build_object('accepted',false,'reason','retry identity conflict');
 END IF;
 marker:=o.error_messages->'Studio_Scoped_Mix_4324';
 plan:=r.mix->'corrective'->'plan';
 IF to_jsonb(o) IS DISTINCT FROM p_expected OR r.state IS DISTINCT FROM 'attached'
 OR r.output_record_id IS DISTINCT FROM o.airtable_record_id
 OR r.mix->'corrective' ? 'duration_retry_of'
 OR r.source_snapshot IS NOT NULL OR r.artifact_reservation IS NOT NULL
 OR r.corrective_technical_qa IS NOT NULL OR r.corrective_creative_qa IS NOT NULL
 OR jsonb_typeof(plan) IS DISTINCT FROM 'object' OR plan->>'revision_id' IS DISTINCT FROM p_failed::text
 OR r.payload IS DISTINCT FROM plan->'payload' OR o.remotion_props IS DISTINCT FROM r.payload
 OR r.payload->>'timingMode'='authoritative' OR r.payload->>'durationIsExplicit'='true'
 OR marker->>'revision_id' IS DISTINCT FROM p_failed::text OR marker->>'state' IS DISTINCT FROM 'attached'
 OR marker->>'corrective' IS DISTINCT FROM 'true' OR marker->>'job_id' IS DISTINCT FROM r.job_id
 OR r.job_id IS NULL OR o.remotion_job_id IS DISTINCT FROM r.job_id
 OR r.status_url IS DISTINCT FROM ('http://127.0.0.1:3333/status/'||r.job_id)
 OR o.error_messages->>'Remotion_Status_URL' IS DISTINCT FROM r.status_url
 OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Blocked'
 OR o.review_status IS DISTINCT FROM 'Changes Requested' OR o.publish_status IS DISTINCT FROM 'Not Ready'
 OR o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false
 OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324'
 OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
 OR coalesce(o.platform_post_url,'')<>'' OR o.scheduled_post_date IS NOT NULL
 OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
 OR o.final_file_url IS NOT NULL OR o.studio_preview_url IS NOT NULL OR o.publish_asset_url IS NOT NULL
 OR o.error_messages ? 'Studio_Media_Contract_Receipt_JSON'
 OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt'
 OR coalesce(o.error_messages->>'Remotion_Error_Message','') !~ '^Studio encoded media integrity guard: encoded duration [0-9.]+s differs from planned [0-9.]+s$'
 OR o.error_messages->>'Final_File_Error_Message' IS DISTINCT FROM o.error_messages->>'Remotion_Error_Message'
 OR o.selected_assets IS DISTINCT FROM r.mix->'corrective'->'selected_assets'
 OR o.render_clip_list IS DISTINCT FROM r.payload->'clips'
 OR o.output_filename IS DISTINCT FROM r.payload->>'filename'
 OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 WHERE output_id=o.id AND revision_id<>p_failed AND state IN ('accepted','claimed','attached'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','failed revision or publication fence changed'); END IF;
 IF r.payload->>'compositionId' IS DISTINCT FROM 'ChicagoShiningPhotoSequence'
 OR jsonb_typeof(r.payload->'durationInFrames') IS DISTINCT FROM 'number'
 OR jsonb_typeof(r.payload->'fps') IS DISTINCT FROM 'number'
 OR jsonb_typeof(r.payload->'clips') IS DISTINCT FROM 'array'
 THEN RETURN jsonb_build_object('accepted',false,'reason','timeline unavailable'); END IF;
 frames:=(r.payload->>'durationInFrames')::int; fps:=(r.payload->>'fps')::int;
 IF frames NOT BETWEEN 1 AND 10800 OR fps NOT BETWEEN 24 AND 60 OR o.render_total_frames IS DISTINCT FROM frames
 OR jsonb_array_length(r.payload->'clips') NOT BETWEEN 1 AND 40
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid timeline'); END IF;
 FOR clip IN SELECT value FROM jsonb_array_elements(r.payload->'clips') LOOP
  IF clip->>'startFrame' IS DISTINCT FROM cursor_frames::text OR jsonb_typeof(clip->'durationFrames') IS DISTINCT FROM 'number'
  OR (clip->>'durationFrames')::int<1 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid boundaries'); END IF;
  cursor_frames:=cursor_frames+(clip->>'durationFrames')::int;
 END LOOP;
 IF cursor_frames<>frames THEN RETURN jsonb_build_object('accepted',false,'reason','duration mismatch'); END IF;
 plan:=jsonb_set(jsonb_set(plan,'{revision_id}',to_jsonb(p_retry)),'{payload}',r.payload||'{"timingMode":"authoritative","durationIsExplicit":true}'::jsonb);
 next_mix:=jsonb_set(r.mix,'{corrective}',r.mix->'corrective'||jsonb_build_object('plan',plan,'duration_retry_of',p_failed,'failed_job_id',r.job_id,'failed_reason',o.error_messages->>'Remotion_Error_Message'));
 marker:=jsonb_build_object('revision_id',p_retry,'state','accepted','accepted_at',stamp,'mix',plan->'mix','corrective',true);
 UPDATE public.factory_scoped_mix_4324 SET state='superseded',last_checked_at=stamp WHERE revision_id=p_failed;
 INSERT INTO public.factory_scoped_mix_4324(revision_id,output_id,output_record_id,actor,mix,state,previous_final,previous_preview,previous_job,accepted_at)
 VALUES(p_retry,o.id,o.airtable_record_id,r.actor,next_mix,'accepted',r.previous_final,r.previous_preview,r.previous_job,stamp);
 -- Use the established scoped CAS write authority; keep the corrective QA
 -- guard active (no change to selected assets, approval or creative hold).
 PERFORM set_config('studio.scoped_mix_write',p_failed::text,true);
 UPDATE public.platform_outputs SET render_status='Ready for Render',remotion_job_id=NULL,remotion_props=NULL,final_file_storage_status=NULL,
 error_messages=(error_messages-ARRAY['Remotion_Status_URL','Render_Server_URL','Remotion_Props_JSON','Remotion_Error_Message','Final_File_Error_Message'])
 ||jsonb_build_object('Studio_Scoped_Mix_4324',marker),updated_at=stamp WHERE id=o.id RETURNING * INTO o;
 PERFORM set_config('studio.scoped_mix_write','',true);
 IF o.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM marker OR o.render_status IS DISTINCT FROM 'Ready for Render'
 OR o.remotion_job_id IS NOT NULL OR o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'duration retry readback failed'; END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_retry,'state','accepted','output_record_id',o.airtable_record_id);
END $retry$;
REVOKE ALL ON FUNCTION public.studio_2593_accept_corrective_remix(jsonb,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_accept_corrective_remix(jsonb,uuid,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.studio_2593_retry_corrective_duration(jsonb,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_retry_corrective_duration(jsonb,uuid,uuid) TO service_role;
COMMIT;
