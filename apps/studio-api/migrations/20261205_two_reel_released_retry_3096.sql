-- #3096 exact two owner-reviewed Reel scheduling-only authority.
-- Installed only after binding the owner-approved archives, without retry reactivation.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_two_reel_released_retry_valid(p public.platform_outputs)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
 SELECT coalesce(EXISTS(
 SELECT 1 FROM (VALUES
 (11190,'recHAiu7VkP4VRiUI','9a2f1e330fb6e4aa00040b4e0e619d0f','ee93ea091e5ef7fa9eddfecdbde87600','2026-11-25T02:16:14.021Z','2026-12-04T11:31:00Z','Instagram','aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'recH2iWwVquEQUtia','recF7UAn0LkMZZrWZ','b4380e5d-5c5e-457b-a541-80d5cdc7868d','8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e',NULL::int),
 (11194,'recgtoz6TcTHKgg00','bab066809ae97c9f7c180619b88ed041','72aa59e5f6c0c2b2203c88f729a60726','2026-11-25T02:07:30.130Z','2026-12-05T00:52:01.848Z','Facebook','3d0d5221-9e53-4513-972c-67b70963a97d'::uuid,'rec9qS53G7HDoyCL5','recT2rbKX3MF7cVFU','870162cd-7e8c-44b8-9fce-3aecbb1cfe52','4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1',114)
 ) AS s(n,rid,stable,bag,approval,slot,platform,profile,content,profile_record,request,sha,prior_generation)
 WHERE p.output_number=s.n AND p.airtable_record_id=s.rid AND p.platform=s.platform AND p.platform_output_type=s.platform||' Reel'
 AND p.content_profile_id=s.profile AND p.content_item_airtable_id=s.content
 AND p.publish_retry_eligible IS FALSE AND p.publish_hold_reason IS NULL AND p.publish_next_retry_at IS NULL
 AND md5((to_jsonb(p)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at'])::text)=s.stable
 AND md5((p.error_messages-ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt'])::text)=s.bag
 AND p.error_messages->'Studio_3096_Owner_Reviewed_Media_v1'->>'approval_comment'='7432459593'
 AND p.error_messages->'Studio_3096_Two_Reel_Repair_Proof_v1'->>'sha256'=s.sha
 AND p.error_messages->'Studio_3096_Two_Reel_Repair_Proof_v1'->>'fence_run'='47483110000'
 AND (p.error_messages->'Studio_3096_Two_Reel_Repair_Proof_v1'->>'prior_expired_reservation_generation')::int IS NOT DISTINCT FROM s.prior_generation
 AND p.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at'=s.approval
 AND p.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id'=s.request
 AND p.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'profile_record_id'=s.profile_record
 AND p.publish_hold_released_at>p.publish_hold_set_at AND s.approval::timestamptz>p.publish_hold_released_at
 AND EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=p.id AND h.operation='released' AND h.actor='recaKAksAFrEv21RO' AND h.occurred_at>p.publish_hold_set_at AND h.occurred_at<=s.approval::timestamptz)
 AND NOT EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=p.id AND h.operation='held' AND h.occurred_at>p.publish_hold_released_at)
 AND (p.error_messages->'Studio_3096_Historical_Qualification' IS NULL OR
  (p.error_messages->'Studio_3096_Historical_Qualification'->>'original_approval_at'=s.approval
   AND (p.error_messages->'Studio_3096_Historical_Qualification'->>'original_scheduled_at')::timestamptz=s.slot::timestamptz
   AND public.studio_3096_owner_reviewed_media_valid(to_jsonb(p),p.error_messages->'Studio_3096_Historical_Qualification')))
 AND (p.error_messages->'Studio_3096_Historical_MAE_Receipt' IS NOT NULL OR
  (p.scheduled_post_date=s.slot::timestamptz AND p.studio_scheduled_at IS NOT DISTINCT FROM CASE WHEN s.prior_generation IS NULL THEN s.slot::timestamptz ELSE NULL::timestamptz END AND p.youtube_scheduled_publish_at IS NULL))
 ),false);
$$;
REVOKE ALL ON FUNCTION public.studio_3096_two_reel_released_retry_valid(public.platform_outputs) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_two_reel_released_retry_valid(public.platform_outputs) TO service_role;
CREATE OR REPLACE FUNCTION public.studio_3096_released_story_retry_valid(p public.platform_outputs)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
 SELECT public.studio_3096_two_reel_released_retry_valid(p) OR public.studio_3096_brickell_released_retry_valid(p) OR coalesce(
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
 FOR r IN SELECT * FROM public.platform_outputs WHERE output_number IN (11190,11194) LOOP
 n:=n+1;
 -- #11190 was independently rebooked by existing outage MAE while retry remained disabled.
 -- Do not admit a second reservation, or infer retry restoration from this receipt.
 IF r.output_number=11190 AND r.error_messages->'SM_3159_Outage_MAE_Receipt'->>'state'='committed' THEN
  IF r.airtable_record_id IS DISTINCT FROM 'recHAiu7VkP4VRiUI'
   OR r.scheduled_post_date IS DISTINCT FROM '2027-02-13T00:30:00Z'::timestamptz
   OR r.studio_scheduled_at IS DISTINCT FROM r.scheduled_post_date
   OR r.error_messages->'SM_3159_Outage_MAE_Receipt'->>'reservation_id' IS DISTINCT FROM 'recHAiu7VkP4VRiUI::outage-mae-3159:recHAiu7VkP4VRiUI:2026-12-04T11:31:00+00:00'
   OR r.error_messages->'SM_3159_Outage_MAE_Receipt'->>'fencing_generation' IS DISTINCT FROM '103'
   OR public.studio_3096_released_story_retry_valid(r) IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'already rebooked output drifted or re-admitted'; END IF;
  CONTINUE;
 END IF;
 IF public.studio_3096_released_story_retry_valid(r) IS DISTINCT FROM true THEN RAISE EXCEPTION 'exact bound row not eligible %',r.output_number; END IF;
 altered:=r;altered.publish_hold_reason:='new hold';
 IF public.studio_3096_released_story_retry_valid(altered) IS DISTINCT FROM false THEN RAISE EXCEPTION 'new hold accepted'; END IF;
 altered:=r;altered.error_messages:=altered.error_messages||'{"Publish_Started_At":"2026-12-05T05:01:00Z"}'::jsonb;
 IF public.studio_3096_released_story_retry_valid(altered) IS DISTINCT FROM false THEN RAISE EXCEPTION 'new operation accepted'; END IF;
 altered:=r;altered.airtable_record_id:='recAAAAAAAAAAAAAA';
 IF public.studio_3096_released_story_retry_valid(altered) IS DISTINCT FROM false THEN RAISE EXCEPTION 'wrong output accepted'; END IF;
 END LOOP;
 IF n<>2 THEN RAISE EXCEPTION 'exact two required'; END IF;
END $test$;
NOTIFY pgrst,'reload schema';
COMMIT;
