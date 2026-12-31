\set ON_ERROR_STOP on
-- Isolated fixture DB, run after the earlier role setup.
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE TABLE public.media_assets(id uuid PRIMARY KEY,google_drive_file_id text,google_drive_url text,metadata jsonb);
GRANT INSERT,UPDATE,SELECT ON public.media_assets TO service_role;
\ir ../sql/efficiency-6091-media-assets-shadow.sql
SET ROLE service_role;
INSERT INTO public.media_assets VALUES
 ('00000000-0000-0000-0000-000000000001','1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ',NULL,'{}'),
 ('00000000-0000-0000-0000-000000000002',NULL,'https://drive.google.com/file/d/1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-/view','{}'),
 ('00000000-0000-0000-0000-000000000003',NULL,NULL,'{"source":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'),
 ('00000000-0000-0000-0000-000000000004',NULL,NULL,'{"source":"unrelated"}');
UPDATE public.media_assets SET metadata=metadata WHERE id='00000000-0000-0000-0000-000000000001';
UPDATE public.media_assets SET metadata='{"source":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}' WHERE id='00000000-0000-0000-0000-000000000001';
BEGIN;
INSERT INTO public.media_assets VALUES ('00000000-0000-0000-0000-000000000005','1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ',NULL,'{}');
ROLLBACK;
-- Uncompressed projected text with random-like varying blocks; upper bound uses
-- logical size check for text and a fixture large metadata value.
INSERT INTO public.media_assets SELECT '00000000-0000-0000-0000-000000000006',NULL,NULL,jsonb_build_object('large',string_agg(md5(i::text),'')) FROM generate_series(1,20000) i;
RESET ROLE;
DO $test$
BEGIN
 IF (SELECT count(*) FROM efficiency_6091_shadow.candidate_only)<>29 THEN RAISE EXCEPTION 'candidate scope changed'; END IF;
 IF (SELECT count(*) FROM efficiency_6091_shadow.observed_reference)<>3 THEN RAISE EXCEPTION 'positive capture or rollback failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.capture_gap WHERE consumer_id='00000000-0000-0000-0000-000000000006' AND reason='oversize_projection') THEN RAISE EXCEPTION 'oversize guard failed'; END IF;
 IF has_schema_privilege('anon','efficiency_6091_shadow','USAGE') OR has_schema_privilege('authenticated','efficiency_6091_shadow','USAGE')
 OR has_table_privilege('service_role','efficiency_6091_shadow.observed_reference','UPDATE,DELETE') THEN RAISE EXCEPTION 'unexpected grant'; END IF;
END $test$;
-- Isolated no-match workload comparison; never an EXPLAIN ANALYZE on production.
CREATE TABLE public.media_assets_baseline (LIKE public.media_assets INCLUDING ALL);
DO $bench$
DECLARE started timestamptz; baseline_us numeric; shadow_us numeric;
BEGIN
 started:=clock_timestamp();
 INSERT INTO public.media_assets_baseline SELECT md5('benched-'||i)::uuid,NULL,NULL,jsonb_build_object('name','unrelated-'||i) FROM generate_series(1,1000) i;
 baseline_us:=extract(epoch FROM clock_timestamp()-started)*1000000;
 started:=clock_timestamp();
 INSERT INTO public.media_assets SELECT md5('benched-'||i)::uuid,NULL,NULL,jsonb_build_object('name','unrelated-'||i) FROM generate_series(1,1000) i;
 shadow_us:=extract(epoch FROM clock_timestamp()-started)*1000000;
 IF (SELECT count(*) FROM efficiency_6091_shadow.observed_reference)<>3 OR (SELECT count(*) FROM efficiency_6091_shadow.capture_gap)<>1 THEN RAISE EXCEPTION 'no-match write regression'; END IF;
 RAISE NOTICE 'EFFICIENCY_6091_SHADOW_BENCH rows=1000 baseline_us=% shadow_us=%',baseline_us,shadow_us;
END $bench$;
SELECT 'EFFICIENCY_6091_SHADOW_CANARY_FIXTURE_PASS';
