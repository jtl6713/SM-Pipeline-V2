-- #3159: use the canonical global MAE setting at the pre-due pending CAS.
-- Ordinary and historical functions, proof age, lead, and receipt finalization
-- remain unchanged. No settings or output rows are updated by this migration.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3159_predue_horizon_days()
RETURNS integer LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $horizon$
DECLARE raw text; n bigint;
BEGIN
 SELECT count(*),min(btrim(payload->>'Setting_Value')) INTO n,raw
 FROM public.engagement_settings
 WHERE payload->>'source'='pipeline'
 AND payload->>'Setting_Name'='STUDIO_SCHEDULE_HORIZON_DAYS'
 AND nullif(airtable_record_id,'') IS NOT NULL
 AND (payload->'Active'='1'::jsonb OR lower(btrim(payload->>'Active'))='true');
 -- Same conservative default as the shared MAE scheduler. Duplicate active
 -- settings must never silently expand authority.
 IF n<>1 OR raw IS NULL OR length(raw)>32 OR raw !~ '^[+]?[0-9]+([.][0-9]+)?$' THEN RETURN 30; END IF;
 IF raw::numeric<=0 THEN RETURN 30; END IF;
 RETURN greatest(1,least(90,floor(raw::numeric)))::integer;
END;$horizon$;
REVOKE ALL ON FUNCTION public.studio_3159_predue_horizon_days() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_predue_horizon_days() TO service_role;
DO $patch$
DECLARE target regprocedure:='public.studio_3159_predue_mae_body_cas(jsonb,jsonb)'::regprocedure;
 old_def text; next_def text;
 old_guard constant text:='proposed.scheduled_post_date>now()+interval ''30 days''';
 new_guard constant text:='proposed.scheduled_post_date>now()+interval ''24 hours''*public.studio_3159_predue_horizon_days()';
BEGIN
 old_def:=pg_get_functiondef(target::oid);
 IF (length(old_def)-length(replace(old_def,old_guard,'')))<>length(old_guard)
 OR position('3159-predue-mae-v1' in old_def)=0 OR position('pending_commit' in old_def)=0
 THEN RAISE EXCEPTION 'unexpected pre-due CAS baseline'; END IF;
 next_def:=replace(old_def,old_guard,new_guard);
 EXECUTE next_def;
 IF position(new_guard in pg_get_functiondef(target::oid))=0
 OR (SELECT prosecdef FROM pg_proc WHERE oid=target::oid)
 OR has_function_privilege('anon',target::oid,'EXECUTE')
 OR has_function_privilege('authenticated',target::oid,'EXECUTE')
 OR NOT has_function_privilege('service_role',target::oid,'EXECUTE')
 THEN RAISE EXCEPTION 'pre-due horizon CAS or privilege drift'; END IF;
END;$patch$;
NOTIFY pgrst,'reload schema';
COMMIT;
