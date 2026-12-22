-- #4874 guarded duration: recognize only the verified immutable negative QA for 13010.
-- This replaces the dormant reservation function; no business row is changed.
-- Correct a completed-but-rejected duration artifact, never reinterpret it as
-- a failed provider job. One new canonical claim; no renderer/publisher calls.
-- The original rejection (including new_render_authorized=false) is immutable.
CREATE OR REPLACE FUNCTION public.studio_4874_reserve_duration_correction(
 p_output_id uuid,p_old_claim_id uuid,p_new_claim_id uuid,p_expected_updated_at timestamptz,
 p_renderer_commit text,p_verified_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' SET statement_timeout='10s'
AS $fn$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 n public.studio_render_claims_4403%ROWTYPE; b jsonb; r jsonb; marker jsonb; typed jsonb; k text;
 expected_frames integer; expected_number integer; expected_record text;
BEGIN
 -- Exact first cohort only, drawn from the immutable #4891 rejection receipt.
 -- The protected caller must verify the installed renderer identity, short
 -- clip contract and drain/governor health immediately before this RPC.
 IF p_output_id='831b5b72-0f32-409e-88d8-f2ec41c6bc1e'::uuid AND p_old_claim_id='f2b269c2-4583-4a7e-b88f-5b176d561148'::uuid THEN
   expected_frames:=178; expected_number:=13010; expected_record:='rechGrfcR9Q8cgnoJ';
 ELSIF p_output_id='f6ee2ac8-e9b0-482f-9efe-3e94c5d8885e'::uuid AND p_old_claim_id='b170b967-6426-4365-b62b-df835ba189a8'::uuid THEN
   expected_frames:=147; expected_number:=13018; expected_record:='rec2ExXIw4TyU36lv';
 ELSE RETURN jsonb_build_object('accepted',false,'reason','scope_denied'); END IF;
 IF p_new_claim_id IS NULL OR p_new_claim_id=p_old_claim_id OR p_expected_updated_at IS NULL
 OR p_renderer_commit IS DISTINCT FROM '755f3e3934e5b594562b51319e1cb0529a8c68df'
 OR p_verified_at IS NULL OR p_verified_at>clock_timestamp() OR p_verified_at<clock_timestamp()-interval '5 minutes'
 THEN RETURN jsonb_build_object('accepted',false,'reason','correction_evidence_unverified'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR o.updated_at IS DISTINCT FROM p_expected_updated_at OR o.output_number IS DISTINCT FROM expected_number
 OR o.airtable_record_id IS DISTINCT FROM expected_record THEN RETURN jsonb_build_object('accepted',false,'reason','output_changed'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_old_claim_id AND output_id=p_output_id FOR UPDATE;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.retry_of IS NOT NULL
 OR c.terminal_proof->>'status' IS DISTINCT FROM 'completed' OR c.artifact_reservation IS NOT NULL
 -- #13010 has an independently recorded, immutable negative technical QA
 -- receipt after the rejected terminal artifact. Never erase it or accept
 -- positive QA. Match its exact reviewed identity and disposition; new
 -- render must receive its own independent QA and the output remains held.
 OR (expected_number=13010 AND (
   c.qa_checked_at IS DISTINCT FROM '2026-12-19T06:22:53.200188+00:00'::timestamptz
   OR c.qa_receipt->>'schema' IS DISTINCT FROM 'studio.render-qa.1'
   OR c.qa_receipt->>'status' IS DISTINCT FROM 'needs_review'
   OR c.qa_receipt->>'reason' IS DISTINCT FROM 'terminal_receipt_conflict'
   OR c.qa_receipt->>'claim_id' IS DISTINCT FROM c.claim_id::text
   OR c.qa_receipt->>'job_id' IS DISTINCT FROM c.job_id
   OR c.qa_receipt->>'output_id' IS DISTINCT FROM c.output_id::text
   OR c.qa_receipt->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
   OR c.qa_receipt->'creative_approval' IS DISTINCT FROM 'false'::jsonb
   OR c.qa_receipt->'preview_bytes_verified' IS DISTINCT FROM 'false'::jsonb
 ))
 OR (expected_number<>13010 AND (c.qa_receipt IS NOT NULL OR c.qa_checked_at IS NOT NULL))
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(o))
 OR c.payload->>'compositionId' IS DISTINCT FROM 'ChicagoShiningPhotoSequence'
 OR c.payload->>'durationInFrames' IS DISTINCT FROM expected_frames::text
 OR coalesce(c.payload->>'filename','')='' OR c.payload->>'filename' IS DISTINCT FROM to_jsonb(o)->>'output_filename'
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 x WHERE x.output_id=p_output_id AND (x.state IN ('claimed','attached') OR x.retry_of=p_old_claim_id))
 THEN RETURN jsonb_build_object('accepted',false,'reason','original_claim_or_source_unverified'); END IF;
 b:=coalesce(o.error_messages,'{}'::jsonb); r:=b->'Studio_4891_Rejected_Completed_Attempt'; typed:=to_jsonb(o);
 IF r->>'disposition' IS DISTINCT FROM 'rejected_encoded_frame_mismatch'
 OR r->'new_render_authorized' IS DISTINCT FROM 'false'::jsonb OR r->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 OR r->'terminal' IS DISTINCT FROM c.terminal_proof OR r->>'encoded_frames' IS DISTINCT FROM '240'
 OR r->>'planned_frames' IS DISTINCT FROM expected_frames::text
 OR r->'original_marker'->>'claim_id' IS DISTINCT FROM c.claim_id::text
 OR r->'original_marker'->>'job_id' IS DISTINCT FROM c.job_id
 OR o.render_total_frames IS DISTINCT FROM expected_frames
 OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Failed'
 OR o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false
 OR o.publish_hold_source IS DISTINCT FROM 'pipeline'
 OR o.publish_hold_reason IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.'
 OR b->>'Publish_Hold_Reason' IS DISTINCT FROM o.publish_hold_reason
 OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Review Sent')
 OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR o.production_approved_at IS NOT NULL OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL
 OR o.published_at IS NOT NULL OR coalesce(o.test_run_id,'')<>'' OR o.remotion_job_id IS NOT NULL OR o.remotion_props IS NOT NULL
 OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
 OR coalesce(typed->>'platform_publish_response','') NOT IN ('','null','{}') OR coalesce(typed->>'platform_publish_response_text','')<>''
 OR b ? 'Studio_4874_Duration_Correction'
 THEN RETURN jsonb_build_object('accepted',false,'reason','rejection_or_hold_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['platform_post_id','platform_post_url','publish_asset_url','youtube_scheduled_publish_at','publish_next_retry_at','publish_locked_by','publish_locked_at','published_at'] LOOP
   IF coalesce(typed->>k,'') NOT IN ('','null') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_or_schedule_fenced'); END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['Final_File_ID','Studio_Preview_R2_Key','Studio_R4_Render_Claim_4403','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner','Factory_Review_Handoff_Safety_Hold_At',
 'Platform_Post_ID','Platform_Post_URL','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At',
 'Publish_Locked_At','Publish_Locked_By','YouTube_Video_ID','YouTube_Upload_ID','IG_Story_Container_ID','FB_Slideshow_Meta_Video_ID','TikTok_Publish_ID',
 'Scheduled_Post_Date','YouTube_Scheduled_Publish_At','SM_Factory_Supabase_Approval_Receipt','Remotion_Status_URL','Render_Server_URL'] LOOP
   IF coalesce(b->>k,'') NOT IN ('','null') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_or_other_owner_fenced'); END IF;
 END LOOP;
 IF coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0') OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
 OR coalesce(b->>'Studio_Render_Review_Hold_Active','false') NOT IN ('','false','0')
 THEN RETURN jsonb_build_object('accepted',false,'reason','provider_or_other_owner_fenced'); END IF;
 -- Claim ledger's existing output/group and retry_of unique constraints are
 -- authoritative. No full creative payload is sent over the wire or returned.
 INSERT INTO public.studio_render_claims_4403(claim_id,retry_of,output_id,group_key,source_snapshot,payload,state)
 VALUES(p_new_claim_id,c.claim_id,o.id,c.group_key,c.source_snapshot,c.payload,'claimed') ON CONFLICT DO NOTHING RETURNING * INTO n;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_contended'); END IF;
 marker:=jsonb_build_object('claim_id',n.claim_id,'state','claimed');
 UPDATE public.platform_outputs SET render_status='Ready for Render',updated_at=clock_timestamp(),
 error_messages=b||jsonb_build_object('Render_Status','','Remotion_Error_Message','','Final_File_Error_Message','',
 'Studio_R4_Render_Claim_4403',marker,'Studio_4874_Duration_Correction',
 jsonb_build_object('original_claim_id',c.claim_id,'new_claim_id',n.claim_id,'renderer_commit',p_renderer_commit,
 'renderer_verified_at',p_verified_at,'publishing_authorized',false,'creative_approved',false))
 WHERE id=o.id;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs x WHERE x.id=o.id AND x.do_not_publish IS TRUE
 AND x.auto_publish_enabled IS FALSE AND x.publish_hold_reason=o.publish_hold_reason AND x.publish_hold_source=o.publish_hold_source
 AND x.render_status='Ready for Render' AND x.remotion_job_id IS NULL AND x.remotion_props IS NULL
 AND x.error_messages->'Studio_4891_Rejected_Completed_Attempt'=r
 AND x.error_messages->'Studio_R4_Render_Claim_4403'=marker
 AND public.studio_4403_render_source(to_jsonb(x))=c.source_snapshot)
 OR NOT EXISTS(SELECT 1 FROM public.studio_render_claims_4403 x WHERE x.claim_id=c.claim_id AND x.output_id=o.id
 AND x.state='settled' AND x.terminal_proof=c.terminal_proof AND x.qa_receipt IS NOT DISTINCT FROM c.qa_receipt
 AND x.qa_checked_at IS NOT DISTINCT FROM c.qa_checked_at)
 THEN RAISE EXCEPTION 'duration_correction_readback_unverified'; END IF;
 RETURN jsonb_build_object('accepted',true,'output_number',o.output_number,'claim_id',n.claim_id,'original_claim_id',c.claim_id,
 'status','reserved_for_native_renderer','publishing_authorized',false);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4874_reserve_duration_correction(uuid,uuid,uuid,timestamptz,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4874_reserve_duration_correction(uuid,uuid,uuid,timestamptz,text,timestamptz) TO service_role;
