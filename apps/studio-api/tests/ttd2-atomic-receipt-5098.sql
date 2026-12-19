\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY, airtable_record_id text UNIQUE NOT NULL, platform text,
 publish_status text, tiktok_draft_status text, publish_next_retry_at timestamptz,
 publish_retry_eligible boolean, platform_publish_response jsonb, error_messages jsonb,
 do_not_publish boolean, review_status text);
GRANT SELECT, UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261219_ttd2_atomic_receipt_5098.sql
INSERT INTO public.platform_outputs VALUES
('00000000-0000-0000-0000-000000000001','rec00000000000001','TikTok','Publishing','Processing',NULL,true,'{"old":"keep"}',
 jsonb_build_object('Publish_Locked_By','TTD2','Publish_Locked_At','clock',
 'TikTok_Draft_Publish_ID','existing','unrelated',repeat('x',131072),'Publish_Status','stale','Other_Provider_ID','keep'),
 true,'Held'),
('00000000-0000-0000-0000-000000000002','rec00000000000002','TikTok','Publishing','Processing',NULL,true,NULL,
 '{"Publish_Locked_By":"TTD2","Publish_Locked_At":"clock","TikTok_Draft_Publish_ID":"existing"}',false,'Approved');
DO $$
BEGIN
 IF has_function_privilege('anon','public.studio_commit_ttd2_receipt_5098(text,text,text,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_commit_ttd2_receipt_5098(text,text,text,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_commit_ttd2_receipt_5098(text,text,text,jsonb,jsonb)','EXECUTE') THEN
   RAISE EXCEPTION 'unexpected function privileges'; END IF;
END $$;
SET ROLE service_role;
DO $$
DECLARE
  typed jsonb := '{"publish_status":"Publishing","tiktok_draft_status":"Processing","publish_next_retry_at":"2026-12-19T04:00:00Z","publish_retry_eligible":true}';
  delta jsonb := '{"Publish_Locked_At":"","Publish_Locked_By":"","TikTok_Draft_Response_JSON":"synthetic","Publish_Status":"","TikTok_Draft_Status":"","Publish_Next_Retry_At":"","Publish_Retry_Eligible":"","TikTok_Draft_Poll_Attempt_Count":2}';
  r jsonb;
  rejected boolean;
BEGIN
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd2_receipt_5098('rec00000000000001','clock','wrong',typed,delta);
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'wrong provider identity accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd2_receipt_5098('rec00000000000001','old-clock','existing',typed,delta);
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'old lock accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd2_receipt_5098('rec00000000000001','clock','existing',typed||'{"do_not_publish":false}',delta);
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'hold mutation accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd2_receipt_5098('rec00000000000001','clock','existing',typed,delta||'{"TikTok_Draft_Publish_ID":""}');
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'unfenced provider ID clear accepted'; END IF;
  UPDATE public.platform_outputs SET error_messages=error_messages||'{"concurrent_receipt":"keep"}' WHERE airtable_record_id='rec00000000000001';
  r := public.studio_commit_ttd2_receipt_5098('rec00000000000001','clock','existing',typed,delta);
  IF r IS DISTINCT FROM '{"committed":true}'::jsonb THEN RAISE EXCEPTION 'noncompact ack'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.platform_outputs WHERE airtable_record_id='rec00000000000001'
    AND do_not_publish AND review_status='Held' AND publish_retry_eligible
    AND platform_publish_response='{"old":"keep"}' AND error_messages->>'TikTok_Draft_Publish_ID'='existing'
    AND error_messages->>'Other_Provider_ID'='keep' AND error_messages->>'concurrent_receipt'='keep'
    AND length(error_messages->>'unrelated')=131072
    AND NOT(error_messages ?| ARRAY['Publish_Status','Publish_Locked_At','Publish_Locked_By'])) THEN
    RAISE EXCEPTION 'receipt parity or hold fail'; END IF;
  rejected := false;
  BEGIN PERFORM public.studio_commit_ttd2_receipt_5098('rec00000000000001','clock','existing',typed,delta);
  EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'stale receipt replay accepted'; END IF;
  r := public.studio_commit_ttd2_receipt_5098('rec00000000000002','clock','existing',
    typed||'{"publish_status":"Ready to Publish","tiktok_draft_status":"Ready for Delivery"}',
    delta||'{"TikTok_Draft_Publish_ID":"","Publish_Error_Stage":"TTD2_AUTO_REINIT"}');
  IF NOT EXISTS (SELECT 1 FROM public.platform_outputs WHERE airtable_record_id='rec00000000000002'
    AND tiktok_draft_status='Ready for Delivery' AND NOT(error_messages ? 'TikTok_Draft_Publish_ID')) THEN
    RAISE EXCEPTION 'legitimate bounded reinit clear failed'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
