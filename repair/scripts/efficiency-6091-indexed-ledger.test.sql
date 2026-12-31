-- Hermetic PostgreSQL fixture; no production credentials or connections.
\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
\ir ../sql/efficiency-6091-indexed-ledger-prototype.sql
BEGIN;
INSERT INTO efficiency_6091_prototype.source_identity(provider,file_id,provider_revision)
VALUES ('google_drive','candidate_000000000001','rev1'),('google_drive','candidate_000000000002','rev2'),
 ('google_drive','survivor_0000000000001','revS'),('google_drive','survivor_0000000000002','revT');
UPDATE efficiency_6091_prototype.source_identity SET sha256=repeat('e',64),size_bytes=10,disposable_verified=file_id LIKE 'candidate_%';
INSERT INTO efficiency_6091_prototype.approved_candidate(provider,file_id,survivor_file_id,manifest_digest,sha256,size_bytes,approved) VALUES
 ('google_drive','candidate_000000000001','survivor_0000000000001',repeat('d',64),repeat('e',64),10,true),
 ('google_drive','candidate_000000000002','survivor_0000000000002',repeat('d',64),repeat('e',64),10,true);
INSERT INTO efficiency_6091_prototype.scope_coverage(scope,generation,fence_epoch,complete,writer_coverage_verified)
SELECT x,1,17,true,true FROM unnest(ARRAY['content_items','factory_narration_render_4891','idea_batches','idea_candidates','media_assets','platform_output_hold_events','platform_outputs','production_request_outputs','production_requests','rendering_review_attempts','rendering_review_jobs','rendering_review_messages','rendering_review_plans','rendering_review_requirements','rendering_review_sessions','studio_4874_bryant_media_admissions','studio_idea_mode_audit','studio_media_transfer_queue','studio_media_transfer_targets','studio_render_claims_4403','studio_shared_render_qa_4403','studio_story_narration_claims','tiktok_handoff_claims','intake','external_inflight']) x;
DO $test$
BEGIN
 IF efficiency_6091_prototype.claim_retirement('candidate_000000000001','rev1','survivor_0000000000001','revS',17,'fence_0000000000000001',repeat('d',64)) THEN RAISE EXCEPTION 'missing scope cleared'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.read_exact_reference_counts('candidate_000000000001',17,'fence_0000000000000001')) THEN RAISE EXCEPTION 'unfenced read'; END IF;
END $test$;
INSERT INTO efficiency_6091_prototype.scope_coverage VALUES ('carousel_slides',1,17,true,true);
-- Actual writer transaction fixture: capture lives in the same write
-- transaction; failure rolls the canonical write back and positive evidence sticks.
CREATE TABLE canonical_idea_fixture(id text PRIMARY KEY,revision text NOT NULL,payload jsonb NOT NULL);
CREATE FUNCTION fixture_idea_capture() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM efficiency_6091_prototype.capture_candidate_references('idea_candidates',NEW.id,NEW.revision,jsonb_build_array(NEW.payload));
 RETURN NEW;
END; $$;
CREATE TRIGGER fixture_idea_capture AFTER INSERT OR UPDATE OF payload ON canonical_idea_fixture
 FOR EACH ROW EXECUTE FUNCTION fixture_idea_capture();
INSERT INTO canonical_idea_fixture VALUES ('idea1','revision1','{"media":"https://drive.google.com/file/d/candidate_000000000001/view"}');
DO $test$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE file_id='candidate_000000000001' AND consumer_id='idea1') THEN RAISE EXCEPTION 'canonical writer not captured'; END IF;
 BEGIN
  INSERT INTO canonical_idea_fixture VALUES ('rollback','revision1','{"media":"candidate_000000000002"}');
  RAISE EXCEPTION 'simulated writer rollback';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'simulated writer rollback' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE consumer_id='rollback') OR EXISTS(SELECT 1 FROM canonical_idea_fixture WHERE id='rollback') THEN RAISE EXCEPTION 'capture not transactional'; END IF;
 IF efficiency_6091_prototype.begin_provider_action('candidate_000000000002',17,'fence_0000000000000004',repeat('f',64)) THEN RAISE EXCEPTION 'unclaimed intent accepted'; END IF;
END $test$;
DO $test$
BEGIN
 IF efficiency_6091_prototype.claim_retirement('candidate_000000000001','rev1','survivor_0000000000001','revS',17,'fence_0000000000000001',repeat('d',64)) THEN RAISE EXCEPTION 'live consumer cleared'; END IF;
END $test$;
DELETE FROM canonical_idea_fixture WHERE id='idea1';
DELETE FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id='candidate_000000000001' AND scope='idea_candidates' AND consumer_id='idea1' AND consumer_revision='revision1';
DO $test$
BEGIN
 IF efficiency_6091_prototype.claim_retirement('candidate_000000000001','bad_revision','survivor_0000000000001','revS',17,'fence_0000000000000001',repeat('d',64)) THEN RAISE EXCEPTION 'bad revision cleared'; END IF;
 IF efficiency_6091_prototype.claim_retirement('candidate_000000000001','rev1','survivor_0000000000001','revS',17,'fence_0000000000000001',repeat('0',64)) THEN RAISE EXCEPTION 'wrong manifest cleared'; END IF;
 IF NOT efficiency_6091_prototype.claim_retirement('candidate_000000000001','rev1','survivor_0000000000001','revS',17,'fence_0000000000000001',repeat('d',64)) THEN RAISE EXCEPTION 'valid isolated claim refused'; END IF;
 IF efficiency_6091_prototype.claim_retirement('candidate_000000000001','rev1','survivor_0000000000001','revS',17,'fence_0000000000000002',repeat('d',64)) THEN RAISE EXCEPTION 'duplicate ownership'; END IF;
 IF efficiency_6091_prototype.claim_retirement('survivor_0000000000001','revS','survivor_0000000000002','revT',17,'fence_0000000000000003',repeat('d',64)) THEN RAISE EXCEPTION 'active survivor retirement'; END IF;
 IF (SELECT count(*) FROM efficiency_6091_prototype.read_exact_reference_counts('candidate_000000000001',17,'fence_0000000000000001') WHERE reference_count=0 AND coverage_complete)<>26 THEN RAISE EXCEPTION 'missing exact proof'; END IF;
 BEGIN
  PERFORM efficiency_6091_prototype.register_reference('candidate_000000000001','carousel_slides','late','revision2');
  RAISE EXCEPTION 'unexpected late acquisition';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'source acquisition fenced or unknown' THEN RAISE; END IF;
 END;
 BEGIN
  INSERT INTO canonical_idea_fixture VALUES ('late','revision2','{"media":"candidate_000000000001"}');
  RAISE EXCEPTION 'unexpected canonical write while fenced';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'source acquisition fenced or unknown' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM canonical_idea_fixture WHERE id='late') THEN RAISE EXCEPTION 'canonical write bypassed fence'; END IF;
 IF NOT efficiency_6091_prototype.begin_provider_action('candidate_000000000001',17,'fence_0000000000000001',repeat('f',64)) THEN RAISE EXCEPTION 'valid intent rejected'; END IF;
 IF efficiency_6091_prototype.begin_provider_action('candidate_000000000001',17,'fence_0000000000000001',repeat('9',64)) THEN RAISE EXCEPTION 'duplicate provider intent accepted'; END IF;
 IF efficiency_6091_prototype.record_result('candidate_000000000001',17,'fence_0000000000000001',repeat('a',64),true,false,true)<>'ambiguous' THEN RAISE EXCEPTION 'ambiguous result accepted'; END IF;
 IF (SELECT state FROM efficiency_6091_prototype.source_identity WHERE file_id='candidate_000000000001')<>'fenced' THEN RAISE EXCEPTION 'ambiguous fence released'; END IF;
 BEGIN
  PERFORM efficiency_6091_prototype.record_result('candidate_000000000001',17,'fence_0000000000000001',repeat('b',64),true,true,true);
  RAISE EXCEPTION 'unexpected replay';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'receipt already recorded; reconcile independently' THEN RAISE; END IF;
 END;
 IF NOT efficiency_6091_prototype.claim_retirement('candidate_000000000002','rev2','survivor_0000000000002','revT',17,'fence_0000000000000004',repeat('d',64)) THEN RAISE EXCEPTION 'valid second claim refused'; END IF;
 IF NOT efficiency_6091_prototype.begin_provider_action('candidate_000000000002',17,'fence_0000000000000004',repeat('f',64)) THEN RAISE EXCEPTION 'second intent absent'; END IF;
 IF efficiency_6091_prototype.record_result('candidate_000000000002',17,'fence_0000000000000004',repeat('c',64),true,true,true)<>'completed' THEN RAISE EXCEPTION 'valid isolated receipt refused'; END IF;
 IF (SELECT state FROM efficiency_6091_prototype.source_identity WHERE file_id='candidate_000000000002')<>'retired' THEN RAISE EXCEPTION 'retired state missing'; END IF;
 IF has_schema_privilege('anon','efficiency_6091_prototype','USAGE') OR has_function_privilege('authenticated','efficiency_6091_prototype.claim_retirement(text,text,text,text,bigint,text,text)','EXECUTE') THEN RAISE EXCEPTION 'unexpected access'; END IF;
END $test$;
-- Demonstrate the B-tree prefix plan on a populated isolated fixture; no
-- EXPLAIN ANALYZE on production, no planner coercion.
INSERT INTO efficiency_6091_prototype.source_identity(provider,file_id,provider_revision)
 SELECT 'google_drive','fixture_source_'||lpad(n::text,9,'0'),'rev' FROM generate_series(1,4000) n;
INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 SELECT 'google_drive','fixture_source_'||lpad(n::text,9,'0'),'platform_outputs','output'||n,'rev' FROM generate_series(1,4000) n;
ANALYZE efficiency_6091_prototype.consumer_reference;
DO $test$
DECLARE p text;
BEGIN
 EXECUTE 'EXPLAIN (FORMAT JSON) SELECT count(*) FROM efficiency_6091_prototype.consumer_reference WHERE provider=''google_drive'' AND file_id=''candidate_000000000001'' AND scope=''platform_outputs''' INTO p;
 IF position('consumer_reference_pkey' in p)=0 THEN RAISE EXCEPTION 'exact point lookup index not used'; END IF;
END $test$;
ROLLBACK;
SELECT 'EFFICIENCY_6091_FIXTURE_PASS' AS receipt;
