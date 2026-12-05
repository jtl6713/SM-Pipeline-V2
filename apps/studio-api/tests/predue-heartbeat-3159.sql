\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
\ir ../migrations/20261202_predue_heartbeat_3159.sql
DO $$ BEGIN
 IF has_table_privilege('anon','public.studio_3159_predue_heartbeat','SELECT')
 OR has_table_privilege('authenticated','public.studio_3159_predue_heartbeat','INSERT')
 OR has_table_privilege('service_role','public.studio_3159_predue_heartbeat','UPDATE')
 OR has_table_privilege('service_role','public.studio_3159_predue_heartbeat','DELETE')
 OR has_function_privilege('authenticated','public.studio_3159_record_predue_heartbeat(text,text,timestamptz,text,integer,integer,integer)','EXECUTE')
 THEN RAISE EXCEPTION 'heartbeat privilege drift'; END IF;
END $$;
SET ROLE service_role;
DO $test$
DECLARE t timestamptz:=now(); n integer; sha text:=repeat('a',40);
BEGIN
 SELECT count(*) INTO n FROM public.studio_3159_record_predue_heartbeat('1',sha,t,'complete',0,0,0);
 IF n<>0 THEN RAISE EXCEPTION 'unstarted finish admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_record_predue_heartbeat('1',sha,t,'started');
 IF n<>1 THEN RAISE EXCEPTION 'start not persisted'; END IF;
 BEGIN PERFORM public.studio_3159_record_predue_heartbeat('1',sha,t,'started'); RAISE EXCEPTION 'duplicate start admitted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 SELECT count(*) INTO n FROM public.studio_3159_record_predue_heartbeat('1',repeat('b',40),t,'complete',0,0,0);
 IF n<>0 THEN RAISE EXCEPTION 'changed source admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_record_predue_heartbeat('1',sha,t,'complete',0,0,0);
 IF n<>1 THEN RAISE EXCEPTION 'zero-candidate finish not persisted'; END IF;
 BEGIN PERFORM public.studio_3159_record_predue_heartbeat('1',sha,t,'complete',0,0,0); RAISE EXCEPTION 'duplicate finish admitted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 PERFORM public.studio_3159_record_predue_heartbeat('2',sha,t,'started');
 BEGIN PERFORM public.studio_3159_record_predue_heartbeat('2',sha,t,'complete',12,11,5); RAISE EXCEPTION 'partial claimed complete'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM public.studio_3159_record_predue_heartbeat('2',sha,t,'unconfirmed',12,11,5);
 IF (SELECT count(*) FROM public.studio_3159_predue_heartbeat)<>4 THEN RAISE EXCEPTION 'unexpected event count'; END IF;
END $test$;
RESET ROLE;
SELECT 'independent append-only heartbeat contracts passed' AS result;
