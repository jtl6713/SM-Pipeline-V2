-- Hermetic schema mirrors only columns used by the CAS; no production credentials.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY,airtable_record_id text,content_item_id uuid,content_profile_id uuid,
 platform text,studio_output_type text,format text,output_status text,render_status text,
 review_status text,publish_status text,do_not_publish boolean,auto_publish_enabled boolean,
 test_run_id text,publish_hold_reason text,studio_scheduled_at timestamptz,
 youtube_scheduled_publish_at timestamptz,scheduled_post_date timestamptz,production_approved_at timestamptz,
 published_at timestamptz,platform_post_url text,platform_publish_response jsonb,final_file_url text,
 studio_preview_url text,publish_asset_url text,remotion_job_id text,remotion_props jsonb,
 remotion_props_text text GENERATED ALWAYS AS (remotion_props::text) STORED,
 selected_assets jsonb,render_clip_list jsonb,error_messages jsonb,updated_at timestamptz);
CREATE TABLE public.content_items(id uuid PRIMARY KEY,airtable_record_id text,content_profile_id uuid,production_request_id uuid);
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text,production_job jsonb);
CREATE TABLE public.production_request_outputs(id uuid PRIMARY KEY,production_request_id uuid,platform_output_id uuid,
 content_item_id uuid,platform text,output_type text,enabled boolean);
CREATE TABLE public.studio_story_narration_claims(claim_token uuid PRIMARY KEY,state text,output_record_id text,content_record_id text,
 profile_id uuid,fingerprint text,normalized_sha256 text,provider_receipt jsonb);
\ir ../migrations/20261204_qa_story_terminal_retry_2853.sql
DO $test$
DECLARE
  o constant uuid:='11111111-1111-4111-8111-111111111111';
  parent constant uuid:='22222222-2222-4222-8222-222222222222';
  profile constant uuid:='33333333-3333-4333-8333-333333333333';
  req constant uuid:='44444444-4444-4444-8444-444444444444';
  token constant uuid:='55555555-5555-4555-8555-555555555555';
  legacy constant timestamptz:='2026-11-26 05:38:49+00';
  reserved timestamptz:=clock_timestamp()+interval '10 days';
  snap jsonb; audit jsonb; proof jsonb; n int;
BEGIN
  IF has_function_privilege('anon','public.studio_qa_story_terminal_retry_v1(jsonb,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.studio_qa_story_terminal_retry_v1(jsonb,jsonb)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.studio_qa_story_terminal_retry_v1(jsonb,jsonb)','EXECUTE')
  THEN RAISE EXCEPTION 'unsafe execute grants'; END IF;
  INSERT INTO public.production_requests VALUES(req,'recWz4cmYNpDuxbsy','{"job_id":"spj-test","step":"render"}');
  INSERT INTO public.content_items VALUES(parent,'rec4dPzGEJe0WbZpv',profile,req);
  INSERT INTO public.production_request_outputs VALUES(gen_random_uuid(),req,o,parent,'Facebook','Story',true);
  proof:=jsonb_build_object('state','verified','provenance_version',1,'sha256',repeat('b',64),
    'fingerprint',repeat('a',64),'claim_token',token,'provider_receipt','{"provider":"elevenlabs","request_id":"test"}'::jsonb);
  INSERT INTO public.studio_story_narration_claims VALUES(token,'verified','recGIBxhrpFsFmOId',
    'rec4dPzGEJe0WbZpv',profile,repeat('a',64),repeat('b',64),proof->'provider_receipt');
  INSERT INTO public.platform_outputs(id,airtable_record_id,content_item_id,content_profile_id,platform,studio_output_type,
    output_status,render_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,production_approved_at,
    remotion_job_id,remotion_props,selected_assets,render_clip_list,error_messages,updated_at)
  VALUES(o,'recGIBxhrpFsFmOId',parent,profile,'Facebook','Story','In Production','Failed','Not Ready',false,false,
    reserved,legacy,'job-test-20261204-abcdef','{"durationInFrames":300}','{"target_total_frames":300}','[{"durationFrames":300}]',
    jsonb_build_object('Remotion_Error_Message','read ECONNRESET','Remotion_Status_URL','https://render.chicagoshining.com/status/job-test-20261204-abcdef',
      'Studio_Story_Voiceover_Receipt_JSON',proof,'Music_URL','original-music'),clock_timestamp());
  SELECT to_jsonb(p) INTO snap FROM public.platform_outputs p WHERE p.id=o;
  audit:=jsonb_build_object('signature','QA-RENDER-TERMINAL-RETRY-v1','paid_synthesis_authorized',false,
    'output_record_id','recGIBxhrpFsFmOId','request_record_id','recWz4cmYNpDuxbsy','producer_job_id','spj-test',
    'failed_job_id','job-test-20261204-abcdef','failure_kind','connection_reset','previous_error','read ECONNRESET',
    'source_revision_sha256',repeat('c',64),'narration_sha256',repeat('b',64),'fingerprint',repeat('a',64),
    'claim_token',token,'checked_at',clock_timestamp());
  SELECT count(*) INTO n FROM public.studio_qa_story_terminal_retry_v1(snap,audit||'{"failure_kind":"unknown_exit_code"}');
  IF n<>0 THEN RAISE EXCEPTION 'unknown failure admitted'; END IF;
  UPDATE public.platform_outputs SET review_status='Approved' WHERE id=o;
  SELECT count(*) INTO n FROM public.studio_qa_story_terminal_retry_v1(snap,audit);
  IF n<>0 THEN RAISE EXCEPTION 'concurrent approval changed'; END IF;
  UPDATE public.platform_outputs SET review_status=NULL WHERE id=o;
  UPDATE public.production_request_outputs SET enabled=false WHERE platform_output_id=o;
  SELECT count(*) INTO n FROM public.studio_qa_story_terminal_retry_v1(snap,audit);
  IF n<>0 THEN RAISE EXCEPTION 'disabled destination admitted'; END IF;
  UPDATE public.production_request_outputs SET enabled=true WHERE platform_output_id=o;
  UPDATE public.studio_story_narration_claims SET state='failed' WHERE claim_token=token;
  SELECT count(*) INTO n FROM public.studio_qa_story_terminal_retry_v1(snap,audit);
  IF n<>0 THEN RAISE EXCEPTION 'unverified narration admitted'; END IF;
  UPDATE public.studio_story_narration_claims SET state='verified' WHERE claim_token=token;
  UPDATE public.platform_outputs SET error_messages=error_messages||'{"concurrent":"edit"}' WHERE id=o;
  SELECT count(*) INTO n FROM public.studio_qa_story_terminal_retry_v1(snap,audit);
  IF n<>0 THEN RAISE EXCEPTION 'bag edit ignored'; END IF;
  UPDATE public.platform_outputs SET error_messages=error_messages-'concurrent' WHERE id=o;
  SELECT count(*) INTO n FROM public.studio_qa_story_terminal_retry_v1(snap,audit);
  IF n<>1 THEN RAISE EXCEPTION 'positive exact retry failed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE id=o
    AND render_status='Waiting in Render Queue' AND remotion_job_id IS NULL
    AND remotion_props IS NULL AND remotion_props_text IS NULL AND review_status IS NULL
    AND output_status='In Production' AND publish_status='Not Ready' AND NOT auto_publish_enabled
    AND production_approved_at=legacy AND scheduled_post_date=reserved
    AND selected_assets=snap->'selected_assets' AND render_clip_list=snap->'render_clip_list'
    AND error_messages->'Studio_Story_Voiceover_Receipt_JSON'=proof
    AND error_messages->'Studio_QA_Terminal_Render_Retry_v1'=audit
    AND error_messages->>'Music_URL'='original-music')
  THEN RAISE EXCEPTION 'retry mutated protected evidence'; END IF;
  UPDATE public.platform_outputs SET render_status='Failed',remotion_job_id='job-second-20261204-abcdef',
    remotion_props='{"durationInFrames":300}',error_messages=error_messages||'{"Remotion_Error_Message":"read ECONNRESET"}'
    WHERE id=o;
  SELECT to_jsonb(p) INTO snap FROM public.platform_outputs p WHERE p.id=o;
  SELECT count(*) INTO n FROM public.studio_qa_story_terminal_retry_v1(snap,audit||'{"failed_job_id":"job-second-20261204-abcdef"}');
  IF n<>0 THEN RAISE EXCEPTION 'second terminal retry admitted'; END IF;
  RAISE NOTICE 'QA_STORY_TERMINAL_RETRY_SQL=PASS';
END;
$test$;
