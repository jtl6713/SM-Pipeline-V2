-- #3096 phase 2A: bind a pre-due proof to the exact original typed clock.
-- Deploy this additive guarded validator change BEFORE enabling the Python/Worker
-- producers/consumers of typed-clock proof. No output, approval, provider or
-- scheduling mutation during migration. Existing null-clock proofs remain valid.
BEGIN;
DO $patch$
DECLARE target regprocedure;
 old_def text; next_def text; old_guard text; new_guard text;
 old_return constant text:=$s$AND (dispatch IS NULL OR dispatch<=checked-interval '1 hour'),false);$s$;
 new_return constant text:=$s$AND (dispatch IS NULL OR dispatch<=checked-interval '1 hour')
   AND (proof->'original_studio_scheduled_at'='null'::jsonb
        OR ((proof->>'original_studio_scheduled_at')::timestamptz=due AND dispatch IS NOT NULL)),false);$s$;
BEGIN
 target:='public.studio_3159_predue_proof_valid(jsonb)'::regprocedure;
 old_def:=pg_get_functiondef(target::oid);
 old_guard:=$s$proof->'original_studio_scheduled_at' IS DISTINCT FROM 'null'::jsonb$s$;
 new_guard:=$s$(NOT (proof ? 'original_studio_scheduled_at') OR jsonb_typeof(proof->'original_studio_scheduled_at') NOT IN ('null','string'))$s$;
 IF (length(old_def)-length(replace(old_def,old_guard,'')))<>length(old_guard)
 OR (length(old_def)-length(replace(old_def,old_return,'')))<>length(old_return)
 OR position('3159-predue-qualification-v1' in old_def)=0
 THEN RAISE EXCEPTION 'unexpected pre-due proof baseline'; END IF;
 next_def:=replace(replace(old_def,old_guard,new_guard),old_return,new_return);
 EXECUTE next_def;
 IF pg_get_functiondef(target::oid) IS DISTINCT FROM next_def THEN RAISE EXCEPTION 'proof body drift'; END IF;
 old_guard:='locked_row.studio_scheduled_at IS NOT NULL';
 new_guard:=$s$locked_row.studio_scheduled_at IS DISTINCT FROM (proof->>'original_studio_scheduled_at')::timestamptz$s$;
 FOREACH target IN ARRAY ARRAY[
   'public.studio_3159_predue_qualify(jsonb,jsonb)'::regprocedure,
   'public.studio_3159_predue_mae_body_cas(jsonb,jsonb)'::regprocedure,
   'public.studio_3159_archive_unused_predue_qualification(jsonb)'::regprocedure
 ] LOOP
   old_def:=pg_get_functiondef(target::oid);
   IF (length(old_def)-length(replace(old_def,old_guard,'')))<>length(old_guard)
      OR position('public.studio_3159_predue_proof_valid(proof)' in old_def)=0
      OR position('FOR UPDATE' in old_def)=0
   THEN RAISE EXCEPTION 'unexpected pre-due locked CAS baseline: %',target; END IF;
   next_def:=replace(old_def,old_guard,new_guard);
   EXECUTE next_def;
   IF pg_get_functiondef(target::oid) IS DISTINCT FROM next_def THEN RAISE EXCEPTION 'CAS body drift: %',target; END IF;
 END LOOP;
 FOREACH target IN ARRAY ARRAY[
   'public.studio_3159_predue_proof_valid(jsonb)'::regprocedure,
   'public.studio_3159_predue_qualify(jsonb,jsonb)'::regprocedure,
   'public.studio_3159_predue_mae_body_cas(jsonb,jsonb)'::regprocedure,
   'public.studio_3159_archive_unused_predue_qualification(jsonb)'::regprocedure
 ] LOOP
   IF (SELECT prosecdef FROM pg_proc WHERE oid=target::oid)
      OR has_function_privilege('anon',target::oid,'EXECUTE')
      OR has_function_privilege('authenticated',target::oid,'EXECUTE')
      OR NOT has_function_privilege('service_role',target::oid,'EXECUTE')
   THEN RAISE EXCEPTION 'pre-due privilege drift: %',target; END IF;
 END LOOP;
END;$patch$;
-- Hermetic proof contract; no table rows are created or changed.
DO $test$
DECLARE p jsonb; typed jsonb; no_dispatch jsonb;
BEGIN
 p:='{"scope_source":"predue_canonical_future","version":"3159-predue-qualification-v1","authorization_scope":"3159-prevention-owner-directive","original_studio_scheduled_at":null,"original_scheduled_at":"2026-12-04T16:30:00Z","checked_at":"2026-12-04T14:00:00Z","original_approval_at":"2026-11-20T12:00:00Z","original_history":{"Studio_Publish_Dispatch_At":"2026-11-20T13:00:00Z","Publish_Attempt_Count":0},"technical":{"original_approved_revision":true}}'::jsonb;
 typed:=jsonb_set(p,'{original_studio_scheduled_at}',to_jsonb('2026-12-04T16:30:00+00:00'::text));
 no_dispatch:=jsonb_set(typed,'{original_history}',(typed->'original_history')-'Studio_Publish_Dispatch_At');
 IF public.studio_3159_predue_proof_valid(p) IS DISTINCT FROM true
 OR public.studio_3159_predue_proof_valid(typed) IS DISTINCT FROM true
 OR public.studio_3159_predue_proof_valid(typed-'original_studio_scheduled_at') IS DISTINCT FROM false
 OR public.studio_3159_predue_proof_valid(jsonb_set(typed,'{original_studio_scheduled_at}',to_jsonb('2026-12-04T16:31:00Z'::text))) IS DISTINCT FROM false
 OR public.studio_3159_predue_proof_valid(jsonb_set(typed,'{original_studio_scheduled_at}',to_jsonb('invalid'::text))) IS DISTINCT FROM false
 OR public.studio_3159_predue_proof_valid(no_dispatch) IS DISTINCT FROM false
 OR public.studio_3159_predue_proof_valid(jsonb_set(typed,'{original_history,Studio_Publish_Dispatch_At}',to_jsonb('2026-12-04T13:30:00Z'::text))) IS DISTINCT FROM false
 OR public.studio_3159_predue_proof_valid(jsonb_set(typed,'{original_history,Publish_Attempt_Count}','1'::jsonb)) IS DISTINCT FROM false
 OR public.studio_3159_predue_proof_valid(jsonb_set(typed,'{original_history,Studio_Publish_Dispatch_Note}',to_jsonb('held until 2026-12-05'::text),true)) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'typed-clock preventive proof contract failed'; END IF;
END;$test$;
NOTIFY pgrst,'reload schema';
COMMIT;
