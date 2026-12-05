-- #3096: reconcile stale diagnostic only after recorded system hold release,
-- subsequent authenticated Factory approval, and exact original approved-byte proof.
-- No active hold release, retry rearm, scheduling, approval, provider or slide write.
DO $repair$
DECLARE o public.platform_outputs; v public.platform_outputs; s public.carousel_slides; a public.media_assets;
 e record; x record; receipt jsonb; binding jsonb; mark jsonb; slides_hash text; event_hash text;
 nslides int; ix int; clip jsonb; render_clip jsonb; archived jsonb;
 hashes constant jsonb:='["db183aa47ea85e602d0fc8abc30862534d03a956c5d4136749f06fa38a7df8f5","d284a9815d0096ce401b2ea3f72186d915def6607e45e15556b8649347f30315","905909916f4a09c2531ecee534cd7aa16b537668d94903e77e8a135abe4befd7","c3a9a3838a2a140eeec7f6e7089b57726fb3e70194bc7099cd710c57be3f9449"]';
BEGIN
 SET LOCAL timezone='UTC';
 SET LOCAL lock_timeout='2s';
 FOR x IN SELECT * FROM (VALUES
   (11129,'cad1583f-6ceb-4522-8f5b-bd73383fe10f'::uuid,'recbzkRN1wyWoBjOn','fcfc76933a74fbb2e556ddb78460983f','616bb12d3235025da5fdfb24fb4208b9','c06bbd6421be932f41f5f88e967d1786','2026-11-24T05:12:35.426825Z'::timestamptz,'2026-11-24T05:44:27.946Z','2026-11-24T06:02:30.202Z','Instagram','2026-11-30T09:31:00Z'::timestamptz),
   (11130,'b599cef6-9863-4d11-8760-6d820718d53e'::uuid,'recpycdsTXLBTD5s6','bba0a47403579a66a60c70ec24cb627d','f80d8aec237851ca2a471521651d9a24','171f545f9493200be03f7d27b41918d1','2026-11-24T04:57:04.661829Z'::timestamptz,'2026-11-24T05:44:44.978Z','2026-11-24T06:02:21.837Z','Facebook','2026-12-01T04:06:00Z'::timestamptz)
 ) t(n,id,rid,row_hash,slide_hash,events_hash,released_event,factory_at,approval_at,platform,slot) ORDER BY n LOOP
   SELECT * INTO STRICT o FROM public.platform_outputs WHERE id=x.id AND output_number=x.n AND airtable_record_id=x.rid FOR UPDATE;
   IF md5(to_jsonb(o)::text) IS DISTINCT FROM x.row_hash
   OR o.content_profile_id IS DISTINCT FROM '3d0d5221-9e53-4513-972c-67b70963a97d'::uuid
   OR o.content_item_airtable_id IS DISTINCT FROM 'recMX8tNjBxznRjRW'
   OR o.platform IS DISTINCT FROM x.platform OR o.render_status IS DISTINCT FROM 'Native Photo Route'
   OR o.output_status IS DISTINCT FROM 'Approved for Publishing' OR o.review_status IS DISTINCT FROM 'Approved'
   OR o.publish_status IS DISTINCT FROM 'Ready to Schedule' OR o.publish_method IS DISTINCT FROM 'Automated'
   OR o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS DISTINCT FROM true OR o.publish_retry_eligible IS DISTINCT FROM false
   OR o.publish_hold_reason IS DISTINCT FROM 'Missing plan crop for this output.' OR o.publish_hold_source IS DISTINCT FROM 'pipeline'
   OR o.publish_hold_actor IS DISTINCT FROM 'system' OR o.publish_hold_release_actor IS DISTINCT FROM 'system'
   OR o.publish_hold_set_at IS NULL OR o.publish_hold_released_at IS NULL OR o.publish_hold_released_at<=o.publish_hold_set_at
   OR o.published_at IS NOT NULL OR o.platform_post_url IS NOT NULL OR o.platform_publish_response IS NOT NULL OR o.platform_publish_response_text IS NOT NULL OR o.test_run_id IS NOT NULL
   OR o.scheduled_post_date IS DISTINCT FROM x.slot OR o.studio_scheduled_at IS DISTINCT FROM x.slot OR x.slot>=now()
   OR o.aspect_ratio IS DISTINCT FROM '4:5' OR o.selected_clip_count IS DISTINCT FROM 4 OR o.image_count IS DISTINCT FROM 4
   OR jsonb_array_length(o.selected_assets->'selected_clips') IS DISTINCT FROM 4 OR jsonb_array_length(o.render_clip_list) IS DISTINCT FROM 4
   THEN RAISE EXCEPTION 'exact released crop revision changed %',x.n; END IF;
   SELECT * INTO STRICT e FROM public.platform_output_hold_events WHERE output_record_id=x.rid ORDER BY occurred_at DESC LIMIT 1 FOR SHARE;
   SELECT md5(jsonb_agg(to_jsonb(h) ORDER BY h.occurred_at,h.operation)::text) INTO event_hash FROM public.platform_output_hold_events h WHERE h.output_record_id=x.rid;
   IF event_hash IS DISTINCT FROM x.events_hash OR e.operation IS DISTINCT FROM 'released' OR e.actor IS DISTINCT FROM 'system' OR e.occurred_at IS DISTINCT FROM x.released_event
   THEN RAISE EXCEPTION 'latest historical release unverified %',x.n; END IF;
   receipt:=o.error_messages->'SM_Factory_Supabase_Approval_Receipt';
   binding:=o.error_messages->'Studio_3096_Approved_Crop_Binding_v1';
   IF receipt->>'authority' IS DISTINCT FROM 'supabase' OR receipt->>'actor_provenance' IS DISTINCT FROM 'authenticated_factory_submission'
   OR receipt->>'request_id' IS DISTINCT FROM '5b71b592-82a4-4874-b656-1b58af33676a'
   OR receipt->>'output_record_id' IS DISTINCT FROM x.rid OR receipt->>'output_number' IS DISTINCT FROM x.n::text
   OR receipt->>'profile_record_id' IS DISTINCT FROM 'recT2rbKX3MF7cVFU'
   OR receipt->>'approved_at' IS DISTINCT FROM x.factory_at OR (receipt->>'approved_at')::timestamptz<=e.occurred_at
   OR receipt->>'scheduled' IS DISTINCT FROM 'true' OR receipt->>'published' IS DISTINCT FROM 'false'
   OR (receipt->>'scheduled_for')::timestamptz IS DISTINCT FROM x.slot
   OR o.error_messages->>'Review_Decision_At' IS DISTINCT FROM x.approval_at
   OR binding->>'source' IS DISTINCT FROM 'authenticated Factory final slide approval'
   OR binding->>'approval_request' IS DISTINCT FROM receipt->>'request_id'
   OR binding->'approved_slide_hashes' IS DISTINCT FROM hashes OR binding->>'prior_byte_audit_run' IS DISTINCT FROM '46307969050'
   OR o.error_messages->'SM_Native_Gallery_Preflight_Hold_2294'->>'verification_status' IS DISTINCT FROM 'resolved_for_formal_factory_review'
   OR o.error_messages ? 'Studio_3096_Released_Crop_Diagnostic_v1'
   OR EXISTS(SELECT 1 FROM jsonb_each(o.error_messages) b WHERE b.key IN ('Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Manual_Published_URL','Replace_Transaction_ID','Replace_Fingerprint') AND nullif(btrim(b.value #>> '{}'),'') IS NOT NULL)
   OR coalesce(o.error_messages->>'Publish_Attempt_Count','0')<>'0' OR coalesce(o.error_messages->>'Studio_Publish_Dispatch_Count','0')<>'0'
   OR o.error_messages->'SM_2618_Creative_QA_Hold'->>'publishing_permitted'='false' OR coalesce(o.error_messages->>'Studio_Render_Review_Hold_Active','false')='true'
   THEN RAISE EXCEPTION 'original subsequent approval, crop proof or operation history changed %',x.n; END IF;
   SELECT count(*),md5(jsonb_agg(to_jsonb(t) ORDER BY t.current_order,t.airtable_record_id)::text) INTO nslides,slides_hash
   FROM (SELECT * FROM public.carousel_slides WHERE fields->'PO_Output_ID' @> jsonb_build_array(x.n) AND deleted_from_carousel=false FOR UPDATE) t;
   IF nslides<>4 OR slides_hash IS DISTINCT FROM x.slide_hash THEN RAISE EXCEPTION 'exact approved inventory changed %',x.n; END IF;
   ix:=0;
   FOR s IN SELECT * FROM public.carousel_slides WHERE fields->'PO_Output_ID' @> jsonb_build_array(x.n) AND deleted_from_carousel=false ORDER BY current_order LOOP
     ix:=ix+1; clip:=o.selected_assets->'selected_clips'->(ix-1);render_clip:=o.render_clip_list->(ix-1);
     mark:=s.fields->'SM_Factory_Review_Resolve_2907';
     SELECT * INTO STRICT a FROM public.media_assets WHERE airtable_record_id=s.fields->>'Asset_Family_Key' FOR SHARE;
     IF s.current_order IS DISTINCT FROM ix OR s.fields->'Platform Output' IS DISTINCT FROM jsonb_build_array(x.rid)
     OR s.fields->'PO_Output_ID' IS DISTINCT FROM jsonb_build_array(x.n) OR s.fields->>'Review Status' IS DISTINCT FROM 'Final Approved'
     OR s.fields->'Shared_Asset_Approved' IS DISTINCT FROM 'true'::jsonb OR s.fields->>'Asset_4x5_Public_Status' IS DISTINCT FROM 'Ready'
     OR mark->>'human_images_caption_branding_rights_confirmed' IS DISTINCT FROM 'true'
     OR mark->>'slide_sha256' IS DISTINCT FROM (hashes->>(ix-1))
     OR clip->>'url' IS DISTINCT FROM s.fields->>'Final Image URL' OR render_clip->>'url' IS DISTINCT FROM s.fields->>'Final Image URL'
     OR s.fields->>'Asset_4x5_Public_URL' IS DISTINCT FROM s.fields->>'Final Image URL'
     OR clip->>'order' IS DISTINCT FROM ix::text OR render_clip->>'order' IS DISTINCT FROM ix::text
     OR s.fields->>'Google Drive File ID' IS DISTINCT FROM a.google_drive_file_id
     OR clip->>'googleDriveFileId' IS DISTINCT FROM a.google_drive_file_id OR render_clip->>'googleDriveFileId' IS DISTINCT FROM a.google_drive_file_id
     OR clip->>'mediaAssetRecordId' IS DISTINCT FROM a.airtable_record_id OR render_clip->>'mediaAssetRecordId' IS DISTINCT FROM a.airtable_record_id
     OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false OR a.asset_status IS DISTINCT FROM 'Available'
     OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned' OR a.metadata->>'content_profile_airtable_id' IS DISTINCT FROM 'recT2rbKX3MF7cVFU'
     OR s.ig_child_container_id IS NOT NULL OR nullif(s.fields->>'FB_Photo_ID','') IS NOT NULL
     THEN RAISE EXCEPTION 'source or authenticated approved byte binding changed % order %',x.n,ix; END IF;
   END LOOP;
   IF ix<>4 THEN RAISE EXCEPTION 'incomplete approved package'; END IF;
   -- The original release occurred already. Remove only obsolete reason projection;
   -- preserve disabled retry, historical event ledger, approval and expired clocks.
   archived:=jsonb_build_object('prior_reason',o.publish_hold_reason,'prior_source',o.publish_hold_source,'prior_actor',o.publish_hold_actor,'historical_release_event_at',e.occurred_at,'historical_event_digest',event_hash,'approval_request',receipt->>'request_id','approved_slide_hashes',hashes,'verified_media_run','46878368561','verified_media_commit','f47c892da0e4fc819b5a4608fee06a28dc802f87','no_new_hold_release',true,'retry_authorized',false,'schedule_authorized',false,'provider_writes',0);
   UPDATE public.platform_outputs SET publish_hold_reason=NULL,error_messages=o.error_messages||jsonb_build_object('Studio_3096_Released_Crop_Diagnostic_v1',archived),updated_at=clock_timestamp() WHERE id=o.id RETURNING * INTO STRICT v;
   IF v.publish_hold_reason IS NOT NULL OR v.error_messages IS DISTINCT FROM o.error_messages||jsonb_build_object('Studio_3096_Released_Crop_Diagnostic_v1',archived)
   OR (to_jsonb(v)-ARRAY['publish_hold_reason','updated_at','error_messages']) IS DISTINCT FROM (to_jsonb(o)-ARRAY['publish_hold_reason','updated_at','error_messages'])
   OR (SELECT md5(jsonb_agg(to_jsonb(h) ORDER BY h.occurred_at,h.operation)::text) FROM public.platform_output_hold_events h WHERE h.output_record_id=x.rid) IS DISTINCT FROM event_hash
   THEN RAISE EXCEPTION 'unexpected change; entire pair rolled back'; END IF;
 END LOOP;
END $repair$;
SELECT output_number,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,scheduled_post_date,studio_scheduled_at FROM public.platform_outputs WHERE output_number IN (11129,11130) ORDER BY output_number;
