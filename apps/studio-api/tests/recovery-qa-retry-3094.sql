\set ON_ERROR_STOP on
-- Isolated fixture, after the existing canonical render-ledger SQL suite.
ALTER TABLE public.platform_outputs ADD COLUMN selected_assets jsonb,
 ADD COLUMN selected_clip_count integer, ADD COLUMN output_caption text, ADD COLUMN thumbnail_url text,
 ADD COLUMN platform_publish_response jsonb, ADD COLUMN platform_publish_response_text text,
 ADD COLUMN publish_retry_eligible boolean, ADD COLUMN publish_hold_release_actor text,
 ADD COLUMN publish_hold_release_note text, ADD COLUMN publish_hold_released_at timestamptz;
ALTER TABLE public.content_items ADD COLUMN content_profile_id uuid;
ALTER TABLE public.production_requests ADD COLUMN master_assets jsonb,
 ADD COLUMN master_asset_status text, ADD COLUMN output_plan_status text, ADD COLUMN output_plan jsonb;
CREATE TABLE public.production_request_outputs(production_request_id uuid,content_item_id uuid,
 platform_output_id uuid,platform text,output_type text,enabled boolean);
CREATE TABLE public.platform_output_hold_events(output_uuid uuid,operation text,reason text,source text);
GRANT SELECT ON public.production_request_outputs,public.platform_output_hold_events TO service_role;
\ir ../migrations/20261213_quality_complete_fanout_lifecycle_gate.sql
\ir ../migrations/20261213_quality_fanout_service_role_execute.sql
\ir ../migrations/20261213_recovery_qa_retry_3094.sql
-- Reproduce Supabase's production default ACL before applying hardening.
GRANT ALL ON public.studio_3094_qa_retry_history TO service_role;
\ir ../migrations/20261213_recovery_qa_retry_audit_acl_3094.sql
DO $$ BEGIN
 IF has_function_privilege('anon','public.studio_3094_retry_qa(text,uuid,uuid,jsonb,jsonb,timestamptz,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_3094_release_verified_review(uuid,uuid,jsonb,jsonb)','EXECUTE')
 OR has_table_privilege('service_role','public.studio_3094_qa_retry_history','UPDATE')
 OR has_table_privilege('service_role','public.studio_3094_qa_retry_history','DELETE')
 THEN RAISE EXCEPTION 'QA retry/release privilege regression'; END IF;
END $$;
BEGIN;
DO $test$
DECLARE a uuid:='91000000-0000-4000-8000-000000000001';
 c uuid:='91000000-0000-4000-8000-000000000002';
 parent uuid:='91000000-0000-4000-8000-000000000003';
 req uuid:='91000000-0000-4000-8000-000000000004';
 prof uuid:='91000000-0000-4000-8000-000000000005';
 j text:='job-20261213120000-12345678-1234567890abcdef1234567890abcdef';
 rec text:='rec00000000000910'; key text; proof jsonb; media jsonb; qa jsonb; oldqa jsonb; snap jsonb; res jsonb;
 oldtime timestamptz:=clock_timestamp()-interval '45 minutes';
 hold text:='Recovery fanout requires separate safety verification before publishing.';
BEGIN
 key:='studio/previews/'||rec||'/jobs/'||j||'.mp4';
 proof:=jsonb_build_object('ok',true,'status','completed','schema','studio.selected-photo-terminal.1',
 'job_id',j,'claim_id',c,'artifact',jsonb_build_object('sha256',repeat('a',64),'size_bytes',5000));
 media:=jsonb_build_object('job_id',j,'sha256',repeat('a',64),'size_bytes',5000,'renderer_terminal_proof',proof,
 'preview_url','https://media.chicagoshining.com/'||key,'drive_file_id','fixture-drive');
 INSERT INTO public.production_requests(id,airtable_record_id,promoted_content_item_id,request_status,production_job,master_assets,master_asset_status,output_plan_status,output_plan)
 VALUES(req,'rec00000000000911',parent,'Promoted','{"step":"done"}',
 '[{"id":"asset1","media_asset_record_id":"rec00000000000912","source":"idea_photo_wait","google_drive_file_id":"master-drive"}]',
 'Ready','Ready','{"schema_version":"item4.output-plan.1","items":[{"platform":"Instagram","output_type":"Reel","enabled":true}]}');
 INSERT INTO public.content_items(id,airtable_record_id,production_request_id,content_profile_id) VALUES(parent,'rec00000000000913',req,prof);
 INSERT INTO public.platform_outputs(id,content_item_id,content_profile_id,airtable_record_id,platform,studio_output_type,
 output_status,render_status,publish_status,auto_publish_enabled,do_not_publish,publish_hold_source,publish_hold_actor,publish_hold_reason,
 output_caption,thumbnail_url,selected_assets,selected_clip_count,remotion_job_id,final_file_url,studio_preview_url,error_messages,scheduled_post_date)
 VALUES(a,parent,prof,rec,'Instagram','Reel','In Production','Rendered','Not Ready',false,true,'pipeline','system',hold,
 'fixture caption','https://media.chicagoshining.com/cover.jpg',
 '{"authority":"studio_owner_uploaded_exact_source","selection_status":"Selected","production_request_record_id":"rec00000000000911","selected_clips":[{"url":"https://media.chicagoshining.com/source.jpg","source_asset_id":"asset1","media_asset_record_id":"rec00000000000912"}]}',1,j,
 'https://drive.google.com/file/d/fixture-drive/view','https://media.chicagoshining.com/'||key,
 jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object('state','settled','claim_id',c,'job_id',j),
 'Studio_Preview_R2_Key',key,'Studio_Media_Contract_Receipt_JSON',media,'Publish_Hold_Reason',hold),
 '2027-01-02T10:00:00Z');
 INSERT INTO public.production_request_outputs VALUES(req,parent,a,'Instagram','Reel',true);
 UPDATE public.platform_outputs SET output_status='Ready for Review' WHERE id=a;
 INSERT INTO public.platform_output_hold_events VALUES(a,'held',hold,'pipeline');
 qa:=jsonb_build_object('schema','studio.render-qa.1','claim_id',c,'job_id',j,'output_id',a,
 'status','technical_verified','reason','independent_preview_sha256_match','preview_bytes_verified',true,
 'publishing_authorized',false,'creative_approval',false,'sha256',repeat('a',64),'size_bytes',5000,'preview_key',key);
 oldqa:=(qa-'sha256'-'size_bytes'-'preview_key')||'{"status":"needs_review","reason":"preview_verification_unavailable","preview_bytes_verified":false}';
 INSERT INTO public.studio_render_claims_4403(claim_id,output_id,state,source_snapshot,payload,job_id,attached_at,settled_at,terminal_proof,qa_checked_at,qa_receipt)
 VALUES(c,a,'settled','{}','{}',j,oldtime,oldtime,proof,oldtime,oldqa);
 SELECT to_jsonb(o) INTO snap FROM public.platform_outputs o WHERE id=a;
 res:=public.studio_3094_release_verified_review(a,c,snap,qa);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified release'; END IF;
 res:=public.studio_3094_retry_qa('ordinary',a,c,snap,oldqa,oldtime,proof,qa||'{"sha256":"wrong"}');
 IF res->>'accepted' IS DISTINCT FROM 'false'
 OR (SELECT qa_receipt FROM public.studio_render_claims_4403 WHERE claim_id=c) IS DISTINCT FROM oldqa
 OR EXISTS(SELECT 1 FROM public.studio_3094_qa_retry_history WHERE claim_id=c)
 THEN RAISE EXCEPTION 'invalid QA retry mutated evidence'; END IF;
 res:=public.studio_3094_retry_qa('ordinary',a,c,snap,oldqa,oldtime,proof,qa);
 IF res->>'accepted' IS DISTINCT FROM 'true'
 OR NOT EXISTS(SELECT 1 FROM public.studio_3094_qa_retry_history WHERE claim_id=c AND prior_receipt=oldqa AND receipt=qa AND attempt=1)
 OR (SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a) IS DISTINCT FROM snap
 THEN RAISE EXCEPTION 'historical QA retry failed %',res; END IF;
 res:=public.studio_3094_retry_qa('ordinary',a,c,snap,oldqa,oldtime,proof,qa);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'retry replay accepted'; END IF;
 INSERT INTO public.platform_output_hold_events VALUES(a,'held','copyright','operator');
 res:=public.studio_3094_release_verified_review(a,c,snap,qa);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'protected hold bypass'; END IF;
 DELETE FROM public.platform_output_hold_events WHERE output_uuid=a AND reason='copyright';
 UPDATE public.production_request_outputs SET enabled=false WHERE platform_output_id=a;
 res:=public.studio_3094_release_verified_review(a,c,snap,qa);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'incomplete fanout bypass'; END IF;
 UPDATE public.production_request_outputs SET enabled=true WHERE platform_output_id=a;
 res:=public.studio_3094_release_verified_review(a,c,snap,qa);
 IF res->>'accepted' IS DISTINCT FROM 'true' OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE id=a
 AND do_not_publish IS FALSE AND auto_publish_enabled IS FALSE AND publish_retry_eligible IS FALSE
 AND review_status IS NULL AND output_status='Ready for Review' AND publish_status='Not Ready'
 AND scheduled_post_date='2027-01-02T10:00:00Z' AND studio_scheduled_at IS NULL AND published_at IS NULL
 AND publish_hold_release_actor='quality-agent-3094')
 THEN RAISE EXCEPTION 'review-only release failed %',res; END IF;
END $test$;
ROLLBACK;
SELECT '3094_QA_RETRY_REVIEW_RELEASE_CONTRACT_PASS' AS proof;
