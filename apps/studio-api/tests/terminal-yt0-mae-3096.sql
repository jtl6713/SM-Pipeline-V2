\set ON_ERROR_STOP on
-- Hermetic synthetic row only. Exercise exact production function definition
-- with fixture-only hashes substituted for the first allowlisted identity.
\ir historical-mae-body-cas-3096.sql
\ir ../migrations/20261201_terminal_yt0_mae_3096.sql
SET timezone='UTC';
UPDATE public.content_profiles SET id='63c2e81b-0cd1-423d-a033-11366e69bdee',airtable_record_id='recgtK8Z7eNADNtVy';
UPDATE public.platform_outputs SET id='ed8fffaf-1642-458f-ad2e-7891ba3b660b',airtable_record_id='recHN7ouEz8n2OTGJ',
 content_profile_id='63c2e81b-0cd1-423d-a033-11366e69bdee',content_item_airtable_id='rec0pVwH7WyH7C09F',
 output_number=10569,platform='YouTube',platform_output_type='YouTube Short',youtube_stage='Terminal Error',
 review_status='Approved',output_status='Approved for Publishing',publish_status='Ready to Schedule',render_status='Rendered',
 publish_method='Automated',do_not_publish=false,auto_publish_enabled=false,publish_retry_eligible=false,
 scheduled_post_date='2026-11-20T21:30:00Z',studio_scheduled_at=NULL,youtube_scheduled_publish_at='2026-11-20T21:30:00Z',
 aspect_ratio='9:16',selected_assets='{"aspect_ratio":"9:16"}',output_title='original',output_caption='original caption',
 error_messages=jsonb_build_object('Studio_3096_YT0_Original_Ratio_Proof_v1',jsonb_build_object(
 'verified',true,'media_run','46571148037','owner_run','46569871748','fence_run','46568579161','record_id','recHN7ouEz8n2OTGJ',
 'historical_nonpublication_proved',false,'retry_authorized',false,'media',jsonb_build_object('sha256','2d48e9567a6195d27df4662e51b0037c8843b0d718f089c58748d4e3aaf1ea0e')),
 'SM_Factory_Supabase_Approval_Receipt',jsonb_build_object('approved_at','2026-11-20T07:08:07.140Z'),
 'Publish_Error_Stage','YT0','YouTube_Error_Message','YT0 requires Output_Title and a completed Final_File_URL or Public_Publish_Asset_URL.',
 'YouTube_Package_Status','Failed','YouTube_Upload_Status','Failed','Publish_Locked_At','2026-11-17T10:30:43Z',
 'Publish_Attempt_Count',2,'Studio_Publish_Dispatch_Count',15);
DO $test$
DECLARE def text; old public.platform_outputs; n integer;
BEGIN
 IF has_function_privilege('anon','public.studio_3096_terminal_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_3096_terminal_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_3096_terminal_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
 SELECT * INTO STRICT old FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_3096_terminal_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'reserve','{}');
 IF n<>0 THEN RAISE EXCEPTION 'unverified fixture admitted'; END IF;
 def:=pg_get_functiondef('public.studio_3096_terminal_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure);
 def:=replace(def,'79ba480cc4d2c0a50e1cdde59ddbe1d6',md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at'])::text));
 def:=replace(def,'b1929d26cac3e327fa174582ffda51d3',md5(old.error_messages::text));
 def:=replace(def,'2026-12-01T03:49:58.1966317Z',to_char(now()-interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 EXECUTE def;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE old public.platform_outputs; pending public.platform_outputs; v public.platform_outputs; receipt jsonb; n integer;
 op constant text:='terminal-yt0-mae-3096:recHN7ouEz8n2OTGJ:2d48e9567a6195d27df4662e51b0037c8843b0d718f089c58748d4e3aaf1ea0e';
 k constant text:='Studio_3096_Terminal_YT0_MAE_Pending_v1';
BEGIN
 SELECT * INTO STRICT old FROM public.platform_outputs;
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050',
 'output_record_id','recHN7ouEz8n2OTGJ','profile_record_id','recgtK8Z7eNADNtVy','platform','YouTube','output_type','YouTube Short',
 'qualification_run','46571148037','qualification_commit','e0a2de35bb572ea6054afa29dfcb2d869a3ceb60',
 'historical_nonpublication_proved',false,'original_approval_at','2026-11-20T07:08:07.140Z',
 'original_scheduled_at','2026-11-20T21:30:00Z','planned_at',now(),'scheduled_for',now()+interval '2 hours',
 'time_zone','America/New_York','owner_operation_id',op,'reservation_id','recHN7ouEz8n2OTGJ::'||op,'fencing_generation',7);
 SELECT count(*) INTO n FROM public.studio_3096_terminal_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'finalize',jsonb_set(receipt,'{state}','"committed"'));
 IF n<>0 THEN RAISE EXCEPTION 'unreserved finalization admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_terminal_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',jsonb_set(receipt,'{scheduled_for}',to_jsonb(now()+interval '5 minutes')));
 IF n<>0 THEN RAISE EXCEPTION 'near-term unsafe slot admitted'; END IF;
 UPDATE public.platform_outputs SET error_messages=error_messages||'{"concurrent_provider_stamp":true}';
 SELECT count(*) INTO n FROM public.studio_3096_terminal_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>0 THEN RAISE EXCEPTION 'concurrent provider stamp lost'; END IF;
 UPDATE public.platform_outputs SET error_messages=old.error_messages;
 SELECT count(*) INTO n FROM public.studio_3096_terminal_yt0_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'pending reservation failed'; END IF;
 SELECT * INTO STRICT pending FROM public.platform_outputs;
 IF pending.auto_publish_enabled OR pending.publish_retry_eligible OR pending.youtube_stage<>'Terminal Error'
 OR pending.error_messages-k IS DISTINCT FROM old.error_messages THEN RAISE EXCEPTION 'premature rearm'; END IF;
 receipt:=jsonb_set(receipt,'{state}','"committed"');
 SELECT count(*) INTO n FROM public.studio_3096_terminal_yt0_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',jsonb_set(receipt,'{fencing_generation}','8'));
 IF n<>0 THEN RAISE EXCEPTION 'generation change admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_terminal_yt0_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'final CAS failed'; END IF;
 SELECT * INTO STRICT v FROM public.platform_outputs;
 IF v.auto_publish_enabled IS DISTINCT FROM true OR v.publish_retry_eligible IS DISTINCT FROM true OR v.youtube_stage<>'YT0'
 OR v.error_messages->'Studio_3096_Historical_MAE_Receipt' IS DISTINCT FROM receipt
 OR v.error_messages->>'Publish_Attempt_Count'<>'2' OR v.error_messages->>'Studio_Publish_Dispatch_Count'<>'15'
 OR v.error_messages->'SM_Factory_Supabase_Approval_Receipt' IS DISTINCT FROM old.error_messages->'SM_Factory_Supabase_Approval_Receipt'
 OR v.error_messages->'Studio_3096_Terminal_YT0_Archive_v1'->'original_terminal_fields'->>'Publish_Locked_At' IS DISTINCT FROM old.error_messages->>'Publish_Locked_At'
 OR v.error_messages ? k OR v.published_at IS NOT NULL THEN RAISE EXCEPTION 'final state/history mismatch'; END IF;
END $test$;
RESET ROLE;
SELECT 'terminal YT0 exact reserve/finalize/negative/privilege contracts passed' AS result;
