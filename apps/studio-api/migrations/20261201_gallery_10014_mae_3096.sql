-- #3096 exact #10014 original approved Facebook collage atomic future MAE. No provider call.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_gallery_10014_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":10014,"id":"4541c005-d145-4cc5-ae7f-791f4d09b7b5","rid":"recQidcyvqmvpwGv7","profile":"recgtK8Z7eNADNtVy","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"recpmZx0XrDTP2Ry4","platform":"Facebook","type":"Facebook Photo Set","publish_status":"Ready to Schedule","stage":null,"fb_stage":"Ready for Assets","auto":true,"retry":null,"count":4,"selected_clip_count":4,"reconstruct":true,"missing_render":true,"approval":"2026-11-17T04:45:13.618Z","note":"held until 2026-12-01T16:30:00.000Z","attempts":null,"dispatch_count":"1","parent":null,"slot":"2026-12-01T16:30:00.000Z","secondary":null,"stable":"609d7d5bcd00694040ddf7260f01f195","bag":"ab6955257d653ea78dbd20cc1a972eed","slide_hash":"c03248a7e386dc171136337ba838437b","tz":"America/New_York","hashes":["80810214c8ea998b2b5b1d69853dcbc9b567ec22d956a9a4cc92ee8d2e57034c","f0e01c67434840adfb269727c4ff74c3b4a945615534a0880339fbacfa392d94","bc018fc1229d7745bdf255e8c20adb8dcdf470ab91b3832942fd80b6c7eb51db","8892d7f071265d72f486b50389a708a81ad0a0d47d5797b4b96503bf21afe123"],"slides":[{"id":"recx9ojX625TdyDOv","family":"recHNadyPY81H489l","drive":"1ttJOhVrJoA4KhH1x5vT597cWBc-TA1QI","sha256":"80810214c8ea998b2b5b1d69853dcbc9b567ec22d956a9a4cc92ee8d2e57034c","drive_sha256":"9095a49802c58a8cde961d5c4703817bda9145e4d3913e0eb7050ee6588a81e4","child":null},{"id":"recWzFcUVsMEToEVB","family":"recdk9bCAKHQNLpWY","drive":"1DZCcO-KJFDLp8DHbDCyfL4MXDBrb-UH-","sha256":"f0e01c67434840adfb269727c4ff74c3b4a945615534a0880339fbacfa392d94","drive_sha256":"e7dd3e653e07c01b83203de1ccbdcb1738db0d11b7a8a857084e387ff21eef0e","child":null},{"id":"rec604rMac4VhVF3H","family":"recskwBQZRvv0UoAY","drive":"15TGRXzkjzL5UBV4_T1ZJYafYWxEBVmU4","sha256":"bc018fc1229d7745bdf255e8c20adb8dcdf470ab91b3832942fd80b6c7eb51db","drive_sha256":"e01e0de0be04609adbada3788d1e9fcb5441ba4455b5969224df73085eeea4ac","child":null},{"id":"recVuiBM8RkKOzOfy","family":"recLirjl9XItcKtRI","drive":"1g6Je8bI8wOVRxTTlUazupRi0N1RGlQzE","sha256":"8892d7f071265d72f486b50389a708a81ad0a0d47d5797b4b96503bf21afe123","drive_sha256":"ff4b03d8d5125fe988ad77f45119347235c5cb2690cf6eaa5cd7d8a7f42a150f","child":null}]}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; slide_digest text; slide_count integer; archive_slides jsonb; slide public.carousel_slides; asset public.media_assets; v jsonb; clips jsonb; manifest jsonb; next_fields jsonb; next_media jsonb; next_render jsonb; idx integer; updated public.platform_outputs;
 pending_key constant text:='Studio_3096_Gallery_10014_MAE_Pending_v1';
 receipt_key constant text:='Studio_3096_Historical_MAE_Receipt';
 proof_key constant text:='Studio_3096_Historical_Qualification';
BEGIN
 SELECT value INTO s FROM jsonb_array_elements(scope) WHERE value->>'id'=p_id::text;
 IF s IS NULL OR p_expected_updated_at IS NULL OR jsonb_typeof(p_expected_bag) IS DISTINCT FROM 'object' OR octet_length(p_expected_bag::text)>65536 THEN RETURN; END IF;
 SELECT o.* INTO old FROM public.platform_outputs o WHERE o.id=p_id FOR UPDATE;
 IF NOT FOUND OR old.updated_at IS DISTINCT FROM p_expected_updated_at OR old.error_messages IS DISTINCT FROM p_expected_bag
 OR md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','updated_at','auto_publish_enabled','publish_retry_eligible'])::text) IS DISTINCT FROM s->>'stable'
 OR md5((old.error_messages-pending_key)::text) IS DISTINCT FROM s->>'bag'
 OR old.output_number IS DISTINCT FROM (s->>'n')::integer OR old.airtable_record_id IS DISTINCT FROM s->>'rid'
 OR old.content_item_airtable_id IS DISTINCT FROM s->>'item' OR old.content_profile_id IS DISTINCT FROM (s->>'uuid')::uuid
 OR old.platform IS DISTINCT FROM s->>'platform' OR old.platform_output_type IS DISTINCT FROM s->>'type'
 OR old.fb_image_publish_mode IS DISTINCT FROM 'Multi-Photo Collage' OR old.fb_resolved_publish_mode IS NOT NULL
 OR old.aspect_ratio IS DISTINCT FROM '4:5' OR (CASE WHEN (s->>'reconstruct')::boolean THEN old.selected_assets IS NOT NULL OR old.render_clip_list IS NOT NULL ELSE old.selected_assets->>'aspect_ratio' IS DISTINCT FROM '4:5' END)
 OR old.selected_clip_count IS DISTINCT FROM (s->>'count')::integer OR old.image_count IS DISTINCT FROM (s->>'count')::integer
 OR old.publish_retry_eligible IS DISTINCT FROM (CASE WHEN old.error_messages ? pending_key THEN false ELSE (s->>'retry')::boolean END) OR old.auto_publish_enabled IS DISTINCT FROM (CASE WHEN old.error_messages ? pending_key THEN false ELSE (s->>'auto')::boolean END) OR old.do_not_publish IS DISTINCT FROM false
 OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR old.publish_method IS DISTINCT FROM 'Automated' OR old.publish_status IS DISTINCT FROM s->>'publish_status'
 OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
 OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
 OR old.error_messages ?| ARRAY[proof_key,receipt_key,'Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles cp WHERE cp.id=old.content_profile_id AND cp.airtable_record_id=s->>'profile')
 THEN RETURN; END IF;
 prior:=old.error_messages->pending_key;
 IF old.error_messages->>'Review_Decision_At' IS DISTINCT FROM s->>'approval'
 OR old.error_messages->>'Studio_Publish_Dispatch_Note' IS DISTINCT FROM s->>'note'
 OR old.error_messages->>'Publish_Attempt_Count' IS DISTINCT FROM s->>'attempts'
 OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS DISTINCT FROM s->>'dispatch_count'
 OR old.ig_carousel_status IS DISTINCT FROM s->>'stage' OR old.fb_publish_status IS DISTINCT FROM s->>'fb_stage'
 OR old.error_messages->>'IG_Carousel_Parent_Container_ID' IS DISTINCT FROM s->>'parent'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','Manual_Published_URL','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID','Replace_Transaction_ID','Replace_Fingerprint']) k WHERE nullif(btrim(old.error_messages->>k),'') IS NOT NULL)
 THEN RETURN; END IF;
 -- Lock and recheck the exact previously observed linked final-approved inventory.
 SELECT count(*),md5(jsonb_agg(to_jsonb(sl) order by sl.current_order,sl.airtable_record_id)::text) INTO slide_count,slide_digest
 FROM (SELECT * FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND cs.deleted_from_carousel=false FOR UPDATE) sl;
 IF slide_count IS DISTINCT FROM (s->>'count')::integer OR slide_digest IS DISTINCT FROM s->>'slide_hash' THEN RETURN; END IF;
 clips:='[]'::jsonb;idx:=0;
 FOR v IN SELECT value FROM jsonb_array_elements(s->'slides') LOOP
  idx:=idx+1;
  SELECT * INTO slide FROM public.carousel_slides cs WHERE cs.airtable_record_id=v->>'id' FOR UPDATE;
  IF NOT FOUND OR slide.deleted_from_carousel IS DISTINCT FROM false OR slide.current_order IS DISTINCT FROM idx
    OR slide.fields->'PO_Output_ID' IS DISTINCT FROM jsonb_build_array(old.output_number)
    OR slide.fields->'Platform Output' IS DISTINCT FROM jsonb_build_array(old.airtable_record_id)
    OR slide.fields->>'Slide Number' IS DISTINCT FROM idx::text
    OR slide.fields->>'Final Image URL' IS DISTINCT FROM ('https://media.chicagoshining.com/studio/previews/lettered/'||old.airtable_record_id||'/'||(idx-1)||'.jpg')
    OR slide.fields->>'Asset_4x5_Public_URL' IS DISTINCT FROM slide.fields->>'Final Image URL'
    OR slide.fields->>'Review Status' IS DISTINCT FROM 'Final Approved'
    OR slide.fields->'Shared_Asset_Approved' IS DISTINCT FROM 'true'::jsonb OR slide.fields->>'Asset_4x5_Public_Status' IS DISTINCT FROM 'Ready'
    OR slide.ig_child_container_id IS DISTINCT FROM v->>'child' OR slide.fields->>'IG_Child_Container_ID' IS DISTINCT FROM v->>'child'
    OR (CASE WHEN (s->>'reconstruct')::boolean THEN
          slide.fields->>'Google Drive File ID' IS NOT NULL OR slide.fields->>'Asset_Family_Key' IS NOT NULL OR
          substring(slide.fields->>'Asset_4x5_File_URL' from '^https://drive[.]google[.]com/file/d/([A-Za-z0-9_-]+)/view') IS DISTINCT FROM v->>'drive'
        ELSE slide.fields->>'Google Drive File ID' IS DISTINCT FROM v->>'drive' OR slide.fields->>'Asset_Family_Key' IS DISTINCT FROM v->>'family' END)
    OR EXISTS(SELECT 1 FROM unnest(ARRAY['IG_Carousel_Child_Container_ID','FB_Photo_ID','Platform_Media_ID']) k WHERE nullif(btrim(slide.fields->>k),'') IS NOT NULL)
  THEN RETURN; END IF;
  SELECT * INTO asset FROM public.media_assets a WHERE a.airtable_record_id=v->>'family' FOR SHARE;
  IF NOT FOUND OR asset.active IS DISTINCT FROM true OR asset.do_not_use IS DISTINCT FROM false OR asset.asset_status IS DISTINCT FROM 'Available'
    OR asset.google_drive_file_id IS DISTINCT FROM v->>'drive' OR asset.metadata->>'rights_status' IS DISTINCT FROM 'Owned'
    OR asset.metadata->>'content_profile_airtable_id' IS DISTINCT FROM s->>'profile' THEN RETURN; END IF;
  clips:=clips||jsonb_build_array(jsonb_build_object('order',idx,'url',slide.fields->>'Final Image URL','googleDriveFileId',v->>'drive','mediaAssetRecordId',v->>'family','aspect_ratio','4:5','source','legacy_approved_slide_reconstruction'));
 END LOOP;
 IF idx<>slide_count THEN RETURN; END IF;
 IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'version' IS DISTINCT FROM '3096-historical-mae-v1'
 OR p_receipt->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR p_receipt->>'output_record_id' IS DISTINCT FROM s->>'rid' OR p_receipt->>'profile_record_id' IS DISTINCT FROM s->>'profile'
 OR p_receipt->>'platform' IS DISTINCT FROM s->>'platform' OR p_receipt->>'output_type' IS DISTINCT FROM s->>'type'
 OR p_receipt->>'qualification_run' IS DISTINCT FROM '46758123678' OR p_receipt->>'qualification_commit' IS DISTINCT FROM '914a836a7f6015c4a7c5c6211554b48ad4792197'
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('gallery-10014-mae-3096:'||(s->>'rid')||':'||(s->'hashes'->>0))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz<'2026-12-01T22:19:02.940Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz
   OR clock_at>(p_receipt->>'planned_at')::timestamptz+interval '31 days'
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-01T22:19:02.940Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,auto_publish_enabled=false,publish_retry_eligible=false,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  SELECT jsonb_agg(jsonb_build_object('slide_id',cs.airtable_record_id,'order',cs.current_order,'typed_child',cs.ig_child_container_id,'original_fields',cs.fields) ORDER BY cs.current_order) INTO archive_slides FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND cs.deleted_from_carousel=false;
  SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) INTO bag FROM jsonb_each(old.error_messages-pending_key) e WHERE e.key !~ '^IG_Carousel_' AND e.key NOT IN ('Studio_RetryPending_AP3C_SafetyHold_20261121');
  bag:=bag||jsonb_build_object('Studio_3096_Gallery_10014_Archived_v1',jsonb_build_object('original_bag',old.error_messages-pending_key,'original_slides',archive_slides,'original_stage',old.ig_carousel_status,'original_publish_status',old.publish_status,'original_retry',s->'retry','original_auto',s->'auto','provider_readonly_run',CASE WHEN (s->>'reconstruct')::boolean THEN NULL ELSE '46659952097' END,'media_run','46758123678','historical_nonpublication_proved',false));
  IF (s->>'reconstruct')::boolean THEN
   manifest:=jsonb_build_object('authority','legacy_approved_slide_reconstruction','aspect_ratio','4:5','selected_clip_count',slide_count,'selected_clips',clips,'source_audit_run','46758123678','original_request_association_verified',false,'publication_authorized',false);
   next_render:=clips;
  ELSE manifest:=old.selected_assets;next_render:=old.render_clip_list; END IF;
  FOR v IN SELECT value FROM jsonb_array_elements(s->'slides') LOOP
   SELECT * INTO STRICT slide FROM public.carousel_slides cs WHERE cs.airtable_record_id=v->>'id' FOR UPDATE;
   next_fields:=slide.fields;
   IF old.platform='Instagram' AND v->>'child' IS NOT NULL THEN
     SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) INTO next_fields FROM jsonb_each(next_fields) e WHERE e.key !~ '^IG_Child_Container_' AND e.key<>'IG_Carousel_Item_Ready';
   END IF;
   IF (s->>'reconstruct')::boolean THEN
    next_fields:=next_fields||jsonb_build_object('Google Drive File ID',v->>'drive','Asset_Family_Key',v->>'family','Studio_3096_Gallery_10014_Provenance_v1',jsonb_build_object('audit_run','46758123678','approved_public_sha256',v->>'sha256','drive_sha256',v->>'drive_sha256','publication_authorized',false,'source_request_link_created',false));
   END IF;
   UPDATE public.carousel_slides cs SET fields=next_fields,ig_child_container_id=NULL,updated_at=clock_timestamp() WHERE cs.airtable_record_id=v->>'id';
   IF NOT FOUND THEN RAISE EXCEPTION 'exact gallery slide changed'; END IF;
  END LOOP;
  next_media:=to_jsonb(old)||jsonb_build_object('selected_assets',manifest,'render_clip_list',next_render);
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-01T22:19:02.940Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit','914a836a7f6015c4a7c5c6211554b48ad4792197','workflow_run','46758123678',
    'historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
    'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',s->'hashes'),
    'media',(SELECT jsonb_object_agg(k,next_media->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k),
    'original_history',bag);
  UPDATE public.platform_outputs o SET publish_retry_eligible=true,auto_publish_enabled=true,selected_assets=manifest,render_clip_list=next_render,
   publish_status='Ready to Schedule',ig_carousel_status=CASE WHEN old.platform='Instagram' THEN 'Ready for Asset Prep' ELSE old.ig_carousel_status END,
   ig_carousel_child_count=CASE WHEN old.platform='Instagram' THEN slide_count ELSE old.ig_carousel_child_count END,
   ig_carousel_children_ready_count=CASE WHEN old.platform='Instagram' THEN 0 ELSE old.ig_carousel_children_ready_count END,
   updated_at=clock_timestamp(),error_messages=bag||jsonb_build_object(proof_key,proof,receipt_key,p_receipt)
   WHERE o.id=old.id RETURNING o.* INTO updated;
  IF NOT FOUND OR updated.publish_retry_eligible IS DISTINCT FROM true OR updated.auto_publish_enabled IS DISTINCT FROM true
   OR updated.selected_assets IS DISTINCT FROM manifest OR updated.render_clip_list IS DISTINCT FROM next_render
   OR updated.publish_status IS DISTINCT FROM 'Ready to Schedule'
   OR updated.error_messages IS DISTINCT FROM bag||jsonb_build_object(proof_key,proof,receipt_key,p_receipt)
   OR (to_jsonb(updated)-ARRAY['selected_assets','render_clip_list','selected_assets_text','render_clip_list_text','publish_status','ig_carousel_status','ig_carousel_child_count','ig_carousel_children_ready_count','publish_retry_eligible','auto_publish_enabled','error_messages','updated_at']) IS DISTINCT FROM
      (to_jsonb(old)-ARRAY['selected_assets','render_clip_list','selected_assets_text','render_clip_list_text','publish_status','ig_carousel_status','ig_carousel_child_count','ig_carousel_children_ready_count','publish_retry_eligible','auto_publish_enabled','error_messages','updated_at'])
   OR (old.platform='Instagram' AND (updated.ig_carousel_status IS DISTINCT FROM 'Ready for Asset Prep' OR updated.ig_carousel_child_count IS DISTINCT FROM slide_count OR updated.ig_carousel_children_ready_count IS DISTINCT FROM 0))
  THEN RAISE EXCEPTION 'gallery finalization invariant changed'; END IF;
  RETURN QUERY SELECT updated.id;
 ELSE RETURN; END IF;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_gallery_10014_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_gallery_10014_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
