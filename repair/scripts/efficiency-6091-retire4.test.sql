\set ON_ERROR_STOP on
\ir ../sql/efficiency-6091-retire4.sql
BEGIN;
DO $test$
DECLARE n int;
BEGIN
 IF (SELECT count(*) FROM efficiency_6091_shadow.retire25)<>29 OR (SELECT count(*) FROM efficiency_6091_shadow.retire4_reviewed_refs)<>19 THEN RAISE EXCEPTION 'four candidate mapping fixture'; END IF;
 BEGIN
  PERFORM efficiency_6091_shadow.reconcile_four_sources(); RAISE EXCEPTION 'missing exact source accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'6091 published Adler manifest changed' THEN RAISE; END IF; END;
 UPDATE efficiency_6091_shadow.retire25 SET state='claimed' WHERE file_id='19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE';
 INSERT INTO public.platform_outputs(id,error_messages) VALUES('55555555-5555-5555-5555-555555555557',to_jsonb('historical diagnostic 19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE'::text));
 BEGIN
  INSERT INTO public.platform_outputs(id,selected_assets) VALUES('55555555-5555-5555-5555-555555555558',jsonb_build_object('id','19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE'));
  RAISE EXCEPTION 'new source reference accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF (SELECT count(*) FROM efficiency_6091_shadow.retire4_remap_receipt)<>0 THEN RAISE EXCEPTION 'unverified remap receipt'; END IF;
 RAISE NOTICE 'EFFICIENCY_6091_RETIRE4_FIXTURE_PASS';
END $test$;
ROLLBACK;
