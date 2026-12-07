-- #4090: reconcile queued, preapproval siblings with the exact verified render.
-- Preserve all source/target identity and snapshot fences; no new provider job.
-- Exact equivalence is checked by existing Runner planner before RPC; both
-- snapshots are compared under lock. Never fabricate a sibling provider job.
BEGIN;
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
 OR dst.production_approved_at IS NOT NULL OR dst.published_at IS NOT NULL
 OR dst.scheduled_post_date IS NOT NULL OR dst.studio_scheduled_at IS NOT NULL
 OR dst.youtube_scheduled_publish_at IS NOT NULL OR dst.auto_publish_enabled IS TRUE
 OR coalesce(dst.platform_post_url,'')<>'' OR coalesce(dst.test_run_id,'')<>''
 OR coalesce(src.test_run_id,'')<>'' OR coalesce(dst.publish_hold_reason,'')<>''
 OR coalesce(src.publish_hold_reason,'')<>'' OR dst.do_not_publish IS TRUE OR src.do_not_publish IS TRUE THEN RETURN; END IF;
 bag:=coalesce(dst.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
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
COMMIT;
