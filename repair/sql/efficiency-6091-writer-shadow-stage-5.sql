-- #6091 production shadow stage 5: 5 exact writer relations; no historical reads or retirement.
BEGIN;
SET LOCAL lock_timeout='100ms';
SET LOCAL statement_timeout='3s';

-- Exact typed projection and primary-key guard for studio_media_transfer_targets.
DO $guard$
BEGIN
 IF to_regclass('public."studio_media_transfer_targets"') IS NULL OR has_table_privilege('anon','public."studio_media_transfer_targets"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."studio_media_transfer_targets"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."studio_media_transfer_targets"','INSERT') AND has_table_privilege('service_role','public."studio_media_transfer_targets"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 studio_media_transfer_targets writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."studio_media_transfer_targets"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='transfer_id' AND atttypid='uuid'::regtype) OR
   (attname='production_request_output_id' AND atttypid='uuid'::regtype)))<>2
 THEN RAISE EXCEPTION '6091 studio_media_transfer_targets projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."studio_media_transfer_targets"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['transfer_id','production_request_output_id']::text[]
 THEN RAISE EXCEPTION '6091 studio_media_transfer_targets primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_studio_media_transfer_targets() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."studio_media_transfer_targets"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."transfer_id" IS NOT DISTINCT FROM OLD."transfer_id"
  AND NEW."production_request_output_id" IS NOT DISTINCT FROM OLD."production_request_output_id" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."transfer_id"),0)::bigint+coalesce(pg_column_size(NEW."production_request_output_id"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_media_transfer_targets',jsonb_build_array(NEW."transfer_id",NEW."production_request_output_id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."transfer_id",NEW."production_request_output_id");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_media_transfer_targets',jsonb_build_array(NEW."transfer_id",NEW."production_request_output_id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."transfer_id",NEW."production_request_output_id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('studio_media_transfer_targets',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_media_transfer_targets',jsonb_build_array(NEW."transfer_id",NEW."production_request_output_id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_studio_media_transfer_targets() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_studio_media_transfer_targets() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "transfer_id","production_request_output_id"
ON public."studio_media_transfer_targets" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_studio_media_transfer_targets();


-- Exact typed projection and primary-key guard for studio_render_claims_4403.
DO $guard$
BEGIN
 IF to_regclass('public."studio_render_claims_4403"') IS NULL OR has_table_privilege('anon','public."studio_render_claims_4403"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."studio_render_claims_4403"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."studio_render_claims_4403"','INSERT') AND has_table_privilege('service_role','public."studio_render_claims_4403"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 studio_render_claims_4403 writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."studio_render_claims_4403"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='claim_id' AND atttypid='uuid'::regtype) OR
   (attname='retry_of' AND atttypid='uuid'::regtype) OR
   (attname='output_id' AND atttypid='uuid'::regtype) OR
   (attname='group_key' AND atttypid='text'::regtype) OR
   (attname='source_snapshot' AND atttypid='jsonb'::regtype) OR
   (attname='payload' AND atttypid='jsonb'::regtype) OR
   (attname='state' AND atttypid='text'::regtype) OR
   (attname='job_id' AND atttypid='text'::regtype) OR
   (attname='status_url' AND atttypid='text'::regtype) OR
   (attname='render_url' AND atttypid='text'::regtype) OR
   (attname='terminal_proof' AND atttypid='jsonb'::regtype) OR
   (attname='artifact_reservation' AND atttypid='jsonb'::regtype) OR
   (attname='qa_receipt' AND atttypid='jsonb'::regtype)))<>13
 THEN RAISE EXCEPTION '6091 studio_render_claims_4403 projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."studio_render_claims_4403"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['claim_id']::text[]
 THEN RAISE EXCEPTION '6091 studio_render_claims_4403 primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_studio_render_claims_4403() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."studio_render_claims_4403"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."claim_id" IS NOT DISTINCT FROM OLD."claim_id"
  AND NEW."retry_of" IS NOT DISTINCT FROM OLD."retry_of"
  AND NEW."output_id" IS NOT DISTINCT FROM OLD."output_id"
  AND NEW."group_key" IS NOT DISTINCT FROM OLD."group_key"
  AND NEW."source_snapshot" IS NOT DISTINCT FROM OLD."source_snapshot"
  AND NEW."payload" IS NOT DISTINCT FROM OLD."payload"
  AND NEW."state" IS NOT DISTINCT FROM OLD."state"
  AND NEW."job_id" IS NOT DISTINCT FROM OLD."job_id"
  AND NEW."status_url" IS NOT DISTINCT FROM OLD."status_url"
  AND NEW."render_url" IS NOT DISTINCT FROM OLD."render_url"
  AND NEW."terminal_proof" IS NOT DISTINCT FROM OLD."terminal_proof"
  AND NEW."artifact_reservation" IS NOT DISTINCT FROM OLD."artifact_reservation"
  AND NEW."qa_receipt" IS NOT DISTINCT FROM OLD."qa_receipt" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."claim_id"),0)::bigint+coalesce(pg_column_size(NEW."retry_of"),0)::bigint+coalesce(pg_column_size(NEW."output_id"),0)::bigint+coalesce(pg_column_size(NEW."group_key"),0)::bigint+coalesce(pg_column_size(NEW."source_snapshot"),0)::bigint+coalesce(pg_column_size(NEW."payload"),0)::bigint+coalesce(pg_column_size(NEW."state"),0)::bigint+coalesce(pg_column_size(NEW."job_id"),0)::bigint+coalesce(pg_column_size(NEW."status_url"),0)::bigint+coalesce(pg_column_size(NEW."render_url"),0)::bigint+coalesce(pg_column_size(NEW."terminal_proof"),0)::bigint+coalesce(pg_column_size(NEW."artifact_reservation"),0)::bigint+coalesce(pg_column_size(NEW."qa_receipt"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_render_claims_4403',jsonb_build_array(NEW."claim_id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."claim_id",NEW."retry_of",NEW."output_id",NEW."group_key",NEW."source_snapshot",NEW."payload",NEW."state",NEW."job_id",NEW."status_url",NEW."render_url",NEW."terminal_proof",NEW."artifact_reservation",NEW."qa_receipt");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_render_claims_4403',jsonb_build_array(NEW."claim_id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."claim_id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('studio_render_claims_4403',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_render_claims_4403',jsonb_build_array(NEW."claim_id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_studio_render_claims_4403() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_studio_render_claims_4403() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "claim_id","retry_of","output_id","group_key","source_snapshot","payload","state","job_id","status_url","render_url","terminal_proof","artifact_reservation","qa_receipt"
ON public."studio_render_claims_4403" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_studio_render_claims_4403();


-- Exact typed projection and primary-key guard for studio_shared_render_qa_4403.
DO $guard$
BEGIN
 IF to_regclass('public."studio_shared_render_qa_4403"') IS NULL OR has_table_privilege('anon','public."studio_shared_render_qa_4403"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."studio_shared_render_qa_4403"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."studio_shared_render_qa_4403"','INSERT') AND has_table_privilege('service_role','public."studio_shared_render_qa_4403"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 studio_shared_render_qa_4403 writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."studio_shared_render_qa_4403"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='target_id' AND atttypid='uuid'::regtype) OR
   (attname='source_claim_id' AND atttypid='uuid'::regtype) OR
   (attname='source_id' AND atttypid='uuid'::regtype) OR
   (attname='target_snapshot' AND atttypid='jsonb'::regtype) OR
   (attname='qa_receipt' AND atttypid='jsonb'::regtype)))<>5
 THEN RAISE EXCEPTION '6091 studio_shared_render_qa_4403 projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."studio_shared_render_qa_4403"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['target_id','source_claim_id']::text[]
 THEN RAISE EXCEPTION '6091 studio_shared_render_qa_4403 primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_studio_shared_render_qa_4403() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."studio_shared_render_qa_4403"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."target_id" IS NOT DISTINCT FROM OLD."target_id"
  AND NEW."source_claim_id" IS NOT DISTINCT FROM OLD."source_claim_id"
  AND NEW."source_id" IS NOT DISTINCT FROM OLD."source_id"
  AND NEW."target_snapshot" IS NOT DISTINCT FROM OLD."target_snapshot"
  AND NEW."qa_receipt" IS NOT DISTINCT FROM OLD."qa_receipt" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."target_id"),0)::bigint+coalesce(pg_column_size(NEW."source_claim_id"),0)::bigint+coalesce(pg_column_size(NEW."source_id"),0)::bigint+coalesce(pg_column_size(NEW."target_snapshot"),0)::bigint+coalesce(pg_column_size(NEW."qa_receipt"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_shared_render_qa_4403',jsonb_build_array(NEW."target_id",NEW."source_claim_id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."target_id",NEW."source_claim_id",NEW."source_id",NEW."target_snapshot",NEW."qa_receipt");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_shared_render_qa_4403',jsonb_build_array(NEW."target_id",NEW."source_claim_id")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."target_id",NEW."source_claim_id")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('studio_shared_render_qa_4403',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_shared_render_qa_4403',jsonb_build_array(NEW."target_id",NEW."source_claim_id")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_studio_shared_render_qa_4403() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_studio_shared_render_qa_4403() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "target_id","source_claim_id","source_id","target_snapshot","qa_receipt"
ON public."studio_shared_render_qa_4403" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_studio_shared_render_qa_4403();


-- Exact typed projection and primary-key guard for studio_story_narration_claims.
DO $guard$
BEGIN
 IF to_regclass('public."studio_story_narration_claims"') IS NULL OR has_table_privilege('anon','public."studio_story_narration_claims"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."studio_story_narration_claims"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."studio_story_narration_claims"','INSERT') AND has_table_privilege('service_role','public."studio_story_narration_claims"','UPDATE')) IS DISTINCT FROM false)
 THEN RAISE EXCEPTION '6091 studio_story_narration_claims writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."studio_story_narration_claims"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='content_record_id' AND atttypid='text'::regtype) OR
   (attname='fingerprint' AND atttypid='text'::regtype) OR
   (attname='claim_token' AND atttypid='uuid'::regtype) OR
   (attname='output_record_id' AND atttypid='text'::regtype) OR
   (attname='profile_id' AND atttypid='uuid'::regtype) OR
   (attname='voice_id' AND atttypid='text'::regtype) OR
   (attname='script_sha256' AND atttypid='text'::regtype) OR
   (attname='state' AND atttypid='text'::regtype) OR
   (attname='provider_receipt' AND atttypid='jsonb'::regtype) OR
   (attname='normalized_sha256' AND atttypid='text'::regtype)))<>10
 THEN RAISE EXCEPTION '6091 studio_story_narration_claims projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."studio_story_narration_claims"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['content_record_id','fingerprint']::text[]
 THEN RAISE EXCEPTION '6091 studio_story_narration_claims primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_studio_story_narration_claims() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."studio_story_narration_claims"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."content_record_id" IS NOT DISTINCT FROM OLD."content_record_id"
  AND NEW."fingerprint" IS NOT DISTINCT FROM OLD."fingerprint"
  AND NEW."claim_token" IS NOT DISTINCT FROM OLD."claim_token"
  AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id"
  AND NEW."profile_id" IS NOT DISTINCT FROM OLD."profile_id"
  AND NEW."voice_id" IS NOT DISTINCT FROM OLD."voice_id"
  AND NEW."script_sha256" IS NOT DISTINCT FROM OLD."script_sha256"
  AND NEW."state" IS NOT DISTINCT FROM OLD."state"
  AND NEW."provider_receipt" IS NOT DISTINCT FROM OLD."provider_receipt"
  AND NEW."normalized_sha256" IS NOT DISTINCT FROM OLD."normalized_sha256" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."content_record_id"),0)::bigint+coalesce(pg_column_size(NEW."fingerprint"),0)::bigint+coalesce(pg_column_size(NEW."claim_token"),0)::bigint+coalesce(pg_column_size(NEW."output_record_id"),0)::bigint+coalesce(pg_column_size(NEW."profile_id"),0)::bigint+coalesce(pg_column_size(NEW."voice_id"),0)::bigint+coalesce(pg_column_size(NEW."script_sha256"),0)::bigint+coalesce(pg_column_size(NEW."state"),0)::bigint+coalesce(pg_column_size(NEW."provider_receipt"),0)::bigint+coalesce(pg_column_size(NEW."normalized_sha256"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_story_narration_claims',jsonb_build_array(NEW."content_record_id",NEW."fingerprint")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."content_record_id",NEW."fingerprint",NEW."claim_token",NEW."output_record_id",NEW."profile_id",NEW."voice_id",NEW."script_sha256",NEW."state",NEW."provider_receipt",NEW."normalized_sha256");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_story_narration_claims',jsonb_build_array(NEW."content_record_id",NEW."fingerprint")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."content_record_id",NEW."fingerprint")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('studio_story_narration_claims',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('studio_story_narration_claims',jsonb_build_array(NEW."content_record_id",NEW."fingerprint")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_studio_story_narration_claims() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_studio_story_narration_claims() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "content_record_id","fingerprint","claim_token","output_record_id","profile_id","voice_id","script_sha256","state","provider_receipt","normalized_sha256"
ON public."studio_story_narration_claims" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_studio_story_narration_claims();


-- Exact typed projection and primary-key guard for tiktok_handoff_claims.
DO $guard$
BEGIN
 IF to_regclass('public."tiktok_handoff_claims"') IS NULL OR has_table_privilege('anon','public."tiktok_handoff_claims"','INSERT,UPDATE')
 OR has_table_privilege('authenticated','public."tiktok_handoff_claims"','INSERT,UPDATE')
 OR ((has_table_privilege('service_role','public."tiktok_handoff_claims"','INSERT') AND has_table_privilege('service_role','public."tiktok_handoff_claims"','UPDATE')) IS DISTINCT FROM true)
 THEN RAISE EXCEPTION '6091 tiktok_handoff_claims writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid='public."tiktok_handoff_claims"'::regclass AND attnum>0 AND NOT attisdropped AND ((attname='claim_key' AND atttypid='text'::regtype) OR
   (attname='output_record_id' AND atttypid='text'::regtype) OR
   (attname='publish_id' AND atttypid='text'::regtype)))<>3
 THEN RAISE EXCEPTION '6091 tiktok_handoff_claims projection drift'; END IF;
 IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c WHERE c.conrelid='public."tiktok_handoff_claims"'::regclass AND c.contype='p') IS DISTINCT FROM ARRAY['claim_key']::text[]
 THEN RAISE EXCEPTION '6091 tiktok_handoff_claims primary-key drift'; END IF;
END $guard$;
CREATE FUNCTION efficiency_6091_shadow.capture_tiktok_handoff_claims() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $writer$
DECLARE projection text; consumer_key text;
BEGIN
 IF TG_RELID <> 'public."tiktok_handoff_claims"'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW."claim_key" IS NOT DISTINCT FROM OLD."claim_key"
  AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id"
  AND NEW."publish_id" IS NOT DISTINCT FROM OLD."publish_id" THEN RETURN NEW; END IF;
 BEGIN
  IF (coalesce(pg_column_size(NEW."claim_key"),0)::bigint+coalesce(pg_column_size(NEW."output_record_id"),0)::bigint+coalesce(pg_column_size(NEW."publish_id"),0)::bigint)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('tiktok_handoff_claims',jsonb_build_array(NEW."claim_key")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  projection:=concat_ws(' ',NEW."claim_key",NEW."output_record_id",NEW."publish_id");
  IF octet_length(projection)>262144 THEN
   PERFORM efficiency_6091_shadow.record_writer_evidence('tiktok_handoff_claims',jsonb_build_array(NEW."claim_key")::text,NULL,'oversize_projection'); RETURN NEW;
  END IF;
  IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
  consumer_key:=jsonb_build_array(NEW."claim_key")::text;
  PERFORM efficiency_6091_shadow.record_writer_evidence('tiktok_handoff_claims',consumer_key,projection,NULL);
 EXCEPTION WHEN OTHERS THEN
  BEGIN
   PERFORM efficiency_6091_shadow.record_writer_evidence('tiktok_handoff_claims',jsonb_build_array(NEW."claim_key")::text,NULL,'capture_error');
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $writer$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_tiktok_handoff_claims() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_tiktok_handoff_claims() TO service_role;
CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF "claim_key","output_record_id","publish_id"
ON public."tiktok_handoff_claims" FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_tiktok_handoff_claims();

COMMIT;
