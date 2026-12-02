-- #3159: bounded pre-deadline qualification is distinct from historical recovery.
-- This changes only date/provenance predicates in the installed service-only CAS
-- functions. Preserve all later hold, exact revision, approval and media guards.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3159_predue_proof_valid(proof jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE bag jsonb:=proof->'original_history'; due timestamptz; checked timestamptz; approved timestamptz; dispatch timestamptz;
BEGIN
 IF proof->>'scope_source' IS DISTINCT FROM 'predue_canonical_future'
 OR proof->'original_studio_scheduled_at' IS DISTINCT FROM 'null'::jsonb
 OR jsonb_typeof(bag) IS DISTINCT FROM 'object'
 OR (bag->'SM_Factory_Supabase_Approval_Receipt' IS NOT NULL AND bag->'SM_Factory_Supabase_Approval_Receipt'<>'null'::jsonb)
 OR bag ?| ARRAY['Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
 OR proof->'technical'->>'original_approved_revision' IS DISTINCT FROM 'true'
 OR coalesce(bag->>'Studio_Publish_Dispatch_Note','') ~* '^held until '
 OR EXISTS (SELECT 1 FROM unnest(ARRAY['Publish_Started_At','Last_Publish_Attempt_At','IG_Story_Last_Attempt_At','Publish_Error_Stage','Publish_Error_Message','Manual_Completion_Status']) k WHERE nullif(bag->>k,'') IS NOT NULL)
 OR EXISTS (SELECT 1 FROM jsonb_each_text(bag) e WHERE e.key ~* 'attempt_count$' AND nullif(e.value,'') IS NOT NULL AND e.value !~ '^0+$')
 THEN RETURN false; END IF;
 due:=(proof->>'original_scheduled_at')::timestamptz;
 checked:=(proof->>'checked_at')::timestamptz;
 approved:=(proof->>'original_approval_at')::timestamptz;
 dispatch:=nullif(bag->>'Studio_Publish_Dispatch_At','')::timestamptz;
 RETURN coalesce(approved<=checked AND due>checked+interval '30 minutes' AND due<=checked+interval '48 hours'
   AND (dispatch IS NULL OR dispatch<=checked-interval '1 hour'),false);
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_text_representation THEN RETURN false;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3159_predue_proof_valid(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_predue_proof_valid(jsonb) TO service_role;
DO $patch$
DECLARE target regprocedure; def text; before_guard text; after_guard text;
 old_date constant text:=$s$(proof->>'original_scheduled_at')::timestamptz>=(proof->>'checked_at')::timestamptz$s$;
 new_date constant text:=$s$(CASE WHEN proof->>'scope_source'='predue_canonical_future'
   THEN NOT public.studio_3159_predue_proof_valid(proof)
   ELSE (proof->>'original_scheduled_at')::timestamptz>=(proof->>'checked_at')::timestamptz END)$s$;
 old_slot constant text:='locked_row.scheduled_post_date>=now()';
 qualify_slot constant text:=$s$(CASE WHEN proof->>'scope_source'='predue_canonical_future'
   THEN locked_row.studio_scheduled_at IS NOT NULL OR locked_row.publish_hold_set_at IS NOT NULL OR locked_row.publish_hold_released_at IS NOT NULL
     OR locked_row.publish_retry_eligible IS FALSE OR locked_row.scheduled_post_date<=now()+interval '30 minutes'
     OR locked_row.scheduled_post_date>now()+interval '48 hours'
   ELSE locked_row.scheduled_post_date>=now() END)$s$;
 reserve_slot constant text:=$s$(CASE WHEN proof->>'scope_source'='predue_canonical_future'
   THEN locked_row.studio_scheduled_at IS NOT NULL OR locked_row.publish_hold_set_at IS NOT NULL OR locked_row.publish_hold_released_at IS NOT NULL
     OR locked_row.publish_retry_eligible IS FALSE
     OR (locked_row.scheduled_post_date<=now()+interval '10 minutes' AND locked_row.scheduled_post_date>now()-interval '20 minutes')
     OR proposed.scheduled_post_date<locked_row.scheduled_post_date
     OR proposed.scheduled_post_date>now()+interval '30 days'
   ELSE locked_row.scheduled_post_date>=now() END)$s$;
 old_receipt constant text:=$s$receipt->>'qualification_commit' IS DISTINCT FROM proof->>'source_commit'$s$;
 new_receipt constant text:=$s$receipt->>'qualification_commit' IS DISTINCT FROM proof->>'source_commit'
 OR (proof->>'scope_source'='predue_canonical_future' AND receipt->>'scope_source' IS DISTINCT FROM 'predue_canonical_future')$s$;
BEGIN
 FOREACH target IN ARRAY ARRAY[
  'public.studio_3096_historical_qualify(jsonb,jsonb)'::regprocedure,
  'public.studio_3096_historical_mae_body_cas(jsonb,jsonb)'::regprocedure
 ] LOOP
  def:=pg_get_functiondef(target::oid);
  IF position(new_date in def)=0 THEN
   IF (length(def)-length(replace(def,old_date,'')))<>length(old_date)
   OR (length(def)-length(replace(def,old_slot,'')))<>length(old_slot)
   THEN RAISE EXCEPTION 'unexpected historical CAS baseline: %',target; END IF;
   def:=replace(def,old_date,new_date);
   IF target='public.studio_3096_historical_qualify(jsonb,jsonb)'::regprocedure THEN
    def:=replace(def,old_slot,qualify_slot);
   ELSE
    IF (length(def)-length(replace(def,old_receipt,'')))<>length(old_receipt)
    THEN RAISE EXCEPTION 'unexpected historical receipt baseline: %',target; END IF;
    def:=replace(replace(def,old_slot,reserve_slot),old_receipt,new_receipt);
   END IF;
   EXECUTE def;
  END IF;
  IF has_function_privilege('anon',target::oid,'EXECUTE') OR has_function_privilege('authenticated',target::oid,'EXECUTE')
   OR NOT has_function_privilege('service_role',target::oid,'EXECUTE') THEN RAISE EXCEPTION 'historical CAS grant drift: %',target; END IF;
 END LOOP;
END $patch$;
NOTIFY pgrst,'reload schema';
COMMIT;
