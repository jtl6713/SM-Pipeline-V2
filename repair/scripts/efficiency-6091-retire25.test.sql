\set ON_ERROR_STOP on
\ir ../sql/efficiency-6091-retire25.sql
BEGIN;
DELETE FROM efficiency_6091_shadow.capture_gap;
DELETE FROM efficiency_6091_shadow.writer_capture_gap;
DELETE FROM efficiency_6091_shadow.observed_reference;
DELETE FROM efficiency_6091_shadow.writer_observed_reference;
INSERT INTO efficiency_6091_shadow.bootstrap_run(singleton,state,steps,rows_examined) VALUES(true,'lexical_complete',375,176097);
UPDATE efficiency_6091_shadow.bootstrap_scope SET exhausted=true;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
DO $test$
DECLARE r jsonb;
BEGIN
 BEGIN
  PERFORM public.efficiency_6091_retire25('1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ','claim'); RAISE EXCEPTION 'catalog-referenced candidate accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'6091 exact eligibility changed' THEN RAISE; END IF; END;
 r:=public.efficiency_6091_retire25('1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-','claim');
 IF r->>'state'<>'claimed' THEN RAISE EXCEPTION 'claim fixture'; END IF;
 BEGIN
  INSERT INTO public.platform_outputs(id,selected_assets) VALUES('55555555-5555-5555-5555-555555555555',jsonb_build_object('id','1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-'));
  RAISE EXCEPTION 'fenced write accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.platform_outputs(id,selected_assets) VALUES('55555555-5555-5555-5555-555555555556',jsonb_build_object('id','unrelated'));
 r:=public.efficiency_6091_retire25('1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-','intent');
 IF r->>'state'<>'intent' THEN RAISE EXCEPTION 'intent fixture'; END IF;
 r:=public.efficiency_6091_retire25('1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-','verified');
 IF r->>'state'<>'trashed' THEN RAISE EXCEPTION 'outcome fixture'; END IF;
 BEGIN
  PERFORM public.efficiency_6091_retire25('1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-','claim'); RAISE EXCEPTION 'replay accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'6091 retirement transition denied' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.efficiency_6091_retire25('not_approved','claim'); RAISE EXCEPTION 'unapproved accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'6091 exact source not approved' THEN RAISE; END IF; END;
 IF has_function_privilege('anon','public.efficiency_6091_retire25(text,text)','EXECUTE') OR has_function_privilege('authenticated','public.efficiency_6091_retire25(text,text)','EXECUTE') THEN RAISE EXCEPTION 'rpc public'; END IF;
 RAISE NOTICE 'EFFICIENCY_6091_RETIRE25_FIXTURE_PASS';
END $test$;
ROLLBACK;
