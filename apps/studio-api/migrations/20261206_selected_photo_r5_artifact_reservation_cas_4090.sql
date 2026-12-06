-- #4090: reserve one immutable Drive ID and artifact byte identity per exact R5 output.
-- No external IO, publishing, scheduling or approval mutations.
BEGIN;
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
 OR outrow.production_approved_at IS NOT NULL OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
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
COMMIT;
)
 OR coalesce(p_folder_id,'') !~ '^[A-Za-z0-9_-]{1,200}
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
 OR outrow.production_approved_at IS NOT NULL OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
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
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) TO service_role;
COMMIT;

 OR coalesce(p_filename,'') !~ '^[^/\\[:cntrl:]]{1,240}\.mp4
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
 OR outrow.production_approved_at IS NOT NULL OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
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
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) TO service_role;
COMMIT;

 OR coalesce(p_sha256,'') !~ '^[a-f0-9]{64}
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
 OR outrow.production_approved_at IS NOT NULL OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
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
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) TO service_role;
COMMIT;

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
 OR outrow.render_status IS DISTINCT FROM 'Rendering'
 OR outrow.output_status IS DISTINCT FROM 'In Production'
 OR lower(coalesce(outrow.review_status,'')) IN ('approved','final approved')
 OR coalesce(outrow.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR outrow.production_approved_at IS NOT NULL OR outrow.published_at IS NOT NULL
 OR outrow.scheduled_post_date IS NOT NULL OR outrow.studio_scheduled_at IS NOT NULL
 OR outrow.youtube_scheduled_publish_at IS NOT NULL OR outrow.auto_publish_enabled IS TRUE
 OR coalesce(outrow.platform_post_url,'')<>'' OR coalesce(outrow.test_run_id,'')<>''
 OR coalesce(outrow.publish_hold_reason,'')<>'' THEN RETURN; END IF;
 bag:=coalesce(outrow.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object'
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
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_r5_artifact_reserve(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,text,bigint) TO service_role;
COMMIT;
