\set ON_ERROR_STOP on
-- Hermetic synthetic row only. Exercise exact production function definition
-- with fixture-only hashes substituted for the first allowlisted identity.
\ir historical-mae-body-cas-3096.sql
\ir ../migrations/20261201_legacy_yt0_mae_3096.sql
SET timezone='UTC';
UPDATE public.content_profiles SET id='3d0d5221-9e53-4513-972c-67b70963a97d',airtable_record_id='recT2rbKX3MF7cVFU';
UPDATE public.platform_outputs SET id='a0272957-c450-4b2e-a839-111e522397eb',airtable_record_id='recom0qJxPDzuEBHa',
 content_profile_id='3d0d5221-9e53-4513-972c-67b70963a97d',content_item_airtable_id='recD20p1xMFgGAetk',
 output_number=10557,platform='YouTube',platform_output_type='YouTube Short',youtube_stage='Terminal Error',
 review_status='Approved',output_status='Approved for Publishing',publish_status='Ready to Publish',render_status='Rendered',
 publish_method='Automated',do_not_publish=false,auto_publish_enabled=true,publish_retry_eligible=false,
 scheduled_post_date='2026-11-30T09:31:00.000Z',studio_scheduled_at='2026-11-30T09:31:00.000Z',youtube_scheduled_publish_at='2026-11-30T09:31:00.000Z',
 aspect_ratio='9:16',selected_assets='{"aspect_ratio":"9:16"}',output_title='original',output_caption='original caption',
 error_messages=jsonb_build_object('Studio_3096_YT0_10557_Original_Ratio_Proof_v1',jsonb_build_object(
 'media_run','46588787325','historical_nonpublication_proved',false,'retry_authorized',false,'sha256','eeef09b391364d41040720f53df840ecea3c842205c00946720de889ee70dfff','original_approval','2026-11-17T03:20:10.145Z','source_request','recuV9OoDo5YxZF2q'),
 'Review_Decision_At','2026-11-17T03:20:10.145Z',
 'Publish_Error_Stage','YT0','YouTube_Error_Message','YT0 requires Output_Title and a completed Final_File_URL or Public_Publish_Asset_URL.',
 'YouTube_Package_Status','Failed','YouTube_Upload_Status','Failed','Publish_Locked_At','2026-11-17T11:32:01Z',
 'Publish_Attempt_Count',2,'Studio_Publish_Dispatch_Count',2);
DO $test$
DECLARE def text; old public.platform_outputs; n integer;
BEGIN
 IF has_function_privilege('anon','public.studio_3096_legacy_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_3096_legacy_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_3096_legacy_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
 SELECT * INTO STRICT old FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_3096_legacy_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'reserve','{}');
 IF n<>0 THEN RAISE EXCEPTION 'unverified fixture admitted'; END IF;
 def:=pg_get_functiondef('public.studio_3096_legacy_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure);
 def:=replace(def,'f47d8e7daea9aa74c085e45a9c38a611',md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at'])::text));
 def:=replace(def,'bc2e78269d16d1a566628d3f1afbb0ab',md5(old.error_messages::text));
 def:=replace(def,'2026-12-01T06:44:28.6363622Z',to_char(now()-interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 EXECUTE def;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE old public.platform_outputs; pending public.platform_outputs; v public.platform_outputs; receipt jsonb; n integer;
 op constant text:='legacy-yt0-mae-3096:recom0qJxPDzuEBHa:eeef09b391364d41040720f53df840ecea3c842205c00946720de889ee70dfff';
 k constant text:='Studio_3096_Legacy_YT0_MAE_Pending_v1';
BEGIN
 SELECT * INTO STRICT old FROM public.platform_outputs;
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050',
 'output_record_id','recom0qJxPDzuEBHa','profile_record_id','recT2rbKX3MF7cVFU','platform','YouTube','output_type','YouTube Short',
 'qualification_run','46588787325','qualification_commit','761d3755619a865cde2d09a409651cc2e0b43aa8',
 'historical_nonpublication_proved',false,'original_approval_at','2026-11-17T03:20:10.145Z',
 'original_scheduled_at','2026-11-30T09:31:00.000Z','planned_at',now(),'scheduled_for',now()+interval '2 hours',
 'time_zone','America/Chicago','owner_operation_id',op,'reservation_id','recom0qJxPDzuEBHa::'||op,'fencing_generation',7);
 SELECT count(*) INTO n FROM public.studio_3096_legacy_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'finalize',jsonb_set(receipt,'{state}','"committed"'));
 IF n<>0 THEN RAISE EXCEPTION 'unreserved finalization admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_legacy_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',jsonb_set(receipt,'{scheduled_for}',to_jsonb(now()+interval '5 minutes')));
 IF n<>0 THEN RAISE EXCEPTION 'near-term unsafe slot admitted'; END IF;
 UPDATE public.platform_outputs SET error_messages=error_messages||'{"concurrent_provider_stamp":true}';
 SELECT count(*) INTO n FROM public.studio_3096_legacy_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>0 THEN RAISE EXCEPTION 'concurrent provider stamp lost'; END IF;
 UPDATE public.platform_outputs SET error_messages=old.error_messages;
 SELECT count(*) INTO n FROM public.studio_3096_legacy_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'pending reservation failed'; END IF;
 SELECT * INTO STRICT pending FROM public.platform_outputs;
 IF pending.auto_publish_enabled IS DISTINCT FROM true OR pending.publish_retry_eligible OR pending.youtube_stage<>'Terminal Error'
 OR pending.error_messages-k IS DISTINCT FROM old.error_messages THEN RAISE EXCEPTION 'premature rearm'; END IF;
 receipt:=jsonb_set(receipt,'{state}','"committed"');
 SELECT count(*) INTO n FROM public.studio_3096_legacy_yt0_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',jsonb_set(receipt,'{fencing_generation}','8'));
 IF n<>0 THEN RAISE EXCEPTION 'generation change admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_legacy_yt0_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'final CAS failed'; END IF;
 SELECT * INTO STRICT v FROM public.platform_outputs;
 IF v.auto_publish_enabled IS DISTINCT FROM true OR v.publish_retry_eligible IS DISTINCT FROM true OR v.youtube_stage<>'YT0'
 OR v.error_messages->'Studio_3096_Historical_MAE_Receipt' IS DISTINCT FROM receipt
 OR v.error_messages->>'Publish_Attempt_Count'<>'2' OR v.error_messages->>'Studio_Publish_Dispatch_Count'<>'2'
 OR v.error_messages->>'Review_Decision_At' IS DISTINCT FROM old.error_messages->>'Review_Decision_At'
 OR v.error_messages->'Studio_3096_Legacy_YT0_Archive_v1'->'original_terminal_fields'->>'Publish_Locked_At' IS DISTINCT FROM old.error_messages->>'Publish_Locked_At'
 OR v.error_messages ? k OR v.published_at IS NOT NULL THEN RAISE EXCEPTION 'final state/history mismatch'; END IF;
END $test$;
RESET ROLE;
SELECT 'terminal YT0 exact reserve/finalize/negative/privilege contracts passed' AS result;
