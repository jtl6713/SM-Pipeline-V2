-- #4874: let the selected-photo R4 launch render an output under the recovery fanout hold.
-- 20261212_r4_claim_allow_recovery_fanout_hold.sql did this for ordinary renders;
-- the selected-photo launch was missed, so recovered videos could never render.
-- The hold stays on for publishing. Every other hold and fence is unchanged.
-- No row updates. Rollback: rerun this function from 20261207_selected_photo_submission_stamp_4090.sql.
BEGIN;
DO $guard$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='studio_4090_selected_photo_r4_launch')
  IS DISTINCT FROM '22e6cae206a8d76c06155f58c03b56a6' THEN RAISE EXCEPTION '4874 selected-photo launch definition changed; review before replacing'; END IF;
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
 -- The recovery fanout hold blocks publishing only. Every other hold refuses,
 -- and IS NOT TRUE keeps an incomplete (NULL) hold record refused as well.
 OR ((coalesce(outrow.publish_hold_reason,'')<>'' OR outrow.do_not_publish IS TRUE) AND (
     outrow.do_not_publish IS TRUE AND outrow.auto_publish_enabled IS FALSE
     AND outrow.publish_hold_source='pipeline'
     AND outrow.publish_hold_reason='Recovery fanout requires separate safety verification before publishing.'
 ) IS NOT TRUE) THEN RETURN; END IF;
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
DO $verify$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='studio_4090_selected_photo_r4_launch')
  IS DISTINCT FROM '9c6d0e7aeae453b252490f648450b92e' THEN RAISE EXCEPTION '4874 selected-photo launch replacement unverified'; END IF;
 IF has_function_privilege('anon','public.studio_4090_selected_photo_r4_launch(uuid,jsonb,jsonb,jsonb,jsonb,uuid,text,jsonb,text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_r4_launch(uuid,jsonb,jsonb,jsonb,jsonb,uuid,text,jsonb,text,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_r4_launch(uuid,jsonb,jsonb,jsonb,jsonb,uuid,text,jsonb,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION '4874 selected-photo launch grants changed'; END IF;
END $verify$;
COMMIT;
