-- #3096 exact #10204 original slide lineage repair only; no publishing authorization.
-- Independent provider expiry audit 46642271463; approved media audit 46643406661.
-- No new original-request association is created; the existing request link is not proved.
BEGIN;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='2s';
DO $repair$
DECLARE
 scope constant jsonb:=$scope$[{"order":1,"slide":"reclLc5SLc3XbsFCf","sibling":"recoe1xxfGbB1Pwpf","family":"recsrLOsOuLUH2WKL","drive":"1C0dk-vnO-GgpEbNWK1RIPDn37eI0esoz","source":"95b861582a7648c28d","child":"18131988547783117","sha256":"6a4a5376c8ec7de15e7fb019cca7499d88457b1b32a742524f322ed47a5ecd8f"},{"order":2,"slide":"reclHoT35DO2c365N","sibling":"recJmUgWCDJzDFNvu","family":"recHlcBXoCd4F9ykM","drive":"1HhWFOPFQABY7SqS7gVsU4teo1A1Sxiy2","source":"3c6efa985a454a8eb4","child":"18131988574783117","sha256":"66de66ced75f8afaf9a8e07387d5fe92e08c1a0d85d77363d6f671ef5f2a48d3"},{"order":3,"slide":"recUtEjj41GjMPtgN","sibling":"recpgFcjlNniAjOyX","family":"rec4IDzdnPoAPkebW","drive":"1Nld7rSn6OcQGhgklm2og4BIYi_6BkCTL","source":"8bdf1155a3374d6ab0","child":"18131988655783117","sha256":"246e4f32c49945e2fd268332189b5b5afb231e09657c8d3f6250da1bd761223c"},{"order":4,"slide":"rec37bIjW8ArT9lti","sibling":"recOf32mUEeEbyn0q","family":"recptjxoicIDHqfv4","drive":"1lD26yR9iuYVfUIdw-yrdy-4_q4-WyV6X","source":"80f8c99e48b5485984","child":"18131988718783117","sha256":"2601dc6d03a4373973d2aed66996aa849f5b75139258db8b37a3ed3e1071e735"}]$scope$::jsonb;
 target public.platform_outputs; sibling public.platform_outputs;
 old public.carousel_slides; other public.carousel_slides; after_row public.carousel_slides;
 asset public.media_assets; item jsonb; c jsonb; d jsonb; e jsonb; f jsonb;
 idx integer; total integer:=0; digest text; cnt integer;
 target_url text; sibling_url text; patch jsonb;
 marker constant text:='Studio_3096_Original_Provenance_Repair_v1';
BEGIN
 SELECT * INTO STRICT target FROM public.platform_outputs WHERE id='779bfb3e-f60b-45a2-8069-b3d5229039d5' FOR UPDATE;
 SELECT * INTO STRICT sibling FROM public.platform_outputs WHERE id='c7d2cad9-0168-4985-a5b7-8890bd81c8ac' FOR SHARE;
 IF md5(to_jsonb(target)::text) IS DISTINCT FROM '20358feae1c270017d89eeef135afec2'
 OR target.output_number<>10204 OR target.airtable_record_id<>'rec0zq77NEKd3tB6Q'
 OR target.platform<>'Instagram' OR target.platform_output_type<>'Instagram Carousel'
 OR target.review_status<>'Approved' OR target.output_status<>'Approved for Publishing'
 OR target.aspect_ratio<>'4:5' OR target.selected_clip_count<>4 OR target.image_count<>4
 OR target.published_at IS NOT NULL OR target.platform_post_url IS NOT NULL
 OR target.platform_publish_response IS NOT NULL OR target.platform_publish_response_text IS NOT NULL
 OR target.publish_hold_reason IS NOT NULL OR target.do_not_publish IS DISTINCT FROM false OR target.test_run_id IS NOT NULL
 OR target.ig_carousel_status<>'Parent Ready' OR target.error_messages->>'IG_Carousel_Parent_Container_ID' IS DISTINCT FROM '18131989315783117'
 OR sibling.output_number<>10205 OR sibling.airtable_record_id<>'rec5bIppB59ZOoqAR' OR sibling.platform<>'Facebook'
 OR sibling.content_item_id IS DISTINCT FROM target.content_item_id OR sibling.content_profile_id IS DISTINCT FROM target.content_profile_id
 OR sibling.review_status<>'Approved' OR sibling.aspect_ratio<>'4:5'
 OR target.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'recwhq9nIaFUMP7IB'
 OR sibling.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'recwhq9nIaFUMP7IB'
 OR target.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
 OR sibling.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
 OR jsonb_array_length(target.selected_assets->'selected_clips') IS DISTINCT FROM 4
 OR jsonb_array_length(target.render_clip_list) IS DISTINCT FROM 4
 OR jsonb_array_length(sibling.selected_assets->'selected_clips') IS DISTINCT FROM 4
 OR jsonb_array_length(sibling.render_clip_list) IS DISTINCT FROM 4
 THEN RAISE EXCEPTION 'exact original output scope changed'; END IF;
 SELECT count(*),md5(jsonb_agg(to_jsonb(sl) ORDER BY sl.current_order,sl.airtable_record_id)::text)
 INTO cnt,digest FROM (SELECT * FROM public.carousel_slides WHERE fields->'PO_Output_ID' @> '[10204]'::jsonb AND deleted_from_carousel=false FOR UPDATE) sl;
 IF cnt<>4 OR digest IS DISTINCT FROM '43cac6d94962fd858dd7927be62b4e03' THEN RAISE EXCEPTION 'target slide revision changed'; END IF;
 SELECT count(*),md5(jsonb_agg(to_jsonb(sl) ORDER BY sl.current_order,sl.airtable_record_id)::text)
 INTO cnt,digest FROM (SELECT * FROM public.carousel_slides WHERE fields->'PO_Output_ID' @> '[10205]'::jsonb AND deleted_from_carousel=false FOR SHARE) sl;
 IF cnt<>4 OR digest IS DISTINCT FROM '437b23f313d4d3626b22af01c69a7906' THEN RAISE EXCEPTION 'sibling slide revision changed'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  idx:=(item->>'order')::int-1;
  c:=target.selected_assets->'selected_clips'->idx; d:=target.render_clip_list->idx;
  e:=sibling.selected_assets->'selected_clips'->idx; f:=sibling.render_clip_list->idx;
  target_url:='https://media.chicagoshining.com/studio/previews/lettered/rec0zq77NEKd3tB6Q/'||idx||'.jpg';
  sibling_url:='https://media.chicagoshining.com/studio/previews/lettered/rec5bIppB59ZOoqAR/'||idx||'.jpg';
  IF EXISTS(SELECT 1 FROM unnest(ARRAY[c,d,e,f]) v WHERE v IS NULL
     OR v->>'order' IS DISTINCT FROM item->>'order'
     OR coalesce(v->>'mediaAssetRecordId',v->>'media_asset_record_id') IS DISTINCT FROM item->>'family'
     OR coalesce(v->>'googleDriveFileId',v->>'google_drive_file_id') IS DISTINCT FROM item->>'drive')
  OR c->>'source_asset_id' IS DISTINCT FROM item->>'source'
  OR e->>'source_asset_id' IS DISTINCT FROM item->>'source'
  OR c->>'source' IS DISTINCT FROM 'studio_platform_variant' OR e->>'source' IS DISTINCT FROM 'studio_platform_variant'
  OR c->>'aspect_ratio' IS DISTINCT FROM '4:5' OR e->>'aspect_ratio' IS DISTINCT FROM '4:5'
  OR coalesce(c->>'url',c->>'src') IS DISTINCT FROM target_url OR coalesce(d->>'url',d->>'src') IS DISTINCT FROM target_url
  OR coalesce(e->>'url',e->>'src') IS DISTINCT FROM sibling_url OR coalesce(f->>'url',f->>'src') IS DISTINCT FROM sibling_url
  THEN RAISE EXCEPTION 'manifest identity changed at %',idx+1; END IF;
  SELECT * INTO STRICT old FROM public.carousel_slides WHERE airtable_record_id=item->>'slide' FOR UPDATE;
  SELECT * INTO STRICT other FROM public.carousel_slides WHERE airtable_record_id=item->>'sibling' FOR SHARE;
  SELECT * INTO STRICT asset FROM public.media_assets WHERE airtable_record_id=item->>'family' FOR SHARE;
  IF old.deleted_from_carousel IS DISTINCT FROM false OR other.deleted_from_carousel IS DISTINCT FROM false
  OR old.current_order IS DISTINCT FROM idx+1 OR other.current_order IS DISTINCT FROM idx+1
  OR old.fields->'Platform Output' IS DISTINCT FROM jsonb_build_array(target.airtable_record_id)
  OR other.fields->'Platform Output' IS DISTINCT FROM jsonb_build_array(sibling.airtable_record_id)
  OR old.fields->'PO_Output_ID' IS DISTINCT FROM '[10204]'::jsonb OR other.fields->'PO_Output_ID' IS DISTINCT FROM '[10205]'::jsonb
  OR old.fields->>'Slide Number' IS DISTINCT FROM item->>'order' OR other.fields->>'Slide Number' IS DISTINCT FROM item->>'order'
  OR old.fields->>'Final Image URL' IS DISTINCT FROM target_url OR old.fields->>'Asset_4x5_Public_URL' IS DISTINCT FROM target_url
  OR other.fields->>'Final Image URL' IS DISTINCT FROM sibling_url OR other.fields->>'Asset_4x5_Public_URL' IS DISTINCT FROM sibling_url
  OR old.fields->>'Review Status' IS DISTINCT FROM 'Final Approved' OR other.fields->>'Review Status' IS DISTINCT FROM 'Final Approved'
  OR old.fields->'Shared_Asset_Approved' IS DISTINCT FROM 'true'::jsonb OR other.fields->'Shared_Asset_Approved' IS DISTINCT FROM 'true'::jsonb
  OR old.fields->>'Asset_4x5_Public_Status' IS DISTINCT FROM 'Ready' OR other.fields->>'Asset_4x5_Public_Status' IS DISTINCT FROM 'Ready'
  OR old.fields ?| ARRAY['Google Drive File ID','Asset_Family_Key',marker]
  OR other.fields->>'Google Drive File ID' IS DISTINCT FROM item->>'drive'
  OR other.fields->>'Asset_Family_Key' IS DISTINCT FROM item->>'family'
  OR old.ig_child_container_id IS DISTINCT FROM item->>'child' OR old.fields->>'IG_Child_Container_ID' IS DISTINCT FROM item->>'child'
  OR asset.active IS DISTINCT FROM true OR asset.do_not_use IS DISTINCT FROM false OR asset.asset_status IS DISTINCT FROM 'Available'
  OR asset.google_drive_file_id IS DISTINCT FROM item->>'drive'
  OR asset.metadata->>'rights_status' IS DISTINCT FROM 'Owned'
  OR asset.metadata->>'content_profile_airtable_id' IS DISTINCT FROM 'recgtK8Z7eNADNtVy'
  OR asset.metadata->>'studio_transfer_id' IS DISTINCT FROM ('ITEM4-VARIANT-fill-crop-v2-recwhq9nIaFUMP7IB-'||(item->>'source')||'-4x5')
  THEN RAISE EXCEPTION 'slide or owned source identity changed at %',idx+1; END IF;
  patch:=jsonb_build_object('Google Drive File ID',item->>'drive','Asset_Family_Key',item->>'family',marker,
   jsonb_build_object('source','original_selected_and_render_manifest_and_exact_sibling','source_asset_id',item->>'source','sibling_slide',item->>'sibling','approved_sha256',item->>'sha256','media_run','46643406661','provider_run','46642271463','publication_authorized',false,'source_request_link_created',false));
  UPDATE public.carousel_slides SET fields=old.fields||patch,updated_at=clock_timestamp() WHERE id=old.id;
  SELECT * INTO STRICT after_row FROM public.carousel_slides WHERE id=old.id;
  IF (to_jsonb(after_row)-ARRAY['fields','updated_at']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['fields','updated_at'])
  OR after_row.fields IS DISTINCT FROM old.fields||patch THEN RAISE EXCEPTION 'unexpected slide mutation'; END IF;
  total:=total+1;
 END LOOP;
 IF total<>4 OR (SELECT md5(to_jsonb(p)::text) FROM public.platform_outputs p WHERE p.id=target.id) IS DISTINCT FROM '20358feae1c270017d89eeef135afec2'
 THEN RAISE EXCEPTION 'output revision or exact repair count changed'; END IF;
END $repair$;
COMMIT;
