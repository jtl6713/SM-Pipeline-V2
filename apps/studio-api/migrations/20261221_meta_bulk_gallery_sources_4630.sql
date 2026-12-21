-- #4630: exact native gallery provenance recovery, never approval or scheduling.
-- Byte proof is supplied by a reviewed, immutable read-only CDN run. Only service_role
-- may submit it. Every target remains held; historic review and provider state are unchanged.
-- Exception-driven, no polling/recurrence. One RPC per approved batch, max 50 result rows,
-- 256 KiB request; 2–10 slides each, <=500 indexed asset/slide reads and slide writes each,
-- <=50 indexed target/sibling/profile reads per table and active-output GIN counts.
-- Locks NOWAIT and 500ms lock_timeout, 15s statement budget, exact stale revision refusal;
-- no media transfer, minimal status-only results, empty input yields no table access.
-- Production index verification: carousel_slides_active_output_gin_idx, unique slide/asset record IDs.
-- Measured egress pending first protected production call; no new scheduled queries or spend.
CREATE OR REPLACE FUNCTION public.studio_meta_bulk_restore_gallery_sources_4630(p_batch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
SET statement_timeout = '15s'
SET lock_timeout = '500ms'
AS $$
DECLARE
  item jsonb; proof jsonb; target record; sibling record;
  slide record; asset record;
  profile_rid text; clips jsonb; candidate jsonb; rendered jsonb; receipts jsonb;
  result jsonb := '[]'::jsonb; n integer; i integer; count_active integer; seen_assets text[]; seen_hashes text[]; seen_slides text[];
  target_id uuid; source_id uuid; stamp timestamptz; reason text;
BEGIN
  IF jsonb_typeof(p_batch) IS DISTINCT FROM 'array' OR jsonb_array_length(p_batch)>50 OR pg_column_size(p_batch)>262144 THEN
    RAISE EXCEPTION 'batch must contain 0–50 explicit targets within 256 KiB';
  END IF;
  IF (SELECT count(DISTINCT x->>'target_id') FROM jsonb_array_elements(p_batch) AS x)<>jsonb_array_length(p_batch) THEN
    RAISE EXCEPTION 'target identifiers must be unique and non-null';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_batch) ORDER BY value->>'target_id' LOOP
    target_id := NULL; source_id:=NULL; reason:='invalid_input';
    BEGIN
      target_id:=(item->>'target_id')::uuid; source_id:=(item->>'source_id')::uuid;
      IF target_id=source_id OR coalesce(item->>'proof_run','') !~ '^[1-9][0-9]{5,15}$' OR jsonb_typeof(item->'slides') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'invalid_input';
      END IF;
      n:=jsonb_array_length(item->'slides');
      IF n NOT BETWEEN 2 AND 10 THEN RAISE EXCEPTION 'slide_count'; END IF;
      SELECT id,output_number,airtable_record_id,content_item_id,content_profile_id,output_title,updated_at,platform,platform_output_type,output_status,render_status,publish_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,review_status,published_at,platform_post_url,platform_publish_response,platform_publish_response_text,scheduled_post_date,studio_scheduled_at,publish_hold_reason,publish_hold_source,test_run_id,selected_assets,render_clip_list,selected_clip_count,image_count,aspect_ratio,error_messages INTO STRICT target FROM public.platform_outputs WHERE id=target_id FOR UPDATE NOWAIT;
      IF target.updated_at IS DISTINCT FROM (item->>'target_revision')::timestamptz THEN RAISE EXCEPTION 'target_revision_changed'; END IF;
      IF target.platform IS DISTINCT FROM 'Facebook' OR target.platform_output_type IS DISTINCT FROM 'Facebook Photo Set'
        OR target.output_status IS DISTINCT FROM 'In Production' OR target.render_status IS DISTINCT FROM 'Native Photo Route'
        OR target.publish_status IS DISTINCT FROM 'Not Ready' OR target.do_not_publish IS DISTINCT FROM true
        OR target.auto_publish_enabled IS DISTINCT FROM false OR target.publish_retry_eligible IS TRUE
        OR target.review_status IS NOT NULL OR target.published_at IS NOT NULL OR target.platform_post_url IS NOT NULL
        OR target.platform_publish_response IS NOT NULL OR target.platform_publish_response_text IS NOT NULL
        OR target.scheduled_post_date IS NOT NULL OR target.studio_scheduled_at IS NOT NULL
        OR target.publish_hold_reason IS NOT NULL OR target.publish_hold_source IS NOT NULL OR target.test_run_id IS NOT NULL
        OR target.selected_assets IS NOT NULL OR target.render_clip_list IS NOT NULL
        OR target.selected_clip_count IS DISTINCT FROM n OR target.image_count IS DISTINCT FROM n OR target.aspect_ratio IS DISTINCT FROM '4:5'
        OR target.error_messages->'SM_False_Changes_Requested_Recovery_2563'->>'reason' IS DISTINCT FROM 'provider_reconciliation_required'
        OR target.error_messages->'SM_False_Changes_Requested_Recovery_2563'->>'publish_hold_preserved' IS DISTINCT FROM 'true'
        OR target.error_messages->'Studio_Recovery_Source_Gallery_Verified_20261121'->>'source_image_count' IS DISTINCT FROM n::text
        OR target.error_messages->'Studio_Recovery_Source_Gallery_Verified_20261121'->>'source_order_unique_and_cover_verified' IS DISTINCT FROM 'true'
        OR target.error_messages->'Studio_Overdue_Preflight_Repair_20261120'->>'no_saved_creation_identity_found' IS DISTINCT FROM 'true'
        OR target.error_messages ? 'SM_4630_Sibling_Gallery_Provenance_v1'
        OR coalesce(target.error_messages->>'Platform_Post_ID','')<>'' OR coalesce(target.error_messages->>'Platform_Media_ID','')<>''
        THEN RAISE EXCEPTION 'target_not_exact_held_gallery'; END IF;
      SELECT id,airtable_record_id,updated_at,platform,platform_output_type,review_status,content_item_id,content_profile_id,output_title,aspect_ratio,selected_clip_count,selected_assets,render_clip_list INTO STRICT sibling FROM public.platform_outputs WHERE id=source_id;
      -- An active sibling may change its publishing status; exact source revision is
      -- required at admission, not mutated or locked by the repair.
      IF sibling.updated_at IS DISTINCT FROM (item->>'source_revision')::timestamptz
        OR sibling.platform IS DISTINCT FROM 'Instagram' OR sibling.platform_output_type IS DISTINCT FROM 'Instagram Carousel'
        OR sibling.review_status IS DISTINCT FROM 'Approved' OR sibling.content_item_id IS DISTINCT FROM target.content_item_id
        OR sibling.content_profile_id IS DISTINCT FROM target.content_profile_id OR sibling.output_title IS DISTINCT FROM target.output_title
        OR sibling.aspect_ratio IS DISTINCT FROM '4:5' OR sibling.selected_clip_count IS DISTINCT FROM n
        OR jsonb_typeof(sibling.selected_assets->'selected_clips') IS DISTINCT FROM 'array' OR jsonb_typeof(sibling.render_clip_list) IS DISTINCT FROM 'array'
        OR jsonb_array_length(sibling.selected_assets->'selected_clips') IS DISTINCT FROM n OR jsonb_array_length(sibling.render_clip_list) IS DISTINCT FROM n
        THEN RAISE EXCEPTION 'sibling_identity_or_manifest_changed'; END IF;
      SELECT airtable_record_id INTO STRICT profile_rid FROM public.content_profiles WHERE id=target.content_profile_id;
      IF profile_rid IS NULL OR target.airtable_record_id !~ '^rec[A-Za-z0-9]{14}$' OR sibling.airtable_record_id !~ '^rec[A-Za-z0-9]{14}$' THEN RAISE EXCEPTION 'identity_invalid'; END IF;
      SELECT count(*) INTO count_active FROM public.carousel_slides WHERE deleted_from_carousel=false AND fields->'PO_Output_ID' @> jsonb_build_array(target.output_number);
      IF count_active<>n THEN RAISE EXCEPTION 'active_slide_count_changed'; END IF;
      clips:='[]'; receipts:='[]'; seen_assets:='{}'; seen_hashes:='{}'; seen_slides:='{}'; stamp:=clock_timestamp();
      FOR i IN 1..n LOOP
        proof:=item->'slides'->(i-1); candidate:=sibling.selected_assets->'selected_clips'->(i-1); rendered:=sibling.render_clip_list->(i-1);
        IF proof->>'order' IS DISTINCT FROM i::text OR candidate->>'order' IS DISTINCT FROM i::text OR rendered->>'order' IS DISTINCT FROM i::text
          OR proof->>'source_sha256' IS DISTINCT FROM proof->>'target_sha256' OR coalesce(proof->>'target_sha256','') !~ '^[a-f0-9]{64}$'
          OR proof->>'source_url' IS DISTINCT FROM 'https://media.chicagoshining.com/studio/previews/lettered/'||sibling.airtable_record_id||'/'||(i-1)||'.jpg'
          OR proof->>'target_url' IS DISTINCT FROM 'https://media.chicagoshining.com/studio/previews/lettered/'||target.airtable_record_id||'/'||(i-1)||'.jpg'
          OR coalesce(candidate->>'url',candidate->>'src') IS DISTINCT FROM proof->>'source_url'
          OR coalesce(rendered->>'url',rendered->>'src') IS DISTINCT FROM proof->>'source_url'
          OR coalesce(candidate->>'google_drive_file_id',candidate->>'googleDriveFileId') IS DISTINCT FROM proof->>'drive_id'
          OR coalesce(rendered->>'google_drive_file_id',rendered->>'googleDriveFileId') IS DISTINCT FROM proof->>'drive_id'
          OR coalesce(proof->>'drive_id','') !~ '^[A-Za-z0-9_-]{15,}$' OR coalesce(proof->>'asset_record','') !~ '^rec[A-Za-z0-9]{14}$'
          OR coalesce(proof->>'slide_record','') !~ '^rec[A-Za-z0-9]{14}$'
          OR proof->>'asset_record'=ANY(seen_assets) OR proof->>'target_sha256'=ANY(seen_hashes) OR proof->>'slide_record'=ANY(seen_slides)
          THEN RAISE EXCEPTION 'proof_or_order_invalid'; END IF;
        SELECT airtable_record_id,google_drive_file_id,asset_name,active,do_not_use,media_class,asset_status,metadata INTO STRICT asset FROM public.media_assets WHERE airtable_record_id=proof->>'asset_record';
        IF asset.google_drive_file_id IS DISTINCT FROM proof->>'drive_id' OR asset.active IS DISTINCT FROM true OR asset.do_not_use IS DISTINCT FROM false
          OR asset.media_class IS DISTINCT FROM 'Image' OR asset.asset_status IS DISTINCT FROM 'Available'
          OR asset.metadata->>'rights_status' IS DISTINCT FROM 'Owned' OR asset.metadata->>'content_profile_airtable_id' IS DISTINCT FROM profile_rid
          OR coalesce(candidate->>'media_asset_record_id',candidate->>'mediaAssetRecordId') NOT IN (asset.airtable_record_id,asset.google_drive_file_id)
          OR coalesce(rendered->>'media_asset_record_id',rendered->>'mediaAssetRecordId') NOT IN (asset.airtable_record_id,asset.google_drive_file_id)
          OR coalesce(candidate->>'media_asset_record_id',candidate->>'mediaAssetRecordId') IS NULL
          OR coalesce(rendered->>'media_asset_record_id',rendered->>'mediaAssetRecordId') IS NULL
          THEN RAISE EXCEPTION 'catalog_provenance_invalid'; END IF;
        SELECT id,airtable_record_id,updated_at,deleted_from_carousel,current_order,fields,ig_child_container_id INTO STRICT slide FROM public.carousel_slides WHERE airtable_record_id=proof->>'slide_record' FOR UPDATE NOWAIT;
        IF slide.updated_at IS DISTINCT FROM (proof->>'slide_revision')::timestamptz OR slide.deleted_from_carousel IS DISTINCT FROM false
          OR slide.current_order IS DISTINCT FROM i OR slide.fields->>'Slide Number' IS DISTINCT FROM i::text
          OR slide.fields->'PO_Output_ID' IS DISTINCT FROM jsonb_build_array(target.output_number)
          OR slide.fields->'Platform Output' IS DISTINCT FROM jsonb_build_array(target.airtable_record_id)
          OR slide.fields->>'Final Image URL' IS DISTINCT FROM proof->>'target_url'
          OR slide.fields->>'Current Image URL' IS DISTINCT FROM proof->>'target_url'
          OR slide.fields->>'Asset_4x5_Public_URL' IS DISTINCT FROM proof->>'target_url'
          OR slide.fields->>'Asset_4x5_Public_Status' IS DISTINCT FROM 'Ready'
          OR slide.fields->>'Review Status' IS DISTINCT FROM 'Final Approved' OR slide.fields->>'Shared_Asset_Approved' IS DISTINCT FROM 'true'
          OR slide.fields->>'Is Cover' IS DISTINCT FROM (i=1)::text
          OR coalesce(slide.fields->>'Google Drive File ID','')<>'' OR coalesce(slide.fields->>'Asset_Family_Key','')<>''
          OR coalesce(slide.fields->>'FB_Photo_ID','')<>'' OR coalesce(slide.fields->>'IG_Child_Container_ID','')<>'' OR slide.ig_child_container_id IS NOT NULL
          THEN RAISE EXCEPTION 'original_slide_changed'; END IF;
        seen_assets:=array_append(seen_assets,asset.airtable_record_id); seen_hashes:=array_append(seen_hashes,proof->>'target_sha256');seen_slides:=array_append(seen_slides,slide.airtable_record_id);
        clips:=clips||jsonb_build_array(jsonb_build_object('order',i,'slide_id',slide.airtable_record_id,'url',proof->>'target_url','src',proof->>'target_url','aspect_ratio','4:5','asset_name',asset.asset_name,'google_drive_file_id',asset.google_drive_file_id,'googleDriveFileId',asset.google_drive_file_id,'media_asset_record_id',asset.airtable_record_id,'mediaAssetRecordId',asset.airtable_record_id,'sha256',proof->>'target_sha256','source','legacy_sibling_byte_verified_reconstruction','is_cover',i=1));
        receipts:=receipts||jsonb_build_array(jsonb_build_object('order',i,'slide_record',slide.airtable_record_id,'asset_record',asset.airtable_record_id,'drive_id',asset.google_drive_file_id,'sha256',proof->>'target_sha256','source_url',proof->>'source_url','target_url',proof->>'target_url'));
        UPDATE public.carousel_slides SET fields=fields||jsonb_build_object('Google Drive File ID',asset.google_drive_file_id,'Asset_Family_Key',asset.airtable_record_id,
          'SM_4630_Sibling_Gallery_Provenance_v1',jsonb_build_object('proof_run',item->>'proof_run','source_output_id',sibling.id,'sha256',proof->>'target_sha256','at',stamp,'approval_unchanged',true,'publishing_authorized',false)),updated_at=stamp WHERE id=slide.id;
      END LOOP;
      -- Atomic per target; any failed slide rolls back all earlier slide updates.
      UPDATE public.platform_outputs SET selected_assets=jsonb_build_object('authority','legacy_approved_slide_reconstruction','aspect_ratio','4:5','selected_clips',clips,'SM_4630_Sibling_Gallery_Provenance_v1',jsonb_build_object('source_output_id',sibling.id,'proof_run',item->>'proof_run','publishing_authorized',false)),
        render_clip_list=clips,error_messages=error_messages||jsonb_build_object('SM_4630_Sibling_Gallery_Provenance_v1',jsonb_build_object('at',stamp,'source_output_id',sibling.id,'proof_run',item->>'proof_run','slides',receipts,'hold_preserved',true,'approval_unchanged',true,'publishing_authorized',false,'provider_reconciliation_required',true)),updated_at=stamp WHERE id=target.id;
      result:=result||jsonb_build_array(jsonb_build_object('output_number',target.output_number,'target_id',target.id,'disposition','metadata_repaired_held','slide_count',n));
    EXCEPTION WHEN OTHERS THEN
      -- Do not return provider/caption data or any SQL payload, only bounded reason.
      reason:=CASE WHEN SQLSTATE='55P03' THEN 'target_busy' WHEN SQLSTATE='P0002' THEN 'identity_missing' WHEN SQLSTATE='P0003' THEN 'identity_not_unique'
        WHEN SQLSTATE='P0001' THEN SQLERRM ELSE 'invalid_input_or_conflict' END;
      result:=result||jsonb_build_array(jsonb_build_object('target_id',target_id,'disposition','unchanged','reason',reason));
    END;
  END LOOP;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.studio_meta_bulk_restore_gallery_sources_4630(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_meta_bulk_restore_gallery_sources_4630(jsonb) TO service_role;
