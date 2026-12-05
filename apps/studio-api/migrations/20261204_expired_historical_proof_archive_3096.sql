-- #3096: extend immutable unused-proof archival to stale historical evidence.
-- Existing archive owner still verifies live lane/fence and locks every row.
-- This migration changes no output and retains the original preventive guards.
BEGIN;
DO $patch$
DECLARE target regprocedure:='public.studio_3159_archive_unused_predue_qualification(jsonb)'::regprocedure;
 def text:=pg_get_functiondef(target::oid); next_def text;
 old_guard constant text:=$s$IF NOT public.studio_3159_predue_proof_valid(proof) OR ((proof->>'checked_at')::timestamptz>=now()-interval '24 hours' AND locked_row.scheduled_post_date>now()-interval '20 minutes')$s$;
 new_guard constant text:=$s$IF NOT coalesce(CASE WHEN proof->>'scope_source'='predue_canonical_future'
 THEN public.studio_3159_predue_proof_valid(proof) AND ((proof->>'checked_at')::timestamptz<now()-interval '24 hours' OR locked_row.scheduled_post_date<=now()-interval '20 minutes')
 ELSE
  proof->>'version'='3096-historical-qualification-v1' AND proof->>'authorization_comment'='7264651050'
  AND coalesce(proof->>'scope_source','rolling_canonical_overdue')='rolling_canonical_overdue'
  AND proof->>'historical_nonpublication_proved'='false'
  AND proof->>'provider_disposition'='no_known_success_or_active_operation'
  AND proof->>'source_commit' ~ '^[a-f0-9]{40}$' AND proof->>'workflow_run' ~ '^[0-9]+$'
  AND (proof->>'checked_at')::timestamptz<now()-interval '24 hours'
  AND locked_row.scheduled_post_date<=now()-interval '20 minutes'
  AND (proof->>'original_scheduled_at')::timestamptz<(proof->>'checked_at')::timestamptz
  AND (proof->>'original_approval_at')::timestamptz<=(proof->>'original_scheduled_at')::timestamptz
  AND proof->>'original_approval_at'=coalesce(locked_row.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at',locked_row.error_messages->>'Review_Decision_At')
  AND proof->'technical'->>'original_approved_revision'='true'
  AND proof->'technical'->>'full_decode'='true'
  AND proof->'technical'->>'geometry_duration_audio'='true'
  AND proof->'technical'->>'source_ownership'='true'
  AND jsonb_typeof(proof->'technical'->'sha256')='array'
  AND jsonb_array_length(proof->'technical'->'sha256')>0
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(proof->'technical'->'sha256') h WHERE h !~ '^[a-f0-9]{64}$')
  AND NOT(locked_row.error_messages ?| ARRAY['Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt'])
 END,false)
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles p WHERE p.id=locked_row.content_profile_id AND p.airtable_record_id=proof->>'profile_record_id')
$s$;
 old_clock constant text:=$s$locked_row.studio_scheduled_at IS DISTINCT FROM (proof->>'original_studio_scheduled_at')::timestamptz$s$;
 new_clock constant text:=$s$(CASE WHEN proof->>'scope_source'='predue_canonical_future' THEN locked_row.studio_scheduled_at IS DISTINCT FROM (proof->>'original_studio_scheduled_at')::timestamptz ELSE locked_row.studio_scheduled_at IS NOT NULL AND locked_row.studio_scheduled_at IS DISTINCT FROM locked_row.scheduled_post_date END)$s$;
BEGIN
 IF (length(def)-length(replace(def,old_guard,'')))<>length(old_guard)
 OR (length(def)-length(replace(def,old_clock,'')))<>length(old_clock)
 OR position('FOR UPDATE' in def)=0 OR position('ON CONFLICT DO NOTHING' in def)=0
 THEN RAISE EXCEPTION 'unexpected expired archive baseline'; END IF;
 next_def:=replace(replace(def,old_guard,new_guard),old_clock,new_clock);
 EXECUTE next_def;
 IF pg_get_functiondef(target::oid) IS DISTINCT FROM next_def OR (SELECT prosecdef FROM pg_proc WHERE oid=target::oid)
 OR has_function_privilege('anon',target::oid,'EXECUTE') OR has_function_privilege('authenticated',target::oid,'EXECUTE')
 OR NOT has_function_privilege('service_role',target::oid,'EXECUTE') THEN RAISE EXCEPTION 'archive authority drift'; END IF;
END;$patch$;
NOTIFY pgrst,'reload schema';
COMMIT;
