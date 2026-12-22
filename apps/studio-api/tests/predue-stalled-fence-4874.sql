\set ON_ERROR_STOP on
-- Run after the existing isolated #3159 heartbeat contract.
-- Minimal stand-in for the original function: migration requires recognizable
-- output CAS anchors and preserves the installed body exactly.
CREATE TABLE public.predue_test_writes(id uuid PRIMARY KEY, bag jsonb);
CREATE FUNCTION public.studio_3159_predue_proof_valid(proof jsonb) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.studio_3159_predue_qualify(p_expected jsonb,p_evidence jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $fn$
DECLARE proof jsonb:=p_evidence;
BEGIN
 PERFORM p.id FROM public.predue_test_writes p WHERE p.id=(p_expected->>'id')::uuid FOR UPDATE;
 IF NOT public.studio_3159_predue_proof_valid(proof) THEN RETURN; END IF;
 RETURN QUERY INSERT INTO public.predue_test_writes VALUES((p_expected->>'id')::uuid,jsonb_build_object('Studio_3096_Historical_Qualification',proof)) RETURNING predue_test_writes.id;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3159_predue_qualify(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_predue_qualify(jsonb,jsonb) TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.predue_test_writes TO service_role;
\ir ../migrations/20261221_predue_stalled_run_fence_4874.sql
-- Fixed historical date; test clock must be beyond the known 48 hour window.
-- Simulate this isolated ledger, not any production change.
TRUNCATE public.studio_3159_predue_heartbeat;
INSERT INTO public.studio_3159_predue_heartbeat
 (workflow_run,source_commit,phase,state,observed_at,recorded_at)
 VALUES('90017972390536283532','8b93f7289585a5caaeecd968ce1a38fac8979091','started','started',
 '2026-12-14T09:04:14.711688Z','2026-12-14T09:04:14.938738Z');
DO $$ BEGIN
 IF has_table_privilege('anon','public.studio_3159_predue_run_fence','SELECT')
 OR has_table_privilege('authenticated','public.studio_3159_predue_run_fence','INSERT')
 OR has_table_privilege('service_role','public.studio_3159_predue_run_fence','UPDATE')
 OR has_table_privilege('service_role','public.studio_3159_predue_run_fence','DELETE')
 OR has_function_privilege('authenticated','public.studio_3159_fence_stalled_run_4874(text,text,timestamptz,text)','EXECUTE')
 THEN RAISE EXCEPTION 'fence privilege drift'; END IF;
END $$;
SET ROLE service_role;
DO $test$
DECLARE n integer;
 old_run text:='90017972390536283532';
 src text:='8b93f7289585a5caaeecd968ce1a38fac8979091';
 at timestamptz:='2026-12-14T09:04:14.711688Z';
 id1 jsonb:='{"id":"11111111-1111-1111-1111-111111111111"}';
 id2 jsonb:='{"id":"22222222-2222-2222-2222-222222222222"}';
BEGIN
 SELECT count(*) INTO n FROM public.studio_3159_fence_stalled_run_4874(old_run,src,at,'wrong');
 IF n<>0 THEN RAISE EXCEPTION 'wrong artifact accepted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(id1,jsonb_build_object('workflow_run',old_run));
 IF n<>1 THEN RAISE EXCEPTION 'staged guard changed legacy before fence'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_fence_stalled_run_4874(old_run,src,at,'17492006237');
 IF n<>1 THEN RAISE EXCEPTION 'exact fence not committed'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_fence_stalled_run_4874(old_run,src,at,'17492006237');
 IF n<>0 THEN RAISE EXCEPTION 'duplicate fence accepted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(id2,jsonb_build_object('workflow_run',old_run));
 IF n<>0 THEN RAISE EXCEPTION 'old qualification escaped fence'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_record_predue_heartbeat(old_run,src,at,'complete',0,0,0);
 IF n<>0 THEN RAISE EXCEPTION 'old completion escaped fence'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(id2,jsonb_build_object('workflow_run','123456789'));
 IF n<>1 THEN RAISE EXCEPTION 'new unrelated qualification denied'; END IF;
 IF (SELECT count(*) FROM public.studio_3159_predue_heartbeat)<>1
 OR (SELECT count(*) FROM public.predue_test_writes)<>2
 OR NOT EXISTS(SELECT 1 FROM public.studio_3159_predue_run_fence WHERE workflow_run=old_run AND history_unconfirmed)
 THEN RAISE EXCEPTION 'historical evidence not retained'; END IF;
END $test$;
RESET ROLE;
SELECT 'exact predecessor fence, unknown history and unrelated qualification parity passed' AS result;
