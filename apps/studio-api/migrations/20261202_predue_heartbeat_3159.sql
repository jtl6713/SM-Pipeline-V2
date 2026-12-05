-- #3159: independent canonical qualification liveness evidence; no output mutation.
BEGIN;
CREATE TABLE public.studio_3159_predue_heartbeat (
 workflow_run text NOT NULL CHECK (workflow_run ~ '^[0-9]{1,20}$'),
 source_commit text NOT NULL CHECK (source_commit ~ '^[a-f0-9]{40}$'),
 phase text NOT NULL CHECK (phase IN ('started','finished')),
 state text NOT NULL CHECK (state IN ('started','complete','partial','unconfirmed')),
 observed_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 selected integer, inspected integer, qualification_writes integer,
 PRIMARY KEY (workflow_run,phase),
 CHECK ((phase='started' AND state='started' AND selected IS NULL AND inspected IS NULL AND qualification_writes IS NULL)
 OR (phase='finished' AND state<>'started' AND selected IS NOT NULL AND inspected IS NOT NULL AND qualification_writes IS NOT NULL
 AND selected BETWEEN 0 AND 12 AND inspected BETWEEN 0 AND selected AND qualification_writes BETWEEN 0 AND inspected
 AND (state<>'complete' OR inspected=selected) AND (state<>'partial' OR inspected<selected)))
);
CREATE INDEX studio_3159_predue_heartbeat_latest ON public.studio_3159_predue_heartbeat(recorded_at DESC,phase ASC,workflow_run DESC);
ALTER TABLE public.studio_3159_predue_heartbeat ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_3159_predue_heartbeat FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.studio_3159_predue_heartbeat TO service_role;
CREATE POLICY predue_heartbeat_select ON public.studio_3159_predue_heartbeat FOR SELECT TO service_role USING(true);
CREATE POLICY predue_heartbeat_insert ON public.studio_3159_predue_heartbeat FOR INSERT TO service_role WITH CHECK(true);
CREATE FUNCTION public.studio_3159_record_predue_heartbeat(
 p_workflow_run text,p_source_commit text,p_observed_at timestamptz,p_state text,
 p_selected integer DEFAULT NULL,p_inspected integer DEFAULT NULL,p_qualification_writes integer DEFAULT NULL)
RETURNS SETOF public.studio_3159_predue_heartbeat LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $fn$
DECLARE event_phase text; event_clock timestamptz:=clock_timestamp();
BEGIN
 IF p_workflow_run IS NULL OR p_workflow_run !~ '^[0-9]{1,20}$'
 OR p_source_commit IS NULL OR p_source_commit !~ '^[a-f0-9]{40}$'
 OR p_observed_at IS NULL OR p_observed_at>event_clock+interval '5 seconds'
 OR p_observed_at<event_clock-interval '30 minutes'
 OR p_state IS NULL OR p_state NOT IN ('started','complete','partial','unconfirmed') THEN RETURN; END IF;
 event_phase:=CASE WHEN p_state='started' THEN 'started' ELSE 'finished' END;
 IF event_phase='finished' AND NOT EXISTS(SELECT 1 FROM public.studio_3159_predue_heartbeat h
 WHERE h.workflow_run=p_workflow_run AND h.phase='started' AND h.source_commit=p_source_commit AND h.observed_at=p_observed_at)
 THEN RETURN; END IF;
 -- Duplicate run admission/finish is deliberately not idempotent: an uncertain
 -- response requires readback, never repeat a mutation-bearing qualification.
 RETURN QUERY INSERT INTO public.studio_3159_predue_heartbeat(workflow_run,source_commit,phase,state,observed_at,recorded_at,selected,inspected,qualification_writes)
 VALUES(p_workflow_run,p_source_commit,event_phase,p_state,p_observed_at,event_clock,p_selected,p_inspected,p_qualification_writes)
 RETURNING *;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3159_record_predue_heartbeat(text,text,timestamptz,text,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_record_predue_heartbeat(text,text,timestamptz,text,integer,integer,integer) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
