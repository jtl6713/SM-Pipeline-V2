-- #3096 #10952 original gallery associations, original Factory receipt plus historically documented branding inside arming transaction.
-- Source c4caaa8836a14ee821801f796a3cd51dd3ed2ecb worker-functions-01.mjs:13039-13075; exact hashes and upload timestamps inside arming start/final persisted row. No schedule/provider writes.
DO $repair$
DECLARE
 scope jsonb := $proof$[{"output":10952,"record_id":"recZK3JWe3sfTwFel","expected":"193f008df8b5b5532e337df095430e81","updated_at":"2026-11-23T03:01:36.392+00:00","approval":"2026-11-23T03:01:26.394Z","factory_approval":"2026-11-22T02:51:11.184Z","platform":"Facebook","sources":[{"order":1,"family":"recNh4vmStscfHlQG","drive_id":"12RDh1EuxzfmSlCGbA8HzqYhwVeknwir8","url":"https://media.chicagoshining.com/studio/previews/lettered/recZK3JWe3sfTwFel/0.jpg","sha":"71526615d30836e20bbd71985922c1ccdd8cf91b3a3247fe4d0b3cd06413b430","uploaded":"2026-11-23T03:01:31.622Z","drive_sha":"6bce06d6f53a7399f2342f686307da3ffa9ac8c3d4338d731bd829b28e2ec7f8"},{"order":2,"family":"recesV7r9wqYgX43i","drive_id":"1YPYT1j832p2XUuCbzLyD7CqovsRr4KyH","url":"https://media.chicagoshining.com/studio/previews/lettered/recZK3JWe3sfTwFel/1.jpg","sha":"139e7c823e75a58c4e52c0039d771c960ec69a2f1c9d9ba4601557d5a9fbfcca","uploaded":"2026-11-23T03:01:32.597Z","drive_sha":"27158737d5ba1b5b844ef94923785ddab2ff0743922535044710dfee2e8d663b"},{"order":3,"family":"recyAOkWg9uWSmnm4","drive_id":"1SfxyyJ2SHlvBQmlW-Zpne6Zw2vthv5kM","url":"https://media.chicagoshining.com/studio/previews/lettered/recZK3JWe3sfTwFel/2.jpg","sha":"569d55658dfe55465c1c364fdfa7afdae12891278ec7a037cb0f56290374deea","uploaded":"2026-11-23T03:01:33.304Z","drive_sha":"ae2ca62513e3c47dad20a8466024d4fc1c9794275f80e4f175be87b76606b10d"},{"order":4,"family":"rect96M1GW8ZVN5a8","drive_id":"1IEiE7qRkg9GoWKSKa53rUVzn4qDFAYSu","url":"https://media.chicagoshining.com/studio/previews/lettered/recZK3JWe3sfTwFel/3.jpg","sha":"2ff32bb37f81b8bfb650366b2a618bbb22b7311f9e4e72221ab490dd453a5673","uploaded":"2026-11-23T03:01:34.149Z","drive_sha":"f9e462d400c9446305251d94eebd0a76c03c1e8ff2b4a9fc00693266260b5448"}]}]$proof$::jsonb;
 item jsonb; slide jsonb; old public.platform_outputs; after_row public.platform_outputs;
 clip jsonb; rendered jsonb; slide_record text; ids jsonb; fields jsonb; n integer; i integer; total integer:=0;
BEGIN
 IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[10952]
 THEN RAISE EXCEPTION 'exact scope required'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.output_number=(item->>'output')::integer AND p.airtable_record_id=item->>'record_id' FOR UPDATE;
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
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'authority' IS DISTINCT FROM 'supabase'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM 'ab37df44-8b8c-4394-aa45-30753bb2e4f6'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM item->>'factory_approval'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM old.airtable_record_id
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'profile_record_id' IS DISTINCT FROM 'recgtK8Z7eNADNtVy'
   OR old.error_messages->>'Review_Notes' IS DISTINCT FROM ('Native photo approve-incomplete heal (finish arming)'||E'\n\n'||'Studio Pipeline completed native-photo approve arming at '||(item->>'approval')||'.')
   OR old.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
   OR old.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'reclTDxaPCLWXYGof'
   OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS NOT NULL OR old.error_messages->>'Publish_Attempt_Count' IS NOT NULL
   OR old.error_messages ?| ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1','Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID']
   OR old.selected_clip_count IS DISTINCT FROM n OR jsonb_array_length(old.selected_assets->'selected_clips') IS DISTINCT FROM n
   OR jsonb_array_length(old.render_clip_list) IS DISTINCT FROM n
   OR EXISTS(SELECT 1 FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) OR s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number::text) OR s.fields->'Platform Output' @> jsonb_build_array(old.airtable_record_id))
  THEN RAISE EXCEPTION 'original revision or safety gate changed: %',old.output_number; END IF;
  ids:='[]'::jsonb;i:=0;
  FOR slide IN SELECT value FROM jsonb_array_elements(item->'sources') LOOP
   i:=i+1; clip:=old.selected_assets->'selected_clips'->(i-1); rendered:=old.render_clip_list->(i-1);
   IF (slide->>'order')::integer IS DISTINCT FROM i OR (clip->>'order')::integer IS DISTINCT FROM i OR (rendered->>'order')::integer IS DISTINCT FROM i
    OR coalesce(clip->>'url',clip->>'src') IS DISTINCT FROM slide->>'url'
    OR coalesce(rendered->>'url',rendered->>'src') IS DISTINCT FROM slide->>'url'
    OR coalesce(clip->>'google_drive_file_id',clip->>'googleDriveFileId') IS DISTINCT FROM slide->>'drive_id'
    OR coalesce(rendered->>'google_drive_file_id',rendered->>'googleDriveFileId') IS DISTINCT FROM slide->>'drive_id'
    OR coalesce(clip->>'media_asset_record_id',clip->>'mediaAssetRecordId') IS DISTINCT FROM slide->>'family'
    OR coalesce(rendered->>'media_asset_record_id',rendered->>'mediaAssetRecordId') IS DISTINCT FROM slide->>'family'
    OR slide->>'sha' !~ '^[a-f0-9]{64}$' OR slide->>'drive_sha' !~ '^[a-f0-9]{64}$'
    OR (slide->>'uploaded')::timestamptz <= (item->>'approval')::timestamptz
    OR (item->>'approval')::timestamptz <= (item->>'factory_approval')::timestamptz
    OR (slide->>'uploaded')::timestamptz >= old.updated_at
   THEN RAISE EXCEPTION 'original slide identity changed: %/%',old.output_number,i; END IF;
   slide_record:='rec'||substr(md5('3096-original-meta:'||old.airtable_record_id||':'||i),1,14);
   fields:=jsonb_build_object('Is Cover',i=1,'Slide Name',old.platform||' '||old.output_number||' slide '||i,
    'PO_Output_ID',jsonb_build_array(old.output_number),'Platform Output',jsonb_build_array(old.airtable_record_id),
    'Slide Number',i,'Current Order',i,'Review Status','Final Approved','Shared_Asset_Approved',true,'Approved For Final',true,
    'Final Image URL',slide->>'url','Current Image URL',slide->>'url','Asset_4x5_Public_URL',slide->>'url','Asset_4x5_Public_Status','Ready',
    'Asset_4x5_File_URL','https://drive.google.com/file/d/'||(slide->>'drive_id')||'/view','Google Drive File ID',slide->>'drive_id',
    'Asset_Family_Key',slide->>'family','Deleted From Carousel',false,
    'Studio_3096_Original_Approval_Restoration',jsonb_build_object('original_approval_at',item->>'approval','original_output_record',old.airtable_record_id,
     'source_workflow','47443949674','storage_workflow','47443949674','creative_changed',false,'sha256',slide->>'sha','drive_public_identical',false,'uploaded_at',slide->>'uploaded','approval_provenance','original_factory_receipt_then_exact_arming_transaction','historical_arming_source','c4caaa8836a14ee821801f796a3cd51dd3ed2ecb','factory_approval_at',item->>'factory_approval'));
   INSERT INTO public.carousel_slides(airtable_record_id,current_order,deleted_from_carousel,fields) VALUES(slide_record,i,false,fields);
   ids:=ids||jsonb_build_array(slide_record);total:=total+1;
  END LOOP;
  UPDATE public.platform_outputs SET error_messages=old.error_messages||jsonb_build_object('Carousel Slides',ids,
   'Studio_3096_Meta_Original_Links_v1',jsonb_build_object('version','3096-meta-original-links-v1','original_approval_at',item->>'approval',
    'source_workflow','47443949674','storage_workflow','47443949674','fence_workflow','47447504046','historical_arming_source','c4caaa8836a14ee821801f796a3cd51dd3ed2ecb','source_job','145428570897','storage_job','145428903360','factory_approval_at',item->>'factory_approval','creative_changed',false,'qualification_required',true,'provider_writes',0,'sources',item->'sources')),
   updated_at=clock_timestamp() WHERE id=old.id;
  SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
  IF (to_jsonb(after_row)-ARRAY['error_messages','updated_at']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['error_messages','updated_at'])
   OR after_row.error_messages-ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1'] IS DISTINCT FROM old.error_messages
   OR (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number))<>n
  THEN RAISE EXCEPTION 'unexpected canonical change: %',old.output_number; END IF;
 END LOOP;
 IF total<>4 THEN RAISE EXCEPTION 'exact slide budget required'; END IF;
END $repair$;
SELECT p.output_number,p.scheduled_post_date,p.image_count,p.review_status,p.publish_status,
 (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(p.output_number) AND s.deleted_from_carousel=false) AS links
 FROM public.platform_outputs p WHERE p.output_number IN (10952) ORDER BY p.output_number;