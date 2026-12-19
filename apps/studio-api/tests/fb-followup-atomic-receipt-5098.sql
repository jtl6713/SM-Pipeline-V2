\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,airtable_record_id text UNIQUE NOT NULL,platform text,
 publish_status text,fb_publish_status text,publish_next_retry_at timestamptz,publish_retry_eligible boolean,
 output_status text,published_at timestamptz,platform_post_url text,platform_publish_response jsonb,
 error_messages jsonb,do_not_publish boolean,review_status text);
GRANT SELECT,UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261219_fb_followup_atomic_receipt_5098.sql
INSERT INTO public.platform_outputs VALUES
 ('00000000-0000-0000-0000-000000000001','rec00000000000001','Facebook','Publishing','Reconcile Pending',NULL,false,'Ready',NULL,NULL,NULL,
 jsonb_build_object('Publish_Locked_By','FB2R','Publish_Locked_At','clock','FB_Post_Fingerprint','fp','unrelated',repeat('x',131072),'other_receipt','keep'),true,'Held'),
 ('00000000-0000-0000-0000-000000000002','rec00000000000002','Facebook','Publishing','Published Pending Finalize',NULL,false,'Ready',NULL,NULL,NULL,
 '{"Publish_Locked_By":"FB3","Publish_Locked_At":"clock","FB_Post_Fingerprint":"fp","Platform_Post_ID":"post","concurrent":"keep"}',true,'Held');
DO $$ BEGIN
 IF has_function_privilege('anon','public.studio_commit_fb_followup_5098(text,text,text,text,text,text,text,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_commit_fb_followup_5098(text,text,text,text,text,text,text,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_commit_fb_followup_5098(text,text,text,text,text,text,text,jsonb,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'wrong privileges'; END IF;
END $$;
SET ROLE service_role;
DO $$
DECLARE
 common_delta jsonb:='{"Publish_Locked_At":"","Publish_Locked_By":"","FB_Publish_Status":"","Publish_Next_Retry_At":"","Publish_Retry_Eligible":"","Publish_Error_Stage":"","Publish_Error_Message":""}';
 recon_typed jsonb:='{"fb_publish_status":"Published Pending Finalize","publish_next_retry_at":null,"publish_retry_eligible":false,"platform_post_url":"https://example.test/p"}';
 recon_delta jsonb:=common_delta||'{"Platform_Post_ID":"post","Platform_Media_ID":"post","Platform_Post_URL":"","FB_Reconcile_Response_JSON":"{\"data\":[{\"id\":\"post\"}]}"}';
 final_typed jsonb:='{"fb_publish_status":"Published","publish_status":"Published","output_status":"Published","published_at":"2026-12-19T04:00:00Z","platform_post_url":"https://example.test/p","platform_publish_response":{"id":"post","permalink_url":"https://example.test/p"},"publish_next_retry_at":null,"publish_retry_eligible":false}';
 final_delta jsonb:=common_delta||'{"Publish_Status":"","Output_Status":"","Published_At":"","Platform_Post_URL":"","Manual_Completion_Status":"Not Required","Manual_Fallback_Required":false}';
 rejected boolean;
BEGIN
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb_followup_5098('rec00000000000001','FB2R','bad','','fp','Reconcile Pending','Publishing',recon_typed,recon_delta);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'wrong clock'; END IF;
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb_followup_5098('rec00000000000001','FB2R','clock','','fp','Reconcile Pending','Publishing',recon_typed,recon_delta||'{"Platform_Post_ID":"other"}');
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'wrong provider match'; END IF;
 IF public.studio_commit_fb_followup_5098('rec00000000000001','FB2R','clock','','fp','Reconcile Pending','Publishing',recon_typed,recon_delta) IS DISTINCT FROM '{"committed":true}'::jsonb THEN RAISE EXCEPTION 'bad ack'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE airtable_record_id='rec00000000000001' AND do_not_publish AND review_status='Held'
 AND fb_publish_status='Published Pending Finalize' AND publish_status='Publishing'
 AND error_messages->>'Platform_Post_ID'='post' AND error_messages->>'other_receipt'='keep' AND length(error_messages->>'unrelated')=131072)
 THEN RAISE EXCEPTION 'FB2R parity'; END IF;
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb_followup_5098('rec00000000000002','FB3','clock','bad','fp','Published Pending Finalize','Publishing',final_typed,final_delta);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'wrong prior post id'; END IF;
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb_followup_5098('rec00000000000002','FB3','clock','post','fp','Published Pending Finalize','Publishing',final_typed||'{"do_not_publish":false}',final_delta);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'hold modification'; END IF;
 IF public.studio_commit_fb_followup_5098('rec00000000000002','FB3','clock','post','fp','Published Pending Finalize','Publishing',final_typed,final_delta) IS DISTINCT FROM '{"committed":true}'::jsonb THEN RAISE EXCEPTION 'bad ack'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE airtable_record_id='rec00000000000002' AND do_not_publish AND review_status='Held'
 AND fb_publish_status='Published' AND publish_status='Published' AND output_status='Published' AND error_messages->>'Platform_Post_ID'='post'
 AND error_messages->>'concurrent'='keep' AND NOT(error_messages ? 'Publish_Locked_By'))
 THEN RAISE EXCEPTION 'FB3 parity'; END IF;
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb_followup_5098('rec00000000000002','FB3','clock','post','fp','Published Pending Finalize','Publishing',final_typed,final_delta);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'stale replay'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
