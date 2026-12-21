-- #4632 Griffith: restore immutable original source metadata only after source lineage
-- and exact terminal media verification. No new render, hold or approval change.
CREATE TABLE public.studio_4632_griffith_original_harvest_audit(
 claim_id uuid PRIMARY KEY, output_id uuid NOT NULL UNIQUE, previous_output jsonb NOT NULL,
 source_proof jsonb NOT NULL, terminal_proof jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.studio_4632_griffith_original_harvest_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4632_griffith_original_harvest_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.studio_4632_griffith_original_harvest_audit TO service_role;
CREATE OR REPLACE FUNCTION public.studio_4632_guard_claim_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE old_marker jsonb := OLD.error_messages->'Studio_R4_Render_Claim_4403';
 new_marker jsonb := NEW.error_messages->'Studio_R4_Render_Claim_4403'; c public.studio_render_claims_4403%ROWTYPE;
BEGIN
 IF old_marker->>'state' IN ('claimed','attached') THEN
   IF OLD.selected_assets IS DISTINCT FROM NEW.selected_assets OR OLD.render_clip_list IS DISTINCT FROM NEW.render_clip_list THEN
     -- A single exact, independently journaled restoration of the original
     -- immutable claim snapshot; never permit a different creative or claim.
     SELECT * INTO c FROM public.studio_render_claims_4403 WHERE output_id=OLD.id AND claim_id::text=old_marker->>'claim_id';
     IF NOT (OLD.output_number IN (13137,13138) AND c.claim_id IN ('cc49ca7f-fa76-40d7-8246-da3921a5c25c'::uuid,'0484ea5f-255c-4484-b020-6e22e9aa6cab'::uuid)
       AND c.state='attached' AND new_marker=old_marker AND OLD.render_status='Ready for Render' AND NEW.render_status='Rendering'
       AND NEW.selected_assets=c.source_snapshot->'typed'->'selected_assets' AND NEW.render_clip_list=c.source_snapshot->'typed'->'render_clip_list'
       AND NEW.error_messages=OLD.error_messages||jsonb_build_object('Studio_4632_Original_Source_Restored',c.claim_id::text)
       AND (to_jsonb(NEW)-ARRAY['selected_assets','render_clip_list','render_clip_list_text','render_status','error_messages','updated_at','home_failure_candidate','creative_render_manifest_text','remotion_props_text','platform_publish_response_text','insights_metrics_text','production_request_output_text','selected_assets_text'])=(to_jsonb(OLD)-ARRAY['selected_assets','render_clip_list','render_clip_list_text','render_status','error_messages','updated_at','home_failure_candidate','creative_render_manifest_text','remotion_props_text','platform_publish_response_text','insights_metrics_text','production_request_output_text','selected_assets_text'])
       AND EXISTS(SELECT 1 FROM public.studio_4632_griffith_original_harvest_audit a WHERE a.claim_id=c.claim_id AND a.output_id=OLD.id AND a.previous_output=to_jsonb(OLD)))
     IS TRUE THEN RAISE EXCEPTION '4632 active render source package is immutable' USING ERRCODE='23514'; END IF;
   END IF;
   IF old_marker->>'state' = 'attached' AND new_marker->>'state' = 'attached'
      AND OLD.render_status = 'Rendering' AND NEW.render_status IN ('Ready for Render','Waiting in Render Queue')
   THEN RAISE EXCEPTION '4632 attached render cannot regress to launch queue' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.studio_4632_griffith_restore_original(p_expected jsonb,p_terminal jsonb,p_source jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s'
AS $$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE; raw public.media_assets%ROWTYPE; v public.media_assets%ROWTYPE;
 n int; cid uuid; job text; bag jsonb; cur jsonb; old jsonb; orig jsonb; nowclip jsonb; payload jsonb; proof jsonb; k text; fileid text:='18LRhtxqBbKf-1RLcOEDBo9nD0iQx6_8h'; rawid text:='recMYiMOeERfHMzlP'; vid text:='rec4ZwJ5nMLjwAn4m';
BEGIN
 IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object' OR jsonb_typeof(p_terminal) IS DISTINCT FROM 'object' OR jsonb_typeof(p_source) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'griffith_input'; END IF;
 n:=(p_expected->>'output_number')::int;
 IF n=13137 THEN cid:='cc49ca7f-fa76-40d7-8246-da3921a5c25c';job:='job-20261215024636-5a6fbce9-8217f9c782ba980352bffef1fcfbf025';
 ELSIF n=13138 THEN cid:='0484ea5f-255c-4484-b020-6e22e9aa6cab';job:='job-20261215025735-569d1555-2fb582aaaa2946c414f7ad5b3e49ada4';
 ELSE RAISE EXCEPTION 'griffith_target'; END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE output_number=n FOR UPDATE;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=cid AND output_id=o.id FOR UPDATE;
 bag:=o.error_messages;cur:=public.studio_4403_render_source(to_jsonb(o));old:=c.source_snapshot;orig:=old->'typed'->'render_clip_list'->0;nowclip:=o.render_clip_list->0;payload:=c.payload->'clips'->0;
 IF to_jsonb(o) IS DISTINCT FROM p_expected OR o.content_item_id IS DISTINCT FROM '9ca368df-e03f-4edc-8e7b-d57c98f642cf'::uuid
 OR o.content_profile_id IS DISTINCT FROM 'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid OR o.studio_output_type IS DISTINCT FROM 'Story'
 OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Ready for Render' OR o.render_total_frames IS DISTINCT FROM 300
 OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL
 OR o.auto_publish_enabled IS DISTINCT FROM FALSE OR o.do_not_publish IS DISTINCT FROM FALSE OR coalesce(o.review_status,'')<>'' OR coalesce(o.publish_hold_reason,'')<>'' OR coalesce(o.test_run_id,'')<>'' OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
 OR c.state IS DISTINCT FROM 'attached' OR c.job_id IS DISTINCT FROM job OR c.terminal_proof IS NOT NULL OR c.artifact_reservation IS NOT NULL OR c.qa_receipt IS NOT NULL
 OR o.remotion_job_id IS DISTINCT FROM job OR o.remotion_props IS DISTINCT FROM c.payload OR bag->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM cid::text OR bag->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'attached'
 OR bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url OR bag->>'Render_Server_URL' IS DISTINCT FROM c.render_url
 OR cur->'bag' IS DISTINCT FROM old->'bag' OR ((cur->'typed')-ARRAY['selected_assets','render_clip_list','render_clip_list_text']) IS DISTINCT FROM ((old->'typed')-ARRAY['selected_assets','render_clip_list','render_clip_list_text'])
 THEN RAISE EXCEPTION 'griffith_claim_or_lifecycle_fenced'; END IF;
 FOREACH k IN ARRAY ARRAY['Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Render_Review_Hold_Owner','Studio_Review_Hold_Owner','SM_Factory_Supabase_Approval_Receipt','Final_File_ID','Studio_Preview_R2_Key','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID','Studio_4632_Original_Source_Restored'] LOOP
 IF coalesce(bag->>k,'')<>'' THEN RAISE EXCEPTION 'griffith_provider_or_hold'; END IF;
 END LOOP;
 IF coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true' OR coalesce(bag->>'Publish_Attempt_Count','0') NOT IN ('','0') OR coalesce(bag->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0') THEN RAISE EXCEPTION 'griffith_provider_or_hold'; END IF;
 SELECT * INTO raw FROM public.media_assets WHERE airtable_record_id=rawid FOR UPDATE;
 SELECT * INTO v FROM public.media_assets WHERE airtable_record_id=vid FOR UPDATE;
 proof:=v.metadata->'artifact_lifecycle_v1';
 IF raw.active IS DISTINCT FROM TRUE OR v.active IS DISTINCT FROM TRUE OR raw.do_not_use IS DISTINCT FROM FALSE OR v.do_not_use IS DISTINCT FROM FALSE OR raw.asset_status IS DISTINCT FROM 'Available' OR v.asset_status IS DISTINCT FROM 'Available'
 OR raw.metadata->>'rights_status' IS DISTINCT FROM 'Owned' OR v.metadata->>'rights_status' IS DISTINCT FROM 'Owned' OR raw.google_drive_file_id IS DISTINCT FROM '1wLx87AhYhITSPfNETEBM7hqp4JDHnyWx' OR v.google_drive_file_id IS DISTINCT FROM fileid
 OR proof->>'source_media_asset_id' IS DISTINCT FROM rawid OR proof->>'source_drive_file_id' IS DISTINCT FROM raw.google_drive_file_id OR proof->>'provider_file_id' IS DISTINCT FROM fileid
 OR proof->>'output_sha256' IS DISTINCT FROM 'b257d057ec68130e747b7c4fcec4ab3b2605a8d44a033590c759db27a25a48e8' OR p_source->>'derivative_sha256' IS DISTINCT FROM proof->>'output_sha256' OR p_source->>'raw_sha256' IS DISTINCT FROM proof->>'source_sha256'
 OR p_source->>'voice_sha256' IS DISTINCT FROM 'c70ee7b2f96130e0222d9d5e2a0479d98ff480d58c4bde6c865b68f39645f011'
 OR jsonb_array_length(o.render_clip_list) IS DISTINCT FROM 1 OR jsonb_array_length(old->'typed'->'render_clip_list') IS DISTINCT FROM 1 OR jsonb_array_length(c.payload->'clips') IS DISTINCT FROM 1
 OR nowclip->>'mediaAssetRecordId' IS DISTINCT FROM rawid OR orig->>'mediaAssetRecordId' IS DISTINCT FROM vid OR payload->>'mediaAssetRecordId' IS DISTINCT FROM vid
 OR nowclip->>'googleDriveFileId' IS DISTINCT FROM fileid OR orig->>'googleDriveFileId' IS DISTINCT FROM fileid OR payload->>'googleDriveFileId' IS DISTINCT FROM fileid
 OR nowclip->>'url' IS DISTINCT FROM orig->>'url' OR payload->>'url' IS DISTINCT FROM orig->>'url' OR nowclip->>'durationFrames' IS DISTINCT FROM '300' OR orig->>'durationFrames' IS DISTINCT FROM '300' OR payload->>'durationFrames' IS DISTINCT FROM '300'
 OR nowclip->>'motionStyle' IS DISTINCT FROM orig->>'motionStyle' OR nowclip->'overlay' IS DISTINCT FROM orig->'overlay' OR nowclip->>'fitMode' IS DISTINCT FROM orig->>'fitMode'
 THEN RAISE EXCEPTION 'griffith_original_derivative_not_equivalent'; END IF;
 IF p_terminal->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1' OR p_terminal->>'status' IS DISTINCT FROM 'completed' OR p_terminal->>'ok' IS DISTINCT FROM 'true'
 OR p_terminal->>'claim_id' IS DISTINCT FROM cid::text OR p_terminal->>'job_id' IS DISTINCT FROM job OR p_terminal->>'filename' IS DISTINCT FROM regexp_replace(c.render_url,'^.*/','')
 OR coalesce(p_terminal->'artifact'->>'sha256','') !~ '^[a-f0-9]{64}$' OR coalesce(p_terminal->'artifact'->>'size_bytes','') !~ '^[0-9]+$'
 OR (p_terminal->'artifact'->>'size_bytes')::bigint NOT BETWEEN 10000 AND 33554432 OR p_source->>'encoded_frames' IS DISTINCT FROM '300' OR p_source->>'width' IS DISTINCT FROM '1080' OR p_source->>'height' IS DISTINCT FROM '1920' OR p_source->>'audio_streams' IS DISTINCT FROM '1'
 THEN RAISE EXCEPTION 'griffith_terminal_media_fenced'; END IF;
 INSERT INTO public.studio_4632_griffith_original_harvest_audit(claim_id,output_id,previous_output,source_proof,terminal_proof) VALUES(cid,o.id,to_jsonb(o),p_source,p_terminal);
 UPDATE public.platform_outputs SET selected_assets=old->'typed'->'selected_assets',render_clip_list=old->'typed'->'render_clip_list',render_status='Rendering',error_messages=bag||jsonb_build_object('Studio_4632_Original_Source_Restored',cid::text),updated_at=clock_timestamp() WHERE id=o.id RETURNING * INTO o;
 IF public.studio_4403_render_source(to_jsonb(o)) IS DISTINCT FROM old THEN RAISE EXCEPTION 'griffith_original_snapshot_not_restored'; END IF;
 RETURN jsonb_build_object('accepted',true,'output_number',n,'claim_id',cid);
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_griffith_restore_original(jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_griffith_restore_original(jsonb,jsonb,jsonb) TO service_role;
