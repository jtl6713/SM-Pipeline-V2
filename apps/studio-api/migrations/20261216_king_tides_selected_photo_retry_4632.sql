-- #4632: preserve the original terminal attempt; reserve exactly one replacement
-- for the already-proven transient Drive proxy failure. No mutation on deploy.
CREATE TABLE IF NOT EXISTS public.studio_4632_king_tides_retry_audit (
 output_id uuid PRIMARY KEY,
 new_claim_id uuid UNIQUE NOT NULL,
 previous_output jsonb NOT NULL,
 receipt jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.studio_4632_king_tides_retry_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4632_king_tides_retry_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.studio_4632_king_tides_retry_audit TO service_role;
CREATE POLICY king_tides_retry_audit_service_read ON public.studio_4632_king_tides_retry_audit
 FOR SELECT TO service_role USING (true);
CREATE OR REPLACE FUNCTION public.studio_4403_guard_shared_group()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE before_bag jsonb:=coalesce(OLD.error_messages,'{}'::jsonb);
 after_bag jsonb:=coalesce(NEW.error_messages,'{}'::jsonb);
 ordinary jsonb; selected jsonb; previous jsonb; g text; old_group text; owner_id uuid;
BEGIN
 ordinary:=after_bag->'Studio_R4_Render_Claim_4403';
 selected:=after_bag->'Studio_Selected_Photo_Render_Claim';
 previous:=before_bag->'Studio_Selected_Photo_Render_Claim';
 old_group:=OLD.remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key';
 -- Preserve the exact selected-photo group through claim/attach and harvest.
 -- A completed prior artifact may be independently revised by its existing
 -- versioned workflow. A mere status change is not a release receipt.
 IF old_group IS NOT NULL AND previous->>'state' IN ('claimed','attached')
 AND (OLD.render_status IS DISTINCT FROM 'Rendered' OR coalesce(OLD.final_file_url,'')=''
      OR coalesce(OLD.studio_preview_url,'')='') THEN
   IF selected->>'claim_id' IS DISTINCT FROM previous->>'claim_id'
   OR selected->>'state' NOT IN ('claimed','attached')
   OR selected->>'state' IS NULL
   OR NEW.content_item_id IS DISTINCT FROM OLD.content_item_id
   OR NEW.remotion_props->'studio_selected_photo_admission_v1' IS DISTINCT FROM OLD.remotion_props->'studio_selected_photo_admission_v1'
   OR (previous->>'state'='attached' AND selected IS DISTINCT FROM previous)
   THEN
     -- Only the one audited, terminally failed King Tides claim may be superseded.
     -- The same group arbitration below still applies to the replacement.
     IF NOT EXISTS (
       SELECT 1 FROM public.studio_4632_king_tides_retry_audit a
       WHERE a.output_id=OLD.id AND a.previous_output=to_jsonb(OLD)
       AND a.new_claim_id::text=selected->>'claim_id'
       AND selected->>'state'='claimed'
       AND selected->'identity'=previous->'identity'
       AND NEW.content_item_id=OLD.content_item_id
       AND NEW.selected_assets=OLD.selected_assets
       AND NEW.render_clip_list=OLD.render_clip_list
       AND NEW.render_status='Ready for Render' AND NEW.remotion_job_id IS NULL
       AND NEW.remotion_props=jsonb_set(OLD.remotion_props,'{studio_selected_photo_admission_v1,claim_id}',to_jsonb(a.new_claim_id))
     ) THEN RAISE EXCEPTION '4403 unresolved selected-photo group identity cannot be replaced' USING ERRCODE='23514'; END IF;
   END IF;
 END IF;
 IF ordinary->>'state'='claimed' AND ordinary IS DISTINCT FROM before_bag->'Studio_R4_Render_Claim_4403' THEN
   SELECT group_key INTO g FROM public.studio_render_claims_4403
   WHERE output_id=NEW.id AND claim_id=(ordinary->>'claim_id')::uuid AND state='claimed';
 ELSIF selected->>'state'='claimed' AND selected IS DISTINCT FROM previous THEN
   g:=NEW.remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key';
   IF g IS NOT NULL AND NEW.remotion_props->'studio_selected_photo_admission_v1'->>'claim_id'
      IS DISTINCT FROM selected->>'claim_id'
   THEN RAISE EXCEPTION '4403 selected-photo group claim binding mismatch' USING ERRCODE='23514'; END IF;
 ELSE
   RETURN NEW;
 END IF;
 -- Independent Story/isolated/first-frame/reservation-only paths have no
 -- shared group. Legacy selected-photo claims created before trial rollout
 -- must be inventoried/drained by the protected activation gate.
 IF g IS NULL THEN RETURN NEW; END IF;
 IF NEW.content_item_id IS NULL OR g NOT LIKE NEW.content_item_id::text||'|%'
 OR char_length(g)>256
 THEN RAISE EXCEPTION '4403 shared group parent mismatch' USING ERRCODE='23514'; END IF;
 -- Do not wait on another transaction while holding the output row lock.
 -- Contention is a bounded defer; retry the original canonical queue later.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(g,4403))
 THEN RAISE EXCEPTION '4403 shared group transaction contended' USING ERRCODE='55P03'; END IF;
 SELECT output_id INTO owner_id FROM public.studio_render_claims_4403
 WHERE group_key=g AND state IN ('claimed','attached') AND output_id<>NEW.id LIMIT 1;
 IF FOUND THEN RAISE EXCEPTION '4403 shared group has ordinary owner' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs p
 WHERE p.content_item_id=NEW.content_item_id AND p.id<>NEW.id
 AND p.remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key'=g
 AND p.error_messages->'Studio_Selected_Photo_Render_Claim'->>'state' IN ('claimed','attached')
 AND (p.render_status IS DISTINCT FROM 'Rendered' OR coalesce(p.final_file_url,'')=''
   OR coalesce(p.studio_preview_url,'')=''))
 THEN RAISE EXCEPTION '4403 shared group has selected-photo owner' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.studio_4632_king_tides_retry(
 p_expected jsonb,p_expected_request jsonb,p_expected_idea jsonb,p_expected_parent jsonb,p_new_claim_id uuid,p_receipt jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s'
AS $$
DECLARE o public.platform_outputs%ROWTYPE; r public.production_requests%ROWTYPE;
 i public.idea_candidates%ROWTYPE; c public.content_items%ROWTYPE;
 b jsonb; previous jsonb; proof jsonb; identity jsonb; new_marker jsonb;
 g constant text := '4312c5a5-9614-4961-837a-3d7a17b6ac56|e62f8b57cd025a6e6528f73743da219c9476cad50ca08936b6a7a5ffd5557e16|9:16';
 old_job constant text := 'job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c';
 old_claim constant text := '989cbf1f-8953-4d9d-9dc5-bf85701274d0';
BEGIN
 IF p_new_claim_id IS NULL OR p_new_claim_id::text=old_claim
 OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object'
 OR octet_length(p_receipt::text)>16384 THEN RETURN '{"accepted":false}'::jsonb; END IF;
 SELECT * INTO r FROM public.production_requests WHERE id='fcc3d233-27e3-42be-9669-fb34ea00d583' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(r) IS DISTINCT FROM p_expected_request
 OR r.airtable_record_id IS DISTINCT FROM 'recZpT0I3h9BnmdMF'
 OR r.request_status IS DISTINCT FROM 'Promoted'
 OR r.production_job->>'job_id' IS DISTINCT FROM 'spj-4e4172eeb8eb'
 OR r.production_job->>'step' IS DISTINCT FROM 'render' THEN RETURN '{"accepted":false}'::jsonb; END IF;
 SELECT * INTO i FROM public.idea_candidates WHERE id=r.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR i.payload IS DISTINCT FROM p_expected_idea OR i.status NOT IN ('Approved','Promoted')
 OR coalesce(i.payload->>'Studio_Hold_At','')<>'' OR coalesce(i.payload->>'Test_Run_ID','')<>''
 OR i.payload->'Studio_Selected_VO_Receipt'->>'selection_revision' IS DISTINCT FROM 'f2a512e2-3552-4bbd-b2fc-3a7dbc1f0730'
 OR i.payload->'Studio_Selected_VO_Receipt'->>'request_id' IS DISTINCT FROM r.airtable_record_id
 THEN RETURN '{"accepted":false}'::jsonb; END IF;
 SELECT * INTO c FROM public.content_items WHERE id='4312c5a5-9614-4961-837a-3d7a17b6ac56' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(c) IS DISTINCT FROM p_expected_parent OR c.production_request_id IS DISTINCT FROM r.id
 OR c.content_profile_id IS DISTINCT FROM i.content_profile_id OR r.promoted_content_item_id IS DISTINCT FROM c.id
 THEN RETURN '{"accepted":false}'::jsonb; END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id='0ef706df-d6f5-4211-af79-2435162789d2' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected OR o.airtable_record_id IS DISTINCT FROM 'recoeFKi6nCDfhzty'
 OR o.output_number IS DISTINCT FROM 12838 OR o.content_item_id IS DISTINCT FROM c.id OR o.content_profile_id IS DISTINCT FROM c.content_profile_id
 OR o.platform IS DISTINCT FROM 'YouTube' OR o.studio_output_type IS DISTINCT FROM 'Short'
 OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Failed'
 OR o.remotion_job_id IS DISTINCT FROM old_job OR o.publish_status IS DISTINCT FROM 'Not Ready'
 OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Review Sent')
 OR o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS TRUE
 OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
 OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
 OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
 OR coalesce(o.publish_hold_reason,'')<>'' OR coalesce(o.publish_hold_source,'')<>''
 OR o.platform_publish_response IS NOT NULL OR coalesce(o.platform_publish_response_text,'')<>''
 OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(o.publish_asset_url,'')<>''
 OR coalesce(o.final_file_storage_status,'') NOT IN ('','Not Uploaded')
 OR o.render_total_frames IS DISTINCT FROM 1503 OR jsonb_array_length(o.render_clip_list) IS DISTINCT FROM 10
 THEN RETURN '{"accepted":false}'::jsonb; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.production_request_outputs d WHERE d.airtable_record_id='recFAl9WINamWYv6I' 
 AND d.production_request_id=r.id AND d.content_item_id=c.id AND d.platform_output_id=o.id
 AND d.enabled IS TRUE AND d.platform='YouTube' AND d.output_type='Short' AND d.aspect_ratio='9:16')
 THEN RETURN '{"accepted":false}'::jsonb; END IF;
 b:=o.error_messages; previous:=b->'Studio_Selected_Photo_Render_Claim'; identity:=previous->'identity';
 IF previous->>'state' IS DISTINCT FROM 'attached' OR previous->>'schema' IS DISTINCT FROM 'studio.selected-photo.render-claim.1'
 OR previous->>'claim_id' IS DISTINCT FROM old_claim OR previous->>'job_id' IS DISTINCT FROM old_job
 OR previous->>'status_url' IS DISTINCT FROM 'http://127.0.0.1:3333/status/'||old_job
 OR b->>'Remotion_Status_URL' IS DISTINCT FROM previous->>'status_url'
 OR b->>'Remotion_Error_Message' IS DISTINCT FROM 'Download failed 500: http://127.0.0.1:3350/internal/drive-media/1Qu1gA4_EIJ2de6ldrbziwq_vequ8tkkt'
 OR o.selected_assets->'selected_photo_render_identity' IS DISTINCT FROM identity
 OR o.remotion_props->'selected_photo_render_identity' IS DISTINCT FROM identity
 OR identity->'selected_ids' IS DISTINCT FROM i.payload->'Studio_Selected_VO_Receipt'->'selected_ids'
 OR identity IS DISTINCT FROM r.production_job->'selected_photo_identity'||jsonb_build_object('production_job_id',r.production_job->>'job_id','content_profile_id',i.content_profile_id)
 OR o.remotion_props->'studio_selected_photo_admission_v1'->>'claim_id' IS DISTINCT FROM old_claim
 OR o.remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key' IS DISTINCT FROM g
 OR o.remotion_props->'studio_selected_photo_admission_v1'->>'snapshot_sha256' IS DISTINCT FROM '76cc41637dbbdaa12304635439f95292724830969aa72b2d03ba18839628d70c'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Final_File_ID','Studio_Preview_R2_Key','Studio_Selected_Photo_R5_Artifact_Reservation','Studio_R4_Render_Claim_4403','Studio_Scoped_Mix_4324','SM_Factory_Supabase_Approval_Receipt','SM_2618_Creative_QA_Hold','Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID','Review_Decision_At']) k WHERE coalesce(b->>k,'') NOT IN ('','null'))
 OR coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0') OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
 OR lower(coalesce(b->>'Studio_Render_Review_Hold_Active','false')) IN ('true','1')
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=o.id)
 OR EXISTS(SELECT 1 FROM public.studio_r5_final_artifact_reservations WHERE output_id=o.id)
 OR EXISTS(SELECT 1 FROM public.studio_4632_king_tides_retry_audit WHERE output_id=o.id)
 THEN RETURN '{"accepted":false}'::jsonb; END IF;
 proof:=p_receipt->'terminal_proof';
 IF proof->'ok' IS DISTINCT FROM 'true'::jsonb OR proof->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
 OR proof->>'claim_id' IS DISTINCT FROM old_claim OR proof->>'job_id' IS DISTINCT FROM old_job
 OR proof->>'filename' IS DISTINCT FROM regexp_replace(b->>'Render_Server_URL','^.*/','')
 OR proof->>'status' IS DISTINCT FROM 'failed' OR proof->'artifact' IS DISTINCT FROM 'null'::jsonb
 OR p_receipt->>'error' IS DISTINCT FROM b->>'Remotion_Error_Message'
 OR p_receipt->>'failed_drive_sha256' IS DISTINCT FROM 'cda438d4459cdbdf668d9c4c07ace7b4df65b555127292acc835bfece520337f'
 OR jsonb_typeof(p_receipt->'source_sha256') IS DISTINCT FROM 'array'
 OR jsonb_array_length(p_receipt->'source_sha256') IS DISTINCT FROM 10
 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_receipt->'source_sha256') h WHERE h !~ '^[a-f0-9]{64}$')
 OR p_receipt->'source_sha256'->>3 IS DISTINCT FROM p_receipt->>'failed_drive_sha256'
 OR coalesce(p_receipt->>'narration_sha256','') !~ '^[a-f0-9]{64}$'
 OR coalesce(p_receipt->>'music_sha256','') !~ '^[a-f0-9]{64}$'
 OR p_receipt->>'checked_at' IS NULL
 OR (p_receipt->>'checked_at')::timestamptz NOT BETWEEN clock_timestamp()-interval '3 minutes' AND clock_timestamp()+interval '5 seconds'
 THEN RETURN '{"accepted":false}'::jsonb; END IF;
 INSERT INTO public.studio_4632_king_tides_retry_audit(output_id,new_claim_id,previous_output,receipt) VALUES(o.id,p_new_claim_id,to_jsonb(o),p_receipt);
 new_marker:=jsonb_build_object('schema','studio.selected-photo.render-claim.1','claim_id',p_new_claim_id,'identity',identity,'state','claimed','claimed_at',clock_timestamp());
 UPDATE public.platform_outputs SET remotion_job_id=NULL,render_status='Ready for Render',updated_at=clock_timestamp(),
 remotion_props=jsonb_set(o.remotion_props,'{studio_selected_photo_admission_v1,claim_id}',to_jsonb(p_new_claim_id)),
 error_messages=b||jsonb_build_object('Studio_Selected_Photo_Render_Claim',new_marker,'Remotion_Status_URL','','Render_Server_URL','','Remotion_Job_ID','','Remotion_Error_Message','','Final_File_Error_Message','','Render_Status','')
 WHERE id=o.id RETURNING * INTO o;
 RETURN jsonb_build_object('accepted',true,'output_id',o.id,'new_claim_id',p_new_claim_id);
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_king_tides_retry(jsonb,jsonb,jsonb,jsonb,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_king_tides_retry(jsonb,jsonb,jsonb,jsonb,uuid,jsonb) TO service_role;
