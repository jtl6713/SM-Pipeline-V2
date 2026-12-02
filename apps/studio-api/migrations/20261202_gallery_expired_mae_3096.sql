-- Four exact original gallery atomic future MAE; no provider calls.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_gallery_expired_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":10014,"id":"4541c005-d145-4cc5-ae7f-791f4d09b7b5","rid":"recQidcyvqmvpwGv7","profile":"recgtK8Z7eNADNtVy","tz":"America/New_York","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"recpmZx0XrDTP2Ry4","platform":"Facebook","type":"Facebook Photo Set","studio_type":"Multi-Image Post","publish_status":"Ready to Schedule","stage":null,"fb_stage":"Ready for Assets","fb_mode":"Multi-Photo Collage","fb_resolved":null,"retry":true,"auto":true,"count":4,"selected_clip_count":4,"approval":"2026-11-17T04:45:13.618Z","note":"held until 2026-12-01T16:30:00.000Z","attempts":null,"dispatch_count":"1","parent":null,"slot":"2026-12-02T00:27:00.000Z","secondary":"2026-12-02T00:27:00.000Z","stable":"b3f6f1a8f6c41618197ee1b4a54d9798","bag":"89a4a5f190f388c1a6fc8413b6d2194f","slide_hash":"0c9d4b5c5b451a876734f322fbf371c5","slides":[{"id":"recx9ojX625TdyDOv","url":"https://media.chicagoshining.com/studio/previews/lettered/recQidcyvqmvpwGv7/0.jpg","child":null,"drive":"1ttJOhVrJoA4KhH1x5vT597cWBc-TA1QI","family":"recHNadyPY81H489l","review":"Final Approved","sha256":"80810214c8ea998b2b5b1d69853dcbc9b567ec22d956a9a4cc92ee8d2e57034c"},{"id":"recWzFcUVsMEToEVB","url":"https://media.chicagoshining.com/studio/previews/lettered/recQidcyvqmvpwGv7/1.jpg","child":null,"drive":"1DZCcO-KJFDLp8DHbDCyfL4MXDBrb-UH-","family":"recdk9bCAKHQNLpWY","review":"Final Approved","sha256":"f0e01c67434840adfb269727c4ff74c3b4a945615534a0880339fbacfa392d94"},{"id":"rec604rMac4VhVF3H","url":"https://media.chicagoshining.com/studio/previews/lettered/recQidcyvqmvpwGv7/2.jpg","child":null,"drive":"15TGRXzkjzL5UBV4_T1ZJYafYWxEBVmU4","family":"recskwBQZRvv0UoAY","review":"Final Approved","sha256":"bc018fc1229d7745bdf255e8c20adb8dcdf470ab91b3832942fd80b6c7eb51db"},{"id":"recVuiBM8RkKOzOfy","url":"https://media.chicagoshining.com/studio/previews/lettered/recQidcyvqmvpwGv7/3.jpg","child":null,"drive":"1g6Je8bI8wOVRxTTlUazupRi0N1RGlQzE","family":"recLirjl9XItcKtRI","review":"Final Approved","sha256":"8892d7f071265d72f486b50389a708a81ad0a0d47d5797b4b96503bf21afe123"}],"reconstruct":false,"missing_render":false,"hashes":["80810214c8ea998b2b5b1d69853dcbc9b567ec22d956a9a4cc92ee8d2e57034c","f0e01c67434840adfb269727c4ff74c3b4a945615534a0880339fbacfa392d94","bc018fc1229d7745bdf255e8c20adb8dcdf470ab91b3832942fd80b6c7eb51db","8892d7f071265d72f486b50389a708a81ad0a0d47d5797b4b96503bf21afe123"],"run":"46758123678","commit":"914a836a7f6015c4a7c5c6211554b48ad4792197","old_historical":true},{"n":10993,"id":"fa0befb8-2fac-4603-aef0-bcf405dc017c","rid":"recX9tOrTfQldqs32","profile":"recgtK8Z7eNADNtVy","tz":"America/New_York","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"recbxdvQZTDm61Ctq","platform":"Facebook","type":"Facebook Photo Set","studio_type":"Multi-Image Post","publish_status":"Ready to Schedule","stage":null,"fb_stage":"Ready for Assets","fb_mode":"Multi-Photo Collage","fb_resolved":null,"retry":false,"auto":true,"count":8,"selected_clip_count":8,"approval":"2026-12-02T12:47:24.616Z","note":null,"attempts":null,"dispatch_count":null,"parent":null,"slot":"2026-12-02T13:03:00.000Z","secondary":"2026-12-02T13:03:00.000Z","stable":"1cddc029a08759077fcd9b6ac7c9f264","bag":"ba094cd5bd7bb27d0cee4be75d47d7a4","slide_hash":"0de1b9c58a3aa2e978469e141ade8bc1","slides":[{"id":"rec81e6763decd115","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3743/gallery-2239/slide-01-be1c0f6934daadba.jpg","child":null,"drive":"1po1UDleSiRaf9Jxow7wWOz4dToJo7snT","family":"recNysDZ8eTEItfhA","review":"Final Approved","sha256":"be1c0f6934daadba31109328f52bf8668550e0613684625f45ca7676b39547b1"},{"id":"rec17aa49b15e22ef","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3743/gallery-2239/slide-02-2b2777b17532f854.jpg","child":null,"drive":"18pB-cjG___DX4gMsuQqAFV23pnGu2mkJ","family":"recwjoNLYRtjdmn4q","review":"Final Approved","sha256":"2b2777b17532f854c03fe708d10192ece5f0b29110411f501edcf66eab2ac272"},{"id":"recfb2eb62e2a9050","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3743/gallery-2239/slide-03-ba57d9d5fbfef1bf.jpg","child":null,"drive":"1TpzJtmtjnjHwU44ODqZtHbGKAqEH0LK1","family":"rec7mAEWKnxpFOeq7","review":"Final Approved","sha256":"ba57d9d5fbfef1bf1c66e6102ff6072ed7e08971c795a0fe534c2900e01cf0f2"},{"id":"rec2d408141f8aec2","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3743/gallery-2239/slide-04-9a63a08fb1c65e4e.jpg","child":null,"drive":"1L7EBh93Ydfjd-2ClufULz6-sU3gN5hmW","family":"recIw5xuV40gaUxds","review":"Final Approved","sha256":"9a63a08fb1c65e4ef6866b000955bc74eecedee3b91f46040c0d3749566abd45"},{"id":"recaae6642783c157","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3743/gallery-2239/slide-05-5b19f87bad4a7992.jpg","child":null,"drive":"1LMI441BJJ7jirsqFBqF6r5IT3lsdlwys","family":"recIdbxeyZ4zCKIbb","review":"Final Approved","sha256":"5b19f87bad4a7992cf97e8e74477e189b3032ed7e96a301c1b4d6e340d69e4c0"},{"id":"rece427778a078c0c","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3743/gallery-2239/slide-06-8fcb89413a954d29.jpg","child":null,"drive":"1_ppTzUIfpobiIxmyorM2g3M2fHe3ezIE","family":"recqVw4ijxhQvuTrD","review":"Final Approved","sha256":"8fcb89413a954d296b96a7ab7f7dae555bf86cc1c0e65c22b961c29e83bb9c4d"},{"id":"rec6f01cad9dab11b","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3743/gallery-2239/slide-07-85d7c338a4df1e95.jpg","child":null,"drive":"1N4f_BAavImhARVHAabl56U3A_1ENSpHP","family":"recLCeoAMCJKbwRrx","review":"Final Approved","sha256":"85d7c338a4df1e95e7b7a8d1a4dd05d32c8317c1b4c3edfc6a12364a1226c781"},{"id":"rec2cf23fc8d856d2","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3743/gallery-2239/slide-08-a13f2cfe636c85e7.jpg","child":null,"drive":"1uoHUL8XGCIPlVN3VWcJxhA11mUjJ2mye","family":"recnDqkyqghKRxJX0","review":"Final Approved","sha256":"a13f2cfe636c85e763a5f88e553f9ba7618c3202bb35710abf8d4970c6fb55a8"}],"reconstruct":false,"missing_render":false,"hashes":["be1c0f6934daadba31109328f52bf8668550e0613684625f45ca7676b39547b1","2b2777b17532f854c03fe708d10192ece5f0b29110411f501edcf66eab2ac272","ba57d9d5fbfef1bf1c66e6102ff6072ed7e08971c795a0fe534c2900e01cf0f2","9a63a08fb1c65e4ef6866b000955bc74eecedee3b91f46040c0d3749566abd45","5b19f87bad4a7992cf97e8e74477e189b3032ed7e96a301c1b4d6e340d69e4c0","8fcb89413a954d296b96a7ab7f7dae555bf86cc1c0e65c22b961c29e83bb9c4d","85d7c338a4df1e95e7b7a8d1a4dd05d32c8317c1b4c3edfc6a12364a1226c781","a13f2cfe636c85e763a5f88e553f9ba7618c3202bb35710abf8d4970c6fb55a8"],"run":"46883574625","commit":"484ab83c1b4a9b433801a4b5ca473b072a3b8c4e","old_historical":false},{"n":11129,"id":"cad1583f-6ceb-4522-8f5b-bd73383fe10f","rid":"recbzkRN1wyWoBjOn","profile":"recT2rbKX3MF7cVFU","tz":"America/Chicago","uuid":"3d0d5221-9e53-4513-972c-67b70963a97d","item":"recMX8tNjBxznRjRW","platform":"Instagram","type":"Instagram Carousel","studio_type":"Carousel","publish_status":"Ready to Schedule","stage":"Ready for Asset Prep","fb_stage":null,"fb_mode":null,"fb_resolved":null,"retry":false,"auto":true,"count":4,"selected_clip_count":4,"approval":"2026-11-24T06:02:30.202Z","note":null,"attempts":null,"dispatch_count":null,"parent":null,"slot":"2026-11-30T09:31:00.000Z","secondary":"2026-11-30T09:31:00.000Z","stable":"e9b513390bfc8e0c9e829fa9db3af7ad","bag":"1a724a5f6d29d0640eaac2f420513698","slide_hash":"616bb12d3235025da5fdfb24fb4208b9","slides":[{"id":"sb-native:2294:11129:01","url":"https://media.chicagoshining.com/studio/previews/repairs/issue2890/chicago-2297/slide-01-db183aa47ea85e60.jpg","child":null,"drive":"1ppf6XelsbB2G060nr2SQAeL6b_Nbcoi1","family":"rec8UDjEJjh6lu5Nb","review":"Final Approved","sha256":"db183aa47ea85e602d0fc8abc30862534d03a956c5d4136749f06fa38a7df8f5"},{"id":"sb-native:2294:11129:02","url":"https://media.chicagoshining.com/studio/previews/repairs/issue2890/chicago-2297/slide-02-d284a9815d0096ce.jpg","child":null,"drive":"1n8GWsMndV-_wn9Ehx9EBJ58WnPUr1bGZ","family":"recWVBThDDGnKH2rF","review":"Final Approved","sha256":"d284a9815d0096ce401b2ea3f72186d915def6607e45e15556b8649347f30315"},{"id":"sb-native:2294:11129:03","url":"https://media.chicagoshining.com/studio/previews/repairs/issue2890/chicago-2297/slide-03-905909916f4a09c2.jpg","child":null,"drive":"1mkueYT43c2CaaWqEhtjIYu8ZMMC913yf","family":"rec2twK3DYhBN5CE8","review":"Final Approved","sha256":"905909916f4a09c2531ecee534cd7aa16b537668d94903e77e8a135abe4befd7"},{"id":"sb-native:2294:11129:04","url":"https://media.chicagoshining.com/studio/previews/repairs/issue2890/chicago-2297/slide-04-c3a9a3838a2a140e.jpg","child":null,"drive":"1CuY46c2vdeBJbWcFesYYog8rJBc-EqEC","family":"rec9VI6eslgaHJEhU","review":"Final Approved","sha256":"c3a9a3838a2a140eeec7f6e7089b57726fb3e70194bc7099cd710c57be3f9449"}],"reconstruct":false,"missing_render":false,"hashes":["db183aa47ea85e602d0fc8abc30862534d03a956c5d4136749f06fa38a7df8f5","d284a9815d0096ce401b2ea3f72186d915def6607e45e15556b8649347f30315","905909916f4a09c2531ecee534cd7aa16b537668d94903e77e8a135abe4befd7","c3a9a3838a2a140eeec7f6e7089b57726fb3e70194bc7099cd710c57be3f9449"],"run":"46878368561","commit":"f47c892da0e4fc819b5a4608fee06a28dc802f87","old_historical":false},{"n":11130,"id":"b599cef6-9863-4d11-8760-6d820718d53e","rid":"recpycdsTXLBTD5s6","profile":"recT2rbKX3MF7cVFU","tz":"America/Chicago","uuid":"3d0d5221-9e53-4513-972c-67b70963a97d","item":"recMX8tNjBxznRjRW","platform":"Facebook","type":"Facebook Photo Set","studio_type":"Multi-Image Post","publish_status":"Ready to Schedule","stage":null,"fb_stage":"Ready for Assets","fb_mode":"Multi-Photo Collage","fb_resolved":null,"retry":false,"auto":true,"count":4,"selected_clip_count":4,"approval":"2026-11-24T06:02:21.837Z","note":null,"attempts":null,"dispatch_count":null,"parent":null,"slot":"2026-12-01T04:06:00.000Z","secondary":"2026-12-01T04:06:00.000Z","stable":"8419010ae3a5a0a9d67cce55051aa6c0","bag":"7a247f2ae260862c2de24c25f2d72953","slide_hash":"f80d8aec237851ca2a471521651d9a24","slides":[{"id":"sb-native:2294:11130:01","url":"https://media.chicagoshining.com/studio/previews/repairs/issue2890/chicago-2297/slide-01-db183aa47ea85e60.jpg","child":null,"drive":"1ppf6XelsbB2G060nr2SQAeL6b_Nbcoi1","family":"rec8UDjEJjh6lu5Nb","review":"Final Approved","sha256":"db183aa47ea85e602d0fc8abc30862534d03a956c5d4136749f06fa38a7df8f5"},{"id":"sb-native:2294:11130:02","url":"https://media.chicagoshining.com/studio/previews/repairs/issue2890/chicago-2297/slide-02-d284a9815d0096ce.jpg","child":null,"drive":"1n8GWsMndV-_wn9Ehx9EBJ58WnPUr1bGZ","family":"recWVBThDDGnKH2rF","review":"Final Approved","sha256":"d284a9815d0096ce401b2ea3f72186d915def6607e45e15556b8649347f30315"},{"id":"sb-native:2294:11130:03","url":"https://media.chicagoshining.com/studio/previews/repairs/issue2890/chicago-2297/slide-03-905909916f4a09c2.jpg","child":null,"drive":"1mkueYT43c2CaaWqEhtjIYu8ZMMC913yf","family":"rec2twK3DYhBN5CE8","review":"Final Approved","sha256":"905909916f4a09c2531ecee534cd7aa16b537668d94903e77e8a135abe4befd7"},{"id":"sb-native:2294:11130:04","url":"https://media.chicagoshining.com/studio/previews/repairs/issue2890/chicago-2297/slide-04-c3a9a3838a2a140e.jpg","child":null,"drive":"1CuY46c2vdeBJbWcFesYYog8rJBc-EqEC","family":"rec9VI6eslgaHJEhU","review":"Final Approved","sha256":"c3a9a3838a2a140eeec7f6e7089b57726fb3e70194bc7099cd710c57be3f9449"}],"reconstruct":false,"missing_render":false,"hashes":["db183aa47ea85e602d0fc8abc30862534d03a956c5d4136749f06fa38a7df8f5","d284a9815d0096ce401b2ea3f72186d915def6607e45e15556b8649347f30315","905909916f4a09c2531ecee534cd7aa16b537668d94903e77e8a135abe4befd7","c3a9a3838a2a140eeec7f6e7089b57726fb3e70194bc7099cd710c57be3f9449"],"run":"46878368561","commit":"f47c892da0e4fc819b5a4608fee06a28dc802f87","old_historical":false}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; slide_digest text; slide_count integer; archive_slides jsonb; slide public.carousel_slides; asset public.media_assets; v jsonb; clips jsonb; manifest jsonb; next_fields jsonb; next_media jsonb; next_render jsonb; idx integer; updated public.platform_outputs;
 pending_key constant text:='Studio_3096_Gallery_Expired_MAE_Pending_v1';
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
 OR old.platform IS DISTINCT FROM s->>'platform' OR old.platform_output_type IS DISTINCT FROM s->>'type' OR old.studio_output_type IS DISTINCT FROM s->>'studio_type' OR old.fb_image_publish_mode IS DISTINCT FROM s->>'fb_mode' OR old.fb_resolved_publish_mode IS DISTINCT FROM s->>'fb_resolved'
 OR old.aspect_ratio IS DISTINCT FROM '4:5' OR (CASE WHEN (s->>'reconstruct')::boolean THEN old.selected_assets IS NOT NULL OR old.render_clip_list IS NOT NULL ELSE old.selected_assets->>'aspect_ratio' IS DISTINCT FROM '4:5' END)
 OR old.selected_clip_count IS DISTINCT FROM (s->>'count')::integer OR old.image_count IS DISTINCT FROM (s->>'count')::integer
 OR old.publish_retry_eligible IS DISTINCT FROM (CASE WHEN old.error_messages ? pending_key THEN false ELSE (s->>'retry')::boolean END) OR old.auto_publish_enabled IS DISTINCT FROM (CASE WHEN old.error_messages ? pending_key THEN false ELSE (s->>'auto')::boolean END) OR old.do_not_publish IS DISTINCT FROM false
 OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR old.publish_method IS DISTINCT FROM 'Automated' OR old.publish_status IS DISTINCT FROM s->>'publish_status'
 OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
 OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
 OR (old.error_messages ? proof_key) IS DISTINCT FROM (s->>'old_historical')::boolean OR (old.error_messages ? receipt_key) IS DISTINCT FROM (s->>'old_historical')::boolean OR old.error_messages ?| ARRAY['Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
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
    OR slide.fields->>'Final Image URL' IS DISTINCT FROM (v->>'url')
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
 OR p_receipt->>'qualification_run' IS DISTINCT FROM s->>'run' OR p_receipt->>'qualification_commit' IS DISTINCT FROM s->>'commit'
 OR p_receipt->'prior_reservation'->>'scheduled_iso' IS DISTINCT FROM s->>'slot'
 OR coalesce(p_receipt->'prior_reservation'->>'fencing_generation','') !~ '^[1-9][0-9]*
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('expired-gallery-mae-3096:'||(s->>'rid')||':'||(s->'hashes'->>0))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz<'2026-12-02T15:26:47.917Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()-interval '1 hour'
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-02T15:26:47.917Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,auto_publish_enabled=false,publish_retry_eligible=false,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  -- Preserve every prior scheduling/approval record; only replace the active qualification/receipt pointer.
  bag:=(old.error_messages-pending_key-proof_key-receipt_key)||jsonb_build_object('Studio_3096_Gallery_Expired_Archived_v1',jsonb_build_object('original_bag',old.error_messages-pending_key,'prior_reservation',p_receipt->'prior_reservation','historical_nonpublication_proved',false));
  manifest:=old.selected_assets;next_render:=old.render_clip_list;
  next_media:=to_jsonb(old)||jsonb_build_object('selected_assets',manifest,'render_clip_list',next_render);
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-02T15:26:47.917Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit',s->>'commit','workflow_run',s->>'run',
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
REVOKE ALL ON FUNCTION public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;

 OR (p_receipt->'prior_reservation'->>'fencing_generation')::bigint >= (p_receipt->>'fencing_generation')::bigint
 OR coalesce(p_receipt->'prior_reservation'->>'reservation_id','') NOT LIKE (s->>'rid')||'::%'
 OR nullif(p_receipt->'prior_reservation'->>'committed_timestamp','') IS NULL
 OR ((s->>'old_historical')::boolean AND (old.error_messages->receipt_key->>'reservation_id' IS DISTINCT FROM p_receipt->'prior_reservation'->>'reservation_id' OR old.error_messages->receipt_key->>'fencing_generation' IS DISTINCT FROM p_receipt->'prior_reservation'->>'fencing_generation'))
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('expired-gallery-mae-3096:'||(s->>'rid')||':'||(s->'hashes'->>0))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz<'2026-12-02T15:26:47.917Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-02T15:26:47.917Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,auto_publish_enabled=false,publish_retry_eligible=false,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  SELECT jsonb_agg(jsonb_build_object('slide_id',cs.airtable_record_id,'order',cs.current_order,'typed_child',cs.ig_child_container_id,'original_fields',cs.fields) ORDER BY cs.current_order) INTO archive_slides FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND cs.deleted_from_carousel=false;
  SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) INTO bag FROM jsonb_each(old.error_messages-pending_key) e WHERE e.key !~ '^IG_Carousel_' AND e.key NOT IN ('Studio_RetryPending_AP3C_SafetyHold_20261121');
  bag:=bag||jsonb_build_object('Studio_3096_Gallery_Expired_Archived_v1',jsonb_build_object('original_bag',old.error_messages-pending_key,'original_slides',archive_slides,'original_stage',old.ig_carousel_status,'original_publish_status',old.publish_status,'original_retry',s->'retry','original_auto',s->'auto','provider_readonly_run',CASE WHEN (s->>'reconstruct')::boolean THEN NULL ELSE '46659952097' END,'media_run','46899669686','historical_nonpublication_proved',false));
  IF (s->>'reconstruct')::boolean THEN
   manifest:=jsonb_build_object('authority','legacy_approved_slide_reconstruction','aspect_ratio','4:5','selected_clip_count',slide_count,'selected_clips',clips,'source_audit_run','46899669686','original_request_association_verified',false,'publication_authorized',false);
   next_render:=clips;
  ELSE manifest:=old.selected_assets;next_render:=old.render_clip_list; END IF;
  FOR v IN SELECT value FROM jsonb_array_elements(s->'slides') LOOP
   SELECT * INTO STRICT slide FROM public.carousel_slides cs WHERE cs.airtable_record_id=v->>'id' FOR UPDATE;
   next_fields:=slide.fields;
   IF old.platform='Instagram' AND v->>'child' IS NOT NULL THEN
     SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) INTO next_fields FROM jsonb_each(next_fields) e WHERE e.key !~ '^IG_Child_Container_' AND e.key<>'IG_Carousel_Item_Ready';
   END IF;
   IF (s->>'reconstruct')::boolean THEN
    next_fields:=next_fields||jsonb_build_object('Google Drive File ID',v->>'drive','Asset_Family_Key',v->>'family','Studio_3096_Gallery_Expired_Provenance_v1',jsonb_build_object('audit_run','46899669686','approved_public_sha256',v->>'sha256','drive_sha256',v->>'drive_sha256','publication_authorized',false,'source_request_link_created',false));
   END IF;
   UPDATE public.carousel_slides cs SET fields=next_fields,ig_child_container_id=NULL,updated_at=clock_timestamp() WHERE cs.airtable_record_id=v->>'id';
   IF NOT FOUND THEN RAISE EXCEPTION 'exact gallery slide changed'; END IF;
  END LOOP;
  next_media:=to_jsonb(old)||jsonb_build_object('selected_assets',manifest,'render_clip_list',next_render);
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-02T15:26:47.917Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit','3b02582ec899f7ab27e9672ef3c82652ce3d0edb','workflow_run','46899669686',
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
REVOKE ALL ON FUNCTION public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
