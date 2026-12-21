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
CREATE TABLE public.media_assets(airtable_record_id text primary key,active boolean,do_not_use boolean,asset_status text,google_drive_file_id text,metadata jsonb);
\ir ../migrations/20261217_griffith_original_harvest_4632.sql
DO $$
DECLARE oid uuid:='24d84f5d-c914-414a-ad47-dd11ddfb0fe0'; cid uuid:='cc49ca7f-fa76-40d7-8246-da3921a5c25c'; job text:='job-20261215024636-5a6fbce9-8217f9c782ba980352bffef1fcfbf025'; clip jsonb; nc jsonb; snap jsonb; bag jsonb; payload jsonb; o jsonb; result jsonb; terminal jsonb; media jsonb; fileid text:='18LRhtxqBbKf-1RLcOEDBo9nD0iQx6_8h'; status text; renderurl text; filename text;
BEGIN
 status:='http://127.0.0.1:3333/status/'||job;filename:='managed-v1-'||job||'-'||repeat('f',32)||'.mp4';renderurl:='http://127.0.0.1:3333/out/'||filename;
 clip:=jsonb_build_object('mediaAssetRecordId','rec4ZwJ5nMLjwAn4m','googleDriveFileId',fileid,'url','https://media.chicagoshining.com/original.jpg','durationFrames',300,'motionStyle','slowZoom','fitMode','fill_crop','overlay','{}'::jsonb);
 nc:=clip||'{"mediaAssetRecordId":"recMYiMOeERfHMzlP","motion":{"type":"slowZoom"}}';
 payload:=jsonb_build_object('filename','fixture.mp4','clips',jsonb_build_array(clip));
 bag:=jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',cid,'state','attached','job_id',job,'status_url',status),'Remotion_Status_URL',status,'Render_Server_URL',renderurl);
 INSERT INTO public.media_assets VALUES('recMYiMOeERfHMzlP',true,false,'Available','1wLx87AhYhITSPfNETEBM7hqp4JDHnyWx','{"rights_status":"Owned"}'),('rec4ZwJ5nMLjwAn4m',true,false,'Available',fileid,jsonb_build_object('rights_status','Owned','artifact_lifecycle_v1',jsonb_build_object('source_media_asset_id','recMYiMOeERfHMzlP','source_drive_file_id','1wLx87AhYhITSPfNETEBM7hqp4JDHnyWx','provider_file_id',fileid,'output_sha256','b257d057ec68130e747b7c4fcec4ab3b2605a8d44a033590c759db27a25a48e8','source_sha256','c808871cd96b0c75a69d8c3111fad1059bbc959e607526ab5abdd0fb5e619cfd')));
 INSERT INTO public.platform_outputs(id,output_number,airtable_record_id,platform,studio_output_type,content_item_id,content_profile_id,output_status,render_status,render_total_frames,auto_publish_enabled,do_not_publish,error_messages,selected_assets,render_clip_list,remotion_job_id,remotion_props)
 VALUES(oid,13137,'recpCGngnl4aEwblR','Instagram','Story','9ca368df-e03f-4edc-8e7b-d57c98f642cf','aa4b857d-e588-46aa-97ba-77cdd3c25dff','In Production','Ready for Render',300,false,false,bag,jsonb_build_object('selected_clips',jsonb_build_array(nc)),jsonb_build_array(nc),job,payload);
 SELECT to_jsonb(p) INTO o FROM public.platform_outputs p WHERE id=oid;
 snap:=public.studio_4403_render_source(o||jsonb_build_object('render_clip_list',jsonb_build_array(clip),'render_clip_list_text',jsonb_build_array(clip)::text,'selected_assets',jsonb_build_object('selected_clips',jsonb_build_array(clip))));
 INSERT INTO public.studio_render_claims_4403(claim_id,output_id,state,job_id,status_url,render_url,payload,source_snapshot) VALUES(cid,oid,'attached',job,status,renderurl,payload,snap);
 BEGIN UPDATE public.platform_outputs SET render_clip_list=jsonb_build_array(clip) WHERE id=oid; RAISE EXCEPTION 'unguarded restore'; EXCEPTION WHEN check_violation THEN NULL; END;
 terminal:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','status','completed','claim_id',cid,'job_id',job,'filename',filename,'artifact',jsonb_build_object('sha256',repeat('a',64),'size_bytes',40000));
 media:='{"derivative_sha256":"b257d057ec68130e747b7c4fcec4ab3b2605a8d44a033590c759db27a25a48e8","raw_sha256":"c808871cd96b0c75a69d8c3111fad1059bbc959e607526ab5abdd0fb5e619cfd","voice_sha256":"c70ee7b2f96130e0222d9d5e2a0479d98ff480d58c4bde6c865b68f39645f011","encoded_frames":300,"width":1080,"height":1920,"audio_streams":1}';
 BEGIN PERFORM public.studio_4632_griffith_restore_original(o,terminal,media||'{"encoded_frames":147}'); RAISE EXCEPTION 'bad media accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'griffith_terminal_media_fenced' THEN RAISE; END IF; END;
 result:=public.studio_4632_griffith_restore_original(o,terminal,media);
 IF result->>'accepted'<>'true' OR (SELECT render_status FROM public.platform_outputs WHERE id=oid)<>'Rendering' OR (SELECT state FROM public.studio_render_claims_4403 WHERE claim_id=cid)<>'attached'
 OR (SELECT output_status FROM public.platform_outputs WHERE id=oid)<>'In Production' THEN RAISE EXCEPTION 'restore not exact'; END IF;
 IF (SELECT count(*) FROM public.studio_4632_griffith_original_harvest_audit)<>1 OR has_function_privilege('anon','public.studio_4632_griffith_restore_original(jsonb,jsonb,jsonb)','execute') OR has_table_privilege('service_role','public.studio_4632_griffith_original_harvest_audit','insert') THEN RAISE EXCEPTION 'audit privileges'; END IF;
END $$;
SELECT 'GRIFFITH_ORIGINAL_SQL_FIXTURE_PASS';
