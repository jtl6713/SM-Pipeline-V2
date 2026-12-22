-- #4874: fence one known abandoned pre-due qualification execution, retaining
-- its unknown historical outcomes. No output/approval/provider/schedule write.
-- Staging this migration does not fence or admit any execution.
BEGIN;
CREATE TABLE public.studio_3159_predue_run_fence (
  workflow_run text PRIMARY KEY CHECK (workflow_run='90017972390536283532'),
  source_commit text NOT NULL CHECK(source_commit='8b93f7289585a5caaeecd968ce1a38fac8979091'),
  observed_at timestamptz NOT NULL CHECK(observed_at='2026-12-14T09:04:14.711688Z'::timestamptz),
  recorded_at timestamptz NOT NULL,
  fenced_at timestamptz NOT NULL CHECK(fenced_at>recorded_at+interval '48 hours'),
  evidence_artifact text NOT NULL CHECK(evidence_artifact='17492006237'),
  history_unconfirmed boolean NOT NULL CHECK(history_unconfirmed)
);
ALTER TABLE public.studio_3159_predue_run_fence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_3159_predue_run_fence FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.studio_3159_predue_run_fence TO service_role;
CREATE POLICY predue_fence_select ON public.studio_3159_predue_run_fence FOR SELECT TO service_role USING(true);
CREATE POLICY predue_fence_insert ON public.studio_3159_predue_run_fence FOR INSERT TO service_role WITH CHECK(true);
-- Exact shared transactional fence. Keep existing proof and output CAS body,
-- privilege and lock timeout unchanged. No extra REST calls per qualification.
DO $patch$
DECLARE target regprocedure; before_def text; after_def text; guard text;
 anchor constant text:=E'BEGIN\n';
BEGIN
 FOREACH target IN ARRAY ARRAY[
  'public.studio_3159_predue_qualify(jsonb,jsonb)'::regprocedure,
  'public.studio_3159_record_predue_heartbeat(text,text,timestamptz,text,integer,integer,integer)'::regprocedure
 ] LOOP
  before_def:=pg_get_functiondef(target::oid);
  IF (SELECT prosecdef FROM pg_proc WHERE oid=target::oid)
     OR has_function_privilege('anon',target::oid,'EXECUTE')
     OR has_function_privilege('authenticated',target::oid,'EXECUTE')
     OR NOT has_function_privilege('service_role',target::oid,'EXECUTE')
     OR (length(before_def)-length(replace(before_def,anchor,'')))<>length(anchor)
     OR position('studio_3159_predue_run_fence' in before_def)>0
  THEN RAISE EXCEPTION 'unexpected pre-due function baseline'; END IF;
  IF target='public.studio_3159_predue_qualify(jsonb,jsonb)'::regprocedure THEN
   IF position('Studio_3096_Historical_Qualification' in before_def)=0
      OR position('FOR UPDATE' in before_def)=0
      OR position('public.studio_3159_predue_proof_valid(proof)' in before_def)=0
   THEN RAISE EXCEPTION 'qualification CAS baseline unverified'; END IF;
   guard:=$guard$
 IF p_evidence->>'workflow_run'='90017972390536283532' THEN
   PERFORM pg_catalog.pg_advisory_xact_lock(3159,4874);
   IF EXISTS(SELECT 1 FROM public.studio_3159_predue_run_fence f WHERE f.workflow_run=p_evidence->>'workflow_run') THEN RETURN; END IF;
 END IF;
$guard$;
  ELSE
   IF position('INSERT INTO public.studio_3159_predue_heartbeat' in before_def)=0
   THEN RAISE EXCEPTION 'heartbeat baseline unverified'; END IF;
   guard:=$guard$
 IF p_workflow_run='90017972390536283532' THEN
   PERFORM pg_catalog.pg_advisory_xact_lock(3159,4874);
   IF EXISTS(SELECT 1 FROM public.studio_3159_predue_run_fence f WHERE f.workflow_run=p_workflow_run) THEN RETURN; END IF;
 END IF;
$guard$;
  END IF;
  after_def:=replace(before_def,anchor,anchor||guard);
  EXECUTE after_def;
  IF pg_get_functiondef(target::oid) IS DISTINCT FROM after_def
  THEN RAISE EXCEPTION 'qualification fence body drift'; END IF;
 END LOOP;
END $patch$;

-- Exact reviewed repair only. The protected caller must also hold the native
-- shared recovery_media_stage lease and verify Runner/canonical health.
-- No historical result is manufactured: retain the original started row and
-- record an explicit, separate fence with unknown previous commit count.
CREATE FUNCTION public.studio_3159_fence_stalled_run_4874(p_run text,p_source text,p_observed_at timestamptz,p_artifact text)
RETURNS SETOF public.studio_3159_predue_run_fence
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $fn$
DECLARE h public.studio_3159_predue_heartbeat%ROWTYPE; t timestamptz:=clock_timestamp();
BEGIN
 IF p_run IS DISTINCT FROM '90017972390536283532'
 OR p_source IS DISTINCT FROM '8b93f7289585a5caaeecd968ce1a38fac8979091'
 OR p_observed_at IS DISTINCT FROM '2026-12-14T09:04:14.711688Z'::timestamptz
 OR p_artifact IS DISTINCT FROM '17492006237' THEN RETURN; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(3159,4874);
 SELECT workflow_run,source_commit,phase,state,observed_at,recorded_at,selected,inspected,qualification_writes INTO h FROM public.studio_3159_predue_heartbeat
 ORDER BY recorded_at DESC,phase ASC,workflow_run DESC LIMIT 1;
 IF NOT FOUND OR h.workflow_run IS DISTINCT FROM p_run OR h.source_commit IS DISTINCT FROM p_source
 OR h.observed_at IS DISTINCT FROM p_observed_at OR h.phase IS DISTINCT FROM 'started'
 OR h.state IS DISTINCT FROM 'started' OR h.selected IS NOT NULL OR h.inspected IS NOT NULL
 OR h.qualification_writes IS NOT NULL OR h.recorded_at+interval '48 hours'>=t
 OR EXISTS(SELECT 1 FROM public.studio_3159_predue_heartbeat x WHERE x.workflow_run=p_run AND x.phase='finished')
 THEN RETURN; END IF;
 RETURN QUERY INSERT INTO public.studio_3159_predue_run_fence
  VALUES(p_run,p_source,p_observed_at,h.recorded_at,t,p_artifact,true)
  ON CONFLICT (workflow_run) DO NOTHING RETURNING *;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3159_fence_stalled_run_4874(text,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_fence_stalled_run_4874(text,text,timestamptz,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
