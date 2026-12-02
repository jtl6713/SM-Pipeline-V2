-- #3096: restore only the missing configured Facebook gallery mode from the
-- exact original promoted native multi-photo plan and current authenticated
-- eight-image Factory approval. No new approval, scheduling, rearm or provider action.
DO $repair$
DECLARE o public.platform_outputs; v public.platform_outputs; q public.production_requests; c public.content_items; cp public.content_profiles; a public.media_assets; s public.carousel_slides; receipt jsonb; clip jsonb; render_clip jsonb; plan_item jsonb; count_ok int:=0; slide_count int; digest text;
BEGIN
 SET LOCAL timezone='UTC';
 SET LOCAL lock_timeout='2s';
 SELECT * INTO STRICT o FROM public.platform_outputs WHERE id='fa0befb8-2fac-4603-aef0-bcf405dc017c'::uuid AND output_number=10993 AND airtable_record_id='recX9tOrTfQldqs32' FOR UPDATE;
 IF md5(to_jsonb(o)::text) IS DISTINCT FROM '119312edc28860de58dec28ca060f62e'
 OR o.platform IS DISTINCT FROM 'Facebook' OR o.platform_output_type IS DISTINCT FROM 'Facebook Photo Set'
 OR o.studio_output_type IS DISTINCT FROM 'Multi-Image Post' OR o.render_status IS DISTINCT FROM 'Native Photo Route'
 OR o.review_status IS DISTINCT FROM 'Approved' OR o.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR o.publish_status IS DISTINCT FROM 'Ready to Schedule' OR o.publish_method IS DISTINCT FROM 'Automated'
 OR o.fb_image_publish_mode IS NOT NULL OR o.fb_resolved_publish_mode IS NOT NULL
 OR o.fb_publish_status IS DISTINCT FROM 'Ready for Assets' OR o.publish_retry_eligible IS DISTINCT FROM false
 OR o.auto_publish_enabled IS DISTINCT FROM true OR o.do_not_publish IS DISTINCT FROM false OR o.test_run_id IS NOT NULL
 OR o.publish_hold_reason IS NOT NULL OR o.published_at IS NOT NULL OR o.platform_post_url IS NOT NULL
 OR o.platform_publish_response IS NOT NULL OR o.platform_publish_response_text IS NOT NULL
 OR o.scheduled_post_date IS DISTINCT FROM '2026-12-02T13:03:00Z'::timestamptz OR o.studio_scheduled_at IS DISTINCT FROM o.scheduled_post_date
 OR o.scheduled_post_date>=now()-interval '1 hour'
 OR o.aspect_ratio IS DISTINCT FROM '4:5' OR o.image_count IS DISTINCT FROM 8 OR o.selected_clip_count IS DISTINCT FROM 8
 OR jsonb_array_length(o.selected_assets->'selected_clips') IS DISTINCT FROM 8 OR jsonb_array_length(o.render_clip_list) IS DISTINCT FROM 8
 OR o.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
 OR o.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'reczvqjo1xs2jYXn0'
 THEN RAISE EXCEPTION 'exact approved output changed; no repair'; END IF;
 receipt:=o.error_messages->'SM_Factory_Supabase_Approval_Receipt';
 IF receipt->>'authority' IS DISTINCT FROM 'supabase' OR receipt->>'actor_provenance' IS DISTINCT FROM 'authenticated_factory_submission'
 OR receipt->>'request_id' IS DISTINCT FROM 'cbb23e32-a4b2-4878-ba90-42ad097e93a4' OR receipt->>'output_record_id' IS DISTINCT FROM o.airtable_record_id
 OR receipt->>'output_number' IS DISTINCT FROM '10993' OR receipt->>'scheduled' IS DISTINCT FROM 'true' OR receipt->>'published' IS DISTINCT FROM 'false'
 OR (receipt->>'scheduled_for')::timestamptz IS DISTINCT FROM o.scheduled_post_date
 OR (receipt->>'approved_at')::timestamptz IS DISTINCT FROM o.updated_at
 OR o.error_messages->'SM_Studio_Native_Gallery_2873'->>'package_sha256' IS DISTINCT FROM 'db6f7fb59164e5ff9ce46178c9473287ff25f277d971920bddda7584aba93a8a'
 OR EXISTS(SELECT 1 FROM jsonb_each(o.error_messages) b WHERE b.key IN ('Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','FB_Photo_ID','FB_Post_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Manual_Published_URL','Replace_Transaction_ID','Replace_Fingerprint') AND nullif(btrim(b.value #>> '{}'),'') IS NOT NULL)
 OR coalesce(o.error_messages->>'Publish_Attempt_Count','0')<>'0' OR coalesce(o.error_messages->>'Studio_Publish_Dispatch_Count','0')<>'0'
 THEN RAISE EXCEPTION 'approval or operation evidence changed'; END IF;
 SELECT * INTO STRICT c FROM public.content_items WHERE id=o.content_item_id FOR SHARE;
 SELECT * INTO STRICT q FROM public.production_requests WHERE id=c.production_request_id AND airtable_record_id='reczvqjo1xs2jYXn0' FOR SHARE;
 SELECT * INTO STRICT cp FROM public.content_profiles WHERE id=o.content_profile_id FOR SHARE;
 IF c.content_profile_id IS DISTINCT FROM o.content_profile_id OR cp.airtable_record_id IS DISTINCT FROM receipt->>'profile_record_id'
 OR md5(to_jsonb(q)::text) IS DISTINCT FROM '9f82c5ede3b3686d981277d1d234c04a' OR q.request_status IS DISTINCT FROM 'Promoted'
 OR q.promoted_content_item_id IS DISTINCT FROM o.content_item_id
 THEN RAISE EXCEPTION 'original production request changed'; END IF;
 SELECT value INTO STRICT plan_item FROM jsonb_array_elements(q.output_plan->'items') WHERE value->>'platform'='Facebook';
 IF plan_item->>'format' IS DISTINCT FROM 'Photo Set' OR plan_item->>'output_type' IS DISTINCT FROM 'Multi-Image Post'
 OR plan_item->>'mapping_type' IS DISTINCT FROM 'Facebook Photo Set' OR plan_item->>'aspect_ratio' IS DISTINCT FROM '4:5'
 OR plan_item->>'source_asset_count' IS DISTINCT FROM '8'
 OR plan_item->>'rationale' IS DISTINCT FROM 'Optional. Publishes a silent native Facebook multi-photo so people can swipe each still. No music or voiceover.'
 THEN RAISE EXCEPTION 'native collage intent not verified'; END IF;
 SELECT count(*),md5(jsonb_agg(to_jsonb(t) ORDER BY t.current_order,t.airtable_record_id)::text) INTO slide_count,digest
 FROM (SELECT * FROM public.carousel_slides WHERE fields->'PO_Output_ID' @> jsonb_build_array(o.output_number) AND deleted_from_carousel=false FOR UPDATE) t;
 IF slide_count<>8 OR digest IS DISTINCT FROM '0de1b9c58a3aa2e978469e141ade8bc1' THEN RAISE EXCEPTION 'approved slide inventory changed'; END IF;
 FOR s IN SELECT * FROM public.carousel_slides WHERE fields->'PO_Output_ID' @> jsonb_build_array(o.output_number) AND deleted_from_carousel=false ORDER BY current_order LOOP
   count_ok:=count_ok+1;
   clip:=o.selected_assets->'selected_clips'->(count_ok-1); render_clip:=o.render_clip_list->(count_ok-1);
   SELECT * INTO STRICT a FROM public.media_assets WHERE airtable_record_id=s.fields->>'Asset_Family_Key' FOR SHARE;
   IF s.current_order IS DISTINCT FROM count_ok OR s.fields->'Platform Output' IS DISTINCT FROM jsonb_build_array(o.airtable_record_id)
   OR s.fields->'PO_Output_ID' IS DISTINCT FROM jsonb_build_array(o.output_number)
   OR s.fields->>'Review Status' IS DISTINCT FROM 'Final Approved' OR s.fields->'Approved For Final' IS DISTINCT FROM 'true'::jsonb
   OR s.fields->'Shared_Asset_Approved' IS DISTINCT FROM 'true'::jsonb OR s.fields->>'Asset_4x5_Public_Status' IS DISTINCT FROM 'Ready'
   OR s.fields->>'Final Image URL' IS DISTINCT FROM clip->>'url' OR s.fields->>'Final Image URL' IS DISTINCT FROM render_clip->>'url'
   OR s.fields->>'Asset_4x5_Public_URL' IS DISTINCT FROM clip->>'url' OR clip->>'order' IS DISTINCT FROM count_ok::text OR render_clip->>'order' IS DISTINCT FROM count_ok::text
   OR clip->>'sha256' IS NULL OR clip->>'sha256' IS DISTINCT FROM render_clip->>'sha256'
   OR s.fields->>'Google Drive File ID' IS DISTINCT FROM a.google_drive_file_id
   OR clip->>'googleDriveFileId' IS DISTINCT FROM a.google_drive_file_id OR render_clip->>'googleDriveFileId' IS DISTINCT FROM a.google_drive_file_id
   OR clip->>'mediaAssetRecordId' IS DISTINCT FROM a.airtable_record_id OR render_clip->>'mediaAssetRecordId' IS DISTINCT FROM a.airtable_record_id
   OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false OR a.asset_status IS DISTINCT FROM 'Available'
   OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned' OR a.metadata->>'content_profile_airtable_id' IS DISTINCT FROM cp.airtable_record_id
   OR s.ig_child_container_id IS NOT NULL OR nullif(s.fields->>'FB_Photo_ID','') IS NOT NULL
   THEN RAISE EXCEPTION 'slide or source not exact at order %',count_ok; END IF;
 END LOOP;
 IF count_ok<>8 THEN RAISE EXCEPTION 'incomplete package'; END IF;
 UPDATE public.platform_outputs SET fb_image_publish_mode='Multi-Photo Collage',updated_at=clock_timestamp() WHERE id=o.id RETURNING * INTO STRICT v;
 IF v.fb_image_publish_mode IS DISTINCT FROM 'Multi-Photo Collage'
 OR (to_jsonb(v)-ARRAY['fb_image_publish_mode','updated_at']) IS DISTINCT FROM (to_jsonb(o)-ARRAY['fb_image_publish_mode','updated_at'])
 THEN RAISE EXCEPTION 'unexpected mutation; roll back'; END IF;
END $repair$;
SELECT output_number,fb_image_publish_mode,fb_resolved_publish_mode,publish_retry_eligible,scheduled_post_date,studio_scheduled_at FROM public.platform_outputs WHERE output_number=10993;
