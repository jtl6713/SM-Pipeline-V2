-- #6091 production shadow stage 3: 6 exact writer relations; no historical reads or retirement.
BEGIN;
SET LOCAL lock_timeout='100ms';
SET LOCAL statement_timeout='3s';

-- Exact typed projection and primary-key guard for platform_outputs.
DO $guard$
BEGIN
 IF to_regclass('public."platform_outputs"') IS NULL OR has_table_privilege('anon','public."platform_outputs"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."platform_outputs"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."platform_outputs"','INSERT') AND has_table_privilege('service_role','public."platform_outputs"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 platform_outputs writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."platform_outputs"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='content_item_id' AND atttypid='uuid'::regtype) OR
   (attname='content_profile_id' AND atttypid='uuid'::regtype) OR
   (attname='platform' AND atttypid='text'::regtype) OR
   (attname='format' AND atttypid='text'::regtype) OR
   (attname='platform_output_type' AND atttypid='text'::regtype) OR
   (attname='studio_output_type' AND atttypid='text'::regtype) OR
   (attname='aspect_ratio' AND atttypid='text'::regtype) OR
   (attname='output_status' AND atttypid='text'::regtype) OR
   (attname='render_status' AND atttypid='text'::regtype) OR
   (attname='review_status' AND atttypid='text'::regtype) OR
   (attname='publish_status' AND atttypid='text'::regtype) OR
   (attname='publish_method' AND atttypid='text'::regtype) OR
   (attname='test_run_id' AND atttypid='text'::regtype) OR
   (attname='output_title' AND atttypid='text'::regtype) OR
   (attname='output_caption' AND atttypid='text'::regtype) OR
   (attname='output_hashtags' AND atttypid='text'::regtype) OR
   (attname='thumbnail_url' AND atttypid='text'::regtype) OR
   (attname='final_file_url' AND atttypid='text'::regtype) OR
   (attname='publish_asset_url' AND atttypid='text'::regtype) OR
   (attname='studio_preview_url' AND atttypid='text'::regtype) OR
   (attname='platform_post_url' AND atttypid='text'::regtype) OR
   (attname='remotion_job_id' AND atttypid='text'::regtype) OR
   (attname='selected_assets' AND atttypid='jsonb'::regtype) OR
   (attname='remotion_props' AND atttypid='jsonb'::regtype) OR
   (attname='render_clip_list' AND atttypid='jsonb'::regtype) OR
   (attname='creative_render_manifest' AND atttypid='jsonb'::regtype) OR
   (attname='platform_publish_response' AND atttypid='jsonb'::regtype) OR
   (attname='insights_metrics' AND atttypid='jsonb'::regtype) OR
   (attname='error_messages' AND atttypid='jsonb'::regtype) OR
   (attname='output_filename' AND atttypid='text'::regtype) OR
   (attname='final_file_storage_status' AND atttypid='text'::regtype) OR
   (attname='render_heal_fields' AND atttypid='jsonb'::regtype) OR
   (attname='youtube_stage' AND atttypid='text'::regtype) OR
   (attname='tiktok_draft_status' AND atttypid='text'::regtype) OR
   (attname='tiktok_draft_type' AND atttypid='text'::regtype) OR
   (attname='asset_aspect_family' AND atttypid='text'::regtype) OR
   (attname='fb_publish_status' AND atttypid='text'::regtype) OR
   (attname='fb_image_publish_mode' AND atttypid='text'::regtype) OR
   (attname='studio_effective_voiceover_mode' AND atttypid='text'::regtype) OR
   (attname='studio_effective_background_music_mode' AND atttypid='text'::regtype) OR
   (attname='ig_carousel_status' AND atttypid='text'::regtype) OR
   (attname='asset_set_revision' AND atttypid='text'::regtype) OR
   (attname='fb_resolved_publish_mode' AND atttypid='text'::regtype) OR
   (attname='content_item_airtable_id' AND atttypid='text'::regtype) OR
   (attname='selected_assets_text' AND atttypid='text'::regtype) OR
   (attname='creative_render_manifest_text' AND atttypid='text'::regtype) OR
   (attname='render_clip_list_text' AND atttypid='text'::regtype) OR
   (attname='remotion_props_text' AND atttypid='text'::regtype) OR
   (attname='platform_publish_response_text' AND atttypid='text'::regtype) OR
   (attname='insights_metrics_text' AND atttypid='text'::regtype) OR
   (attname='production_request_output_text' AND atttypid='text'::regtype) OR
   (attname='publish_hold_reason' AND atttypid='text'::regtype) OR
   (attname='publish_hold_source' AND atttypid='text'::regtype) OR
   (attname='publish_hold_actor' AND atttypid='text'::regtype) OR
   (attname='publish_hold_release_note' AND atttypid='text'::regtype) OR
   (attname='publish_hold_release_actor' AND atttypid='text'::regtype)))<>58
 THEN RAISE EXCEPTION '6091 platform_outputs projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."platform_outputs"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 platform_outputs primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_platform_outputs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."platform_outputs"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."content_item_id" IS NOT DISTINCT FROM OLD."content_item_id"
  AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id"
  AND NEW."platform" IS NOT DISTINCT FROM OLD."platform"
  AND NEW."format" IS NOT DISTINCT FROM OLD."format"
  AND NEW."platform_output_type" IS NOT DISTINCT FROM OLD."platform_output_type"
  AND NEW."studio_output_type" IS NOT DISTINCT FROM OLD."studio_output_type"
  AND NEW."aspect_ratio" IS NOT DISTINCT FROM OLD."aspect_ratio"
  AND NEW."output_status" IS NOT DISTINCT FROM OLD."output_status"
  AND NEW."render_status" IS NOT DISTINCT FROM OLD."render_status"
  AND NEW."review_status" IS NOT DISTINCT FROM OLD."review_status"
  AND NEW."publish_status" IS NOT DISTINCT FROM OLD."publish_status"
  AND NEW."publish_method" IS NOT DISTINCT FROM OLD."publish_method"
  AND NEW."test_run_id" IS NOT DISTINCT FROM OLD."test_run_id"
  AND NEW."output_title" IS NOT DISTINCT FROM OLD."output_title"
  AND NEW."output_caption" IS NOT DISTINCT FROM OLD."output_caption"
  AND NEW."output_hashtags" IS NOT DISTINCT FROM OLD."output_hashtags"
  AND NEW."thumbnail_url" IS NOT DISTINCT FROM OLD."thumbnail_url"
  AND NEW."final_file_url" IS NOT DISTINCT FROM OLD."final_file_url"
  AND NEW."publish_asset_url" IS NOT DISTINCT FROM OLD."publish_asset_url"
  AND NEW."studio_preview_url" IS NOT DISTINCT FROM OLD."studio_preview_url"
  AND NEW."platform_post_url" IS NOT DISTINCT FROM OLD."platform_post_url"
  AND NEW."remotion_job_id" IS NOT DISTINCT FROM OLD."remotion_job_id"
  AND NEW."selected_assets" IS NOT DISTINCT FROM OLD."selected_assets"
  AND NEW."remotion_props" IS NOT DISTINCT FROM OLD."remotion_props"
  AND NEW."render_clip_list" IS NOT DISTINCT FROM OLD."render_clip_list"
  AND NEW."creative_render_manifest" IS NOT DISTINCT FROM OLD."creative_render_manifest"
  AND NEW."platform_publish_response" IS NOT DISTINCT FROM OLD."platform_publish_response"
  AND NEW."insights_metrics" IS NOT DISTINCT FROM OLD."insights_metrics"
  AND NEW."error_messages" IS NOT DISTINCT FROM OLD."error_messages"
  AND NEW."output_filename" IS NOT DISTINCT FROM OLD."output_filename"
  AND NEW."final_file_storage_status" IS NOT DISTINCT FROM OLD."final_file_storage_status"
  AND NEW."render_heal_fields" IS NOT DISTINCT FROM OLD."render_heal_fields"
  AND NEW."youtube_stage" IS NOT DISTINCT FROM OLD."youtube_stage"
  AND NEW."tiktok_draft_status" IS NOT DISTINCT FROM OLD."tiktok_draft_status"
  AND NEW."tiktok_draft_type" IS NOT DISTINCT FROM OLD."tiktok_draft_type"
  AND NEW."asset_aspect_family" IS NOT DISTINCT FROM OLD."asset_aspect_family"
  AND NEW."fb_publish_status" IS NOT DISTINCT FROM OLD."fb_publish_status"
  AND NEW."fb_image_publish_mode" IS NOT DISTINCT FROM OLD."fb_image_publish_mode"
  AND NEW."studio_effective_voiceover_mode" IS NOT DISTINCT FROM OLD."studio_effective_voiceover_mode"
  AND NEW."studio_effective_background_music_mode" IS NOT DISTINCT FROM OLD."studio_effective_background_music_mode"
  AND NEW."ig_carousel_status" IS NOT DISTINCT FROM OLD."ig_carousel_status"
  AND NEW."asset_set_revision" IS NOT DISTINCT FROM OLD."asset_set_revision"
  AND NEW."fb_resolved_publish_mode" IS NOT DISTINCT FROM OLD."fb_resolved_publish_mode"
  AND NEW."content_item_airtable_id" IS NOT DISTINCT FROM OLD."content_item_airtable_id"
  AND NEW."selected_assets_text" IS NOT DISTINCT FROM OLD."selected_assets_text"
  AND NEW."creative_render_manifest_text" IS NOT DISTINCT FROM OLD."creative_render_manifest_text"
  AND NEW."render_clip_list_text" IS NOT DISTINCT FROM OLD."render_clip_list_text"
  AND NEW."remotion_props_text" IS NOT DISTINCT FROM OLD."remotion_props_text"
  AND NEW."platform_publish_response_text" IS NOT DISTINCT FROM OLD."platform_publish_response_text"
  AND NEW."insights_metrics_text" IS NOT DISTINCT FROM OLD."insights_metrics_text"
  AND NEW."production_request_output_text" IS NOT DISTINCT FROM OLD."production_request_output_text"
  AND NEW."publish_hold_reason" IS NOT DISTINCT FROM OLD."publish_hold_reason"
  AND NEW."publish_hold_source" IS NOT DISTINCT FROM OLD."publish_hold_source"
  AND NEW."publish_hold_actor" IS NOT DISTINCT FROM OLD."publish_hold_actor"
  AND NEW."publish_hold_release_note" IS NOT DISTINCT FROM OLD."publish_hold_release_note"
  AND NEW."publish_hold_release_actor" IS NOT DISTINCT FROM OLD."publish_hold_release_actor" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."content_item_id"),0)::bigint+coalesce(pg_column_size(NEW."content_profile_id"),0)::bigint+coalesce(pg_column_size(NEW."platform"),0)::bigint+coalesce(pg_column_size(NEW."format"),0)::bigint+coalesce(pg_column_size(NEW."platform_output_type"),0)::bigint+coalesce(pg_column_size(NEW."studio_output_type"),0)::bigint+coalesce(pg_column_size(NEW."aspect_ratio"),0)::bigint+coalesce(pg_column_size(NEW."output_status"),0)::bigint+coalesce(pg_column_size(NEW."render_status"),0)::bigint+coalesce(pg_column_size(NEW."review_status"),0)::bigint+coalesce(pg_column_size(NEW."publish_status"),0)::bigint+coalesce(pg_column_size(NEW."publish_method"),0)::bigint+coalesce(pg_column_size(NEW."test_run_id"),0)::bigint+coalesce(pg_column_size(NEW."output_title"),0)::bigint+coalesce(pg_column_size(NEW."output_caption"),0)::bigint+coalesce(pg_column_size(NEW."output_hashtags"),0)::bigint+coalesce(pg_column_size(NEW."thumbnail_url"),0)::bigint+coalesce(pg_column_size(NEW."final_file_url"),0)::bigint+coalesce(pg_column_size(NEW."publish_asset_url"),0)::bigint+coalesce(pg_column_size(NEW."studio_preview_url"),0)::bigint+coalesce(pg_column_size(NEW."platform_post_url"),0)::bigint+coalesce(pg_column_size(NEW."remotion_job_id"),0)::bigint+coalesce(pg_column_size(NEW."selected_assets"),0)::bigint+coalesce(pg_column_size(NEW."remotion_props"),0)::bigint+coalesce(pg_column_size(NEW."render_clip_list"),0)::bigint+coalesce(pg_column_size(NEW."creative_render_manifest"),0)::bigint+coalesce(pg_column_size(NEW."platform_publish_response"),0)::bigint+coalesce(pg_column_size(NEW."insights_metrics"),0)::bigint+coalesce(pg_column_size(NEW."error_messages"),0)::bigint+coalesce(pg_column_size(NEW."output_filename"),0)::bigint+coalesce(pg_column_size(NEW."final_file_storage_status"),0)::bigint+coalesce(pg_column_size(NEW."render_heal_fields"),0)::bigint+coalesce(pg_column_size(NEW."youtube_stage"),0)::bigint+coalesce(pg_column_size(NEW."tiktok_draft_status"),0)::bigint+coalesce(pg_column_size(NEW."tiktok_draft_type"),0)::bigint+coalesce(pg_column_size(NEW."asset_aspect_family"),0)::bigint+coalesce(pg_column_size(NEW."fb_publish_status"),0)::bigint+coalesce(pg_column_size(NEW."fb_image_publish_mode"),0)::bigint+coalesce(pg_column_size(NEW."studio_effective_voiceover_mode"),0)::bigint+coalesce(pg_column_size(NEW."studio_effective_background_music_mode"),0)::bigint+coalesce(pg_column_size(NEW."ig_carousel_status"),0)::bigint+coalesce(pg_column_size(NEW."asset_set_revision"),0)::bigint+coalesce(pg_column_size(NEW."fb_resolved_publish_mode"),0)::bigint+coalesce(pg_column_size(NEW."content_item_airtable_id"),0)::bigint+coalesce(pg_column_size(NEW."selected_assets_text"),0)::bigint+coalesce(pg_column_size(NEW."creative_render_manifest_text"),0)::bigint+coalesce(pg_column_size(NEW."render_clip_list_text"),0)::bigint+coalesce(pg_column_size(NEW."remotion_props_text"),0)::bigint+coalesce(pg_column_size(NEW."platform_publish_response_text"),0)::bigint+coalesce(pg_column_size(NEW."insights_metrics_text"),0)::bigint+coalesce(pg_column_size(NEW."production_request_output_text"),0)::bigint+coalesce(pg_column_size(NEW."publish_hold_reason"),0)::bigint+coalesce(pg_column_size(NEW."publish_hold_source"),0)::bigint+coalesce(pg_column_size(NEW."publish_hold_actor"),0)::bigint+coalesce(pg_column_size(NEW."publish_hold_release_note"),0)::bigint+coalesce(pg_column_size(NEW."publish_hold_release_actor"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('platform_outputs',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_item_id",NEW."content_profile_id",NEW."platform",NEW."format",NEW."platform_output_type",NEW."studio_output_type",NEW."aspect_ratio",NEW."output_status",NEW."render_status",NEW."review_status",NEW."publish_status",NEW."publish_method",NEW."test_run_id",NEW."output_title",NEW."output_caption",NEW."output_hashtags",NEW."thumbnail_url",NEW."final_file_url",NEW."publish_asset_url",NEW."studio_preview_url",NEW."platform_post_url",NEW."remotion_job_id",NEW."selected_assets",NEW."remotion_props",NEW."render_clip_list",NEW."creative_render_manifest",NEW."platform_publish_response",NEW."insights_metrics",NEW."error_messages",NEW."output_filename",NEW."final_file_storage_status",NEW."render_heal_fields",NEW."youtube_stage",NEW."tiktok_draft_status",NEW."tiktok_draft_type",NEW."asset_aspect_family",NEW."fb_publish_status",NEW."fb_image_publish_mode",NEW."studio_effective_voiceover_mode",NEW."studio_effective_background_music_mode",NEW."ig_carousel_status",NEW."asset_set_revision",NEW."fb_resolved_publish_mode",NEW."content_item_airtable_id",NEW."selected_assets_text",NEW."creative_render_manifest_text",NEW."render_clip_list_text",NEW."remotion_props_text",NEW."platform_publish_response_text",NEW."insights_metrics_text",NEW."production_request_output_text",NEW."publish_hold_reason",NEW."publish_hold_source",NEW."publish_hold_actor",NEW."publish_hold_release_note",NEW."publish_hold_release_actor");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('platform_outputs',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('platform_outputs',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('platform_outputs',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_platform_outputs() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_platform_outputs() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","content_item_id","content_profile_id","platform","format","platform_output_type","studio_output_type","aspect_ratio","output_status","render_status","review_status","publish_status","publish_method","test_run_id","output_title","output_caption","output_hashtags","thumbnail_url","final_file_url","publish_asset_url","studio_preview_url","platform_post_url","remotion_job_id","selected_assets","remotion_props","render_clip_list","creative_render_manifest","platform_publish_response","insights_metrics","error_messages","output_filename","final_file_storage_status","render_heal_fields","youtube_stage","tiktok_draft_status","tiktok_draft_type","asset_aspect_family","fb_publish_status","fb_image_publish_mode","studio_effective_voiceover_mode","studio_effective_background_music_mode","ig_carousel_status","asset_set_revision","fb_resolved_publish_mode","content_item_airtable_id","selected_assets_text","creative_render_manifest_text","render_clip_list_text","remotion_props_text","platform_publish_response_text","insights_metrics_text","production_request_output_text","publish_hold_reason","publish_hold_source","publish_hold_actor","publish_hold_release_note","publish_hold_release_actor"
ON public."platform_outputs" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_platform_outputs();


-- Exact typed projection and primary-key guard for production_request_outputs.
DO $guard$
BEGIN
 IF to_regclass('public."production_request_outputs"') IS NULL OR has_table_privilege('anon','public."production_request_outputs"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."production_request_outputs"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."production_request_outputs"','INSERT') AND has_table_privilege('service_role','public."production_request_outputs"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 production_request_outputs writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."production_request_outputs"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='production_request_id' AND atttypid='uuid'::regtype) OR
   (attname='platform_output_id' AND atttypid='uuid'::regtype) OR
   (attname='content_item_id' AND atttypid='uuid'::regtype) OR
   (attname='organization_id' AND atttypid='uuid'::regtype) OR
   (attname='brand_id' AND atttypid='uuid'::regtype) OR
   (attname='platform' AND atttypid='text'::regtype) OR
   (attname='output_type' AND atttypid='text'::regtype) OR
   (attname='aspect_ratio' AND atttypid='text'::regtype) OR
   (attname='effective_resolution' AND atttypid='jsonb'::regtype) OR
   (attname='notes' AND atttypid='text'::regtype) OR
   (attname='brand_airtable_id' AND atttypid='text'::regtype) OR
   (attname='brand_airtable_ids' AND atttypid='jsonb'::regtype) OR
   (attname='production_request_airtable_id' AND atttypid='text'::regtype) OR
   (attname='production_request_airtable_ids' AND atttypid='jsonb'::regtype)))<>16
 THEN RAISE EXCEPTION '6091 production_request_outputs projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."production_request_outputs"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 production_request_outputs primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_production_request_outputs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."production_request_outputs"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id"
  AND NEW."platform_output_id" IS NOT DISTINCT FROM OLD."platform_output_id"
  AND NEW."content_item_id" IS NOT DISTINCT FROM OLD."content_item_id"
  AND NEW."organization_id" IS NOT DISTINCT FROM OLD."organization_id"
  AND NEW."brand_id" IS NOT DISTINCT FROM OLD."brand_id"
  AND NEW."platform" IS NOT DISTINCT FROM OLD."platform"
  AND NEW."output_type" IS NOT DISTINCT FROM OLD."output_type"
  AND NEW."aspect_ratio" IS NOT DISTINCT FROM OLD."aspect_ratio"
  AND NEW."effective_resolution" IS NOT DISTINCT FROM OLD."effective_resolution"
  AND NEW."notes" IS NOT DISTINCT FROM OLD."notes"
  AND NEW."brand_airtable_id" IS NOT DISTINCT FROM OLD."brand_airtable_id"
  AND NEW."brand_airtable_ids" IS NOT DISTINCT FROM OLD."brand_airtable_ids"
  AND NEW."production_request_airtable_id" IS NOT DISTINCT FROM OLD."production_request_airtable_id"
  AND NEW."production_request_airtable_ids" IS NOT DISTINCT FROM OLD."production_request_airtable_ids" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."production_request_id"),0)::bigint+coalesce(pg_column_size(NEW."platform_output_id"),0)::bigint+coalesce(pg_column_size(NEW."content_item_id"),0)::bigint+coalesce(pg_column_size(NEW."organization_id"),0)::bigint+coalesce(pg_column_size(NEW."brand_id"),0)::bigint+coalesce(pg_column_size(NEW."platform"),0)::bigint+coalesce(pg_column_size(NEW."output_type"),0)::bigint+coalesce(pg_column_size(NEW."aspect_ratio"),0)::bigint+coalesce(pg_column_size(NEW."effective_resolution"),0)::bigint+coalesce(pg_column_size(NEW."notes"),0)::bigint+coalesce(pg_column_size(NEW."brand_airtable_id"),0)::bigint+coalesce(pg_column_size(NEW."brand_airtable_ids"),0)::bigint+coalesce(pg_column_size(NEW."production_request_airtable_id"),0)::bigint+coalesce(pg_column_size(NEW."production_request_airtable_ids"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('production_request_outputs',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."production_request_id",NEW."platform_output_id",NEW."content_item_id",NEW."organization_id",NEW."brand_id",NEW."platform",NEW."output_type",NEW."aspect_ratio",NEW."effective_resolution",NEW."notes",NEW."brand_airtable_id",NEW."brand_airtable_ids",NEW."production_request_airtable_id",NEW."production_request_airtable_ids");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('production_request_outputs',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('production_request_outputs',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('production_request_outputs',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_production_request_outputs() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_production_request_outputs() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","production_request_id","platform_output_id","content_item_id","organization_id","brand_id","platform","output_type","aspect_ratio","effective_resolution","notes","brand_airtable_id","brand_airtable_ids","production_request_airtable_id","production_request_airtable_ids"
ON public."production_request_outputs" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_production_request_outputs();


-- Exact typed projection and primary-key guard for production_requests.
DO $guard$
BEGIN
 IF to_regclass('public."production_requests"') IS NULL OR has_table_privilege('anon','public."production_requests"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."production_requests"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."production_requests"','INSERT') AND has_table_privilege('service_role','public."production_requests"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 production_requests writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."production_requests"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='production_request_id' AND atttypid='text'::regtype) OR
   (attname='organization_id' AND atttypid='uuid'::regtype) OR
   (attname='brand_id' AND atttypid='uuid'::regtype) OR
   (attname='idea_candidate_id' AND atttypid='uuid'::regtype) OR
   (attname='created_by_user_id' AND atttypid='uuid'::regtype) OR
   (attname='selected_music_asset_id' AND atttypid='uuid'::regtype) OR
   (attname='request_status' AND atttypid='text'::regtype) OR
   (attname='requested_title' AND atttypid='text'::regtype) OR
   (attname='production_notes' AND atttypid='text'::regtype) OR
   (attname='master_asset_status' AND atttypid='text'::regtype) OR
   (attname='output_plan_status' AND atttypid='text'::regtype) OR
   (attname='variant_status' AND atttypid='text'::regtype) OR
   (attname='master_assets' AND atttypid='jsonb'::regtype) OR
   (attname='output_plan' AND atttypid='jsonb'::regtype) OR
   (attname='variant_manifest' AND atttypid='jsonb'::regtype) OR
   (attname='production_job' AND atttypid='jsonb'::regtype) OR
   (attname='publish_status' AND atttypid='jsonb'::regtype) OR
   (attname='origin' AND atttypid='text'::regtype) OR
   (attname='promoted_content_item_id' AND atttypid='uuid'::regtype)))<>21
 THEN RAISE EXCEPTION '6091 production_requests projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."production_requests"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 production_requests primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_production_requests() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."production_requests"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id"
  AND NEW."organization_id" IS NOT DISTINCT FROM OLD."organization_id"
  AND NEW."brand_id" IS NOT DISTINCT FROM OLD."brand_id"
  AND NEW."idea_candidate_id" IS NOT DISTINCT FROM OLD."idea_candidate_id"
  AND NEW."created_by_user_id" IS NOT DISTINCT FROM OLD."created_by_user_id"
  AND NEW."selected_music_asset_id" IS NOT DISTINCT FROM OLD."selected_music_asset_id"
  AND NEW."request_status" IS NOT DISTINCT FROM OLD."request_status"
  AND NEW."requested_title" IS NOT DISTINCT FROM OLD."requested_title"
  AND NEW."production_notes" IS NOT DISTINCT FROM OLD."production_notes"
  AND NEW."master_asset_status" IS NOT DISTINCT FROM OLD."master_asset_status"
  AND NEW."output_plan_status" IS NOT DISTINCT FROM OLD."output_plan_status"
  AND NEW."variant_status" IS NOT DISTINCT FROM OLD."variant_status"
  AND NEW."master_assets" IS NOT DISTINCT FROM OLD."master_assets"
  AND NEW."output_plan" IS NOT DISTINCT FROM OLD."output_plan"
  AND NEW."variant_manifest" IS NOT DISTINCT FROM OLD."variant_manifest"
  AND NEW."production_job" IS NOT DISTINCT FROM OLD."production_job"
  AND NEW."publish_status" IS NOT DISTINCT FROM OLD."publish_status"
  AND NEW."origin" IS NOT DISTINCT FROM OLD."origin"
  AND NEW."promoted_content_item_id" IS NOT DISTINCT FROM OLD."promoted_content_item_id" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."production_request_id"),0)::bigint+coalesce(pg_column_size(NEW."organization_id"),0)::bigint+coalesce(pg_column_size(NEW."brand_id"),0)::bigint+coalesce(pg_column_size(NEW."idea_candidate_id"),0)::bigint+coalesce(pg_column_size(NEW."created_by_user_id"),0)::bigint+coalesce(pg_column_size(NEW."selected_music_asset_id"),0)::bigint+coalesce(pg_column_size(NEW."request_status"),0)::bigint+coalesce(pg_column_size(NEW."requested_title"),0)::bigint+coalesce(pg_column_size(NEW."production_notes"),0)::bigint+coalesce(pg_column_size(NEW."master_asset_status"),0)::bigint+coalesce(pg_column_size(NEW."output_plan_status"),0)::bigint+coalesce(pg_column_size(NEW."variant_status"),0)::bigint+coalesce(pg_column_size(NEW."master_assets"),0)::bigint+coalesce(pg_column_size(NEW."output_plan"),0)::bigint+coalesce(pg_column_size(NEW."variant_manifest"),0)::bigint+coalesce(pg_column_size(NEW."production_job"),0)::bigint+coalesce(pg_column_size(NEW."publish_status"),0)::bigint+coalesce(pg_column_size(NEW."origin"),0)::bigint+coalesce(pg_column_size(NEW."promoted_content_item_id"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('production_requests',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."production_request_id",NEW."organization_id",NEW."brand_id",NEW."idea_candidate_id",NEW."created_by_user_id",NEW."selected_music_asset_id",NEW."request_status",NEW."requested_title",NEW."production_notes",NEW."master_asset_status",NEW."output_plan_status",NEW."variant_status",NEW."master_assets",NEW."output_plan",NEW."variant_manifest",NEW."production_job",NEW."publish_status",NEW."origin",NEW."promoted_content_item_id");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('production_requests',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('production_requests',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('production_requests',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_production_requests() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_production_requests() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","production_request_id","organization_id","brand_id","idea_candidate_id","created_by_user_id","selected_music_asset_id","request_status","requested_title","production_notes","master_asset_status","output_plan_status","variant_status","master_assets","output_plan","variant_manifest","production_job","publish_status","origin","promoted_content_item_id"
ON public."production_requests" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_production_requests();


-- Exact typed projection and primary-key guard for rendering_review_attempts.
DO $guard$
BEGIN
 IF to_regclass('public."rendering_review_attempts"') IS NULL OR has_table_privilege('anon','public."rendering_review_attempts"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."rendering_review_attempts"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."rendering_review_attempts"','INSERT') AND has_table_privilege('service_role','public."rendering_review_attempts"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 rendering_review_attempts writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."rendering_review_attempts"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='fields' AND atttypid='jsonb'::regtype)))<>2
 THEN RAISE EXCEPTION '6091 rendering_review_attempts projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."rendering_review_attempts"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 rendering_review_attempts primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_rendering_review_attempts() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."rendering_review_attempts"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."fields"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_attempts',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."airtable_record_id",NEW."fields");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_attempts',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_attempts',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_attempts',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_rendering_review_attempts() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_rendering_review_attempts() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","fields"
ON public."rendering_review_attempts" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_rendering_review_attempts();


-- Exact typed projection and primary-key guard for rendering_review_jobs.
DO $guard$
BEGIN
 IF to_regclass('public."rendering_review_jobs"') IS NULL OR has_table_privilege('anon','public."rendering_review_jobs"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."rendering_review_jobs"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."rendering_review_jobs"','INSERT') AND has_table_privilege('service_role','public."rendering_review_jobs"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 rendering_review_jobs writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."rendering_review_jobs"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='fields' AND atttypid='jsonb'::regtype)))<>2
 THEN RAISE EXCEPTION '6091 rendering_review_jobs projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."rendering_review_jobs"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 rendering_review_jobs primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_rendering_review_jobs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."rendering_review_jobs"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."fields"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_jobs',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."airtable_record_id",NEW."fields");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_jobs',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_jobs',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_jobs',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_rendering_review_jobs() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_rendering_review_jobs() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","fields"
ON public."rendering_review_jobs" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_rendering_review_jobs();


-- Exact typed projection and primary-key guard for rendering_review_messages.
DO $guard$
BEGIN
 IF to_regclass('public."rendering_review_messages"') IS NULL OR has_table_privilege('anon','public."rendering_review_messages"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."rendering_review_messages"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."rendering_review_messages"','INSERT') AND has_table_privilege('service_role','public."rendering_review_messages"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 rendering_review_messages writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."rendering_review_messages"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='fields' AND atttypid='jsonb'::regtype)))<>2
 THEN RAISE EXCEPTION '6091 rendering_review_messages projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."rendering_review_messages"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 rendering_review_messages primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_rendering_review_messages() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."rendering_review_messages"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."fields"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_messages',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."airtable_record_id",NEW."fields");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_messages',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_messages',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_messages',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_rendering_review_messages() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_rendering_review_messages() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","fields"
ON public."rendering_review_messages" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_rendering_review_messages();

COMMIT;
