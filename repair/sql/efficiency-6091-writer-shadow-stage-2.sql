-- #6091 production shadow stage 2: 6 exact writer relations; no historical reads or retirement.
BEGIN;
SET LOCAL lock_timeout='100ms';
SET LOCAL statement_timeout='3s';
-- #6091 positive-only writer capture: fixed candidate set, no retirement authority.
DO $check$
BEGIN
 IF to_regclass('efficiency_6091_shadow.candidate_only') IS NULL OR
 (SELECT count(*) FROM efficiency_6091_shadow.candidate_only)<>29 OR
 (SELECT count(*) FROM efficiency_6091_shadow.candidate_only WHERE file_id IN ('1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ','1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-','1q92eTd9b9_eiickEJgsArjmiPE98cUYn','1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB','1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe','1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2','1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL','1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F','19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk','1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go','1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD','15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B','1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7','1BveoHphClxPivwhG9Gom4p5oK4WpDlGs','1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5','1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h','1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J','1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO','1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt','1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP','1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg','1tizhzQnWoJqjYEXPgHYW_txwN2foAc56','1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV','1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d','1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8','1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku'))<>29 OR
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='service_role' AND rolbypassrls)
 OR has_schema_privilege('anon','efficiency_6091_shadow','USAGE')
 OR has_schema_privilege('authenticated','efficiency_6091_shadow','USAGE')
 THEN RAISE EXCEPTION '6091 shadow canary authority drift'; END IF;
END $check$;
CREATE TABLE efficiency_6091_shadow.writer_observed_reference(
 scope text NOT NULL CHECK(scope IN ('carousel_slides','content_items','factory_narration_render_4891','idea_batches','idea_candidates','platform_output_hold_events','platform_outputs','production_request_outputs','production_requests','rendering_review_attempts','rendering_review_jobs','rendering_review_messages','rendering_review_plans','rendering_review_requirements','rendering_review_sessions','studio_4874_bryant_media_admissions','studio_idea_mode_audit','studio_media_transfer_queue','studio_media_transfer_targets','studio_render_claims_4403','studio_shared_render_qa_4403','studio_story_narration_claims','tiktok_handoff_claims')),
 file_id text NOT NULL REFERENCES efficiency_6091_shadow.candidate_only(file_id),
 consumer_key text NOT NULL CHECK(octet_length(consumer_key)<=1024),
 first_observed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(scope,file_id,consumer_key)
);
CREATE TABLE efficiency_6091_shadow.writer_capture_gap(
 scope text NOT NULL CHECK(scope IN ('carousel_slides','content_items','factory_narration_render_4891','idea_batches','idea_candidates','platform_output_hold_events','platform_outputs','production_request_outputs','production_requests','rendering_review_attempts','rendering_review_jobs','rendering_review_messages','rendering_review_plans','rendering_review_requirements','rendering_review_sessions','studio_4874_bryant_media_admissions','studio_idea_mode_audit','studio_media_transfer_queue','studio_media_transfer_targets','studio_render_claims_4403','studio_shared_render_qa_4403','studio_story_narration_claims','tiktok_handoff_claims')),
 consumer_key text NOT NULL CHECK(octet_length(consumer_key)<=1024),
 first_observed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 reason text NOT NULL CHECK(reason IN ('oversize_projection','oversize_key','capture_error')),
 PRIMARY KEY(scope,consumer_key)
);
ALTER TABLE efficiency_6091_shadow.writer_observed_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_shadow.writer_capture_gap ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_shadow.writer_observed_reference,efficiency_6091_shadow.writer_capture_gap FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON efficiency_6091_shadow.writer_observed_reference,efficiency_6091_shadow.writer_capture_gap TO service_role;
CREATE FUNCTION efficiency_6091_shadow.record_writer_evidence(p_scope text,p_key text,p_projection text,p_gap text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $capture$
DECLARE previous_lock_timeout text; k text:=p_key; gap text:=p_gap;
BEGIN
 IF p_scope NOT IN ('carousel_slides','content_items','factory_narration_render_4891','idea_batches','idea_candidates','platform_output_hold_events','platform_outputs','production_request_outputs','production_requests','rendering_review_attempts','rendering_review_jobs','rendering_review_messages','rendering_review_plans','rendering_review_requirements','rendering_review_sessions','studio_4874_bryant_media_admissions','studio_idea_mode_audit','studio_media_transfer_queue','studio_media_transfer_targets','studio_render_claims_4403','studio_shared_render_qa_4403','studio_story_narration_claims','tiktok_handoff_claims') OR k IS NULL THEN RETURN; END IF;
 IF octet_length(k)>1024 THEN
  k:='oversize-sha256:'||encode(sha256(convert_to(k,'UTF8')),'hex'); gap:='oversize_key';
 END IF;
 IF octet_length(p_projection)>262144 THEN gap:='oversize_projection'; END IF;
 IF gap IS NULL AND (p_projection IS NULL OR p_projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku') THEN RETURN; END IF;
 BEGIN
  previous_lock_timeout:=current_setting('lock_timeout');
  PERFORM set_config('lock_timeout','100ms',true);
  IF gap IS NOT NULL THEN
   INSERT INTO efficiency_6091_shadow.writer_capture_gap(scope,consumer_key,reason) VALUES(p_scope,k,gap) ON CONFLICT DO NOTHING;
  ELSE
   INSERT INTO efficiency_6091_shadow.writer_observed_reference(scope,file_id,consumer_key)
    SELECT p_scope,file_id,k FROM efficiency_6091_shadow.candidate_only WHERE position(file_id IN p_projection)>0 ORDER BY file_id ON CONFLICT DO NOTHING;
  END IF;
  PERFORM set_config('lock_timeout',previous_lock_timeout,true);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   previous_lock_timeout:=current_setting('lock_timeout');
   PERFORM set_config('lock_timeout','100ms',true);
   INSERT INTO efficiency_6091_shadow.writer_capture_gap(scope,consumer_key,reason) VALUES(p_scope,k,'capture_error') ON CONFLICT DO NOTHING;
   PERFORM set_config('lock_timeout',previous_lock_timeout,true);
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
END $capture$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.record_writer_evidence(text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.record_writer_evidence(text,text,text,text) TO service_role;

-- Exact typed projection and primary-key guard for carousel_slides.
DO $guard$
BEGIN
 IF to_regclass('public."carousel_slides"') IS NULL OR has_table_privilege('anon','public."carousel_slides"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."carousel_slides"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."carousel_slides"','INSERT') AND has_table_privilege('service_role','public."carousel_slides"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 carousel_slides writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."carousel_slides"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='ig_child_container_id' AND atttypid='text'::regtype) OR
   (attname='voiceover' AND atttypid='jsonb'::regtype) OR
   (attname='creative_directives' AND atttypid='jsonb'::regtype) OR
   (attname='fields' AND atttypid='jsonb'::regtype)))<>6
 THEN RAISE EXCEPTION '6091 carousel_slides projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."carousel_slides"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 carousel_slides primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_carousel_slides() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."carousel_slides"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."ig_child_container_id" IS NOT DISTINCT FROM OLD."ig_child_container_id"
  AND NEW."voiceover" IS NOT DISTINCT FROM OLD."voiceover"
  AND NEW."creative_directives" IS NOT DISTINCT FROM OLD."creative_directives"
  AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."ig_child_container_id"),0)::bigint+coalesce(pg_column_size(NEW."voiceover"),0)::bigint+coalesce(pg_column_size(NEW."creative_directives"),0)::bigint+coalesce(pg_column_size(NEW."fields"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('carousel_slides',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."ig_child_container_id",NEW."voiceover",NEW."creative_directives",NEW."fields");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('carousel_slides',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('carousel_slides',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('carousel_slides',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_carousel_slides() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_carousel_slides() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","ig_child_container_id","voiceover","creative_directives","fields"
ON public."carousel_slides" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_carousel_slides();


-- Exact typed projection and primary-key guard for content_items.
DO $guard$
BEGIN
 IF to_regclass('public."content_items"') IS NULL OR has_table_privilege('anon','public."content_items"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."content_items"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."content_items"','INSERT') AND has_table_privilege('service_role','public."content_items"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 content_items writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."content_items"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='content_profile_id' AND atttypid='uuid'::regtype) OR
   (attname='production_request_id' AND atttypid='uuid'::regtype) OR
   (attname='preferred_music_asset_id' AND atttypid='uuid'::regtype) OR
   (attname='content_title' AND atttypid='text'::regtype) OR
   (attname='content_status' AND atttypid='text'::regtype) OR
   (attname='primary_location' AND atttypid='text'::regtype) OR
   (attname='voiceover_status' AND atttypid='text'::regtype) OR
   (attname='thumbnail_url' AND atttypid='text'::regtype) OR
   (attname='extras' AND atttypid='jsonb'::regtype)))<>11
 THEN RAISE EXCEPTION '6091 content_items projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."content_items"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 content_items primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_content_items() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."content_items"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id"
  AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id"
  AND NEW."preferred_music_asset_id" IS NOT DISTINCT FROM OLD."preferred_music_asset_id"
  AND NEW."content_title" IS NOT DISTINCT FROM OLD."content_title"
  AND NEW."content_status" IS NOT DISTINCT FROM OLD."content_status"
  AND NEW."primary_location" IS NOT DISTINCT FROM OLD."primary_location"
  AND NEW."voiceover_status" IS NOT DISTINCT FROM OLD."voiceover_status"
  AND NEW."thumbnail_url" IS NOT DISTINCT FROM OLD."thumbnail_url"
  AND NEW."extras" IS NOT DISTINCT FROM OLD."extras" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."content_profile_id"),0)::bigint+coalesce(pg_column_size(NEW."production_request_id"),0)::bigint+coalesce(pg_column_size(NEW."preferred_music_asset_id"),0)::bigint+coalesce(pg_column_size(NEW."content_title"),0)::bigint+coalesce(pg_column_size(NEW."content_status"),0)::bigint+coalesce(pg_column_size(NEW."primary_location"),0)::bigint+coalesce(pg_column_size(NEW."voiceover_status"),0)::bigint+coalesce(pg_column_size(NEW."thumbnail_url"),0)::bigint+coalesce(pg_column_size(NEW."extras"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('content_items',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_profile_id",NEW."production_request_id",NEW."preferred_music_asset_id",NEW."content_title",NEW."content_status",NEW."primary_location",NEW."voiceover_status",NEW."thumbnail_url",NEW."extras");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('content_items',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('content_items',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('content_items',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_content_items() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_content_items() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","content_profile_id","production_request_id","preferred_music_asset_id","content_title","content_status","primary_location","voiceover_status","thumbnail_url","extras"
ON public."content_items" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_content_items();


-- Exact typed projection and primary-key guard for factory_narration_render_4891.
DO $guard$
BEGIN
 IF to_regclass('public."factory_narration_render_4891"') IS NULL OR has_table_privilege('anon','public."factory_narration_render_4891"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."factory_narration_render_4891"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."factory_narration_render_4891"','INSERT') AND has_table_privilege('service_role','public."factory_narration_render_4891"','UPDATE')) IS DISTINCT FROM false)
 THEN RAISE EXCEPTION '6091 factory_narration_render_4891 writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."factory_narration_render_4891"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='revision_id' AND atttypid='uuid'::regtype) OR
   (attname='audio_claim_id' AND atttypid='uuid'::regtype) OR
   (attname='source_sha256' AND atttypid='text'::regtype) OR
   (attname='render_props_sha256' AND atttypid='text'::regtype) OR
   (attname='payload' AND atttypid='jsonb'::regtype) OR
   (attname='media_contract' AND atttypid='jsonb'::regtype) OR
   (attname='state' AND atttypid='text'::regtype) OR
   (attname='binding' AND atttypid='jsonb'::regtype) OR
   (attname='reservation' AND atttypid='jsonb'::regtype) OR
   (attname='artifact' AND atttypid='jsonb'::regtype) OR
   (attname='technical_qa' AND atttypid='jsonb'::regtype) OR
   (attname='creative_qa' AND atttypid='jsonb'::regtype) OR
   (attname='job_id' AND atttypid='text'::regtype) OR
   (attname='drive_id' AND atttypid='text'::regtype) OR
   (attname='preview_key' AND atttypid='text'::regtype)))<>15
 THEN RAISE EXCEPTION '6091 factory_narration_render_4891 projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."factory_narration_render_4891"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['revision_id']::text[]
 THEN RAISE EXCEPTION '6091 factory_narration_render_4891 primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_factory_narration_render_4891() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."factory_narration_render_4891"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."revision_id" IS NOT DISTINCT FROM OLD."revision_id"
  AND NEW."audio_claim_id" IS NOT DISTINCT FROM OLD."audio_claim_id"
  AND NEW."source_sha256" IS NOT DISTINCT FROM OLD."source_sha256"
  AND NEW."render_props_sha256" IS NOT DISTINCT FROM OLD."render_props_sha256"
  AND NEW."payload" IS NOT DISTINCT FROM OLD."payload"
  AND NEW."media_contract" IS NOT DISTINCT FROM OLD."media_contract"
  AND NEW."state" IS NOT DISTINCT FROM OLD."state"
  AND NEW."binding" IS NOT DISTINCT FROM OLD."binding"
  AND NEW."reservation" IS NOT DISTINCT FROM OLD."reservation"
  AND NEW."artifact" IS NOT DISTINCT FROM OLD."artifact"
  AND NEW."technical_qa" IS NOT DISTINCT FROM OLD."technical_qa"
  AND NEW."creative_qa" IS NOT DISTINCT FROM OLD."creative_qa"
  AND NEW."job_id" IS NOT DISTINCT FROM OLD."job_id"
  AND NEW."drive_id" IS NOT DISTINCT FROM OLD."drive_id"
  AND NEW."preview_key" IS NOT DISTINCT FROM OLD."preview_key" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."revision_id"),0)::bigint+coalesce(pg_column_size(NEW."audio_claim_id"),0)::bigint+coalesce(pg_column_size(NEW."source_sha256"),0)::bigint+coalesce(pg_column_size(NEW."render_props_sha256"),0)::bigint+coalesce(pg_column_size(NEW."payload"),0)::bigint+coalesce(pg_column_size(NEW."media_contract"),0)::bigint+coalesce(pg_column_size(NEW."state"),0)::bigint+coalesce(pg_column_size(NEW."binding"),0)::bigint+coalesce(pg_column_size(NEW."reservation"),0)::bigint+coalesce(pg_column_size(NEW."artifact"),0)::bigint+coalesce(pg_column_size(NEW."technical_qa"),0)::bigint+coalesce(pg_column_size(NEW."creative_qa"),0)::bigint+coalesce(pg_column_size(NEW."job_id"),0)::bigint+coalesce(pg_column_size(NEW."drive_id"),0)::bigint+coalesce(pg_column_size(NEW."preview_key"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('factory_narration_render_4891',jsonb_build_array(NEW."revision_id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."revision_id",NEW."audio_claim_id",NEW."source_sha256",NEW."render_props_sha256",NEW."payload",NEW."media_contract",NEW."state",NEW."binding",NEW."reservation",NEW."artifact",NEW."technical_qa",NEW."creative_qa",NEW."job_id",NEW."drive_id",NEW."preview_key");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('factory_narration_render_4891',jsonb_build_array(NEW."revision_id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."revision_id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('factory_narration_render_4891',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('factory_narration_render_4891',jsonb_build_array(NEW."revision_id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_factory_narration_render_4891() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_factory_narration_render_4891() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "revision_id","audio_claim_id","source_sha256","render_props_sha256","payload","media_contract","state","binding","reservation","artifact","technical_qa","creative_qa","job_id","drive_id","preview_key"
ON public."factory_narration_render_4891" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_factory_narration_render_4891();


-- Exact typed projection and primary-key guard for idea_batches.
DO $guard$
BEGIN
 IF to_regclass('public."idea_batches"') IS NULL OR has_table_privilege('anon','public."idea_batches"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."idea_batches"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."idea_batches"','INSERT') AND has_table_privilege('service_role','public."idea_batches"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 idea_batches writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."idea_batches"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='batch_id' AND atttypid='text'::regtype) OR
   (attname='status' AND atttypid='text'::regtype) OR
   (attname='quality' AND atttypid='text'::regtype) OR
   (attname='content_profile_airtable_id' AND atttypid='text'::regtype) OR
   (attname='fields' AND atttypid='jsonb'::regtype)))<>7
 THEN RAISE EXCEPTION '6091 idea_batches projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."idea_batches"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 idea_batches primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_idea_batches() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."idea_batches"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."batch_id" IS NOT DISTINCT FROM OLD."batch_id"
  AND NEW."status" IS NOT DISTINCT FROM OLD."status"
  AND NEW."quality" IS NOT DISTINCT FROM OLD."quality"
  AND NEW."content_profile_airtable_id" IS NOT DISTINCT FROM OLD."content_profile_airtable_id"
  AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."batch_id"),0)::bigint+coalesce(pg_column_size(NEW."status"),0)::bigint+coalesce(pg_column_size(NEW."quality"),0)::bigint+coalesce(pg_column_size(NEW."content_profile_airtable_id"),0)::bigint+coalesce(pg_column_size(NEW."fields"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('idea_batches',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."batch_id",NEW."status",NEW."quality",NEW."content_profile_airtable_id",NEW."fields");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('idea_batches',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('idea_batches',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('idea_batches',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_idea_batches() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_idea_batches() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","batch_id","status","quality","content_profile_airtable_id","fields"
ON public."idea_batches" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_idea_batches();


-- Exact typed projection and primary-key guard for idea_candidates.
DO $guard$
BEGIN
 IF to_regclass('public."idea_candidates"') IS NULL OR has_table_privilege('anon','public."idea_candidates"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."idea_candidates"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."idea_candidates"','INSERT') AND has_table_privilege('service_role','public."idea_candidates"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 idea_candidates writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."idea_candidates"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='content_profile_id' AND atttypid='uuid'::regtype) OR
   (attname='candidate_title' AND atttypid='text'::regtype) OR
   (attname='idea_summary' AND atttypid='text'::regtype) OR
   (attname='status' AND atttypid='text'::regtype) OR
   (attname='payload' AND atttypid='jsonb'::regtype) OR
   (attname='production_mode' AND atttypid='text'::regtype) OR
   (attname='production_source' AND atttypid='text'::regtype)))<>9
 THEN RAISE EXCEPTION '6091 idea_candidates projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."idea_candidates"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 idea_candidates primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_idea_candidates() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."idea_candidates"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id"
  AND NEW."candidate_title" IS NOT DISTINCT FROM OLD."candidate_title"
  AND NEW."idea_summary" IS NOT DISTINCT FROM OLD."idea_summary"
  AND NEW."status" IS NOT DISTINCT FROM OLD."status"
  AND NEW."payload" IS NOT DISTINCT FROM OLD."payload"
  AND NEW."production_mode" IS NOT DISTINCT FROM OLD."production_mode"
  AND NEW."production_source" IS NOT DISTINCT FROM OLD."production_source" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."content_profile_id"),0)::bigint+coalesce(pg_column_size(NEW."candidate_title"),0)::bigint+coalesce(pg_column_size(NEW."idea_summary"),0)::bigint+coalesce(pg_column_size(NEW."status"),0)::bigint+coalesce(pg_column_size(NEW."payload"),0)::bigint+coalesce(pg_column_size(NEW."production_mode"),0)::bigint+coalesce(pg_column_size(NEW."production_source"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('idea_candidates',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_profile_id",NEW."candidate_title",NEW."idea_summary",NEW."status",NEW."payload",NEW."production_mode",NEW."production_source");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('idea_candidates',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('idea_candidates',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('idea_candidates',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_idea_candidates() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_idea_candidates() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","content_profile_id","candidate_title","idea_summary","status","payload","production_mode","production_source"
ON public."idea_candidates" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_idea_candidates();


-- Exact typed projection and primary-key guard for platform_output_hold_events.
DO $guard$
BEGIN
 IF to_regclass('public."platform_output_hold_events"') IS NULL OR has_table_privilege('anon','public."platform_output_hold_events"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."platform_output_hold_events"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."platform_output_hold_events"','INSERT') AND has_table_privilege('service_role','public."platform_output_hold_events"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 platform_output_hold_events writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."platform_output_hold_events"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='output_uuid' AND atttypid='uuid'::regtype) OR
   (attname='output_record_id' AND atttypid='text'::regtype) OR
   (attname='operation' AND atttypid='text'::regtype) OR
   (attname='reason' AND atttypid='text'::regtype) OR
   (attname='source' AND atttypid='text'::regtype) OR
   (attname='actor' AND atttypid='text'::regtype)))<>6
 THEN RAISE EXCEPTION '6091 platform_output_hold_events projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."platform_output_hold_events"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 platform_output_hold_events primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_platform_output_hold_events() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."platform_output_hold_events"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."output_uuid" IS NOT DISTINCT FROM OLD."output_uuid"
  AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id"
  AND NEW."operation" IS NOT DISTINCT FROM OLD."operation"
  AND NEW."reason" IS NOT DISTINCT FROM OLD."reason"
  AND NEW."source" IS NOT DISTINCT FROM OLD."source"
  AND NEW."actor" IS NOT DISTINCT FROM OLD."actor" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."output_uuid"),0)::bigint+coalesce(pg_column_size(NEW."output_record_id"),0)::bigint+coalesce(pg_column_size(NEW."operation"),0)::bigint+coalesce(pg_column_size(NEW."reason"),0)::bigint+coalesce(pg_column_size(NEW."source"),0)::bigint+coalesce(pg_column_size(NEW."actor"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('platform_output_hold_events',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."output_uuid",NEW."output_record_id",NEW."operation",NEW."reason",NEW."source",NEW."actor");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('platform_output_hold_events',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('platform_output_hold_events',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('platform_output_hold_events',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_platform_output_hold_events() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_platform_output_hold_events() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","output_uuid","output_record_id","operation","reason","source","actor"
ON public."platform_output_hold_events" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_platform_output_hold_events();

COMMIT;
