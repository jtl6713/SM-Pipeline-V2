\set ON_ERROR_STOP on
\ir outage-mae-body-cas-3159.sql
ALTER TABLE public.platform_outputs ADD COLUMN content_item_airtable_id text;
ALTER TABLE public.platform_outputs ADD COLUMN studio_output_type text;
ALTER TABLE public.platform_outputs ADD COLUMN aspect_ratio text;
ALTER TABLE public.platform_outputs ADD COLUMN output_title text;
ALTER TABLE public.platform_outputs ADD COLUMN output_caption text;
ALTER TABLE public.platform_outputs ADD COLUMN studio_preview_url text;
ALTER TABLE public.platform_outputs ADD COLUMN selected_assets jsonb;
ALTER TABLE public.platform_outputs ADD COLUMN render_clip_list jsonb;
ALTER TABLE public.platform_outputs ADD COLUMN selected_clip_count integer;
ALTER TABLE public.platform_outputs ADD COLUMN image_count integer;
ALTER TABLE public.platform_outputs ADD COLUMN image_output_selected boolean;
ALTER TABLE public.platform_outputs ADD COLUMN studio_effective_voiceover_mode text;
ALTER TABLE public.platform_outputs ADD COLUMN studio_effective_background_music_mode text;
ALTER TABLE public.platform_outputs ADD COLUMN platform_publish_response_text text;
ALTER TABLE public.platform_outputs ADD COLUMN publish_retry_eligible boolean;
ALTER TABLE public.platform_outputs ADD COLUMN ig_carousel_status text;
ALTER TABLE public.platform_outputs ADD COLUMN fb_publish_status text;
ALTER TABLE public.platform_outputs ADD COLUMN tiktok_draft_status text;
ALTER TABLE public.platform_outputs ADD COLUMN youtube_stage text;
ALTER TABLE public.platform_outputs ADD COLUMN assets_ready_count integer;
\ir ../migrations/20261130_historical_mae_body_cas_3096.sql
\ir ../migrations/20261130_rolling_historical_mae_3096.sql
UPDATE public.content_profiles SET airtable_record_id='recT2rbKX3MF7cVFU';
UPDATE public.platform_outputs SET scheduled_post_date=now()-interval '2 hours',studio_scheduled_at=now()-interval '2 hours',
youtube_scheduled_publish_at=now()-interval '2 hours',updated_at=now()-interval '1 hour',
output_caption='Approved original caption',content_item_airtable_id='recCCCCCCCCCCCCCC',
error_messages=jsonb_build_object('Review_Decision_At',now()-interval '3 hours','Review_Notes','Studio Factory Batch Approval',
'Studio_Publish_Dispatch_Count',3,'Publish_Attempt_Count',2);
DO $$ BEGIN
 IF has_function_privilege('anon','public.studio_3096_historical_qualify(jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_3096_historical_mae_body_cas(jsonb,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected historical grants'; END IF;
END $$;
SET ROLE service_role;
DO $test$
DECLARE expected jsonb; proof jsonb; pending jsonb; receipt jsonb; patch jsonb; n integer;
 keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 k constant text:='Studio_3096_Historical_MAE_Receipt';
BEGIN
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
 'output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','checked_at',now(),
 'original_scheduled_at',expected->>'scheduled_post_date','original_approval_at',expected->'error_messages'->>'Review_Decision_At',
 'source_commit',repeat('a',40),'workflow_run','123456789','historical_nonpublication_proved',false,
 'provider_disposition','no_known_success_or_active_operation',
 'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(repeat('b',64))),
 'original_history',expected->'error_messages',
 'media',(SELECT jsonb_object_agg(x,expected->x) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) x));
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,jsonb_set(proof,'{checked_at}',expected->'scheduled_post_date'));
 IF n<>0 THEN RAISE EXCEPTION 'slot not overdue at observation admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,jsonb_set(proof,'{checked_at}',to_jsonb(now()+interval '1 hour')));
 IF n<>0 THEN RAISE EXCEPTION 'future observation admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,jsonb_set(proof,'{checked_at}','null'));
 IF n<>0 THEN RAISE EXCEPTION 'null observation admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,jsonb_set(proof,'{technical,full_decode}','false'));
 IF n<>0 THEN RAISE EXCEPTION 'unverified media admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected-'selected_assets',proof);
 IF n<>0 THEN RAISE EXCEPTION 'incomplete media snapshot admitted'; END IF;
 UPDATE public.platform_outputs SET error_messages=error_messages||'{"concurrent_provider_stamp":true}';
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,proof);
 IF n<>0 THEN RAISE EXCEPTION 'stale history admitted'; END IF;
 UPDATE public.platform_outputs SET error_messages=expected->'error_messages';
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,proof);
 IF n<>1 THEN RAISE EXCEPTION 'qualification CAS failed'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050',
 'output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','platform','YouTube','output_type','YouTube Short',
 'qualification_run','123456789','qualification_commit',repeat('a',40),'original_scheduled_at',proof->>'original_scheduled_at',
 'original_approval_at',proof->>'original_approval_at','reservation_id','synthetic-reservation','owner_operation_id','synthetic-operation',
 'fencing_generation',7,'planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone','America/Chicago');
 patch:=jsonb_build_object('scheduled_post_date',receipt->>'scheduled_for','studio_scheduled_at',receipt->>'scheduled_for',
 'youtube_scheduled_publish_at',receipt->>'scheduled_for','updated_at',now(),
 'error_messages',(expected->'error_messages')||jsonb_build_object(k,receipt));
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch||'{"do_not_publish":false}');
 IF n<>0 THEN RAISE EXCEPTION 'hold mutation admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>1 THEN RAISE EXCEPTION 'historical pending CAS failed'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>0 THEN RAISE EXCEPTION 'stale reservation replay admitted'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO pending FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 patch:=jsonb_set(patch,ARRAY['error_messages',k,'state'],'"committed"');
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(pending,jsonb_set(patch,ARRAY['error_messages',k,'fencing_generation'],'8'));
 IF n<>0 THEN RAISE EXCEPTION 'generation rewrite admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(pending,patch);
 IF n<>1 THEN RAISE EXCEPTION 'historical committed CAS failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs o WHERE o.error_messages->k->>'state'='committed'
 AND o.error_messages->>'Publish_Attempt_Count'='2' AND o.review_status='Approved' AND o.published_at IS NULL)
 THEN RAISE EXCEPTION 'approval/history preservation failed'; END IF;
END $test$;
RESET ROLE;
SELECT 'historical MAE qualification, CAS, generation and privilege contracts passed' AS result;

\ir ../migrations/20261130_historical_observation_time_3096.sql
DO $clock$
BEGIN
 IF has_function_privilege('anon','public.studio_3096_historical_observation_time()','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_3096_historical_observation_time()','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_3096_historical_observation_time()','EXECUTE')
 OR (SELECT provolatile FROM pg_proc WHERE oid='public.studio_3096_historical_observation_time()'::regprocedure)<>'s'
 THEN RAISE EXCEPTION 'historical observation clock privilege or read-only contract failed'; END IF;
END $clock$;
SET ROLE service_role;
DO $clock$
DECLARE observed timestamptz:=public.studio_3096_historical_observation_time();
BEGIN
 IF observed IS NULL OR observed>clock_timestamp() OR observed<clock_timestamp()-interval '1 minute'
 THEN RAISE EXCEPTION 'canonical observation clock missing, future or stale'; END IF;
END $clock$;
RESET ROLE;
SELECT 'canonical historical observation clock contract passed' AS result;

-- Permanent pre-deadline correction: future proof is distinct, no changes to historical paths.
\ir ../migrations/20261202_predue_qualification_3159.sql
-- Isolated canonical Pipeline Settings fixture (production table already exists).
CREATE TABLE public.engagement_settings(airtable_record_id text,payload jsonb);
GRANT SELECT,UPDATE ON public.engagement_settings TO service_role;
INSERT INTO public.engagement_settings VALUES ('recHorizonFixture', '{"source":"pipeline","Setting_Name":"STUDIO_SCHEDULE_HORIZON_DAYS","Setting_Value":"30","Active":true}');
\ir ../migrations/20261202_predue_configured_horizon_3159.sql
\ir ../migrations/20261204_predue_typed_clock_3096.sql
\ir ../migrations/20261204_expired_historical_proof_archive_3096.sql
UPDATE public.platform_outputs SET scheduled_post_date=now()+interval '2 hours',
 studio_scheduled_at=NULL,youtube_scheduled_publish_at=NULL,updated_at=now()-interval '1 hour',
 error_messages=jsonb_build_object('Review_Decision_At',now()-interval '3 hours','Studio_Publish_Dispatch_Count',1,
 'Studio_Publish_Dispatch_At',now()-interval '2 hours');
SET ROLE service_role;
DO $predue$
DECLARE expected jsonb; proof jsonb; pending jsonb; receipt jsonb; patch jsonb; n integer; h integer; selected timestamptz; trial jsonb; trial_receipt jsonb;
 keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 k constant text:='Studio_3096_Historical_MAE_Receipt';
BEGIN
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 proof:=jsonb_build_object('version','3159-predue-qualification-v1','authorization_scope','3159-prevention-owner-directive',
 'scope_source','predue_canonical_future','original_studio_scheduled_at',NULL,
 'output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','checked_at',now(),
 'original_scheduled_at',expected->>'scheduled_post_date','original_approval_at',expected->'error_messages'->>'Review_Decision_At',
 'source_commit',repeat('a',40),'workflow_run','123456789','historical_nonpublication_proved',false,
 'provider_disposition','no_known_success_or_active_operation',
 'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(repeat('b',64))),
 'original_history',expected->'error_messages',
 'media',(SELECT jsonb_object_agg(x,expected->x) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) x));
 IF NOT public.studio_3159_predue_proof_valid(proof) OR public.studio_3159_predue_proof_valid(jsonb_set(proof,'{original_history,Publish_Attempt_Count}','1')) THEN RAISE EXCEPTION 'predue proof guard failed'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,proof);
 IF n<>0 THEN RAISE EXCEPTION 'ordinary historical RPC admitted future proof'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(expected,proof-'scope_source');
 IF n<>0 THEN RAISE EXCEPTION 'future RPC admitted unscoped proof'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(expected,proof);
 IF n<>1 THEN RAISE EXCEPTION 'predue qualification CAS failed'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 receipt:=jsonb_build_object('version','3159-predue-mae-v1','state','pending_commit','authorization_scope','3159-prevention-owner-directive',
 'scope_source','predue_canonical_future','output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','platform','YouTube','output_type','YouTube Short',
 'qualification_run','123456789','qualification_commit',repeat('a',40),'original_scheduled_at',proof->>'original_scheduled_at',
 'original_approval_at',proof->>'original_approval_at','reservation_id','synthetic-reservation','owner_operation_id','synthetic-operation',
 'fencing_generation',7,'planned_at',now(),'scheduled_for',expected->>'scheduled_post_date','time_zone','America/Chicago');
 patch:=jsonb_build_object('scheduled_post_date',receipt->>'scheduled_for','studio_scheduled_at',receipt->>'scheduled_for',
 'youtube_scheduled_publish_at',receipt->>'scheduled_for','updated_at',now(),
 'error_messages',(expected->'error_messages')||jsonb_build_object(k,receipt));
 SELECT count(*) INTO n FROM public.studio_3159_predue_mae_body_cas(expected,jsonb_set(patch,ARRAY['error_messages',k],receipt-'scope_source'));
 IF n<>0 THEN RAISE EXCEPTION 'scope rewrite admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>0 THEN RAISE EXCEPTION 'historical RPC admitted future reservation'; END IF;
 -- Exact database CAS, not just the helper: reject beyond configured bound,
 -- accept within 30/60/90, and restore only the isolated fixture between trials.
 FOREACH h IN ARRAY ARRAY[30,60,90] LOOP
  UPDATE public.engagement_settings SET payload=jsonb_set(payload,'{Setting_Value}',to_jsonb(h::text));
  IF public.studio_3159_predue_horizon_days()<>h THEN RAISE EXCEPTION 'configured horizon % not honored',h; END IF;
  selected:=now()+make_interval(days=>h+1);
  trial_receipt:=jsonb_set(receipt,'{scheduled_for}',to_jsonb(selected));
  trial:=patch||jsonb_build_object('scheduled_post_date',selected,'studio_scheduled_at',selected,'youtube_scheduled_publish_at',selected,'error_messages',(expected->'error_messages')||jsonb_build_object(k,trial_receipt));
  SELECT count(*) INTO n FROM public.studio_3159_predue_mae_body_cas(expected,trial);
  IF n<>0 THEN RAISE EXCEPTION 'out-of-horizon reservation admitted at % days',h; END IF;
  selected:=now()+make_interval(days=>h-1);
  trial_receipt:=jsonb_set(receipt,'{scheduled_for}',to_jsonb(selected));
  trial:=patch||jsonb_build_object('scheduled_post_date',selected,'studio_scheduled_at',selected,'youtube_scheduled_publish_at',selected,'error_messages',(expected->'error_messages')||jsonb_build_object(k,trial_receipt));
  SELECT count(*) INTO n FROM public.studio_3159_predue_mae_body_cas(expected,trial);
  IF n<>1 THEN RAISE EXCEPTION 'in-horizon reservation rejected at % days',h; END IF;
  UPDATE public.platform_outputs SET scheduled_post_date=(expected->>'scheduled_post_date')::timestamptz,studio_scheduled_at=NULL,youtube_scheduled_publish_at=NULL,updated_at=(expected->>'updated_at')::timestamptz,error_messages=expected->'error_messages';
 END LOOP;
 UPDATE public.engagement_settings SET payload=jsonb_set(payload,'{Setting_Value}','"120"');
 IF public.studio_3159_predue_horizon_days()<>90 THEN RAISE EXCEPTION 'maximum horizon not enforced'; END IF;
 UPDATE public.engagement_settings SET payload=jsonb_set(payload,'{Setting_Value}','"invalid"');
 IF public.studio_3159_predue_horizon_days()<>30 THEN RAISE EXCEPTION 'invalid horizon fallback not enforced'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_mae_body_cas(expected,patch);
 IF n<>1 THEN RAISE EXCEPTION 'predue original-slot reservation CAS failed'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO pending FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 patch:=jsonb_set(patch,ARRAY['error_messages',k,'state'],'"committed"');
 SELECT count(*) INTO n FROM public.studio_3159_predue_mae_body_cas(pending,patch);
 IF n<>1 THEN RAISE EXCEPTION 'predue committed CAS failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs o WHERE o.error_messages->k->>'state'='committed'
 AND o.error_messages->k->>'scope_source'='predue_canonical_future'
 AND o.scheduled_post_date=o.studio_scheduled_at AND o.review_status='Approved' AND o.published_at IS NULL)
 THEN RAISE EXCEPTION 'predue approval or slot preservation failed'; END IF;
END $predue$;
RESET ROLE;
DO $horizon_grants$ BEGIN
 IF has_function_privilege('anon','public.studio_3159_predue_horizon_days()','EXECUTE') OR has_function_privilege('authenticated','public.studio_3159_predue_horizon_days()','EXECUTE') OR NOT has_function_privilege('service_role','public.studio_3159_predue_horizon_days()','EXECUTE') THEN RAISE EXCEPTION 'horizon helper grant drift'; END IF;
END $horizon_grants$;
SELECT 'pre-deadline distinct future qualification, configured horizon and original-slot CAS contracts passed' AS result;

-- Expired unused proof archive: a synthetic old proof is placed in the fixture
-- to simulate elapsed wall time; production qualification still rejects stale evidence.
UPDATE public.platform_outputs SET scheduled_post_date=now()+interval '2 hours',studio_scheduled_at=NULL,
 youtube_scheduled_publish_at=NULL,updated_at=now()-interval '25 hours',
 error_messages=jsonb_build_object('Review_Decision_At',now()-interval '27 hours','Studio_Publish_Dispatch_Count',1,
 'Studio_Publish_Dispatch_At',now()-interval '26 hours');
DO $archive_fixture$
DECLARE proof jsonb; row_json jsonb;
BEGIN
 SELECT to_jsonb(o) INTO row_json FROM public.platform_outputs o;
 proof:=jsonb_build_object('version','3159-predue-qualification-v1','authorization_scope','3159-prevention-owner-directive',
 'scope_source','predue_canonical_future','original_studio_scheduled_at',NULL,
 'output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','checked_at',now()-interval '25 hours',
 'original_scheduled_at',row_json->>'scheduled_post_date','original_approval_at',row_json->'error_messages'->>'Review_Decision_At',
 'source_commit',repeat('a',40),'workflow_run','123456789','historical_nonpublication_proved',false,
 'provider_disposition','no_known_success_or_active_operation',
 'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(repeat('b',64))),
 'original_history',row_json->'error_messages',
 'media',(SELECT jsonb_object_agg(x,row_json->x) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) x));
 UPDATE public.platform_outputs SET error_messages=error_messages||jsonb_build_object('Studio_3096_Historical_Qualification',proof);
 IF has_function_privilege('anon','public.studio_3159_archive_unused_predue_qualification(jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','public.studio_3159_predue_qualification_archive','SELECT')
 THEN RAISE EXCEPTION 'archive privilege drift'; END IF;
END $archive_fixture$;
SET ROLE service_role;
DO $archive_test$
DECLARE expected jsonb; expected_proof jsonb; n integer;
 keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
BEGIN
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 expected_proof:=expected->'error_messages'->'Studio_3096_Historical_Qualification';
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected-'updated_at');
 IF n<>0 THEN RAISE EXCEPTION 'incomplete archive CAS admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected);
 IF n<>1 THEN RAISE EXCEPTION 'expired proof archive failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.studio_3159_predue_qualification_archive a WHERE a.proof=expected_proof AND a.output_record_id='recAAAAAAAAAAAAAA')
 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs o WHERE o.error_messages=expected_proof->'original_history'
 AND o.scheduled_post_date=(expected_proof->>'original_scheduled_at')::timestamptz AND o.studio_scheduled_at IS NULL
 AND o.review_status='Approved' AND o.published_at IS NULL)
 THEN RAISE EXCEPTION 'expired qualification evidence or original state lost'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected);
 IF n<>0 THEN RAISE EXCEPTION 'archive replay admitted'; END IF;
END $archive_test$;
RESET ROLE;
SELECT 'expired unused qualification archive preserves original state and evidence' AS result;

-- Phase 2A: exact typed-clock positive and negative qualification/pending/final CAS.
UPDATE public.platform_outputs SET scheduled_post_date=now()+interval '2 hours',
 studio_scheduled_at=now()+interval '2 hours',youtube_scheduled_publish_at=now()+interval '2 hours',updated_at=now()-interval '1 hour',
 error_messages=jsonb_build_object('Review_Decision_At',now()-interval '3 hours','Studio_Publish_Dispatch_Count',1,
 'Studio_Publish_Dispatch_At',now()-interval '2 hours');
SET ROLE service_role;
DO $typed_predue$
DECLARE expected jsonb; proof jsonb; pending jsonb; receipt jsonb; patch jsonb; n integer; h integer; selected timestamptz; trial jsonb; trial_receipt jsonb;
 keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 k constant text:='Studio_3096_Historical_MAE_Receipt';
BEGIN
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 proof:=jsonb_build_object('version','3159-predue-qualification-v1','authorization_scope','3159-prevention-owner-directive',
 'scope_source','predue_canonical_future','original_studio_scheduled_at',expected->>'studio_scheduled_at',
 'output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','checked_at',now(),
 'original_scheduled_at',expected->>'scheduled_post_date','original_approval_at',expected->'error_messages'->>'Review_Decision_At',
 'source_commit',repeat('a',40),'workflow_run','123456789','historical_nonpublication_proved',false,
 'provider_disposition','no_known_success_or_active_operation',
 'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(repeat('b',64))),
 'original_history',expected->'error_messages',
 'media',(SELECT jsonb_object_agg(x,expected->x) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) x));
 IF NOT public.studio_3159_predue_proof_valid(proof) OR public.studio_3159_predue_proof_valid(jsonb_set(proof,'{original_history,Publish_Attempt_Count}','1')) THEN RAISE EXCEPTION 'predue proof guard failed'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,proof);
 IF n<>0 THEN RAISE EXCEPTION 'ordinary historical RPC admitted future proof'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(expected,proof-'scope_source');
 IF n<>0 THEN RAISE EXCEPTION 'future RPC admitted unscoped proof'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(expected,jsonb_set(proof,'{original_studio_scheduled_at}','null'::jsonb));
 IF n<>0 THEN RAISE EXCEPTION 'null proof admitted against nonnull typed clock'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(expected,jsonb_set(proof,'{original_studio_scheduled_at}',to_jsonb(now()+interval '3 hours')));
 IF n<>0 THEN RAISE EXCEPTION 'mismatched typed proof admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_qualify(expected,proof);
 IF n<>1 THEN RAISE EXCEPTION 'predue qualification CAS failed'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 receipt:=jsonb_build_object('version','3159-predue-mae-v1','state','pending_commit','authorization_scope','3159-prevention-owner-directive',
 'scope_source','predue_canonical_future','output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','platform','YouTube','output_type','YouTube Short',
 'qualification_run','123456789','qualification_commit',repeat('a',40),'original_scheduled_at',proof->>'original_scheduled_at',
 'original_approval_at',proof->>'original_approval_at','reservation_id','synthetic-reservation','owner_operation_id','synthetic-operation',
 'fencing_generation',7,'planned_at',now(),'scheduled_for',expected->>'scheduled_post_date','time_zone','America/Chicago');
 patch:=jsonb_build_object('scheduled_post_date',receipt->>'scheduled_for','studio_scheduled_at',receipt->>'scheduled_for',
 'youtube_scheduled_publish_at',receipt->>'scheduled_for','updated_at',now(),
 'error_messages',(expected->'error_messages')||jsonb_build_object(k,receipt));
 SELECT count(*) INTO n FROM public.studio_3159_predue_mae_body_cas(expected,jsonb_set(patch,ARRAY['error_messages',k],receipt-'scope_source'));
 IF n<>0 THEN RAISE EXCEPTION 'scope rewrite admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>0 THEN RAISE EXCEPTION 'historical RPC admitted future reservation'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_predue_mae_body_cas(expected,patch);
 IF n<>1 THEN RAISE EXCEPTION 'predue original-slot reservation CAS failed'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO pending FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 patch:=jsonb_set(patch,ARRAY['error_messages',k,'state'],'"committed"');
 SELECT count(*) INTO n FROM public.studio_3159_predue_mae_body_cas(pending,patch);
 IF n<>1 THEN RAISE EXCEPTION 'predue committed CAS failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs o WHERE o.error_messages->k->>'state'='committed'
 AND o.error_messages->k->>'scope_source'='predue_canonical_future'
 AND o.scheduled_post_date=o.studio_scheduled_at AND o.review_status='Approved' AND o.published_at IS NULL)
 THEN RAISE EXCEPTION 'predue approval or slot preservation failed'; END IF;
END $typed_predue$;
RESET ROLE;
SELECT 'typed-clock pre-due full-body CAS passed' AS result;

-- Expired unused proof archive: a synthetic old proof is placed in the fixture
-- to simulate elapsed wall time; production qualification still rejects stale evidence.
UPDATE public.platform_outputs SET scheduled_post_date=now()+interval '2 hours',studio_scheduled_at=now()+interval '2 hours',
 youtube_scheduled_publish_at=NULL,updated_at=now()-interval '27 hours',
 error_messages=jsonb_build_object('Review_Decision_At',now()-interval '30 hours','Studio_Publish_Dispatch_Count',1,
 'Studio_Publish_Dispatch_At',now()-interval '29 hours');
DO $typed_archive_fixture$
DECLARE proof jsonb; row_json jsonb;
BEGIN
 SELECT to_jsonb(o) INTO row_json FROM public.platform_outputs o;
 proof:=jsonb_build_object('version','3159-predue-qualification-v1','authorization_scope','3159-prevention-owner-directive',
 'scope_source','predue_canonical_future','original_studio_scheduled_at',row_json->>'studio_scheduled_at',
 'output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','checked_at',now()-interval '27 hours',
 'original_scheduled_at',row_json->>'scheduled_post_date','original_approval_at',row_json->'error_messages'->>'Review_Decision_At',
 'source_commit',repeat('a',40),'workflow_run','123456789','historical_nonpublication_proved',false,
 'provider_disposition','no_known_success_or_active_operation',
 'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(repeat('b',64))),
 'original_history',row_json->'error_messages',
 'media',(SELECT jsonb_object_agg(x,row_json->x) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) x));
 UPDATE public.platform_outputs SET error_messages=error_messages||jsonb_build_object('Studio_3096_Historical_Qualification',proof);
 IF has_function_privilege('anon','public.studio_3159_archive_unused_predue_qualification(jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','public.studio_3159_predue_qualification_archive','SELECT')
 THEN RAISE EXCEPTION 'archive privilege drift'; END IF;
END $typed_archive_fixture$;
SET ROLE service_role;
DO $typed_archive_test$
DECLARE expected jsonb; expected_proof jsonb; n integer;
 keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
BEGIN
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 expected_proof:=expected->'error_messages'->'Studio_3096_Historical_Qualification';
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected-'updated_at');
 IF n<>0 THEN RAISE EXCEPTION 'incomplete archive CAS admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected);
 IF n<>1 THEN RAISE EXCEPTION 'expired proof archive failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.studio_3159_predue_qualification_archive a WHERE a.proof=expected_proof AND a.output_record_id='recAAAAAAAAAAAAAA')
 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs o WHERE o.error_messages=expected_proof->'original_history'
 AND o.scheduled_post_date=(expected_proof->>'original_scheduled_at')::timestamptz AND o.studio_scheduled_at=o.scheduled_post_date
 AND o.review_status='Approved' AND o.published_at IS NULL)
 THEN RAISE EXCEPTION 'expired qualification evidence or original state lost'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected);
 IF n<>0 THEN RAISE EXCEPTION 'archive replay admitted'; END IF;
END $typed_archive_test$;
RESET ROLE;
SELECT 'expired typed-clock qualification archive preserves original typed clock and evidence' AS result;

-- Expired unused proof archive: a synthetic old proof is placed in the fixture
-- to simulate elapsed wall time; production qualification still rejects stale evidence.
UPDATE public.platform_outputs SET scheduled_post_date=now()-interval '32 hours',studio_scheduled_at=now()-interval '32 hours',
 youtube_scheduled_publish_at=NULL,updated_at=now()-interval '28 hours',
 error_messages=jsonb_build_object('Review_Decision_At',now()-interval '35 hours','Studio_Publish_Dispatch_Count',1,
 'Studio_Publish_Dispatch_At',now()-interval '34 hours');
DO $historical_archive_fixture$
DECLARE proof jsonb; row_json jsonb;
BEGIN
 SELECT to_jsonb(o) INTO row_json FROM public.platform_outputs o;
 proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
 'scope_source','rolling_canonical_overdue',
 'output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recT2rbKX3MF7cVFU','checked_at',now()-interval '28 hours',
 'original_scheduled_at',row_json->>'scheduled_post_date','original_approval_at',row_json->'error_messages'->>'Review_Decision_At',
 'source_commit',repeat('a',40),'workflow_run','123456789','historical_nonpublication_proved',false,
 'provider_disposition','no_known_success_or_active_operation',
 'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(repeat('b',64))),
 'original_history',row_json->'error_messages',
 'media',(SELECT jsonb_object_agg(x,row_json->x) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) x));
 UPDATE public.platform_outputs SET error_messages=error_messages||jsonb_build_object('Studio_3096_Historical_Qualification',proof);
 IF has_function_privilege('anon','public.studio_3159_archive_unused_predue_qualification(jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','public.studio_3159_predue_qualification_archive','SELECT')
 THEN RAISE EXCEPTION 'archive privilege drift'; END IF;
END $historical_archive_fixture$;
SET ROLE service_role;
DO $historical_archive_test$
DECLARE expected jsonb; expected_proof jsonb; n integer;
 keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
BEGIN
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 expected_proof:=expected->'error_messages'->'Studio_3096_Historical_Qualification';
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected-'updated_at');
 IF n<>0 THEN RAISE EXCEPTION 'incomplete archive CAS admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected);
 IF n<>1 THEN RAISE EXCEPTION 'expired proof archive failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.studio_3159_predue_qualification_archive a WHERE a.proof=expected_proof AND a.output_record_id='recAAAAAAAAAAAAAA')
 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs o WHERE o.error_messages=expected_proof->'original_history'
 AND o.scheduled_post_date=(expected_proof->>'original_scheduled_at')::timestamptz AND o.studio_scheduled_at=o.scheduled_post_date
 AND o.review_status='Approved' AND o.published_at IS NULL)
 THEN RAISE EXCEPTION 'expired qualification evidence or original state lost'; END IF;
 SELECT count(*) INTO n FROM public.studio_3159_archive_unused_predue_qualification(expected);
 IF n<>0 THEN RAISE EXCEPTION 'archive replay admitted'; END IF;
END $historical_archive_test$;
RESET ROLE;
SELECT 'expired historical qualification archive preserves original slot and evidence' AS result;

\ir ../migrations/20261205_legacy_fb_sentinel_batch_3096.sql
UPDATE public.platform_outputs SET output_number=3694,airtable_record_id='rec7ZzKmKkikllcKY',platform='Facebook',platform_output_type='Facebook Reel',
 studio_output_type='Reel',aspect_ratio='9:16',publish_status='Ready to Publish',render_status='Rendered',
 output_status='Approved for Publishing',review_status='Approved',publish_method='Automated',auto_publish_enabled=true,do_not_publish=false,
 published_at=NULL,platform_post_url=NULL,platform_publish_response=NULL,platform_publish_response_text=NULL,
 publish_hold_reason=NULL,publish_retry_eligible=NULL,scheduled_post_date=now()-interval '2 hours',studio_scheduled_at=now()-interval '2 hours',
 youtube_scheduled_publish_at=NULL,publish_next_retry_at='2099-01-01T00:00:00Z',updated_at=now()-interval '1 hour',
 publish_asset_url='https://media.chicagoshining.com/fixture.mp4',
 error_messages=jsonb_build_object('Review_Decision_At',now()-interval '3 hours','Backlog_Prep_20261120_Prior_Retry_At','',
 'Studio_Publish_Dispatch_Note','overdue-rescue: skipped: missing_slideshow_public_url','FB_Slideshow_Status','Video Ready','FB_Slideshow_Public_URL','https://media.chicagoshining.com/fixture.mp4',
 'Studio_Overdue_Provider_Lane_V2_20261120','{"lane":"prior_dispatch_no_exact_remote_id","new_upload_authorized":false,"provider_visibility_proven":false}'::jsonb,
 'Studio_Overdue_Evidence_Audit_20261120','{"category":"prior_dispatch_without_confirmed_remote_publication","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false}'::jsonb,
 'Publish_Attempt_Count',1,'Studio_Publish_Dispatch_Count',2);
SET ROLE service_role;
DO $legacy_fb$
DECLARE expected jsonb; proof jsonb; receipt jsonb; patch jsonb; n integer; 
 keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 k constant text:='Studio_3096_Historical_MAE_Receipt';
BEGIN
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
 'output_record_id','rec7ZzKmKkikllcKY','profile_record_id','recT2rbKX3MF7cVFU','checked_at',now(),
 'original_scheduled_at',expected->>'scheduled_post_date','original_approval_at',expected->'error_messages'->>'Review_Decision_At',
 'source_commit',repeat('a',40),'workflow_run','123456789','historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
 'legacy_fb_sentinel','{"provider_audit_run":"47464898922","original_retry_at":"2099-01-01T00:00:00Z","provider_scan_nonpublication_proved":false}'::jsonb,
 'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(repeat('b',64))),
 'original_history',expected->'error_messages',
 'media',(SELECT jsonb_object_agg(x,expected->x) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) x));
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,proof-'legacy_fb_sentinel');
 IF n<>0 THEN RAISE EXCEPTION 'sentinel without explicit evidence admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,jsonb_set(proof,'{technical,full_decode}','false'));
 IF n<>0 THEN RAISE EXCEPTION 'sentinel without original media admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,proof);
 IF n<>1 THEN RAISE EXCEPTION 'exact sentinel qualification failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE publish_next_retry_at='2099-01-01T00:00:00Z') THEN RAISE EXCEPTION 'qualification cleared fence'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050',
 'output_record_id','rec7ZzKmKkikllcKY','profile_record_id','recT2rbKX3MF7cVFU','platform','Facebook','output_type','Facebook Reel',
 'qualification_run','123456789','qualification_commit',repeat('a',40),'original_scheduled_at',proof->>'original_scheduled_at','original_approval_at',proof->>'original_approval_at',
 'reservation_id','synthetic-reservation','owner_operation_id','synthetic-operation','fencing_generation',7,'planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone','America/Chicago');
 patch:=jsonb_build_object('scheduled_post_date',receipt->>'scheduled_for','studio_scheduled_at',receipt->>'scheduled_for','youtube_scheduled_publish_at',NULL,'updated_at',now(),'error_messages',expected->'error_messages'||jsonb_build_object(k,receipt));
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>1 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE publish_next_retry_at='2099-01-01T00:00:00Z') THEN RAISE EXCEPTION 'pending sentinel fence lost or CAS failed'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 patch:=jsonb_set(patch,ARRAY['error_messages',k,'state'],'"committed"');
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>1 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE publish_next_retry_at IS NULL AND error_messages->k->>'state'='committed' AND error_messages->>'Publish_Attempt_Count'='1' AND error_messages->>'Studio_Publish_Dispatch_Count'='2' AND (error_messages-'Studio_3096_Historical_Qualification'-k)=proof->'original_history') THEN RAISE EXCEPTION 'sentinel finalization or evidence preservation failed'; END IF;
END $legacy_fb$;
RESET ROLE;
SELECT 'ten legacy Facebook sentinel contract preserves fence through pending commit' AS result;

\ir ../migrations/20261205_3096_compact_historical_mae_payload.sql
UPDATE public.platform_outputs SET output_number=3694,airtable_record_id='rec7ZzKmKkikllcKY',platform='Facebook',platform_output_type='Facebook Reel',
 studio_output_type='Reel',aspect_ratio='9:16',publish_status='Ready to Publish',render_status='Rendered',
 output_status='Approved for Publishing',review_status='Approved',publish_method='Automated',auto_publish_enabled=true,do_not_publish=false,
 published_at=NULL,platform_post_url=NULL,platform_publish_response=NULL,platform_publish_response_text=NULL,
 publish_hold_reason=NULL,publish_retry_eligible=NULL,scheduled_post_date=now()-interval '2 hours',studio_scheduled_at=now()-interval '2 hours',
 youtube_scheduled_publish_at=NULL,publish_next_retry_at='2099-01-01T00:00:00Z',updated_at=now()-interval '1 hour',
 publish_asset_url='https://media.chicagoshining.com/fixture.mp4',
 error_messages=jsonb_build_object('Review_Decision_At',now()-interval '3 hours','Backlog_Prep_20261120_Prior_Retry_At','',
 'Studio_Publish_Dispatch_Note','overdue-rescue: skipped: missing_slideshow_public_url','FB_Slideshow_Status','Video Ready','FB_Slideshow_Public_URL','https://media.chicagoshining.com/fixture.mp4',
 'Studio_Overdue_Provider_Lane_V2_20261120','{"lane":"prior_dispatch_no_exact_remote_id","new_upload_authorized":false,"provider_visibility_proven":false}'::jsonb,
 'Studio_Overdue_Evidence_Audit_20261120','{"category":"prior_dispatch_without_confirmed_remote_publication","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false}'::jsonb,
 'Publish_Attempt_Count',1,'Studio_Publish_Dispatch_Count',2,'Large_History',repeat('x',70000));
SET ROLE service_role;
DO $compact_fb$
DECLARE expected jsonb; proof jsonb; receipt jsonb; patch jsonb; n integer; 
 keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 k constant text:='Studio_3096_Historical_MAE_Receipt';
BEGIN
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
 'output_record_id','rec7ZzKmKkikllcKY','profile_record_id','recT2rbKX3MF7cVFU','checked_at',now(),
 'original_scheduled_at',expected->>'scheduled_post_date','original_approval_at',expected->'error_messages'->>'Review_Decision_At',
 'source_commit',repeat('a',40),'workflow_run','123456789','historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
 'legacy_fb_sentinel','{"provider_audit_run":"47464898922","original_retry_at":"2099-01-01T00:00:00Z","provider_scan_nonpublication_proved":false}'::jsonb,
 'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(repeat('b',64))),
 'original_history',expected->'error_messages',
 'media',(SELECT jsonb_object_agg(x,expected->x) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) x));
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,proof-'legacy_fb_sentinel');
 IF n<>0 THEN RAISE EXCEPTION 'sentinel without explicit evidence admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,jsonb_set(proof,'{technical,full_decode}','false'));
 IF n<>0 THEN RAISE EXCEPTION 'sentinel without original media admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_qualify(expected,proof);
 IF n<>1 THEN RAISE EXCEPTION 'exact sentinel qualification failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE publish_next_retry_at='2099-01-01T00:00:00Z') THEN RAISE EXCEPTION 'qualification cleared fence'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050',
 'output_record_id','rec7ZzKmKkikllcKY','profile_record_id','recT2rbKX3MF7cVFU','platform','Facebook','output_type','Facebook Reel',
 'qualification_run','123456789','qualification_commit',repeat('a',40),'original_scheduled_at',proof->>'original_scheduled_at','original_approval_at',proof->>'original_approval_at',
 'reservation_id','synthetic-reservation','owner_operation_id','synthetic-operation','fencing_generation',7,'planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone','America/Chicago');
 patch:=jsonb_build_object('scheduled_post_date',receipt->>'scheduled_for','studio_scheduled_at',receipt->>'scheduled_for','youtube_scheduled_publish_at',NULL,'updated_at',now(),'error_messages',expected->'error_messages'||jsonb_build_object(k,receipt));
 IF octet_length(expected::text)+octet_length(patch::text)<=262144 THEN RAISE EXCEPTION 'fixture must exceed legacy budget'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>0 THEN RAISE EXCEPTION 'oversized legacy body admitted'; END IF;
 patch:=(patch-'error_messages')||jsonb_build_object('receipt_delta',receipt);
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch||'{"do_not_publish":false}');
 IF n<>0 THEN RAISE EXCEPTION 'compact hold mutation admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch||jsonb_build_object('error_messages',expected->'error_messages'));
 IF n<>0 THEN RAISE EXCEPTION 'compact caller bag admitted'; END IF;
 UPDATE public.platform_outputs SET error_messages=error_messages||'{"concurrent_provider_stamp":true}';
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>0 THEN RAISE EXCEPTION 'compact stale history admitted'; END IF;
 UPDATE public.platform_outputs SET error_messages=expected->'error_messages';
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>1 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE publish_next_retry_at='2099-01-01T00:00:00Z') THEN RAISE EXCEPTION 'pending sentinel fence lost or CAS failed'; END IF;
 SELECT jsonb_object_agg(x,to_jsonb(o)->x) INTO expected FROM public.platform_outputs o CROSS JOIN unnest(keys) x;
 patch:=jsonb_set(patch,ARRAY['receipt_delta','state'],'"committed"');
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,jsonb_set(patch,ARRAY['receipt_delta','fencing_generation'],'8'));
 IF n<>0 THEN RAISE EXCEPTION 'compact generation rewrite admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_historical_mae_body_cas(expected,patch);
 IF n<>1 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE publish_next_retry_at IS NULL AND error_messages->k->>'state'='committed' AND error_messages->>'Publish_Attempt_Count'='1' AND error_messages->>'Studio_Publish_Dispatch_Count'='2' AND (error_messages-'Studio_3096_Historical_Qualification'-k)=proof->'original_history') THEN RAISE EXCEPTION 'sentinel finalization or evidence preservation failed'; END IF;
END $compact_fb$;
RESET ROLE;
SELECT 'compact large historical receipt preserves complete history and fence through pending commit' AS result;
