-- #3094: narrowly recover #11841 via existing guarded shared-artifact CAS.
-- No execution on migration; no new renderer, QA approval or publish authority.
CREATE OR REPLACE FUNCTION public.studio_4403_share_render(p_source_id uuid, p_target_id uuid, p_expected_source jsonb, p_expected_target jsonb, p_group_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
DECLARE src public.platform_outputs%ROWTYPE; dst public.platform_outputs%ROWTYPE;
 c public.studio_render_claims_4403%ROWTYPE; sb jsonb; db jsonb; marker jsonb; media jsonb; k text;
 failed public.studio_render_claims_4403%ROWTYPE; exact_recovery boolean:=false;
BEGIN
 IF p_source_id IS NULL OR p_target_id IS NULL OR p_source_id=p_target_id
 OR jsonb_typeof(p_expected_source) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_target) IS DISTINCT FROM 'object'
 OR coalesce(p_group_key,'')='' THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_share_input'); END IF;
 -- Deterministic row order even when two Producers contend.
 PERFORM id FROM public.platform_outputs WHERE id IN (p_source_id,p_target_id) ORDER BY id FOR UPDATE;
 SELECT * INTO src FROM public.platform_outputs WHERE id=p_source_id;
 SELECT * INTO dst FROM public.platform_outputs WHERE id=p_target_id;
 IF src.id IS NULL OR dst.id IS NULL OR to_jsonb(src) IS DISTINCT FROM p_expected_source
 OR to_jsonb(dst) IS DISTINCT FROM p_expected_target THEN
 RETURN jsonb_build_object('accepted',false,'reason','share_snapshot_changed'); END IF;
 sb:=coalesce(src.error_messages,'{}'::jsonb); db:=coalesce(dst.error_messages,'{}'::jsonb);
 marker:=sb->'Studio_R4_Render_Claim_4403';
 IF marker->>'state' IS DISTINCT FROM 'settled' OR coalesce(marker->>'claim_id','')=''
 OR src.content_item_id IS NULL OR src.content_item_id IS DISTINCT FROM dst.content_item_id
 OR src.content_profile_id IS DISTINCT FROM dst.content_profile_id
 OR p_group_key NOT LIKE src.content_item_id::text||'|%'
 OR src.render_status IS DISTINCT FROM 'Rendered' OR src.final_file_storage_status IS DISTINCT FROM 'Uploaded'
 OR coalesce(src.final_file_url,'')='' OR coalesce(src.studio_preview_url,'')=''
 OR coalesce(sb->>'Final_File_ID','')='' OR coalesce(sb->>'Studio_Preview_R2_Key','')=''
 OR coalesce(sb->>'Composition_ID','')='' OR sb->>'Composition_ID' IS DISTINCT FROM db->>'Composition_ID'
 OR coalesce(to_jsonb(src)->>'aspect_ratio','') NOT IN ('9:16','9x16')
 OR coalesce(to_jsonb(dst)->>'aspect_ratio','') NOT IN ('9:16','9x16')
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_source_or_group_unverified'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE output_id=src.id
 AND claim_id=(marker->>'claim_id')::uuid FOR UPDATE;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.group_key IS DISTINCT FROM p_group_key
 OR c.job_id IS DISTINCT FROM src.remotion_job_id OR c.job_id IS DISTINCT FROM marker->>'job_id'
 OR c.status_url IS DISTINCT FROM sb->>'Remotion_Status_URL'
 OR c.render_url IS DISTINCT FROM sb->>'Render_Server_URL'
 OR c.payload IS DISTINCT FROM src.remotion_props
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(src))
 OR c.terminal_proof->>'status' IS DISTINCT FROM 'completed'
 OR c.artifact_reservation->>'drive_id' IS DISTINCT FROM sb->>'Final_File_ID'
 OR src.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||(sb->>'Final_File_ID')||'/view'
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_claim_unverified'); END IF;
 media:=(sb->>'Studio_Media_Contract_Receipt_JSON')::jsonb;
 IF media->>'job_id' IS DISTINCT FROM c.job_id
 OR media->'renderer_terminal_proof' IS DISTINCT FROM c.terminal_proof
 OR media->>'sha256' IS DISTINCT FROM c.terminal_proof->'artifact'->>'sha256'
 OR media->'size_bytes' IS DISTINCT FROM c.terminal_proof->'artifact'->'size_bytes'
 OR media->>'preview_url' IS DISTINCT FROM src.studio_preview_url
 OR media->'r2_preview_proof'->>'key' IS DISTINCT FROM sb->>'Studio_Preview_R2_Key'
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_media_unverified'); END IF;
 -- Exact #11841 pre-launch music download connection reset, protected host run 49132496795.
 -- An existing byte-identical sibling may be attached without another render.
 -- This cannot authorize any other failed claim or change any publication field.
 IF src.airtable_record_id='recWPoXPAsoNc7IfG' AND dst.airtable_record_id='recnWxa7Hf3wJYxi2'
 AND c.job_id='job-20261213085836-5320081f-c0fbdafb25caea91a34ff5b4b147f936'
 AND dst.remotion_job_id='job-20261213090012-ea007a11-29d260189ac5e3eddf532d993649f12e'
 AND dst.render_status='Failed' THEN
  SELECT * INTO failed FROM public.studio_render_claims_4403
   WHERE output_id=dst.id AND job_id=dst.remotion_job_id FOR UPDATE;
  exact_recovery:=coalesce(
    failed.state='settled' AND failed.group_key=p_group_key
    AND failed.source_snapshot=public.studio_4403_render_source(to_jsonb(dst))
    AND failed.payload=dst.remotion_props
    AND failed.payload-'filename'=c.payload-'filename'
    AND failed.payload->>'filename'=dst.output_filename
    AND c.payload->>'filename'=src.output_filename
    AND db->'Studio_R4_Render_Claim_4403'->>'claim_id'=failed.claim_id::text
    AND db->'Studio_R4_Render_Claim_4403'->>'state'='settled'
    AND db->'Studio_R4_Render_Claim_4403'->>'job_id'=failed.job_id
    AND db->'Studio_R4_Render_Claim_4403'->>'status_url'=failed.status_url
    AND db->>'Remotion_Status_URL'=failed.status_url AND db->>'Render_Server_URL'=failed.render_url
    AND failed.terminal_proof->'ok'='true'::jsonb
    AND failed.terminal_proof->>'schema'='studio.selected-photo-terminal.1'
    AND failed.terminal_proof->>'status'='failed'
    AND failed.terminal_proof->>'claim_id'=failed.claim_id::text
    AND failed.terminal_proof->>'job_id'=failed.job_id
    AND failed.terminal_proof->'artifact'='null'::jsonb AND failed.artifact_reservation IS NULL
    AND failed.qa_receipt->>'status'='failure_observed'
    AND failed.qa_receipt->>'reason'='renderer_terminal_failed'
    AND failed.qa_receipt->>'claim_id'=failed.claim_id::text
    AND failed.qa_receipt->>'job_id'=failed.job_id
    AND failed.qa_receipt->>'output_id'=dst.id::text
    AND failed.qa_receipt->'publishing_authorized'='false'::jsonb
    AND failed.qa_receipt->'creative_approval'='false'::jsonb
    AND c.terminal_proof->'artifact'->>'sha256'='9bece786bcf9fe812438336212823c708fb3907f3cb83cebbf29109496eefc98'
    AND c.terminal_proof->'artifact'->>'size_bytes'='6469514'
    AND dst.do_not_publish IS TRUE
    AND dst.publish_hold_reason='Recovery fanout requires separate safety verification before publishing.'
    AND dst.production_approved_at IS NULL
    AND coalesce(to_jsonb(dst)->>'scheduled_post_date','')=''
    AND coalesce(to_jsonb(dst)->>'youtube_scheduled_publish_at','')='',false);
  IF NOT exact_recovery THEN RETURN jsonb_build_object('accepted',false,'reason','exact_recovery_unverified'); END IF;
  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_group_key,4403))
  OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE group_key=p_group_key AND state IN ('claimed','attached'))
  OR EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.content_item_id=dst.content_item_id
    AND p.remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key'=p_group_key
    AND p.error_messages->'Studio_Selected_Photo_Render_Claim'->>'state' IN ('claimed','attached')
    AND (p.render_status IS DISTINCT FROM 'Rendered' OR coalesce(p.final_file_url,'')='' OR coalesce(p.studio_preview_url,'')=''))
  THEN RETURN jsonb_build_object('accepted',false,'reason','exact_recovery_group_busy'); END IF;
 END IF;
 IF dst.output_status IS DISTINCT FROM 'In Production'
 OR (NOT exact_recovery AND coalesce(dst.render_status,'') NOT IN ('','Ready for Render','Waiting in Render Queue'))
 OR coalesce(dst.review_status,'') NOT IN ('','Pending Review','Changes Requested')
 OR coalesce(dst.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR dst.studio_scheduled_at IS NOT NULL OR dst.published_at IS NOT NULL
 OR dst.auto_publish_enabled IS TRUE
 OR (dst.do_not_publish IS TRUE AND coalesce(dst.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
 OR (coalesce(dst.publish_hold_reason,'')<>'' AND coalesce(dst.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
 OR coalesce(dst.platform_post_url,'')<>'' OR coalesce(dst.test_run_id,'')<>''
 OR coalesce(to_jsonb(dst)->>'publish_asset_url','')<>''
 OR (NOT exact_recovery AND coalesce(dst.remotion_job_id,'')<>'') OR coalesce(dst.final_file_url,'')<>'' OR coalesce(dst.studio_preview_url,'')<>''
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=dst.id AND state IN ('claimed','attached'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_target_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['Studio_R4_Render_Claim_4403','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner',
 'Remotion_Status_URL','Final_File_ID','Studio_Preview_R2_Key','Platform_Post_ID','Platform_Media_ID',
 'Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At',
 'YouTube_Video_ID','YouTube_Upload_ID','Scheduled_Post_Date','YouTube_Scheduled_Publish_At'] LOOP
 IF exact_recovery AND k IN ('Studio_R4_Render_Claim_4403','Remotion_Status_URL') THEN CONTINUE; END IF;
 IF coalesce(db->>k,'') NOT IN ('','null') THEN RETURN jsonb_build_object('accepted',false,'reason','share_target_receipt_or_hold'); END IF;
 END LOOP;
 IF coalesce(db->>'Studio_Render_Review_Hold_Active','false')='true'
 OR coalesce(db->>'Publish_Attempt_Count','0') NOT IN ('','0')
 OR coalesce(db->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_target_provider_activity'); END IF;
 -- The Runner has checked the complete shared-render equivalence plan on
 -- these exact snapshots. Preserve target approval/scheduling fields.
 UPDATE public.platform_outputs SET final_file_url=src.final_file_url,studio_preview_url=src.studio_preview_url,
 final_file_storage_status='Uploaded',render_status='Rendered',output_status='Ready for Review',
 review_status=CASE WHEN dst.review_status='Changes Requested' THEN 'Review Sent' ELSE dst.review_status END,
 render_clip_list=src.render_clip_list,render_total_frames=src.render_total_frames,
 remotion_job_id=CASE WHEN exact_recovery THEN NULL ELSE dst.remotion_job_id END,
 remotion_props=NULL,updated_at=clock_timestamp(),error_messages=(CASE WHEN exact_recovery THEN
 (db-'Studio_R4_Render_Claim_4403'-'Render_Server_URL')||jsonb_build_object('Studio_3094_Failed_Render_Recovery',jsonb_build_object(
 'claim_id',failed.claim_id,'job_id',failed.job_id,'protected_run_id','49132496795','reason','music_download_connection_reset_before_renderer_launch','publishing_authorized',false)) ELSE db END)||jsonb_build_object(
 'Final_File_ID',sb->'Final_File_ID','Output_URL',src.final_file_url,
 'Studio_Preview_R2_Key',sb->'Studio_Preview_R2_Key','Studio_Preview_Updated_At',sb->'Studio_Preview_Updated_At',
 'Studio_Media_Contract_Receipt_JSON',sb->'Studio_Media_Contract_Receipt_JSON',
 'Render_Clip_List_JSON',sb->'Render_Clip_List_JSON','Render_Total_Frames',src.render_total_frames,
 'Timing_Timeline_JSON',sb->'Timing_Timeline_JSON','Timing_Status',sb->'Timing_Status',
 'Final_File_Error_Message','','Remotion_Error_Message','','Remotion_Status_URL','','Remotion_Job_ID','',
 'Final_File_URL','','Studio_Preview_URL','','Render_Status','','Output_Status','','Review_Status','',
 'Final_File_Storage_Status','Uploaded',
 'Studio_Shared_Render_Receipt_4403',jsonb_build_object('schema','studio.shared-render.1',
 'source_output_id',src.id,'source_claim_id',c.claim_id,'source_job_id',c.job_id,
 'sha256',media->>'sha256','preview_key',sb->>'Studio_Preview_R2_Key','publishing_authorized',false))
 WHERE id=dst.id RETURNING * INTO dst;
 INSERT INTO public.studio_shared_render_qa_4403(target_id,source_claim_id,source_id,target_snapshot)
 VALUES(dst.id,c.claim_id,src.id,to_jsonb(dst));
 RETURN jsonb_build_object('accepted',true,'output',to_jsonb(dst));
END $function$
;
