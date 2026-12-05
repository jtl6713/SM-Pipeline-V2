-- #3096 exact #10889 missing selection projection and original slide associations.
-- Reconstruct only from immutable preapproval request, master/variant inventory and exact lettered render.
-- Original legacy approval and sibling Factory authority are preserved; no new approval, schedule or provider writes.
-- Requires fresh protected source/storage and lane/fence/ledger proof before applying.
DO $repair$
DECLARE
  sources jsonb := $proof$[{"order":1,"master_id":"44e47753342b45bba1","family":"rec05Z83pXSEf3IEi","drive_id":"1w1cqTW6UoSx0LnXKVvTGhaKVmvdApreQ","url":"https://media.chicagoshining.com/studio/previews/lettered/recxRQboMpZuig6Cb/0.jpg","sha":"cf7fa58a2207d3ff99fbcccd6282ab6fe49a622ce16d72ffbb56693a0395cf27","drive_sha":"51ee0ba6aa7998f2d54e15e8a620d7f9806c63512852174b2a094c298d37be63","uploaded":"2026-11-21T15:01:21.237Z"},{"order":2,"master_id":"971d3f7b867b4c0abb","family":"recGUfybolgFKnFtJ","drive_id":"16fjMvVDod8cHxh4-bMsU0AMntbfXep-D","url":"https://media.chicagoshining.com/studio/previews/lettered/recxRQboMpZuig6Cb/1.jpg","sha":"d011169dacf58b9d24c232a0cc001d22480f2840116947ca17e5239bf382b5d1","drive_sha":"5d4fec91a147f2a1d083f1539996bdf14456fe7bf1caa2a631952e72743d1078","uploaded":"2026-11-21T15:01:21.871Z"},{"order":3,"master_id":"173776688f0c4ae492","family":"recqVw4ijxhQvuTrD","drive_id":"1eZdS0qSNrw8ffq8qUbXGnwvO7qHsU0fW","url":"https://media.chicagoshining.com/studio/previews/lettered/recxRQboMpZuig6Cb/2.jpg","sha":"dc36829873f59a6affeb1d19cc6f31619beada3fcb9c0e34bec4d7f3e7fc8388","drive_sha":"c9add0283150d15dd48a00396dc8680cc4e66cd29939a32db0a6cb6495b6076e","uploaded":"2026-11-21T15:01:22.447Z"},{"order":4,"master_id":"9ca6eeba417d4aa7a6","family":"recIdbxeyZ4zCKIbb","drive_id":"1DXWfDmy-MEIHQ5AMXPHoS1KzCaj2nP8d","url":"https://media.chicagoshining.com/studio/previews/lettered/recxRQboMpZuig6Cb/3.jpg","sha":"bcb0e40d7b9a567fc39d93545d01c4b077ce3b1ae8c49be070de77b64052bfca","drive_sha":"24649fe4fb0432512afcf673baf3acd097378dbeb38a48183fce8e316988f6e4","uploaded":"2026-11-21T15:01:23.134Z"}]$proof$::jsonb;
  old public.platform_outputs; after_row public.platform_outputs; peer public.platform_outputs;
  pr public.production_requests; link public.production_request_outputs;
  slide jsonb; m jsonb; v jsonb; variant jsonb; rendered jsonb; selected jsonb;
  ids jsonb:='[]'::jsonb; clips jsonb:='[]'::jsonb; manifest jsonb; fields jsonb; provenance jsonb;
  i integer:=0; slide_record text;
BEGIN
  SELECT * INTO STRICT old FROM public.platform_outputs WHERE output_number=10889 AND airtable_record_id='recxRQboMpZuig6Cb' FOR UPDATE;
  SELECT * INTO STRICT pr FROM public.production_requests WHERE airtable_record_id='rec8JA6CPgUMS0xKS' FOR SHARE;
  SELECT * INTO STRICT link FROM public.production_request_outputs WHERE production_request_id=pr.id AND platform_output_id=old.id FOR SHARE;
  SELECT * INTO STRICT peer FROM public.platform_outputs WHERE output_number=10892 AND airtable_record_id='rec99E4rq2f2AIDUe' FOR SHARE;
  IF md5(to_jsonb(old)::text) IS DISTINCT FROM '124b92d8340a1dcd80acd3f3bd913a78'
    OR md5(to_jsonb(pr)::text) IS DISTINCT FROM 'a8d90d7bd978c47cff71b7a8e5c2510d'
    OR md5(to_jsonb(link)::text) IS DISTINCT FROM '5200e5ede3542f4dbea826211083c455'
    OR pr.promoted_content_item_id IS DISTINCT FROM old.content_item_id OR pr.variant_status IS DISTINCT FROM 'Ready'
    OR link.aspect_ratio IS DISTINCT FROM '4:5'
    OR pr.updated_at>='2026-11-21T15:01:07.107Z'::timestamptz OR link.updated_at>='2026-11-21T15:01:07.107Z'::timestamptz
    OR peer.content_item_id IS DISTINCT FROM old.content_item_id OR peer.content_profile_id IS DISTINCT FROM old.content_profile_id
    OR peer.review_status IS DISTINCT FROM 'Approved' OR peer.output_status IS DISTINCT FROM 'Published' OR peer.published_at IS NULL
    OR peer.selected_assets->>'production_request_record_id' IS DISTINCT FROM pr.airtable_record_id
    OR peer.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'authority' IS DISTINCT FROM 'supabase'
    OR peer.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM '35b66c92-cec4-4485-90d2-658994fa207b'
    OR peer.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM peer.airtable_record_id
    OR peer.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM '2026-11-21T14:50:50.076Z'
    OR old.selected_assets IS NOT NULL OR old.selected_clip_count IS DISTINCT FROM 4 OR old.image_count IS DISTINCT FROM 4
    OR old.image_output_selected IS DISTINCT FROM true OR old.render_status IS DISTINCT FROM 'Native Photo Route'
    OR old.platform IS DISTINCT FROM 'Instagram' OR old.platform_output_type IS DISTINCT FROM 'Instagram Carousel'
    OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
    OR old.publish_status IS DISTINCT FROM 'Ready to Schedule' OR old.publish_method IS DISTINCT FROM 'Automated'
    OR old.auto_publish_enabled IS DISTINCT FROM true OR old.do_not_publish IS DISTINCT FROM false OR old.publish_retry_eligible IS FALSE
    OR old.test_run_id IS NOT NULL OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL
    OR old.publish_hold_reason IS NOT NULL OR old.publish_next_retry_at IS NOT NULL
    OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
    OR old.studio_scheduled_at IS NOT NULL OR old.scheduled_post_date>=now()
    OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM '2026-11-21T16:00:29.219Z'
    OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt' IS NOT NULL
    OR old.error_messages->>'Review_Notes' IS DISTINCT FROM ('Native photo review-strand heal (full approve)'||E'\n\n'||'Studio Pipeline approved for publishing at 2026-11-21T15:01:07.107Z.'||E'\n\n'||'Native photo approve-incomplete heal (finish arming)'||E'\n\n'||'Studio Pipeline completed native-photo approve arming at 2026-11-21T15:31:24.051Z.'||E'\n\n'||'Native photo approve-incomplete heal (finish arming)'||E'\n\n'||'Studio Pipeline completed native-photo approve arming at 2026-11-21T16:00:29.219Z.')
    OR old.error_messages ?| ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1','Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID','Studio_Publish_Dispatch_Count','Publish_Attempt_Count']
    OR jsonb_array_length(pr.master_assets) IS DISTINCT FROM 4 OR jsonb_array_length(pr.variant_manifest->'assets') IS DISTINCT FROM 4
    OR jsonb_array_length(old.render_clip_list) IS DISTINCT FROM 4 OR jsonb_array_length(sources) IS DISTINCT FROM 4
    OR EXISTS(SELECT 1 FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) OR s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number::text) OR s.fields->'Platform Output' @> jsonb_build_array(old.airtable_record_id))
  THEN RAISE EXCEPTION 'original revision or authority changed'; END IF;
  provenance:=jsonb_build_object('source_workflow','47444887644','source_job','145431764408','storage_job','145431963218',
      'historical_approval_source','4e6052f58be42d12a3a882f4c37eb600dcf073fa',
      'original_approval_at','2026-11-21T15:01:07.107Z','last_arming_at','2026-11-21T16:00:29.219Z',
      'sibling_output_number',10892,'sibling_factory_approval_at','2026-11-21T14:50:50.076Z',
      'request_hash','a8d90d7bd978c47cff71b7a8e5c2510d','link_hash','5200e5ede3542f4dbea826211083c455',
      'fresh_evidence_required_before_apply',true,'creative_changed',false,'provider_writes',0);
  FOR slide IN SELECT value FROM jsonb_array_elements(sources) LOOP
    i:=i+1; m:=pr.master_assets->(i-1); v:=pr.variant_manifest->'assets'->(i-1); variant:=v->'variants'->'4:5'; rendered:=old.render_clip_list->(i-1);
    IF (slide->>'order')::int IS DISTINCT FROM i OR (m->>'order')::int IS DISTINCT FROM i OR (v->>'order')::int IS DISTINCT FROM i OR (rendered->>'order')::int IS DISTINCT FROM i
      OR m->>'id' IS DISTINCT FROM slide->>'master_id' OR v->>'id' IS DISTINCT FROM slide->>'master_id'
      OR m->>'media_asset_record_id' IS DISTINCT FROM slide->>'family' OR variant->>'media_asset_record_id' IS DISTINCT FROM slide->>'family'
      OR variant->>'google_drive_file_id' IS DISTINCT FROM slide->>'drive_id' OR variant->>'aspect_ratio' IS DISTINCT FROM '4:5'
      OR (variant->>'width')::int IS DISTINCT FROM 1080 OR (variant->>'height')::int IS DISTINCT FROM 1350 OR variant->>'preview_status' IS DISTINCT FROM 'Ready'
      OR coalesce(rendered->>'googleDriveFileId',rendered->>'google_drive_file_id') IS DISTINCT FROM slide->>'drive_id'
      OR coalesce(rendered->>'mediaAssetRecordId',rendered->>'media_asset_record_id') IS DISTINCT FROM slide->>'family'
      OR coalesce(rendered->>'url',rendered->>'src') IS DISTINCT FROM slide->>'url' OR rendered->>'lettered' IS DISTINCT FROM 'true'
      OR peer.selected_assets->'selected_clips'->(i-1)->>'source_asset_id' IS DISTINCT FROM slide->>'master_id'
      OR peer.selected_assets->'selected_clips'->(i-1)->>'media_asset_record_id' IS DISTINCT FROM slide->>'family'
      OR (slide->>'uploaded')::timestamptz<='2026-11-21T15:01:07.107Z'::timestamptz
      OR (slide->>'uploaded')::timestamptz>='2026-11-21T15:31:24.051Z'::timestamptz
    THEN RAISE EXCEPTION 'source identity mismatch at %',i; END IF;
    selected:=rendered||jsonb_build_object('source_asset_id',m->>'id','source','studio_platform_variant','aspect_ratio','4:5','asset_name',variant->>'file_name','google_drive_file_id',slide->>'drive_id','google_drive_url',variant->>'google_drive_url','media_asset_record_id',slide->>'family','media_kind','photo');
    clips:=clips||jsonb_build_array(selected);
    slide_record:='rec'||substr(md5('3096-original-meta:'||old.airtable_record_id||':'||i),1,14);
    fields:=jsonb_build_object('Is Cover',i=1,'Slide Name','Instagram 10889 slide '||i,'PO_Output_ID',jsonb_build_array(old.output_number),'Platform Output',jsonb_build_array(old.airtable_record_id),
      'Slide Number',i,'Current Order',i,'Review Status','Final Approved','Shared_Asset_Approved',true,'Approved For Final',true,
      'Final Image URL',slide->>'url','Current Image URL',slide->>'url','Asset_4x5_Public_URL',slide->>'url','Asset_4x5_Public_Status','Ready',
      'Asset_4x5_File_URL','https://drive.google.com/file/d/'||(slide->>'drive_id')||'/view','Google Drive File ID',slide->>'drive_id','Asset_Family_Key',slide->>'family','Deleted From Carousel',false,
      'Studio_3096_Original_Approval_Restoration',provenance||jsonb_build_object('sha256',slide->>'sha','uploaded_at',slide->>'uploaded','original_output_record',old.airtable_record_id));
    INSERT INTO public.carousel_slides(airtable_record_id,current_order,deleted_from_carousel,fields) VALUES(slide_record,i,false,fields);
    ids:=ids||jsonb_build_array(slide_record);
  END LOOP;
  IF i<>4 THEN RAISE EXCEPTION 'exact slide budget required'; END IF;
  -- Explicitly reconstructed projection, not a claim that the lost JSON was recovered byte-for-byte.
  manifest:=jsonb_build_object('schema_version','studio.source-selection.2','authority','studio_owner_uploaded_exact_source','selection_status','Selected',
     'platform',old.platform,'output_type',old.studio_output_type,'aspect_ratio','4:5','production_request_record_id',pr.airtable_record_id,
     'selected_clips',clips,'target_total_frames',old.render_total_frames,'restoration_provenance',provenance);
  UPDATE public.platform_outputs SET selected_assets=manifest,error_messages=old.error_messages||jsonb_build_object('Carousel Slides',ids,
    'Studio_3096_Meta_Original_Links_v1',provenance||jsonb_build_object('version','3096-meta-original-links-v1','sources',sources,'qualification_required',true,'selected_manifest_reconstructed',true)),
    updated_at=clock_timestamp() WHERE id=old.id;
  SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
  IF (to_jsonb(after_row)-ARRAY['selected_assets','error_messages','updated_at']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['selected_assets','error_messages','updated_at'])
    OR after_row.selected_assets IS DISTINCT FROM manifest
    OR after_row.error_messages-ARRAY['Carousel Slides','Studio_3096_Meta_Original_Links_v1'] IS DISTINCT FROM old.error_messages
    OR (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number))<>4
  THEN RAISE EXCEPTION 'unexpected canonical change'; END IF;
END $repair$;
SELECT output_number,review_status,publish_status,scheduled_post_date,jsonb_array_length(selected_assets->'selected_clips') AS clips,
 (SELECT count(*) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(p.output_number) AND NOT s.deleted_from_carousel) AS links
 FROM public.platform_outputs p WHERE output_number=10889;
