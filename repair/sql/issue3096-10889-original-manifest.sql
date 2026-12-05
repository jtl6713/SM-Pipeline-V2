-- #3096 #10889: restore exact missing selection identity and four original slide associations from preserved preapproval master/4:5 variant and render manifests. Reconstructed metadata is explicitly labeled, not a new creative or approval.
-- Before execution require fresh protected source/storage and lane/fence/ledger evidence, matching all four hashes and this frozen canonical revision. No schedule or provider writes.
DO $repair$
DECLARE
 scope jsonb := $proof$[{"output":10889,"record_id":"recxRQboMpZuig6Cb","expected":"124b92d8340a1dcd80acd3f3bd913a78","updated_at":"2026-11-21T16:00:29.753+00:00","approval":"2026-11-21T16:00:29.219Z","first_approval":"2026-11-21T15:01:07.107Z","next_arming":"2026-11-21T15:31:24.051Z","sibling_approval":"2026-11-21T14:50:57.293Z","platform":"Instagram","sources":[{"order":1,"family":"rec05Z83pXSEf3IEi","drive_id":"1w1cqTW6UoSx0LnXKVvTGhaKVmvdApreQ","url":"https://media.chicagoshining.com/studio/previews/lettered/recxRQboMpZuig6Cb/0.jpg","sha":"cf7fa58a2207d3ff99fbcccd6282ab6fe49a622ce16d72ffbb56693a0395cf27","drive_sha":"51ee0ba6aa7998f2d54e15e8a620d7f9806c63512852174b2a094c298d37be63","uploaded":"2026-11-21T15:01:21.237Z","master_id":"44e47753342b45bba1"},{"order":2,"family":"recGUfybolgFKnFtJ","drive_id":"16fjMvVDod8cHxh4-bMsU0AMntbfXep-D","url":"https://media.chicagoshining.com/studio/previews/lettered/recxRQboMpZuig6Cb/1.jpg","sha":"d011169dacf58b9d24c232a0cc001d22480f2840116947ca17e5239bf382b5d1","drive_sha":"5d4fec91a147f2a1d083f1539996bdf14456fe7bf1caa2a631952e72743d1078","uploaded":"2026-11-21T15:01:21.871Z","master_id":"971d3f7b867b4c0abb"},{"order":3,"family":"recqVw4ijxhQvuTrD","drive_id":"1eZdS0qSNrw8ffq8qUbXGnwvO7qHsU0fW","url":"https://media.chicagoshining.com/studio/previews/lettered/recxRQboMpZuig6Cb/2.jpg","sha":"dc36829873f59a6affeb1d19cc6f31619beada3fcb9c0e34bec4d7f3e7fc8388","drive_sha":"c9add0283150d15dd48a00396dc8680cc4e66cd29939a32db0a6cb6495b6076e","uploaded":"2026-11-21T15:01:22.447Z","master_id":"173776688f0c4ae492"},{"order":4,"family":"recIdbxeyZ4zCKIbb","drive_id":"1DXWfDmy-MEIHQ5AMXPHoS1KzCaj2nP8d","url":"https://media.chicagoshining.com/studio/previews/lettered/recxRQboMpZuig6Cb/3.jpg","sha":"bcb0e40d7b9a567fc39d93545d01c4b077ce3b1ae8c49be070de77b64052bfca","drive_sha":"24649fe4fb0432512afcf673baf3acd097378dbeb38a48183fce8e316988f6e4","uploaded":"2026-11-21T15:01:23.134Z","master_id":"9ca6eeba417d4aa7a6"}]}]$proof$::jsonb;
 item jsonb; slide jsonb; old public.platform_outputs; sibling public.platform_outputs; peer_slide jsonb; master jsonb; variant_asset jsonb; variant jsonb; clips jsonb:='[]'::jsonb; reconstructed jsonb; request_row public.production_requests; link_row public.production_request_outputs; after_row public.platform_outputs;
 clip jsonb; rendered jsonb; slide_record text; ids jsonb; fields jsonb; n integer; i integer; total integer:=0;
BEGIN
 IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[10889]
 THEN RAISE EXCEPTION 'exact scope required'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.output_number=(item->>'output')::integer AND p.airtable_record_id=item->>'record_id' FOR UPDATE;
  SELECT * INTO STRICT sibling FROM public.platform_outputs p WHERE p.output_number=10890 AND p.airtable_record_id='rec9AF6BoVoPvhjbS' FOR SHARE;
  SELECT * INTO STRICT request_row FROM public.production_requests WHERE airtable_record_id='rec8JA6CPgUMS0xKS' FOR SHARE;
  SELECT * INTO STRICT link_row FROM public.production_request_outputs WHERE production_request_id=request_row.id AND platform_output_id=old.id AND airtable_record_id='recYHRwQO68zAwOPD' FOR SHARE;
  IF md5(to_jsonb(request_row)::text) IS DISTINCT FROM 'a8d90d7bd978c47cff71b7a8e5c2510d'
   OR md5(to_jsonb(link_row)::text) IS DISTINCT FROM '5200e5ede3542f4dbea826211083c455'
   OR request_row.promoted_content_item_id IS DISTINCT FROM old.content_item_id OR request_row.variant_status IS DISTINCT FROM 'Ready'
   OR request_row.updated_at >= (item->>'first_approval')::timestamptz OR link_row.updated_at >= (item->>'first_approval')::timestamptz
   OR link_row.aspect_ratio IS DISTINCT FROM '4:5' OR jsonb_array_length(request_row.master_assets) IS DISTINCT FROM 4
   OR jsonb_array_length(request_row.variant_manifest->'assets') IS DISTINCT FROM 4
   THEN RAISE EXCEPTION 'original preapproval master/variant or link changed'; END IF;
  IF sibling.content_item_id IS DISTINCT FROM old.content_item_id OR sibling.review_status IS DISTINCT FROM 'Approved'
   OR NOT EXISTS (SELECT 1 FROM public.production_request_outputs l WHERE l.platform_output_id=sibling.id AND l.production_request_id=request_row.id AND l.aspect_ratio='4:5' AND l.airtable_record_id='recrFwoZBnwBOxrNd')
   OR sibling.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'authority' IS DISTINCT FROM 'supabase'
   OR sibling.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM item->>'sibling_approval'
   OR sibling.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM sibling.airtable_record_id
   OR sibling.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM '35b66c92-cec4-4485-90d2-658994fa207b'
   OR (item->>'sibling_approval')::timestamptz >= (item->>'first_approval')::timestamptz
   OR jsonb_array_length(sibling.render_clip_list) IS DISTINCT FROM 4
  THEN RAISE EXCEPTION 'independently approved sibling authority missing or changed'; END IF;
  n:=jsonb_array_length(item->'sources');
  IF md5(to_jsonb(old)::text) IS DISTINCT FROM item->>'expected'
   OR old.updated_at IS DISTINCT FROM (item->>'updated_at')::timestamptz
   OR old.platform IS DISTINCT FROM item->>'platform'
   OR old.platform_output_type IS DISTINCT FROM (CASE item->>'platform' WHEN 'Facebook' THEN 'Facebook Photo Set' ELSE 'Instagram Carousel' END)
   OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.review_status IS DISTINCT FROM 'Approved'
   OR old.output_status IS DISTINCT FROM 'Approved for Publishing' OR old.publish_status IS DISTINCT FROM 'Ready to Schedule'
   OR old.publish_method IS DISTINCT FROM 'Automated' OR old.auto_publish_enabled IS DISTINCT FROM true OR old.do_not_publish IS DISTINCT FROM false
   OR old.publish_retry_eligible IS FALSE OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.test_run_id IS NOT NULL
   OR old.publish_hold_reason IS NOT NULL OR old.scheduled_post_date>=now()
   OR old.image_count IS DISTINCT FROM n OR old.image_output_selected IS DISTINCT FROM true
   OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL OR old.publish_next_retry_at IS NOT NULL
   OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'approval'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt' IS NOT NULL
   OR old.studio_scheduled_at IS NOT NULL
   OR left(coalesce(old.error_messages->>'Review_Notes',''),length('Native photo review-strand heal (full approve)'||E'\n\n'||'Studio Pipeline approved for publishing at '||(item->>'first_approval')||'.'||E'\n\n'||'Native photo approve-incomplete heal (finish arming)'||E'\n\n'||'Studio Pipeline completed native-photo approve arming at '||(item->>'next_arming')||'.')) IS DISTINCT FROM ('Native photo review-strand heal (full approve)'||E'\n\n'||'Studio Pipeline approved for publishing at '||(item->>'first_approval')||'.'||E'\n\n'||'Native photo approve-incomplete heal (finish arming)'||E'\n\n'||'Studio Pipeline completed native-photo approve arming at '||(item->>'next_arming')||'.')
   OR old.selected_assets IS NOT NULL OR old.aspect_ratio IS DISTINCT FROM '4:5' OR old.render_total_frames IS DISTINCT FROM 900 OR old.studio_output_type IS DISTINCT FROM 'Carousel'
   OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS NOT NULL OR old.error_messages->>'Publish_Attempt_Count' IS NOT NULL
   OR old.error_messages ?| ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1','Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID']
   OR old.selected_clip_count IS DISTINCT FROM n
   OR jsonb_array_length(old.render_clip_list) IS DISTINCT FROM n
   OR EXISTS(SELECT 1 FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) OR s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number::text) OR s.fields->'Platform Output' @> jsonb_build_array(old.airtable_record_id))
  THEN RAISE EXCEPTION 'original revision or safety gate changed: %',old.output_number; END IF;
  ids:='[]'::jsonb;i:=0;
  FOR slide IN SELECT value FROM jsonb_array_elements(item->'sources') LOOP
   i:=i+1; rendered:=old.render_clip_list->(i-1); peer_slide:=sibling.render_clip_list->(i-1);
   master:=request_row.master_assets->(i-1); variant_asset:=request_row.variant_manifest->'assets'->(i-1);
   variant:=variant_asset->'variants'->'4:5';
   clip:=rendered||jsonb_build_object('source_asset_id',master->>'id','source','studio_platform_variant','aspect_ratio','4:5',
    'google_drive_file_id',variant->>'google_drive_file_id','media_asset_record_id',master->>'media_asset_record_id','google_drive_url',variant->>'google_drive_url','asset_name',variant->>'file_name');
   IF master->>'id' IS DISTINCT FROM slide->>'master_id' OR variant_asset->>'id' IS DISTINCT FROM slide->>'master_id'
    OR (master->>'order')::integer IS DISTINCT FROM i OR (variant_asset->>'order')::integer IS DISTINCT FROM i
    OR master->>'media_asset_record_id' IS DISTINCT FROM slide->>'family' OR variant->>'media_asset_record_id' IS DISTINCT FROM slide->>'family'
    OR variant->>'google_drive_file_id' IS DISTINCT FROM slide->>'drive_id' OR variant->>'aspect_ratio' IS DISTINCT FROM '4:5'
    OR variant->>'width' IS DISTINCT FROM '1080' OR variant->>'height' IS DISTINCT FROM '1350' OR variant->>'preview_status' IS DISTINCT FROM 'Ready'
    OR coalesce(peer_slide->>'mediaAssetRecordId',peer_slide->>'media_asset_record_id') IS DISTINCT FROM slide->>'family'
    OR coalesce(peer_slide->>'googleDriveFileId',peer_slide->>'google_drive_file_id') IS DISTINCT FROM slide->>'drive_id'
    OR (peer_slide->>'order')::integer IS DISTINCT FROM i OR rendered->>'lettered' IS DISTINCT FROM 'true'
    OR (slide->>'order')::integer IS DISTINCT FROM i OR (clip->>'order')::integer IS DISTINCT FROM i OR (rendered->>'order')::integer IS DISTINCT FROM i
    OR coalesce(clip->>'url',clip->>'src') IS DISTINCT FROM slide->>'url'
    OR coalesce(rendered->>'url',rendered->>'src') IS DISTINCT FROM slide->>'url'
    OR coalesce(clip->>'google_drive_file_id',clip->>'googleDriveFileId') IS DISTINCT FROM slide->>'drive_id'
    OR coalesce(rendered->>'google_drive_file_id',rendered->>'googleDriveFileId') IS DISTINCT FROM slide->>'drive_id'
    OR coalesce(clip->>'media_asset_record_id',clip->>'mediaAssetRecordId') IS DISTINCT FROM slide->>'family'
    OR coalesce(rendered->>'media_asset_record_id',rendered->>'mediaAssetRecordId') IS DISTINCT FROM slide->>'family'
    OR slide->>'sha' !~ '^[a-f0-9]{64}$' OR slide->>'drive_sha' !~ '^[a-f0-9]{64}$'
    OR (slide->>'uploaded')::timestamptz <= (item->>'first_approval')::timestamptz
    OR (slide->>'uploaded')::timestamptz >= (item->>'next_arming')::timestamptz
    OR (item->>'first_approval')::timestamptz <= (item->>'sibling_approval')::timestamptz
    OR (item->>'next_arming')::timestamptz >= (item->>'approval')::timestamptz
    OR (slide->>'uploaded')::timestamptz >= old.updated_at
   THEN RAISE EXCEPTION 'original slide identity changed: %/%',old.output_number,i; END IF;
   clips:=clips||jsonb_build_array(clip);
   slide_record:='rec'||substr(md5('3096-original-meta:'||old.airtable_record_id||':'||i),1,14);
   fields:=jsonb_build_object('Is Cover',i=1,'Slide Name',old.platform||' '||old.output_number||' slide '||i,
    'PO_Output_ID',jsonb_build_array(old.output_number),'Platform Output',jsonb_build_array(old.airtable_record_id),
    'Slide Number',i,'Current Order',i,'Review Status','Final Approved','Shared_Asset_Approved',true,'Approved For Final',true,
    'Final Image URL',slide->>'url','Current Image URL',slide->>'url','Asset_4x5_Public_URL',slide->>'url','Asset_4x5_Public_Status','Ready',
    'Asset_4x5_File_URL','https://drive.google.com/file/d/'||(slide->>'drive_id')||'/view','Google Drive File ID',slide->>'drive_id',
    'Asset_Family_Key',slide->>'family','Deleted From Carousel',false,
    'Studio_3096_Original_Approval_Restoration',jsonb_build_object('original_approval_at',item->>'first_approval','last_arming_at',item->>'approval','original_output_record',old.airtable_record_id,
     'source_workflow','47444887644','storage_workflow','47444887644','creative_changed',false,'sha256',slide->>'sha','drive_public_identical',false,'uploaded_at',slide->>'uploaded','approval_provenance','legacy_full_approve_with_preapproval_master_variant_and_sibling_identity','historical_arming_source','4e6052f58be42d12a3a882f4c37eb600dcf073fa','full_approve_start',item->>'first_approval','next_arming',item->>'next_arming','sibling_factory_approval_at',item->>'sibling_approval','sibling_output_number',10890));
   INSERT INTO public.carousel_slides(airtable_record_id,current_order,deleted_from_carousel,fields) VALUES(slide_record,i,false,fields);
   ids:=ids||jsonb_build_array(slide_record);total:=total+1;
  END LOOP;
  reconstructed:=jsonb_build_object('schema_version','studio.source-selection.2','authority','studio_owner_uploaded_exact_source',
    'selection_status','Selected','production_request_record_id',request_row.airtable_record_id,'platform',old.platform,
    'output_type',old.studio_output_type,'aspect_ratio',old.aspect_ratio,'target_total_frames',old.render_total_frames,
    'selected_clips',clips,'reconstruction_provenance','3096 exact preapproval master/4:5 variant plus preserved lettered render list');
  UPDATE public.platform_outputs SET selected_assets=reconstructed,error_messages=old.error_messages||jsonb_build_object('Carousel Slides',ids,
   'Studio_3096_Meta_Original_Links_v1',jsonb_build_object('version','3096-meta-original-links-v1','original_approval_at',item->>'first_approval','last_arming_at',item->>'approval',
    'source_workflow','47444887644','storage_workflow','47444887644','historical_fence_workflow','47447504046','fresh_fence_required_before_apply',true,'historical_arming_source','4e6052f58be42d12a3a882f4c37eb600dcf073fa','full_approve_start',item->>'first_approval','next_arming',item->>'next_arming','source_job','145431764408','storage_job','145431963218','sibling_factory_approval_at',item->>'sibling_approval','sibling_output_number',10890,'creative_changed',false,'qualification_required',true,'provider_writes',0,'sources',item->'sources')),
   updated_at=clock_timestamp() WHERE id=old.id;
  SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
  IF (to_jsonb(after_row)-ARRAY['error_messages','updated_at','selected_assets','selected_assets_text']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['error_messages','updated_at','selected_assets','selected_assets_text'])
   OR after_row.selected_assets_text IS DISTINCT FROM reconstructed::text
   OR old.selected_assets_text IS DISTINCT FROM old.selected_assets::text
   OR after_row.selected_assets IS DISTINCT FROM reconstructed
   OR after_row.error_messages-ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1'] IS DISTINCT FROM old.error_messages
   OR (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number))<>n
  THEN RAISE EXCEPTION 'unexpected canonical change: %',old.output_number; END IF;
 END LOOP;
 IF total<>4 THEN RAISE EXCEPTION 'exact slide budget required'; END IF;
END $repair$;
SELECT p.output_number,p.scheduled_post_date,p.image_count,p.review_status,p.publish_status,
 (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(p.output_number) AND s.deleted_from_carousel=false) AS links
 FROM public.platform_outputs p WHERE p.output_number IN (10889) ORDER BY p.output_number;