-- #3096 exactly three owner-accepted Brickell repairs, no generic retry reopening.
-- Prior owner acceptance, archive and independent no-fence proof; binding readback 05:00:28Z.
-- Keep retry=false through qualification and pending commit; existing atomic MAE
-- finalizer alone restores retry after >30min future reservation and live fence check.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_brickell_released_retry_valid(p public.platform_outputs)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
 SELECT coalesce(EXISTS(
 SELECT 1 FROM (VALUES (11246,'rechGp2O1CBjGyetM','9829d14538e5c348a98ae4e41abb1f52','ef2daadb27db1dd6983d72029d00a044','2026-11-29T17:01:31.740Z','2026-11-29T19:21:00Z','Instagram'),
(11247,'recKuxwvLaWscxH96','951ca6da79dc558285866505b88e101d','d227f0453f2943ea27b84c61cb7dcc52','2026-11-29T17:01:34.699Z','2026-11-30T03:18:00Z','Facebook'),
(11249,'recgr10CGfPa5AsIM','33e71cafe8ebb9e92b1d48a00f7e70b1','6a13797d4c30baab8227961293ccfb36','2026-11-29T17:01:28.881Z','2026-11-30T03:01:00Z','YouTube')) AS s(n,rid,stable,bag,approval,slot,platform)
 WHERE p.output_number=s.n AND p.airtable_record_id=s.rid AND p.platform=s.platform
 AND p.content_profile_id='65e9071a-d2fd-4898-88a4-111bf8a3bfb5'::uuid
 AND p.content_item_airtable_id='recAdiURMeoS8VJnJ'
 AND p.publish_retry_eligible IS FALSE AND p.publish_hold_reason IS NULL AND p.publish_next_retry_at IS NULL
 AND md5((to_jsonb(p)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at'])::text)=s.stable
 AND md5((p.error_messages-ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt'])::text)=s.bag
 AND p.error_messages->'Studio_3096_Owner_Reviewed_Media_v1'->>'approval_comment'='7432067657'
 AND p.error_messages->'Studio_3096_Brickell_Repair_Proof_v1'->>'sha256'='bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78'
 AND p.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at'=s.approval
 AND p.publish_hold_released_at>p.publish_hold_set_at AND s.approval::timestamptz>p.publish_hold_released_at
 AND EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=p.id AND h.operation='released' AND h.actor='recaKAksAFrEv21RO' AND h.occurred_at>p.publish_hold_set_at AND h.occurred_at<=s.approval::timestamptz)
 AND NOT EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=p.id AND h.operation='held' AND h.occurred_at>p.publish_hold_released_at)
 AND (p.error_messages->'Studio_3096_Historical_Qualification' IS NULL OR
    (p.error_messages->'Studio_3096_Historical_Qualification'->>'original_approval_at'=s.approval
     AND (p.error_messages->'Studio_3096_Historical_Qualification'->>'original_scheduled_at')::timestamptz=s.slot::timestamptz
     AND public.studio_3096_owner_reviewed_media_valid(to_jsonb(p),p.error_messages->'Studio_3096_Historical_Qualification')))
 AND (p.error_messages->'Studio_3096_Historical_MAE_Receipt' IS NOT NULL OR
    (p.scheduled_post_date=s.slot::timestamptz AND p.studio_scheduled_at=p.scheduled_post_date
     AND p.youtube_scheduled_publish_at IS NOT DISTINCT FROM CASE WHEN s.platform='YouTube' THEN p.scheduled_post_date ELSE NULL END))
 ),false);
$$;
REVOKE ALL ON FUNCTION public.studio_3096_brickell_released_retry_valid(public.platform_outputs) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_brickell_released_retry_valid(public.platform_outputs) TO service_role;
CREATE OR REPLACE FUNCTION public.studio_3096_released_story_retry_valid(p public.platform_outputs)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
 SELECT public.studio_3096_brickell_released_retry_valid(p) OR coalesce(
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
DO $test$
DECLARE r public.platform_outputs; altered public.platform_outputs; n int:=0;
BEGIN
 FOR r IN SELECT * FROM public.platform_outputs WHERE output_number IN (11246,11247,11249) LOOP
  n:=n+1;
  IF public.studio_3096_released_story_retry_valid(r) IS DISTINCT FROM true THEN RAISE EXCEPTION 'exact bound row not eligible %',r.output_number; END IF;
  altered:=r;altered.publish_hold_reason:='new hold';
  IF public.studio_3096_released_story_retry_valid(altered) IS DISTINCT FROM false THEN RAISE EXCEPTION 'new hold accepted'; END IF;
  altered:=r;altered.error_messages:=altered.error_messages||'{"Publish_Started_At":"2026-12-05T05:01:00Z"}'::jsonb;
  IF public.studio_3096_released_story_retry_valid(altered) IS DISTINCT FROM false THEN RAISE EXCEPTION 'new operation accepted'; END IF;
  altered:=r;altered.airtable_record_id:='recAAAAAAAAAAAAAA';
  IF public.studio_3096_released_story_retry_valid(altered) IS DISTINCT FROM false THEN RAISE EXCEPTION 'wrong output accepted'; END IF;
 END LOOP;
 IF n<>3 THEN RAISE EXCEPTION 'exact three required'; END IF;
END $test$;
NOTIFY pgrst,'reload schema';
COMMIT;
