\set ON_ERROR_STOP on
-- Complete the media_assets fixture to the mapped production projection.
ALTER TABLE public.media_assets ADD COLUMN "airtable_record_id" text;
ALTER TABLE public.media_assets ADD COLUMN "asset_name" text;
ALTER TABLE public.media_assets ADD COLUMN "media_class" text;
ALTER TABLE public.media_assets ADD COLUMN "asset_role" text;
ALTER TABLE public.media_assets ADD COLUMN "asset_status" text;
ALTER TABLE public.media_assets ADD COLUMN "mime_type" text;
ALTER TABLE public.media_assets ADD COLUMN "file_extension" text;
\ir ../sql/efficiency-6091-bounded-historical-bootstrap.sql
BEGIN;
-- Fixture only: remove earlier deliberate oversized test inputs, not actual production data.
DELETE FROM public.media_assets WHERE id='00000000-0000-0000-0000-000000000006';
DELETE FROM public.platform_outputs WHERE id='00000000-0000-0000-9999-000000000002';
DELETE FROM efficiency_6091_shadow.capture_gap;
DELETE FROM efficiency_6091_shadow.writer_capture_gap;
SELECT efficiency_6091_shadow.bootstrap_start();
DO $test$
DECLARE p jsonb; seq integer:=0; plan text;
BEGIN
 -- Plan-only, synthetic fixture primary key; no live EXPLAIN ANALYZE.
 EXECUTE 'EXPLAIN (FORMAT JSON) SELECT id,selected_assets FROM public.platform_outputs WHERE id>''00000000-0000-0000-0000-000000000000''::uuid AND id<=''ffffffff-ffff-ffff-ffff-ffffffffffff''::uuid ORDER BY id LIMIT 500' INTO plan;
 IF position('Index' in plan)=0 THEN RAISE EXCEPTION 'keyset plan does not use index'; END IF;
 LOOP
  p:=efficiency_6091_shadow.bootstrap_step(seq);
  IF coalesce((p->>'batch')::int,0)>500 THEN RAISE EXCEPTION 'batch cap exceeded'; END IF;
  IF p->>'state'<>'active' THEN EXIT; END IF;
  seq:=(p->>'steps')::int;
  IF seq>50 THEN RAISE EXCEPTION 'fixture did not converge'; END IF;
 END LOOP;
 IF p->>'state'<>'lexical_complete' THEN RAISE EXCEPTION 'fixture incomplete: %',p; END IF;
 IF (SELECT count(*) FROM efficiency_6091_shadow.bootstrap_scope WHERE exhausted)<>24 THEN RAISE EXCEPTION 'missing scope'; END IF;
 IF (SELECT rows_examined FROM efficiency_6091_shadow.bootstrap_run)<1000 THEN RAISE EXCEPTION 'pagination not exercised'; END IF;
 IF (SELECT count(*) FROM efficiency_6091_shadow.bootstrap_positive)<23 THEN RAISE EXCEPTION 'missing historical positive'; END IF;
 BEGIN
  PERFORM efficiency_6091_shadow.bootstrap_step(0);
  RAISE EXCEPTION 'replay accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'6091 expected step mismatch; reconcile before any continuation' THEN RAISE; END IF;
 END;
 IF has_function_privilege('service_role','efficiency_6091_shadow.bootstrap_step(integer)','EXECUTE') THEN RAISE EXCEPTION 'bootstrap exposed to service role'; END IF;
 RAISE NOTICE 'EFFICIENCY_6091_BOOTSTRAP_FIXTURE %',p;
END $test$;
ROLLBACK;
BEGIN;
-- Existing intentional forward gap blocks kickoff before any historic read.
DO $gap$
DECLARE p jsonb;
BEGIN
 p:=efficiency_6091_shadow.bootstrap_start();
 IF p->>'state'<>'blocked_gap' OR (p->>'rows')::integer<>0 THEN RAISE EXCEPTION 'forward gap gate failed'; END IF;
END $gap$;
ROLLBACK;
SELECT 'EFFICIENCY_6091_BOOTSTRAP_FIXTURE_PASS';
