-- #5098: commit only a fenced TTD2 poll receipt, without returning its JSON bag.
CREATE OR REPLACE FUNCTION public.studio_commit_ttd2_receipt_5098(
  p_record_id text, p_expected_lock_at text, p_expected_publish_id text,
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
    OR nullif(p_expected_lock_at,'') IS NULL OR nullif(p_expected_publish_id,'') IS NULL
    OR jsonb_typeof(p_typed) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_delta) IS DISTINCT FROM 'object'
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_typed) k WHERE k NOT IN
      ('publish_status','tiktok_draft_status','publish_next_retry_at','publish_retry_eligible','platform_publish_response'))
    OR NOT (p_typed ?& ARRAY['publish_status','tiktok_draft_status','publish_next_retry_at','publish_retry_eligible'])
    OR coalesce(p_typed->>'publish_status','') NOT IN ('Publishing','Ready to Publish','Failed')
    OR coalesce(p_typed->>'tiktok_draft_status','') NOT IN
      ('Processing','Retry Pending','Failed','Ready for Delivery','Draft Delivered — Manual Action Required','Manual Completion Received')
    OR jsonb_typeof(p_typed->'publish_retry_eligible') IS DISTINCT FROM 'boolean'
    OR (p_typed ? 'platform_publish_response' AND
      (jsonb_typeof(p_typed->'platform_publish_response') IS DISTINCT FROM 'object' OR
       p_typed->>'tiktok_draft_status' IS DISTINCT FROM 'Draft Delivered — Manual Action Required'))
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_delta) k WHERE k NOT IN (
      'Publish_Locked_At','Publish_Locked_By','Output_Notes','Publish_Error_Stage',
      'Publish_Error_Message','TikTok_Draft_Response_JSON','Manual_Fallback_Required',
      'TikTok_Draft_Publish_ID','TikTok_Draft_Poll_Attempt_Count','TikTok_Draft_Last_Checked_At',
      'Music_Status','Music_Handling_Mode','Manual_Published_URL','Manual_Completion_Status',
      'TikTok_Draft_Delivered_At','TikTok_Manual_Completion_URL','TikTok_Manual_Completion_Token',
      'TikTok_Draft_Public_Post_IDs_JSON','Platform_Post_ID',
      'Publish_Status','TikTok_Draft_Status','Publish_Next_Retry_At','Publish_Retry_Eligible'))
    OR NOT (p_delta ?& ARRAY['Publish_Locked_At','Publish_Locked_By','Publish_Status',
      'TikTok_Draft_Status','Publish_Next_Retry_At','Publish_Retry_Eligible','TikTok_Draft_Response_JSON'])
    OR p_delta->>'Publish_Locked_At' IS DISTINCT FROM ''
    OR p_delta->>'Publish_Locked_By' IS DISTINCT FROM ''
    OR jsonb_typeof(p_delta->'TikTok_Draft_Response_JSON') IS DISTINCT FROM 'string'
    OR EXISTS (SELECT 1 FROM jsonb_each(p_delta) d WHERE d.key IN
      ('Publish_Status','TikTok_Draft_Status','Publish_Next_Retry_At','Publish_Retry_Eligible')
      AND d.value IS DISTINCT FROM '""'::jsonb)
    OR (p_delta ? 'TikTok_Draft_Publish_ID' AND (
       p_delta->>'TikTok_Draft_Publish_ID' IS DISTINCT FROM ''
       OR p_delta->>'Publish_Error_Stage' IS DISTINCT FROM 'TTD2_AUTO_REINIT'
       OR p_typed->>'tiktok_draft_status' IS DISTINCT FROM 'Ready for Delivery'
       OR p_typed->>'publish_status' IS DISTINCT FROM 'Ready to Publish'))
    OR (p_typed->>'tiktok_draft_status' = 'Ready for Delivery' AND
       NOT (p_delta ? 'TikTok_Draft_Publish_ID'))
    THEN RAISE EXCEPTION 'invalid exact TTD2 receipt'; END IF;

  SELECT id, platform, tiktok_draft_status, error_messages
    INTO STRICT current_row FROM public.platform_outputs
    WHERE airtable_record_id=p_record_id FOR UPDATE;
  IF lower(current_row.platform::text) IS DISTINCT FROM 'tiktok'
    OR current_row.tiktok_draft_status::text IS DISTINCT FROM 'Processing'
    OR jsonb_typeof(current_row.error_messages) IS DISTINCT FROM 'object'
    OR current_row.error_messages->>'Publish_Locked_By' IS DISTINCT FROM 'TTD2'
    OR current_row.error_messages->>'Publish_Locked_At' IS DISTINCT FROM p_expected_lock_at
    OR current_row.error_messages->>'TikTok_Draft_Publish_ID' IS DISTINCT FROM p_expected_publish_id
    THEN RAISE EXCEPTION 'TTD2 receipt fence changed'; END IF;

  SELECT coalesce(jsonb_object_agg(key,value) FILTER (WHERE value <> '""'::jsonb),'{}'::jsonb),
         coalesce(array_agg(key) FILTER (WHERE value = '""'::jsonb),ARRAY[]::text[])
    INTO delta_set,delta_remove FROM jsonb_each(p_delta);
  typed_row := jsonb_populate_record(NULL::public.platform_outputs,p_typed);
  UPDATE public.platform_outputs SET
    publish_status=typed_row.publish_status,
    tiktok_draft_status=typed_row.tiktok_draft_status,
    publish_next_retry_at=typed_row.publish_next_retry_at,
    publish_retry_eligible=typed_row.publish_retry_eligible,
    platform_publish_response=CASE WHEN p_typed ? 'platform_publish_response'
      THEN typed_row.platform_publish_response ELSE platform_publish_response END,
    error_messages=(current_row.error_messages||delta_set)-delta_remove
  WHERE id=current_row.id;
  RETURN '{"committed":true}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.studio_commit_ttd2_receipt_5098(text,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_commit_ttd2_receipt_5098(text,text,text,jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
