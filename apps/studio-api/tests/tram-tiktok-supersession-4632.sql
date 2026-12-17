\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.platform_outputs(
 id uuid primary key,output_number integer unique,airtable_record_id text,platform text,studio_output_type text,content_item_id uuid,content_profile_id uuid,
 output_status text,render_status text,render_total_frames integer,publish_status text,scheduled_post_date timestamptz,production_approved_at timestamptz,published_at timestamptz,studio_scheduled_at timestamptz,
 auto_publish_enabled boolean,do_not_publish boolean,review_status text,publish_hold_reason text,platform_post_url text,test_run_id text,final_file_url text,studio_preview_url text,
 error_messages jsonb,selected_assets jsonb,render_clip_list jsonb,thumbnail_url text,remotion_job_id text,remotion_props jsonb,updated_at timestamptz,
 render_clip_list_text text GENERATED ALWAYS AS (render_clip_list::text) STORED);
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
\ir ../migrations/20261217_tram_tiktok_supersession_4632.sql
DO $$
DECLARE target uuid:='f4d5f018-4ba5-47fe-a376-3bb8f5de3b02'; d uuid:='00000000-0000-4000-8000-000000000059'; e uuid:='00000000-0000-4000-8000-000000000060'; parent uuid:='d94a7dae-938b-4141-b38e-87a028840c89'; profile uuid:='63c2e81b-0cd1-423d-a033-11366e69bdee';
 oldid uuid:='ced658f1-5df5-4b75-940c-39b57acc3080'; jid text:='job-20261214192739-3c96d467-8b3a4e59bfe942439a23eb7e32a6f8fe'; fn text; su text; ru text;
 ca uuid:='60a70d73-8f66-42ff-aa39-d61a6bb02c8e'; cb uuid:='e88aac8d-e7d1-4cb4-b860-06d85d9df6c8';
 oldrow jsonb; olddonor jsonb; p jsonb; rev jsonb; clips jsonb; term jsonb; qa jsonb; drow jsonb; result jsonb;
BEGIN
 fn:='managed-v1-'||jid||'-be42bf450cccccf477f43d839cd400b3.mp4';su:='http://127.0.0.1:3333/status/'||jid;ru:='http://127.0.0.1:3333/out/'||fn;
 p:='{"filename":"target.mp4","durationInFrames":147}'::jsonb;
 rev:='{"source_receipts":[{},{},{},{},{},{},{},{}],"voice_sha256":"ca19c2e9ffbbcb1a938c6e8df3331973329f183eb19769bc5cfbf5683ca20ad1","cover_sha256":"cce8254275e770a951cca9d09470aa26d32284668c07e6db70cf985d20d18070"}';
 clips:='[{"url":"a","mediaAssetRecordId":"ra","durationFrames":112},{"url":"b","mediaAssetRecordId":"rb","durationFrames":112},{"url":"c","mediaAssetRecordId":"rc","durationFrames":112}]';
 term:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','status','completed','claim_id',oldid,'job_id',jid,'filename',fn,'artifact',jsonb_build_object('sha256','1aa0b5eb0afccc5f28a4d206f60c152152b95bcae0e0cb9f5c5d1024059bcb34','size_bytes',9931756));
 qa:='{"status":"technical_verified","sha256":"30cae2bbc9d3aa8a720ca376bac978c63ac9c0d19f92576bb4651cfbd5d05325"}';
 INSERT INTO public.platform_outputs(id,output_number,airtable_record_id,platform,studio_output_type,content_item_id,content_profile_id,output_status,render_status,render_total_frames,publish_status,scheduled_post_date,do_not_publish,error_messages,selected_assets,render_clip_list,remotion_job_id,remotion_props)
 VALUES(target,13017,'rec6NGQg3qr4aB4XP','TikTok','Video Draft',parent,profile,'In Production','Rendering',147,'Ready to Publish','2027-01-05 08:31:00+00',false,
 jsonb_build_object('Production_Request_Output','["recEBdqWG1DuNkgSq"]'::jsonb,'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',oldid,'state','attached','job_id',jid,'status_url',su),'Remotion_Status_URL',su,'Render_Server_URL',ru),
 '{"render_prep":{}}','[]',jid,p);
 INSERT INTO public.platform_outputs(id,output_number,content_item_id,content_profile_id,render_status,render_total_frames,error_messages,render_clip_list,selected_assets,thumbnail_url,remotion_props)
 VALUES(d,13059,parent,profile,'Rendered',900,jsonb_build_object('Studio_Tram_Source_Revision_4632',rev),clips,'{"selected_clips":[]}', 'verified_cover','{"filename":"donor.mp4","durationInFrames":900}'),
 (e,13060,parent,profile,'Rendered',900,jsonb_build_object('Studio_Tram_Source_Revision_4632',rev),clips,'{"selected_clips":[]}', 'verified_cover','{"filename":"second.mp4","durationInFrames":900}');
 INSERT INTO public.studio_render_claims_4403(claim_id,output_id,state,job_id,status_url,render_url,payload,source_snapshot)
 SELECT oldid,id,'attached',jid,su,ru,remotion_props,studio_4403_render_source(to_jsonb(o)) FROM public.platform_outputs o WHERE id=target;
 INSERT INTO public.studio_render_claims_4403(claim_id,output_id,state,payload,source_snapshot,qa_receipt,terminal_proof)
 SELECT CASE WHEN id=d THEN ca ELSE cb END,id,'settled',remotion_props,studio_4403_render_source(to_jsonb(o)),qa,'{"artifact":{"sha256":"30cae2bbc9d3aa8a720ca376bac978c63ac9c0d19f92576bb4651cfbd5d05325","size_bytes":11254516}}' FROM public.platform_outputs o WHERE id IN (d,e);
 SELECT to_jsonb(o) INTO oldrow FROM public.platform_outputs o WHERE id=target;
 SELECT to_jsonb(o) INTO olddonor FROM public.platform_outputs o WHERE id=d;
 BEGIN PERFORM public.studio_4632_tram_retire_bad_attempt(oldrow,term||'{"status":"failed"}',rev); RAISE EXCEPTION 'accepted bad proof'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'tram_terminal_evidence_changed' THEN RAISE; END IF; END;
 BEGIN PERFORM public.studio_4632_tram_retire_bad_attempt(oldrow||'{"render_status":"Failed"}',term,rev); RAISE EXCEPTION 'accepted changed output'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'tram_target_fenced' THEN RAISE; END IF; END;
 BEGIN PERFORM public.studio_4632_tram_retire_bad_attempt(oldrow,term,rev||'{"cover_sha256":"wrong"}'); RAISE EXCEPTION 'accepted wrong revision'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'tram_revision_proof_changed' THEN RAISE; END IF; END;
 result:=public.studio_4632_tram_retire_bad_attempt(oldrow,term,rev);
 IF result->>'accepted'<>'true' THEN RAISE EXCEPTION 'not accepted'; END IF;
 SELECT to_jsonb(o) INTO drow FROM public.platform_outputs o WHERE id=target;
 IF drow->>'render_status'<>'Ready for Render' OR drow->>'render_total_frames'<>'900' OR drow->>'render_status'<>'Ready for Render'
 OR drow->'scheduled_post_date' IS DISTINCT FROM oldrow->'scheduled_post_date' OR drow->'publish_status' IS DISTINCT FROM oldrow->'publish_status' OR drow->'production_approved_at' IS DISTINCT FROM oldrow->'production_approved_at'
 OR drow->'remotion_job_id' IS DISTINCT FROM 'null'::jsonb OR drow->'error_messages'->'Studio_4632_Retired_Claim'->>'disposition'<>'rejected_wrong_location_and_duration' THEN RAISE EXCEPTION 'wrong target'; END IF;
 IF (SELECT terminal_proof FROM public.studio_render_claims_4403 WHERE claim_id=oldid) IS DISTINCT FROM term OR (SELECT state FROM public.studio_render_claims_4403 WHERE claim_id=oldid)<>'settled' THEN RAISE EXCEPTION 'old evidence lost'; END IF;
 IF (SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=d) IS DISTINCT FROM olddonor THEN RAISE EXCEPTION 'donor mutated'; END IF;
 BEGIN PERFORM public.studio_4632_tram_retire_bad_attempt(oldrow,term,rev); RAISE EXCEPTION 'accepted replay'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'tram_target_fenced' THEN RAISE; END IF; END;
 IF has_function_privilege('anon','public.studio_4632_tram_retire_bad_attempt(jsonb,jsonb,jsonb)','execute') OR has_function_privilege('authenticated','public.studio_4632_tram_retire_bad_attempt(jsonb,jsonb,jsonb)','execute') OR NOT has_function_privilege('service_role','public.studio_4632_tram_retire_bad_attempt(jsonb,jsonb,jsonb)','execute') THEN RAISE EXCEPTION 'rpc grants'; END IF;
END $$;
SELECT 'TRAM_TIKTOK_SQL_FIXTURE_PASS';
