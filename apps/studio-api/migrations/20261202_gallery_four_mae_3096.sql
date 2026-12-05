-- Four exact original gallery atomic future MAE; no provider calls.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_gallery_four_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":9332,"id":"007a3cd7-07bc-4d07-8d1c-a727bad6279a","rid":"recG65NwoAovLyKzP","profile":"recgtK8Z7eNADNtVy","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"reckL3OMAJh5ZrXaa","platform":"Facebook","type":"Facebook Photo Set","studio_type":"Multi-Image Post","publish_status":"Ready to Schedule","stage":null,"fb_stage":"Ready for Assets","auto":true,"retry":null,"count":4,"selected_clip_count":4,"reconstruct":true,"missing_render":true,"approval":"2026-11-17T05:36:34.216Z","note":"held until 2026-12-02T10:30:00.000Z","attempts":null,"dispatch_count":"1","parent":null,"slot":"2026-12-02T10:30:00.000Z","secondary":null,"stable":"74a7f02dbd4bad6e75734fce35bfc357","bag":"a14d56369dce0da3cac9fc14f75dc1b5","slide_hash":"b103e1bd65ec5f3b7be5061079d98c6e","fb_mode":"Multi-Photo Collage","fb_resolved":null,"tz":"America/New_York","hashes":["b377e775ad24c4cf8d0e118cf72725240a121e73708c66ceea486273a3f998e7","3dbbaf94fd96bfaa7f75f7a54f229a6105794f3aba867e4c5a80ea128c8bd748","3eb23728ce5a65b4802ffecb994c437f640b87d7d803ef427060d68fc0ac1e62","1bab507a11a64c027af6e34a5cd6af8641143eaebe0448126be6d4416106432c"],"slides":[{"id":"recz6rkG99TUkSEaf","family":"recDdh1sNoScP4RpP","drive":"1I2qbD4cf5SNeRHP3vDtxBVUZfHNw4-g-","sha256":"b377e775ad24c4cf8d0e118cf72725240a121e73708c66ceea486273a3f998e7","drive_sha256":"2c66c7afbbe6727d3b57abb70c569376e96f74e6beb0b0b009295d0ca319f261","child":null},{"id":"rechawPoXA9AAMrQ1","family":"recgUijoQpNlTWdtx","drive":"1GlhgtB60oT8ilgGArFezW7yKdwXhf02n","sha256":"3dbbaf94fd96bfaa7f75f7a54f229a6105794f3aba867e4c5a80ea128c8bd748","drive_sha256":"9394340ee9fec02fa024c4d89c423b336500d9b6165266312aa21ad051d07ca7","child":null},{"id":"recDPgs10DIpFXzjr","family":"recjA3RYQt07qMzy7","drive":"18TyS50zPlaqdNAm5D3uod-ca-yD6Egsg","sha256":"3eb23728ce5a65b4802ffecb994c437f640b87d7d803ef427060d68fc0ac1e62","drive_sha256":"4c3b47bf4d6f99ecbf3d62ca7ff58abaff7453a4159a878c4c972a0b6bb3111b","child":null},{"id":"recEJIO3iIjoidkFu","family":"recLCzNVblHdZEwdW","drive":"1cLzqA8RwkxspKaKsJ5XDNabQ5fGRSs_b","sha256":"1bab507a11a64c027af6e34a5cd6af8641143eaebe0448126be6d4416106432c","drive_sha256":"073024f4b385ac367d2b69b2817c9e02ba50545bffafe6db428b375bb9e1bfa6","child":null}]},{"n":9930,"id":"6f057e31-73e5-4eb3-9c4c-ce5d9c802d7d","rid":"recJFaMHOB1bOclk1","profile":"recgtK8Z7eNADNtVy","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"recUOBwwryPAt1jxc","platform":"Instagram","type":"Instagram Carousel","studio_type":"Carousel","publish_status":"Ready to Schedule","stage":"Ready for Asset Prep","fb_stage":null,"auto":true,"retry":null,"count":4,"selected_clip_count":4,"reconstruct":true,"missing_render":true,"approval":"2026-11-17T04:44:40.439Z","note":"held until 2026-12-01T21:30:00.000Z","attempts":null,"dispatch_count":"1","parent":null,"slot":"2026-12-01T21:30:00.000Z","secondary":null,"stable":"627eef378fa622ff75f1ea571348d9c4","bag":"43acbd639d6128d5c32eff06881bf354","slide_hash":"b0a5826947f250a79879c0fb72022326","fb_mode":null,"fb_resolved":null,"tz":"America/New_York","hashes":["cf45015afd615ef16779584ea7f240133738669fde7b79caac53aa168bd17964","449f14b15259ba120cf2e4ba536e6d8fc5ab2108ba212dadb19d3a3aaf3b498c","2857674d7e79af8ebc66ef87cb8cec4d344d6b6f0580e5ae79dc5a558c52649d","5060fe67320f67b3f91e570d9b215a8625f2132084278ec8407802fed7bf2d27"],"slides":[{"id":"recQnTsookZKA3wqq","family":"recRjt514P4t0PFf6","drive":"1UzrJ0gAqEzvSvhD6KSNDTnjeiYPonFck","sha256":"cf45015afd615ef16779584ea7f240133738669fde7b79caac53aa168bd17964","drive_sha256":"c4e910ece2ed9deca799382236cccac15e01384ee6c7015392814b748dbab3e1","child":null},{"id":"recWKCULKFGn8NUc8","family":"recSkJAgdEV7ROigI","drive":"1OoMW0d2vRnyk2-r1pPz-QLj9MHtWpJbC","sha256":"449f14b15259ba120cf2e4ba536e6d8fc5ab2108ba212dadb19d3a3aaf3b498c","drive_sha256":"29defe92733bdc93c24a155b4b6fbc51a3128d5c87a31c0c059fe6cf1ba46a10","child":null},{"id":"recjNoYTiRd6YgH6G","family":"recxztutWSUjhW8YE","drive":"1MB5V15WmQ9oSTH-HrjgpjFeF5m5J-J8I","sha256":"2857674d7e79af8ebc66ef87cb8cec4d344d6b6f0580e5ae79dc5a558c52649d","drive_sha256":"091b95d1aef9755042cbe568ebb7bcdc0a3acf95bc50c3108dc7a1b0a93b5abc","child":null},{"id":"recO1Zd8oiHyCTfpU","family":"rec9MZHmrLss8o20I","drive":"1l-0_MCegluloeVJXJLWVDqcKVH00KHAU","sha256":"5060fe67320f67b3f91e570d9b215a8625f2132084278ec8407802fed7bf2d27","drive_sha256":"ca4cb11facd71f5a3b6b7a50c777e5434c003d6852ceb2d3befad48769fc1491","child":null}]},{"n":9939,"id":"667caca6-a319-4e45-b48f-83148546fa8b","rid":"reclk3wIbrqlA3jCJ","profile":"recgtK8Z7eNADNtVy","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"rec0rsn5SbwBUQA8P","platform":"Instagram","type":"Instagram Carousel","studio_type":"Carousel","publish_status":"Ready to Schedule","stage":"Ready for Asset Prep","fb_stage":null,"auto":true,"retry":null,"count":4,"selected_clip_count":4,"reconstruct":true,"missing_render":true,"approval":"2026-11-17T04:45:05.988Z","note":"held until 2026-12-02T10:30:00.000Z","attempts":null,"dispatch_count":"1","parent":null,"slot":"2026-12-02T10:30:00.000Z","secondary":null,"stable":"37808b6c7164880377626361af87038a","bag":"8f94deb3c33392e68d6f6faa7c815e80","slide_hash":"d3d6bd76a4a799d5b297b346810600e4","fb_mode":null,"fb_resolved":null,"tz":"America/New_York","hashes":["58bd99db6e389ec35407f6b27c71b4b1b130afd79da67524dae6f1bff6cc7aa6","c992ca23267c519166a6b052deee731809e87537bee81706a7359fc619bde81e","e5541497ac30d2dd1c19d0629d8971c9c1edb87a04946a2b73dc2a5f124b74f8","14a6382bac14669bfe6a18831f281d6019b483052ddb6ab78e5d2f72bd8b0400"],"slides":[{"id":"rec29xpQJL6p32Rdx","family":"reclmgJyiTXniTAEj","drive":"1UxlgZyAlRrNqNsLRS-T-DdhQOZpt18XN","sha256":"58bd99db6e389ec35407f6b27c71b4b1b130afd79da67524dae6f1bff6cc7aa6","drive_sha256":"aa7d9acca11998b8db139130cb8d951e8f6676f6a8a0faad99a16a832bda6667","child":null},{"id":"recGxWgKh7v6eSO5T","family":"rec3NxkJHlIikQrfj","drive":"19YFfy7eHX7e3p4SYt1rlMo967klto9Ig","sha256":"c992ca23267c519166a6b052deee731809e87537bee81706a7359fc619bde81e","drive_sha256":"cc6a940f2e50987ab224af1c3e3e5a5cbd73bc1f350b5b750557e2db1937a7f0","child":null},{"id":"recWx88apVD2Pis5y","family":"recaQ0cATSFSHSZpX","drive":"16wtNjs7Rhe3yDY4MCkw9hu4yfW36E2je","sha256":"e5541497ac30d2dd1c19d0629d8971c9c1edb87a04946a2b73dc2a5f124b74f8","drive_sha256":"e587fc01dad937ffff1c302916ff02ed4c4e10b5adf26fe40f952bd6e628c6b9","child":null},{"id":"recbtxuDhGcOIH0NS","family":"recHSwFKDZ6AMcZ0B","drive":"1WCczv0kwJBn2xDLNpeE3qeYoyA1D0-qS","sha256":"14a6382bac14669bfe6a18831f281d6019b483052ddb6ab78e5d2f72bd8b0400","drive_sha256":"a86de3665743b223b104b15e475b27ae0950020fcbd110210818e785de35c73b","child":null}]},{"n":9940,"id":"d3353c72-0493-43b2-b0d7-598c24a99f33","rid":"recu8Z6SmeKf1PuLB","profile":"recgtK8Z7eNADNtVy","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"rec0rsn5SbwBUQA8P","platform":"Facebook","type":"Facebook Photo Set","studio_type":"Multi-Image Post","publish_status":"Ready to Schedule","stage":null,"fb_stage":"Ready for Assets","auto":true,"retry":null,"count":4,"selected_clip_count":4,"reconstruct":true,"missing_render":true,"approval":"2026-11-17T04:45:33.824Z","note":"held until 2026-12-01T21:30:00.000Z","attempts":null,"dispatch_count":"1","parent":null,"slot":"2026-12-01T21:30:00.000Z","secondary":null,"stable":"f9e9dd485f83efbbc5b5a991bdf1ee89","bag":"dab67c5a833daeae5cd675a8757f08bc","slide_hash":"4fd9e184e16677cc1d9eff4cfe3ac729","fb_mode":"Multi-Photo Collage","fb_resolved":null,"tz":"America/New_York","hashes":["58bd99db6e389ec35407f6b27c71b4b1b130afd79da67524dae6f1bff6cc7aa6","c992ca23267c519166a6b052deee731809e87537bee81706a7359fc619bde81e","e5541497ac30d2dd1c19d0629d8971c9c1edb87a04946a2b73dc2a5f124b74f8","14a6382bac14669bfe6a18831f281d6019b483052ddb6ab78e5d2f72bd8b0400"],"slides":[{"id":"recYfNI4KN8xYzgI3","family":"reclmgJyiTXniTAEj","drive":"1UxlgZyAlRrNqNsLRS-T-DdhQOZpt18XN","sha256":"58bd99db6e389ec35407f6b27c71b4b1b130afd79da67524dae6f1bff6cc7aa6","drive_sha256":"aa7d9acca11998b8db139130cb8d951e8f6676f6a8a0faad99a16a832bda6667","child":null},{"id":"rec4siumDTTjFxFBw","family":"rec3NxkJHlIikQrfj","drive":"19YFfy7eHX7e3p4SYt1rlMo967klto9Ig","sha256":"c992ca23267c519166a6b052deee731809e87537bee81706a7359fc619bde81e","drive_sha256":"cc6a940f2e50987ab224af1c3e3e5a5cbd73bc1f350b5b750557e2db1937a7f0","child":null},{"id":"receyPtlfsWVL3SdP","family":"recaQ0cATSFSHSZpX","drive":"16wtNjs7Rhe3yDY4MCkw9hu4yfW36E2je","sha256":"e5541497ac30d2dd1c19d0629d8971c9c1edb87a04946a2b73dc2a5f124b74f8","drive_sha256":"e587fc01dad937ffff1c302916ff02ed4c4e10b5adf26fe40f952bd6e628c6b9","child":null},{"id":"recWrvfiIJsO73IQr","family":"recHSwFKDZ6AMcZ0B","drive":"1WCczv0kwJBn2xDLNpeE3qeYoyA1D0-qS","sha256":"14a6382bac14669bfe6a18831f281d6019b483052ddb6ab78e5d2f72bd8b0400","drive_sha256":"a86de3665743b223b104b15e475b27ae0950020fcbd110210818e785de35c73b","child":null}]}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; slide_digest text; slide_count integer; archive_slides jsonb; slide public.carousel_slides; asset public.media_assets; v jsonb; clips jsonb; manifest jsonb; next_fields jsonb; next_media jsonb; next_render jsonb; idx integer; updated public.platform_outputs;
 pending_key constant text:='Studio_3096_Gallery_Four_MAE_Pending_v1';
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
 OR p_receipt->>'qualification_run' IS DISTINCT FROM '46899669686' OR p_receipt->>'qualification_commit' IS DISTINCT FROM '3b02582ec899f7ab27e9672ef3c82652ce3d0edb'
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('gallery-four-mae-3096:'||(s->>'rid')||':'||(s->'hashes'->>0))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz<'2026-12-02T14:12:20.041755Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-02T14:12:20.041755Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,auto_publish_enabled=false,publish_retry_eligible=false,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  SELECT jsonb_agg(jsonb_build_object('slide_id',cs.airtable_record_id,'order',cs.current_order,'typed_child',cs.ig_child_container_id,'original_fields',cs.fields) ORDER BY cs.current_order) INTO archive_slides FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND cs.deleted_from_carousel=false;
  SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) INTO bag FROM jsonb_each(old.error_messages-pending_key) e WHERE e.key !~ '^IG_Carousel_' AND e.key NOT IN ('Studio_RetryPending_AP3C_SafetyHold_20261121');
  bag:=bag||jsonb_build_object('Studio_3096_Gallery_Four_Archived_v1',jsonb_build_object('original_bag',old.error_messages-pending_key,'original_slides',archive_slides,'original_stage',old.ig_carousel_status,'original_publish_status',old.publish_status,'original_retry',s->'retry','original_auto',s->'auto','provider_readonly_run',CASE WHEN (s->>'reconstruct')::boolean THEN NULL ELSE '46659952097' END,'media_run','46899669686','historical_nonpublication_proved',false));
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
    next_fields:=next_fields||jsonb_build_object('Google Drive File ID',v->>'drive','Asset_Family_Key',v->>'family','Studio_3096_Gallery_Four_Provenance_v1',jsonb_build_object('audit_run','46899669686','approved_public_sha256',v->>'sha256','drive_sha256',v->>'drive_sha256','publication_authorized',false,'source_request_link_created',false));
   END IF;
   UPDATE public.carousel_slides cs SET fields=next_fields,ig_child_container_id=NULL,updated_at=clock_timestamp() WHERE cs.airtable_record_id=v->>'id';
   IF NOT FOUND THEN RAISE EXCEPTION 'exact gallery slide changed'; END IF;
  END LOOP;
  next_media:=to_jsonb(old)||jsonb_build_object('selected_assets',manifest,'render_clip_list',next_render);
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-02T14:12:20.041755Z',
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
REVOKE ALL ON FUNCTION public.studio_3096_gallery_four_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_gallery_four_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
