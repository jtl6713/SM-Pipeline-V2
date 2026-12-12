-- #4403: recovery fanout publish holds must not refuse Remotion claim/share.
-- "Recovery fanout requires separate safety verification before publishing."
-- is publish-only; render may proceed while the hold remains for publish gates.

CREATE OR REPLACE FUNCTION public.studio_4403_rearm_failed_render(p_output_id uuid, p_old_claim_id uuid, p_new_claim_id uuid, p_expected_output jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 n public.studio_render_claims_4403%ROWTYPE; b jsonb; m jsonb; k text;
BEGIN
 IF p_new_claim_id IS NULL OR p_old_claim_id IS NULL OR p_new_claim_id=p_old_claim_id
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_input_invalid'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_output_changed'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_old_claim_id AND output_id=p_output_id FOR UPDATE;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.retry_of IS NOT NULL
 OR c.settled_at>clock_timestamp()-interval '10 minutes'
 OR c.terminal_proof->>'status' IS DISTINCT FROM 'failed'
 OR c.terminal_proof->'artifact' IS DISTINCT FROM 'null'::jsonb
 OR c.terminal_proof->>'recovery_class' IS DISTINCT FROM 'transient_child_exit_retry_exhausted'
 OR c.artifact_reservation IS NOT NULL OR c.qa_checked_at IS NULL
 OR c.qa_receipt->>'status' IS DISTINCT FROM 'failure_observed'
 OR c.qa_receipt->>'reason' IS DISTINCT FROM 'renderer_terminal_failed'
 OR c.qa_receipt->>'claim_id' IS DISTINCT FROM c.claim_id::text
 OR c.qa_receipt->>'job_id' IS DISTINCT FROM c.job_id
 OR c.qa_receipt->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 OR c.qa_receipt->'creative_approval' IS DISTINCT FROM 'false'::jsonb
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 x WHERE x.output_id=p_output_id
    AND x.source_snapshot=c.source_snapshot AND x.retry_of IS NOT NULL)
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_evidence_or_budget_unverified'); END IF;
 b:=coalesce(o.error_messages,'{}'::jsonb); m:=b->'Studio_R4_Render_Claim_4403';
 IF m->>'claim_id' IS DISTINCT FROM c.claim_id::text OR m->>'state' IS DISTINCT FROM 'settled'
 OR m->>'job_id' IS DISTINCT FROM c.job_id OR m->>'status_url' IS DISTINCT FROM c.status_url
 OR o.remotion_job_id IS DISTINCT FROM c.job_id OR o.remotion_props IS DISTINCT FROM c.payload
 OR b->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url OR b->>'Render_Server_URL' IS DISTINCT FROM c.render_url
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(o))
 OR o.render_status IS DISTINCT FROM 'Failed' OR o.output_status IS DISTINCT FROM 'In Production'
 OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Changes Requested')
 OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR o.studio_scheduled_at IS NOT NULL OR o.published_at IS NOT NULL
 OR o.auto_publish_enabled IS TRUE
 OR (o.do_not_publish IS TRUE AND coalesce(o.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
 OR (coalesce(o.publish_hold_reason,'')<>'' AND coalesce(o.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
 OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
 OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
 OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
 OR coalesce(o.final_file_storage_status,'') NOT IN ('','Not Uploaded')
 OR coalesce(b->>'Studio_Render_Review_Hold_Active','false')='true'
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_output_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner',
 'Final_File_ID','Studio_Preview_R2_Key','Platform_Post_ID','Platform_Media_ID','Publish_Started_At',
 'Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID',
 'Scheduled_Post_Date','YouTube_Scheduled_Publish_At'] LOOP
 IF coalesce(b->>k,'') NOT IN ('','null') THEN RETURN jsonb_build_object('accepted',false,'reason','retry_provider_or_hold_fence'); END IF;
 END LOOP;
 IF coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0')
 OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_provider_activity'); END IF;
 INSERT INTO public.studio_render_claims_4403(claim_id,retry_of,output_id,group_key,source_snapshot,payload)
 VALUES(p_new_claim_id,c.claim_id,o.id,c.group_key,c.source_snapshot,c.payload)
 ON CONFLICT DO NOTHING RETURNING * INTO n;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','retry_claim_contended'); END IF;
 UPDATE public.platform_outputs SET remotion_job_id=NULL,render_status='Ready for Render',updated_at=clock_timestamp(),
 error_messages=b||jsonb_build_object('Remotion_Status_URL','','Render_Server_URL','','Remotion_Job_ID','',
 'Remotion_Error_Message','','Final_File_Error_Message','','Render_Status','',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',n.claim_id,'state','claimed'))
 WHERE id=o.id RETURNING * INTO o;
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(n),'output',to_jsonb(o));
END $function$
;

CREATE OR REPLACE FUNCTION public.studio_4403_render_claim(p_output_id uuid, p_claim_id uuid, p_expected_output jsonb, p_group_key text, p_payload jsonb, p_phase text, p_job_id text DEFAULT NULL::text, p_status_url text DEFAULT NULL::text, p_render_url text DEFAULT NULL::text, p_terminal_proof jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 bag jsonb; proof_state text; source jsonb; k text;
BEGIN
 IF p_output_id IS NULL OR p_claim_id IS NULL
 OR p_phase IS NULL OR p_phase NOT IN ('claim','attach','settle')
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
 OR octet_length(p_payload::text)>1048576
 OR (p_group_key IS NOT NULL AND (char_length(p_group_key)<1 OR char_length(p_group_key)>256))
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_claim_input'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output THEN
   RETURN jsonb_build_object('accepted',false,'reason','output_changed'); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_output_bag'); END IF;
 source:=public.studio_4403_render_source(to_jsonb(o));
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id FOR UPDATE;
 IF FOUND AND (c.output_id IS DISTINCT FROM p_output_id OR c.group_key IS DISTINCT FROM p_group_key
   OR c.payload IS DISTINCT FROM p_payload) THEN
   RETURN jsonb_build_object('accepted',false,'reason','claim_identity_conflict'); END IF;

 IF p_phase='claim' THEN
   IF coalesce(o.remotion_job_id,'')<>'' OR coalesce(bag->>'Remotion_Status_URL','')<>''
   OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(bag->>'Final_File_ID','')<>''
   OR o.render_status IS NULL OR o.render_status NOT IN ('Ready for Render','Waiting in Render Queue')
   OR o.output_status IS DISTINCT FROM 'In Production'
   OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
   OR o.published_at IS NOT NULL
   OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
   OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
   OR (coalesce(o.publish_hold_reason,'')<>'' AND coalesce(o.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
   OR (o.do_not_publish IS TRUE AND coalesce(o.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
   OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
   OR coalesce(bag->>'Studio_Review_Hold_ID','')<>'' OR coalesce(bag->>'Studio_Review_Hold_Owner','')<>''
   OR coalesce(bag->>'Studio_Render_Review_Hold_Owner','')<>'' OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
   OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
   OR coalesce(bag->>'Studio_Selected_Photo_Render_Claim','') NOT IN ('','null')
   OR coalesce(bag->>'Studio_Scoped_Mix_4324','') NOT IN ('','null')
   OR coalesce(bag->>'Studio_Render_Review_Hold_ID','')<>''
   OR coalesce(p_payload->>'filename','')='' OR p_payload->>'filename' IS DISTINCT FROM o.output_filename
   THEN RETURN jsonb_build_object('accepted',false,'reason','output_not_eligible'); END IF;
   FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
    'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID'] LOOP
     IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
     IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   -- Callers use the established shared-render grouping. Bind every supplied
   -- group to its canonical content parent; a claim must not fence another parent.
   IF p_group_key IS NOT NULL AND (o.content_item_id IS NULL OR p_group_key NOT LIKE o.content_item_id::text||'|%') THEN
     RETURN jsonb_build_object('accepted',false,'reason','group_identity_conflict'); END IF;
   IF c.claim_id IS NOT NULL THEN
     IF c.state='claimed' AND c.source_snapshot=source
       AND bag->'Studio_R4_Render_Claim_4403'->>'claim_id'=p_claim_id::text
       AND bag->'Studio_R4_Render_Claim_4403'->>'state'='claimed' THEN
       RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true);
     END IF;
     RETURN jsonb_build_object('accepted',false,'reason','claim_not_launchable');
   END IF;
   INSERT INTO public.studio_render_claims_4403(claim_id,output_id,group_key,source_snapshot,payload)
   VALUES(p_claim_id,p_output_id,p_group_key,source,p_payload) ON CONFLICT DO NOTHING RETURNING * INTO c;
   IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_contended'); END IF;
   UPDATE public.platform_outputs SET updated_at=clock_timestamp(),
     error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
       'claim_id',p_claim_id,'state','claimed')) WHERE id=p_output_id;
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
 END IF;
 IF c.claim_id IS NULL THEN RETURN jsonb_build_object('accepted',false,'reason','claim_missing'); END IF;
 IF p_phase='attach' THEN
   IF coalesce(p_job_id,'') !~ '^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$'
   OR p_status_url IS DISTINCT FROM 'http://127.0.0.1:3333/status/'||p_job_id
   OR coalesce(p_render_url,'') !~ ('^http://127[.]0[.]0[.]1:3333/out/managed-v1-'||p_job_id||'-[a-f0-9]{32}[.]mp4$')
   THEN RETURN jsonb_build_object('accepted',false,'reason','provider_receipt_invalid'); END IF;
   IF c.state='attached' AND c.job_id=p_job_id AND c.status_url=p_status_url AND c.render_url=p_render_url
    AND o.remotion_job_id=p_job_id AND bag->>'Remotion_Status_URL'=p_status_url
    AND bag->'Studio_R4_Render_Claim_4403'->>'claim_id'=p_claim_id::text AND o.remotion_props=p_payload THEN
      RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true);
   END IF;
   IF c.state<>'claimed' OR c.source_snapshot IS DISTINCT FROM source
   OR bag->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM p_claim_id::text
   OR bag->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'claimed'
   OR coalesce(o.remotion_job_id,'')<>'' OR coalesce(bag->>'Remotion_Status_URL','')<>''
   OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
   OR o.render_status IS NULL OR o.render_status NOT IN ('Ready for Render','Waiting in Render Queue')
   OR o.output_status IS DISTINCT FROM 'In Production'
   OR o.published_at IS NOT NULL
   OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
   OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
   OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
   OR (coalesce(o.publish_hold_reason,'')<>'' AND coalesce(o.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
   OR (o.do_not_publish IS TRUE AND coalesce(o.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
   OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
   OR coalesce(bag->>'Studio_Review_Hold_ID','')<>'' OR coalesce(bag->>'Studio_Review_Hold_Owner','')<>''
   OR coalesce(bag->>'Studio_Render_Review_Hold_Owner','')<>'' OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
   OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
   THEN RETURN jsonb_build_object('accepted',false,'reason','claim_source_changed'); END IF;
   FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
    'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID'] LOOP
     IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
     IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   UPDATE public.studio_render_claims_4403 SET state='attached',job_id=p_job_id,status_url=p_status_url,
    render_url=p_render_url,attached_at=clock_timestamp() WHERE claim_id=p_claim_id RETURNING * INTO c;
   UPDATE public.platform_outputs SET remotion_job_id=p_job_id,render_status='Rendering',
    remotion_props=p_payload,updated_at=clock_timestamp(),
    error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
     'claim_id',p_claim_id,'state','attached','job_id',p_job_id,'status_url',p_status_url),
     'Remotion_Status_URL',p_status_url,'Render_Server_URL',p_render_url,'Remotion_Error_Message','','Final_File_Error_Message','',
     'Studio_Media_Contract_Receipt_JSON','','Render_Status','','Remotion_Job_ID','')
    WHERE id=p_output_id;
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
 END IF;

 -- Settle only with the exact keyed provider terminal proof and canonical
 -- terminal writeback. Caller must have authenticated the journal before RPC.
 -- Do not turn a missing process or elapsed time into a terminal proof.
 proof_state:=p_terminal_proof->>'status';
 IF jsonb_typeof(p_terminal_proof) IS DISTINCT FROM 'object'
 OR p_terminal_proof->'ok' IS DISTINCT FROM 'true'::jsonb
 OR p_terminal_proof->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
 OR p_terminal_proof->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR p_terminal_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_job_id IS DISTINCT FROM c.job_id OR p_status_url IS DISTINCT FROM c.status_url
 OR p_render_url IS DISTINCT FROM c.render_url
 OR proof_state IS NULL OR proof_state NOT IN ('completed','failed')
 OR p_terminal_proof->>'filename' IS DISTINCT FROM split_part(c.render_url,'/',5)
 OR (proof_state='failed' AND p_terminal_proof->'artifact' IS DISTINCT FROM 'null'::jsonb)
 THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_proof_invalid'); END IF;
 IF c.state='settled' AND c.terminal_proof=p_terminal_proof THEN
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true); END IF;
 IF c.state<>'attached' OR o.remotion_job_id IS DISTINCT FROM c.job_id
 OR bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url
 OR (proof_state='completed' AND (o.render_status IS DISTINCT FROM 'Rendered'
    OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
    OR coalesce(p_terminal_proof->'artifact'->>'sha256','') !~ '^[a-f0-9]{64}$'
    OR CASE WHEN jsonb_typeof(p_terminal_proof->'artifact'->'size_bytes')='number'
        THEN (p_terminal_proof->'artifact'->>'size_bytes')::numeric NOT BETWEEN 1001 AND 1073741824
          OR (p_terminal_proof->'artifact'->>'size_bytes')::numeric <> trunc((p_terminal_proof->'artifact'->>'size_bytes')::numeric)
        ELSE true END))
 OR (proof_state='failed' AND o.render_status IS DISTINCT FROM 'Failed')
 THEN RETURN jsonb_build_object('accepted',false,'reason','canonical_terminal_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=clock_timestamp(),terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET updated_at=clock_timestamp(),
 error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
  'claim_id',p_claim_id,'state','settled','job_id',p_job_id,'status_url',p_status_url)) WHERE id=p_output_id;
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
END $function$
;

CREATE OR REPLACE FUNCTION public.studio_4403_render_harvest(p_output_id uuid, p_claim_id uuid, p_expected_output jsonb, p_phase text, p_terminal_proof jsonb DEFAULT NULL::jsonb, p_reservation jsonb DEFAULT NULL::jsonb, p_media_proof jsonb DEFAULT NULL::jsonb, p_preview_key text DEFAULT NULL::text, p_preview_url text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 bag jsonb; artifact jsonb; k text; file_id text; drive_url text; completed_at timestamptz;
BEGIN
 IF p_output_id IS NULL OR p_claim_id IS NULL OR p_phase IS NULL
 OR p_phase NOT IN ('verify','reserve','finalize','fail')
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_harvest_input'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output THEN
 RETURN jsonb_build_object('accepted',false,'reason','output_changed'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id AND output_id=p_output_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_missing'); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF c.state IS DISTINCT FROM 'attached' OR o.remotion_job_id IS DISTINCT FROM c.job_id
 OR o.remotion_props IS DISTINCT FROM c.payload
 OR bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url
 OR bag->>'Render_Server_URL' IS DISTINCT FROM c.render_url
 OR bag->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR bag->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'attached'
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(o))
 OR o.render_status IS DISTINCT FROM 'Rendering' OR o.output_status IS DISTINCT FROM 'In Production'
 OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
   OR o.published_at IS NOT NULL
 OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
 OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
 OR (coalesce(o.publish_hold_reason,'')<>'' AND coalesce(o.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
   OR (o.do_not_publish IS TRUE AND coalesce(o.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
 OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
 OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
 OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
 OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(bag->>'Final_File_ID','')<>''
 THEN RETURN jsonb_build_object('accepted',false,'reason','canonical_harvest_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
 'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Render_Review_Hold_Owner','Studio_Review_Hold_Owner'] LOOP
 IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_or_hold_fence'); END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
 IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
 END LOOP;
 IF p_phase='verify' THEN RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o)); END IF;
 IF jsonb_typeof(p_terminal_proof) IS DISTINCT FROM 'object'
 OR p_terminal_proof->'ok' IS DISTINCT FROM 'true'::jsonb
 OR p_terminal_proof->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
 OR p_terminal_proof->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR p_terminal_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_terminal_proof->>'filename' IS DISTINCT FROM split_part(c.render_url,'/',5)
 THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_proof_invalid'); END IF;
 completed_at:=clock_timestamp();
 IF p_phase='fail' THEN
 IF p_terminal_proof->>'status' IS DISTINCT FROM 'failed'
 OR p_terminal_proof->'artifact' IS DISTINCT FROM 'null'::jsonb
 OR c.artifact_reservation IS NOT NULL THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_failure_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=completed_at,terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET render_status='Failed',updated_at=completed_at,
 error_messages=bag||jsonb_build_object('Render_Status','','Remotion_Error_Message','Keyed renderer reported a verified terminal failure',
 'Final_File_Error_Message','Render failed before artifact upload',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',p_claim_id,'state','settled','job_id',c.job_id,'status_url',c.status_url))
 WHERE id=p_output_id RETURNING * INTO o;
 ELSE
 artifact:=p_terminal_proof->'artifact';
 IF p_terminal_proof->>'status' IS DISTINCT FROM 'completed' OR jsonb_typeof(artifact) IS DISTINCT FROM 'object'
 OR coalesce(artifact->>'sha256','') !~ '^[a-f0-9]{64}$'
 OR (CASE WHEN jsonb_typeof(artifact->'size_bytes')='number'
   THEN (artifact->>'size_bytes')::numeric NOT BETWEEN 1001 AND 1073741824
      OR (artifact->>'size_bytes')::numeric<>trunc((artifact->>'size_bytes')::numeric)
   ELSE true END)
 OR jsonb_typeof(p_reservation) IS DISTINCT FROM 'object'
 OR p_reservation->>'sha256' IS DISTINCT FROM artifact->>'sha256'
 OR p_reservation->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR p_reservation->>'filename' IS DISTINCT FROM o.output_filename
 OR coalesce(p_reservation->>'folder_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
 OR coalesce(p_reservation->>'drive_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_reservation_invalid'); END IF;
 IF c.artifact_reservation IS NOT NULL AND c.artifact_reservation IS DISTINCT FROM p_reservation
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_reservation_conflict'); END IF;
 IF p_phase='reserve' THEN
 UPDATE public.studio_render_claims_4403 SET artifact_reservation=p_reservation WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET final_file_storage_status='Uploading',updated_at=completed_at,
 error_messages=bag||jsonb_build_object('Final_File_Storage_Status','Uploading')
 WHERE id=p_output_id RETURNING * INTO o;
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o)); END IF;
 file_id:=p_reservation->>'drive_id';
 IF c.artifact_reservation IS DISTINCT FROM p_reservation OR o.final_file_storage_status IS DISTINCT FROM 'Uploading'
 OR jsonb_typeof(p_media_proof) IS DISTINCT FROM 'object' OR octet_length(p_media_proof::text)>65536
 OR p_media_proof->>'version' IS DISTINCT FROM '1' OR p_media_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_media_proof->>'drive_file_id' IS DISTINCT FROM file_id OR p_media_proof->>'preview_url' IS DISTINCT FROM p_preview_url
 OR p_media_proof->>'sha256' IS DISTINCT FROM artifact->>'sha256' OR p_media_proof->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR jsonb_typeof(p_media_proof->'contract') IS DISTINCT FROM 'object' OR jsonb_typeof(p_media_proof->'encoded') IS DISTINCT FROM 'object'
 OR p_media_proof->'renderer_terminal_proof' IS DISTINCT FROM p_terminal_proof
 OR p_media_proof->'r2_preview_proof'->>'schema' IS DISTINCT FROM 'studio.r2-render-preview.1'
 OR p_media_proof->'r2_preview_proof'->>'key' IS DISTINCT FROM p_preview_key
 OR p_media_proof->'r2_preview_proof'->>'sha256' IS DISTINCT FROM artifact->>'sha256'
 OR p_media_proof->'r2_preview_proof'->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR coalesce(p_preview_key,'') !~ '^studio/previews/rec[A-Za-z0-9]{14}/jobs/job-[A-Za-z0-9-]+[.]mp4$'
 OR p_preview_key IS DISTINCT FROM 'studio/previews/'||(to_jsonb(o)->>'airtable_record_id')||'/jobs/'||c.job_id||'.mp4'
 OR coalesce(p_preview_url,'') !~ '^https://'
 OR right(p_preview_url,char_length(p_preview_key)+1) IS DISTINCT FROM '/'||p_preview_key
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_finalization_unverified'); END IF;
 drive_url:='https://drive.google.com/file/d/'||file_id||'/view';
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=completed_at,terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET final_file_url=drive_url,studio_preview_url=p_preview_url,
 final_file_storage_status='Uploaded',render_status='Rendered',output_status='Ready for Review',
 review_status=CASE WHEN lower(coalesce(o.review_status,''))='changes requested' THEN 'Review Sent' ELSE o.review_status END,
 updated_at=completed_at,error_messages=bag||jsonb_build_object(
 'Final_File_Error_Message','','Remotion_Error_Message','','Final_File_ID',file_id,
 'Output_URL',drive_url,'Studio_Preview_R2_Key',p_preview_key,'Studio_Preview_Updated_At',completed_at,
 'Studio_Media_Contract_Receipt_JSON',p_media_proof::text,'Final_File_URL','','Studio_Preview_URL','',
 'Render_Status','','Output_Status','','Review_Status','','Final_File_Storage_Status','Uploaded',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',p_claim_id,'state','settled','job_id',c.job_id,'status_url',c.status_url))
 WHERE id=p_output_id RETURNING * INTO o;
 END IF;
 
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o));
END $function$
;

CREATE OR REPLACE FUNCTION public.studio_4403_share_render(p_source_id uuid, p_target_id uuid, p_expected_source jsonb, p_expected_target jsonb, p_group_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
DECLARE src public.platform_outputs%ROWTYPE; dst public.platform_outputs%ROWTYPE;
 c public.studio_render_claims_4403%ROWTYPE; sb jsonb; db jsonb; marker jsonb; media jsonb; k text;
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
 IF dst.output_status IS DISTINCT FROM 'In Production'
 OR coalesce(dst.render_status,'') NOT IN ('','Ready for Render','Waiting in Render Queue')
 OR coalesce(dst.review_status,'') NOT IN ('','Pending Review','Changes Requested')
 OR coalesce(dst.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR dst.studio_scheduled_at IS NOT NULL OR dst.published_at IS NOT NULL
 OR dst.auto_publish_enabled IS TRUE
 OR (dst.do_not_publish IS TRUE AND coalesce(dst.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
 OR (coalesce(dst.publish_hold_reason,'')<>'' AND coalesce(dst.publish_hold_reason,'') IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.')
 OR coalesce(dst.platform_post_url,'')<>'' OR coalesce(dst.test_run_id,'')<>''
 OR coalesce(to_jsonb(dst)->>'publish_asset_url','')<>''
 OR coalesce(dst.remotion_job_id,'')<>'' OR coalesce(dst.final_file_url,'')<>'' OR coalesce(dst.studio_preview_url,'')<>''
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=dst.id AND state IN ('claimed','attached'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_target_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['Studio_R4_Render_Claim_4403','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner',
 'Remotion_Status_URL','Final_File_ID','Studio_Preview_R2_Key','Platform_Post_ID','Platform_Media_ID',
 'Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At',
 'YouTube_Video_ID','YouTube_Upload_ID','Scheduled_Post_Date','YouTube_Scheduled_Publish_At'] LOOP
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
 remotion_props=NULL,updated_at=clock_timestamp(),error_messages=db||jsonb_build_object(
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
