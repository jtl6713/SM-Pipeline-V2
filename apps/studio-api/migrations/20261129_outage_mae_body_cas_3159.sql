-- #3159: narrowly scoped server-side exact CAS for oversized outage MAE rows.
-- Deploy this migration before Worker rollout. No existing output is modified by DDL.
CREATE OR REPLACE FUNCTION public.studio_3159_outage_mae_body_cas(p_expected jsonb, p_patch jsonb)
RETURNS TABLE(id uuid)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
SET lock_timeout = '2s'
AS $function$
DECLARE
  receipt_key constant text := 'SM_3159_Outage_MAE_Receipt';
  expected_keys constant text[] := ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number'];
  patch_keys constant text[] := ARRAY['scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at','error_messages'];
  observed public.platform_outputs%ROWTYPE;
  proposed public.platform_outputs%ROWTYPE;
  locked_row public.platform_outputs%ROWTYPE;
  prior_receipt jsonb;
  next_receipt jsonb;
  approval jsonb;
  next_state text;
BEGIN
  -- Only exact expected fields and these five schedule/receipt fields are accepted.
  IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object'
     OR octet_length(p_expected::text)+octet_length(p_patch::text)>262144
     OR NOT (p_expected ?& expected_keys)
     OR NOT (p_patch ?& patch_keys)
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_expected) k WHERE NOT (k=ANY(expected_keys)))
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_patch) k WHERE NOT (k=ANY(patch_keys)))
  THEN RETURN; END IF;

  observed := jsonb_populate_record(NULL::public.platform_outputs,p_expected);
  proposed := jsonb_populate_record(NULL::public.platform_outputs,p_patch);
  IF observed.id IS NULL OR observed.updated_at IS NULL
     OR observed.airtable_record_id IS NULL OR observed.airtable_record_id !~ '^rec[A-Za-z0-9]{14}$'
     OR observed.content_item_id IS NULL OR observed.content_profile_id IS NULL
     OR jsonb_typeof(observed.error_messages) IS DISTINCT FROM 'object'
     OR jsonb_typeof(proposed.error_messages) IS DISTINCT FROM 'object'
  THEN RETURN; END IF;

  -- Lock only the exact UUID; compare typed values and complete JSONB bags.
  -- A concurrent change (including a bag-only provider stamp) returns zero rows.
  SELECT o.* INTO locked_row FROM public.platform_outputs o WHERE o.id=observed.id FOR UPDATE;
  IF NOT FOUND OR ROW(
        locked_row.id,
        locked_row.airtable_record_id,
        locked_row.content_profile_id,
        locked_row.content_item_id,
        locked_row.platform,
        locked_row.platform_output_type,
        locked_row.updated_at,
        locked_row.output_status,
        locked_row.review_status,
        locked_row.publish_status,
        locked_row.publish_method,
        locked_row.do_not_publish,
        locked_row.auto_publish_enabled,
        locked_row.test_run_id,
        locked_row.scheduled_post_date,
        locked_row.studio_scheduled_at,
        locked_row.youtube_scheduled_publish_at,
        locked_row.published_at,
        locked_row.platform_post_url,
        locked_row.platform_publish_response,
        locked_row.publish_next_retry_at,
        locked_row.asset_set_revision,
        locked_row.error_messages,
        locked_row.render_status,
        locked_row.final_file_url,
        locked_row.publish_asset_url,
        locked_row.publish_hold_reason,
        locked_row.publish_hold_released_at,
        locked_row.publish_hold_set_at,
        locked_row.output_number
      ) IS DISTINCT FROM ROW(
        observed.id,
        observed.airtable_record_id,
        observed.content_profile_id,
        observed.content_item_id,
        observed.platform,
        observed.platform_output_type,
        observed.updated_at,
        observed.output_status,
        observed.review_status,
        observed.publish_status,
        observed.publish_method,
        observed.do_not_publish,
        observed.auto_publish_enabled,
        observed.test_run_id,
        observed.scheduled_post_date,
        observed.studio_scheduled_at,
        observed.youtube_scheduled_publish_at,
        observed.published_at,
        observed.platform_post_url,
        observed.platform_publish_response,
        observed.publish_next_retry_at,
        observed.asset_set_revision,
        observed.error_messages,
        observed.render_status,
        observed.final_file_url,
        observed.publish_asset_url,
        observed.publish_hold_reason,
        observed.publish_hold_released_at,
        observed.publish_hold_set_at,
        observed.output_number
      )
  THEN RETURN; END IF;

  prior_receipt := locked_row.error_messages->receipt_key;
  next_receipt := proposed.error_messages->receipt_key;
  approval := locked_row.error_messages->'SM_Factory_Supabase_Approval_Receipt';
  next_state := next_receipt->>'state';

  -- No approval, hold, provider response, render, identity or metadata rewrite.
  IF locked_row.test_run_id IS NOT NULL
     OR locked_row.do_not_publish IS DISTINCT FROM false
     OR locked_row.auto_publish_enabled IS DISTINCT FROM true
     OR locked_row.review_status IS DISTINCT FROM 'Approved'
     OR locked_row.output_status IS DISTINCT FROM 'Approved for Publishing'
     OR locked_row.publish_method IS DISTINCT FROM 'Automated'
     OR (locked_row.publish_status IN ('Ready to Schedule','Ready to Publish')) IS DISTINCT FROM true
     OR locked_row.publish_next_retry_at>now()
     OR locked_row.error_messages->'SM_2618_Creative_QA_Hold'->>'publishing_permitted'='false'
     OR lower(btrim(coalesce(locked_row.error_messages->>'Studio_Render_Review_Hold_Active',''))) IN ('true','1')
     OR EXISTS (SELECT 1 FROM unnest(ARRAY['Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID',
        'Studio_Render_Review_Hold_Owner','Studio_Render_Review_Session_ID','Studio_Review_Hold_Owner',
        'Manual_Published_URL','Studio_Publish_Dispatch_At','Publish_Started_At','Last_Publish_Attempt_At',
        'IG_Story_Last_Attempt_At','YouTube_Upload_Job_ID','Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID',
        'IG_Story_Container_ID','IG_Story_Post_ID','Instagram_Reel_Container_ID','IG_Carousel_Parent_Container_ID',
        'IG_Carousel_Published_Media_ID','FB_Slideshow_Meta_Video_ID','TikTok_Draft_Publish_ID']) AS keys(k)
        WHERE nullif(btrim(locked_row.error_messages->>k),'') IS NOT NULL)
     OR locked_row.render_status IS DISTINCT FROM 'Rendered'
     OR nullif(btrim(locked_row.final_file_url),'') IS NULL
     OR locked_row.published_at IS NOT NULL OR nullif(locked_row.platform_post_url,'') IS NOT NULL
     OR locked_row.publish_hold_reason IS NOT NULL AND locked_row.publish_hold_reason<>''
     OR locked_row.platform_publish_response IS NOT NULL AND locked_row.platform_publish_response<>'{}'::jsonb
     OR (ROW(locked_row.platform,locked_row.platform_output_type) IN
       (ROW('Facebook','Facebook Reel'),ROW('Instagram','Instagram Reel'),ROW('YouTube','YouTube Short'),ROW('TikTok','TikTok Video'))) IS DISTINCT FROM true
     OR locked_row.error_messages ? 'Studio_Overdue_MAE_Recovery_Receipt'
     OR coalesce(locked_row.error_messages->>'Publish_Locked_By','')<>''
     OR coalesce(locked_row.error_messages->>'Publish_Locked_At','')<>''
     OR coalesce(locked_row.error_messages->>'Publish_Error_Stage','')<>''
     OR coalesce(locked_row.error_messages->>'Publish_Error_Message','')<>''
     OR coalesce(locked_row.error_messages->>'Studio_Publish_Dispatch_Count','0') NOT IN ('0','')
     OR coalesce(locked_row.error_messages->>'Publish_Attempt_Count','0') NOT IN ('0','')
     OR (proposed.error_messages-receipt_key) IS DISTINCT FROM (locked_row.error_messages-receipt_key)
     OR jsonb_typeof(next_receipt) IS DISTINCT FROM 'object'
     OR next_receipt->>'version' IS DISTINCT FROM '3159-outage-mae-v1'
     OR next_receipt->>'output_record_id' IS DISTINCT FROM locked_row.airtable_record_id
     OR next_receipt->>'platform' IS DISTINCT FROM locked_row.platform
     OR next_receipt->>'output_type' IS DISTINCT FROM locked_row.platform_output_type
     OR next_receipt->>'original_approval_request_id' IS DISTINCT FROM approval->>'request_id'
     OR next_receipt->>'original_approved_at' IS DISTINCT FROM approval->>'approved_at'
     OR next_receipt->>'profile_record_id' IS DISTINCT FROM approval->>'profile_record_id'
     OR approval->>'authority' IS DISTINCT FROM 'supabase'
     OR approval->>'actor_provenance' IS DISTINCT FROM 'authenticated_factory_submission'
     OR approval->>'scheduled' IS DISTINCT FROM 'true'
     OR approval->>'published' IS DISTINCT FROM 'false'
     OR approval->>'output_record_id' IS DISTINCT FROM locked_row.airtable_record_id
     OR approval->>'output_number' IS DISTINCT FROM locked_row.output_number::text
     OR nullif(approval->>'request_id','') IS NULL
     OR coalesce(approval->>'approval_actor_record_id','') !~ '^rec[A-Za-z0-9]{14}$'
     OR (approval->>'approved_at')::timestamptz IS NULL
     OR (approval->>'approved_at')::timestamptz>(next_receipt->>'original_scheduled_at')::timestamptz
     OR (locked_row.publish_hold_released_at IS NOT NULL AND (approval->>'approved_at')::timestamptz<locked_row.publish_hold_released_at)
     OR NOT EXISTS (SELECT 1 FROM public.content_profiles cp
        WHERE cp.id=locked_row.content_profile_id AND cp.airtable_record_id=approval->>'profile_record_id')
     OR proposed.scheduled_post_date IS NULL
     OR proposed.studio_scheduled_at IS DISTINCT FROM proposed.scheduled_post_date
     OR (next_receipt->>'scheduled_for')::timestamptz IS DISTINCT FROM proposed.scheduled_post_date
     OR proposed.youtube_scheduled_publish_at IS DISTINCT FROM
        (CASE WHEN locked_row.platform='YouTube' THEN proposed.scheduled_post_date ELSE NULL END)
     OR proposed.updated_at IS NULL OR proposed.updated_at<locked_row.updated_at
  THEN RETURN; END IF;

  IF next_state='pending_commit' THEN
    IF locked_row.error_messages ? receipt_key
       OR locked_row.scheduled_post_date IS NULL
       OR locked_row.scheduled_post_date<'2026-11-26 09:00:00+00'::timestamptz
       OR locked_row.scheduled_post_date>=now()
       OR locked_row.studio_scheduled_at IS DISTINCT FROM locked_row.scheduled_post_date
       OR (locked_row.platform='YouTube' AND locked_row.youtube_scheduled_publish_at IS DISTINCT FROM locked_row.scheduled_post_date)
       OR (approval->>'scheduled_for')::timestamptz IS DISTINCT FROM locked_row.scheduled_post_date
       OR (next_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM locked_row.scheduled_post_date
       OR proposed.scheduled_post_date<=now()
    THEN RETURN; END IF;
  ELSIF next_state='committed' THEN
    IF prior_receipt->>'state' IS DISTINCT FROM 'pending_commit'
       OR (prior_receipt-'state') IS DISTINCT FROM (next_receipt-'state')
       OR proposed.scheduled_post_date IS DISTINCT FROM locked_row.scheduled_post_date
       OR proposed.studio_scheduled_at IS DISTINCT FROM locked_row.studio_scheduled_at
       OR proposed.youtube_scheduled_publish_at IS DISTINCT FROM locked_row.youtube_scheduled_publish_at
    THEN RETURN; END IF;
  ELSE RETURN;
  END IF;

  RETURN QUERY UPDATE public.platform_outputs o SET
    scheduled_post_date=proposed.scheduled_post_date,
    studio_scheduled_at=proposed.studio_scheduled_at,
    youtube_scheduled_publish_at=proposed.youtube_scheduled_publish_at,
    updated_at=proposed.updated_at,
    error_messages=proposed.error_messages
  WHERE o.id=locked_row.id
  RETURNING o.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.studio_3159_outage_mae_body_cas(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_outage_mae_body_cas(jsonb,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';

     OR (approval->>'approved_at')::timestamptz IS NULL
     OR (approval->>'approved_at')::timestamptz>(next_receipt->>'original_scheduled_at')::timestamptz
     OR (locked_row.publish_hold_released_at IS NOT NULL AND (approval->>'approved_at')::timestamptz<locked_row.publish_hold_released_at)
     OR NOT EXISTS (SELECT 1 FROM public.content_profiles cp
        WHERE cp.id=locked_row.content_profile_id AND cp.airtable_record_id=approval->>'profile_record_id')
     OR proposed.scheduled_post_date IS NULL
     OR proposed.studio_scheduled_at IS DISTINCT FROM proposed.scheduled_post_date
     OR (next_receipt->>'scheduled_for')::timestamptz IS DISTINCT FROM proposed.scheduled_post_date
     OR proposed.youtube_scheduled_publish_at IS DISTINCT FROM
        CASE WHEN locked_row.platform='YouTube' THEN proposed.scheduled_post_date ELSE NULL END
     OR proposed.updated_at IS NULL OR proposed.updated_at<locked_row.updated_at
  THEN RETURN; END IF;

  IF next_state='pending_commit' THEN
    IF locked_row.error_messages ? receipt_key
       OR locked_row.scheduled_post_date IS NULL
       OR locked_row.scheduled_post_date<'2026-11-26 09:00:00+00'::timestamptz
       OR locked_row.scheduled_post_date>=now()
       OR locked_row.studio_scheduled_at IS DISTINCT FROM locked_row.scheduled_post_date
       OR (locked_row.platform='YouTube' AND locked_row.youtube_scheduled_publish_at IS DISTINCT FROM locked_row.scheduled_post_date)
       OR (approval->>'scheduled_for')::timestamptz IS DISTINCT FROM locked_row.scheduled_post_date
       OR (next_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM locked_row.scheduled_post_date
       OR proposed.scheduled_post_date<=now()
    THEN RETURN; END IF;
  ELSIF next_state='committed' THEN
    IF prior_receipt->>'state' IS DISTINCT FROM 'pending_commit'
       OR (prior_receipt-'state') IS DISTINCT FROM (next_receipt-'state')
       OR proposed.scheduled_post_date IS DISTINCT FROM locked_row.scheduled_post_date
       OR proposed.studio_scheduled_at IS DISTINCT FROM locked_row.studio_scheduled_at
       OR proposed.youtube_scheduled_publish_at IS DISTINCT FROM locked_row.youtube_scheduled_publish_at
    THEN RETURN; END IF;
  ELSE RETURN;
  END IF;

  RETURN QUERY UPDATE public.platform_outputs o SET
    scheduled_post_date=proposed.scheduled_post_date,
    studio_scheduled_at=proposed.studio_scheduled_at,
    youtube_scheduled_publish_at=proposed.youtube_scheduled_publish_at,
    updated_at=proposed.updated_at,
    error_messages=proposed.error_messages
  WHERE o.id=locked_row.id
  RETURNING o.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.studio_3159_outage_mae_body_cas(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_outage_mae_body_cas(jsonb,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
