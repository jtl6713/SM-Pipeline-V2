-- #3096 exact owner-reviewed replacement generation, no generic approval bypass.
-- This RPC cannot bind media, approve arbitrary rows, or select a scheduling slot.
CREATE OR REPLACE FUNCTION public.studio_3096_reviewed_repair_mae_cas(
  p_expected_updated_at timestamptz, p_expected_bag jsonb, p_phase text, p_receipt jsonb
) RETURNS TABLE(id uuid)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
  r public.platform_outputs%ROWTYPE;
  k constant text := 'Studio_3096_Reviewed_Repair_Candidate_v1';
  a constant text := 'Studio_3096_Pre_Repair_Archive_v1';
  sha constant text := '4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1';
  cdn constant text := 'https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1.mp4';
  original_slot constant timestamptz := '2026-11-29 04:06:00+00';
  m jsonb; old jsonb; proof jsonb; prior jsonb;
  target timestamptz; planned timestamptz; committed timestamptz;
BEGIN
  IF jsonb_typeof(p_expected_bag) IS DISTINCT FROM 'object'
    OR octet_length(p_expected_bag::text)>196608
    OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object'
    OR octet_length(p_receipt::text)>4096
    OR p_phase NOT IN ('reserve','finalize')
  THEN RETURN; END IF;
  SELECT o.* INTO r FROM public.platform_outputs o
    WHERE o.id='579c89fc-e7a1-4c63-91d5-6e3d6f3757b6'::uuid FOR UPDATE;
  IF NOT FOUND OR r.updated_at IS DISTINCT FROM p_expected_updated_at
    OR r.error_messages IS DISTINCT FROM p_expected_bag
    OR r.airtable_record_id IS DISTINCT FROM 'recVBua7DyEmUQs8X'
    OR r.output_number IS DISTINCT FROM 11195
    OR r.content_profile_id IS DISTINCT FROM '3d0d5221-9e53-4513-972c-67b70963a97d'::uuid
    OR r.content_item_id IS DISTINCT FROM 'f90567ef-afa0-46d3-9aba-65b99d4170ca'::uuid
    OR r.platform IS DISTINCT FROM 'Instagram' OR r.platform_output_type IS DISTINCT FROM 'Instagram Reel'
    OR r.render_status IS DISTINCT FROM 'Rendered'
    OR r.output_status IS DISTINCT FROM 'Approved for Publishing' OR r.review_status IS DISTINCT FROM 'Approved'
    OR r.publish_status IS DISTINCT FROM 'Ready to Schedule' OR r.publish_method IS DISTINCT FROM 'Automated'
    OR r.do_not_publish IS DISTINCT FROM false OR r.auto_publish_enabled IS DISTINCT FROM false
    OR r.publish_hold_reason IS DISTINCT FROM 'Music duration not verified; repair before rendering.'
    OR r.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9/view'
    OR r.studio_preview_url IS DISTINCT FROM cdn OR r.publish_asset_url IS NOT NULL
    OR r.render_total_frames IS DISTINCT FROM 900 OR r.selected_assets->>'target_total_frames' IS DISTINCT FROM '900'
    OR r.remotion_props->>'durationInFrames' IS DISTINCT FROM '900'
    OR r.published_at IS NOT NULL OR r.platform_post_url IS NOT NULL OR r.platform_publish_response IS NOT NULL
    OR r.test_run_id IS NOT NULL OR r.publish_next_retry_at>clock_timestamp()
    OR r.youtube_scheduled_publish_at IS NOT NULL
    OR r.error_messages ? 'SM_Factory_Supabase_Approval_Receipt'
    OR r.error_messages ? 'Studio_Overdue_MAE_Recovery_Receipt'
    OR r.error_messages ? 'SM_3159_Outage_MAE_Receipt'
    OR r.error_messages->'SM_2618_Creative_QA_Hold'->>'publishing_permitted'='false'
    OR lower(coalesce(r.error_messages->>'Studio_Render_Review_Hold_Active','')) IN ('true','1')
    OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Publish_Locked_At','Publish_Error_Stage','Publish_Error_Message',
      'Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Publish_Started_At','Last_Publish_Attempt_At',
      'Platform_Post_ID','Platform_Media_ID','Instagram_Reel_Container_ID','Manual_Published_URL','IG_Story_Container_ID',
      'IG_Carousel_Parent_Container_ID','YouTube_Video_ID','TikTok_Draft_Publish_ID','Studio_Render_Review_Hold_ID',
      'Studio_Review_Hold_ID','Studio_Render_Review_Hold_Owner','Studio_Render_Review_Session_ID','Studio_Review_Hold_Owner']) x(name)
      WHERE nullif(btrim(r.error_messages->>x.name),'') IS NOT NULL)
    OR coalesce(r.error_messages->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
    OR coalesce(r.error_messages->>'Publish_Attempt_Count','0') NOT IN ('','0')
  THEN RETURN; END IF;
  m:=r.error_messages->k; old:=m->'schedule_receipt';
  prior:=r.error_messages->a->'prior_factory_approval';
  proof:=(r.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb;
  IF m->>'candidate_bound' IS DISTINCT FROM 'true' OR m->>'review_accepted_in_owner_chat' IS DISTINCT FROM 'true'
    OR m->>'candidate_sha256' IS DISTINCT FROM sha OR m->>'candidate_drive_file_id' IS DISTINCT FROM '1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9'
    OR m->>'candidate_preview_url' IS DISTINCT FROM cdn OR m->>'issue_comment_id' IS DISTINCT FROM '7261295345'
    OR m->>'encoded_readback_run_id' IS DISTINCT FROM '46301410329'
    OR m->>'review_provenance' IS DISTINCT FROM 'owner_chat_acceptance_not_authenticated_factory_submission'
    OR m->>'mae_committed' IS DISTINCT FROM 'false'
    OR m->>'publication_authorized_by_this_receipt' IS DISTINCT FROM 'false'
    OR prior->>'request_id' IS DISTINCT FROM '870162cd-7e8c-44b8-9fce-3aecbb1cfe52'
    OR prior->>'actor_provenance' IS DISTINCT FROM 'authenticated_factory_submission'
    OR prior->>'output_record_id' IS DISTINCT FROM r.airtable_record_id
    OR prior->>'profile_record_id' IS DISTINCT FROM 'recT2rbKX3MF7cVFU'
    OR proof->>'sha256' IS DISTINCT FROM sha OR proof->>'drive_file_id' IS DISTINCT FROM m->>'candidate_drive_file_id'
    OR proof->>'preview_url' IS DISTINCT FROM cdn OR proof->'contract'->>'frames' IS DISTINCT FROM '900'
    OR proof->'encoded'->>'encoded_frames' IS DISTINCT FROM '900'
    OR p_receipt->>'version' IS DISTINCT FROM '3096-reviewed-repair-mae-v1'
    OR p_receipt->>'output_record_id' IS DISTINCT FROM r.airtable_record_id
    OR p_receipt->>'profile_record_id' IS DISTINCT FROM 'recT2rbKX3MF7cVFU'
    OR p_receipt->>'candidate_sha256' IS DISTINCT FROM sha
    OR p_receipt->>'time_zone' IS DISTINCT FROM 'America/Chicago'
    OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM original_slot
    OR length(coalesce(p_receipt->>'reservation_id','')) NOT BETWEEN 1 AND 220
    OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]{0,15}$'
  THEN RETURN; END IF;
  target:=(p_receipt->>'scheduled_for')::timestamptz;
  planned:=(p_receipt->>'planned_at')::timestamptz;
  IF target IS NULL OR planned IS NULL OR planned>clock_timestamp() OR planned<original_slot
    OR target<=planned+interval '10 minutes' OR target<=clock_timestamp()+interval '2 minutes'
  THEN RETURN; END IF;
  IF p_phase='reserve' THEN
    IF old IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
      OR p_receipt ? 'committed_timestamp'
      OR r.scheduled_post_date IS DISTINCT FROM original_slot OR r.studio_scheduled_at IS DISTINCT FROM original_slot
    THEN RETURN; END IF;
    RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=target,studio_scheduled_at=target,
      error_messages=jsonb_set(r.error_messages,ARRAY[k,'schedule_receipt'],p_receipt),
      updated_at=clock_timestamp() WHERE o.id=r.id RETURNING o.id;
  ELSE
    committed:=(p_receipt->>'committed_timestamp')::timestamptz;
    IF old->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
      OR (old-'state') IS DISTINCT FROM (p_receipt-'state'-'committed_timestamp')
      OR committed IS NULL OR committed<planned OR committed>clock_timestamp()
      OR r.scheduled_post_date IS DISTINCT FROM target OR r.studio_scheduled_at IS DISTINCT FROM target
    THEN RETURN; END IF;
    RETURN QUERY UPDATE public.platform_outputs o SET
      auto_publish_enabled=true, publish_hold_reason=NULL, publish_asset_url=cdn,
      error_messages=jsonb_set(r.error_messages,ARRAY[k],m||jsonb_build_object(
        'schedule_receipt',p_receipt,'mae_committed',true,'publication_authorized_by_this_receipt',true,
        'released_after_durable_commit_at',clock_timestamp(),'prior_hold_reason',r.publish_hold_reason))
        ||jsonb_build_object('Review_Decision_At',m->>'recorded_at'),
      updated_at=clock_timestamp() WHERE o.id=r.id RETURNING o.id;
  END IF;
EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN RETURN;
END;
$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_reviewed_repair_mae_cas(timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_reviewed_repair_mae_cas(timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
