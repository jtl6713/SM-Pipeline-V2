\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY, airtable_record_id text UNIQUE NOT NULL, platform text,
 publish_status text, tiktok_draft_status text, publish_next_retry_at timestamptz,
 publish_retry_eligible boolean, error_messages jsonb, do_not_publish boolean, review_status text);
CREATE TABLE public.tiktok_handoff_claims(claim_key text PRIMARY KEY, output_record_id text NOT NULL,
 publish_id text NOT NULL, claimed_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, UPDATE ON public.platform_outputs TO service_role;
GRANT SELECT, INSERT ON public.tiktok_handoff_claims TO service_role;
\ir ../migrations/20261219_ttd3_atomic_handoff_5098.sql
INSERT INTO public.platform_outputs
SELECT ('00000000-0000-0000-0000-00000000000'||i)::uuid, 'rec0000000000000'||i,
 'TikTok','Ready to Publish','Draft Delivered — Manual Action Required',NULL,false,
 jsonb_build_object('TikTok_Draft_Publish_ID','pub-'||i,'TikTok_Draft_Delivered_At','2026-12-19T00:00:00Z',
 'TikTok_Manual_Completion_URL','old-url','Manual_Completion_Status','Required','Output_Notes','original',
 'unrelated',repeat('x',131072),'Other_Provider_ID','keep'), i=2,'Approved' FROM generate_series(1,3) i;
DO $$
BEGIN
 IF has_function_privilege('anon','public.studio_prepare_ttd3_handoff_5098(text,text,text,text,text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_commit_ttd3_handoff_5098(text,text,text,text,text,text,text,boolean,text,text,timestamptz,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_prepare_ttd3_handoff_5098(text,text,text,text,text,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_commit_ttd3_handoff_5098(text,text,text,text,text,text,text,boolean,text,text,timestamptz,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $$;
SET ROLE service_role;
DO $$
DECLARE rejected boolean; r jsonb; status text:='Draft Delivered — Manual Action Required';
BEGIN
 rejected:=false;
 BEGIN PERFORM public.studio_prepare_ttd3_handoff_5098('rec00000000000002','pub-2','Ready to Publish',status,'clock','token','signed-url');
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected OR EXISTS(SELECT 1 FROM public.tiktok_handoff_claims WHERE publish_id='pub-2')
 THEN RAISE EXCEPTION 'held output claim accepted'; END IF;
 IF NOT public.studio_prepare_ttd3_handoff_5098('rec00000000000001','pub-1','Ready to Publish',status,'clock','token','signed-url')
 THEN RAISE EXCEPTION 'eligible claim failed'; END IF;
 IF public.studio_prepare_ttd3_handoff_5098('rec00000000000001','pub-1','Ready to Publish',status,'second','token','signed-url')
 THEN RAISE EXCEPTION 'duplicate claim accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=true,review_status='Held',
 error_messages=error_messages||'{"concurrent_receipt":"keep","Output_Notes":"original and concurrent"}'::jsonb
 WHERE airtable_record_id='rec00000000000001';
 rejected:=false;
 BEGIN PERFORM public.studio_commit_ttd3_handoff_5098('rec00000000000001','pub-1','Ready to Publish',status,'wrong','token','signed-url',true,'gmail','sent',NULL,NULL,NULL);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'wrong lock accepted'; END IF;
 r:=public.studio_commit_ttd3_handoff_5098('rec00000000000001','pub-1','Ready to Publish',status,'clock','token','signed-url',true,'gmail','sent',NULL,NULL,NULL);
 IF r IS DISTINCT FROM '{"committed":true}'::jsonb THEN RAISE EXCEPTION 'noncompact ack'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE airtable_record_id='rec00000000000001'
 AND do_not_publish AND review_status='Held' AND NOT publish_retry_eligible
 AND error_messages->>'TikTok_Draft_Email_Sent_At'='clock'
 AND error_messages->>'Output_Notes'=E'original and concurrent\n\nsent'
 AND error_messages->>'Other_Provider_ID'='keep' AND error_messages->>'concurrent_receipt'='keep'
 AND length(error_messages->>'unrelated')=131072 AND NOT(error_messages ? 'Publish_Locked_By'))
 THEN RAISE EXCEPTION 'hold, append, identity or preservation failure'; END IF;
 rejected:=false;
 BEGIN PERFORM public.studio_commit_ttd3_handoff_5098('rec00000000000001','pub-1','Ready to Publish',status,'clock','token','signed-url',true,'gmail','sent',NULL,NULL,NULL);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'duplicate result accepted'; END IF;
 IF NOT public.studio_prepare_ttd3_handoff_5098('rec00000000000003','pub-3','Ready to Publish',status,'clock','token','signed-url')
 THEN RAISE EXCEPTION 'failure fixture claim failed'; END IF;
 r:=public.studio_commit_ttd3_handoff_5098('rec00000000000003','pub-3','Ready to Publish',status,'clock','token','signed-url',false,NULL,'ambiguous','2026-12-19T06:00:00Z','failed','synthetic');
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE airtable_record_id='rec00000000000003'
 AND publish_status='Failed' AND tiktok_draft_status='Retry Pending' AND publish_retry_eligible
 AND error_messages->>'TikTok_Draft_Response_JSON'='synthetic' AND NOT(error_messages ? 'TikTok_Draft_Email_Sent_At'))
 THEN RAISE EXCEPTION 'ambiguous provider failure parity lost'; END IF;
 IF public.studio_prepare_ttd3_handoff_5098('rec00000000000003','pub-3','Failed','Retry Pending','clock2','token','signed-url')
 THEN RAISE EXCEPTION 'ambiguous provider can resend'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
