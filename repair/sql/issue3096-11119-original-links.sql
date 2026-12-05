-- #3096 #11119 exact four original associations; stored legacy full approval and independently approved sibling.
-- Historical source 2b7574a21cbfb369e820258feb75abc787cb40c7: worker-functions-01.mjs:13042-13066, worker-functions-04.mjs:3275-3317,3433-3458, desk-inventory.mjs:1274+. No approval, schedule or provider mutation. Before execution recheck fresh protected lane/fence/ledger and original row revision; do not execute on stale fence observation.
DO $repair$
DECLARE
 scope jsonb := $proof$[{"output":11119,"record_id":"recWQ1GmwVBPeTMF2","expected":"5252ba02dd71bd872c6bfd01c4c3508b","updated_at":"2026-11-23T02:31:21.961+00:00","approval":"2026-11-23T02:31:20.108Z","first_approval":"2026-11-22T07:01:37.621Z","next_arming":"2026-11-22T07:31:28.795Z","sibling_approval":"2026-11-22T06:47:37.244Z","platform":"Facebook","sources":[{"order":1,"family":"recEjWHH4m1zS1D30","drive_id":"1y3K9YNTK_5eZUIXxDWnWXDrRBu46ntt7","url":"https://media.chicagoshining.com/studio/previews/lettered/recWQ1GmwVBPeTMF2/0.jpg","sha":"80a0512da1300d11eda2d85c622595e28073070914c5cf758ffc4efe33530f8b","uploaded":"2026-11-22T07:01:43.649Z","drive_sha":"4446304354803bb73b787873ef168ddf971d858429adadae028d82a1dd2abf93"},{"order":2,"family":"rec4PzqA3eHrUTSiY","drive_id":"1NRyHWWO6KSNi8H9j5sq5r7CDE4hwCJ9H","url":"https://media.chicagoshining.com/studio/previews/lettered/recWQ1GmwVBPeTMF2/1.jpg","sha":"58e2a8faa36c1ecfc22320110450ae0c89ad03bdc76c8d7d01b3665f48a0c608","uploaded":"2026-11-22T07:01:44.278Z","drive_sha":"f0977e38aa56ba1f43ee3eb7dd2c7334765cb7fa93217ee7ae153c4ac67aaa2d"},{"order":3,"family":"recUgvA4CAgzz3F7c","drive_id":"11hq2NlgU6Fz82UwGDxZKWuS2ky5gpw0y","url":"https://media.chicagoshining.com/studio/previews/lettered/recWQ1GmwVBPeTMF2/2.jpg","sha":"66d9cd2cf3c99df991708e16d27b8807c821c192649e93c302ca6845c55cf218","uploaded":"2026-11-22T07:01:44.783Z","drive_sha":"12e9a004c582e4b15c7151b1547935405af9f6e5646d16a5ccfb3be7189e84ca"},{"order":4,"family":"recY0hP0fVnp1Ray1","drive_id":"1wUB1Fj80L0sYn2ggUgzsSR_Lv9Ir06ow","url":"https://media.chicagoshining.com/studio/previews/lettered/recWQ1GmwVBPeTMF2/3.jpg","sha":"82dae0c1c2b25fff62502a4e6b531342ae0e857172dfaa6c1b224f60b8440314","uploaded":"2026-11-22T07:01:45.407Z","drive_sha":"485f69cb1261336855b03e664d703cf2edabd5b93514e7b947364dc9c0f1104a"}]}]$proof$::jsonb;
 item jsonb; slide jsonb; old public.platform_outputs; sibling public.platform_outputs; peer_slide jsonb; after_row public.platform_outputs;
 clip jsonb; rendered jsonb; slide_record text; ids jsonb; fields jsonb; n integer; i integer; total integer:=0;
BEGIN
 IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[11119]
 THEN RAISE EXCEPTION 'exact scope required'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.output_number=(item->>'output')::integer AND p.airtable_record_id=item->>'record_id' FOR UPDATE;
  SELECT * INTO STRICT sibling FROM public.platform_outputs p WHERE p.output_number=11118 AND p.airtable_record_id='rec1IzBNt8A8dH8ml' FOR SHARE;
  IF sibling.content_item_id IS DISTINCT FROM old.content_item_id OR sibling.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'recZKksa3KiERkIf3'
   OR sibling.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'authority' IS DISTINCT FROM 'supabase'
   OR sibling.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM item->>'sibling_approval'
   OR sibling.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM sibling.airtable_record_id
   OR sibling.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM 'e66968fb-e382-4255-a1b5-8d7638bdf362'
   OR sibling.error_messages->'Studio_3096_Historical_MAE_Receipt'->>'state' IS DISTINCT FROM 'committed'
   OR (item->>'sibling_approval')::timestamptz >= (item->>'first_approval')::timestamptz
   OR jsonb_array_length(sibling.error_messages->'Studio_3096_Meta_Original_Links_v1'->'sources') IS DISTINCT FROM 4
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
   OR old.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
   OR old.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'recZKksa3KiERkIf3'
   OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS NOT NULL OR old.error_messages->>'Publish_Attempt_Count' IS NOT NULL
   OR old.error_messages ?| ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1','Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID']
   OR old.selected_clip_count IS DISTINCT FROM n OR jsonb_array_length(old.selected_assets->'selected_clips') IS DISTINCT FROM n
   OR jsonb_array_length(old.render_clip_list) IS DISTINCT FROM n
   OR EXISTS(SELECT 1 FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) OR s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number::text) OR s.fields->'Platform Output' @> jsonb_build_array(old.airtable_record_id))
  THEN RAISE EXCEPTION 'original revision or safety gate changed: %',old.output_number; END IF;
  ids:='[]'::jsonb;i:=0;
  FOR slide IN SELECT value FROM jsonb_array_elements(item->'sources') LOOP
   i:=i+1; clip:=old.selected_assets->'selected_clips'->(i-1); rendered:=old.render_clip_list->(i-1);
   peer_slide:=sibling.error_messages->'Studio_3096_Meta_Original_Links_v1'->'sources'->(i-1);
   IF peer_slide->>'sha' IS DISTINCT FROM slide->>'sha' OR peer_slide->>'drive_sha' IS DISTINCT FROM slide->>'drive_sha'
    OR peer_slide->>'family' IS DISTINCT FROM slide->>'family' OR peer_slide->>'drive_id' IS DISTINCT FROM slide->>'drive_id'
    OR (peer_slide->>'order')::integer IS DISTINCT FROM i
    OR (peer_slide->>'uploaded')::timestamptz >= (item->>'sibling_approval')::timestamptz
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
   slide_record:='rec'||substr(md5('3096-original-meta:'||old.airtable_record_id||':'||i),1,14);
   fields:=jsonb_build_object('Is Cover',i=1,'Slide Name',old.platform||' '||old.output_number||' slide '||i,
    'PO_Output_ID',jsonb_build_array(old.output_number),'Platform Output',jsonb_build_array(old.airtable_record_id),
    'Slide Number',i,'Current Order',i,'Review Status','Final Approved','Shared_Asset_Approved',true,'Approved For Final',true,
    'Final Image URL',slide->>'url','Current Image URL',slide->>'url','Asset_4x5_Public_URL',slide->>'url','Asset_4x5_Public_Status','Ready',
    'Asset_4x5_File_URL','https://drive.google.com/file/d/'||(slide->>'drive_id')||'/view','Google Drive File ID',slide->>'drive_id',
    'Asset_Family_Key',slide->>'family','Deleted From Carousel',false,
    'Studio_3096_Original_Approval_Restoration',jsonb_build_object('original_approval_at',item->>'first_approval','last_arming_at',item->>'approval','original_output_record',old.airtable_record_id,
     'source_workflow','47443949674','storage_workflow','47443949674','creative_changed',false,'sha256',slide->>'sha','drive_public_identical',false,'uploaded_at',slide->>'uploaded','approval_provenance','legacy_full_approve_with_exact_independently_approved_sibling','historical_arming_source','2b7574a21cbfb369e820258feb75abc787cb40c7','full_approve_start',item->>'first_approval','next_arming',item->>'next_arming','sibling_factory_approval_at',item->>'sibling_approval','sibling_output_number',11118));
   INSERT INTO public.carousel_slides(airtable_record_id,current_order,deleted_from_carousel,fields) VALUES(slide_record,i,false,fields);
   ids:=ids||jsonb_build_array(slide_record);total:=total+1;
  END LOOP;
  UPDATE public.platform_outputs SET error_messages=old.error_messages||jsonb_build_object('Carousel Slides',ids,
   'Studio_3096_Meta_Original_Links_v1',jsonb_build_object('version','3096-meta-original-links-v1','original_approval_at',item->>'first_approval','last_arming_at',item->>'approval',
    'source_workflow','47443949674','storage_workflow','47443949674','historical_fence_workflow','47447504046','fresh_fence_required_before_apply',true,'historical_arming_source','2b7574a21cbfb369e820258feb75abc787cb40c7','full_approve_start',item->>'first_approval','next_arming',item->>'next_arming','source_job','145428570897','storage_job','145428903360','sibling_factory_approval_at',item->>'sibling_approval','sibling_output_number',11118,'creative_changed',false,'qualification_required',true,'provider_writes',0,'sources',item->'sources')),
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
 FROM public.platform_outputs p WHERE p.output_number IN (11119) ORDER BY p.output_number;