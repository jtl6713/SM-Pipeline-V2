\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.platform_outputs(
 id uuid primary key,output_number integer unique,airtable_record_id text,platform text,studio_output_type text,content_item_id uuid,content_profile_id uuid,
 output_status text,render_status text,render_total_frames integer,publish_status text,scheduled_post_date timestamptz,production_approved_at timestamptz,published_at timestamptz,studio_scheduled_at timestamptz,
 auto_publish_enabled boolean,do_not_publish boolean,review_status text,publish_hold_reason text,publish_hold_source text,platform_post_url text,test_run_id text,final_file_url text,studio_preview_url text,
 error_messages jsonb,selected_assets jsonb,render_clip_list jsonb,thumbnail_url text,remotion_job_id text,remotion_props jsonb,updated_at timestamptz,
 render_clip_list_text text GENERATED ALWAYS AS (render_clip_list::text) STORED,
 remotion_props_text text GENERATED ALWAYS AS (remotion_props::text) STORED,
 home_failure_candidate boolean GENERATED ALWAYS AS (lower(coalesce(render_status,'')) LIKE '%failed%' OR nullif(btrim(coalesce(error_messages->>'Remotion_Error_Message','')),'') IS NOT NULL) STORED);
CREATE TABLE public.studio_render_claims_4403(claim_id uuid primary key,output_id uuid,state text,job_id text,status_url text,render_url text,payload jsonb,source_snapshot jsonb,artifact_reservation jsonb,qa_receipt jsonb,terminal_proof jsonb,settled_at timestamptz);
CREATE OR REPLACE FUNCTION public.studio_4403_render_source(p_row jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT jsonb_build_object('typed', coalesce((
   SELECT jsonb_object_agg(k,p_row->k)
   FROM unnest(ARRAY['id','content_item_id','content_profile_id','platform','studio_output_type',
    'platform_output_type','aspect_ratio','output_filename','render_clip_list',
    'render_clip_list_text','creative_render_manifest','creative_render_manifest_text',
    'render_total_frames','selected_assets','voiceover_url','music_url',
    'voiceover_render_volume','music_volume','music_ducked_volume','music_ducking_enabled',
    'music_duck_fade_frames','video_duration_seconds_override','studio_effective_voiceover_mode',
    'studio_effective_background_music_mode','asset_set_revision','thumbnail_url']) k
 ),'{}'::jsonb),'bag',coalesce((
   SELECT jsonb_object_agg(k,p_row->'error_messages'->k)
   FROM unnest(ARRAY['Composition_ID','Studio_Story_Voiceover_Receipt_JSON',
    'Studio_Scoped_Mix_4324','Studio_Creative_Revision','Studio_Render_Package_Revision',
    'Render_Clip_List_JSON','Creative_Render_Manifest_JSON','Render_Total_Frames',
    'Voiceover_URL','Music_URL','Voiceover_Render_Volume','Music_Volume',
    'Music_Ducked_Volume','Music_Ducking_Enabled','Music_Duck_Fade_Frames',
    'Studio_Effective_Voiceover_Mode','Studio_Effective_Background_Music_Mode',
    'Studio_Selected_Photo_Render_Claim','Studio_Render_Review_Hold_ID','Studio_Creative_Settings_JSON',
    'Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner',
    'Studio_Render_Review_Session_ID','Studio_Render_Review_Hold_Active','Timing_Timeline_JSON',
    'Voiceover_Volume','Video_Duration_Seconds_Override','Output_Notes','Studio_Output_Directives_JSON',
    'Studio_Story_Voiceover_Receipt_JSON','Studio_Visual_Integrity_Receipt_JSON']) k
 ),'{}'::jsonb));
$function$
;
CREATE OR REPLACE FUNCTION public.studio_4403_guard_output_claim()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE before_bag jsonb:=coalesce(OLD.error_messages,'{}'::jsonb);
 after_bag jsonb:=coalesce(NEW.error_messages,'{}'::jsonb);
 old_marker jsonb; new_marker jsonb; c public.studio_render_claims_4403%ROWTYPE;
BEGIN
 old_marker:=before_bag->'Studio_R4_Render_Claim_4403';
 new_marker:=after_bag->'Studio_R4_Render_Claim_4403';
 IF (old_marker IS NULL OR old_marker IN ('null'::jsonb,'""'::jsonb) OR old_marker->>'state'='settled')
 AND (new_marker IS NULL OR new_marker IN ('null'::jsonb,'""'::jsonb) OR new_marker IS NOT DISTINCT FROM old_marker)
 THEN RETURN NEW; END IF;
 IF jsonb_typeof(new_marker) IS DISTINCT FROM 'object'
 OR coalesce(new_marker->>'claim_id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
 THEN RAISE EXCEPTION '4403 durable claim marker cannot be removed or malformed' USING ERRCODE='23514'; END IF;
 IF old_marker IS NOT NULL AND old_marker NOT IN ('null'::jsonb,'""'::jsonb)
 AND old_marker->>'state' IS DISTINCT FROM 'settled'
 AND old_marker->>'claim_id' IS DISTINCT FROM new_marker->>'claim_id'
 THEN RAISE EXCEPTION '4403 durable claim cannot be replaced' USING ERRCODE='23514'; END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403
 WHERE claim_id=(new_marker->>'claim_id')::uuid AND output_id=OLD.id;
 IF NOT FOUND OR NEW.id IS DISTINCT FROM OLD.id OR new_marker->>'state' IS DISTINCT FROM c.state
 THEN RAISE EXCEPTION '4403 durable ledger binding unverified' USING ERRCODE='23514'; END IF;
 IF c.state IN ('claimed','attached') THEN
   IF before_bag->'Studio_Selected_Photo_Render_Claim' IS DISTINCT FROM after_bag->'Studio_Selected_Photo_Render_Claim'
   OR before_bag->'Studio_Scoped_Mix_4324' IS DISTINCT FROM after_bag->'Studio_Scoped_Mix_4324'
   OR NEW.final_file_url IS DISTINCT FROM OLD.final_file_url
   OR NEW.studio_preview_url IS DISTINCT FROM OLD.studio_preview_url
   OR before_bag->'Final_File_ID' IS DISTINCT FROM after_bag->'Final_File_ID'
   OR before_bag->'Studio_Preview_R2_Key' IS DISTINCT FROM after_bag->'Studio_Preview_R2_Key'
   THEN RAISE EXCEPTION '4403 competing launch or artifact mutation fenced' USING ERRCODE='23514'; END IF;
 END IF;
 IF c.state='claimed' THEN
   IF coalesce(NEW.remotion_job_id,'')<>'' OR coalesce(after_bag->>'Remotion_Status_URL','')<>''
   OR NEW.remotion_props IS DISTINCT FROM OLD.remotion_props
   THEN RAISE EXCEPTION '4403 unconfirmed provider binding fenced' USING ERRCODE='23514'; END IF;
 ELSE
   IF NEW.remotion_job_id IS DISTINCT FROM c.job_id OR new_marker->>'job_id' IS DISTINCT FROM c.job_id
   OR new_marker->>'status_url' IS DISTINCT FROM c.status_url
   OR after_bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url
   OR after_bag->>'Render_Server_URL' IS DISTINCT FROM c.render_url
   OR NEW.remotion_props IS DISTINCT FROM c.payload
   THEN RAISE EXCEPTION '4403 exact provider binding fenced' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.studio_4632_guard_claim_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE old_marker jsonb := OLD.error_messages->'Studio_R4_Render_Claim_4403';
 new_marker jsonb := NEW.error_messages->'Studio_R4_Render_Claim_4403';
BEGIN
 IF old_marker->>'state' IN ('claimed','attached') THEN
   IF OLD.selected_assets IS DISTINCT FROM NEW.selected_assets
      OR OLD.render_clip_list IS DISTINCT FROM NEW.render_clip_list
   THEN RAISE EXCEPTION '4632 active render source package is immutable' USING ERRCODE='23514'; END IF;
   IF old_marker->>'state' = 'attached' AND new_marker->>'state' = 'attached'
      AND OLD.render_status = 'Rendering'
      AND NEW.render_status IN ('Ready for Render','Waiting in Render Queue')
   THEN RAISE EXCEPTION '4632 attached render cannot regress to launch queue' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $function$
;
CREATE TRIGGER studio_4403_guard_output_claim BEFORE UPDATE ON public.platform_outputs FOR EACH ROW EXECUTE FUNCTION studio_4403_guard_output_claim();
CREATE TRIGGER studio_4632_guard_claim_stamp BEFORE UPDATE ON public.platform_outputs FOR EACH ROW EXECUTE FUNCTION studio_4632_guard_claim_stamp();
\ir ../migrations/20261219_held_terminal_rejection_4891.sql
\ir ../migrations/20261219_held_terminal_generated_projection_4891.sql
DO $$
DECLARE t record; evidence jsonb:='[]'; proof jsonb; result jsonb; hold_reason text:='Recovery fanout requires separate safety verification before publishing.';
BEGIN
 FOR t IN SELECT * FROM (VALUES
 ('831b5b72-0f32-409e-88d8-f2ec41c6bc1e'::uuid,13010,'rechGrfcR9Q8cgnoJ','Instagram',178,'f2b269c2-4583-4a7e-b88f-5b176d561148'::uuid,'job-20261215015905-41b06894-f200e25a1afeed9b321bae7b534a2a92','managed-v1-job-20261215015905-41b06894-f200e25a1afeed9b321bae7b534a2a92-ff6e91db8dd207132e2f26f2427da226.mp4','fd706c1a0b841f3dfb944e7b6e91adfbac4ea2f1e3495b64ccf81d628b149cad',9873004),
 ('f6ee2ac8-e9b0-482f-9efe-3e94c5d8885e'::uuid,13018,'rec2ExXIw4TyU36lv','Facebook',147,'b170b967-6426-4365-b62b-df835ba189a8'::uuid,'job-20261217041904-28868eaf-50cbbaa810adbd62d40aae55d20d6e16','managed-v1-job-20261217041904-28868eaf-50cbbaa810adbd62d40aae55d20d6e16-08b7ed541d03768e2530ba1881ff3860.mp4','1aa0b5eb0afccc5f28a4d206f60c152152b95bcae0e0cb9f5c5d1024059bcb34',9931756)
 ) x(oid,num,rid,platform,frames,cid,jid,filename,sha,bytes) LOOP
  INSERT INTO public.platform_outputs(id,output_number,airtable_record_id,platform,output_status,render_status,render_total_frames,do_not_publish,auto_publish_enabled,publish_hold_reason,publish_hold_source,remotion_job_id,remotion_props,selected_assets,render_clip_list,error_messages)
  VALUES(t.oid,t.num,t.rid,t.platform,'In Production','Rendering',t.frames,true,false,hold_reason,'pipeline',t.jid,jsonb_build_object('durationInFrames',t.frames),'{}','[]',
   jsonb_build_object('Publish_Hold_Reason',hold_reason,'Render_Status','Rendering','Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',t.cid,'state','attached','job_id',t.jid,'status_url','http://127.0.0.1:3333/status/'||t.jid),'Remotion_Status_URL','http://127.0.0.1:3333/status/'||t.jid,'Render_Server_URL','http://127.0.0.1:3333/out/'||t.filename));
  INSERT INTO public.studio_render_claims_4403(claim_id,output_id,state,job_id,status_url,render_url,payload,source_snapshot)
  SELECT t.cid,o.id,'attached',t.jid,'http://127.0.0.1:3333/status/'||t.jid,'http://127.0.0.1:3333/out/'||t.filename,o.remotion_props,public.studio_4403_render_source(to_jsonb(o)) FROM public.platform_outputs o WHERE o.id=t.oid;
  proof:=jsonb_build_object('terminal',jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','status','completed','claim_id',t.cid,'job_id',t.jid,'filename',t.filename,'artifact',jsonb_build_object('sha256',t.sha,'size_bytes',t.bytes)),'encoded_frames',240,'planned_frames',t.frames,'width',1080,'height',1920,'audio_present',true);
  evidence:=evidence||jsonb_build_array(proof);
 END LOOP;
 IF has_function_privilege('anon','public.studio_4891_retire_held_bad_attempts(jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.studio_4891_retire_held_bad_attempts(jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.studio_4891_retire_held_bad_attempts(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'bad grants'; END IF;
 BEGIN
  PERFORM public.studio_4891_retire_held_bad_attempts(jsonb_set(evidence,'{1,terminal,artifact,sha256}','"bad"'));
  RAISE EXCEPTION 'accepted invalid hash';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'held_rejection_evidence_changed' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.studio_render_claims_4403 WHERE state='attached')<>2 THEN RAISE EXCEPTION 'partial mutation'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=false WHERE output_number=13018;
 BEGIN
  PERFORM public.studio_4891_retire_held_bad_attempts(evidence);
  RAISE EXCEPTION 'accepted missing hold';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'held_rejection_output_fenced' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.studio_render_claims_4403 WHERE state='attached')<>2 THEN RAISE EXCEPTION 'partial mutation'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=true WHERE output_number=13018;
 result:=public.studio_4891_retire_held_bad_attempts(evidence);
 IF result->>'accepted'<>'true' OR jsonb_array_length(result->'settled')<>2 THEN RAISE EXCEPTION 'wrong result'; END IF;
 IF (SELECT count(*) FROM public.platform_outputs WHERE do_not_publish AND publish_hold_reason=hold_reason AND publish_hold_source='pipeline' AND output_status='In Production' AND render_status='Failed' AND remotion_job_id IS NULL AND remotion_props IS NULL AND remotion_props_text IS NULL AND home_failure_candidate IS TRUE AND final_file_url IS NULL AND studio_preview_url IS NULL AND error_messages->'Studio_4891_Rejected_Completed_Attempt'->>'disposition'='rejected_encoded_frame_mismatch')<>2 THEN RAISE EXCEPTION 'hold or output changed improperly'; END IF;
 IF (SELECT count(*) FROM public.studio_render_claims_4403 WHERE state='settled' AND terminal_proof->>'status'='completed' AND payload IS NOT NULL AND source_snapshot IS NOT NULL AND artifact_reservation IS NULL)<>2 THEN RAISE EXCEPTION 'terminal proof lost'; END IF;
 BEGIN
  PERFORM public.studio_4891_retire_held_bad_attempts(evidence);
  RAISE EXCEPTION 'replay accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'held_rejection_output_fenced' THEN RAISE; END IF; END;
 RAISE NOTICE 'held_terminal_rejection fixture passed';
END $$;
