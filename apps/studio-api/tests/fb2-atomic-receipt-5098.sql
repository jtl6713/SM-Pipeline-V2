\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,airtable_record_id text UNIQUE NOT NULL,platform text,
 publish_status text,fb_publish_status text,publish_next_retry_at timestamptz,publish_retry_eligible boolean,
 platform_publish_response jsonb,error_messages jsonb,do_not_publish boolean,review_status text);
GRANT SELECT,UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261219_fb2_atomic_receipt_5098.sql
INSERT INTO public.platform_outputs VALUES
 ('00000000-0000-0000-0000-000000000001','rec00000000000001','Facebook','Publishing','Publishing',NULL,false,NULL,
 jsonb_build_object('Publish_Locked_By','FB2','Publish_Locked_At','clock','unrelated',repeat('x',131072),'other_receipt','keep'),false,'Approved');
DO $$ BEGIN
 IF has_function_privilege('anon','public.studio_commit_fb2_receipt_5098(text,text,text,text,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_commit_fb2_receipt_5098(text,text,text,text,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_commit_fb2_receipt_5098(text,text,text,text,jsonb,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'wrong privileges'; END IF;
END $$;
SET ROLE service_role;
DO $$
DECLARE
 fingerprint text:=repeat('a',64);
 prepare_typed jsonb:=jsonb_build_object('platform_publish_response',jsonb_build_object('prepared_at','clock','fingerprint',fingerprint));
 prepare_delta jsonb:=jsonb_build_object('FB_Post_Fingerprint',fingerprint);
 accept_typed jsonb:='{"fb_publish_status":"Published Pending Finalize","publish_next_retry_at":null,"publish_retry_eligible":false,"platform_publish_response":{"id":"post"}}';
 accept_delta jsonb:='{"Platform_Post_ID":"post","Platform_Media_ID":"post","Publish_Locked_At":"","Publish_Locked_By":"","Publish_Error_Stage":"","Publish_Error_Message":"","FB_Publish_Status":"","Publish_Next_Retry_At":"","Publish_Retry_Eligible":""}';
 rejected boolean;
BEGIN
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb2_receipt_5098('rec00000000000001','old','', 'prepare',prepare_typed,prepare_delta);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'wrong clock'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=true WHERE airtable_record_id='rec00000000000001';
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb2_receipt_5098('rec00000000000001','clock','', 'prepare',prepare_typed,prepare_delta);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'hold bypass'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=false WHERE airtable_record_id='rec00000000000001';
 IF public.studio_commit_fb2_receipt_5098('rec00000000000001','clock','', 'prepare',prepare_typed,prepare_delta) IS DISTINCT FROM '{"committed":true}'::jsonb THEN RAISE EXCEPTION 'bad ack'; END IF;
 -- Simulate a concurrent hold and unrelated receipt after provider acceptance.
 UPDATE public.platform_outputs SET do_not_publish=true,review_status='Held',error_messages=error_messages||'{"concurrent":"keep"}' WHERE airtable_record_id='rec00000000000001';
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb2_receipt_5098('rec00000000000001','clock',repeat('b',64),'accepted',accept_typed,accept_delta);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'wrong fingerprint'; END IF;
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb2_receipt_5098('rec00000000000001','clock',fingerprint,'accepted',accept_typed,accept_delta||'{"Platform_Post_ID":"other"}');
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'wrong provider ID'; END IF;
 IF public.studio_commit_fb2_receipt_5098('rec00000000000001','clock',fingerprint,'accepted',accept_typed,accept_delta) IS DISTINCT FROM '{"committed":true}'::jsonb THEN RAISE EXCEPTION 'bad ack'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE airtable_record_id='rec00000000000001' AND do_not_publish
  AND review_status='Held' AND fb_publish_status='Published Pending Finalize'
  AND publish_status='Publishing' AND NOT publish_retry_eligible
  AND error_messages->>'Platform_Post_ID'='post' AND error_messages->>'other_receipt'='keep'
  AND error_messages->>'concurrent'='keep' AND length(error_messages->>'unrelated')=131072
  AND NOT(error_messages ? 'Publish_Locked_By')) THEN RAISE EXCEPTION 'parity or hold failure'; END IF;
 rejected:=false;
 BEGIN PERFORM public.studio_commit_fb2_receipt_5098('rec00000000000001','clock',fingerprint,'accepted',accept_typed,accept_delta);
 EXCEPTION WHEN OTHERS THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'receipt replay'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
