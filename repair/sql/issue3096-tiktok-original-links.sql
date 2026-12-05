-- #3096: restore original native TikTok slide links only (16 exact original bytes).
-- Proof: protected 46361232094; initial-fence/lane observation 46362499822.
-- No publication admission, count/route arming, schedule, status, or provider writes.
DO $repair$
DECLARE
  scope jsonb := $proof$[{"output":10916,"record_id":"recx8BrHMemXATmYc","expected":"cd9f46cb5e893fa3c0063dfc1ee6a886","updated_at":"2026-11-22T03:02:05.977+00:00","approval":"2026-11-22T03:02:05.977Z","sources":[{"order":1,"family":"recM4zbjQkFhVVMXK","drive_id":"1_EM1YL9DxEOWJd27xtFBdcPDs_TOzAJI","url":"https://media.chicagoshining.com/studio/previews/item4/recZIGCGSDsLwS2ma/ITEM4-VARIANT-fill-crop-v2-recZIGCGSDsLwS2ma-cf0cb239fb074294b1-9x16-1_EM1YL9DxEOWJd27xtFBdcPDs_TOzAJI.jpg","sha":"4266e556ab780980af535934c8e9f39e14483392eae757e32f9882f4130d994d"},{"order":2,"family":"recWIUe6tYAaybrGj","drive_id":"1JRNTS4sVYxWuOQHRoOa8wA_zZg9kxSzT","url":"https://media.chicagoshining.com/studio/previews/item4/recZIGCGSDsLwS2ma/ITEM4-VARIANT-fill-crop-v2-recZIGCGSDsLwS2ma-892ca3e1cb7844b5a0-9x16-1JRNTS4sVYxWuOQHRoOa8wA_zZg9kxSzT.jpg","sha":"dbf890bf460095d1ddf0a59d2fc77f56957bf7274038d725f3a95f8850567bba"},{"order":3,"family":"recEjWHH4m1zS1D30","drive_id":"1bvXbl2GoYMgtPfUQzGoHQDsQVDiw1RKX","url":"https://media.chicagoshining.com/studio/previews/item4/recZIGCGSDsLwS2ma/ITEM4-VARIANT-fill-crop-v2-recZIGCGSDsLwS2ma-13fbd8e14b514b95b8-9x16-1bvXbl2GoYMgtPfUQzGoHQDsQVDiw1RKX.jpg","sha":"70ec459e756abac41cca2b894d845a63be53b33fecc49909d9300fcb7b50a3fe"},{"order":4,"family":"rec6fgsikxTm0EuoM","drive_id":"1klzT5Fehm1EZ2CdVm7fR27nF2d89qE2M","url":"https://media.chicagoshining.com/studio/previews/item4/recZIGCGSDsLwS2ma/ITEM4-VARIANT-fill-crop-v2-recZIGCGSDsLwS2ma-2ea7b5b814514104bd-9x16-1klzT5Fehm1EZ2CdVm7fR27nF2d89qE2M.jpg","sha":"264a709d3b1f1cebda376e2e14c3ec5f074113c20a57c31a8c9bb635c383f7ae"}]},{"output":10920,"record_id":"recorT18VvqOTUFMq","expected":"6c5ef79999d690c9a621c021ac244cfb","updated_at":"2026-11-22T02:47:28.167+00:00","approval":"2026-11-22T02:47:28.167Z","sources":[{"order":1,"family":"recnst4prHy1HUh7g","drive_id":"1gW8mYTcd8k-VvreKA9ejWXmYd5fvjb2-","url":"https://media.chicagoshining.com/studio/previews/item4/recLUFcBHAsMu5wmM/ITEM4-VARIANT-fill-crop-v2-recLUFcBHAsMu5wmM-382265c27ce74bb697-9x16-1gW8mYTcd8k-VvreKA9ejWXmYd5fvjb2-.jpg","sha":"8ed25c3b7f51595cff4eabab3184dd49a0f843904319a4bff619667f96579666"},{"order":2,"family":"recLhJF8zmAY0IkPk","drive_id":"1AZrHMXM5tX0W9MlQWRLwEzsf8Z2x4_tj","url":"https://media.chicagoshining.com/studio/previews/item4/recLUFcBHAsMu5wmM/ITEM4-VARIANT-fill-crop-v2-recLUFcBHAsMu5wmM-ae113a85c48146bfa2-9x16-1AZrHMXM5tX0W9MlQWRLwEzsf8Z2x4_tj.jpg","sha":"438367e39120b6f773b1af0007671ce4006396c96091f10076d6fc93d798ed47"},{"order":3,"family":"recoDssVW0y21WUq9","drive_id":"1Ut4Ht1mMxM5X7deW97uV-bmnweyTP7yU","url":"https://media.chicagoshining.com/studio/previews/item4/recLUFcBHAsMu5wmM/ITEM4-VARIANT-fill-crop-v2-recLUFcBHAsMu5wmM-f66dfd97fa3b46b3af-9x16-1Ut4Ht1mMxM5X7deW97uV-bmnweyTP7yU.jpg","sha":"5e7beb3a3e4a0ebb6fb8f29ab30acb1cf7c81eb45f9f292e9aae024f335379af"},{"order":4,"family":"rectDmfNkFY1TZ1kS","drive_id":"1Jwxew7U08B-_6Yn1wOfyMMGXD35WL66L","url":"https://media.chicagoshining.com/studio/previews/item4/recLUFcBHAsMu5wmM/ITEM4-VARIANT-fill-crop-v2-recLUFcBHAsMu5wmM-7cf4c7e2c4e34d1784-9x16-1Jwxew7U08B-_6Yn1wOfyMMGXD35WL66L.jpg","sha":"9402b3519ff20e87c1896dfeab09f3216cb9d3d9538ae28e9c6789b89cc6cfd1"},{"order":5,"family":"recNkd043rgI8Nw30","drive_id":"1VxXnvPRBIvpWVdL1NXtVdVMq7Lg7rXKW","url":"https://media.chicagoshining.com/studio/previews/item4/recLUFcBHAsMu5wmM/ITEM4-VARIANT-fill-crop-v2-recLUFcBHAsMu5wmM-6ed765ae650a4e9f84-9x16-1VxXnvPRBIvpWVdL1NXtVdVMq7Lg7rXKW.jpg","sha":"07d8cac3b1dd425bc7351307afbf0d1f8b8fd69c5d2571d787bc98bffdf05261"},{"order":6,"family":"recLI7BpwCpOtsGBM","drive_id":"1bZ_8TMtMf-umuqXcW4AY9Ujsuej5Fy5B","url":"https://media.chicagoshining.com/studio/previews/item4/recLUFcBHAsMu5wmM/ITEM4-VARIANT-fill-crop-v2-recLUFcBHAsMu5wmM-df71a8f9d1444b52af-9x16-1bZ_8TMtMf-umuqXcW4AY9Ujsuej5Fy5B.jpg","sha":"ce04ef265b4c7d28f98104de35c2ebcc58e12e195546b4fcdb68bdf1ed483391"},{"order":7,"family":"recOC9czu5udwyVGy","drive_id":"1SpBDt0Ik75GdG7EXRerf1hydppS65k4j","url":"https://media.chicagoshining.com/studio/previews/item4/recLUFcBHAsMu5wmM/ITEM4-VARIANT-fill-crop-v2-recLUFcBHAsMu5wmM-e848d41727274c65b1-9x16-1SpBDt0Ik75GdG7EXRerf1hydppS65k4j.jpg","sha":"8150bcbb805e48434bbd7c021eec5a9c7135ea2917b422bf04f273016f4d3390"},{"order":8,"family":"recXo4q6vFx5X4nJp","drive_id":"1dl1MFfwA8eONe8kE3SzkWFddQO16-fFX","url":"https://media.chicagoshining.com/studio/previews/item4/recLUFcBHAsMu5wmM/ITEM4-VARIANT-fill-crop-v2-recLUFcBHAsMu5wmM-f9d5cd156ace43999f-9x16-1dl1MFfwA8eONe8kE3SzkWFddQO16-fFX.jpg","sha":"aaf87292f95b4fd8e8bedee5ae06bb1b911ea97ed1daffd2b65e0956884bfa5b"}]},{"output":10942,"record_id":"rectmXzJfDC0r4dtn","expected":"d489f518ea80608e56a6eb5b68fecfcd","updated_at":"2026-11-22T02:51:03.785+00:00","approval":"2026-11-22T02:51:03.785Z","sources":[{"order":1,"family":"recTmhwj1WfQsAN53","drive_id":"1NxFUCb75ZSiOpbYYkJPSy3hTXs-hLmqM","url":"https://media.chicagoshining.com/studio/previews/item4/recu8ATERsaL6IWhJ/ITEM4-VARIANT-fill-crop-v2-recu8ATERsaL6IWhJ-70a563d4c937479590-9x16-1NxFUCb75ZSiOpbYYkJPSy3hTXs-hLmqM.jpg","sha":"4195bf4a3b5c0112f3d25f63393d10a6cf273f8b9cbf93d74422f516983d2b4a"},{"order":2,"family":"recs5HnRK1m9NUiae","drive_id":"1Y65BdOWci0cHejJpA975FbLSB6ZVBRgU","url":"https://media.chicagoshining.com/studio/previews/item4/recu8ATERsaL6IWhJ/ITEM4-VARIANT-fill-crop-v2-recu8ATERsaL6IWhJ-7680368395534779a7-9x16-1Y65BdOWci0cHejJpA975FbLSB6ZVBRgU.jpg","sha":"4737376d7d9b3179964cdfe9e522db59fce0853f6c18e641f4d254c1045df24a"},{"order":3,"family":"recspPd6gC5oXS1U8","drive_id":"14zx-18MmGo5NHW5Ytw-wyZUhTzbS5kf7","url":"https://media.chicagoshining.com/studio/previews/item4/recu8ATERsaL6IWhJ/ITEM4-VARIANT-fill-crop-v2-recu8ATERsaL6IWhJ-eba1b18b88d5459982-9x16-14zx-18MmGo5NHW5Ytw-wyZUhTzbS5kf7.jpg","sha":"23b6dc191bc4b3ada4180a4bf8c9b2116d59151bc4c713256de788fe510529a0"},{"order":4,"family":"recUHnK4PM9kB8LAK","drive_id":"1ASw9Q5RsUUTzCYZ3vPiRL2YRerhmW0mn","url":"https://media.chicagoshining.com/studio/previews/item4/recu8ATERsaL6IWhJ/ITEM4-VARIANT-fill-crop-v2-recu8ATERsaL6IWhJ-fa3ac93608b34653a3-9x16-1ASw9Q5RsUUTzCYZ3vPiRL2YRerhmW0mn.jpg","sha":"fed528aa5e37773e144e4dc60b029b5dafbc2ab734e093fd37799905f67c8058"}]}]$proof$::jsonb;
  item jsonb; slide jsonb; old public.platform_outputs; after_row public.platform_outputs;
  clip jsonb; rendered jsonb; slide_record text; ids jsonb; fields jsonb; n integer; i integer; total integer:=0;
BEGIN
  IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[10916,10920,10942]
  THEN RAISE EXCEPTION 'exact scope required'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
    SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.output_number=(item->>'output')::integer
      AND p.airtable_record_id=item->>'record_id' FOR UPDATE;
    n:=jsonb_array_length(item->'sources');
    IF md5(to_jsonb(old)::text) IS DISTINCT FROM item->>'expected' OR old.updated_at IS DISTINCT FROM (item->>'updated_at')::timestamptz
      OR old.platform IS DISTINCT FROM 'TikTok' OR old.platform_output_type IS DISTINCT FROM 'TikTok Slideshow'
      OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.review_status IS DISTINCT FROM 'Approved'
      OR old.output_status IS DISTINCT FROM 'Approved for Publishing' OR old.publish_status IS DISTINCT FROM 'Ready to Schedule'
      OR old.publish_method IS DISTINCT FROM 'Automated' OR old.auto_publish_enabled IS DISTINCT FROM true OR old.do_not_publish IS DISTINCT FROM false
      OR old.publish_retry_eligible IS FALSE OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.test_run_id IS NOT NULL
      OR old.publish_hold_reason IS NOT NULL OR old.scheduled_post_date>=now()
      OR old.image_count IS NOT NULL OR old.tiktok_9x16_ready_count IS NOT NULL OR old.image_output_selected IS NOT NULL
      OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'approval'
      OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM old.airtable_record_id
      OR old.error_messages ?| ARRAY['Carousel Slides','Studio_3096_TikTok_Original_Links_v1','Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt']
      OR old.selected_clip_count IS DISTINCT FROM n OR jsonb_array_length(old.selected_assets->'selected_clips') IS DISTINCT FROM n
      OR jsonb_array_length(old.render_clip_list) IS DISTINCT FROM n
      OR EXISTS(SELECT 1 FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) OR s.fields->'Platform Output' @> jsonb_build_array(old.airtable_record_id))
      OR EXISTS(SELECT 1 FROM public.tiktok_handoff_claims t WHERE t.output_record_id=old.airtable_record_id)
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
        OR slide->>'sha' !~ '^[a-f0-9]{64}$'
      THEN RAISE EXCEPTION 'original slide identity changed: %/%',old.output_number,i; END IF;
      slide_record:='rec'||substr(md5('3096-original-tiktok:'||old.airtable_record_id||':'||i),1,14);
      fields:=jsonb_build_object('Is Cover',i=1,'Slide Name','TikTok '||old.output_number||' slide '||i,
        'PO_Output_ID',jsonb_build_array(old.output_number),'Platform Output',jsonb_build_array(old.airtable_record_id),
        'Slide Number',i,'Current Order',i,'Review Status','Final Approved','Shared_Asset_Approved',true,'Approved For Final',true,
        'Final Image URL',slide->>'url','Current Image URL',slide->>'url','Asset_9x16_Public_URL',slide->>'url','Asset_9x16_Public_Status','Ready',
        'Asset_9x16_File_URL','https://drive.google.com/file/d/'||(slide->>'drive_id')||'/view','Google Drive File ID',slide->>'drive_id',
        'Asset_Family_Key',slide->>'family','Deleted From Carousel',false,
        'Studio_3096_Original_Approval_Restoration',jsonb_build_object('original_approval_at',item->>'approval','original_output_record',old.airtable_record_id,
          'source_workflow','46361232094','creative_changed',false,'sha256',slide->>'sha','drive_public_identical',true));
      INSERT INTO public.carousel_slides(airtable_record_id,current_order,deleted_from_carousel,fields) VALUES(slide_record,i,false,fields);
      ids:=ids||jsonb_build_array(slide_record);total:=total+1;
    END LOOP;
    UPDATE public.platform_outputs SET error_messages=old.error_messages||jsonb_build_object('Carousel Slides',ids,
      'Studio_3096_TikTok_Original_Links_v1',jsonb_build_object('version','3096-tiktok-original-links-v1','original_approval_at',item->>'approval',
      'source_workflow','46361232094','fence_workflow','46362499822','creative_changed',false,'qualification_required',true,'provider_writes',0,'sources',item->'sources')),
      updated_at=clock_timestamp() WHERE id=old.id;
    SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
    IF (to_jsonb(after_row)-ARRAY['error_messages','updated_at']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['error_messages','updated_at'])
      OR after_row.error_messages-ARRAY['Carousel Slides','Studio_3096_TikTok_Original_Links_v1'] IS DISTINCT FROM old.error_messages
      OR (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number))<>n
    THEN RAISE EXCEPTION 'unexpected canonical change: %',old.output_number; END IF;
  END LOOP;
  IF total<>16 THEN RAISE EXCEPTION 'exact slide budget required'; END IF;
END $repair$;
SELECT p.output_number,p.scheduled_post_date,p.image_count,p.tiktok_9x16_ready_count,p.review_status,p.publish_status,
 (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(p.output_number) AND s.deleted_from_carousel=false) AS links
 FROM public.platform_outputs p WHERE p.output_number IN (10916,10920,10942) ORDER BY p.output_number;
