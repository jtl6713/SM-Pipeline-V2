-- #6091 production shadow stage 4: 6 exact writer relations; no historical reads or retirement.
BEGIN;
SET LOCAL lock_timeout='100ms';
SET LOCAL statement_timeout='3s';

-- Exact typed projection and primary-key guard for rendering_review_plans.
DO $guard$
BEGIN
 IF to_regclass('public."rendering_review_plans"') IS NULL OR has_table_privilege('anon','public."rendering_review_plans"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."rendering_review_plans"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."rendering_review_plans"','INSERT') AND has_table_privilege('service_role','public."rendering_review_plans"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 rendering_review_plans writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."rendering_review_plans"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='fields' AND atttypid='jsonb'::regtype)))<>2
 THEN RAISE EXCEPTION '6091 rendering_review_plans projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."rendering_review_plans"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 rendering_review_plans primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_rendering_review_plans() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."rendering_review_plans"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."fields"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_plans',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."airtable_record_id",NEW."fields");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_plans',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_plans',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_plans',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_rendering_review_plans() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_rendering_review_plans() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","fields"
ON public."rendering_review_plans" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_rendering_review_plans();


-- Exact typed projection and primary-key guard for rendering_review_requirements.
DO $guard$
BEGIN
 IF to_regclass('public."rendering_review_requirements"') IS NULL OR has_table_privilege('anon','public."rendering_review_requirements"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."rendering_review_requirements"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."rendering_review_requirements"','INSERT') AND has_table_privilege('service_role','public."rendering_review_requirements"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 rendering_review_requirements writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."rendering_review_requirements"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='fields' AND atttypid='jsonb'::regtype)))<>2
 THEN RAISE EXCEPTION '6091 rendering_review_requirements projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."rendering_review_requirements"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 rendering_review_requirements primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_rendering_review_requirements() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."rendering_review_requirements"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."fields"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_requirements',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."airtable_record_id",NEW."fields");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_requirements',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_requirements',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_requirements',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_rendering_review_requirements() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_rendering_review_requirements() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","fields"
ON public."rendering_review_requirements" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_rendering_review_requirements();


-- Exact typed projection and primary-key guard for rendering_review_sessions.
DO $guard$
BEGIN
 IF to_regclass('public."rendering_review_sessions"') IS NULL OR has_table_privilege('anon','public."rendering_review_sessions"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."rendering_review_sessions"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."rendering_review_sessions"','INSERT') AND has_table_privilege('service_role','public."rendering_review_sessions"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 rendering_review_sessions writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."rendering_review_sessions"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='fields' AND atttypid='jsonb'::regtype)))<>2
 THEN RAISE EXCEPTION '6091 rendering_review_sessions projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."rendering_review_sessions"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 rendering_review_sessions primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_rendering_review_sessions() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."rendering_review_sessions"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."fields"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_sessions',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."airtable_record_id",NEW."fields");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_sessions',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_sessions',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('rendering_review_sessions',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_rendering_review_sessions() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_rendering_review_sessions() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","fields"
ON public."rendering_review_sessions" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_rendering_review_sessions();


-- Exact typed projection and primary-key guard for studio_4874_bryant_media_admissions.
DO $guard$
BEGIN
 IF to_regclass('public."studio_4874_bryant_media_admissions"') IS NULL OR has_table_privilege('anon','public."studio_4874_bryant_media_admissions"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."studio_4874_bryant_media_admissions"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."studio_4874_bryant_media_admissions"','INSERT') AND has_table_privilege('service_role','public."studio_4874_bryant_media_admissions"','UPDATE')) IS DISTINCT FROM false)
 THEN RAISE EXCEPTION '6091 studio_4874_bryant_media_admissions writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."studio_4874_bryant_media_admissions"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='phase' AND atttypid='text'::regtype) OR
   (attname='transfer_id' AND atttypid='uuid'::regtype)))<>2
 THEN RAISE EXCEPTION '6091 studio_4874_bryant_media_admissions projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."studio_4874_bryant_media_admissions"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['phase']::text[]
 THEN RAISE EXCEPTION '6091 studio_4874_bryant_media_admissions primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_studio_4874_bryant_media_admissions() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."studio_4874_bryant_media_admissions"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."phase" IS NOT DISTINCT FROM OLD."phase"
  AND NEW."transfer_id" IS NOT DISTINCT FROM OLD."transfer_id" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."phase"),0)::bigint+coalesce(pg_column_size(NEW."transfer_id"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_4874_bryant_media_admissions',jsonb_build_array(NEW."phase")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."phase",NEW."transfer_id");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_4874_bryant_media_admissions',jsonb_build_array(NEW."phase")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."phase")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('studio_4874_bryant_media_admissions',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_4874_bryant_media_admissions',jsonb_build_array(NEW."phase")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_studio_4874_bryant_media_admissions() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_studio_4874_bryant_media_admissions() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "phase","transfer_id"
ON public."studio_4874_bryant_media_admissions" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_studio_4874_bryant_media_admissions();


-- Exact typed projection and primary-key guard for studio_idea_mode_audit.
DO $guard$
BEGIN
 IF to_regclass('public."studio_idea_mode_audit"') IS NULL OR has_table_privilege('anon','public."studio_idea_mode_audit"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."studio_idea_mode_audit"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."studio_idea_mode_audit"','INSERT') AND has_table_privilege('service_role','public."studio_idea_mode_audit"','UPDATE')) IS DISTINCT FROM false)
 THEN RAISE EXCEPTION '6091 studio_idea_mode_audit writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."studio_idea_mode_audit"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='idea_id' AND atttypid='uuid'::regtype) OR
   (attname='idea_record_id' AND atttypid='text'::regtype) OR
   (attname='profile_id' AND atttypid='uuid'::regtype) OR
   (attname='actor_record_id' AND atttypid='text'::regtype) OR
   (attname='previous_mode' AND atttypid='text'::regtype) OR
   (attname='next_mode' AND atttypid='text'::regtype)))<>7
 THEN RAISE EXCEPTION '6091 studio_idea_mode_audit projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."studio_idea_mode_audit"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 studio_idea_mode_audit primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_studio_idea_mode_audit() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."studio_idea_mode_audit"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."idea_id" IS NOT DISTINCT FROM OLD."idea_id"
  AND NEW."idea_record_id" IS NOT DISTINCT FROM OLD."idea_record_id"
  AND NEW."profile_id" IS NOT DISTINCT FROM OLD."profile_id"
  AND NEW."actor_record_id" IS NOT DISTINCT FROM OLD."actor_record_id"
  AND NEW."previous_mode" IS NOT DISTINCT FROM OLD."previous_mode"
  AND NEW."next_mode" IS NOT DISTINCT FROM OLD."next_mode" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."idea_id"),0)::bigint+coalesce(pg_column_size(NEW."idea_record_id"),0)::bigint+coalesce(pg_column_size(NEW."profile_id"),0)::bigint+coalesce(pg_column_size(NEW."actor_record_id"),0)::bigint+coalesce(pg_column_size(NEW."previous_mode"),0)::bigint+coalesce(pg_column_size(NEW."next_mode"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_idea_mode_audit',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."idea_id",NEW."idea_record_id",NEW."profile_id",NEW."actor_record_id",NEW."previous_mode",NEW."next_mode");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_idea_mode_audit',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('studio_idea_mode_audit',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_idea_mode_audit',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_studio_idea_mode_audit() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_studio_idea_mode_audit() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","idea_id","idea_record_id","profile_id","actor_record_id","previous_mode","next_mode"
ON public."studio_idea_mode_audit" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_studio_idea_mode_audit();


-- Exact typed projection and primary-key guard for studio_media_transfer_queue.
DO $guard$
BEGIN
 IF to_regclass('public."studio_media_transfer_queue"') IS NULL OR has_table_privilege('anon','public."studio_media_transfer_queue"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."studio_media_transfer_queue"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."studio_media_transfer_queue"','INSERT') AND has_table_privilege('service_role','public."studio_media_transfer_queue"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 studio_media_transfer_queue writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."studio_media_transfer_queue"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype) OR
   (attname='airtable_record_id' AND atttypid='text'::regtype) OR
   (attname='source_media_asset_id' AND atttypid='uuid'::regtype) OR
   (attname='generated_media_asset_id' AND atttypid='uuid'::regtype) OR
   (attname='status' AND atttypid='text'::regtype) OR
   (attname='error_message' AND atttypid='text'::regtype) OR
   (attname='preview_error' AND atttypid='text'::regtype) OR
   (attname='payload' AND atttypid='jsonb'::regtype)))<>8
 THEN RAISE EXCEPTION '6091 studio_media_transfer_queue projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."studio_media_transfer_queue"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['id']::text[]
 THEN RAISE EXCEPTION '6091 studio_media_transfer_queue primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_studio_media_transfer_queue() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."studio_media_transfer_queue"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id"
  AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id"
  AND NEW."source_media_asset_id" IS NOT DISTINCT FROM OLD."source_media_asset_id"
  AND NEW."generated_media_asset_id" IS NOT DISTINCT FROM OLD."generated_media_asset_id"
  AND NEW."status" IS NOT DISTINCT FROM OLD."status"
  AND NEW."error_message" IS NOT DISTINCT FROM OLD."error_message"
  AND NEW."preview_error" IS NOT DISTINCT FROM OLD."preview_error"
  AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."id"),0)::bigint+coalesce(pg_column_size(NEW."airtable_record_id"),0)::bigint+coalesce(pg_column_size(NEW."source_media_asset_id"),0)::bigint+coalesce(pg_column_size(NEW."generated_media_asset_id"),0)::bigint+coalesce(pg_column_size(NEW."status"),0)::bigint+coalesce(pg_column_size(NEW."error_message"),0)::bigint+coalesce(pg_column_size(NEW."preview_error"),0)::bigint+coalesce(pg_column_size(NEW."payload"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_media_transfer_queue',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."source_media_asset_id",NEW."generated_media_asset_id",NEW."status",NEW."error_message",NEW."preview_error",NEW."payload");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_media_transfer_queue',jsonb_build_array(NEW."id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('studio_media_transfer_queue',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_media_transfer_queue',jsonb_build_array(NEW."id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_studio_media_transfer_queue() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_studio_media_transfer_queue() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "id","airtable_record_id","source_media_asset_id","generated_media_asset_id","status","error_message","preview_error","payload"
ON public."studio_media_transfer_queue" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_studio_media_transfer_queue();

COMMIT;
