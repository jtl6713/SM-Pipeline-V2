-- Exact #3096 newly due FB gallery original metadata only. Protected proof 46592742603.
-- Retry stays false, original automation stays true. No provider or schedule action.
DO $repair$
DECLARE scope jsonb := $proof$[{"output":10748,"record_id":"recCgsnJm9ozFWe5m","updated_at":"2026-11-22T22:48:49.302205+00:00","expected_prior_row_hash":"78b90d34efe016ac2d0fb47e846e7482","original_approval":"2026-11-17T05:51:08.986Z","selected_count":4,"sha256":["60bbe4d1582a7b658988d30e371f84cfe83694abe18f09d586b1f453f53b3366","2ebd13b98e83f0a2dbe1adddbac477c0eac7dda40966d335fabde818c1ae8d09","f92014069fc398e8bf9bcfa8e857ce8b107e1be6a2c12c44d0334fc6321b774b","659523d9c5196c84388ad21a55044292de285b73340c160d5dec6b5c0f32e729"]}]$proof$::jsonb;
 item jsonb; old public.platform_outputs; after_row public.platform_outputs; total integer:=0;
BEGIN
 IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[10748] THEN RAISE EXCEPTION 'exact scope required'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.output_number=(item->>'output')::integer AND p.airtable_record_id=item->>'record_id' FOR UPDATE;
  IF md5(to_jsonb(old)::text) IS DISTINCT FROM item->>'expected_prior_row_hash'
   OR old.updated_at IS DISTINCT FROM (item->>'updated_at')::timestamptz
   OR old.aspect_ratio IS NOT NULL OR old.selected_assets->>'aspect_ratio' IS DISTINCT FROM '4:5'
   OR old.platform IS DISTINCT FROM 'Facebook' OR old.platform_output_type IS DISTINCT FROM 'Facebook Photo Set'
   OR old.selected_clip_count IS DISTINCT FROM (item->>'selected_count')::integer OR old.image_count IS DISTINCT FROM old.selected_clip_count
   OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.fb_publish_status IS DISTINCT FROM 'Ready for Assets'
   OR old.publish_retry_eligible IS DISTINCT FROM false OR old.auto_publish_enabled IS DISTINCT FROM true OR old.do_not_publish IS DISTINCT FROM false
   OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing' OR old.publish_status IS DISTINCT FROM 'Ready to Schedule'
   OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
   OR old.scheduled_post_date IS NULL OR old.scheduled_post_date>=clock_timestamp()
   OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'original_approval'
   OR old.error_messages->>'Studio_Publish_Dispatch_Note' IS DISTINCT FROM 'facebook-native-reel: failed=Heavy and mutating runner operations are temporarily paused'
   OR old.error_messages ? 'Studio_3096_FB0_10748_Original_Ratio_Proof_v1'
   OR (SELECT count(*) FROM public.production_request_outputs pro JOIN public.production_requests r ON r.id=pro.production_request_id WHERE pro.platform_output_id=old.id AND pro.content_item_id=old.content_item_id AND pro.platform=old.platform AND pro.enabled AND pro.aspect_ratio='4:5' AND r.airtable_record_id=old.selected_assets->>'production_request_record_id' AND r.created_at<(item->>'original_approval')::timestamptz)<>1
  THEN RAISE EXCEPTION 'original scope changed: %',old.output_number; END IF;
  UPDATE public.platform_outputs SET aspect_ratio='4:5',updated_at=clock_timestamp(),
   error_messages=old.error_messages||jsonb_build_object('Studio_3096_FB0_10748_Original_Ratio_Proof_v1',item||jsonb_build_object('media_run','46592742603','retry_authorized',false,'historical_nonpublication_proved',false))
   WHERE id=old.id;
  SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
  IF (to_jsonb(after_row)-ARRAY['aspect_ratio','updated_at','error_messages']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['aspect_ratio','updated_at','error_messages'])
   OR after_row.error_messages-'Studio_3096_FB0_10748_Original_Ratio_Proof_v1' IS DISTINCT FROM old.error_messages OR after_row.aspect_ratio IS DISTINCT FROM '4:5' THEN RAISE EXCEPTION 'unexpected row mutation: %',old.output_number; END IF;
  total:=total+1;
 END LOOP;
 IF total<>1 THEN RAISE EXCEPTION 'exact row budget required'; END IF;
END $repair$;
SELECT output_number,aspect_ratio,publish_retry_eligible,auto_publish_enabled,scheduled_post_date FROM public.platform_outputs WHERE output_number IN (10748) ORDER BY output_number;
