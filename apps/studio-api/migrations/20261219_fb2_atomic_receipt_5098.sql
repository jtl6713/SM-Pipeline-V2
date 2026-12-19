-- #5098 exact FB2 prepared fingerprint and accepted post receipts.
CREATE OR REPLACE FUNCTION public.studio_commit_fb2_receipt_5098(
 p_record_id text,p_expected_lock_at text,p_expected_fingerprint text,p_operation text,
 p_typed jsonb,p_delta jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
SET lock_timeout='5s' AS $$
DECLARE
 current_row record;
 typed_row public.platform_outputs%ROWTYPE;
 delta_set jsonb;
 delta_remove text[];
BEGIN
 IF p_record_id IS NULL OR p_record_id !~ '^rec[A-Za-z0-9]{14}$'
 OR nullif(p_expected_lock_at,'') IS NULL OR p_expected_fingerprint IS NULL
 OR coalesce(p_operation,'') NOT IN ('prepare','accepted')
 OR jsonb_typeof(p_typed) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_delta) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_typed->'platform_publish_response') IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'invalid FB2 receipt identity'; END IF;
 IF p_operation='prepare' THEN
   IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_typed) k WHERE k<>'platform_publish_response')
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_delta) k WHERE k<>'FB_Post_Fingerprint')
   OR coalesce(p_delta->>'FB_Post_Fingerprint','') !~ '^[a-f0-9]{64}$'
   OR p_typed#>>'{platform_publish_response,fingerprint}' IS DISTINCT FROM p_delta->>'FB_Post_Fingerprint'
   OR p_typed#>>'{platform_publish_response,prepared_at}' IS DISTINCT FROM p_expected_lock_at
   THEN RAISE EXCEPTION 'invalid FB2 prepared receipt'; END IF;
 ELSE
   IF p_expected_fingerprint !~ '^[a-f0-9]{64}$'
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_typed) k WHERE k NOT IN
    ('fb_publish_status','publish_next_retry_at','publish_retry_eligible','platform_publish_response'))
   OR NOT(p_typed ?& ARRAY['fb_publish_status','publish_next_retry_at','publish_retry_eligible','platform_publish_response'])
   OR p_typed->>'fb_publish_status' IS DISTINCT FROM 'Published Pending Finalize'
   OR p_typed->'publish_next_retry_at' IS DISTINCT FROM 'null'::jsonb
   OR p_typed->'publish_retry_eligible' IS DISTINCT FROM 'false'::jsonb
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_delta) k WHERE k NOT IN
     ('Publish_Locked_At','Publish_Locked_By','Platform_Post_ID','Platform_Media_ID',
      'Publish_Error_Stage','Publish_Error_Message','FB_Publish_Status','Publish_Next_Retry_At','Publish_Retry_Eligible'))
   OR NOT(p_delta ?& ARRAY['Publish_Locked_At','Publish_Locked_By','Platform_Post_ID','Platform_Media_ID',
      'Publish_Error_Stage','Publish_Error_Message','FB_Publish_Status','Publish_Next_Retry_At','Publish_Retry_Eligible'])
   OR EXISTS(SELECT 1 FROM jsonb_each(p_delta) d WHERE d.key NOT IN('Platform_Post_ID','Platform_Media_ID')
      AND d.value IS DISTINCT FROM '""'::jsonb)
   OR nullif(p_delta->>'Platform_Post_ID','') IS NULL
   OR p_delta->>'Platform_Media_ID' IS DISTINCT FROM p_delta->>'Platform_Post_ID'
   OR p_typed#>>'{platform_publish_response,id}' IS DISTINCT FROM p_delta->>'Platform_Post_ID'
   THEN RAISE EXCEPTION 'invalid FB2 accepted receipt'; END IF;
 END IF;
 SELECT id,platform,publish_status,fb_publish_status,error_messages,do_not_publish
 INTO STRICT current_row FROM public.platform_outputs WHERE airtable_record_id=p_record_id FOR UPDATE;
 IF lower(current_row.platform::text) IS DISTINCT FROM 'facebook'
 OR current_row.publish_status::text IS DISTINCT FROM 'Publishing'
 OR current_row.fb_publish_status::text IS DISTINCT FROM 'Publishing'
 OR jsonb_typeof(current_row.error_messages) IS DISTINCT FROM 'object'
 OR current_row.error_messages->>'Publish_Locked_By' IS DISTINCT FROM 'FB2'
 OR current_row.error_messages->>'Publish_Locked_At' IS DISTINCT FROM p_expected_lock_at
 OR coalesce(current_row.error_messages->>'FB_Post_Fingerprint','') IS DISTINCT FROM p_expected_fingerprint
 OR coalesce(current_row.error_messages->>'Platform_Post_ID','')<>''
 OR (p_operation='prepare' AND current_row.do_not_publish IS DISTINCT FROM false)
 THEN RAISE EXCEPTION 'FB2 receipt fence changed'; END IF;
 SELECT coalesce(jsonb_object_agg(key,value) FILTER(WHERE value<>'""'::jsonb),'{}'::jsonb),
 coalesce(array_agg(key) FILTER(WHERE value='""'::jsonb),ARRAY[]::text[])
 INTO delta_set,delta_remove FROM jsonb_each(p_delta);
 typed_row:=jsonb_populate_record(NULL::public.platform_outputs,p_typed);
 IF p_operation='prepare' THEN
   UPDATE public.platform_outputs SET platform_publish_response=typed_row.platform_publish_response,
    error_messages=(current_row.error_messages||delta_set)-delta_remove WHERE id=current_row.id;
 ELSE
   UPDATE public.platform_outputs SET platform_publish_response=typed_row.platform_publish_response,
    fb_publish_status=typed_row.fb_publish_status,publish_next_retry_at=typed_row.publish_next_retry_at,
    publish_retry_eligible=typed_row.publish_retry_eligible,
    error_messages=(current_row.error_messages||delta_set)-delta_remove WHERE id=current_row.id;
 END IF;
 RETURN '{"committed":true}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.studio_commit_fb2_receipt_5098(text,text,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_commit_fb2_receipt_5098(text,text,text,text,jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
