-- #3096: use the verified qualification clock, not an incident calendar date.
-- Alter only the exact date predicate in the two installed service-role functions.
-- Preserve all newer reviewed-media, status, hold, CAS, reservation, and privilege guards.
DO $rolling$
DECLARE
  target regprocedure;
  definition text;
  old_guard constant text := '(proof->>''original_scheduled_at'')::timestamptz>=''2026-11-29T23:00:00Z''::timestamptz';
  new_guard constant text := '(proof->>''original_scheduled_at'')::timestamptz>=(proof->>''checked_at'')::timestamptz
 OR nullif(proof->>''checked_at'','''') IS NULL OR nullif(proof->>''original_scheduled_at'','''') IS NULL';
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'public.studio_3096_historical_qualify(jsonb,jsonb)'::regprocedure,
    'public.studio_3096_historical_mae_body_cas(jsonb,jsonb)'::regprocedure
  ] LOOP
    definition:=pg_get_functiondef(target::oid);
    IF position(old_guard in definition)>0 THEN
      IF (length(definition)-length(replace(definition,old_guard,'')))<>length(old_guard)
      THEN RAISE EXCEPTION 'unexpected incident cutoff multiplicity: %',target; END IF;
      EXECUTE replace(definition,old_guard,new_guard);
    ELSIF position(new_guard in definition)=0 THEN
      RAISE EXCEPTION 'unexpected rolling eligibility baseline: %',target;
    END IF;
    IF has_function_privilege('anon',target::oid,'EXECUTE')
      OR has_function_privilege('authenticated',target::oid,'EXECUTE')
      OR NOT has_function_privilege('service_role',target::oid,'EXECUTE')
    THEN RAISE EXCEPTION 'recovery function privilege drift: %',target; END IF;
  END LOOP;
END $rolling$;
NOTIFY pgrst,'reload schema';
