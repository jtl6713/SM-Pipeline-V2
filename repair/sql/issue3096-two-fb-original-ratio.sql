-- Exact #3096 two Facebook galleries, original metadata only. Protected proof 46589053211.
-- Both automation and retry stay false. No provider or schedule action.
DO $repair$
DECLARE scope jsonb := $proof$[{"output":10638,"record_id":"recWvmgW3HdfyKEK5","updated_at":"2026-11-22T04:32:51.335711+00:00","expected_prior_row_hash":"f9e6255001ef76469e72d858d96d0e59","original_approval":"2026-11-21T03:22:50.427Z","selected_count":4,"sha256":["7a481a809602f954221118b798262a256007a6e6c63d5e622f9b69213bc7e367","f983351e0eb4b7ef50688f6c669e6a0adc1311a308462695ecefbdafccd2c14b","006de62b010daa4dc66661ac0d1964e1c7d1d11bf0a70230fca6dad61ce6e03b","9140f10909c3d55108a564470826e8e0363de6db3d731f957bfb8704000d9736"]},{"output":10671,"record_id":"recNvok6XMN6zOSHa","updated_at":"2026-11-22T04:32:51.341816+00:00","expected_prior_row_hash":"05a4360592034156dbd22ec60e163028","original_approval":"2026-11-21T03:22:45.919Z","selected_count":8,"sha256":["c5f3cc8c8170291b29be81080ccf428f3e7847979c633e318c360a4ff4922f2e","848e20ee6568622791419b924ea3ac4715a29a8b5d16306773e469c66e91e5ad","62be3919a99c133b3776fe6114bb6ccadf24e27c1b57b63f8891880469d81604","e979a5d40aed9f977017dbcbe3d87730fe73fbed519d4db40d68703a24335806","ac55df4141be0976b3a9d03257ee8391987583c773826db4298865061173a85e","ace505b4ed87b29142330589ac677850311063612d65656c06a1b0ec16917865","c2b75a7da57f779d4b57fc2fcd0c1dfdad0ff62875efe828e6f2cc0aa288dc64","712d8b7ae180f48b4d7974d836855221ca6d17c65e6ec5ce6391998b008a0b8d"]}]$proof$::jsonb;
 item jsonb; old public.platform_outputs; after_row public.platform_outputs; total integer:=0;
BEGIN
 IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[10638,10671] THEN RAISE EXCEPTION 'exact scope required'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.output_number=(item->>'output')::integer AND p.airtable_record_id=item->>'record_id' FOR UPDATE;
  IF md5(to_jsonb(old)::text) IS DISTINCT FROM item->>'expected_prior_row_hash'
   OR old.updated_at IS DISTINCT FROM (item->>'updated_at')::timestamptz
   OR old.aspect_ratio IS NOT NULL OR old.selected_assets->>'aspect_ratio' IS DISTINCT FROM '4:5'
   OR old.platform IS DISTINCT FROM 'Facebook' OR old.platform_output_type IS DISTINCT FROM 'Facebook Photo Set'
   OR old.selected_clip_count IS DISTINCT FROM (item->>'selected_count')::integer OR old.image_count IS DISTINCT FROM old.selected_clip_count
   OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.fb_publish_status IS DISTINCT FROM 'Ready for Assets'
   OR old.publish_retry_eligible IS DISTINCT FROM false OR old.auto_publish_enabled IS DISTINCT FROM false OR old.do_not_publish IS DISTINCT FROM false
   OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing' OR old.publish_status IS DISTINCT FROM 'Ready to Schedule'
   OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
   OR old.scheduled_post_date IS NULL OR old.scheduled_post_date>=clock_timestamp()
   OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'original_approval'
   OR old.error_messages->>'Studio_Publish_Dispatch_Note' IS DISTINCT FROM 'overdue-rescue: target=FB0 | webhook=ok'
   OR old.error_messages ? 'Studio_3096_FB0_Original_Ratio_Proof_v1'
   OR (SELECT count(*) FROM public.production_request_outputs pro JOIN public.production_requests r ON r.id=pro.production_request_id WHERE pro.platform_output_id=old.id AND pro.content_item_id=old.content_item_id AND pro.platform=old.platform AND pro.enabled AND pro.aspect_ratio='4:5' AND r.airtable_record_id=old.selected_assets->>'production_request_record_id' AND r.created_at<(item->>'original_approval')::timestamptz)<>1
  THEN RAISE EXCEPTION 'original scope changed: %',old.output_number; END IF;
  UPDATE public.platform_outputs SET aspect_ratio='4:5',updated_at=clock_timestamp(),
   error_messages=old.error_messages||jsonb_build_object('Studio_3096_FB0_Original_Ratio_Proof_v1',item||jsonb_build_object('media_run','46589053211','retry_authorized',false,'historical_nonpublication_proved',false))
   WHERE id=old.id;
  SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
  IF (to_jsonb(after_row)-ARRAY['aspect_ratio','updated_at','error_messages']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['aspect_ratio','updated_at','error_messages'])
   OR after_row.error_messages-'Studio_3096_FB0_Original_Ratio_Proof_v1' IS DISTINCT FROM old.error_messages OR after_row.aspect_ratio IS DISTINCT FROM '4:5' THEN RAISE EXCEPTION 'unexpected row mutation: %',old.output_number; END IF;
  total:=total+1;
 END LOOP;
 IF total<>2 THEN RAISE EXCEPTION 'exact row budget required'; END IF;
END $repair$;
SELECT output_number,aspect_ratio,publish_retry_eligible,auto_publish_enabled,scheduled_post_date FROM public.platform_outputs WHERE output_number IN (10638,10671) ORDER BY output_number;
