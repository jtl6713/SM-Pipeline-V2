-- Hermetic PostgreSQL fixture, no production data or roles.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY, airtable_record_id text UNIQUE NOT NULL, platform text,
 publish_status text, tiktok_draft_type text, tiktok_draft_status text,
 publish_next_retry_at timestamptz, publish_retry_eligible boolean,
 platform_publish_response jsonb, error_messages jsonb,
 do_not_publish boolean, review_status text);
GRANT SELECT, UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261219_ttd1_atomic_receipt_5098.sql
\ir ../migrations/20261219_ttd1_handoff_rearm_5098.sql
INSERT INTO public.platform_outputs VALUES
('00000000-0000-0000-0000-000000000001','rec00000000000001','TikTok','Publishing','Photo','Initializing',NULL,true,NULL,
 jsonb_build_object('Publish_Locked_By','TTD1','Publish_Locked_At','2026-12-19T03:00:00Z',
 'TikTok_Draft_Publish_ID','prior','Operational_Email_Key','TTD3:prior','Operational_Email_Sent_At','old','TikTok_Draft_Email_Sent_At','old','TikTok_Manual_Completion_Token','old-token','TikTok_Manual_Completion_URL','old-url','TikTok_Draft_Last_Checked_At','old','unrelated',repeat('x',131072),'Publish_Status','stale','Other_Provider_ID','keep'),
 true,'Held'),
('00000000-0000-0000-0000-000000000002','rec00000000000002','TikTok','Publishing','Photo','Initializing',NULL,true,NULL,
 '{"Publish_Locked_By":"TTD2","Publish_Locked_At":"2026-12-19T03:00:00Z"}',
 false,'Approved'),
('00000000-0000-0000-0000-000000000003','rec00000000000003','TikTok','Publishing','Photo','Initializing',NULL,true,NULL,
 '{"Publish_Locked_By":"TTD1","Publish_Locked_At":"2026-12-19T03:00:00Z","TikTok_Draft_Publish_ID":"new","Operational_Email_Key":"TTD3:new","Operational_Email_Sent_At":"old","TikTok_Draft_Email_Sent_At":"old","TikTok_Manual_Completion_Token":"same-token","TikTok_Manual_Completion_URL":"same-url"}',false,'Approved');
DO $$
BEGIN
 IF has_function_privilege('anon','public.studio_commit_ttd1_receipt_5098(text,text,text,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_commit_ttd1_receipt_5098(text,text,text,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_commit_ttd1_receipt_5098(text,text,text,jsonb,jsonb)','EXECUTE') THEN
   RAISE EXCEPTION 'unexpected function privileges';
 END IF;
END $$;
SET ROLE service_role;
DO $$
DECLARE
  typed jsonb := '{"publish_status":"Publishing","tiktok_draft_type":"Photo","tiktok_draft_status":"Processing",
    "publish_next_retry_at":"2026-12-19T03:00:00Z","publish_retry_eligible":false,"platform_publish_response":{"data":{"publish_id":"new"}}}';
  delta jsonb := '{"Publish_Locked_At":"","Publish_Locked_By":"","TikTok_Draft_Publish_ID":"new",
    "TikTok_Draft_Response_JSON":"synthetic","Publish_Status":"","TikTok_Draft_Status":"","TikTok_Draft_Type":"",
    "Publish_Next_Retry_At":"","Publish_Retry_Eligible":"","Operational_Email_Key":""}';
  r jsonb;
  rejected boolean;
BEGIN
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd1_receipt_5098('rec00000000000001','2026-12-19T03:00:00Z','wrong',typed,delta);
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'wrong provider identity accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd1_receipt_5098('rec00000000000002','2026-12-19T03:00:00Z','',typed,delta);
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'wrong owner accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd1_receipt_5098('rec00000000000001','2026-12-19T03:00:00Z','prior',typed||'{"do_not_publish":false}',delta);
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'hold mutation accepted'; END IF;
  -- Simulate a separate writer landing unrelated receipt after prior reads.
  UPDATE public.platform_outputs SET error_messages=error_messages||'{"concurrent_receipt":"retained"}' WHERE id='00000000-0000-0000-0000-000000000001';
  r := public.studio_commit_ttd1_receipt_5098('rec00000000000001','2026-12-19T03:00:00Z','prior',typed,delta);
  IF r IS DISTINCT FROM '{"committed":true}'::jsonb THEN RAISE EXCEPTION 'noncompact acknowledgement'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.platform_outputs WHERE id='00000000-0000-0000-0000-000000000001' AND do_not_publish
    AND review_status='Held' AND tiktok_draft_status='Processing' AND NOT publish_retry_eligible
    AND error_messages->>'TikTok_Draft_Publish_ID'='new'
    AND error_messages->>'Other_Provider_ID'='keep'
    AND error_messages->>'concurrent_receipt'='retained'
    AND length(error_messages->>'unrelated')=131072
    AND NOT (error_messages ?| ARRAY['Publish_Status','Publish_Locked_At','Publish_Locked_By'])
    AND NOT(error_messages ?| ARRAY['Operational_Email_Key','Operational_Email_Sent_At','TikTok_Draft_Email_Sent_At','TikTok_Manual_Completion_Token','TikTok_Manual_Completion_URL','TikTok_Draft_Last_Checked_At'])
    AND platform_publish_response->'data'->>'publish_id'='new') THEN RAISE EXCEPTION 'receipt parity or hold fail'; END IF;
  r:=public.studio_commit_ttd1_receipt_5098('rec00000000000003','2026-12-19T03:00:00Z','new',typed,delta||'{"TikTok_Manual_Completion_Token":"","TikTok_Manual_Completion_URL":""}');
  IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE airtable_record_id='rec00000000000003'
    AND error_messages->>'Operational_Email_Key'='TTD3:new' AND error_messages->>'Operational_Email_Sent_At'='old'
    AND error_messages->>'TikTok_Draft_Email_Sent_At'='old' AND error_messages->>'TikTok_Manual_Completion_Token'='same-token'
    AND error_messages->>'TikTok_Manual_Completion_URL'='same-url') THEN RAISE EXCEPTION 'same provider identity lost prior handoff'; END IF;
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd1_receipt_5098('rec00000000000001','2026-12-19T03:00:00Z','prior',typed,delta);
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'stale replay accepted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.platform_outputs WHERE id='00000000-0000-0000-0000-000000000002' AND error_messages->>'Publish_Locked_By'='TTD2'
    AND tiktok_draft_status='Initializing') THEN RAISE EXCEPTION 'another output changed'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
