-- #3096 restore eight original slide associations. Evidence source/storage 47475846645 and lane/fence 47475846658.
-- Preserve original factory receipts and all provider/slot state. No scheduling or publication side effect.
DO $repair$
DECLARE
 scope jsonb := $proof$[{"expected":"e3882fcf44af8a3021345bba75f853a5","profile":"recgtK8Z7eNADNtVy","factory_request":"35b66c92-cec4-4485-90d2-658994fa207b","scheduled":false,"request_hash":"a8d90d7bd978c47cff71b7a8e5c2510d","link_id":"recrFwoZBnwBOxrNd","link_hash":"bd822ea575117fd7f666f900cd2b2785","reconstruct":true,"output":10890,"record_id":"rec9AF6BoVoPvhjbS","updated_at":"2026-11-21T16:00:29.139+00:00","approval":"2026-11-21T16:00:28.672Z","factory_approval":"2026-11-21T14:50:57.293Z","request_id":"rec8JA6CPgUMS0xKS","sources":[{"order":1,"family":"rec05Z83pXSEf3IEi","drive_id":"1w1cqTW6UoSx0LnXKVvTGhaKVmvdApreQ","url":"https://media.chicagoshining.com/studio/previews/lettered/rec9AF6BoVoPvhjbS/0.jpg","sha":"cf7fa58a2207d3ff99fbcccd6282ab6fe49a622ce16d72ffbb56693a0395cf27","drive_sha":"51ee0ba6aa7998f2d54e15e8a620d7f9806c63512852174b2a094c298d37be63","uploaded":"2026-11-21T09:37:08.850Z","drive_public_identical":false},{"order":2,"family":"recGUfybolgFKnFtJ","drive_id":"16fjMvVDod8cHxh4-bMsU0AMntbfXep-D","url":"https://media.chicagoshining.com/studio/previews/lettered/rec9AF6BoVoPvhjbS/1.jpg","sha":"d011169dacf58b9d24c232a0cc001d22480f2840116947ca17e5239bf382b5d1","drive_sha":"5d4fec91a147f2a1d083f1539996bdf14456fe7bf1caa2a631952e72743d1078","uploaded":"2026-11-21T09:37:09.515Z","drive_public_identical":false},{"order":3,"family":"recqVw4ijxhQvuTrD","drive_id":"1eZdS0qSNrw8ffq8qUbXGnwvO7qHsU0fW","url":"https://media.chicagoshining.com/studio/previews/lettered/rec9AF6BoVoPvhjbS/2.jpg","sha":"dc36829873f59a6affeb1d19cc6f31619beada3fcb9c0e34bec4d7f3e7fc8388","drive_sha":"c9add0283150d15dd48a00396dc8680cc4e66cd29939a32db0a6cb6495b6076e","uploaded":"2026-11-21T09:37:10.269Z","drive_public_identical":false},{"order":4,"family":"recIdbxeyZ4zCKIbb","drive_id":"1DXWfDmy-MEIHQ5AMXPHoS1KzCaj2nP8d","url":"https://media.chicagoshining.com/studio/previews/lettered/rec9AF6BoVoPvhjbS/3.jpg","sha":"bcb0e40d7b9a567fc39d93545d01c4b077ce3b1ae8c49be070de77b64052bfca","drive_sha":"24649fe4fb0432512afcf673baf3acd097378dbeb38a48183fce8e316988f6e4","uploaded":"2026-11-21T09:37:10.939Z","drive_public_identical":false}]},{"expected":"34b5823cdd72bf0bb2e4e4ca5a6d285a","profile":"recpNlNn6U6eq0M9r","factory_request":"ab37df44-8b8c-4394-aa45-30753bb2e4f6","scheduled":true,"request_hash":"b718b5646ecd275ead2883f87324c33c","link_id":"reci6hBI9sxcVLoAA","link_hash":"6e7529481dd9460dfcf451dd0f1e8e75","reconstruct":false,"output":10937,"record_id":"recjMZzBGXIXyBvFO","updated_at":"2026-11-22T02:47:07.663+00:00","approval":"2026-11-22T02:47:07.663Z","factory_approval":"2026-11-22T02:47:07.663Z","request_id":"rec6QWfIarA0CQGOB","sources":[{"order":1,"family":"recayLODxfDnX1rVG","drive_id":"1lR4F6lXxU0k0ZA6H9CEmjzXIYucKmcxk","url":"https://media.chicagoshining.com/studio/previews/item4/rec6QWfIarA0CQGOB/ITEM4-VARIANT-fill-crop-v2-rec6QWfIarA0CQGOB-c2818efce9424c6595-4x5-1lR4F6lXxU0k0ZA6H9CEmjzXIYucKmcxk.jpg","sha":"d88be161e6ffd7e9c585b0661523404404d39217998c6fd9f320354efe7b5605","drive_sha":"d88be161e6ffd7e9c585b0661523404404d39217998c6fd9f320354efe7b5605","uploaded":"2026-11-21T16:14:13.241Z","drive_public_identical":true},{"order":2,"family":"recV1CKxB48SzYqbs","drive_id":"1Yh19lMqoREpOmxPSZzLOtRajUymQ05XL","url":"https://media.chicagoshining.com/studio/previews/item4/rec6QWfIarA0CQGOB/ITEM4-VARIANT-fill-crop-v2-rec6QWfIarA0CQGOB-f0cecd3e0d82491ab2-4x5-1Yh19lMqoREpOmxPSZzLOtRajUymQ05XL.jpg","sha":"c18368ebc72045502bee785735a46d3de035471781d2c921b6acca502ec78928","drive_sha":"c18368ebc72045502bee785735a46d3de035471781d2c921b6acca502ec78928","uploaded":"2026-11-21T16:14:12.206Z","drive_public_identical":true},{"order":3,"family":"rectCmzc9hjViTaYB","drive_id":"1A4QfrnXA8muvXT4IaTi2A6H5WPe_CCQy","url":"https://media.chicagoshining.com/studio/previews/item4/rec6QWfIarA0CQGOB/ITEM4-VARIANT-fill-crop-v2-rec6QWfIarA0CQGOB-0dc3371c156349ee9d-4x5-1A4QfrnXA8muvXT4IaTi2A6H5WPe_CCQy.jpg","sha":"ddd0c49553c57cc3e722520461eceb16b856880f9f112ae40908540f1dc66441","drive_sha":"ddd0c49553c57cc3e722520461eceb16b856880f9f112ae40908540f1dc66441","uploaded":"2026-11-21T16:14:12.462Z","drive_public_identical":true},{"order":4,"family":"rechel7PHVjA07t8q","drive_id":"1KSo4q4v1Hcd4WdQPZUxJZ3c4OJBhbYDo","url":"https://media.chicagoshining.com/studio/previews/item4/rec6QWfIarA0CQGOB/ITEM4-VARIANT-fill-crop-v2-rec6QWfIarA0CQGOB-d0fb3204342e4328a7-4x5-1KSo4q4v1Hcd4WdQPZUxJZ3c4OJBhbYDo.jpg","sha":"858bca79b72df9f66e0e7c6930f75e87bd6f36384f9e2c231e8401af7d186eb1","drive_sha":"858bca79b72df9f66e0e7c6930f75e87bd6f36384f9e2c231e8401af7d186eb1","uploaded":"2026-11-21T16:14:12.322Z","drive_public_identical":true}]}]$proof$::jsonb;
 item jsonb; slide jsonb; old public.platform_outputs; after_row public.platform_outputs;
 request_row public.production_requests; link_row public.production_request_outputs;
 clip jsonb; rendered jsonb; master jsonb; variant_asset jsonb; variant jsonb;
 clips jsonb; reconstructed jsonb; ids jsonb; fields jsonb; slide_record text; i int; total int:=0; reconstruct boolean;
BEGIN
 IF (SELECT array_agg((x->>'output')::int ORDER BY (x->>'output')::int) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[10890,10937] THEN RAISE EXCEPTION 'exact scope required'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.output_number=(item->>'output')::int AND p.airtable_record_id=item->>'record_id' FOR UPDATE;
  SELECT * INTO STRICT request_row FROM public.production_requests WHERE airtable_record_id=item->>'request_id' FOR SHARE;
  SELECT * INTO STRICT link_row FROM public.production_request_outputs WHERE production_request_id=request_row.id AND platform_output_id=old.id AND airtable_record_id=item->>'link_id' FOR SHARE;
  reconstruct:=(item->>'reconstruct')::boolean;
  IF md5(to_jsonb(old)::text) IS DISTINCT FROM item->>'expected'
   OR old.updated_at IS DISTINCT FROM (item->>'updated_at')::timestamptz
   OR md5(to_jsonb(request_row)::text) IS DISTINCT FROM item->>'request_hash'
   OR md5(to_jsonb(link_row)::text) IS DISTINCT FROM item->>'link_hash'
   OR request_row.promoted_content_item_id IS DISTINCT FROM old.content_item_id OR request_row.variant_status IS DISTINCT FROM 'Ready'
   OR request_row.updated_at>(item->>'factory_approval')::timestamptz OR link_row.updated_at>(item->>'factory_approval')::timestamptz
   OR link_row.aspect_ratio IS DISTINCT FROM '4:5'
   OR jsonb_array_length(request_row.master_assets) IS DISTINCT FROM 4 OR jsonb_array_length(request_row.variant_manifest->'assets') IS DISTINCT FROM 4
   OR old.platform IS DISTINCT FROM 'Facebook' OR old.platform_output_type IS DISTINCT FROM 'Facebook Photo Set'
   OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.review_status IS DISTINCT FROM 'Approved'
   OR old.output_status IS DISTINCT FROM 'Approved for Publishing' OR old.publish_status IS DISTINCT FROM 'Ready to Schedule'
   OR old.publish_method IS DISTINCT FROM 'Automated' OR old.auto_publish_enabled IS DISTINCT FROM true OR old.do_not_publish IS DISTINCT FROM false
   OR old.publish_retry_eligible IS FALSE OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.test_run_id IS NOT NULL
   OR old.publish_hold_reason IS NOT NULL OR old.scheduled_post_date>=now() OR old.publish_next_retry_at IS NOT NULL
   OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
   OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'approval'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'authority' IS DISTINCT FROM 'supabase'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM item->>'factory_request'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM item->>'factory_approval'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'scheduled' IS DISTINCT FROM item->>'scheduled'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'published' IS DISTINCT FROM 'false'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM old.airtable_record_id
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'profile_record_id' IS DISTINCT FROM item->>'profile'
   OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS NOT NULL OR old.error_messages->>'Publish_Attempt_Count' IS NOT NULL
   OR old.error_messages ?| ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1','Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID','FB_Video_ID']
   OR old.selected_clip_count IS DISTINCT FROM 4 OR jsonb_array_length(old.render_clip_list) IS DISTINCT FROM 4 OR jsonb_array_length(item->'sources') IS DISTINCT FROM 4
   OR EXISTS(SELECT 1 FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) OR s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number::text) OR s.fields->'Platform Output' @> jsonb_build_array(old.airtable_record_id))
  THEN RAISE EXCEPTION 'original revision or safety gate changed: %',old.output_number; END IF;
  IF reconstruct THEN
   IF old.selected_assets IS NOT NULL OR old.image_count IS DISTINCT FROM 4 OR old.image_output_selected IS DISTINCT FROM true OR old.aspect_ratio IS DISTINCT FROM '4:5' OR old.fb_image_publish_mode IS DISTINCT FROM 'Multi-Photo Collage'
   THEN RAISE EXCEPTION 'missing selection scope changed'; END IF;
  ELSE
   IF old.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source' OR old.selected_assets->>'production_request_record_id' IS DISTINCT FROM item->>'request_id'
    OR old.selected_assets->>'aspect_ratio' IS DISTINCT FROM '4:5' OR jsonb_array_length(old.selected_assets->'selected_clips') IS DISTINCT FROM 4
    OR old.image_count IS NOT NULL OR old.image_output_selected IS NOT NULL OR old.aspect_ratio IS NOT NULL
   THEN RAISE EXCEPTION 'existing selection or derived metadata changed'; END IF;
  END IF;
  ids:='[]'::jsonb;clips:='[]'::jsonb;i:=0;
  FOR slide IN SELECT value FROM jsonb_array_elements(item->'sources') LOOP
   i:=i+1; rendered:=old.render_clip_list->(i-1);
   master:=request_row.master_assets->(i-1); variant_asset:=request_row.variant_manifest->'assets'->(i-1); variant:=variant_asset->'variants'->'4:5';
   IF reconstruct THEN
    clip:=rendered||jsonb_build_object('source_asset_id',master->>'id','source','studio_platform_variant','aspect_ratio','4:5','google_drive_file_id',variant->>'google_drive_file_id','media_asset_record_id',master->>'media_asset_record_id','google_drive_url',variant->>'google_drive_url','asset_name',variant->>'file_name');
   ELSE clip:=old.selected_assets->'selected_clips'->(i-1); END IF;
   IF master->>'id' IS NULL OR master->>'id' IS DISTINCT FROM variant_asset->>'id' OR clip->>'source_asset_id' IS DISTINCT FROM master->>'id'
    OR (master->>'order')::int IS DISTINCT FROM i OR (variant_asset->>'order')::int IS DISTINCT FROM i
    OR master->>'media_asset_record_id' IS DISTINCT FROM slide->>'family' OR variant->>'media_asset_record_id' IS DISTINCT FROM slide->>'family'
    OR variant->>'google_drive_file_id' IS DISTINCT FROM slide->>'drive_id' OR variant->>'aspect_ratio' IS DISTINCT FROM '4:5'
    OR variant->>'width' IS DISTINCT FROM '1080' OR variant->>'height' IS DISTINCT FROM '1350' OR variant->>'preview_status' IS DISTINCT FROM 'Ready'
    OR (slide->>'order')::int IS DISTINCT FROM i OR (clip->>'order')::int IS DISTINCT FROM i OR (rendered->>'order')::int IS DISTINCT FROM i
    OR coalesce(clip->>'url',clip->>'src') IS DISTINCT FROM slide->>'url' OR coalesce(rendered->>'url',rendered->>'src') IS DISTINCT FROM slide->>'url'
    OR coalesce(clip->>'google_drive_file_id',clip->>'googleDriveFileId') IS DISTINCT FROM slide->>'drive_id' OR coalesce(rendered->>'google_drive_file_id',rendered->>'googleDriveFileId') IS DISTINCT FROM slide->>'drive_id'
    OR coalesce(clip->>'media_asset_record_id',clip->>'mediaAssetRecordId') IS DISTINCT FROM slide->>'family' OR coalesce(rendered->>'media_asset_record_id',rendered->>'mediaAssetRecordId') IS DISTINCT FROM slide->>'family'
    OR slide->>'sha' !~ '^[a-f0-9]{64}$' OR slide->>'drive_sha' !~ '^[a-f0-9]{64}$'
    OR (slide->>'uploaded')::timestamptz >= (item->>'factory_approval')::timestamptz
    OR (slide->>'uploaded')::timestamptz >= old.updated_at
    OR (reconstruct AND rendered->>'lettered' IS DISTINCT FROM 'true')
    OR (NOT reconstruct AND (slide->>'drive_public_identical' IS DISTINCT FROM 'true' OR slide->>'sha' IS DISTINCT FROM slide->>'drive_sha'))
   THEN RAISE EXCEPTION 'original slide identity changed: %/%',old.output_number,i; END IF;
   clips:=clips||jsonb_build_array(clip);
   slide_record:='rec'||substr(md5('3096-original-meta:'||old.airtable_record_id||':'||i),1,14);
   fields:=jsonb_build_object('Is Cover',i=1,'Slide Name',old.platform||' '||old.output_number||' slide '||i,
    'PO_Output_ID',jsonb_build_array(old.output_number),'Platform Output',jsonb_build_array(old.airtable_record_id),
    'Slide Number',i,'Current Order',i,'Review Status','Final Approved','Shared_Asset_Approved',true,'Approved For Final',true,
    'Final Image URL',slide->>'url','Current Image URL',slide->>'url','Asset_4x5_Public_URL',slide->>'url','Asset_4x5_Public_Status','Ready',
    'Asset_4x5_File_URL','https://drive.google.com/file/d/'||(slide->>'drive_id')||'/view','Google Drive File ID',slide->>'drive_id',
    'Asset_Family_Key',slide->>'family','Deleted From Carousel',false,
    'Studio_3096_Original_Approval_Restoration',jsonb_build_object('original_approval_at',item->>'approval','original_output_record',old.airtable_record_id,'source_workflow','47475846645','storage_workflow','47475846645','creative_changed',false,'sha256',slide->>'sha','drive_public_identical',(slide->>'drive_public_identical')::boolean,'uploaded_at',slide->>'uploaded','approval_provenance','original_supabase_factory_receipt','factory_approval_at',item->>'factory_approval'));
   INSERT INTO public.carousel_slides(airtable_record_id,current_order,deleted_from_carousel,fields) VALUES(slide_record,i,false,fields);
   ids:=ids||jsonb_build_array(slide_record);total:=total+1;
  END LOOP;
  IF reconstruct THEN
   reconstructed:=jsonb_build_object('schema_version','studio.source-selection.2','authority','studio_owner_uploaded_exact_source','selection_status','Selected','production_request_record_id',request_row.airtable_record_id,'platform',old.platform,'output_type',old.studio_output_type,'aspect_ratio',old.aspect_ratio,'target_total_frames',old.render_total_frames,'selected_clips',clips,'reconstruction_provenance','3096 exact preapproval master/4:5 variant plus preserved original lettered render list');
  ELSE reconstructed:=old.selected_assets; END IF;
  UPDATE public.platform_outputs SET selected_assets=reconstructed, image_count=4,image_output_selected=true,aspect_ratio='4:5',
   error_messages=old.error_messages||jsonb_build_object('Carousel Slides',ids,'Studio_3096_Meta_Original_Links_v1',jsonb_build_object('version','3096-meta-original-links-v1','original_approval_at',item->>'approval','factory_approval_at',item->>'factory_approval','source_workflow','47475846645','storage_workflow','47475846645','fence_workflow','47475846658','source_job','145535019483','storage_job','145535138639','fence_job','145535005067','creative_changed',false,'qualification_required',true,'provider_writes',0,'sources',item->'sources','original_scheduled_flag_preserved',true)),updated_at=clock_timestamp() WHERE id=old.id;
  SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
  IF (to_jsonb(after_row)-ARRAY['error_messages','updated_at','selected_assets','selected_assets_text','image_count','image_output_selected','aspect_ratio']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['error_messages','updated_at','selected_assets','selected_assets_text','image_count','image_output_selected','aspect_ratio'])
   OR after_row.selected_assets_text IS DISTINCT FROM reconstructed::text OR old.selected_assets_text IS DISTINCT FROM old.selected_assets::text OR after_row.selected_assets IS DISTINCT FROM reconstructed
   OR after_row.image_count IS DISTINCT FROM 4 OR after_row.image_output_selected IS DISTINCT FROM true OR after_row.aspect_ratio IS DISTINCT FROM '4:5'
   OR after_row.error_messages-ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1'] IS DISTINCT FROM old.error_messages
   OR (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number))<>4
  THEN RAISE EXCEPTION 'unexpected canonical change: %',old.output_number; END IF;
 END LOOP;
 IF total<>8 THEN RAISE EXCEPTION 'exact eight-slide budget required'; END IF;
END $repair$;
SELECT p.output_number,p.scheduled_post_date,p.image_count,p.review_status,p.publish_status,(SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(p.output_number) AND s.deleted_from_carousel=false) links FROM public.platform_outputs p WHERE p.output_number IN (10890,10937) ORDER BY p.output_number;
