-- #5098: replace TTD3 claim + full-bag prepare and completion with two compact transactions.
-- Claim and prepare are indivisible; no retry after ambiguous Gmail acceptance.
CREATE OR REPLACE FUNCTION public.studio_prepare_ttd3_handoff_5098(
 p_record_id text,p_publish_id text,p_expected_publish_status text,p_expected_draft_status text,
 p_clock text,p_signed_token text,p_signed_url text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='5s' AS $$
DECLARE row_now record; inserted integer;
BEGIN
 IF coalesce(p_record_id,'') !~ '^rec[A-Za-z0-9]{14}$' OR nullif(p_publish_id,'') IS NULL
 OR nullif(p_clock,'') IS NULL OR nullif(p_signed_token,'') IS NULL OR nullif(p_signed_url,'') IS NULL
 OR p_expected_publish_status IS NULL OR p_expected_draft_status IS NULL
 THEN RAISE EXCEPTION 'invalid handoff preparation'; END IF;
 SELECT id,platform,publish_status,tiktok_draft_status,do_not_publish,error_messages
 INTO STRICT row_now FROM public.platform_outputs WHERE airtable_record_id=p_record_id FOR UPDATE;
 -- Existing claim is authoritative even after an ambiguous acknowledgement.
 IF EXISTS(SELECT 1 FROM public.tiktok_handoff_claims
 WHERE claim_key='TTD3:'||p_record_id||':'||p_publish_id) THEN RETURN false; END IF;
 IF lower(row_now.platform::text) IS DISTINCT FROM 'tiktok' OR row_now.do_not_publish IS DISTINCT FROM false
 OR jsonb_typeof(row_now.error_messages) IS DISTINCT FROM 'object'
 OR coalesce(row_now.publish_status::text,'') IS DISTINCT FROM p_expected_publish_status
 OR coalesce(row_now.tiktok_draft_status::text,'') IS DISTINCT FROM p_expected_draft_status
 OR row_now.error_messages->>'TikTok_Draft_Publish_ID' IS DISTINCT FROM p_publish_id
 OR nullif(row_now.error_messages->>'TikTok_Draft_Delivered_At','') IS NULL
 OR nullif(row_now.error_messages->>'TikTok_Manual_Completion_URL','') IS NULL
 OR lower(coalesce(row_now.error_messages->>'Manual_Completion_Status',''))<>'required'
 OR nullif(row_now.error_messages->>'TikTok_Draft_Email_Sent_At','') IS NOT NULL
 OR nullif(row_now.error_messages->>'Operational_Email_Sent_At','') IS NOT NULL
 OR nullif(row_now.error_messages->>'Publish_Locked_By','') IS NOT NULL
 OR nullif(row_now.error_messages->>'Publish_Locked_At','') IS NOT NULL
 OR lower(coalesce(row_now.publish_status::text,''))='published'
 OR NOT (p_expected_draft_status IN ('Draft Delivered — Manual Action Required','Manual Completion Received')
  OR (p_expected_draft_status='Retry Pending' AND coalesce(row_now.error_messages->>'Publish_Error_Stage','') LIKE 'TTD3%'))
 THEN RAISE EXCEPTION 'handoff preparation fence changed'; END IF;
 INSERT INTO public.tiktok_handoff_claims(claim_key,output_record_id,publish_id)
 VALUES('TTD3:'||p_record_id||':'||p_publish_id,p_record_id,p_publish_id)
 ON CONFLICT(claim_key) DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 IF inserted<>1 THEN RETURN false; END IF;
 UPDATE public.platform_outputs SET error_messages=
 (row_now.error_messages-ARRAY['Publish_Error_Stage','Publish_Error_Message'])||
 jsonb_build_object('Publish_Locked_At',p_clock,'Publish_Locked_By','TTD3','Publish_Started_At',p_clock,
 'TikTok_Manual_Completion_Token',p_signed_token,'TikTok_Manual_Completion_URL',p_signed_url)
 WHERE id=row_now.id;
 RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_commit_ttd3_handoff_5098(
 p_record_id text,p_publish_id text,p_expected_publish_status text,p_expected_draft_status text,
 p_clock text,p_signed_token text,p_signed_url text,p_success boolean,p_gmail_id text,
 p_note text,p_retry_at timestamptz,p_error_message text,p_response_json text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='5s' AS $$
DECLARE row_now record; typed_row public.platform_outputs%ROWTYPE; delta jsonb; note text;
BEGIN
 IF coalesce(p_record_id,'') !~ '^rec[A-Za-z0-9]{14}$' OR nullif(p_publish_id,'') IS NULL
 OR nullif(p_clock,'') IS NULL OR nullif(p_signed_token,'') IS NULL OR nullif(p_signed_url,'') IS NULL
 OR p_success IS NULL OR nullif(p_note,'') IS NULL
 OR (p_success AND (nullif(p_gmail_id,'') IS NULL OR p_retry_at IS NOT NULL OR p_error_message IS NOT NULL OR p_response_json IS NOT NULL))
 OR (NOT p_success AND (p_gmail_id IS NOT NULL OR p_retry_at IS NULL OR nullif(p_error_message,'') IS NULL OR nullif(p_response_json,'') IS NULL))
 THEN RAISE EXCEPTION 'invalid handoff result'; END IF;
 SELECT id,platform,publish_status,tiktok_draft_status,error_messages INTO STRICT row_now
 FROM public.platform_outputs WHERE airtable_record_id=p_record_id FOR UPDATE;
 IF lower(row_now.platform::text) IS DISTINCT FROM 'tiktok'
 OR jsonb_typeof(row_now.error_messages) IS DISTINCT FROM 'object'
 OR coalesce(row_now.publish_status::text,'') IS DISTINCT FROM p_expected_publish_status
 OR coalesce(row_now.tiktok_draft_status::text,'') IS DISTINCT FROM p_expected_draft_status
 OR row_now.error_messages->>'TikTok_Draft_Publish_ID' IS DISTINCT FROM p_publish_id
 OR row_now.error_messages->>'Publish_Locked_By' IS DISTINCT FROM 'TTD3'
 OR row_now.error_messages->>'Publish_Locked_At' IS DISTINCT FROM p_clock
 OR row_now.error_messages->>'TikTok_Manual_Completion_Token' IS DISTINCT FROM p_signed_token
 OR row_now.error_messages->>'TikTok_Manual_Completion_URL' IS DISTINCT FROM p_signed_url
 OR lower(coalesce(row_now.error_messages->>'Manual_Completion_Status',''))<>'required'
 OR nullif(row_now.error_messages->>'TikTok_Draft_Email_Sent_At','') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM public.tiktok_handoff_claims
 WHERE claim_key='TTD3:'||p_record_id||':'||p_publish_id AND output_record_id=p_record_id AND publish_id=p_publish_id)
 THEN RAISE EXCEPTION 'handoff result fence changed'; END IF;
 note:=CASE WHEN nullif(row_now.error_messages->>'Output_Notes','') IS NULL THEN p_note
 ELSE btrim((row_now.error_messages->>'Output_Notes')||E'\n\n'||p_note) END;
 typed_row:=jsonb_populate_record(NULL::public.platform_outputs,jsonb_build_object(
 'publish_status',CASE WHEN p_success THEN 'Ready to Publish' ELSE 'Failed' END,
 'tiktok_draft_status',CASE WHEN p_success THEN p_expected_draft_status ELSE 'Retry Pending' END,
 'publish_next_retry_at',p_retry_at,'publish_retry_eligible',NOT p_success));
 delta:=jsonb_build_object('Output_Notes',note);
 IF p_success THEN
 delta:=delta||jsonb_build_object('Operational_Email_Key','TTD3:'||p_publish_id,
 'Operational_Email_Sent_At',p_clock,'TikTok_Draft_Email_Sent_At',p_clock,'Manual_Completion_Status','Required');
 ELSE
 delta:=delta||jsonb_build_object('Publish_Error_Stage','TTD3_EMAIL','Publish_Error_Message',p_error_message,
 'TikTok_Draft_Response_JSON',p_response_json);
 END IF;
 UPDATE public.platform_outputs SET publish_status=typed_row.publish_status,tiktok_draft_status=typed_row.tiktok_draft_status,
 publish_next_retry_at=typed_row.publish_next_retry_at,publish_retry_eligible=typed_row.publish_retry_eligible,
 error_messages=(row_now.error_messages-ARRAY['Publish_Locked_At','Publish_Locked_By','Publish_Started_At',
 'Publish_Error_Stage','Publish_Error_Message','Publish_Status','TikTok_Draft_Status','Publish_Next_Retry_At','Publish_Retry_Eligible'])||delta
 WHERE id=row_now.id;
 RETURN '{"committed":true}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.studio_prepare_ttd3_handoff_5098(text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_prepare_ttd3_handoff_5098(text,text,text,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.studio_commit_ttd3_handoff_5098(text,text,text,text,text,text,text,boolean,text,text,timestamptz,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_commit_ttd3_handoff_5098(text,text,text,text,text,text,text,boolean,text,text,timestamptz,text,text) TO service_role;
NOTIFY pgrst,'reload schema';
