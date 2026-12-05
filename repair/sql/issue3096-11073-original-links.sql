-- #3096 #11073 original gallery associations, original Factory receipt plus historically documented branding inside arming transaction.
-- Source 8796a137dc445763587ed8b6511c16e3e8fe1b8f worker-functions-01.mjs:12991-13021; exact hashes and upload timestamps inside arming start/final persisted row. No schedule/provider writes.
DO $repair$
DECLARE
 scope jsonb := $proof$[{"output":11073,"record_id":"recnTpFgMleeeljQd","expected":"41c20f24eee75ea840151ca71e86d8ee","updated_at":"2026-11-22T06:31:43.547+00:00","approval":"2026-11-22T06:31:42.904Z","factory_approval":"2026-11-22T05:56:19.851Z","arming_start":"2026-11-22T06:02:54.798Z","next_arming":"2026-11-22T06:03:09.965Z","platform":"Instagram","sources":[{"order":1,"family":"rec9VcRdL9tgdeizM","drive_id":"1KuzbrSFUxFdBGA6eFYEhuKr8c33OTHko","url":"https://media.chicagoshining.com/studio/previews/lettered/recnTpFgMleeeljQd/0.jpg","sha":"52c35a9299b0a80377e3447dd7ec06ef4105eb2424d9d6cbbbb8147efb614b61","uploaded":"2026-11-22T06:02:55.951Z","drive_sha":"5ae6a8ee6fdb5222b9141c59169c5557176093fcf11c0479ed65e1a5291f31de"},{"order":2,"family":"recdmrkr5kx5H9II8","drive_id":"19hKQi-_XKhGD7lK7jhX8xc57CL3gxHIZ","url":"https://media.chicagoshining.com/studio/previews/lettered/recnTpFgMleeeljQd/1.jpg","sha":"cb447ccc7ae8c42101e775a179ce84c1a7bd215ad4452a819dc341a248d31f6f","uploaded":"2026-11-22T06:02:56.524Z","drive_sha":"e162dcdf9e2782a565760ab0c4d0f7feb45814956a6587b45cadbe8d4975879d"},{"order":3,"family":"reckMUlTzFFLobOXe","drive_id":"1grDzKvsuhMXShxsdwHqiwqkUXy4Kh22K","url":"https://media.chicagoshining.com/studio/previews/lettered/recnTpFgMleeeljQd/2.jpg","sha":"d41decef068260f36acb6c62e3227305456eb5058a957298e163d61f6262752a","uploaded":"2026-11-22T06:02:56.988Z","drive_sha":"4dbfeec840789d736eb5695a292347aed94c65198995cbd484e4605a9addf7ac"},{"order":4,"family":"recv8NTvvvLwFeYkz","drive_id":"10dycVeDpZ_40c1LSsatwcl4cWpYkptU8","url":"https://media.chicagoshining.com/studio/previews/lettered/recnTpFgMleeeljQd/3.jpg","sha":"d07ceb9d19c469dd79c87bb283a38f0e39d04d8d7b14b2fafcda7093471ef38e","uploaded":"2026-11-22T06:02:57.684Z","drive_sha":"c9d62a90f0b50c313182547f3a053cb1b97b5a2a58209ed429c0078a21e02eb4"}]}]$proof$::jsonb;
 item jsonb; slide jsonb; old public.platform_outputs; after_row public.platform_outputs;
 clip jsonb; rendered jsonb; slide_record text; ids jsonb; fields jsonb; n integer; i integer; total integer:=0;
BEGIN
 IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[11073]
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
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM '7ff2887f-b6b3-439f-9d4f-fab77d3387ee'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM item->>'factory_approval'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM old.airtable_record_id
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'profile_record_id' IS DISTINCT FROM 'recgtK8Z7eNADNtVy'
   OR old.error_messages->>'Review_Notes' IS DISTINCT FROM ('Native photo approve-incomplete heal (finish arming)'||E'\n\n'||'Studio Pipeline completed native-photo approve arming at '||(item->>'arming_start')||'.'||E'\n\n'||'Native photo approve-incomplete heal (finish arming)'||E'\n\n'||'Studio Pipeline completed native-photo approve arming at '||(item->>'next_arming')||'.'||E'\n\n'||'Native photo approve-incomplete heal (finish arming)'||E'\n\n'||'Studio Pipeline completed native-photo approve arming at '||(item->>'approval')||'.')
   OR old.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
   OR old.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'rec0FNU6DQES3jX3X'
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
    OR (slide->>'uploaded')::timestamptz <= (item->>'arming_start')::timestamptz
    OR (slide->>'uploaded')::timestamptz >= (item->>'next_arming')::timestamptz
    OR (item->>'arming_start')::timestamptz <= (item->>'factory_approval')::timestamptz
    OR (item->>'next_arming')::timestamptz >= (item->>'approval')::timestamptz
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
     'source_workflow','47443949674','storage_workflow','47443949674','creative_changed',false,'sha256',slide->>'sha','drive_public_identical',false,'uploaded_at',slide->>'uploaded','approval_provenance','original_factory_receipt_then_exact_arming_transaction','historical_arming_source','8796a137dc445763587ed8b6511c16e3e8fe1b8f','arming_start',item->>'arming_start','next_arming',item->>'next_arming','factory_approval_at',item->>'factory_approval'));
   INSERT INTO public.carousel_slides(airtable_record_id,current_order,deleted_from_carousel,fields) VALUES(slide_record,i,false,fields);
   ids:=ids||jsonb_build_array(slide_record);total:=total+1;
  END LOOP;
  UPDATE public.platform_outputs SET error_messages=old.error_messages||jsonb_build_object('Carousel Slides',ids,
   'Studio_3096_Meta_Original_Links_v1',jsonb_build_object('version','3096-meta-original-links-v1','original_approval_at',item->>'approval',
    'source_workflow','47443949674','storage_workflow','47443949674','fence_workflow','47447504046','historical_arming_source','8796a137dc445763587ed8b6511c16e3e8fe1b8f','arming_start',item->>'arming_start','next_arming',item->>'next_arming','source_job','145428570897','storage_job','145428903360','factory_approval_at',item->>'factory_approval','creative_changed',false,'qualification_required',true,'provider_writes',0,'sources',item->'sources')),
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
 FROM public.platform_outputs p WHERE p.output_number IN (11073) ORDER BY p.output_number;