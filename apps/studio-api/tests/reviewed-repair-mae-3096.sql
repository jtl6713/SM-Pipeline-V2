\set ON_ERROR_STOP on
-- Isolated PostgreSQL fixture; never run against production.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY,airtable_record_id text,output_number integer,content_profile_id uuid,content_item_id uuid,
 platform text,platform_output_type text,render_status text,output_status text,review_status text,publish_status text,publish_method text,
 do_not_publish boolean,auto_publish_enabled boolean,publish_hold_reason text,final_file_url text,studio_preview_url text,
 publish_asset_url text,render_total_frames integer,selected_assets jsonb,remotion_props jsonb,published_at timestamptz,
 platform_post_url text,platform_publish_response jsonb,test_run_id text,publish_next_retry_at timestamptz,
 youtube_scheduled_publish_at timestamptz,scheduled_post_date timestamptz,studio_scheduled_at timestamptz,
 error_messages jsonb,updated_at timestamptz);
GRANT USAGE ON SCHEMA public TO service_role,anon,authenticated;
GRANT SELECT,UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261129_reviewed_repair_mae_3096.sql
DO $$
BEGIN
 IF has_function_privilege('anon','public.studio_3096_reviewed_repair_mae_cas(timestamptz,jsonb,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_3096_reviewed_repair_mae_cas(timestamptz,jsonb,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_3096_reviewed_repair_mae_cas(timestamptz,jsonb,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'invalid function grants'; END IF;
END $$;
INSERT INTO public.platform_outputs(id,airtable_record_id,output_number,content_profile_id,content_item_id,
 platform,platform_output_type,render_status,output_status,review_status,publish_status,publish_method,
 do_not_publish,auto_publish_enabled,publish_hold_reason,final_file_url,studio_preview_url,render_total_frames,
 selected_assets,remotion_props,scheduled_post_date,studio_scheduled_at,updated_at,error_messages)
VALUES('579c89fc-e7a1-4c63-91d5-6e3d6f3757b6','recVBua7DyEmUQs8X',11195,
 '3d0d5221-9e53-4513-972c-67b70963a97d','f90567ef-afa0-46d3-9aba-65b99d4170ca',
 'Instagram','Instagram Reel','Rendered','Approved for Publishing','Approved','Ready to Schedule','Automated',
 false,false,'Music duration not verified; repair before rendering.',
 'https://drive.google.com/file/d/1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9/view',
 'https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1.mp4',
 900,'{"target_total_frames":900}','{"durationInFrames":900}','2026-11-29 04:06:00+00','2026-11-29 04:06:00+00',now()-interval '1 minute',
 jsonb_build_object('large_prior_metadata',repeat('a',66000),'Studio_3096_Reviewed_Repair_Candidate_v1',
 jsonb_build_object('candidate_bound',true,'review_accepted_in_owner_chat',true,
 'candidate_sha256','4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1',
 'candidate_drive_file_id','1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9',
 'candidate_preview_url','https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1.mp4',
 'issue_comment_id','7261295345','encoded_readback_run_id','46301410329',
 'review_provenance','owner_chat_acceptance_not_authenticated_factory_submission','mae_committed',false,
 'publication_authorized_by_this_receipt',false,'recorded_at',now()-interval '1 hour'),
 'Studio_3096_Pre_Repair_Archive_v1',jsonb_build_object('prior_factory_approval',jsonb_build_object(
 'request_id','870162cd-7e8c-44b8-9fce-3aecbb1cfe52','actor_provenance','authenticated_factory_submission',
 'output_record_id','recVBua7DyEmUQs8X','profile_record_id','recT2rbKX3MF7cVFU')),
 'Studio_Media_Contract_Receipt_JSON',jsonb_build_object('sha256','4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1',
 'drive_file_id','1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9',
 'preview_url','https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1.mp4',
 'contract',jsonb_build_object('frames',900),'encoded',jsonb_build_object('encoded_frames',900))::text));
SET ROLE service_role;
DO $$
DECLARE
 o public.platform_outputs%ROWTYPE; prior jsonb; receipt jsonb; n integer;
 k constant text:='Studio_3096_Reviewed_Repair_Candidate_v1';
BEGIN
 SELECT * INTO o FROM public.platform_outputs;
 prior:=o.error_messages;
 receipt:=jsonb_build_object('version','3096-reviewed-repair-mae-v1','output_record_id',o.airtable_record_id,
 'profile_record_id','recT2rbKX3MF7cVFU','candidate_sha256',prior->k->>'candidate_sha256',
 'time_zone','America/Chicago','original_scheduled_at',o.scheduled_post_date,'planned_at',clock_timestamp(),
 'scheduled_for',clock_timestamp()+interval '2 hours','reservation_id','fixture-reservation','fencing_generation',3,'state','pending_commit');
 SELECT count(*) INTO n FROM public.studio_3096_reviewed_repair_mae_cas(o.updated_at,prior,'finalize',receipt);
 IF n<>0 THEN RAISE EXCEPTION 'finalize before reserve accepted'; END IF;
 UPDATE public.platform_outputs SET error_messages=error_messages||'{"Publish_Locked_By":"unexpected"}';
 SELECT count(*) INTO n FROM public.studio_3096_reviewed_repair_mae_cas(o.updated_at,prior,'reserve',receipt);
 IF n<>0 THEN RAISE EXCEPTION 'stale bag accepted'; END IF;
 UPDATE public.platform_outputs SET error_messages=prior;
 SELECT count(*) INTO n FROM public.studio_3096_reviewed_repair_mae_cas(o.updated_at,prior,'reserve',receipt||'{"candidate_sha256":"wrong"}');
 IF n<>0 THEN RAISE EXCEPTION 'wrong media accepted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_reviewed_repair_mae_cas(o.updated_at,prior,'reserve',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'pending exact CAS failed'; END IF;
 SELECT * INTO o FROM public.platform_outputs;
 IF o.auto_publish_enabled OR o.publish_hold_reason IS NULL OR o.error_messages->k->>'mae_committed'<>'false'
 THEN RAISE EXCEPTION 'pending write opened publication'; END IF;
 receipt:=receipt||jsonb_build_object('state','committed','committed_timestamp',clock_timestamp());
 SELECT count(*) INTO n FROM public.studio_3096_reviewed_repair_mae_cas(o.updated_at,o.error_messages,'finalize',receipt||'{"fencing_generation":4}');
 IF n<>0 THEN RAISE EXCEPTION 'wrong ledger fence accepted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_reviewed_repair_mae_cas(o.updated_at,o.error_messages,'finalize',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'exact committed CAS failed'; END IF;
 SELECT * INTO o FROM public.platform_outputs;
 IF NOT o.auto_publish_enabled OR o.publish_hold_reason IS NOT NULL OR o.publish_asset_url IS DISTINCT FROM o.studio_preview_url
 OR o.error_messages->k->>'mae_committed'<>'true'
 OR o.error_messages->k->'schedule_receipt'->>'state'<>'committed'
 OR o.published_at IS NOT NULL OR o.platform_post_url IS NOT NULL
 OR o.error_messages->'Studio_3096_Pre_Repair_Archive_v1' IS DISTINCT FROM prior->'Studio_3096_Pre_Repair_Archive_v1'
 OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt'
 THEN RAISE EXCEPTION 'final state invalid'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_reviewed_repair_mae_cas(o.updated_at,o.error_messages,'finalize',receipt);
 IF n<>0 THEN RAISE EXCEPTION 'replay accepted'; END IF;
END $$;
RESET ROLE;
SELECT 'reviewed_repair_mae_contract_pass' AS result;
