-- #5098 follow-up to installed TTD1 function; rearm only a new durable provider identity.
-- #5098: staged TTD1 success-receipt transaction, not a publishing action.
-- The existing service-role caller must present the exact acquired lock clock
-- and the provider ID it saw before initialization. No status/hold/approval
-- bypass, no generic column update, no insert and no full bag transfer.
CREATE OR REPLACE FUNCTION public.studio_commit_ttd1_receipt_5098(
  p_record_id text, p_expected_lock_at text, p_expected_prior_publish_id text,
  p_typed jsonb, p_delta jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  current_row record;
  typed_row public.platform_outputs%ROWTYPE;
  delta_set jsonb;
  delta_remove text[];
BEGIN
  IF p_record_id IS NULL OR p_record_id !~ '^rec[A-Za-z0-9]{14}$'
    OR nullif(p_expected_lock_at,'') IS NULL OR p_expected_prior_publish_id IS NULL
    OR jsonb_typeof(p_typed) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_delta) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid exact TTD1 receipt';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_typed) k WHERE k NOT IN (
       'publish_status','tiktok_draft_type','tiktok_draft_status','publish_next_retry_at',
       'publish_retry_eligible','platform_publish_response'))
    OR NOT (p_typed ?& ARRAY['publish_status','tiktok_draft_type','tiktok_draft_status',
       'publish_next_retry_at','publish_retry_eligible','platform_publish_response'])
    OR p_typed->>'publish_status' IS DISTINCT FROM 'Publishing'
    OR p_typed->>'tiktok_draft_status' IS DISTINCT FROM 'Processing'
    OR p_typed->'publish_retry_eligible' IS DISTINCT FROM 'false'::jsonb
    OR p_typed->>'publish_next_retry_at' IS DISTINCT FROM p_expected_lock_at
    OR jsonb_typeof(p_typed->'platform_publish_response') IS DISTINCT FROM 'object'
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_delta) k WHERE k NOT IN (
      'Publish_Locked_At','Publish_Locked_By','Music_Status','Music_Handling_Mode',
      'Publish_Error_Stage','Publish_Error_Message','TikTok_Draft_Publish_ID',
      'Operational_Email_Key','TikTok_Manual_Completion_Token','TikTok_Manual_Completion_URL',
      'TikTok_Draft_Response_JSON','TikTok_Draft_Poll_Attempt_Count',
      'Publish_Status','TikTok_Draft_Type','TikTok_Draft_Status','Publish_Next_Retry_At',
      'Publish_Retry_Eligible'))
    OR NOT (p_delta ?& ARRAY['Publish_Locked_At','Publish_Locked_By',
      'TikTok_Draft_Publish_ID','TikTok_Draft_Response_JSON','Publish_Status',
      'TikTok_Draft_Status','TikTok_Draft_Type','Publish_Next_Retry_At','Publish_Retry_Eligible'])
    OR p_delta->>'Publish_Locked_At' IS DISTINCT FROM ''
    OR p_delta->>'Publish_Locked_By' IS DISTINCT FROM ''
    OR EXISTS (SELECT 1 FROM jsonb_each(p_delta) d WHERE d.key IN
      ('Publish_Status','TikTok_Draft_Status','TikTok_Draft_Type','Publish_Next_Retry_At','Publish_Retry_Eligible')
      AND d.value IS DISTINCT FROM '""'::jsonb)
    OR jsonb_typeof(p_delta->'TikTok_Draft_Publish_ID') IS DISTINCT FROM 'string'
    OR nullif(p_delta->>'TikTok_Draft_Publish_ID','') IS NULL
    OR btrim(coalesce(nullif(p_typed#>>'{platform_publish_response,publish_id}',''),
      nullif(p_typed#>>'{platform_publish_response,data,publish_id}',''),
      p_typed#>>'{platform_publish_response,body,publish_id}')) IS DISTINCT FROM p_delta->>'TikTok_Draft_Publish_ID' THEN
    RAISE EXCEPTION 'invalid TTD1 receipt delta';
  END IF;
  -- Acquire the existing exact row lock. All unrelated bag fields are merged
  -- from the row visible after the lock, not from an earlier HTTP response.
  SELECT id, platform, publish_status, tiktok_draft_status, error_messages
    INTO STRICT current_row FROM public.platform_outputs
    WHERE airtable_record_id = p_record_id FOR UPDATE;
  IF lower(current_row.platform::text) IS DISTINCT FROM 'tiktok'
    OR current_row.publish_status::text IS DISTINCT FROM 'Publishing'
    OR current_row.tiktok_draft_status::text IS DISTINCT FROM 'Initializing'
    OR jsonb_typeof(current_row.error_messages) IS DISTINCT FROM 'object'
    OR current_row.error_messages->>'Publish_Locked_By' IS DISTINCT FROM 'TTD1'
    OR current_row.error_messages->>'Publish_Locked_At' IS DISTINCT FROM p_expected_lock_at
    OR coalesce(current_row.error_messages->>'TikTok_Draft_Publish_ID','') IS DISTINCT FROM p_expected_prior_publish_id THEN
    RAISE EXCEPTION 'TTD1 receipt fence changed';
  END IF;
  SELECT coalesce(jsonb_object_agg(key,value) FILTER (WHERE value <> '""'::jsonb), '{}'::jsonb),
         coalesce(array_agg(key) FILTER (WHERE value = '""'::jsonb), ARRAY[]::text[])
    INTO delta_set, delta_remove FROM jsonb_each(p_delta);
  -- Only a genuinely NEW provider delivery may clear the previous handoff
  -- envelope. Legacy sparse encoding omitted the explicit None timestamps;
  -- leaving them behind falsely marks a new draft as already emailed.
  -- Replays of the SAME provider ID must preserve all previous credentials
  -- and handoff receipts (the permanent claim remains authoritative).
  IF p_delta->>'TikTok_Draft_Publish_ID' IS DISTINCT FROM p_expected_prior_publish_id THEN
    delta_remove := delta_remove || ARRAY['Operational_Email_Key','Operational_Email_Sent_At',
      'TikTok_Draft_Email_Sent_At','TikTok_Manual_Completion_Token','TikTok_Manual_Completion_URL',
      'TikTok_Draft_Last_Checked_At'];
  ELSE
    delta_set := delta_set - ARRAY['Operational_Email_Key','TikTok_Manual_Completion_Token','TikTok_Manual_Completion_URL'];
    delta_remove := ARRAY(SELECT k FROM unnest(delta_remove) k
      WHERE k NOT IN ('Operational_Email_Key','TikTok_Manual_Completion_Token','TikTok_Manual_Completion_URL'));
  END IF;
  typed_row := jsonb_populate_record(NULL::public.platform_outputs,p_typed);
  UPDATE public.platform_outputs SET
    publish_status=typed_row.publish_status,
    tiktok_draft_type=typed_row.tiktok_draft_type,
    tiktok_draft_status=typed_row.tiktok_draft_status,
    publish_next_retry_at=typed_row.publish_next_retry_at,
    publish_retry_eligible=typed_row.publish_retry_eligible,
    platform_publish_response=typed_row.platform_publish_response,
    error_messages=(current_row.error_messages || delta_set) - delta_remove
  WHERE id=current_row.id;
  -- No response body, token, JSON bag or provider ID crosses the REST boundary.
  RETURN '{"committed":true}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.studio_commit_ttd1_receipt_5098(text,text,text,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_commit_ttd1_receipt_5098(text,text,text,jsonb,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
