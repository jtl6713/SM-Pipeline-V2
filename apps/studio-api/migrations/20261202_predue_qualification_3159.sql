-- #3159: bounded pre-deadline qualification is distinct from historical recovery.
-- Clone the reviewed installed service-only CAS guards into separately named
-- future-only functions. The two overdue-only functions remain byte-identical.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3159_predue_proof_valid(proof jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE bag jsonb:=proof->'original_history'; due timestamptz; checked timestamptz; approved timestamptz; dispatch timestamptz;
BEGIN
 IF proof->>'scope_source' IS DISTINCT FROM 'predue_canonical_future'
 OR proof->>'version' IS DISTINCT FROM '3159-predue-qualification-v1'
 OR proof->>'authorization_scope' IS DISTINCT FROM '3159-prevention-owner-directive'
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
DECLARE source regprocedure; target regprocedure; original_def text; def text; old_name text; new_name text;
 old_date constant text:=$s$(proof->>'original_scheduled_at')::timestamptz>=(proof->>'checked_at')::timestamptz$s$;
 new_date constant text:='NOT public.studio_3159_predue_proof_valid(proof)';
 old_slot constant text:='locked_row.scheduled_post_date>=now()';
 qualify_slot constant text:=$s$(locked_row.studio_scheduled_at IS NOT NULL OR locked_row.publish_hold_set_at IS NOT NULL OR locked_row.publish_hold_released_at IS NOT NULL
     OR locked_row.publish_retry_eligible IS FALSE OR locked_row.scheduled_post_date<=now()+interval '30 minutes'
     OR locked_row.scheduled_post_date>now()+interval '48 hours')$s$;
 reserve_slot constant text:=$s$(locked_row.studio_scheduled_at IS NOT NULL OR locked_row.publish_hold_set_at IS NOT NULL OR locked_row.publish_hold_released_at IS NOT NULL
     OR locked_row.publish_retry_eligible IS FALSE OR locked_row.scheduled_post_date<=now()+interval '10 minutes'
     OR proposed.scheduled_post_date<locked_row.scheduled_post_date
     OR proposed.scheduled_post_date>now()+interval '30 days')$s$;
 old_receipt constant text:=$s$receipt->>'qualification_commit' IS DISTINCT FROM proof->>'source_commit'$s$;
 new_receipt constant text:=$s$receipt->>'qualification_commit' IS DISTINCT FROM proof->>'source_commit'
 OR receipt->>'scope_source' IS DISTINCT FROM 'predue_canonical_future'
 OR (receipt->>'planned_at')::timestamptz>=(proof->>'original_scheduled_at')::timestamptz-interval '10 minutes'$s$;
BEGIN
 FOREACH source IN ARRAY ARRAY[
  'public.studio_3096_historical_qualify(jsonb,jsonb)'::regprocedure,
  'public.studio_3096_historical_mae_body_cas(jsonb,jsonb)'::regprocedure
 ] LOOP
  original_def:=pg_get_functiondef(source::oid);def:=original_def;
  IF (length(def)-length(replace(def,old_date,'')))<>length(old_date)
   OR (length(def)-length(replace(def,old_slot,'')))<>length(old_slot)
   OR position('3096-historical-qualification-v1' in def)=0
   OR position('7264651050' in def)=0
  THEN RAISE EXCEPTION 'unexpected historical CAS baseline: %',source; END IF;
  IF source='public.studio_3096_historical_qualify(jsonb,jsonb)'::regprocedure THEN
   old_name:='studio_3096_historical_qualify';new_name:='studio_3159_predue_qualify';
   def:=replace(def,old_slot,qualify_slot);
  ELSE
   old_name:='studio_3096_historical_mae_body_cas';new_name:='studio_3159_predue_mae_body_cas';
   IF (length(def)-length(replace(def,old_receipt,'')))<>length(old_receipt) OR position('3096-historical-mae-v1' in def)=0
   THEN RAISE EXCEPTION 'unexpected historical receipt baseline: %',source; END IF;
   def:=replace(replace(def,old_slot,reserve_slot),old_receipt,new_receipt);
  END IF;
  IF position('FUNCTION public.'||old_name||'(' in def)=0 THEN RAISE EXCEPTION 'unexpected function header: %',source; END IF;
  def:=replace(def,'FUNCTION public.'||old_name||'(','FUNCTION public.'||new_name||'(');
  def:=replace(replace(replace(replace(replace(def,old_date,new_date),
   '3096-historical-qualification-v1','3159-predue-qualification-v1'),
   '3096-historical-mae-v1','3159-predue-mae-v1'),
   'authorization_comment','authorization_scope'),'7264651050','3159-prevention-owner-directive');
  EXECUTE def;
  EXECUTE format('REVOKE ALL ON FUNCTION public.%I(jsonb,jsonb) FROM PUBLIC,anon,authenticated',new_name);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(jsonb,jsonb) TO service_role',new_name);
  target:=to_regprocedure('public.'||new_name||'(jsonb,jsonb)');
  IF target IS NULL OR pg_get_functiondef(source::oid) IS DISTINCT FROM original_def
   OR has_function_privilege('anon',target::oid,'EXECUTE') OR has_function_privilege('authenticated',target::oid,'EXECUTE')
   OR NOT has_function_privilege('service_role',target::oid,'EXECUTE') THEN RAISE EXCEPTION 'historical source or future CAS grant drift: %',source; END IF;
 END LOOP;
END $patch$;

-- Keep the original proof immutably available when an unused qualification
-- expires. This prevents a permanently stranded output, without authorizing
-- another attempt or changing any approval/calendar/provider state.
CREATE TABLE IF NOT EXISTS public.studio_3159_predue_qualification_archive(
 output_id uuid NOT NULL, output_record_id text NOT NULL,
 checked_at timestamptz NOT NULL, archived_at timestamptz NOT NULL,
 proof jsonb NOT NULL, PRIMARY KEY(output_id,checked_at)
);
ALTER TABLE public.studio_3159_predue_qualification_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_3159_predue_qualification_archive FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.studio_3159_predue_qualification_archive TO service_role;
DROP POLICY IF EXISTS predue_archive_service_select ON public.studio_3159_predue_qualification_archive;
CREATE POLICY predue_archive_service_select ON public.studio_3159_predue_qualification_archive FOR SELECT TO service_role USING (true);
DROP POLICY IF EXISTS predue_archive_service_insert ON public.studio_3159_predue_qualification_archive;
CREATE POLICY predue_archive_service_insert ON public.studio_3159_predue_qualification_archive FOR INSERT TO service_role WITH CHECK (true);
CREATE OR REPLACE FUNCTION public.studio_3159_archive_unused_predue_qualification(p_expected jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $archive$
DECLARE expected_keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 observed public.platform_outputs%ROWTYPE; locked_row public.platform_outputs%ROWTYPE; proof jsonb;
BEGIN
 IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object' OR NOT(p_expected ?& expected_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_expected) k WHERE NOT(k=ANY(expected_keys)))
 OR octet_length(p_expected::text)>262144 THEN RETURN; END IF;
 observed:=jsonb_populate_record(NULL::public.platform_outputs,p_expected);
 IF observed.id IS NULL THEN RETURN; END IF;
 SELECT o.* INTO locked_row FROM public.platform_outputs o WHERE o.id=observed.id FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM unnest(expected_keys) k WHERE to_jsonb(locked_row)->k IS DISTINCT FROM to_jsonb(observed)->k) THEN RETURN; END IF;
 proof:=locked_row.error_messages->'Studio_3096_Historical_Qualification';
 IF NOT public.studio_3159_predue_proof_valid(proof) OR ((proof->>'checked_at')::timestamptz>=now()-interval '24 hours' AND locked_row.scheduled_post_date>now()-interval '20 minutes')
 OR locked_row.error_messages ? 'Studio_3096_Historical_MAE_Receipt'
 OR proof->'original_history' IS DISTINCT FROM locked_row.error_messages-'Studio_3096_Historical_Qualification'
 OR (proof->>'original_scheduled_at')::timestamptz IS DISTINCT FROM locked_row.scheduled_post_date
 OR proof->>'output_record_id' IS DISTINCT FROM locked_row.airtable_record_id
 OR locked_row.studio_scheduled_at IS NOT NULL OR locked_row.publish_hold_set_at IS NOT NULL OR locked_row.publish_hold_released_at IS NOT NULL
 OR locked_row.publish_hold_reason IS NOT NULL OR locked_row.published_at IS NOT NULL OR locked_row.platform_post_url IS NOT NULL
 OR locked_row.review_status IS DISTINCT FROM 'Approved' OR locked_row.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR locked_row.publish_method IS DISTINCT FROM 'Automated' OR locked_row.do_not_publish IS DISTINCT FROM false
 OR locked_row.auto_publish_enabled IS DISTINCT FROM true OR locked_row.publish_retry_eligible IS FALSE OR locked_row.test_run_id IS NOT NULL
 OR proof->'media' IS DISTINCT FROM (SELECT jsonb_object_agg(k,to_jsonb(locked_row)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k)
 THEN RETURN; END IF;
 INSERT INTO public.studio_3159_predue_qualification_archive(output_id,output_record_id,checked_at,archived_at,proof)
 VALUES(locked_row.id,locked_row.airtable_record_id,(proof->>'checked_at')::timestamptz,now(),proof)
 ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY UPDATE public.platform_outputs o SET error_messages=proof->'original_history',updated_at=now()
 WHERE o.id=locked_row.id RETURNING o.id;
END;$archive$;
REVOKE ALL ON FUNCTION public.studio_3159_archive_unused_predue_qualification(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_archive_unused_predue_qualification(jsonb) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
