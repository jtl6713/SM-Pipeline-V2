-- #4090: require matching renderer terminal, Drive reservation and R2 byte proof at finalization.
-- Same RPC signature; no row changes at migration time.
BEGIN;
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
