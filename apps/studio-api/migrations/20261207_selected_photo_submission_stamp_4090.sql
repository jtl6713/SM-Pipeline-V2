-- #4090: #2531's production_approved_at is a submission sorting stamp, not a Factory approval.
-- Keep the stamp and all actual approval, provider, schedule, hold and artifact fences.
-- No production row updates on migration. Verify exact prior definitions before replacement.
BEGIN;
DO $guard$
BEGIN
 IF (SELECT md5(trim(both E'\n' from prosrc)) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='studio_4090_selected_photo_r4_launch') IS DISTINCT FROM '5c50da1429eef8654bc4057de5ea92ec' THEN RAISE EXCEPTION 'Unexpected current definition: studio_4090_selected_photo_r4_launch'; END IF;
 IF (SELECT md5(trim(both E'\n' from prosrc)) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='studio_4090_selected_photo_share_render') IS DISTINCT FROM 'e9b900abf01f58cc1a085482b60f606e' THEN RAISE EXCEPTION 'Unexpected current definition: studio_4090_selected_photo_share_render'; END IF;
 IF (SELECT md5(trim(both E'\n' from prosrc)) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='studio_4090_selected_photo_r5_artifact_reserve') IS DISTINCT FROM '26aa80699c2eb05fa7316850c7a92614' THEN RAISE EXCEPTION 'Unexpected current definition: studio_4090_selected_photo_r5_artifact_reserve'; END IF;
 IF (SELECT md5(trim(both E'\n' from prosrc)) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='studio_4090_selected_photo_r5_outcome') IS DISTINCT FROM 'b89c4ba1b26aff8e13246647daf5f3c0' THEN RAISE EXCEPTION 'Unexpected current definition: studio_4090_selected_photo_r5_outcome'; END IF;
 IF (SELECT md5(trim(both E'\n' from prosrc)) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='studio_4090_selected_photo_render_finalize') IS DISTINCT FROM 'd7e832220f94b12a17383d1ffc5d36e6' THEN RAISE EXCEPTION 'Unexpected current definition: studio_4090_selected_photo_render_finalize'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.studio_4090_selected_photo_r4_launch(
 p_output_id uuid,p_expected_output jsonb,p_expected_request jsonb,
 p_expected_idea_payload jsonb,p_identity jsonb,p_claim_id uuid,
 p_phase text,p_props jsonb,p_job_id text,p_status_url text,p_render_url text
) RETURNS TABLE(output_id uuid,committed_output jsonb)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
 req public.production_requests%ROWTYPE;
 idea public.idea_candidates%ROWTYPE;
 parent public.content_items%ROWTYPE;
 outrow public.platform_outputs%ROWTYPE;
 receipt jsonb; job_identity jsonb; expected_identity jsonb;
 req_id uuid; parent_id uuid; bag jsonb; claim jsonb;
BEGIN
 IF p_output_id IS NULL OR p_claim_id IS NULL
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_request) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_idea_payload) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_identity) IS DISTINCT FROM 'object'
 OR p_phase IS NULL OR p_phase NOT IN ('claim','attach')
 OR jsonb_typeof(p_props) IS DISTINCT FROM 'object'
 OR octet_length(p_props::text)>262144
 OR p_props->'selected_photo_render_identity' IS DISTINCT FROM p_identity
 OR (p_phase='claim' AND (coalesce(p_job_id,'')<>'' OR coalesce(p_status_url,'')<>'' OR coalesce(p_render_url,'')<>''))
 OR (p_phase='attach' AND (coalesce(p_job_id,'')='' OR char_length(p_job_id)>256
 OR coalesce(p_status_url,'') !~ '^https?://' OR coalesce(p_render_url,'') !~ '^https?://')) THEN RETURN; END IF;
 -- Discover lineage, then lock in canonical order: request, Idea, parent, output.
 -- Recheck every edge under lock, never trust the discovery snapshot alone.
 SELECT c.id,c.production_request_id INTO parent_id,req_id
 FROM public.platform_outputs o JOIN public.content_items c ON c.id=o.content_item_id
 WHERE o.id=p_output_id;
 IF NOT FOUND OR req_id IS NULL THEN RETURN; END IF;
 SELECT p.* INTO req FROM public.production_requests p WHERE p.id=req_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(req) IS DISTINCT FROM p_expected_request
 OR req.request_status IS DISTINCT FROM 'Promoted' THEN RETURN; END IF;
 SELECT i.* INTO idea FROM public.idea_candidates i WHERE i.id=req.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR idea.payload IS DISTINCT FROM p_expected_idea_payload
 OR idea.status NOT IN ('Approved','Promoted')
 OR idea.production_mode='manual' OR coalesce(idea.production_source,'') NOT IN ('','idea')
 OR coalesce(idea.payload->>'Studio_Hold_At','')<>''
 OR coalesce(idea.payload->>'Studio_Photo_Wait_Status','') NOT IN ('','Not Needed')
 OR coalesce(idea.payload->>'Test_Run_ID','')<>'' THEN RETURN; END IF;
 SELECT c.* INTO parent FROM public.content_items c WHERE c.id=parent_id FOR UPDATE;
 IF NOT FOUND OR parent.production_request_id IS DISTINCT FROM req.id
 OR parent.content_profile_id IS DISTINCT FROM idea.content_profile_id THEN RETURN; END IF;
 SELECT o.* INTO outrow FROM public.platform_outputs o WHERE o.id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(outrow) IS DISTINCT FROM p_expected_output
 OR outrow.content_item_id IS DISTINCT FROM parent.id
 OR outrow.content_profile_id IS DISTINCT FROM idea.content_profile_id
 OR coalesce(outrow.remotion_job_id,'')<>''
 OR coalesce(outrow.error_messages->>'Remotion_Status_URL','')<>''
 OR outrow.render_status NOT IN ('Ready for Render','Waiting in Render Queue')
 OR outrow.output_status IS DISTINCT FROM 'In Production'
 OR lower(coalesce(outrow.review_status,'')) IN ('approved','final approved')
 OR (coalesce(outrow.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 AND NOT (p_phase='claim' AND outrow.publish_status='Ready to Publish'
 AND outrow.auto_publish_enabled IS FALSE AND lower(coalesce(outrow.review_status,'')) IN ('','pending review')))
 OR (outrow.production_approved_at IS NOT NULL AND (
     outrow.production_approved_at IS DISTINCT FROM public.pipeline_production_approved_stamp(req.publish_status->>'Submitted_At')
     OR strpos(E'\n'||replace(coalesce(req.production_notes,''),E'\r','')||E'\n',E'\norigin=prepare-to-review\n')=0))
 OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' OR outrow.do_not_publish IS TRUE THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
 OR coalesce(bag->>'Review_Decision_At','')<>''
 OR coalesce(bag->'SM_Factory_Supabase_Approval_Receipt','null'::jsonb)<>'null'::jsonb
 OR coalesce(bag->'Studio_Selected_Photo_R5_Artifact_Reservation','null'::jsonb)<>'null'::jsonb
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At']) k
 WHERE coalesce(bag->>k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k
 WHERE coalesce(bag->>k,'0') NOT IN ('','0')) THEN RETURN; END IF;
 receipt:=idea.payload->'Studio_Selected_VO_Receipt';
 job_identity:=req.production_job->'selected_photo_identity';
 IF jsonb_typeof(job_identity) IS DISTINCT FROM 'object'
 OR receipt->>'schema' IS DISTINCT FROM 'studio.selected-vo.1'
 OR receipt->>'request_id' IS DISTINCT FROM req.airtable_record_id
 OR receipt->>'selection_revision' IS DISTINCT FROM job_identity->>'selection_revision'
 OR receipt->'selected_ids' IS DISTINCT FROM job_identity->'selected_ids'
 OR job_identity->>'production_request_id' IS DISTINCT FROM req.airtable_record_id
 OR coalesce(req.production_job->>'job_id','')='' THEN RETURN; END IF;
 expected_identity:=job_identity||jsonb_build_object('production_job_id',req.production_job->>'job_id','content_profile_id',idea.content_profile_id);
 IF p_identity IS DISTINCT FROM expected_identity
 OR outrow.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM expected_identity THEN RETURN; END IF;

 IF coalesce(outrow.final_file_url,'')<>'' OR coalesce(outrow.studio_preview_url,'')<>''
 OR coalesce(bag->>'Final_File_ID','')<>'' THEN RETURN; END IF;
 claim:=bag->'Studio_Selected_Photo_Render_Claim';
 IF p_phase='claim' THEN
   IF claim IS NOT NULL AND claim<>'null'::jsonb THEN RETURN; END IF;
   claim:=jsonb_build_object('schema','studio.selected-photo.render-claim.1','claim_id',p_claim_id,
    'identity',p_identity,'state','claimed','claimed_at',clock_timestamp());
   UPDATE public.platform_outputs o SET
    remotion_props=p_props,
    publish_status=CASE WHEN o.publish_status='Ready to Publish' THEN 'Not Ready' ELSE o.publish_status END,
    error_messages=bag||jsonb_build_object('Studio_Selected_Photo_Render_Claim',claim),
    updated_at=clock_timestamp()
   WHERE o.id=outrow.id RETURNING o.* INTO outrow;
 ELSE
   IF claim->>'schema' IS DISTINCT FROM 'studio.selected-photo.render-claim.1'
   OR claim->>'claim_id' IS DISTINCT FROM p_claim_id::text
   OR claim->>'state' IS DISTINCT FROM 'claimed'
   OR claim->'identity' IS DISTINCT FROM p_identity
   OR outrow.remotion_props IS DISTINCT FROM p_props THEN RETURN; END IF;
   claim:=claim||jsonb_build_object('state','attached','job_id',p_job_id,'status_url',p_status_url,'attached_at',clock_timestamp());
   UPDATE public.platform_outputs o SET
    remotion_job_id=p_job_id,render_status='Rendering',remotion_props=p_props,
    final_file_storage_status=NULL,
    error_messages=bag||jsonb_build_object('Studio_Selected_Photo_Render_Claim',claim,
    'Remotion_Status_URL',p_status_url,'Render_Server_URL',p_render_url,
    'Final_File_Error_Message','','Remotion_Error_Message','','Final_File_Storage_Status','',
    'Studio_Media_Contract_Receipt_JSON','','Render_Status','','Remotion_Job_ID',''),
    updated_at=clock_timestamp()
   WHERE o.id=outrow.id RETURNING o.* INTO outrow;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'selected-photo R4 claim write lost'; END IF;
 RETURN QUERY SELECT outrow.id,to_jsonb(outrow);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_r4_launch(uuid,jsonb,jsonb,jsonb,jsonb,uuid,text,jsonb,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_r4_launch(uuid,jsonb,jsonb,jsonb,jsonb,uuid,text,jsonb,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.studio_4090_selected_photo_share_render(
 p_source_id uuid,p_target_id uuid,p_expected_source jsonb,p_expected_target jsonb,
 p_expected_request jsonb,p_expected_idea_payload jsonb,p_identity jsonb
) RETURNS TABLE(output_id uuid,committed_output jsonb)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
 req public.production_requests%ROWTYPE;
 idea public.idea_candidates%ROWTYPE;
 parent public.content_items%ROWTYPE;
 src public.platform_outputs%ROWTYPE;
 dst public.platform_outputs%ROWTYPE;
 parent_id uuid; req_id uuid; ident jsonb; receipt jsonb; proof jsonb;
 bag jsonb; file_id text; preview_key text; done_at timestamptz;
BEGIN
 IF p_source_id IS NULL OR p_target_id IS NULL OR p_source_id=p_target_id
 OR jsonb_typeof(p_expected_source) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_target) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_request) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_idea_payload) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_identity) IS DISTINCT FROM 'object' THEN RETURN; END IF;
 SELECT c.id,c.production_request_id INTO parent_id,req_id
 FROM public.platform_outputs o JOIN public.content_items c ON c.id=o.content_item_id
 WHERE o.id=p_source_id;
 IF NOT FOUND OR req_id IS NULL THEN RETURN; END IF;
 SELECT p.* INTO req FROM public.production_requests p WHERE p.id=req_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(req) IS DISTINCT FROM p_expected_request
 OR req.request_status IS DISTINCT FROM 'Promoted' THEN RETURN; END IF;
 SELECT i.* INTO idea FROM public.idea_candidates i WHERE i.id=req.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR idea.payload IS DISTINCT FROM p_expected_idea_payload
 OR idea.status NOT IN ('Approved','Promoted')
 OR idea.production_mode='manual' OR coalesce(idea.production_source,'') NOT IN ('','idea')
 OR coalesce(idea.payload->>'Studio_Hold_At','')<>''
 OR coalesce(idea.payload->>'Studio_Photo_Wait_Status','') NOT IN ('','Not Needed')
 OR coalesce(idea.payload->>'Test_Run_ID','')<>'' THEN RETURN; END IF;
 SELECT c.* INTO parent FROM public.content_items c WHERE c.id=parent_id FOR UPDATE;
 IF NOT FOUND OR parent.production_request_id IS DISTINCT FROM req.id
 OR parent.content_profile_id IS DISTINCT FROM idea.content_profile_id THEN RETURN; END IF;

 -- Lock siblings in deterministic order, after request/Idea/parent.
 PERFORM o.id FROM public.platform_outputs o WHERE o.id IN (p_source_id,p_target_id) ORDER BY o.id FOR UPDATE;
 SELECT o.* INTO src FROM public.platform_outputs o WHERE o.id=p_source_id;
 IF NOT FOUND OR to_jsonb(src) IS DISTINCT FROM p_expected_source THEN RETURN; END IF;
 SELECT o.* INTO dst FROM public.platform_outputs o WHERE o.id=p_target_id;
 IF NOT FOUND OR to_jsonb(dst) IS DISTINCT FROM p_expected_target THEN RETURN; END IF;
 IF src.content_item_id IS DISTINCT FROM parent.id OR dst.content_item_id IS DISTINCT FROM parent.id
 OR src.content_profile_id IS DISTINCT FROM idea.content_profile_id
 OR dst.content_profile_id IS DISTINCT FROM idea.content_profile_id
 OR src.render_status IS DISTINCT FROM 'Rendered'
 OR src.final_file_storage_status IS DISTINCT FROM 'Uploaded'
 OR coalesce(src.remotion_job_id,'')=''
 OR coalesce(dst.render_status,'') NOT IN ('Ready for Render','Waiting in Render Queue')
 OR dst.output_status IS DISTINCT FROM 'In Production'
 OR coalesce(dst.remotion_job_id,'')<>'' OR coalesce(dst.final_file_url,'')<>''
 OR coalesce(dst.studio_preview_url,'')<>''
 OR lower(coalesce(dst.review_status,'')) IN ('approved','final approved')
 OR (coalesce(dst.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 AND NOT (dst.publish_status='Ready to Publish' AND dst.auto_publish_enabled IS FALSE
 AND lower(coalesce(dst.review_status,'')) IN ('','pending review')))
 OR (dst.production_approved_at IS NOT NULL AND (
     dst.production_approved_at IS DISTINCT FROM public.pipeline_production_approved_stamp(req.publish_status->>'Submitted_At')
     OR strpos(E'\n'||replace(coalesce(req.production_notes,''),E'\r','')||E'\n',E'\norigin=prepare-to-review\n')=0))
 OR dst.published_at IS NOT NULL
 OR dst.scheduled_post_date IS NOT NULL OR dst.studio_scheduled_at IS NOT NULL
 OR dst.youtube_scheduled_publish_at IS NOT NULL OR dst.auto_publish_enabled IS TRUE
 OR coalesce(dst.platform_post_url,'')<>'' OR coalesce(dst.test_run_id,'')<>''
 OR coalesce(src.test_run_id,'')<>'' OR coalesce(dst.publish_hold_reason,'')<>''
 OR coalesce(src.publish_hold_reason,'')<>'' OR dst.do_not_publish IS TRUE OR src.do_not_publish IS TRUE THEN RETURN; END IF;
 bag:=coalesce(dst.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
 OR coalesce(bag->>'Review_Decision_At','')<>''
 OR coalesce(bag->'SM_Factory_Supabase_Approval_Receipt','null'::jsonb)<>'null'::jsonb
 OR coalesce(bag->'Studio_Selected_Photo_R5_Artifact_Reservation','null'::jsonb)<>'null'::jsonb
 OR coalesce(bag->'Studio_Selected_Photo_Render_Claim','null'::jsonb)<>'null'::jsonb
 OR coalesce(bag->>'Final_File_ID','')<>''
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','Remotion_Status_URL']) k WHERE coalesce(bag->>k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k WHERE coalesce(bag->>k,'0') NOT IN ('','0')) THEN RETURN; END IF;
 receipt:=idea.payload->'Studio_Selected_VO_Receipt';
 ident:=req.production_job->'selected_photo_identity';
 IF jsonb_typeof(ident) IS DISTINCT FROM 'object'
 OR receipt->>'schema' IS DISTINCT FROM 'studio.selected-vo.1'
 OR receipt->>'request_id' IS DISTINCT FROM req.airtable_record_id
 OR receipt->>'selection_revision' IS DISTINCT FROM ident->>'selection_revision'
 OR receipt->'selected_ids' IS DISTINCT FROM ident->'selected_ids'
 OR ident->>'production_request_id' IS DISTINCT FROM req.airtable_record_id
 OR coalesce(req.production_job->>'job_id','')='' THEN RETURN; END IF;
 ident:=ident||jsonb_build_object('production_job_id',req.production_job->>'job_id','content_profile_id',idea.content_profile_id);
 IF ident IS DISTINCT FROM p_identity
 OR src.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM ident
 OR src.remotion_props->'selected_photo_render_identity' IS DISTINCT FROM ident
 OR dst.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM ident THEN RETURN; END IF;
 BEGIN
 proof:=(src.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb;
 EXCEPTION WHEN invalid_text_representation THEN RETURN;
 END;
 file_id:=src.error_messages->>'Final_File_ID'; preview_key:=src.error_messages->>'Studio_Preview_R2_Key';
 IF coalesce(file_id,'') !~ '^[A-Za-z0-9_-]+$'
 OR src.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||file_id||'/view'
 OR coalesce(src.studio_preview_url,'') !~ '^https://' OR coalesce(preview_key,'')=''
 OR proof->>'version' IS DISTINCT FROM '1' OR proof->>'job_id' IS DISTINCT FROM src.remotion_job_id
 OR proof->>'drive_file_id' IS DISTINCT FROM file_id OR proof->>'preview_url' IS DISTINCT FROM src.studio_preview_url
 OR coalesce(proof->>'sha256','') !~ '^[a-f0-9]{64}$'
 OR coalesce(proof->>'size_bytes','') !~ '^[1-9][0-9]*$'
 OR jsonb_typeof(proof->'contract') IS DISTINCT FROM 'object'
 OR jsonb_typeof(proof->'encoded') IS DISTINCT FROM 'object' THEN RETURN; END IF;
 done_at:=clock_timestamp();
 UPDATE public.platform_outputs o SET
 final_file_url=src.final_file_url,studio_preview_url=src.studio_preview_url,
 final_file_storage_status='Uploaded',render_status='Rendered',output_status='Ready for Review',
 publish_status=CASE WHEN o.publish_status='Ready to Publish' THEN 'Not Ready' ELSE o.publish_status END,
 review_status=CASE WHEN lower(coalesce(o.review_status,''))='changes requested' THEN 'Review Sent' ELSE o.review_status END,
 render_clip_list=src.render_clip_list,render_total_frames=src.render_total_frames,
 remotion_props=src.remotion_props||jsonb_build_object('shared_render_source_output_id',src.id,'shared_render_source_job_id',src.remotion_job_id),
 error_messages=bag||jsonb_build_object('Final_File_Error_Message','','Remotion_Error_Message','',
 'Final_File_ID',file_id,'Output_URL',src.final_file_url,'Studio_Preview_R2_Key',preview_key,
 'Studio_Preview_Updated_At',done_at,'Studio_Media_Contract_Receipt_JSON',proof::text,
 'Render_Server_URL',src.error_messages->>'Render_Server_URL',
 'Timing_Timeline_JSON',src.error_messages->'Timing_Timeline_JSON','Timing_Status',src.error_messages->>'Timing_Status',
 'Final_File_URL','','Studio_Preview_URL','','Render_Status','','Output_Status','','Review_Status','','Final_File_Storage_Status','Uploaded'),
 updated_at=done_at
 WHERE o.id=dst.id RETURNING o.* INTO dst;
 IF NOT FOUND THEN RAISE EXCEPTION 'shared render checkpoint lost'; END IF;
 RETURN QUERY SELECT dst.id,to_jsonb(dst);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_share_render(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_share_render(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(
 p_output_id uuid,p_expected_output jsonb,p_expected_request jsonb,
 p_expected_idea_payload jsonb,p_identity jsonb,p_job_id text,p_status_url text,
 p_candidate_drive_id text,p_folder_id text,p_filename text,p_sha256 text,p_size_bytes bigint
) RETURNS TABLE(output_id uuid,artifact_reservation jsonb)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
 req public.production_requests%ROWTYPE;
 idea public.idea_candidates%ROWTYPE;
 parent public.content_items%ROWTYPE;
 outrow public.platform_outputs%ROWTYPE;
 receipt jsonb; job_identity jsonb; expected_identity jsonb;
 req_id uuid; parent_id uuid; bag jsonb;
 prior jsonb; reservation jsonb; binding jsonb;
BEGIN
 IF p_output_id IS NULL
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_request) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_idea_payload) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_identity) IS DISTINCT FROM 'object'
 OR coalesce(p_job_id,'')='' OR coalesce(p_status_url,'')=''
 OR (p_candidate_drive_id IS NOT NULL AND p_candidate_drive_id !~ '^[A-Za-z0-9_-]{10,200}$')
 OR coalesce(p_folder_id,'') !~ '^[A-Za-z0-9_-]{1,200}$'
 OR p_filename IS NULL OR char_length(p_filename) NOT BETWEEN 5 AND 244
 OR right(lower(p_filename),4)<>'.mp4' OR p_filename ~ '[[:cntrl:]/]' OR strpos(p_filename,chr(92))>0
 OR coalesce(p_sha256,'') !~ '^[a-f0-9]{64}$'
 OR p_size_bytes IS NULL OR p_size_bytes NOT BETWEEN 1 AND 2147483648 THEN RETURN; END IF;
 -- Discover lineage, then lock in canonical order: request, Idea, parent, output.
 -- Recheck every edge under lock, never trust the discovery snapshot alone.
 SELECT c.id,c.production_request_id INTO parent_id,req_id
 FROM public.platform_outputs o JOIN public.content_items c ON c.id=o.content_item_id
 WHERE o.id=p_output_id;
 IF NOT FOUND OR req_id IS NULL THEN RETURN; END IF;
 SELECT p.* INTO req FROM public.production_requests p WHERE p.id=req_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(req) IS DISTINCT FROM p_expected_request
 OR req.request_status IS DISTINCT FROM 'Promoted' THEN RETURN; END IF;
 SELECT i.* INTO idea FROM public.idea_candidates i WHERE i.id=req.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR idea.payload IS DISTINCT FROM p_expected_idea_payload
 OR idea.status NOT IN ('Approved','Promoted')
 OR idea.production_mode='manual' OR coalesce(idea.production_source,'') NOT IN ('','idea')
 OR coalesce(idea.payload->>'Studio_Hold_At','')<>''
 OR coalesce(idea.payload->>'Studio_Photo_Wait_Status','') NOT IN ('','Not Needed')
 OR coalesce(idea.payload->>'Test_Run_ID','')<>'' THEN RETURN; END IF;
 SELECT c.* INTO parent FROM public.content_items c WHERE c.id=parent_id FOR UPDATE;
 IF NOT FOUND OR parent.production_request_id IS DISTINCT FROM req.id
 OR parent.content_profile_id IS DISTINCT FROM idea.content_profile_id THEN RETURN; END IF;
 SELECT o.* INTO outrow FROM public.platform_outputs o WHERE o.id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(outrow) IS DISTINCT FROM p_expected_output
 OR outrow.content_item_id IS DISTINCT FROM parent.id
 OR outrow.content_profile_id IS DISTINCT FROM idea.content_profile_id
 OR outrow.remotion_job_id IS DISTINCT FROM p_job_id
 OR outrow.error_messages->>'Remotion_Status_URL' IS DISTINCT FROM p_status_url
 OR outrow.final_file_storage_status IS DISTINCT FROM 'Uploading'
 OR outrow.render_status IS DISTINCT FROM 'Rendering'
 OR outrow.output_status IS DISTINCT FROM 'In Production'
 OR lower(coalesce(outrow.review_status,'')) IN ('approved','final approved')
 OR coalesce(outrow.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR (outrow.production_approved_at IS NOT NULL AND (
     outrow.production_approved_at IS DISTINCT FROM public.pipeline_production_approved_stamp(req.publish_status->>'Submitted_At')
     OR strpos(E'\n'||replace(coalesce(req.production_notes,''),E'\r','')||E'\n',E'\norigin=prepare-to-review\n')=0))
 OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
 OR coalesce(bag->>'Review_Decision_At','')<>''
 OR coalesce(bag->'SM_Factory_Supabase_Approval_Receipt','null'::jsonb)<>'null'::jsonb
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At']) k
 WHERE coalesce(bag->>k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k
 WHERE coalesce(bag->>k,'0') NOT IN ('','0')) THEN RETURN; END IF;
 receipt:=idea.payload->'Studio_Selected_VO_Receipt';
 job_identity:=req.production_job->'selected_photo_identity';
 IF jsonb_typeof(job_identity) IS DISTINCT FROM 'object'
 OR receipt->>'schema' IS DISTINCT FROM 'studio.selected-vo.1'
 OR receipt->>'request_id' IS DISTINCT FROM req.airtable_record_id
 OR receipt->>'selection_revision' IS DISTINCT FROM job_identity->>'selection_revision'
 OR receipt->'selected_ids' IS DISTINCT FROM job_identity->'selected_ids'
 OR job_identity->>'production_request_id' IS DISTINCT FROM req.airtable_record_id
 OR coalesce(req.production_job->>'job_id','')='' THEN RETURN; END IF;
 expected_identity:=job_identity||jsonb_build_object('production_job_id',req.production_job->>'job_id','content_profile_id',idea.content_profile_id);
 IF p_identity IS DISTINCT FROM expected_identity
 OR outrow.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM expected_identity
 OR outrow.remotion_props->'selected_photo_render_identity' IS DISTINCT FROM expected_identity THEN RETURN; END IF;

 -- An already committed artifact is never demoted by an old poller.
 IF coalesce(outrow.final_file_url,'')<>'' OR coalesce(outrow.studio_preview_url,'')<>''
 OR coalesce(bag->>'Final_File_ID','')<>'' THEN RETURN; END IF;
 -- A reservation is not an upload receipt. It survives retries and cannot be replaced.
 binding:=jsonb_build_object('schema','studio.selected-photo-r5-artifact.1',
 'output_id',outrow.id,'identity',expected_identity,'job_id',p_job_id,
 'status_url',p_status_url,'folder_id',p_folder_id,'filename',p_filename,
 'sha256',p_sha256,'size_bytes',p_size_bytes);
 prior:=bag->'Studio_Selected_Photo_R5_Artifact_Reservation';
 IF prior IS NOT NULL THEN
   IF jsonb_typeof(prior) IS DISTINCT FROM 'object'
   OR (prior-'drive_id') IS DISTINCT FROM binding
   OR coalesce(prior->>'drive_id','') !~ '^[A-Za-z0-9_-]{10,200}$' THEN RETURN; END IF;
   RETURN QUERY SELECT outrow.id,prior;
   RETURN;
 END IF;
 IF p_candidate_drive_id IS NULL THEN RETURN; END IF;
 reservation:=binding||jsonb_build_object('drive_id',p_candidate_drive_id);
 UPDATE public.platform_outputs o SET
 error_messages=bag||jsonb_build_object('Studio_Selected_Photo_R5_Artifact_Reservation',reservation),
 updated_at=clock_timestamp()
 WHERE o.id=outrow.id RETURNING o.* INTO outrow;
 IF NOT FOUND THEN RAISE EXCEPTION 'selected-photo artifact reservation lost'; END IF;
 RETURN QUERY SELECT outrow.id,reservation;
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) TO service_role;

CREATE OR REPLACE FUNCTION public.studio_4090_selected_photo_r5_outcome(
 p_output_id uuid,p_expected_output jsonb,p_expected_request jsonb,
 p_expected_idea_payload jsonb,p_identity jsonb,p_job_id text,p_status_url text,
 p_outcome text,p_message text
) RETURNS TABLE(output_id uuid,committed_output jsonb)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
 req public.production_requests%ROWTYPE;
 idea public.idea_candidates%ROWTYPE;
 parent public.content_items%ROWTYPE;
 outrow public.platform_outputs%ROWTYPE;
 receipt jsonb; job_identity jsonb; expected_identity jsonb;
 req_id uuid; parent_id uuid; bag jsonb;
 next_status text; next_storage text; detail text;
BEGIN
 IF p_output_id IS NULL
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_request) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_idea_payload) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_identity) IS DISTINCT FROM 'object'
 OR coalesce(p_job_id,'')='' OR coalesce(p_status_url,'')=''
 OR p_outcome IS NULL OR p_outcome NOT IN ('uploading','provider_failed','media_blocked','harvest_retry','harvest_failed')
 OR p_message IS NULL OR char_length(p_message)>2000
 OR (p_outcome<>'uploading' AND btrim(p_message)='') THEN RETURN; END IF;
 -- Discover lineage, then lock in canonical order: request, Idea, parent, output.
 -- Recheck every edge under lock, never trust the discovery snapshot alone.
 SELECT c.id,c.production_request_id INTO parent_id,req_id
 FROM public.platform_outputs o JOIN public.content_items c ON c.id=o.content_item_id
 WHERE o.id=p_output_id;
 IF NOT FOUND OR req_id IS NULL THEN RETURN; END IF;
 SELECT p.* INTO req FROM public.production_requests p WHERE p.id=req_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(req) IS DISTINCT FROM p_expected_request
 OR req.request_status IS DISTINCT FROM 'Promoted' THEN RETURN; END IF;
 SELECT i.* INTO idea FROM public.idea_candidates i WHERE i.id=req.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR idea.payload IS DISTINCT FROM p_expected_idea_payload
 OR idea.status NOT IN ('Approved','Promoted')
 OR idea.production_mode='manual' OR coalesce(idea.production_source,'') NOT IN ('','idea')
 OR coalesce(idea.payload->>'Studio_Hold_At','')<>''
 OR coalesce(idea.payload->>'Studio_Photo_Wait_Status','') NOT IN ('','Not Needed')
 OR coalesce(idea.payload->>'Test_Run_ID','')<>'' THEN RETURN; END IF;
 SELECT c.* INTO parent FROM public.content_items c WHERE c.id=parent_id FOR UPDATE;
 IF NOT FOUND OR parent.production_request_id IS DISTINCT FROM req.id
 OR parent.content_profile_id IS DISTINCT FROM idea.content_profile_id THEN RETURN; END IF;
 SELECT o.* INTO outrow FROM public.platform_outputs o WHERE o.id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(outrow) IS DISTINCT FROM p_expected_output
 OR outrow.content_item_id IS DISTINCT FROM parent.id
 OR outrow.content_profile_id IS DISTINCT FROM idea.content_profile_id
 OR outrow.remotion_job_id IS DISTINCT FROM p_job_id
 OR outrow.error_messages->>'Remotion_Status_URL' IS DISTINCT FROM p_status_url
 OR outrow.render_status IS DISTINCT FROM 'Rendering'
 OR outrow.output_status IS DISTINCT FROM 'In Production'
 OR lower(coalesce(outrow.review_status,'')) IN ('approved','final approved')
 OR coalesce(outrow.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR (outrow.production_approved_at IS NOT NULL AND (
     outrow.production_approved_at IS DISTINCT FROM public.pipeline_production_approved_stamp(req.publish_status->>'Submitted_At')
     OR strpos(E'\n'||replace(coalesce(req.production_notes,''),E'\r','')||E'\n',E'\norigin=prepare-to-review\n')=0))
 OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
 OR coalesce(bag->>'Review_Decision_At','')<>''
 OR coalesce(bag->'SM_Factory_Supabase_Approval_Receipt','null'::jsonb)<>'null'::jsonb
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At']) k
 WHERE coalesce(bag->>k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k
 WHERE coalesce(bag->>k,'0') NOT IN ('','0')) THEN RETURN; END IF;
 receipt:=idea.payload->'Studio_Selected_VO_Receipt';
 job_identity:=req.production_job->'selected_photo_identity';
 IF jsonb_typeof(job_identity) IS DISTINCT FROM 'object'
 OR receipt->>'schema' IS DISTINCT FROM 'studio.selected-vo.1'
 OR receipt->>'request_id' IS DISTINCT FROM req.airtable_record_id
 OR receipt->>'selection_revision' IS DISTINCT FROM job_identity->>'selection_revision'
 OR receipt->'selected_ids' IS DISTINCT FROM job_identity->'selected_ids'
 OR job_identity->>'production_request_id' IS DISTINCT FROM req.airtable_record_id
 OR coalesce(req.production_job->>'job_id','')='' THEN RETURN; END IF;
 expected_identity:=job_identity||jsonb_build_object('production_job_id',req.production_job->>'job_id','content_profile_id',idea.content_profile_id);
 IF p_identity IS DISTINCT FROM expected_identity
 OR outrow.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM expected_identity
 OR outrow.remotion_props->'selected_photo_render_identity' IS DISTINCT FROM expected_identity THEN RETURN; END IF;

 -- An already committed artifact is never demoted by an old poller.
 IF coalesce(outrow.final_file_url,'')<>'' OR coalesce(outrow.studio_preview_url,'')<>''
 OR coalesce(bag->>'Final_File_ID','')<>'' THEN RETURN; END IF;
 next_status:=CASE p_outcome WHEN 'media_blocked' THEN 'Blocked'
 WHEN 'provider_failed' THEN 'Failed' WHEN 'harvest_failed' THEN 'Failed' ELSE 'Rendering' END;
 next_storage:=CASE p_outcome WHEN 'uploading' THEN 'Uploading' WHEN 'media_blocked' THEN NULL ELSE outrow.final_file_storage_status END;
 detail:=CASE WHEN p_outcome='uploading' THEN '' ELSE p_message END;
 bag:=bag||jsonb_build_object('Final_File_Error_Message',detail,
 'Render_Status','','Output_Status','','Final_File_Storage_Status',coalesce(next_storage,''));
 IF p_outcome IN ('uploading','provider_failed','media_blocked') THEN
   bag:=bag||jsonb_build_object('Remotion_Error_Message',detail);
 END IF;
 IF p_outcome='media_blocked' THEN
   bag:=bag||jsonb_build_object('Studio_Media_Contract_Receipt_JSON','');
 END IF;
 UPDATE public.platform_outputs o SET render_status=next_status,
 final_file_storage_status=next_storage,error_messages=bag,updated_at=clock_timestamp()
 WHERE o.id=outrow.id RETURNING o.* INTO outrow;
 IF NOT FOUND THEN RAISE EXCEPTION 'selected-photo R5 outcome lost'; END IF;
 RETURN QUERY SELECT outrow.id,to_jsonb(outrow);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_r5_outcome(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_r5_outcome(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.studio_4090_selected_photo_render_finalize(
 p_output_id uuid,p_expected_output jsonb,p_expected_request jsonb,
 p_expected_idea_payload jsonb,p_identity jsonb,p_job_id text,p_status_url text,
 p_file_id text,p_preview_url text,p_preview_key text,p_media_proof jsonb
) RETURNS TABLE(output_id uuid,committed_output jsonb)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
 req public.production_requests%ROWTYPE;
 idea public.idea_candidates%ROWTYPE;
 parent public.content_items%ROWTYPE;
 outrow public.platform_outputs%ROWTYPE;
 receipt jsonb; job_identity jsonb; expected_identity jsonb;
 req_id uuid; parent_id uuid; bag jsonb; completed_at timestamptz; drive_url text;
 reservation jsonb; r2_proof jsonb; claim jsonb; marker jsonb; terminal_proof jsonb;
 managed_filename text;
BEGIN
 IF p_output_id IS NULL
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_request) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_idea_payload) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_identity) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_media_proof) IS DISTINCT FROM 'object'
 OR octet_length(p_media_proof::text)>65536
 OR coalesce(p_job_id,'')='' OR coalesce(p_status_url,'')=''
 OR coalesce(p_file_id,'') !~ '^[A-Za-z0-9_-]+$'
 OR coalesce(p_preview_url,'') !~ '^https://'
 OR coalesce(p_preview_key,'')='' THEN RETURN; END IF;
 -- Discover lineage, then lock in canonical order: request, Idea, parent, output.
 -- Recheck every edge under lock, never trust the discovery snapshot alone.
 SELECT c.id,c.production_request_id INTO parent_id,req_id
 FROM public.platform_outputs o JOIN public.content_items c ON c.id=o.content_item_id
 WHERE o.id=p_output_id;
 IF NOT FOUND OR req_id IS NULL THEN RETURN; END IF;
 SELECT p.* INTO req FROM public.production_requests p WHERE p.id=req_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(req) IS DISTINCT FROM p_expected_request
 OR req.request_status IS DISTINCT FROM 'Promoted' THEN RETURN; END IF;
 SELECT i.* INTO idea FROM public.idea_candidates i WHERE i.id=req.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR idea.payload IS DISTINCT FROM p_expected_idea_payload
 OR idea.status NOT IN ('Approved','Promoted')
 OR idea.production_mode='manual' OR coalesce(idea.production_source,'') NOT IN ('','idea')
 OR coalesce(idea.payload->>'Studio_Hold_At','')<>''
 OR coalesce(idea.payload->>'Studio_Photo_Wait_Status','') NOT IN ('','Not Needed')
 OR coalesce(idea.payload->>'Test_Run_ID','')<>'' THEN RETURN; END IF;
 SELECT c.* INTO parent FROM public.content_items c WHERE c.id=parent_id FOR UPDATE;
 IF NOT FOUND OR parent.production_request_id IS DISTINCT FROM req.id
 OR parent.content_profile_id IS DISTINCT FROM idea.content_profile_id THEN RETURN; END IF;
 SELECT o.* INTO outrow FROM public.platform_outputs o WHERE o.id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(outrow) IS DISTINCT FROM p_expected_output
 OR outrow.content_item_id IS DISTINCT FROM parent.id
 OR outrow.content_profile_id IS DISTINCT FROM idea.content_profile_id
 OR outrow.remotion_job_id IS DISTINCT FROM p_job_id
 OR outrow.error_messages->>'Remotion_Status_URL' IS DISTINCT FROM p_status_url
 OR outrow.render_status IS DISTINCT FROM 'Rendering'
 OR outrow.output_status IS DISTINCT FROM 'In Production'
 OR lower(coalesce(outrow.review_status,'')) IN ('approved','final approved')
 OR coalesce(outrow.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR (outrow.production_approved_at IS NOT NULL AND (
     outrow.production_approved_at IS DISTINCT FROM public.pipeline_production_approved_stamp(req.publish_status->>'Submitted_At')
     OR strpos(E'\n'||replace(coalesce(req.production_notes,''),E'\r','')||E'\n',E'\norigin=prepare-to-review\n')=0))
 OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
 OR coalesce(bag->>'Review_Decision_At','')<>''
 OR coalesce(bag->'SM_Factory_Supabase_Approval_Receipt','null'::jsonb)<>'null'::jsonb
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At']) k
 WHERE coalesce(bag->>k,'')<>'')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k
 WHERE coalesce(bag->>k,'0') NOT IN ('','0')) THEN RETURN; END IF;
 receipt:=idea.payload->'Studio_Selected_VO_Receipt';
 job_identity:=req.production_job->'selected_photo_identity';
 IF jsonb_typeof(job_identity) IS DISTINCT FROM 'object'
 OR receipt->>'schema' IS DISTINCT FROM 'studio.selected-vo.1'
 OR receipt->>'request_id' IS DISTINCT FROM req.airtable_record_id
 OR receipt->>'selection_revision' IS DISTINCT FROM job_identity->>'selection_revision'
 OR receipt->'selected_ids' IS DISTINCT FROM job_identity->'selected_ids'
 OR job_identity->>'production_request_id' IS DISTINCT FROM req.airtable_record_id
 OR coalesce(req.production_job->>'job_id','')='' THEN RETURN; END IF;
 expected_identity:=job_identity||jsonb_build_object('production_job_id',req.production_job->>'job_id','content_profile_id',idea.content_profile_id);
 IF p_identity IS DISTINCT FROM expected_identity
 OR outrow.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM expected_identity
 OR outrow.remotion_props->'selected_photo_render_identity' IS DISTINCT FROM expected_identity THEN RETURN; END IF;
 -- Only a real media proof associated with this exact provider job and artifact.
 IF p_media_proof->>'version' IS DISTINCT FROM '1'
 OR p_media_proof->>'job_id' IS DISTINCT FROM p_job_id
 OR p_media_proof->>'drive_file_id' IS DISTINCT FROM p_file_id
 OR p_media_proof->>'preview_url' IS DISTINCT FROM p_preview_url
 OR coalesce(p_media_proof->>'sha256','') !~ '^[a-f0-9]{64}$'
 OR coalesce(p_media_proof->>'size_bytes','') !~ '^[1-9][0-9]*$'
 OR jsonb_typeof(p_media_proof->'contract') IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_media_proof->'encoded') IS DISTINCT FROM 'object' THEN RETURN; END IF;
 -- Reject already-owned artifacts and require the exact durable reservation.
 IF outrow.final_file_storage_status IS DISTINCT FROM 'Uploading'
 OR coalesce(outrow.final_file_url,'')<>'' OR coalesce(outrow.studio_preview_url,'')<>''
 OR coalesce(bag->>'Final_File_ID','')<>'' THEN RETURN; END IF;
 reservation:=bag->'Studio_Selected_Photo_R5_Artifact_Reservation';
 IF jsonb_typeof(reservation) IS DISTINCT FROM 'object'
 OR reservation->>'schema' IS DISTINCT FROM 'studio.selected-photo-r5-artifact.1'
 OR reservation->>'output_id' IS DISTINCT FROM outrow.id::text
 OR reservation->'identity' IS DISTINCT FROM expected_identity
 OR reservation->>'job_id' IS DISTINCT FROM p_job_id
 OR reservation->>'status_url' IS DISTINCT FROM p_status_url
 OR reservation->>'drive_id' IS DISTINCT FROM p_file_id
 OR coalesce(p_file_id,'') !~ '^[A-Za-z0-9_-]{10,200}$'
 OR coalesce(reservation->>'folder_id','') !~ '^[A-Za-z0-9_-]{1,200}$'
 OR coalesce(reservation->>'filename','')='' 
 OR reservation->>'sha256' IS DISTINCT FROM p_media_proof->>'sha256'
 OR jsonb_typeof(reservation->'size_bytes') IS DISTINCT FROM 'number'
 OR reservation->'size_bytes' IS DISTINCT FROM p_media_proof->'size_bytes'
 OR jsonb_typeof(p_media_proof->'size_bytes') IS DISTINCT FROM 'number'
 THEN RETURN; END IF;
 IF (reservation->>'size_bytes')::numeric NOT BETWEEN 1 AND 2147483648
 OR coalesce(outrow.airtable_record_id,'') !~ '^(rec[A-Za-z0-9]{14}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
 OR p_job_id !~ '^job-[A-Za-z0-9_-]{1,116}$'
 OR p_preview_key IS DISTINCT FROM ('studio/previews/'||outrow.airtable_record_id||'/jobs/'||p_job_id||'.mp4')
 OR p_preview_url IS DISTINCT FROM ('https://media.chicagoshining.com/'||p_preview_key)
 THEN RETURN; END IF;
 -- The database binds the trusted Runner's authenticated readback receipt
 -- to the reservation and exact key; it does not itself contact R2.
 r2_proof:=p_media_proof->'r2_preview_proof';
 IF r2_proof IS DISTINCT FROM jsonb_build_object(
  'schema','studio.r2-render-preview.1','key',p_preview_key,
  'sha256',reservation->>'sha256','size_bytes',reservation->'size_bytes')
 THEN RETURN; END IF;
 -- Bind the authenticated renderer receipt to the canonical attached
 -- claim, exact managed filename and identical Drive/R2 byte identity.
 claim:=bag->'Studio_Selected_Photo_Render_Claim';
 marker:=outrow.remotion_props->'studio_selected_photo_admission_v1';
 IF jsonb_typeof(claim) IS DISTINCT FROM 'object'
 OR jsonb_typeof(marker) IS DISTINCT FROM 'object'
 OR claim->>'schema' IS DISTINCT FROM 'studio.selected-photo.render-claim.1'
 OR claim->>'state' IS DISTINCT FROM 'attached'
 OR claim->'identity' IS DISTINCT FROM expected_identity
 OR coalesce(claim->>'claim_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
 OR marker->>'claim_id' IS DISTINCT FROM claim->>'claim_id'
 OR coalesce(marker->>'snapshot_sha256','') !~ '^[a-f0-9]{64}$'
 OR p_job_id !~ '^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$'
 OR claim->>'job_id' IS DISTINCT FROM p_job_id
 OR p_status_url IS DISTINCT FROM ('http://127.0.0.1:3333/status/'||p_job_id)
 OR claim->>'status_url' IS DISTINCT FROM p_status_url
 OR coalesce(bag->>'Render_Server_URL','') !~ ('^http://127[.]0[.]0[.]1:3333/out/managed-v1-'||p_job_id||'-[a-f0-9]{32}[.]mp4$')
 OR (reservation->>'size_bytes')::numeric NOT BETWEEN 1001 AND 1073741824
 THEN RETURN; END IF;
 managed_filename:=substring(bag->>'Render_Server_URL' from char_length('http://127.0.0.1:3333/out/')+1);
 terminal_proof:=p_media_proof->'renderer_terminal_proof';
 IF terminal_proof IS DISTINCT FROM jsonb_build_object(
  'ok',true,'schema','studio.selected-photo-terminal.1','claim_id',claim->>'claim_id',
  'job_id',p_job_id,'filename',managed_filename,'status','completed',
  'artifact',jsonb_build_object('sha256',reservation->>'sha256','size_bytes',reservation->'size_bytes'))
 THEN RETURN; END IF;
 completed_at:=clock_timestamp();
 drive_url:='https://drive.google.com/file/d/'||p_file_id||'/view';
 UPDATE public.platform_outputs o SET
 final_file_url=drive_url,studio_preview_url=p_preview_url,
 final_file_storage_status='Uploaded',render_status='Rendered',output_status='Ready for Review',
 review_status=CASE WHEN lower(coalesce(o.review_status,''))='changes requested' THEN 'Review Sent' ELSE o.review_status END,
 error_messages=bag||jsonb_build_object(
 'Final_File_Error_Message','','Remotion_Error_Message','','Final_File_ID',p_file_id,
 'Output_URL',drive_url,'Studio_Preview_R2_Key',p_preview_key,'Studio_Preview_Updated_At',completed_at,
 'Studio_Media_Contract_Receipt_JSON',p_media_proof::text,
 'Final_File_URL','','Studio_Preview_URL','','Render_Status','','Output_Status','','Review_Status','',
 'Final_File_Storage_Status','Uploaded'),
 updated_at=completed_at
 WHERE o.id=outrow.id RETURNING o.* INTO outrow;
 IF NOT FOUND THEN RAISE EXCEPTION 'selected-photo artifact finalization lost'; END IF;
 RETURN QUERY SELECT outrow.id,to_jsonb(outrow);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_render_finalize(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_render_finalize(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,jsonb) TO service_role;

COMMIT;
