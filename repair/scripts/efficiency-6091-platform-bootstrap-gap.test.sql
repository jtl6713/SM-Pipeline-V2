\set ON_ERROR_STOP on
\ir ../sql/efficiency-6091-platform-bootstrap-gap.sql
BEGIN;
-- Hermetic fixture only: seed exact stopped checkpoint and bounded two-field row.
INSERT INTO public.platform_outputs(id,selected_assets,selected_assets_text) VALUES('19820ee7-50e1-4f70-ba41-8a8caf93db3c',jsonb_build_object('asset','1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ','data',repeat('a',140000)),repeat('b',140000));
DELETE FROM efficiency_6091_shadow.capture_gap;
DELETE FROM efficiency_6091_shadow.writer_capture_gap;
INSERT INTO efficiency_6091_shadow.bootstrap_run(singleton,state,steps,rows_examined) VALUES(true,'blocked_gap',168,81526);
UPDATE efficiency_6091_shadow.bootstrap_scope SET last_key=jsonb_build_object('id','19820ee7-50e1-4f70-ba41-8a8caf93db3c'),exhausted=false WHERE scope='platform_outputs';
INSERT INTO efficiency_6091_shadow.bootstrap_gap(scope,consumer_key,reason) VALUES('platform_outputs',jsonb_build_object('id','19820ee7-50e1-4f70-ba41-8a8caf93db3c')::text,'oversize_projection');
DO $test$
DECLARE p jsonb;
BEGIN
 BEGIN
  PERFORM efficiency_6091_shadow.resolve_platform_bootstrap_gap(167);
  RAISE EXCEPTION 'wrong sequence accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'6091 gap checkpoint changed' THEN RAISE; END IF;
 END;
 p:=efficiency_6091_shadow.resolve_platform_bootstrap_gap(168);
 IF p->>'state'<>'active' OR (p->>'steps')::int<>169 OR (p->>'rows')::int<>81527 OR (p->>'matched_candidates')::int<>1 THEN RAISE EXCEPTION 'gap resolution failed: %',p; END IF;
 IF NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_gap_resolution WHERE scope='platform_outputs') THEN RAISE EXCEPTION 'missing durable receipt'; END IF;
 BEGIN
  PERFORM efficiency_6091_shadow.resolve_platform_bootstrap_gap(168);
  RAISE EXCEPTION 'replay accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'6091 gap checkpoint changed' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'EFFICIENCY_6091_EXACT_GAP_FIXTURE_PASS %',p;
END $test$;
ROLLBACK;
