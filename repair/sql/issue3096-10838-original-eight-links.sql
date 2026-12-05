-- #3096 #10838 exact eight original slide links; each immutable R2 upload predates genuine original Factory approval.
-- Protected source/storage run 47473166224 and lane/fence run 47473176370; no dates, route, status, counters or provider changes.
DO $repair$
DECLARE
 scope jsonb := $proof$[{"output":10838,"record_id":"recAHvZX82xwWFL09","expected":"3b05cca7bdbb320c681741edfbdf6656","updated_at":"2026-11-21T14:30:46.433+00:00","approval":"2026-11-21T14:30:45.923Z","factory_approval":"2026-11-21T08:45:27.616Z","platform":"Instagram","sources":[{"order":1,"family":"reckJkP8B5ueDWVhN","drive_id":"194XfNYWdgWDxkJMKMEXAsy8H_qZwmlaw","url":"https://media.chicagoshining.com/studio/previews/lettered/recAHvZX82xwWFL09/0.jpg","sha":"cd90d75fc7f77a8df2d06171171d998c3a3a586e341892e15572bed4dd9f3977","uploaded":"2026-11-21T08:27:05.228Z","drive_sha":"894f3d7c3c6419a14d59ec44fdbf25bedee2f06cc7f49d0addf6524c8b4dcc43"},{"order":2,"family":"rect0cYG3ZrSR8WCX","drive_id":"1snsyelhx_XK3HcORy1dMhKTvf49ELYUw","url":"https://media.chicagoshining.com/studio/previews/lettered/recAHvZX82xwWFL09/1.jpg","sha":"96464538aed7fa3cc1be56e5425e49b3a4a919275d5b130839d9c5cde549ebd7","uploaded":"2026-11-21T08:27:05.893Z","drive_sha":"77e2fb0ef71fe6c2a206c9588058da3250882b7cdcc21ebf415962156546ba08"},{"order":3,"family":"rec3lB0T57JBJf4rz","drive_id":"14FHu1eaa-4q7lm_EJodGC3DAC9WNIPp0","url":"https://media.chicagoshining.com/studio/previews/lettered/recAHvZX82xwWFL09/2.jpg","sha":"40c1d0ef2ffe7fdb31af8511ab155ae567f3cd30e57357e3db6492343766dcc2","uploaded":"2026-11-21T08:27:06.511Z","drive_sha":"168c8657ea93e3e50da7b82853626cd2a72a548a1300dbc8f134ab3ef97cc964"},{"order":4,"family":"recvenSQ87FaZZaNa","drive_id":"1JAWnIuFte01Mme1Dc3NdzCb7s9SZcI9U","url":"https://media.chicagoshining.com/studio/previews/lettered/recAHvZX82xwWFL09/3.jpg","sha":"dca7e79f78987adc68dc845fff1128cf2f65a3052a78dfea830a5758414787ae","uploaded":"2026-11-21T08:27:07.444Z","drive_sha":"ec3dc6008dfa3dccf56bea9e839c712e9aeb367291d5cc23207514a858dd3f36"},{"order":5,"family":"recaxOsXeDKuDyxGj","drive_id":"1-unTZnI-bSHz35FR5hB4dIudL4MMCpzf","url":"https://media.chicagoshining.com/studio/previews/lettered/recAHvZX82xwWFL09/4.jpg","sha":"12c0c9de87ac02d5df5085f0d4cc7f8b43bd462682efb833424458e81a67df84","uploaded":"2026-11-21T08:27:08.371Z","drive_sha":"1774cb21a199a0e6fbd333b664656e3dbd837a000744a5001b8708535ef65cf5"},{"order":6,"family":"recnifb34j0QDldpj","drive_id":"1UZjkmHtIqMnc43qjWQIC1jn2MOaXGbbk","url":"https://media.chicagoshining.com/studio/previews/lettered/recAHvZX82xwWFL09/5.jpg","sha":"8cdc390368da07a3bcbf4b031f0b14e93e811ef813fae6b55173134e3217aba7","uploaded":"2026-11-21T08:27:09.125Z","drive_sha":"996fcfe3e4c3466faeeae9dad2c08a9da593a6b230ae8837b10494c72dbc10f4"},{"order":7,"family":"recN2rElB5CQEKbcn","drive_id":"1lqrSiidNTsZNJJ3YMFKshw-MaeabtbsH","url":"https://media.chicagoshining.com/studio/previews/lettered/recAHvZX82xwWFL09/6.jpg","sha":"46612608b283710a91eaccc81c46e3f9b5c3fb9d9bb57dcbbedcb6817e18ef08","uploaded":"2026-11-21T08:27:09.626Z","drive_sha":"371f3d9e42836d7e85846b69d6921afff3d877aefdf6be205eae7828696d2a8a"},{"order":8,"family":"recmEp9ivCtnduGKq","drive_id":"1Ag1ZcFvNPW4iZxNHkZUlndEwNCKCJA7q","url":"https://media.chicagoshining.com/studio/previews/lettered/recAHvZX82xwWFL09/7.jpg","sha":"57884ecb3dfcaa83c5cce4c6b0180d492e9a48d8cd09accc584f5d9bcbfc86e8","uploaded":"2026-11-21T08:27:10.356Z","drive_sha":"7db1bb269cb11dfe2e883ec7935a4186cbfc3f2cd9a449fb56edbd49322de68f"}]}]$proof$::jsonb;
 item jsonb; slide jsonb; old public.platform_outputs; after_row public.platform_outputs;
 clip jsonb; rendered jsonb; slide_record text; ids jsonb; fields jsonb; n integer; i integer; total integer:=0;
BEGIN
 IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[10838]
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
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM 'a350556c-2b1b-4dbe-8c4f-3994b2a91523'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM item->>'factory_approval'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'scheduled' IS DISTINCT FROM 'false'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'published' IS DISTINCT FROM 'false'
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM old.airtable_record_id
   OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'profile_record_id' IS DISTINCT FROM 'recgtK8Z7eNADNtVy'
   OR old.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
   OR old.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'recNGPEWX3rZ4nNRB'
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
    OR (slide->>'uploaded')::timestamptz >= (item->>'factory_approval')::timestamptz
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
     'source_workflow','47473166224','storage_workflow','47473166224','creative_changed',false,'sha256',slide->>'sha','drive_public_identical',false,'uploaded_at',slide->>'uploaded','approval_provenance','original_supabase_factory_receipt','factory_approval_at',item->>'factory_approval'));
   INSERT INTO public.carousel_slides(airtable_record_id,current_order,deleted_from_carousel,fields) VALUES(slide_record,i,false,fields);
   ids:=ids||jsonb_build_array(slide_record);total:=total+1;
  END LOOP;
  UPDATE public.platform_outputs SET error_messages=old.error_messages||jsonb_build_object('Carousel Slides',ids,
   'Studio_3096_Meta_Original_Links_v1',jsonb_build_object('version','3096-meta-original-links-v1','original_approval_at',item->>'approval',
    'source_workflow','47473166224','storage_workflow','47473166224','fence_workflow','47473176370','source_job','145526354756','storage_job','145526490973','factory_approval_at',item->>'factory_approval','creative_changed',false,'qualification_required',true,'provider_writes',0,'sources',item->'sources')),
   updated_at=clock_timestamp() WHERE id=old.id;
  SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
  IF (to_jsonb(after_row)-ARRAY['error_messages','updated_at']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['error_messages','updated_at'])
   OR after_row.error_messages-ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1'] IS DISTINCT FROM old.error_messages
   OR (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number))<>n
  THEN RAISE EXCEPTION 'unexpected canonical change: %',old.output_number; END IF;
 END LOOP;
 IF total<>8 THEN RAISE EXCEPTION 'exact slide budget required'; END IF;
END $repair$;
SELECT p.output_number,p.scheduled_post_date,p.image_count,p.review_status,p.publish_status,
 (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(p.output_number) AND s.deleted_from_carousel=false) AS links
 FROM public.platform_outputs p WHERE p.output_number IN (10838) ORDER BY p.output_number;