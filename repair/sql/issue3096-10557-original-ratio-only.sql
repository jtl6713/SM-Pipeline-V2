-- Exact original metadata correction only; protected media proof 46588787325.
DO $repair$
DECLARE old public.platform_outputs; v public.platform_outputs;
BEGIN
 SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.output_number=10557 AND p.airtable_record_id='recom0qJxPDzuEBHa' FOR UPDATE;
 IF md5(to_jsonb(old)::text) IS DISTINCT FROM '83b0cc5a617b37d9ae2f79179158163a'
 OR old.updated_at IS DISTINCT FROM '2026-11-22T22:48:20.698253+00:00'::timestamptz
 OR old.aspect_ratio IS NOT NULL OR old.selected_assets->>'aspect_ratio' IS DISTINCT FROM '9:16'
 OR old.platform IS DISTINCT FROM 'YouTube' OR old.platform_output_type IS DISTINCT FROM 'YouTube Short'
 OR old.youtube_stage IS DISTINCT FROM 'Terminal Error' OR old.publish_retry_eligible IS DISTINCT FROM false
 OR old.auto_publish_enabled IS DISTINCT FROM true OR old.do_not_publish IS DISTINCT FROM false
 OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR old.publish_status IS DISTINCT FROM 'Ready to Publish' OR old.render_status IS DISTINCT FROM 'Rendered'
 OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
 OR old.error_messages->>'Publish_Error_Stage' IS DISTINCT FROM 'YT0'
 OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM '2026-11-17T03:20:10.145Z'
 OR old.error_messages ? 'Studio_3096_YT0_10557_Original_Ratio_Proof_v1'
 OR (SELECT count(*) FROM public.production_request_outputs pro JOIN public.production_requests r ON r.id=pro.production_request_id WHERE pro.platform_output_id=old.id AND pro.content_item_id=old.content_item_id AND pro.platform='YouTube' AND pro.enabled AND pro.aspect_ratio='9:16' AND r.airtable_record_id='recuV9OoDo5YxZF2q' AND old.selected_assets->>'production_request_record_id'=r.airtable_record_id AND r.created_at<'2026-11-17T03:20:10.145Z'::timestamptz AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.output_plan->'items') x WHERE x->>'platform'='YouTube' AND x->>'mapping_type'='YouTube Short' AND x->>'aspect_ratio'='9:16'))<>1
 THEN RAISE EXCEPTION 'original scope changed'; END IF;
 UPDATE public.platform_outputs SET aspect_ratio='9:16',updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object('Studio_3096_YT0_10557_Original_Ratio_Proof_v1',jsonb_build_object('media_run','46588787325','sha256','eeef09b391364d41040720f53df840ecea3c842205c00946720de889ee70dfff','original_approval','2026-11-17T03:20:10.145Z','source_request','recuV9OoDo5YxZF2q','prior_row_hash','83b0cc5a617b37d9ae2f79179158163a','owner_reconciliation_pending',true,'fence_reconciliation_pending',true,'retry_authorized',false,'historical_nonpublication_proved',false)) WHERE id=old.id;
 SELECT * INTO STRICT v FROM public.platform_outputs WHERE id=old.id;
 IF (to_jsonb(v)-ARRAY['aspect_ratio','updated_at','error_messages']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['aspect_ratio','updated_at','error_messages']) OR v.aspect_ratio IS DISTINCT FROM '9:16' OR v.error_messages-'Studio_3096_YT0_10557_Original_Ratio_Proof_v1' IS DISTINCT FROM old.error_messages THEN RAISE EXCEPTION 'unexpected mutation'; END IF;
END $repair$;
SELECT output_number,aspect_ratio,publish_retry_eligible,auto_publish_enabled,scheduled_post_date,youtube_stage FROM public.platform_outputs WHERE output_number=10557;
