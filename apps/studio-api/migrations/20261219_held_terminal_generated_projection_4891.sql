-- #4891: preserve all unrelated columns while verifying expected generated projections.
CREATE OR REPLACE FUNCTION public.studio_4891_retire_held_bad_attempts(p_evidence jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' SET lock_timeout TO '2s' SET statement_timeout TO '10s'
AS $$
DECLARE
 t record; o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 b jsonb; proof jsonb; expected jsonb; settled_count integer:=0; report jsonb:='[]'::jsonb;
BEGIN
 IF jsonb_typeof(p_evidence) IS DISTINCT FROM 'array' OR jsonb_array_length(p_evidence) IS DISTINCT FROM 2 THEN
  RAISE EXCEPTION 'held_rejection_evidence_shape'; END IF;
 -- Deterministic lock order and a single all-or-nothing transaction.
 PERFORM id FROM public.platform_outputs WHERE id IN ('831b5b72-0f32-409e-88d8-f2ec41c6bc1e','f6ee2ac8-e9b0-482f-9efe-3e94c5d8885e') ORDER BY id FOR UPDATE;
 FOR t IN SELECT * FROM (VALUES
 ('831b5b72-0f32-409e-88d8-f2ec41c6bc1e'::uuid,13010,'rechGrfcR9Q8cgnoJ','Instagram',178,'f2b269c2-4583-4a7e-b88f-5b176d561148'::uuid,'job-20261215015905-41b06894-f200e25a1afeed9b321bae7b534a2a92','managed-v1-job-20261215015905-41b06894-f200e25a1afeed9b321bae7b534a2a92-ff6e91db8dd207132e2f26f2427da226.mp4','fd706c1a0b841f3dfb944e7b6e91adfbac4ea2f1e3495b64ccf81d628b149cad',9873004),
 ('f6ee2ac8-e9b0-482f-9efe-3e94c5d8885e'::uuid,13018,'rec2ExXIw4TyU36lv','Facebook',147,'b170b967-6426-4365-b62b-df835ba189a8'::uuid,'job-20261217041904-28868eaf-50cbbaa810adbd62d40aae55d20d6e16','managed-v1-job-20261217041904-28868eaf-50cbbaa810adbd62d40aae55d20d6e16-08b7ed541d03768e2530ba1881ff3860.mp4','1aa0b5eb0afccc5f28a4d206f60c152152b95bcae0e0cb9f5c5d1024059bcb34',9931756)
 ) AS x(oid,num,rid,platform,frames,cid,jid,filename,sha,bytes) ORDER BY oid LOOP
  SELECT * INTO o FROM public.platform_outputs WHERE id=t.oid;
  SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=t.cid FOR UPDATE;
  b:=coalesce(o.error_messages,'{}'::jsonb);
  expected:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','status','completed','claim_id',t.cid,'job_id',t.jid,'filename',t.filename,
     'artifact',jsonb_build_object('sha256',t.sha,'size_bytes',t.bytes));
  proof:=jsonb_build_object('terminal',expected,'encoded_frames',240,'planned_frames',t.frames,'width',1080,'height',1920,'audio_present',true);
  IF NOT (p_evidence @> jsonb_build_array(proof)) THEN RAISE EXCEPTION 'held_rejection_evidence_changed'; END IF;
  IF o.id IS DISTINCT FROM t.oid OR o.output_number IS DISTINCT FROM t.num OR o.airtable_record_id IS DISTINCT FROM t.rid
     OR o.platform IS DISTINCT FROM t.platform OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Rendering'
     OR o.render_total_frames IS DISTINCT FROM t.frames OR o.do_not_publish IS DISTINCT FROM true
     OR o.publish_hold_reason IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.'
     OR o.publish_hold_source IS DISTINCT FROM 'pipeline' OR b->>'Publish_Hold_Reason' IS DISTINCT FROM o.publish_hold_reason
     OR o.auto_publish_enabled IS DISTINCT FROM false OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Review Sent')
     OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL OR o.studio_scheduled_at IS NOT NULL
     OR coalesce(to_jsonb(o)->>'youtube_scheduled_publish_at','')<>'' OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
     OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
     OR coalesce(to_jsonb(o)->>'final_file_storage_status','')<>''
     OR coalesce(to_jsonb(o)->>'platform_publish_response','') NOT IN ('','null','{}')
     OR coalesce(to_jsonb(o)->>'platform_publish_response_text','')<>''
     OR b ? 'Studio_4891_Rejected_Completed_Attempt'
     THEN RAISE EXCEPTION 'held_rejection_output_fenced'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['Final_File_ID','Studio_Preview_R2_Key','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324','Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner','Factory_Review_Handoff_Safety_Hold_At','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID']) k WHERE coalesce(b->>k,'') NOT IN ('','null'))
     OR coalesce(b->>'Studio_Render_Review_Hold_Active','false')='true'
     OR coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0')
     OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
     THEN RAISE EXCEPTION 'held_rejection_provider_fenced'; END IF;
  IF c.claim_id IS DISTINCT FROM t.cid OR c.output_id IS DISTINCT FROM o.id OR c.state IS DISTINCT FROM 'attached'
     OR c.job_id IS DISTINCT FROM t.jid OR o.remotion_job_id IS DISTINCT FROM t.jid
     OR c.payload IS DISTINCT FROM o.remotion_props OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(o))
     OR c.artifact_reservation IS NOT NULL OR c.qa_receipt IS NOT NULL OR c.terminal_proof IS NOT NULL
     OR c.status_url IS DISTINCT FROM 'http://127.0.0.1:3333/status/'||t.jid
     OR c.render_url IS DISTINCT FROM 'http://127.0.0.1:3333/out/'||t.filename
     OR b->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM t.cid::text
     OR b->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'attached'
     OR b->'Studio_R4_Render_Claim_4403'->>'job_id' IS DISTINCT FROM t.jid
     OR b->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url OR b->>'Render_Server_URL' IS DISTINCT FROM c.render_url
     OR (SELECT count(*) FROM public.studio_render_claims_4403 q WHERE q.output_id=o.id AND q.state IN ('attached','claimed'))<>1
     THEN RAISE EXCEPTION 'held_rejection_claim_changed'; END IF;
  -- A completed provider attempt is not an accepted creative. Preserve exact
  -- completion and original immutable payload in the ledger, reject delivery.
  UPDATE public.studio_render_claims_4403 SET state='settled',terminal_proof=expected,settled_at=clock_timestamp() WHERE claim_id=t.cid;
  UPDATE public.platform_outputs SET error_messages=b||jsonb_build_object('Studio_R4_Render_Claim_4403',(b->'Studio_R4_Render_Claim_4403')||'{"state":"settled"}'::jsonb) WHERE id=o.id;
  b:=b-ARRAY['Studio_R4_Render_Claim_4403','Remotion_Status_URL','Render_Server_URL','Remotion_Job_ID','Studio_Media_Contract_Receipt_JSON'];
  b:=b||jsonb_build_object('Render_Status','Failed','Remotion_Error_Message','Rejected completed artifact: encoded frame count differs from frozen plan; publishing hold retained.',
   'Studio_4891_Rejected_Completed_Attempt',proof||jsonb_build_object('disposition','rejected_encoded_frame_mismatch','publishing_authorized',false,'new_render_authorized',false,'recorded_at',clock_timestamp(),'original_marker',o.error_messages->'Studio_R4_Render_Claim_4403'));
  UPDATE public.platform_outputs SET remotion_job_id=NULL,remotion_props=NULL,render_status='Failed',error_messages=b,updated_at=clock_timestamp() WHERE id=o.id;
  IF NOT EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=o.id AND p.do_not_publish IS TRUE AND p.publish_hold_reason=o.publish_hold_reason AND p.publish_hold_source=o.publish_hold_source AND p.render_status='Failed' AND p.remotion_job_id IS NULL AND p.error_messages->'Studio_4891_Rejected_Completed_Attempt'->>'disposition'='rejected_encoded_frame_mismatch'
   AND p.remotion_props_text IS NULL AND p.home_failure_candidate IS TRUE
   AND (to_jsonb(p)-ARRAY['remotion_job_id','remotion_props','render_status','error_messages','updated_at','remotion_props_text','home_failure_candidate'])=(to_jsonb(o)-ARRAY['remotion_job_id','remotion_props','render_status','error_messages','updated_at','remotion_props_text','home_failure_candidate']))
   THEN RAISE EXCEPTION 'held_rejection_readback_unverified'; END IF;
  settled_count:=settled_count+1;
  report:=report||jsonb_build_array(jsonb_build_object('output',t.num,'claim',t.cid,'provider_status','completed','disposition','rejected_encoded_frame_mismatch','hold_preserved',true));
 END LOOP;
 IF settled_count<>2 THEN RAISE EXCEPTION 'held_rejection_count'; END IF;
 RETURN jsonb_build_object('accepted',true,'settled',report);
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_retire_held_bad_attempts(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_retire_held_bad_attempts(jsonb) TO service_role;
