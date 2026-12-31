-- #6091 stage 1: production-safe, positive-only media_assets shadow capture.
-- This is not a retirement authority or historical coverage receipt.
-- Apply only after exact-head PR CI and merge, via governed migration.
BEGIN;
SET LOCAL lock_timeout='500ms';
SET LOCAL statement_timeout='3s';
DO $guard$
BEGIN
 IF to_regclass('public.media_assets') IS NULL OR
   has_table_privilege('anon','public.media_assets','INSERT,UPDATE') OR
   has_table_privilege('authenticated','public.media_assets','INSERT,UPDATE') OR
   NOT has_table_privilege('service_role','public.media_assets','INSERT') OR
   NOT has_table_privilege('service_role','public.media_assets','UPDATE') OR
   NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role' AND rolbypassrls)
 THEN RAISE EXCEPTION '6091 media_assets writer privilege drift'; END IF;
 IF (SELECT count(*) FROM pg_attribute WHERE attrelid='public.media_assets'::regclass
   AND NOT attisdropped AND ((attname='id' AND atttypid='uuid'::regtype)
    OR (attname IN ('google_drive_file_id','google_drive_url') AND atttypid='text'::regtype)
    OR (attname='metadata' AND atttypid='jsonb'::regtype)))<>4
 THEN RAISE EXCEPTION '6091 projection drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid
   AND a.attnum=c.conkey[1] WHERE c.conrelid='public.media_assets'::regclass
   AND c.contype='p' AND cardinality(c.conkey)=1 AND a.attname='id')
 THEN RAISE EXCEPTION '6091 primary-key drift'; END IF;
END $guard$;
CREATE SCHEMA efficiency_6091_shadow;
REVOKE ALL ON SCHEMA efficiency_6091_shadow FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA efficiency_6091_shadow TO service_role;
CREATE TABLE efficiency_6091_shadow.candidate_only (
 file_id text PRIMARY KEY
);
INSERT INTO efficiency_6091_shadow.candidate_only(file_id) VALUES
 ('1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ'),
 ('1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-'),
 ('1q92eTd9b9_eiickEJgsArjmiPE98cUYn'),
 ('1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB'),
 ('1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe'),
 ('1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2'),
 ('1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL'),
 ('1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F'),
 ('19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE'),
 ('18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk'),
 ('1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go'),
 ('1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD'),
 ('15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3'),
 ('1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9'),
 ('1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B'),
 ('1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7'),
 ('1BveoHphClxPivwhG9Gom4p5oK4WpDlGs'),
 ('1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5'),
 ('1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h'),
 ('1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J'),
 ('1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO'),
 ('1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt'),
 ('1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP'),
 ('1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg'),
 ('1tizhzQnWoJqjYEXPgHYW_txwN2foAc56'),
 ('1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV'),
 ('1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d'),
 ('1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8'),
 ('1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku');
CREATE TABLE efficiency_6091_shadow.observed_reference (
 file_id text NOT NULL REFERENCES efficiency_6091_shadow.candidate_only(file_id),
 consumer_id uuid NOT NULL,
 first_observed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(file_id,consumer_id)
);
-- Sticky observation; neither this table nor its absence establishes coverage.
CREATE TABLE efficiency_6091_shadow.capture_gap (
 consumer_id uuid PRIMARY KEY,
 first_observed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 reason text NOT NULL CHECK(reason IN ('oversize_projection','capture_error'))
);
ALTER TABLE efficiency_6091_shadow.candidate_only ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_shadow.observed_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_shadow.capture_gap ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA efficiency_6091_shadow FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON efficiency_6091_shadow.candidate_only TO service_role;
GRANT SELECT,INSERT ON efficiency_6091_shadow.observed_reference,efficiency_6091_shadow.capture_gap TO service_role;
CREATE FUNCTION efficiency_6091_shadow.capture_media_asset() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $capture$
DECLARE projection text; previous_lock_timeout text;
BEGIN
 IF TG_RELID <> 'public.media_assets'::regclass THEN RAISE EXCEPTION 'wrong shadow relation'; END IF;
 IF TG_OP='UPDATE' AND NEW.google_drive_file_id IS NOT DISTINCT FROM OLD.google_drive_file_id
   AND NEW.google_drive_url IS NOT DISTINCT FROM OLD.google_drive_url
   AND NEW.metadata IS NOT DISTINCT FROM OLD.metadata AND NEW.id IS NOT DISTINCT FROM OLD.id
 THEN RETURN NEW; END IF;
 -- A shadow failure must not interrupt an already-authorized producer write.
 -- Missing/failed shadow evidence can NEVER clear a retirement.
 IF pg_column_size(NEW.metadata)>262144 OR octet_length(coalesce(NEW.google_drive_url,''))>16384
   OR octet_length(coalesce(NEW.google_drive_file_id,''))>512 THEN
  BEGIN
   previous_lock_timeout:=current_setting('lock_timeout');
   PERFORM set_config('lock_timeout','100ms',true);
   INSERT INTO efficiency_6091_shadow.capture_gap(consumer_id,reason) VALUES(NEW.id,'oversize_projection') ON CONFLICT DO NOTHING;
   PERFORM set_config('lock_timeout',previous_lock_timeout,true);
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
 END IF;
 projection:=concat_ws(' ',NEW.google_drive_file_id,NEW.google_drive_url,NEW.metadata::text);
 IF octet_length(projection)>279040 THEN
  BEGIN
   previous_lock_timeout:=current_setting('lock_timeout');
   PERFORM set_config('lock_timeout','100ms',true);
   INSERT INTO efficiency_6091_shadow.capture_gap(consumer_id,reason) VALUES(NEW.id,'oversize_projection') ON CONFLICT DO NOTHING;
   PERFORM set_config('lock_timeout',previous_lock_timeout,true);
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
 END IF;
 -- Single literal alternation prefilter for this fixed 29-ID batch. No table reads on genuine nonmatches.
 IF projection !~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN RETURN NEW; END IF;
 BEGIN
  previous_lock_timeout:=current_setting('lock_timeout');
  PERFORM set_config('lock_timeout','100ms',true);
  INSERT INTO efficiency_6091_shadow.observed_reference(file_id,consumer_id)
   SELECT file_id,NEW.id FROM efficiency_6091_shadow.candidate_only
    WHERE position(file_id IN projection)>0 ORDER BY file_id ON CONFLICT DO NOTHING;
  PERFORM set_config('lock_timeout',previous_lock_timeout,true);
 EXCEPTION WHEN OTHERS THEN
  -- Subtransaction rolls back the attempted insert and local config change.
  BEGIN
   previous_lock_timeout:=current_setting('lock_timeout');
   PERFORM set_config('lock_timeout','100ms',true);
   INSERT INTO efficiency_6091_shadow.capture_gap(consumer_id,reason) VALUES(NEW.id,'capture_error') ON CONFLICT DO NOTHING;
   PERFORM set_config('lock_timeout',previous_lock_timeout,true);
  EXCEPTION WHEN OTHERS THEN NULL; END;
 END;
 RETURN NEW;
END $capture$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.capture_media_asset() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.capture_media_asset() TO service_role;
CREATE TRIGGER efficiency_6091_media_assets_shadow
AFTER INSERT OR UPDATE OF id,google_drive_file_id,google_drive_url,metadata ON public.media_assets
FOR EACH ROW EXECUTE FUNCTION efficiency_6091_shadow.capture_media_asset();
COMMIT;
