-- One-time owner-approved 25-file recoverable-retirement lane. No periodic job.
BEGIN;
SET LOCAL lock_timeout='100ms'; SET LOCAL statement_timeout='3s';
CREATE TABLE efficiency_6091_shadow.retire25 (
 file_id text PRIMARY KEY REFERENCES efficiency_6091_shadow.candidate_only(file_id),
 survivor_id text NOT NULL, size_bytes bigint NOT NULL, sha256 text NOT NULL,
 state text NOT NULL DEFAULT 'ready' CHECK(state IN ('ready','claimed','intent','trashed','restored','ambiguous')),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO efficiency_6091_shadow.retire25(file_id,survivor_id,size_bytes,sha256) VALUES
('1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ','1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo',764149732,'92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7'),
('1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-','1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo',764149732,'92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7'),
('1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB','1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo',764149732,'92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7'),
('1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe','1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo',764149732,'92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7'),
('1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2','1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9',612436827,'6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b'),
('1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL','1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9',612436827,'6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b'),
('1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F','1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9',612436827,'6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b'),
('18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk','1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9',612436827,'6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b'),
('1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go','1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG',423745093,'8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936'),
('1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD','1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG',423745093,'8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936'),
('1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B','1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v',335352927,'33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66'),
('1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7','1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v',335352927,'33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66'),
('1BveoHphClxPivwhG9Gom4p5oK4WpDlGs','1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v',335352927,'33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66'),
('1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5','1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v',335352927,'33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66'),
('1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h','1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v',335352927,'33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66'),
('1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J','1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-',259218601,'62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1'),
('1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO','1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-',259218601,'62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1'),
('1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt','1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-',259218601,'62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1'),
('1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP','1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh',194574397,'ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea'),
('1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg','1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh',194574397,'ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea'),
('1tizhzQnWoJqjYEXPgHYW_txwN2foAc56','1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh',194574397,'ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea'),
('1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV','1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh',194574397,'ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea'),
('1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d','1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh',194574397,'ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea'),
('1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8','1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh',194574397,'ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea'),
('1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku','1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh',194574397,'ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea');
ALTER TABLE efficiency_6091_shadow.retire25 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_shadow.retire25 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON efficiency_6091_shadow.retire25 TO service_role;
-- All mapped writer projections reject a new reference to claimed/tombstoned exact IDs.
-- A matching writer locks the identity BEFORE committing its canonical reference; claim locks the same identity.
CREATE FUNCTION efficiency_6091_shadow.retire25_guard(p_projection text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE c record;
BEGIN
 IF p_projection IS NULL OR p_projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN; END IF;
 FOR c IN SELECT file_id,state FROM efficiency_6091_shadow.retire25 WHERE position(file_id IN p_projection)>0 ORDER BY file_id LOOP
  IF NOT pg_try_advisory_xact_lock_shared(hashtextextended(c.file_id,6091)) OR (SELECT state FROM efficiency_6091_shadow.retire25 WHERE file_id=c.file_id) NOT IN ('ready','restored') THEN RAISE EXCEPTION '6091 retired duplicate source; use retained survivor' USING ERRCODE='23514'; END IF;
 END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_guard(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_guard(text) TO service_role;
CREATE FUNCTION efficiency_6091_shadow.retire25_carousel_slides() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."ig_child_container_id" IS NOT DISTINCT FROM OLD."ig_child_container_id" AND NEW."voiceover" IS NOT DISTINCT FROM OLD."voiceover" AND NEW."creative_directives" IS NOT DISTINCT FROM OLD."creative_directives" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."ig_child_container_id",NEW."voiceover",NEW."creative_directives",NEW."fields")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_carousel_slides() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_carousel_slides() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","ig_child_container_id","voiceover","creative_directives","fields" ON public."carousel_slides" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_carousel_slides();
CREATE FUNCTION efficiency_6091_shadow.retire25_content_items() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id" AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id" AND NEW."preferred_music_asset_id" IS NOT DISTINCT FROM OLD."preferred_music_asset_id" AND NEW."content_title" IS NOT DISTINCT FROM OLD."content_title" AND NEW."content_status" IS NOT DISTINCT FROM OLD."content_status" AND NEW."primary_location" IS NOT DISTINCT FROM OLD."primary_location" AND NEW."voiceover_status" IS NOT DISTINCT FROM OLD."voiceover_status" AND NEW."thumbnail_url" IS NOT DISTINCT FROM OLD."thumbnail_url" AND NEW."extras" IS NOT DISTINCT FROM OLD."extras" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_profile_id",NEW."production_request_id",NEW."preferred_music_asset_id",NEW."content_title",NEW."content_status",NEW."primary_location",NEW."voiceover_status",NEW."thumbnail_url",NEW."extras")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_content_items() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_content_items() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","content_profile_id","production_request_id","preferred_music_asset_id","content_title","content_status","primary_location","voiceover_status","thumbnail_url","extras" ON public."content_items" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_content_items();
CREATE FUNCTION efficiency_6091_shadow.retire25_factory_narration_render_4891() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."revision_id" IS NOT DISTINCT FROM OLD."revision_id" AND NEW."audio_claim_id" IS NOT DISTINCT FROM OLD."audio_claim_id" AND NEW."source_sha256" IS NOT DISTINCT FROM OLD."source_sha256" AND NEW."render_props_sha256" IS NOT DISTINCT FROM OLD."render_props_sha256" AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" AND NEW."media_contract" IS NOT DISTINCT FROM OLD."media_contract" AND NEW."state" IS NOT DISTINCT FROM OLD."state" AND NEW."binding" IS NOT DISTINCT FROM OLD."binding" AND NEW."reservation" IS NOT DISTINCT FROM OLD."reservation" AND NEW."artifact" IS NOT DISTINCT FROM OLD."artifact" AND NEW."technical_qa" IS NOT DISTINCT FROM OLD."technical_qa" AND NEW."creative_qa" IS NOT DISTINCT FROM OLD."creative_qa" AND NEW."job_id" IS NOT DISTINCT FROM OLD."job_id" AND NEW."drive_id" IS NOT DISTINCT FROM OLD."drive_id" AND NEW."preview_key" IS NOT DISTINCT FROM OLD."preview_key" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."revision_id",NEW."audio_claim_id",NEW."source_sha256",NEW."render_props_sha256",NEW."payload",NEW."media_contract",NEW."state",NEW."binding",NEW."reservation",NEW."artifact",NEW."technical_qa",NEW."creative_qa",NEW."job_id",NEW."drive_id",NEW."preview_key")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_factory_narration_render_4891() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_factory_narration_render_4891() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "revision_id","audio_claim_id","source_sha256","render_props_sha256","payload","media_contract","state","binding","reservation","artifact","technical_qa","creative_qa","job_id","drive_id","preview_key" ON public."factory_narration_render_4891" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_factory_narration_render_4891();
CREATE FUNCTION efficiency_6091_shadow.retire25_idea_batches() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."batch_id" IS NOT DISTINCT FROM OLD."batch_id" AND NEW."status" IS NOT DISTINCT FROM OLD."status" AND NEW."quality" IS NOT DISTINCT FROM OLD."quality" AND NEW."content_profile_airtable_id" IS NOT DISTINCT FROM OLD."content_profile_airtable_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."batch_id",NEW."status",NEW."quality",NEW."content_profile_airtable_id",NEW."fields")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_idea_batches() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_idea_batches() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","batch_id","status","quality","content_profile_airtable_id","fields" ON public."idea_batches" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_idea_batches();
CREATE FUNCTION efficiency_6091_shadow.retire25_idea_candidates() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id" AND NEW."candidate_title" IS NOT DISTINCT FROM OLD."candidate_title" AND NEW."idea_summary" IS NOT DISTINCT FROM OLD."idea_summary" AND NEW."status" IS NOT DISTINCT FROM OLD."status" AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" AND NEW."production_mode" IS NOT DISTINCT FROM OLD."production_mode" AND NEW."production_source" IS NOT DISTINCT FROM OLD."production_source" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_profile_id",NEW."candidate_title",NEW."idea_summary",NEW."status",NEW."payload",NEW."production_mode",NEW."production_source")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_idea_candidates() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_idea_candidates() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","content_profile_id","candidate_title","idea_summary","status","payload","production_mode","production_source" ON public."idea_candidates" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_idea_candidates();
CREATE FUNCTION efficiency_6091_shadow.retire25_media_assets() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."asset_name" IS NOT DISTINCT FROM OLD."asset_name" AND NEW."media_class" IS NOT DISTINCT FROM OLD."media_class" AND NEW."asset_role" IS NOT DISTINCT FROM OLD."asset_role" AND NEW."asset_status" IS NOT DISTINCT FROM OLD."asset_status" AND NEW."google_drive_file_id" IS NOT DISTINCT FROM OLD."google_drive_file_id" AND NEW."google_drive_url" IS NOT DISTINCT FROM OLD."google_drive_url" AND NEW."mime_type" IS NOT DISTINCT FROM OLD."mime_type" AND NEW."file_extension" IS NOT DISTINCT FROM OLD."file_extension" AND NEW."metadata" IS NOT DISTINCT FROM OLD."metadata" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."asset_name",NEW."media_class",NEW."asset_role",NEW."asset_status",NEW."google_drive_file_id",NEW."google_drive_url",NEW."mime_type",NEW."file_extension",NEW."metadata")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_media_assets() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_media_assets() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","asset_name","media_class","asset_role","asset_status","google_drive_file_id","google_drive_url","mime_type","file_extension","metadata" ON public."media_assets" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_media_assets();
CREATE FUNCTION efficiency_6091_shadow.retire25_platform_output_hold_events() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."output_uuid" IS NOT DISTINCT FROM OLD."output_uuid" AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id" AND NEW."operation" IS NOT DISTINCT FROM OLD."operation" AND NEW."reason" IS NOT DISTINCT FROM OLD."reason" AND NEW."source" IS NOT DISTINCT FROM OLD."source" AND NEW."actor" IS NOT DISTINCT FROM OLD."actor" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."output_uuid",NEW."output_record_id",NEW."operation",NEW."reason",NEW."source",NEW."actor")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_platform_output_hold_events() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_platform_output_hold_events() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "output_uuid","output_record_id","operation","reason","source","actor" ON public."platform_output_hold_events" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_platform_output_hold_events();
CREATE FUNCTION efficiency_6091_shadow.retire25_platform_outputs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."content_item_id" IS NOT DISTINCT FROM OLD."content_item_id" AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id" AND NEW."platform" IS NOT DISTINCT FROM OLD."platform" AND NEW."format" IS NOT DISTINCT FROM OLD."format" AND NEW."platform_output_type" IS NOT DISTINCT FROM OLD."platform_output_type" AND NEW."studio_output_type" IS NOT DISTINCT FROM OLD."studio_output_type" AND NEW."aspect_ratio" IS NOT DISTINCT FROM OLD."aspect_ratio" AND NEW."output_status" IS NOT DISTINCT FROM OLD."output_status" AND NEW."render_status" IS NOT DISTINCT FROM OLD."render_status" AND NEW."review_status" IS NOT DISTINCT FROM OLD."review_status" AND NEW."publish_status" IS NOT DISTINCT FROM OLD."publish_status" AND NEW."publish_method" IS NOT DISTINCT FROM OLD."publish_method" AND NEW."test_run_id" IS NOT DISTINCT FROM OLD."test_run_id" AND NEW."output_title" IS NOT DISTINCT FROM OLD."output_title" AND NEW."output_caption" IS NOT DISTINCT FROM OLD."output_caption" AND NEW."output_hashtags" IS NOT DISTINCT FROM OLD."output_hashtags" AND NEW."thumbnail_url" IS NOT DISTINCT FROM OLD."thumbnail_url" AND NEW."final_file_url" IS NOT DISTINCT FROM OLD."final_file_url" AND NEW."publish_asset_url" IS NOT DISTINCT FROM OLD."publish_asset_url" AND NEW."studio_preview_url" IS NOT DISTINCT FROM OLD."studio_preview_url" AND NEW."platform_post_url" IS NOT DISTINCT FROM OLD."platform_post_url" AND NEW."remotion_job_id" IS NOT DISTINCT FROM OLD."remotion_job_id" AND NEW."selected_assets" IS NOT DISTINCT FROM OLD."selected_assets" AND NEW."remotion_props" IS NOT DISTINCT FROM OLD."remotion_props" AND NEW."render_clip_list" IS NOT DISTINCT FROM OLD."render_clip_list" AND NEW."creative_render_manifest" IS NOT DISTINCT FROM OLD."creative_render_manifest" AND NEW."platform_publish_response" IS NOT DISTINCT FROM OLD."platform_publish_response" AND NEW."insights_metrics" IS NOT DISTINCT FROM OLD."insights_metrics" AND NEW."error_messages" IS NOT DISTINCT FROM OLD."error_messages" AND NEW."output_filename" IS NOT DISTINCT FROM OLD."output_filename" AND NEW."final_file_storage_status" IS NOT DISTINCT FROM OLD."final_file_storage_status" AND NEW."render_heal_fields" IS NOT DISTINCT FROM OLD."render_heal_fields" AND NEW."youtube_stage" IS NOT DISTINCT FROM OLD."youtube_stage" AND NEW."tiktok_draft_status" IS NOT DISTINCT FROM OLD."tiktok_draft_status" AND NEW."tiktok_draft_type" IS NOT DISTINCT FROM OLD."tiktok_draft_type" AND NEW."asset_aspect_family" IS NOT DISTINCT FROM OLD."asset_aspect_family" AND NEW."fb_publish_status" IS NOT DISTINCT FROM OLD."fb_publish_status" AND NEW."fb_image_publish_mode" IS NOT DISTINCT FROM OLD."fb_image_publish_mode" AND NEW."studio_effective_voiceover_mode" IS NOT DISTINCT FROM OLD."studio_effective_voiceover_mode" AND NEW."studio_effective_background_music_mode" IS NOT DISTINCT FROM OLD."studio_effective_background_music_mode" AND NEW."ig_carousel_status" IS NOT DISTINCT FROM OLD."ig_carousel_status" AND NEW."asset_set_revision" IS NOT DISTINCT FROM OLD."asset_set_revision" AND NEW."fb_resolved_publish_mode" IS NOT DISTINCT FROM OLD."fb_resolved_publish_mode" AND NEW."content_item_airtable_id" IS NOT DISTINCT FROM OLD."content_item_airtable_id" AND NEW."selected_assets_text" IS NOT DISTINCT FROM OLD."selected_assets_text" AND NEW."creative_render_manifest_text" IS NOT DISTINCT FROM OLD."creative_render_manifest_text" AND NEW."render_clip_list_text" IS NOT DISTINCT FROM OLD."render_clip_list_text" AND NEW."remotion_props_text" IS NOT DISTINCT FROM OLD."remotion_props_text" AND NEW."platform_publish_response_text" IS NOT DISTINCT FROM OLD."platform_publish_response_text" AND NEW."insights_metrics_text" IS NOT DISTINCT FROM OLD."insights_metrics_text" AND NEW."production_request_output_text" IS NOT DISTINCT FROM OLD."production_request_output_text" AND NEW."publish_hold_reason" IS NOT DISTINCT FROM OLD."publish_hold_reason" AND NEW."publish_hold_source" IS NOT DISTINCT FROM OLD."publish_hold_source" AND NEW."publish_hold_actor" IS NOT DISTINCT FROM OLD."publish_hold_actor" AND NEW."publish_hold_release_note" IS NOT DISTINCT FROM OLD."publish_hold_release_note" AND NEW."publish_hold_release_actor" IS NOT DISTINCT FROM OLD."publish_hold_release_actor" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_item_id",NEW."content_profile_id",NEW."platform",NEW."format",NEW."platform_output_type",NEW."studio_output_type",NEW."aspect_ratio",NEW."output_status",NEW."render_status",NEW."review_status",NEW."publish_status",NEW."publish_method",NEW."test_run_id",NEW."output_title",NEW."output_caption",NEW."output_hashtags",NEW."thumbnail_url",NEW."final_file_url",NEW."publish_asset_url",NEW."studio_preview_url",NEW."platform_post_url",NEW."remotion_job_id",NEW."selected_assets",NEW."remotion_props",NEW."render_clip_list",NEW."creative_render_manifest",NEW."platform_publish_response",NEW."insights_metrics",NEW."error_messages",NEW."output_filename",NEW."final_file_storage_status",NEW."render_heal_fields",NEW."youtube_stage",NEW."tiktok_draft_status",NEW."tiktok_draft_type",NEW."asset_aspect_family",NEW."fb_publish_status",NEW."fb_image_publish_mode",NEW."studio_effective_voiceover_mode",NEW."studio_effective_background_music_mode",NEW."ig_carousel_status",NEW."asset_set_revision",NEW."fb_resolved_publish_mode",NEW."content_item_airtable_id",NEW."selected_assets_text",NEW."creative_render_manifest_text",NEW."render_clip_list_text",NEW."remotion_props_text",NEW."platform_publish_response_text",NEW."insights_metrics_text",NEW."production_request_output_text",NEW."publish_hold_reason",NEW."publish_hold_source",NEW."publish_hold_actor",NEW."publish_hold_release_note",NEW."publish_hold_release_actor")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_platform_outputs() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_platform_outputs() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","content_item_id","content_profile_id","platform","format","platform_output_type","studio_output_type","aspect_ratio","output_status","render_status","review_status","publish_status","publish_method","test_run_id","output_title","output_caption","output_hashtags","thumbnail_url","final_file_url","publish_asset_url","studio_preview_url","platform_post_url","remotion_job_id","selected_assets","remotion_props","render_clip_list","creative_render_manifest","platform_publish_response","insights_metrics","error_messages","output_filename","final_file_storage_status","render_heal_fields","youtube_stage","tiktok_draft_status","tiktok_draft_type","asset_aspect_family","fb_publish_status","fb_image_publish_mode","studio_effective_voiceover_mode","studio_effective_background_music_mode","ig_carousel_status","asset_set_revision","fb_resolved_publish_mode","content_item_airtable_id","selected_assets_text","creative_render_manifest_text","render_clip_list_text","remotion_props_text","platform_publish_response_text","insights_metrics_text","production_request_output_text","publish_hold_reason","publish_hold_source","publish_hold_actor","publish_hold_release_note","publish_hold_release_actor" ON public."platform_outputs" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_platform_outputs();
CREATE FUNCTION efficiency_6091_shadow.retire25_production_request_outputs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id" AND NEW."platform_output_id" IS NOT DISTINCT FROM OLD."platform_output_id" AND NEW."content_item_id" IS NOT DISTINCT FROM OLD."content_item_id" AND NEW."organization_id" IS NOT DISTINCT FROM OLD."organization_id" AND NEW."brand_id" IS NOT DISTINCT FROM OLD."brand_id" AND NEW."platform" IS NOT DISTINCT FROM OLD."platform" AND NEW."output_type" IS NOT DISTINCT FROM OLD."output_type" AND NEW."aspect_ratio" IS NOT DISTINCT FROM OLD."aspect_ratio" AND NEW."effective_resolution" IS NOT DISTINCT FROM OLD."effective_resolution" AND NEW."notes" IS NOT DISTINCT FROM OLD."notes" AND NEW."brand_airtable_id" IS NOT DISTINCT FROM OLD."brand_airtable_id" AND NEW."brand_airtable_ids" IS NOT DISTINCT FROM OLD."brand_airtable_ids" AND NEW."production_request_airtable_id" IS NOT DISTINCT FROM OLD."production_request_airtable_id" AND NEW."production_request_airtable_ids" IS NOT DISTINCT FROM OLD."production_request_airtable_ids" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."production_request_id",NEW."platform_output_id",NEW."content_item_id",NEW."organization_id",NEW."brand_id",NEW."platform",NEW."output_type",NEW."aspect_ratio",NEW."effective_resolution",NEW."notes",NEW."brand_airtable_id",NEW."brand_airtable_ids",NEW."production_request_airtable_id",NEW."production_request_airtable_ids")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_production_request_outputs() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_production_request_outputs() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","production_request_id","platform_output_id","content_item_id","organization_id","brand_id","platform","output_type","aspect_ratio","effective_resolution","notes","brand_airtable_id","brand_airtable_ids","production_request_airtable_id","production_request_airtable_ids" ON public."production_request_outputs" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_production_request_outputs();
CREATE FUNCTION efficiency_6091_shadow.retire25_production_requests() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id" AND NEW."organization_id" IS NOT DISTINCT FROM OLD."organization_id" AND NEW."brand_id" IS NOT DISTINCT FROM OLD."brand_id" AND NEW."idea_candidate_id" IS NOT DISTINCT FROM OLD."idea_candidate_id" AND NEW."created_by_user_id" IS NOT DISTINCT FROM OLD."created_by_user_id" AND NEW."selected_music_asset_id" IS NOT DISTINCT FROM OLD."selected_music_asset_id" AND NEW."request_status" IS NOT DISTINCT FROM OLD."request_status" AND NEW."requested_title" IS NOT DISTINCT FROM OLD."requested_title" AND NEW."production_notes" IS NOT DISTINCT FROM OLD."production_notes" AND NEW."master_asset_status" IS NOT DISTINCT FROM OLD."master_asset_status" AND NEW."output_plan_status" IS NOT DISTINCT FROM OLD."output_plan_status" AND NEW."variant_status" IS NOT DISTINCT FROM OLD."variant_status" AND NEW."master_assets" IS NOT DISTINCT FROM OLD."master_assets" AND NEW."output_plan" IS NOT DISTINCT FROM OLD."output_plan" AND NEW."variant_manifest" IS NOT DISTINCT FROM OLD."variant_manifest" AND NEW."production_job" IS NOT DISTINCT FROM OLD."production_job" AND NEW."publish_status" IS NOT DISTINCT FROM OLD."publish_status" AND NEW."origin" IS NOT DISTINCT FROM OLD."origin" AND NEW."promoted_content_item_id" IS NOT DISTINCT FROM OLD."promoted_content_item_id" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."production_request_id",NEW."organization_id",NEW."brand_id",NEW."idea_candidate_id",NEW."created_by_user_id",NEW."selected_music_asset_id",NEW."request_status",NEW."requested_title",NEW."production_notes",NEW."master_asset_status",NEW."output_plan_status",NEW."variant_status",NEW."master_assets",NEW."output_plan",NEW."variant_manifest",NEW."production_job",NEW."publish_status",NEW."origin",NEW."promoted_content_item_id")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_production_requests() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_production_requests() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","production_request_id","organization_id","brand_id","idea_candidate_id","created_by_user_id","selected_music_asset_id","request_status","requested_title","production_notes","master_asset_status","output_plan_status","variant_status","master_assets","output_plan","variant_manifest","production_job","publish_status","origin","promoted_content_item_id" ON public."production_requests" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_production_requests();
CREATE FUNCTION efficiency_6091_shadow.retire25_rendering_review_attempts() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_attempts() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_attempts() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "airtable_record_id","fields" ON public."rendering_review_attempts" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_rendering_review_attempts();
CREATE FUNCTION efficiency_6091_shadow.retire25_rendering_review_jobs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_jobs() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_jobs() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "airtable_record_id","fields" ON public."rendering_review_jobs" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_rendering_review_jobs();
CREATE FUNCTION efficiency_6091_shadow.retire25_rendering_review_messages() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_messages() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_messages() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "airtable_record_id","fields" ON public."rendering_review_messages" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_rendering_review_messages();
CREATE FUNCTION efficiency_6091_shadow.retire25_rendering_review_plans() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_plans() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_plans() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "airtable_record_id","fields" ON public."rendering_review_plans" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_rendering_review_plans();
CREATE FUNCTION efficiency_6091_shadow.retire25_rendering_review_requirements() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_requirements() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_requirements() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "airtable_record_id","fields" ON public."rendering_review_requirements" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_rendering_review_requirements();
CREATE FUNCTION efficiency_6091_shadow.retire25_rendering_review_sessions() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_sessions() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_rendering_review_sessions() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "airtable_record_id","fields" ON public."rendering_review_sessions" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_rendering_review_sessions();
CREATE FUNCTION efficiency_6091_shadow.retire25_studio_4874_bryant_media_admissions() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."phase" IS NOT DISTINCT FROM OLD."phase" AND NEW."transfer_id" IS NOT DISTINCT FROM OLD."transfer_id" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."phase",NEW."transfer_id")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_studio_4874_bryant_media_admissions() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_studio_4874_bryant_media_admissions() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "phase","transfer_id" ON public."studio_4874_bryant_media_admissions" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_studio_4874_bryant_media_admissions();
CREATE FUNCTION efficiency_6091_shadow.retire25_studio_idea_mode_audit() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."idea_id" IS NOT DISTINCT FROM OLD."idea_id" AND NEW."idea_record_id" IS NOT DISTINCT FROM OLD."idea_record_id" AND NEW."profile_id" IS NOT DISTINCT FROM OLD."profile_id" AND NEW."actor_record_id" IS NOT DISTINCT FROM OLD."actor_record_id" AND NEW."previous_mode" IS NOT DISTINCT FROM OLD."previous_mode" AND NEW."next_mode" IS NOT DISTINCT FROM OLD."next_mode" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."idea_id",NEW."idea_record_id",NEW."profile_id",NEW."actor_record_id",NEW."previous_mode",NEW."next_mode")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_studio_idea_mode_audit() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_studio_idea_mode_audit() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","idea_id","idea_record_id","profile_id","actor_record_id","previous_mode","next_mode" ON public."studio_idea_mode_audit" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_studio_idea_mode_audit();
CREATE FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_queue() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."source_media_asset_id" IS NOT DISTINCT FROM OLD."source_media_asset_id" AND NEW."generated_media_asset_id" IS NOT DISTINCT FROM OLD."generated_media_asset_id" AND NEW."status" IS NOT DISTINCT FROM OLD."status" AND NEW."error_message" IS NOT DISTINCT FROM OLD."error_message" AND NEW."preview_error" IS NOT DISTINCT FROM OLD."preview_error" AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."source_media_asset_id",NEW."generated_media_asset_id",NEW."status",NEW."error_message",NEW."preview_error",NEW."payload")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_queue() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_queue() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "id","airtable_record_id","source_media_asset_id","generated_media_asset_id","status","error_message","preview_error","payload" ON public."studio_media_transfer_queue" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_queue();
CREATE FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_targets() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."transfer_id" IS NOT DISTINCT FROM OLD."transfer_id" AND NEW."production_request_output_id" IS NOT DISTINCT FROM OLD."production_request_output_id" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."transfer_id",NEW."production_request_output_id")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_targets() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_targets() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "transfer_id","production_request_output_id" ON public."studio_media_transfer_targets" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_targets();
CREATE FUNCTION efficiency_6091_shadow.retire25_studio_render_claims_4403() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."claim_id" IS NOT DISTINCT FROM OLD."claim_id" AND NEW."retry_of" IS NOT DISTINCT FROM OLD."retry_of" AND NEW."output_id" IS NOT DISTINCT FROM OLD."output_id" AND NEW."group_key" IS NOT DISTINCT FROM OLD."group_key" AND NEW."source_snapshot" IS NOT DISTINCT FROM OLD."source_snapshot" AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" AND NEW."state" IS NOT DISTINCT FROM OLD."state" AND NEW."job_id" IS NOT DISTINCT FROM OLD."job_id" AND NEW."status_url" IS NOT DISTINCT FROM OLD."status_url" AND NEW."render_url" IS NOT DISTINCT FROM OLD."render_url" AND NEW."terminal_proof" IS NOT DISTINCT FROM OLD."terminal_proof" AND NEW."artifact_reservation" IS NOT DISTINCT FROM OLD."artifact_reservation" AND NEW."qa_receipt" IS NOT DISTINCT FROM OLD."qa_receipt" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."claim_id",NEW."retry_of",NEW."output_id",NEW."group_key",NEW."source_snapshot",NEW."payload",NEW."state",NEW."job_id",NEW."status_url",NEW."render_url",NEW."terminal_proof",NEW."artifact_reservation",NEW."qa_receipt")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_studio_render_claims_4403() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_studio_render_claims_4403() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "claim_id","retry_of","output_id","group_key","source_snapshot","payload","state","job_id","status_url","render_url","terminal_proof","artifact_reservation","qa_receipt" ON public."studio_render_claims_4403" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_studio_render_claims_4403();
CREATE FUNCTION efficiency_6091_shadow.retire25_studio_shared_render_qa_4403() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."target_id" IS NOT DISTINCT FROM OLD."target_id" AND NEW."source_claim_id" IS NOT DISTINCT FROM OLD."source_claim_id" AND NEW."source_id" IS NOT DISTINCT FROM OLD."source_id" AND NEW."target_snapshot" IS NOT DISTINCT FROM OLD."target_snapshot" AND NEW."qa_receipt" IS NOT DISTINCT FROM OLD."qa_receipt" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."target_id",NEW."source_claim_id",NEW."source_id",NEW."target_snapshot",NEW."qa_receipt")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_studio_shared_render_qa_4403() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_studio_shared_render_qa_4403() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "target_id","source_claim_id","source_id","target_snapshot","qa_receipt" ON public."studio_shared_render_qa_4403" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_studio_shared_render_qa_4403();
CREATE FUNCTION efficiency_6091_shadow.retire25_studio_story_narration_claims() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."content_record_id" IS NOT DISTINCT FROM OLD."content_record_id" AND NEW."fingerprint" IS NOT DISTINCT FROM OLD."fingerprint" AND NEW."claim_token" IS NOT DISTINCT FROM OLD."claim_token" AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id" AND NEW."profile_id" IS NOT DISTINCT FROM OLD."profile_id" AND NEW."voice_id" IS NOT DISTINCT FROM OLD."voice_id" AND NEW."script_sha256" IS NOT DISTINCT FROM OLD."script_sha256" AND NEW."state" IS NOT DISTINCT FROM OLD."state" AND NEW."provider_receipt" IS NOT DISTINCT FROM OLD."provider_receipt" AND NEW."normalized_sha256" IS NOT DISTINCT FROM OLD."normalized_sha256" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."content_record_id",NEW."fingerprint",NEW."claim_token",NEW."output_record_id",NEW."profile_id",NEW."voice_id",NEW."script_sha256",NEW."state",NEW."provider_receipt",NEW."normalized_sha256")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_studio_story_narration_claims() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_studio_story_narration_claims() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "content_record_id","fingerprint","claim_token","output_record_id","profile_id","voice_id","script_sha256","state","provider_receipt","normalized_sha256" ON public."studio_story_narration_claims" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_studio_story_narration_claims();
CREATE FUNCTION efficiency_6091_shadow.retire25_tiktok_handoff_claims() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."claim_key" IS NOT DISTINCT FROM OLD."claim_key" AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id" AND NEW."publish_id" IS NOT DISTINCT FROM OLD."publish_id" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."claim_key",NEW."output_record_id",NEW."publish_id")); RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_tiktok_handoff_claims() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire25_tiktok_handoff_claims() TO service_role;
CREATE TRIGGER efficiency_6091_retire25_fence BEFORE INSERT OR UPDATE OF "claim_key","output_record_id","publish_id" ON public."tiktok_handoff_claims" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.retire25_tiktok_handoff_claims();
-- Explicit compact eligibility proof, exact source IDs only. Private helper called only by owner/service RPC.
CREATE FUNCTION efficiency_6091_shadow.retire25_assert_clear(p_id text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF (SELECT state FROM efficiency_6091_shadow.bootstrap_run WHERE singleton) IS DISTINCT FROM 'lexical_complete'
 OR (SELECT count(*) FROM efficiency_6091_shadow.bootstrap_scope WHERE exhausted)<>24
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.capture_gap)
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_capture_gap)
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_gap g WHERE NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_gap_resolution z WHERE z.scope=g.scope AND z.consumer_key=g.consumer_key))
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_positive WHERE file_id=p_id)
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.observed_reference WHERE file_id=p_id)
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_observed_reference WHERE file_id=p_id)
 OR EXISTS(SELECT 1 FROM public.media_assets WHERE google_drive_file_id=p_id)
 THEN RAISE EXCEPTION '6091 exact eligibility changed'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire25_assert_clear(text) FROM PUBLIC,anon,authenticated,service_role;
-- RPC restricted to the canonical trusted service role; never accepts any source outside the fixed 25.
-- The provider runner invokes claim, intent, verified result (or explicit restore); no new claims on ambiguous state.
CREATE FUNCTION public.efficiency_6091_retire25(p_id text,p_action text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c efficiency_6091_shadow.retire25%ROWTYPE; next_state text;
BEGIN
 IF current_setting('request.jwt.claims',true) IS NULL OR coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' THEN RAISE EXCEPTION '6091 service role required'; END IF;
 PERFORM set_config('lock_timeout','100ms',true);
 IF NOT pg_try_advisory_xact_lock(hashtextextended(p_id,6091)) THEN RAISE EXCEPTION '6091 source busy'; END IF;
 SELECT * INTO c FROM efficiency_6091_shadow.retire25 WHERE file_id=p_id FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION '6091 exact source not approved'; END IF;
 IF p_action='claim' AND c.state='ready' THEN
  PERFORM efficiency_6091_shadow.retire25_assert_clear(p_id); next_state:='claimed';
 ELSIF p_action='intent' AND c.state='claimed' THEN
  PERFORM efficiency_6091_shadow.retire25_assert_clear(p_id); next_state:='intent';
 ELSIF p_action='verified' AND c.state='intent' THEN
  PERFORM efficiency_6091_shadow.retire25_assert_clear(p_id); next_state:='trashed';
 ELSIF p_action='restored' AND c.state IN ('claimed','intent') THEN next_state:='restored';
 ELSIF p_action='ambiguous' AND c.state IN ('claimed','intent') THEN next_state:='ambiguous';
 ELSE RAISE EXCEPTION '6091 retirement transition denied'; END IF;
 UPDATE efficiency_6091_shadow.retire25 SET state=next_state,changed_at=clock_timestamp() WHERE file_id=p_id;
 RETURN jsonb_build_object('id',p_id,'state',next_state,'survivor',c.survivor_id,'bytes',c.size_bytes,'sha256',c.sha256);
END $fn$;
REVOKE ALL ON FUNCTION public.efficiency_6091_retire25(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.efficiency_6091_retire25(text,text) TO service_role;
COMMIT;
