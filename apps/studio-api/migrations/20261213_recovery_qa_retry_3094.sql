-- #3094 bounded independent QA retry and review-only release.
-- No renderer, scheduler or provider authority. Keep every original QA receipt.
BEGIN;
CREATE TABLE public.studio_3094_qa_retry_history(
 kind text NOT NULL CHECK(kind IN ('ordinary','shared')),
 output_id uuid NOT NULL REFERENCES public.platform_outputs(id),
 claim_id uuid NOT NULL REFERENCES public.studio_render_claims_4403(claim_id),
 attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 3),
 prior_checked_at timestamptz NOT NULL, prior_receipt jsonb NOT NULL,
 checked_at timestamptz NOT NULL, receipt jsonb NOT NULL,
 PRIMARY KEY(kind,output_id,claim_id,attempt)
);
ALTER TABLE public.studio_3094_qa_retry_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_3094_qa_retry_history FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.studio_3094_qa_retry_history TO service_role;
CREATE POLICY studio_3094_qa_retry_service_only ON public.studio_3094_qa_retry_history TO service_role USING(true) WITH CHECK(true);

-- One historical current-revision candidate; neither failure nor old revision
-- is converted to a pass. Shared-source failures wait for source verification.
CREATE FUNCTION public.studio_3094_qa_retry_candidate(p_shared boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE candidate jsonb;
BEGIN
 IF p_shared THEN
   SELECT to_jsonb(q) INTO candidate FROM public.studio_shared_render_qa_4403 q
   JOIN public.platform_outputs o ON o.id=q.target_id
   JOIN public.studio_render_claims_4403 c ON c.claim_id=q.source_claim_id
   WHERE q.qa_receipt->>'status'='needs_review'
     AND q.qa_receipt->>'reason' IN ('shared_preview_unverified','shared_source_unverified')
     AND c.qa_receipt->>'status'='technical_verified'
     AND c.qa_receipt->>'preview_bytes_verified'='true'
     AND q.qa_checked_at < now()-interval '30 minutes'
     AND o.output_status='Ready for Review' AND o.render_status='Rendered'
     AND o.published_at IS NULL AND o.test_run_id IS NULL
     AND o.auto_publish_enabled IS NOT TRUE
     AND o.error_messages->'Studio_Shared_Render_Receipt_4403'->>'source_claim_id'=q.source_claim_id::text
     AND (SELECT count(*) FROM public.studio_3094_qa_retry_history h WHERE h.kind='shared' AND h.output_id=q.target_id AND h.claim_id=q.source_claim_id)<3
   ORDER BY q.qa_checked_at,q.target_id LIMIT 1;
 ELSE
   SELECT to_jsonb(c) INTO candidate FROM public.studio_render_claims_4403 c
   JOIN public.platform_outputs o ON o.id=c.output_id
   WHERE c.state='settled' AND c.terminal_proof->>'status'='completed'
     AND c.qa_receipt->>'status'='needs_review'
     AND c.qa_receipt->>'reason'='preview_verification_unavailable'
     AND c.qa_checked_at < now()-interval '30 minutes'
     AND o.output_status='Ready for Review' AND o.render_status='Rendered'
     AND o.published_at IS NULL AND o.test_run_id IS NULL AND o.auto_publish_enabled IS NOT TRUE
     AND o.remotion_job_id=c.job_id
     AND o.error_messages->'Studio_R4_Render_Claim_4403'->>'claim_id'=c.claim_id::text
     AND (SELECT count(*) FROM public.studio_3094_qa_retry_history h WHERE h.kind='ordinary' AND h.output_id=c.output_id AND h.claim_id=c.claim_id)<3
   ORDER BY c.qa_checked_at,c.claim_id LIMIT 1;
 END IF;
 RETURN candidate;
END $$;

-- Exact old receipt + output CAS. Reuse the existing full positive-proof RPC;
-- a rejected proof rolls back the entire subtransaction, including the reset.
CREATE FUNCTION public.studio_3094_retry_qa(p_kind text,p_output_id uuid,p_claim_id uuid,
 p_expected_output jsonb,p_expected_qa jsonb,p_expected_checked_at timestamptz,
 p_expected_terminal jsonb,p_receipt jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 q public.studio_shared_render_qa_4403%ROWTYPE; previous jsonb; prior_time timestamptz;
 result jsonb; n integer;
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('ordinary','shared') OR p_expected_qa IS NULL OR p_expected_checked_at IS NULL THEN
  RETURN jsonb_build_object('accepted',false,'reason','retry_identity_required');
 END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output
 OR o.output_status IS DISTINCT FROM 'Ready for Review' OR o.render_status IS DISTINCT FROM 'Rendered'
 OR o.auto_publish_enabled IS TRUE OR o.published_at IS NOT NULL OR o.test_run_id IS NOT NULL
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_output_changed'); END IF;
 IF p_kind='ordinary' THEN
   SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id AND output_id=o.id FOR UPDATE;
   IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.terminal_proof IS DISTINCT FROM p_expected_terminal
     OR c.terminal_proof->>'status' IS DISTINCT FROM 'completed' OR o.remotion_job_id IS DISTINCT FROM c.job_id
     OR o.error_messages->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM c.claim_id::text
   THEN RETURN jsonb_build_object('accepted',false,'reason','retry_claim_changed'); END IF;
   previous:=c.qa_receipt; prior_time:=c.qa_checked_at;
   IF previous->>'reason' IS DISTINCT FROM 'preview_verification_unavailable' THEN RETURN jsonb_build_object('accepted',false,'reason','retry_not_transient'); END IF;
 ELSE
   SELECT * INTO q FROM public.studio_shared_render_qa_4403 WHERE target_id=o.id AND source_claim_id=p_claim_id FOR UPDATE;
   IF NOT FOUND OR o.error_messages->'Studio_Shared_Render_Receipt_4403'->>'source_claim_id' IS DISTINCT FROM p_claim_id::text
   THEN RETURN jsonb_build_object('accepted',false,'reason','retry_shared_changed'); END IF;
   SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id AND output_id=q.source_id;
   IF NOT FOUND OR c.terminal_proof IS DISTINCT FROM p_expected_terminal OR c.qa_receipt->>'status' IS DISTINCT FROM 'technical_verified'
      OR c.qa_receipt->'preview_bytes_verified' IS DISTINCT FROM 'true'::jsonb
   THEN RETURN jsonb_build_object('accepted',false,'reason','retry_source_unverified'); END IF;
   previous:=q.qa_receipt; prior_time:=q.qa_checked_at;
   IF coalesce(previous->>'reason','') NOT IN ('shared_preview_unverified','shared_source_unverified') THEN RETURN jsonb_build_object('accepted',false,'reason','retry_not_transient'); END IF;
 END IF;
 IF previous IS DISTINCT FROM p_expected_qa OR prior_time IS DISTINCT FROM p_expected_checked_at
 OR previous->>'status' IS DISTINCT FROM 'needs_review' OR prior_time >= clock_timestamp()-interval '30 minutes'
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_backoff_or_receipt_changed'); END IF;
 SELECT count(*)+1 INTO n FROM public.studio_3094_qa_retry_history
 WHERE kind=p_kind AND output_id=o.id AND claim_id=p_claim_id;
 IF n>3 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_budget_exhausted'); END IF;
 BEGIN
   IF p_kind='ordinary' THEN
     UPDATE public.studio_render_claims_4403 SET qa_checked_at=NULL,qa_receipt=NULL WHERE claim_id=p_claim_id;
     result:=public.studio_4403_record_render_qa(p_claim_id,p_expected_output,p_expected_terminal,p_receipt);
   ELSE
     UPDATE public.studio_shared_render_qa_4403 SET qa_checked_at=NULL,qa_receipt=NULL WHERE target_id=o.id AND source_claim_id=p_claim_id;
     result:=public.studio_4403_record_shared_qa(o.id,p_claim_id,p_expected_output,p_receipt);
   END IF;
   IF result->'accepted' IS DISTINCT FROM 'true'::jsonb OR result->'receipt' IS DISTINCT FROM p_receipt THEN
      RAISE EXCEPTION USING ERRCODE='P3094',MESSAGE='retry receipt rejected';
   END IF;
   INSERT INTO public.studio_3094_qa_retry_history(kind,output_id,claim_id,attempt,prior_checked_at,prior_receipt,checked_at,receipt)
     VALUES(p_kind,o.id,p_claim_id,n,prior_time,previous,clock_timestamp(),p_receipt);
 EXCEPTION WHEN SQLSTATE 'P3094' THEN
   RETURN jsonb_build_object('accepted',false,'reason','retry_receipt_rejected');
 END;
 RETURN result;
END $$;

-- Only the exact system recovery fence may be retired automatically. This
-- checks source provenance, not a grant of copyright or creative approval.
-- Current exact bytes were independently rechecked by the governed caller.
CREATE FUNCTION public.studio_3094_release_verified_review(p_output_id uuid,p_claim_id uuid,
 p_expected_output jsonb,p_qa jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 q public.studio_shared_render_qa_4403%ROWTYPE; r public.production_requests%ROWTYPE;
 b jsonb; m jsonb; proof jsonb; clips jsonb; rowj jsonb;
 hold constant text:='Recovery fanout requires separate safety verification before publishing.';
BEGIN
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output
   OR o.do_not_publish IS DISTINCT FROM true OR o.publish_hold_source IS DISTINCT FROM 'pipeline'
   OR o.publish_hold_actor IS DISTINCT FROM 'system' OR o.publish_hold_reason IS DISTINCT FROM hold
   OR o.output_status IS DISTINCT FROM 'Ready for Review' OR o.render_status IS DISTINCT FROM 'Rendered'
   OR coalesce(o.review_status,'') NOT IN ('','Review Sent','Pending Review','Pending')
   OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.auto_publish_enabled IS DISTINCT FROM false
   OR o.published_at IS NOT NULL OR o.test_run_id IS NOT NULL OR o.production_approved_at IS NOT NULL
   OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
   OR o.platform_post_url IS NOT NULL OR o.platform_publish_response IS NOT NULL
   OR nullif(btrim(o.platform_publish_response_text),'') IS NOT NULL
   OR nullif(btrim(o.output_caption),'') IS NULL OR coalesce(o.thumbnail_url,'') NOT LIKE 'https://media.chicagoshining.com/%'
 THEN RETURN jsonb_build_object('accepted',false,'reason','review_state_or_hold_changed'); END IF;
 b:=coalesce(o.error_messages,'{}'); rowj:=to_jsonb(o);
 IF coalesce(b->>'Publish_Hold_Reason',hold)<>hold
 OR coalesce(b->>'Publish_Hold_Source','pipeline')<>'pipeline'
 OR EXISTS(SELECT 1 FROM jsonb_each(b) e(k,v)
  WHERE k ~* '(hold|copyright|rights|legal|dispatch|provider|approval_receipt|publish_attempt|publish_lock|publish_start|container_id|platform_post_id|platform_media_id)'
  AND k NOT IN ('Publish_Hold_Reason','Publish_Hold_Source')
  AND v NOT IN ('null','false','0','""','{}','[]','"false"','"0"'))
 OR EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=o.id AND h.operation='held'
  AND (h.reason IS DISTINCT FROM hold OR h.source IS DISTINCT FROM 'pipeline'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','separate_safety_or_provider_evidence'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=o.id AND h.operation='held' AND h.reason=hold AND h.source='pipeline')
 THEN RETURN jsonb_build_object('accepted',false,'reason','hold_history_unverified'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.terminal_proof->>'status' IS DISTINCT FROM 'completed'
 OR c.qa_receipt->>'status' IS DISTINCT FROM 'technical_verified' OR c.qa_receipt->'preview_bytes_verified' IS DISTINCT FROM 'true'::jsonb
 OR c.qa_receipt->>'sha256' IS DISTINCT FROM c.terminal_proof->'artifact'->>'sha256'
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 x WHERE x.output_id=o.id AND x.state IN ('claimed','attached'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','current_claim_unverified'); END IF;
 IF p_qa->>'status' IS DISTINCT FROM 'technical_verified' OR p_qa->'preview_bytes_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_qa->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb OR p_qa->'creative_approval' IS DISTINCT FROM 'false'::jsonb
 OR p_qa->>'sha256' IS DISTINCT FROM c.terminal_proof->'artifact'->>'sha256'
 OR p_qa->'size_bytes' IS DISTINCT FROM c.terminal_proof->'artifact'->'size_bytes'
 OR p_qa->>'preview_key' IS DISTINCT FROM b->>'Studio_Preview_R2_Key'
 THEN RETURN jsonb_build_object('accepted',false,'reason','positive_qa_required'); END IF;
 IF p_qa->>'schema'='studio.shared-render-qa.1' THEN
   SELECT * INTO q FROM public.studio_shared_render_qa_4403 WHERE target_id=o.id AND source_claim_id=c.claim_id;
   m:=b->'Studio_Shared_Render_Receipt_4403';
   IF NOT FOUND OR q.qa_receipt IS DISTINCT FROM p_qa
   OR m->>'source_claim_id' IS DISTINCT FROM c.claim_id::text
   OR m IS DISTINCT FROM q.target_snapshot->'error_messages'->'Studio_Shared_Render_Receipt_4403'
   OR public.studio_4403_render_source(rowj) IS DISTINCT FROM public.studio_4403_render_source(q.target_snapshot)
   OR o.final_file_url IS DISTINCT FROM q.target_snapshot->>'final_file_url'
   OR o.studio_preview_url IS DISTINCT FROM q.target_snapshot->>'studio_preview_url'
   THEN RETURN jsonb_build_object('accepted',false,'reason','shared_revision_changed'); END IF;
 ELSE
   IF c.output_id IS DISTINCT FROM o.id OR c.job_id IS DISTINCT FROM o.remotion_job_id
   OR c.qa_receipt IS DISTINCT FROM p_qa
   OR b->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM c.claim_id::text
   THEN RETURN jsonb_build_object('accepted',false,'reason','ordinary_revision_changed'); END IF;
 END IF;
 BEGIN
   proof:=(b->>'Studio_Media_Contract_Receipt_JSON')::jsonb;
 EXCEPTION WHEN invalid_text_representation THEN RETURN jsonb_build_object('accepted',false,'reason','media_contract_unverified'); END;
 IF proof->>'sha256' IS DISTINCT FROM p_qa->>'sha256'
 OR proof->'size_bytes' IS DISTINCT FROM p_qa->'size_bytes'
 OR proof->>'preview_url' IS DISTINCT FROM o.studio_preview_url
 OR proof->'renderer_terminal_proof' IS DISTINCT FROM c.terminal_proof
 OR o.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||(proof->>'drive_file_id')||'/view'
 THEN RETURN jsonb_build_object('accepted',false,'reason','media_contract_changed'); END IF;
 SELECT pr.* INTO r FROM public.content_items ci JOIN public.production_requests pr ON pr.id=ci.production_request_id
 WHERE ci.id=o.content_item_id AND ci.content_profile_id=o.content_profile_id;
 IF NOT FOUND OR r.request_status IS DISTINCT FROM 'Promoted'
 OR r.promoted_content_item_id IS DISTINCT FROM o.content_item_id
 OR r.master_asset_status IS DISTINCT FROM 'Ready' OR r.output_plan_status IS DISTINCT FROM 'Ready'
 OR NOT public.studio_quality_committed_fanout_20261213(r.id,r.promoted_content_item_id,r.output_plan)
 THEN RETURN jsonb_build_object('accepted',false,'reason','owner_or_fanout_unverified'); END IF;
 clips:=o.selected_assets->'selected_clips';
 IF o.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
 OR o.selected_assets->>'selection_status' IS DISTINCT FROM 'Selected'
 OR o.selected_assets->>'production_request_record_id' IS DISTINCT FROM r.airtable_record_id
 OR jsonb_typeof(clips) IS DISTINCT FROM 'array' OR jsonb_typeof(r.master_assets) IS DISTINCT FROM 'array'
 THEN RETURN jsonb_build_object('accepted',false,'reason','source_inventory_unverified'); END IF;
 IF jsonb_array_length(clips)<1 OR jsonb_array_length(clips)>100
 OR jsonb_array_length(clips) IS DISTINCT FROM o.selected_clip_count
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(clips) x
   WHERE coalesce(x->>'url','') NOT LIKE 'https://media.chicagoshining.com/%'
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.master_assets) a
     WHERE a->>'id'=x->>'source_asset_id' AND a->>'media_asset_record_id'=x->>'media_asset_record_id'
       AND a->>'source' IN ('idea_photo_wait','owner_upload','uploaded') AND nullif(a->>'google_drive_file_id','') IS NOT NULL))
 THEN RETURN jsonb_build_object('accepted',false,'reason','source_identity_unverified'); END IF;
 -- Preserve proposed dates; normal Factory/MAE approval is still required.
 UPDATE public.platform_outputs SET do_not_publish=false,auto_publish_enabled=false,publish_retry_eligible=false,
   publish_hold_release_actor='quality-agent-3094',
   publish_hold_release_note='Independent current-revision preview SHA-256, exact owner source and committed fanout verified; formal review only. No approval, schedule or publication.',
   error_messages=b||jsonb_build_object('SM_3094_Verified_Review_Release',jsonb_build_object('claim_id',p_claim_id,'qa',p_qa,'requires_human_approval',true,'publishing_authorized',false)),
   updated_at=clock_timestamp() WHERE id=o.id;
 RETURN jsonb_build_object('accepted',true,'output_id',o.id,'requires_human_approval',true,'publishing_authorized',false);
END $$;
REVOKE ALL ON FUNCTION public.studio_3094_qa_retry_candidate(boolean),public.studio_3094_retry_qa(text,uuid,uuid,jsonb,jsonb,timestamptz,jsonb,jsonb),public.studio_3094_release_verified_review(uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3094_qa_retry_candidate(boolean),public.studio_3094_retry_qa(text,uuid,uuid,jsonb,jsonb,timestamptz,jsonb,jsonb),public.studio_3094_release_verified_review(uuid,uuid,jsonb,jsonb) TO service_role;
CREATE FUNCTION public.studio_3094_verified_review_candidate(p_shared boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE candidate jsonb;
BEGIN
 IF p_shared THEN
  SELECT to_jsonb(q) INTO candidate FROM public.studio_shared_render_qa_4403 q
  JOIN public.platform_outputs o ON o.id=q.target_id
  WHERE q.qa_receipt->>'status'='technical_verified' AND q.qa_receipt->>'preview_bytes_verified'='true'
  AND o.do_not_publish IS TRUE AND o.publish_hold_source='pipeline' AND o.publish_hold_actor='system'
  AND o.publish_hold_reason='Recovery fanout requires separate safety verification before publishing.'
  AND o.output_status='Ready for Review' AND o.render_status='Rendered'
  AND o.publish_status='Not Ready' AND o.auto_publish_enabled IS FALSE AND o.published_at IS NULL
  AND o.studio_scheduled_at IS NULL AND o.youtube_scheduled_publish_at IS NULL AND o.test_run_id IS NULL
  AND o.error_messages->'Studio_Shared_Render_Receipt_4403'->>'source_claim_id'=q.source_claim_id::text
  AND NOT EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=o.id AND h.operation='held'
    AND (h.reason IS DISTINCT FROM o.publish_hold_reason OR h.source IS DISTINCT FROM 'pipeline'))
  ORDER BY md5(o.id::text||date_trunc('minute',now())::text),o.id LIMIT 1;
 ELSE
  SELECT to_jsonb(c) INTO candidate FROM public.studio_render_claims_4403 c
  JOIN public.platform_outputs o ON o.id=c.output_id AND o.remotion_job_id=c.job_id
  WHERE c.state='settled' AND c.terminal_proof->>'status'='completed'
  AND c.qa_receipt->>'status'='technical_verified' AND c.qa_receipt->>'preview_bytes_verified'='true'
  AND o.do_not_publish IS TRUE AND o.publish_hold_source='pipeline' AND o.publish_hold_actor='system'
  AND o.publish_hold_reason='Recovery fanout requires separate safety verification before publishing.'
  AND o.output_status='Ready for Review' AND o.render_status='Rendered'
  AND o.publish_status='Not Ready' AND o.auto_publish_enabled IS FALSE AND o.published_at IS NULL
  AND o.studio_scheduled_at IS NULL AND o.youtube_scheduled_publish_at IS NULL AND o.test_run_id IS NULL
  AND o.error_messages->'Studio_R4_Render_Claim_4403'->>'claim_id'=c.claim_id::text
  AND NOT EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=o.id AND h.operation='held'
    AND (h.reason IS DISTINCT FROM o.publish_hold_reason OR h.source IS DISTINCT FROM 'pipeline'))
  ORDER BY md5(o.id::text||date_trunc('minute',now())::text),o.id LIMIT 1;
 END IF;
 RETURN candidate;
END $$;
REVOKE ALL ON FUNCTION public.studio_3094_verified_review_candidate(boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3094_verified_review_candidate(boolean) TO service_role;
COMMIT;
