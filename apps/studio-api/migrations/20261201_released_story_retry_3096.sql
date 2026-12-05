-- #3096: exact released original Story #11196. No generic disabled-retry admission.
-- Audio proof 46306529255 / 141483071095; live fence proof 46568579161 / 142373753213.
-- Formal release and later Factory approval retained. Eligibility remains false
-- through qualification, planning, and pending commit. Restore only on the
-- existing durable reservation finalization CAS, with a future >30min slot.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_released_story_retry_valid(p public.platform_outputs)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
 SELECT coalesce(
 p.output_number=11196 AND p.airtable_record_id='recoheiAMq2vG48V3'
 AND p.content_profile_id='3d0d5221-9e53-4513-972c-67b70963a97d'::uuid
 AND p.content_item_airtable_id='rec9qS53G7HDoyCL5'
 AND p.platform='Instagram' AND p.platform_output_type='Instagram Story'
 AND p.publish_retry_eligible IS FALSE AND p.publish_hold_reason IS NULL
 AND md5((to_jsonb(p)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at'])::text)='01b2db56326a2d6bf0a51077e2a3505d'
 AND md5((p.error_messages-ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt'])::text)='fc411ed83102dad2bedab4f7a1604821'
 AND p.error_messages->'Studio_3096_Released_Music_Resolution_v1'->'proof'->>'final_sha256'='79d8aed22cb8798ef26f4525e4c2ace8e23408d393663a0f0788b2e888e2a097'
 AND p.error_messages->'Studio_3096_Released_Music_Resolution_v1'->>'audit_run'='46306529255'
 AND p.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id'='45cd739a-9cdb-4e1a-bd04-6a96c2e1168e'
 AND p.publish_hold_released_at>p.publish_hold_set_at
 AND (p.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at')::timestamptz>p.publish_hold_released_at
 AND EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=p.id AND h.operation='released' AND h.occurred_at>p.publish_hold_set_at AND h.occurred_at<=(p.error_messages->>'Review_Decision_At')::timestamptz)
 AND NOT EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=p.id AND h.operation='held' AND h.occurred_at>p.publish_hold_released_at)
 AND (p.error_messages->'Studio_3096_Historical_Qualification' IS NULL OR
   p.error_messages->'Studio_3096_Historical_Qualification'->'technical'->'sha256'=jsonb_build_array('79d8aed22cb8798ef26f4525e4c2ace8e23408d393663a0f0788b2e888e2a097'))
 AND (p.error_messages->'Studio_3096_Historical_MAE_Receipt' IS NOT NULL OR
   (p.scheduled_post_date='2026-11-30T01:23:00Z'::timestamptz AND p.studio_scheduled_at=p.scheduled_post_date AND p.youtube_scheduled_publish_at IS NULL))
 ,false);
$$;
REVOKE ALL ON FUNCTION public.studio_3096_released_story_retry_valid(public.platform_outputs) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_released_story_retry_valid(public.platform_outputs) TO service_role;
DO $migration$
DECLARE target regprocedure; d text;
 old_guard constant text:='OR locked_row.publish_retry_eligible IS FALSE OR locked_row.publish_method';
 new_guard constant text:='OR (locked_row.publish_retry_eligible IS FALSE AND NOT public.studio_3096_released_story_retry_valid(locked_row)) OR locked_row.publish_method';
 old_final constant text:='RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=proposed.scheduled_post_date,';
 new_final constant text:='IF public.studio_3096_released_story_retry_valid(locked_row) AND receipt->>''state''=''committed'' AND proposed.scheduled_post_date<=now()+interval ''30 minutes'' THEN RETURN; END IF;
 RETURN QUERY UPDATE public.platform_outputs o SET publish_retry_eligible=CASE WHEN receipt->>''state''=''committed'' AND public.studio_3096_released_story_retry_valid(locked_row) THEN true ELSE locked_row.publish_retry_eligible END, scheduled_post_date=proposed.scheduled_post_date,';
BEGIN
 FOREACH target IN ARRAY ARRAY['public.studio_3096_historical_qualify(jsonb,jsonb)'::regprocedure,'public.studio_3096_historical_mae_body_cas(jsonb,jsonb)'::regprocedure] LOOP
  d:=pg_get_functiondef(target::oid);
  IF position(new_guard in d)=0 THEN
   IF (length(d)-length(replace(d,old_guard,'')))<>length(old_guard) THEN RAISE EXCEPTION 'unexpected retry guard: %',target; END IF;
   d:=replace(d,old_guard,new_guard);
  END IF;
  IF target='public.studio_3096_historical_mae_body_cas(jsonb,jsonb)'::regprocedure AND position(new_final in d)=0 THEN
   IF (length(d)-length(replace(d,old_final,'')))<>length(old_final) THEN RAISE EXCEPTION 'unexpected final CAS: %',target; END IF;
   d:=replace(d,old_final,new_final);
  END IF;
  EXECUTE d;
  IF has_function_privilege('anon',target::oid,'EXECUTE') OR has_function_privilege('authenticated',target::oid,'EXECUTE') OR NOT has_function_privilege('service_role',target::oid,'EXECUTE') THEN RAISE EXCEPTION 'recovery privilege drift'; END IF;
 END LOOP;
END $migration$;
NOTIFY pgrst,'reload schema';
COMMIT;
