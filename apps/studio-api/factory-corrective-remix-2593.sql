-- #2593 reviewed SQL candidate, deliberately not a production migration yet.
-- Uses the #4324 durable receipt; no separate render queue or parent mutation.
-- Activate only after the protected release and independent QA completion path.
BEGIN;
ALTER TABLE public.factory_scoped_mix_4324 ADD COLUMN IF NOT EXISTS corrective_technical_qa jsonb,
 ADD COLUMN IF NOT EXISTS corrective_creative_qa jsonb;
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
 next_payload:=jsonb_set(original,'{filename}',to_jsonb(filename));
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
   final_file_url=NULL,publish_asset_url=NULL,studio_preview_url=NULL,remotion_job_id=NULL,remotion_props=NULL,remotion_props_text=NULL,final_file_storage_status=NULL,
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
REVOKE ALL ON FUNCTION public.studio_2593_accept_corrective_remix(jsonb,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_accept_corrective_remix(jsonb,uuid,text,jsonb) TO service_role;

-- Enforce exact frozen launch body in the existing #4324 claim transaction.
-- Never let its original technical-only completion clear a corrective hold.
CREATE OR REPLACE FUNCTION public.guard_corrective_remix_receipt_2593() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $guard$
BEGIN
 IF NOT (OLD.mix ? 'corrective') THEN RETURN NEW; END IF;
 IF NEW.mix IS DISTINCT FROM OLD.mix OR NEW.actor IS DISTINCT FROM OLD.actor OR NEW.output_id IS DISTINCT FROM OLD.output_id
 OR NEW.output_record_id IS DISTINCT FROM OLD.output_record_id OR NEW.previous_job IS DISTINCT FROM OLD.previous_job
 OR NEW.previous_final IS DISTINCT FROM OLD.previous_final OR NEW.previous_preview IS DISTINCT FROM OLD.previous_preview
 OR (NEW.payload IS NOT NULL AND NEW.payload IS DISTINCT FROM OLD.mix->'corrective'->'plan'->'payload')
 OR (OLD.corrective_technical_qa IS NOT NULL AND NEW.corrective_technical_qa IS DISTINCT FROM OLD.corrective_technical_qa)
 OR (OLD.corrective_creative_qa IS NOT NULL AND NEW.corrective_creative_qa IS DISTINCT FROM OLD.corrective_creative_qa)
 OR (NEW.corrective_technical_qa IS DISTINCT FROM OLD.corrective_technical_qa AND current_setting('studio.corrective_technical_qa',true) IS DISTINCT FROM OLD.revision_id::text)
 OR (NEW.corrective_creative_qa IS DISTINCT FROM OLD.corrective_creative_qa AND current_setting('studio.corrective_creative_qa',true) IS DISTINCT FROM OLD.revision_id::text)
 OR (NEW.state='completed' AND (current_setting('studio.corrective_complete',true) IS DISTINCT FROM OLD.revision_id::text
     OR OLD.corrective_technical_qa IS NULL OR OLD.corrective_creative_qa IS NULL))
 THEN RAISE EXCEPTION 'corrective revision is immutable and awaits independent creative QA completion'; END IF;
 RETURN NEW;
END $guard$;
DROP TRIGGER IF EXISTS guard_corrective_remix_receipt_2593 ON public.factory_scoped_mix_4324;
CREATE TRIGGER guard_corrective_remix_receipt_2593 BEFORE UPDATE ON public.factory_scoped_mix_4324
FOR EACH ROW EXECUTE FUNCTION public.guard_corrective_remix_receipt_2593();

-- Existing #4324 guard fences old job/artifact and schedules. Also pin
-- audio intent, selected sources and the active corrective QA evidence.
CREATE OR REPLACE FUNCTION public.guard_corrective_remix_output_2593() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $guard$
BEGIN
 IF OLD.error_messages->'Studio_Scoped_Mix_4324'->>'corrective' IS DISTINCT FROM 'true' THEN RETURN NEW; END IF;
 IF current_setting('studio.corrective_complete',true)=OLD.error_messages->'Studio_Scoped_Mix_4324'->>'revision_id' THEN RETURN NEW; END IF;
 IF OLD.error_messages->'Studio_Scoped_Mix_4324'->>'state'='completed' THEN
   IF NEW.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM OLD.error_messages->'Studio_Scoped_Mix_4324'
    OR NEW.error_messages->'SM_Corrective_QA_Receipt_2593' IS DISTINCT FROM OLD.error_messages->'SM_Corrective_QA_Receipt_2593'
   THEN RAISE EXCEPTION 'completed corrective QA history cannot be erased'; END IF;
   RETURN NEW;
 END IF;
 IF NEW.selected_assets IS DISTINCT FROM OLD.selected_assets
 OR NEW.studio_effective_voiceover_mode IS DISTINCT FROM OLD.studio_effective_voiceover_mode
 OR NEW.studio_effective_background_music_mode IS DISTINCT FROM OLD.studio_effective_background_music_mode
 OR NEW.error_messages->'SM_Creative_QA_Hold' IS DISTINCT FROM OLD.error_messages->'SM_Creative_QA_Hold'
 OR NEW.error_messages->'SM_Creative_QA_Hold_2593' IS DISTINCT FROM OLD.error_messages->'SM_Creative_QA_Hold_2593'
 OR NEW.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR NEW.production_approved_at IS NOT NULL
 OR NEW.do_not_publish IS DISTINCT FROM true OR NEW.auto_publish_enabled IS TRUE
 OR NEW.scheduled_post_date IS NOT NULL OR NEW.studio_scheduled_at IS NOT NULL OR NEW.youtube_scheduled_publish_at IS NOT NULL
 THEN RAISE EXCEPTION 'corrective output requires independent creative QA; no authorization or source changes'; END IF;
 RETURN NEW;
END $guard$;
DROP TRIGGER IF EXISTS zz_guard_corrective_remix_2593 ON public.platform_outputs;
CREATE TRIGGER zz_guard_corrective_remix_2593 BEFORE UPDATE ON public.platform_outputs
FOR EACH ROW EXECUTE FUNCTION public.guard_corrective_remix_output_2593();

CREATE OR REPLACE FUNCTION public.studio_2593_reserve_corrective_artifact(
 p_revision uuid,p_expected jsonb,p_candidate text,p_binding jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $reserve$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE; saved jsonb;
BEGIN
 SELECT * INTO o FROM public.platform_outputs WHERE id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected THEN RETURN jsonb_build_object('accepted',false); END IF;
 SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=p_revision AND output_id=o.id FOR UPDATE;
 IF NOT FOUND OR NOT (r.mix ? 'corrective') OR r.source_snapshot IS NOT NULL OR r.state IS DISTINCT FROM 'attached'
 OR o.error_messages->'Studio_Scoped_Mix_4324'->>'revision_id' IS DISTINCT FROM p_revision::text
 OR o.error_messages->'Studio_Scoped_Mix_4324'->>'state' IS DISTINCT FROM 'attached'
 OR o.error_messages->'Studio_Scoped_Mix_4324'->>'corrective' IS DISTINCT FROM 'true'
 OR o.selected_assets IS DISTINCT FROM r.mix->'corrective'->'selected_assets'
 OR r.payload IS DISTINCT FROM r.mix->'corrective'->'plan'->'payload'
 OR o.do_not_publish IS DISTINCT FROM true OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324'
 OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.auto_publish_enabled IS TRUE
 OR o.render_status IS DISTINCT FROM 'Rendering' OR o.remotion_job_id IS DISTINCT FROM r.job_id
 OR o.final_file_storage_status IS DISTINCT FROM 'Uploading'
 OR o.remotion_props IS DISTINCT FROM r.payload OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
 OR jsonb_typeof(p_binding) IS DISTINCT FROM 'object'
 OR p_binding->>'job_id' IS DISTINCT FROM r.job_id OR p_binding->>'filename' IS DISTINCT FROM o.output_filename
 OR coalesce(p_binding->>'folder_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
 OR coalesce(p_binding->>'sha256','') !~ '^[a-f0-9]{64}$'
 OR jsonb_typeof(p_binding->'size_bytes') IS DISTINCT FROM 'number'
 OR p_binding ? 'drive_id' THEN RETURN jsonb_build_object('accepted',false); END IF;
 IF (p_binding->>'size_bytes')::numeric<=1000 THEN RETURN jsonb_build_object('accepted',false); END IF;
 IF r.artifact_reservation IS NOT NULL THEN
  IF r.artifact_reservation-'drive_id' IS DISTINCT FROM p_binding THEN RETURN jsonb_build_object('accepted',false); END IF;
  RETURN jsonb_build_object('accepted',true,'reservation',r.artifact_reservation);
 END IF;
 IF coalesce(p_candidate,'') !~ '^[A-Za-z0-9_-]{10,200}$'
 OR p_candidate IS NOT DISTINCT FROM r.mix->'corrective'->'previous'->'error_messages'->>'Final_File_ID'
 THEN RETURN jsonb_build_object('accepted',false); END IF;
 saved:=p_binding||jsonb_build_object('drive_id',p_candidate);
 UPDATE public.factory_scoped_mix_4324 SET artifact_reservation=saved WHERE revision_id=p_revision;
 RETURN jsonb_build_object('accepted',true,'reservation',saved);
END $reserve$;
REVOKE ALL ON FUNCTION public.studio_2593_reserve_corrective_artifact(uuid,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_reserve_corrective_artifact(uuid,jsonb,text,jsonb) TO service_role;

-- Validate an independently retrieved, exact rendered artifact before any QA
-- observation. The generic #4324 technical completion is still fenced.
CREATE OR REPLACE FUNCTION public.studio_2593_corrective_render_proof(p_row jsonb,p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $proof$
DECLARE b jsonb:=p_row->'error_messages'; m jsonb:=b->'Studio_Scoped_Mix_4324'; p jsonb; a jsonb:=p_receipt->'artifact_reservation'; k text;
BEGIN
 IF jsonb_typeof(b->'Studio_Media_Contract_Receipt_JSON')='object' THEN p:=b->'Studio_Media_Contract_Receipt_JSON';
 ELSE p:=(b->>'Studio_Media_Contract_Receipt_JSON')::jsonb; END IF;
 k:='studio/previews/'||(p_row->>'airtable_record_id')||'/jobs/'||(p_row->>'remotion_job_id')||'.mp4';
 RETURN coalesce(
   p_receipt->'mix' ? 'corrective' AND p_receipt->>'state'='attached'
   AND p_receipt->>'output_id'=p_row->>'id' AND p_receipt->>'output_record_id'=p_row->>'airtable_record_id'
   AND m->>'corrective'='true' AND m->>'state'='attached' AND m->>'revision_id'=p_receipt->>'revision_id'
   AND m->>'job_id'=p_row->>'remotion_job_id' AND p_receipt->>'job_id'=p_row->>'remotion_job_id'
   AND p_receipt->>'previous_job'<>p_row->>'remotion_job_id'
   AND p_row->>'render_status'='Rendered' AND p_row->>'output_status'='Ready for Review'
   AND p_row->>'do_not_publish'='true' AND p_row->>'auto_publish_enabled'='false'
   AND p_row->>'publish_hold_source'='factory-scoped-mix-4324' AND p_row->>'publish_status'='Not Ready'
   AND p_row->>'studio_scheduled_at' IS NULL AND p_row->>'scheduled_post_date' IS NULL AND p_row->>'youtube_scheduled_publish_at' IS NULL
   AND p_row->>'published_at' IS NULL AND coalesce(p_row->>'platform_post_url','')=''
   AND p_row->>'production_approved_at' IS NULL AND NOT(b ? 'SM_Factory_Supabase_Approval_Receipt')
   AND p_row->'selected_assets'=p_receipt->'mix'->'corrective'->'selected_assets'
   AND p_row->'remotion_props'=p_receipt->'payload' AND p_receipt->'payload'=p_receipt->'mix'->'corrective'->'plan'->'payload'
   AND p->>'version'='1' AND p->>'job_id'=p_row->>'remotion_job_id' AND p->>'sha256' ~ '^[a-f0-9]{64}$'
   AND jsonb_typeof(p->'size_bytes')='number' AND (p->>'size_bytes')::numeric BETWEEN 1001 AND 33554432
   AND p->>'sha256'=a->>'sha256' AND p->>'size_bytes'=a->>'size_bytes' AND a->>'job_id'=p_row->>'remotion_job_id'
   AND a->>'filename'=p_row->>'output_filename' AND a->>'drive_id'=p->>'drive_file_id'
   AND p->>'drive_file_id'=b->>'Final_File_ID'
   AND p_row->>'final_file_url'='https://drive.google.com/file/d/'||(a->>'drive_id')||'/view'
   AND p_row->>'final_file_url'<>p_receipt->>'previous_final'
   AND p_row->>'studio_preview_url'<>p_receipt->>'previous_preview'
   AND p_row->>'studio_preview_url'='https://media.chicagoshining.com/'||k AND p->>'preview_url'=p_row->>'studio_preview_url'
   AND b->>'Studio_Preview_R2_Key'=k AND (b->>'Studio_Preview_Updated_At')::timestamptz >= (p_receipt->>'accepted_at')::timestamptz
   AND p->'renderer_terminal_proof'->>'schema'='studio.selected-photo-terminal.1'
   AND p->'renderer_terminal_proof'->>'ok'='true' AND p->'renderer_terminal_proof'->>'status'='completed'
   AND p->'renderer_terminal_proof'->>'claim_id'=p_receipt->>'revision_id' AND p->'renderer_terminal_proof'->>'job_id'=p_receipt->>'job_id'
   AND p->'renderer_terminal_proof'->'artifact'->>'sha256'=p->>'sha256'
   AND p->'renderer_terminal_proof'->'artifact'->>'size_bytes'=p->>'size_bytes'
   AND p->'r2_preview_proof'->>'schema'='studio.r2-render-preview.1' AND p->'r2_preview_proof'->>'key'=k
   AND p->'r2_preview_proof'->>'sha256'=p->>'sha256' AND p->'r2_preview_proof'->>'size_bytes'=p->>'size_bytes'
   AND p->'contract'->>'frames'=p_row->>'render_total_frames'
   -- JSONB numeric equality accepts equivalent 30.0 and 30, not a different frame rate.
   AND jsonb_typeof(p->'contract'->'fps')='number'
   AND jsonb_typeof(p_row->'remotion_props'->'fps')='number'
   AND p->'contract'->'fps'=p_row->'remotion_props'->'fps'
   AND p->'contract'->'required_audio'=p_receipt->'mix'->'corrective'->'plan'->'required_audio'
   AND p->'encoded'->>'width'='1080' AND p->'encoded'->>'height'='1920'
   AND p->'encoded'->>'audio_streams'='1' AND (p->'encoded'->>'peak_db')::numeric > -35
   AND (p->'encoded'->>'mean_db')::numeric > -50, false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END $proof$;
REVOKE ALL ON FUNCTION public.studio_2593_corrective_render_proof(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_corrective_render_proof(jsonb,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.studio_2593_record_technical_qa(p_expected jsonb,p_revision uuid,p_evidence jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $qa$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE; p jsonb;
BEGIN
 SELECT * INTO o FROM public.platform_outputs WHERE id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected THEN RETURN jsonb_build_object('accepted',false); END IF;
 SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=p_revision AND output_id=o.id FOR UPDATE;
 IF NOT FOUND OR NOT public.studio_2593_corrective_render_proof(to_jsonb(o),to_jsonb(r)) THEN RETURN jsonb_build_object('accepted',false); END IF;
 p:=(o.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb;
 IF jsonb_typeof(p_evidence) IS DISTINCT FROM 'object'
 OR p_evidence->>'schema' IS DISTINCT FROM 'studio.corrective-technical-qa.1'
 OR p_evidence->>'actor' IS DISTINCT FROM 'service:studio-quality-agent'
 OR coalesce(p_evidence->>'github_run_id','') !~ '^[0-9]{1,20}$'
 OR coalesce(p_evidence->>'github_sha','') !~ '^[a-f0-9]{40}$'
 OR p_evidence->>'revision_id' IS DISTINCT FROM p_revision::text OR p_evidence->>'job_id' IS DISTINCT FROM r.job_id
 OR p_evidence->>'sha256' IS DISTINCT FROM p->>'sha256' OR p_evidence->>'size_bytes' IS DISTINCT FROM p->>'size_bytes'
 OR p_evidence->'creative_approval' IS DISTINCT FROM 'false'::jsonb OR p_evidence->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 OR p_evidence->'decode_ok' IS DISTINCT FROM 'true'::jsonb
 OR p_evidence->>'width' IS DISTINCT FROM '1080' OR p_evidence->>'height' IS DISTINCT FROM '1920'
 OR p_evidence->>'audio_streams' IS DISTINCT FROM '1'
 OR jsonb_typeof(p_evidence->'integrated_lufs') IS DISTINCT FROM 'number' OR (p_evidence->>'integrated_lufs')::numeric NOT BETWEEN -24 AND 0
 OR jsonb_typeof(p_evidence->'true_peak_db') IS DISTINCT FROM 'number' OR (p_evidence->>'true_peak_db')::numeric NOT BETWEEN -100 AND 0
 OR jsonb_typeof(p_evidence->'duration_seconds') IS DISTINCT FROM 'number'
 OR abs((p_evidence->>'duration_seconds')::numeric-o.render_total_frames/(o.remotion_props->>'fps')::numeric)>.08
 THEN RETURN jsonb_build_object('accepted',false); END IF;
 IF r.corrective_technical_qa IS NOT NULL THEN
   IF r.corrective_technical_qa IS DISTINCT FROM p_evidence THEN RETURN jsonb_build_object('accepted',false); END IF;
 ELSE
   PERFORM set_config('studio.corrective_technical_qa',p_revision::text,true);
   UPDATE public.factory_scoped_mix_4324 SET corrective_technical_qa=p_evidence WHERE revision_id=p_revision RETURNING * INTO r;
   PERFORM set_config('studio.corrective_technical_qa','',true);
 END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'receipt',r.corrective_technical_qa);
END $qa$;
REVOKE ALL ON FUNCTION public.studio_2593_record_technical_qa(jsonb,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_record_technical_qa(jsonb,uuid,jsonb) TO service_role;

-- Explicit independent creative inspection, not inferred from renderer success
-- or the technical screen. Only the signed QA workflow can transport a
-- reviewed observation; the Worker supplies the authenticated actor/run.
CREATE OR REPLACE FUNCTION public.studio_2593_record_creative_qa(p_expected jsonb,p_revision uuid,p_evidence jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $qa$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE; t jsonb;
BEGIN
 SELECT * INTO o FROM public.platform_outputs WHERE id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected THEN RETURN jsonb_build_object('accepted',false); END IF;
 SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=p_revision AND output_id=o.id FOR UPDATE;
 IF NOT FOUND OR NOT public.studio_2593_corrective_render_proof(to_jsonb(o),to_jsonb(r)) THEN RETURN jsonb_build_object('accepted',false); END IF;
 t:=r.corrective_technical_qa;
 IF t IS NULL OR jsonb_typeof(p_evidence) IS DISTINCT FROM 'object'
 OR p_evidence->>'schema' IS DISTINCT FROM 'studio.corrective-creative-observation.1'
 OR p_evidence->>'actor' IS DISTINCT FROM 'service:studio-quality-agent'
 OR p_evidence->>'revision_id' IS DISTINCT FROM p_revision::text OR p_evidence->>'job_id' IS DISTINCT FROM r.job_id
 OR p_evidence->>'sha256' IS DISTINCT FROM t->>'sha256'
 OR p_evidence->>'technical_run_id' IS DISTINCT FROM t->>'github_run_id'
 OR p_evidence->>'github_run_id' IS NOT DISTINCT FROM t->>'github_run_id'
 OR coalesce(p_evidence->>'github_run_id','') !~ '^[0-9]{1,20}$'
 OR coalesce(p_evidence->>'github_sha','') !~ '^[a-f0-9]{40}$'
 OR p_evidence->>'assessment_method' IS DISTINCT FROM 'reviewed_actual_audio_visual_inspection'
 OR p_evidence->'audio_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_evidence->'visual_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_evidence->'source_order_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_evidence->'watermark_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_evidence->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 OR coalesce(length(btrim(p_evidence->>'audio_notes')),0) NOT BETWEEN 20 AND 1500
 OR coalesce(length(btrim(p_evidence->>'visual_notes')),0) NOT BETWEEN 20 AND 1500
 OR p_evidence->>'evidence_reference' IS DISTINCT FROM ('https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/'||(t->>'github_run_id'))
 THEN RETURN jsonb_build_object('accepted',false); END IF;
 IF r.corrective_creative_qa IS NOT NULL THEN
   IF r.corrective_creative_qa IS DISTINCT FROM p_evidence THEN RETURN jsonb_build_object('accepted',false); END IF;
 ELSE
   PERFORM set_config('studio.corrective_creative_qa',p_revision::text,true);
   UPDATE public.factory_scoped_mix_4324 SET corrective_creative_qa=p_evidence WHERE revision_id=p_revision RETURNING * INTO r;
   PERFORM set_config('studio.corrective_creative_qa','',true);
 END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'receipt',r.corrective_creative_qa);
END $qa$;
REVOKE ALL ON FUNCTION public.studio_2593_record_creative_qa(jsonb,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_record_creative_qa(jsonb,uuid,jsonb) TO service_role;

-- Separate completion transaction. The QA agent cannot call this via its
-- external allowlist. Reuse the existing scoped renderer completion checks.
-- A pass returns only this exact output to review, never to scheduling.
CREATE OR REPLACE FUNCTION public.studio_2593_complete_corrective_qa(p_expected jsonb,p_revision uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $qa$
DECLARE o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 t jsonb; v jsonb; q jsonb; result jsonb;
BEGIN
 SELECT * INTO o FROM public.platform_outputs WHERE id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected THEN RETURN jsonb_build_object('accepted',false); END IF;
 SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=p_revision AND output_id=o.id FOR UPDATE;
 IF NOT FOUND OR NOT public.studio_2593_corrective_render_proof(to_jsonb(o),to_jsonb(r)) THEN RETURN jsonb_build_object('accepted',false); END IF;
 t:=r.corrective_technical_qa; v:=r.corrective_creative_qa;
 IF t IS NULL OR v IS NULL OR t->>'sha256' IS DISTINCT FROM v->>'sha256'
 OR t->>'job_id' IS DISTINCT FROM r.job_id OR v->>'job_id' IS DISTINCT FROM r.job_id
 OR t->>'revision_id' IS DISTINCT FROM p_revision::text OR v->>'revision_id' IS DISTINCT FROM p_revision::text
 OR v->>'technical_run_id' IS DISTINCT FROM t->>'github_run_id'
 THEN RETURN jsonb_build_object('accepted',false,'reason','independent creative observation required'); END IF;
 q:=jsonb_build_object('revision_id',p_revision,'job_id',r.job_id,'sha256',t->>'sha256','technical',t,'creative',v,
   'human_approval_required',true,'publishing_authorized',false);
 PERFORM set_config('studio.corrective_complete',p_revision::text,true);
 result:=public.studio_4324_reconcile_scoped_mix(p_revision,to_jsonb(o),'complete');
 IF result->>'accepted' IS DISTINCT FROM 'true' THEN
   PERFORM set_config('studio.corrective_complete','',true);
   RETURN jsonb_build_object('accepted',false,'reason','scoped encoded proof rejected');
 END IF;
 -- Original completion preserved the active QA markers. Clear only the
 -- owning incident markers in this same transaction; old values are archived.
 UPDATE public.platform_outputs SET
  error_messages=(error_messages-ARRAY['SM_Creative_QA_Hold','SM_Creative_QA_Hold_2593'])||jsonb_build_object('SM_Corrective_QA_Receipt_2593',q),
  publish_hold_release_actor='quality-agent-2593',publish_hold_release_note='Exact corrective artifact independently inspected; fresh human approval required',
  updated_at=clock_timestamp()
 WHERE id=o.id RETURNING * INTO o;
 PERFORM set_config('studio.corrective_complete','',true);
 IF o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS DISTINCT FROM false
 OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.output_status IS DISTINCT FROM 'Ready for Review'
 OR o.review_status IS DISTINCT FROM 'Review Sent' OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL
 OR o.youtube_scheduled_publish_at IS NOT NULL OR o.production_approved_at IS NOT NULL
 OR o.error_messages ? 'SM_Creative_QA_Hold' OR o.error_messages ? 'SM_Creative_QA_Hold_2593'
 OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt'
 OR o.error_messages->'SM_Corrective_QA_Receipt_2593' IS DISTINCT FROM q
 THEN RAISE EXCEPTION 'corrective return to fresh review not verified'; END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'human_review_required',true,'publishing_authorized',false);
END $qa$;
REVOKE ALL ON FUNCTION public.studio_2593_complete_corrective_qa(jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_complete_corrective_qa(jsonb,uuid) TO service_role;

COMMIT;
