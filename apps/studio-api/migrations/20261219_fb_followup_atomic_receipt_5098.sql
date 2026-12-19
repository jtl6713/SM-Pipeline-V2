-- #5098 exact FB2R reconciliation and FB3 finalization receipts.
CREATE OR REPLACE FUNCTION public.studio_commit_fb_followup_5098(
  p_record_id text,p_stage text,p_expected_lock_at text,p_expected_post_id text,
  p_expected_fingerprint text,p_expected_fb_state text,p_expected_publish_status text,
  p_typed jsonb,p_delta jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='5s' AS $$
DECLARE
 current_row record;
 typed_row public.platform_outputs%ROWTYPE;
 delta_set jsonb;
 delta_remove text[];
 next_state text;
BEGIN
 IF p_record_id IS NULL OR p_record_id !~ '^rec[A-Za-z0-9]{14}$'
 OR coalesce(p_stage,'') NOT IN ('FB2R','FB3') OR nullif(p_expected_lock_at,'') IS NULL
 OR p_expected_post_id IS NULL OR p_expected_fingerprint IS NULL
 OR p_expected_fb_state IS NULL OR p_expected_publish_status IS NULL
 OR jsonb_typeof(p_typed) IS DISTINCT FROM 'object' OR jsonb_typeof(p_delta) IS DISTINCT FROM 'object'
 OR NOT (p_typed ?& ARRAY['fb_publish_status','publish_next_retry_at','publish_retry_eligible'])
 OR jsonb_typeof(p_typed->'publish_retry_eligible') IS DISTINCT FROM 'boolean'
 OR NOT (p_delta ?& ARRAY['Publish_Locked_At','Publish_Locked_By','FB_Publish_Status',
        'Publish_Next_Retry_At','Publish_Retry_Eligible','Publish_Error_Stage','Publish_Error_Message'])
 OR p_delta->>'Publish_Locked_At' IS DISTINCT FROM '' OR p_delta->>'Publish_Locked_By' IS DISTINCT FROM ''
 OR EXISTS (SELECT 1 FROM jsonb_each(p_delta) d WHERE d.key IN
    ('FB_Publish_Status','Publish_Next_Retry_At','Publish_Retry_Eligible','Publish_Status','Platform_Post_URL','Published_At','Output_Status')
    AND d.value IS DISTINCT FROM '""'::jsonb)
 THEN RAISE EXCEPTION 'invalid Facebook followup receipt'; END IF;
 next_state:=p_typed->>'fb_publish_status';
 IF p_stage='FB2R' THEN
   IF p_expected_post_id<>'' OR p_expected_fb_state<>'Reconcile Pending'
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_typed) k WHERE k NOT IN
      ('fb_publish_status','publish_next_retry_at','publish_retry_eligible','publish_status','platform_post_url'))
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_delta) k WHERE k NOT IN
      ('Publish_Locked_At','Publish_Locked_By','FB_Publish_Status','Publish_Next_Retry_At','Publish_Retry_Eligible',
       'Publish_Error_Stage','Publish_Error_Message','Publish_Status','Platform_Post_URL','Platform_Post_ID','Platform_Media_ID',
       'Manual_Fallback_Required','FB_Reconcile_Response_JSON'))
   OR jsonb_typeof(p_delta->'FB_Reconcile_Response_JSON') IS DISTINCT FROM 'string'
   THEN RAISE EXCEPTION 'invalid FB2R receipt'; END IF;
   IF next_state='Published Pending Finalize' THEN
     IF p_typed ? 'publish_status' OR NOT(p_typed ? 'platform_post_url')
     OR NOT(p_delta ? 'Platform_Post_URL') OR nullif(p_delta->>'Platform_Post_ID','') IS NULL
     OR p_delta->>'Platform_Media_ID' IS DISTINCT FROM p_delta->>'Platform_Post_ID'
     OR p_typed->'publish_next_retry_at' IS DISTINCT FROM 'null'::jsonb
     OR p_typed->'publish_retry_eligible' IS DISTINCT FROM 'false'::jsonb
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof((p_delta->>'FB_Reconcile_Response_JSON')::jsonb->'data')='array'
              THEN (p_delta->>'FB_Reconcile_Response_JSON')::jsonb->'data' ELSE '[]'::jsonb END) AS item
          WHERE item->>'id'=p_delta->>'Platform_Post_ID')
     THEN RAISE EXCEPTION 'invalid reconciled provider identity'; END IF;
   ELSIF next_state='Reconcile Pending' THEN
     IF p_typed->>'publish_status' IS DISTINCT FROM 'Publishing'
     OR p_typed->'publish_retry_eligible' IS DISTINCT FROM 'true'::jsonb
     OR p_typed->>'publish_next_retry_at' IS NULL
     OR p_typed ? 'platform_post_url' OR p_delta ?| ARRAY['Platform_Post_ID','Platform_Media_ID','Platform_Post_URL','Manual_Fallback_Required']
     THEN RAISE EXCEPTION 'invalid FB2R retry'; END IF;
   ELSIF next_state='Manual Fallback Required' THEN
     IF p_typed->>'publish_status' IS DISTINCT FROM 'Failed'
     OR p_typed->'publish_retry_eligible' IS DISTINCT FROM 'false'::jsonb
     OR p_typed->'publish_next_retry_at' IS DISTINCT FROM 'null'::jsonb
     OR p_delta->'Manual_Fallback_Required' IS DISTINCT FROM 'true'::jsonb
     OR p_typed ? 'platform_post_url' OR p_delta ?| ARRAY['Platform_Post_ID','Platform_Media_ID','Platform_Post_URL']
     THEN RAISE EXCEPTION 'invalid FB2R manual fallback'; END IF;
   ELSE RAISE EXCEPTION 'invalid FB2R state'; END IF;
 ELSE
   IF nullif(p_expected_post_id,'') IS NULL OR p_expected_publish_status='Published'
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_typed) k WHERE k NOT IN
      ('fb_publish_status','publish_next_retry_at','publish_retry_eligible','publish_status',
       'output_status','published_at','platform_post_url','platform_publish_response'))
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_delta) k WHERE k NOT IN
      ('Publish_Locked_At','Publish_Locked_By','FB_Publish_Status','Publish_Next_Retry_At','Publish_Retry_Eligible',
       'Publish_Error_Stage','Publish_Error_Message','Publish_Status','Output_Status','Published_At','Platform_Post_URL',
       'Output_Notes','FB_Last_Checked_At','Manual_Completion_Status','Manual_Fallback_Required'))
   THEN RAISE EXCEPTION 'invalid FB3 receipt'; END IF;
   IF next_state='Published' THEN
     IF p_typed->>'publish_status' IS DISTINCT FROM 'Published' OR p_typed->>'output_status' IS DISTINCT FROM 'Published'
     OR nullif(p_typed->>'published_at','') IS NULL OR nullif(p_typed->>'platform_post_url','') IS NULL
     OR p_typed#>>'{platform_publish_response,id}' IS DISTINCT FROM p_expected_post_id
     OR p_typed#>>'{platform_publish_response,permalink_url}' IS DISTINCT FROM p_typed->>'platform_post_url'
     OR p_typed->'publish_retry_eligible' IS DISTINCT FROM 'false'::jsonb
     OR p_typed->'publish_next_retry_at' IS DISTINCT FROM 'null'::jsonb
     OR p_delta->>'Manual_Completion_Status' IS DISTINCT FROM 'Not Required'
     OR p_delta->'Manual_Fallback_Required' IS DISTINCT FROM 'false'::jsonb
     THEN RAISE EXCEPTION 'invalid FB3 finalized identity'; END IF;
   ELSIF next_state='Published Pending Finalize' THEN
     IF p_typed->>'publish_status' IS DISTINCT FROM 'Publishing' OR p_typed->'publish_retry_eligible' IS DISTINCT FROM 'true'::jsonb
     OR p_typed->>'publish_next_retry_at' IS NULL
     OR p_typed ?| ARRAY['output_status','published_at','platform_post_url','platform_publish_response']
     OR p_delta ?| ARRAY['Output_Status','Published_At','Platform_Post_URL','Output_Notes','Manual_Completion_Status','Manual_Fallback_Required']
     THEN RAISE EXCEPTION 'invalid FB3 retry'; END IF;
   ELSE RAISE EXCEPTION 'invalid FB3 state'; END IF;
 END IF;
 SELECT id,platform,publish_status,fb_publish_status,error_messages
 INTO STRICT current_row FROM public.platform_outputs WHERE airtable_record_id=p_record_id FOR UPDATE;
 IF lower(current_row.platform::text) IS DISTINCT FROM 'facebook'
 OR coalesce(current_row.publish_status::text,'') IS DISTINCT FROM p_expected_publish_status
 OR coalesce(current_row.fb_publish_status::text,'') IS DISTINCT FROM p_expected_fb_state
 OR jsonb_typeof(current_row.error_messages) IS DISTINCT FROM 'object'
 OR current_row.error_messages->>'Publish_Locked_By' IS DISTINCT FROM p_stage
 OR current_row.error_messages->>'Publish_Locked_At' IS DISTINCT FROM p_expected_lock_at
 OR coalesce(current_row.error_messages->>'Platform_Post_ID','') IS DISTINCT FROM p_expected_post_id
 OR coalesce(current_row.error_messages->>'FB_Post_Fingerprint','') IS DISTINCT FROM p_expected_fingerprint
 THEN RAISE EXCEPTION 'Facebook followup receipt fence changed'; END IF;
 SELECT coalesce(jsonb_object_agg(key,value) FILTER(WHERE value<>'""'::jsonb),'{}'::jsonb),
        coalesce(array_agg(key) FILTER(WHERE value='""'::jsonb),ARRAY[]::text[])
 INTO delta_set,delta_remove FROM jsonb_each(p_delta);
 typed_row:=jsonb_populate_record(NULL::public.platform_outputs,p_typed);
 UPDATE public.platform_outputs SET
  fb_publish_status=typed_row.fb_publish_status,
  publish_next_retry_at=typed_row.publish_next_retry_at,publish_retry_eligible=typed_row.publish_retry_eligible,
  publish_status=CASE WHEN p_typed ? 'publish_status' THEN typed_row.publish_status ELSE publish_status END,
  output_status=CASE WHEN p_typed ? 'output_status' THEN typed_row.output_status ELSE output_status END,
  published_at=CASE WHEN p_typed ? 'published_at' THEN typed_row.published_at ELSE published_at END,
  platform_post_url=CASE WHEN p_typed ? 'platform_post_url' THEN typed_row.platform_post_url ELSE platform_post_url END,
  platform_publish_response=CASE WHEN p_typed ? 'platform_publish_response' THEN typed_row.platform_publish_response ELSE platform_publish_response END,
  error_messages=(current_row.error_messages||delta_set)-delta_remove WHERE id=current_row.id;
 RETURN '{"committed":true}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.studio_commit_fb_followup_5098(text,text,text,text,text,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_commit_fb_followup_5098(text,text,text,text,text,text,text,jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
