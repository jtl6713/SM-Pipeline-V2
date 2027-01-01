\set ON_ERROR_STOP on
-- Only isolated fixture tables; previous media_assets canary fixture creates service_role and candidate allowlist.
CREATE TABLE public."carousel_slides" ("id" uuid,"airtable_record_id" text,"ig_child_container_id" text,"voiceover" jsonb,"creative_directives" jsonb,"fields" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."carousel_slides" TO service_role;
CREATE TABLE public."content_items" ("id" uuid,"airtable_record_id" text,"content_profile_id" uuid,"production_request_id" uuid,"preferred_music_asset_id" uuid,"content_title" text,"content_status" text,"primary_location" text,"voiceover_status" text,"thumbnail_url" text,"extras" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."content_items" TO service_role;
CREATE TABLE public."factory_narration_render_4891" ("revision_id" uuid,"audio_claim_id" uuid,"source_sha256" text,"render_props_sha256" text,"payload" jsonb,"media_contract" jsonb,"state" text,"binding" jsonb,"reservation" jsonb,"artifact" jsonb,"technical_qa" jsonb,"creative_qa" jsonb,"job_id" text,"drive_id" text,"preview_key" text, PRIMARY KEY ("revision_id"));
CREATE TABLE public."idea_batches" ("id" uuid,"airtable_record_id" text,"batch_id" text,"status" text,"quality" text,"content_profile_airtable_id" text,"fields" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."idea_batches" TO service_role;
CREATE TABLE public."idea_candidates" ("id" uuid,"airtable_record_id" text,"content_profile_id" uuid,"candidate_title" text,"idea_summary" text,"status" text,"payload" jsonb,"production_mode" text,"production_source" text, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."idea_candidates" TO service_role;
CREATE TABLE public."platform_output_hold_events" ("id" text,"output_uuid" uuid,"output_record_id" text,"operation" text,"reason" text,"source" text,"actor" text, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."platform_output_hold_events" TO service_role;
CREATE TABLE public."platform_outputs" ("id" uuid,"airtable_record_id" text,"content_item_id" uuid,"content_profile_id" uuid,"platform" text,"format" text,"platform_output_type" text,"studio_output_type" text,"aspect_ratio" text,"output_status" text,"render_status" text,"review_status" text,"publish_status" text,"publish_method" text,"test_run_id" text,"output_title" text,"output_caption" text,"output_hashtags" text,"thumbnail_url" text,"final_file_url" text,"publish_asset_url" text,"studio_preview_url" text,"platform_post_url" text,"remotion_job_id" text,"selected_assets" jsonb,"remotion_props" jsonb,"render_clip_list" jsonb,"creative_render_manifest" jsonb,"platform_publish_response" jsonb,"insights_metrics" jsonb,"error_messages" jsonb,"output_filename" text,"final_file_storage_status" text,"render_heal_fields" jsonb,"youtube_stage" text,"tiktok_draft_status" text,"tiktok_draft_type" text,"asset_aspect_family" text,"fb_publish_status" text,"fb_image_publish_mode" text,"studio_effective_voiceover_mode" text,"studio_effective_background_music_mode" text,"ig_carousel_status" text,"asset_set_revision" text,"fb_resolved_publish_mode" text,"content_item_airtable_id" text,"selected_assets_text" text,"creative_render_manifest_text" text,"render_clip_list_text" text,"remotion_props_text" text,"platform_publish_response_text" text,"insights_metrics_text" text,"production_request_output_text" text,"publish_hold_reason" text,"publish_hold_source" text,"publish_hold_actor" text,"publish_hold_release_note" text,"publish_hold_release_actor" text, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."platform_outputs" TO service_role;
CREATE TABLE public."production_request_outputs" ("id" uuid,"airtable_record_id" text,"production_request_id" uuid,"platform_output_id" uuid,"content_item_id" uuid,"organization_id" uuid,"brand_id" uuid,"platform" text,"output_type" text,"aspect_ratio" text,"effective_resolution" jsonb,"notes" text,"brand_airtable_id" text,"brand_airtable_ids" jsonb,"production_request_airtable_id" text,"production_request_airtable_ids" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."production_request_outputs" TO service_role;
CREATE TABLE public."production_requests" ("id" uuid,"airtable_record_id" text,"production_request_id" text,"organization_id" uuid,"brand_id" uuid,"idea_candidate_id" uuid,"created_by_user_id" uuid,"selected_music_asset_id" uuid,"request_status" text,"requested_title" text,"production_notes" text,"master_asset_status" text,"output_plan_status" text,"variant_status" text,"master_assets" jsonb,"output_plan" jsonb,"variant_manifest" jsonb,"production_job" jsonb,"publish_status" jsonb,"origin" text,"promoted_content_item_id" uuid, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."production_requests" TO service_role;
CREATE TABLE public."rendering_review_attempts" ("id" text,"airtable_record_id" text,"fields" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."rendering_review_attempts" TO service_role;
CREATE TABLE public."rendering_review_jobs" ("id" text,"airtable_record_id" text,"fields" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."rendering_review_jobs" TO service_role;
CREATE TABLE public."rendering_review_messages" ("id" text,"airtable_record_id" text,"fields" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."rendering_review_messages" TO service_role;
CREATE TABLE public."rendering_review_plans" ("id" text,"airtable_record_id" text,"fields" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."rendering_review_plans" TO service_role;
CREATE TABLE public."rendering_review_requirements" ("id" text,"airtable_record_id" text,"fields" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."rendering_review_requirements" TO service_role;
CREATE TABLE public."rendering_review_sessions" ("id" text,"airtable_record_id" text,"fields" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."rendering_review_sessions" TO service_role;
CREATE TABLE public."studio_4874_bryant_media_admissions" ("phase" text,"transfer_id" uuid, PRIMARY KEY ("phase"));
CREATE TABLE public."studio_idea_mode_audit" ("id" uuid,"idea_id" uuid,"idea_record_id" text,"profile_id" uuid,"actor_record_id" text,"previous_mode" text,"next_mode" text, PRIMARY KEY ("id"));
CREATE TABLE public."studio_media_transfer_queue" ("id" uuid,"airtable_record_id" text,"source_media_asset_id" uuid,"generated_media_asset_id" uuid,"status" text,"error_message" text,"preview_error" text,"payload" jsonb, PRIMARY KEY ("id"));
GRANT INSERT,UPDATE,SELECT ON public."studio_media_transfer_queue" TO service_role;
CREATE TABLE public."studio_media_transfer_targets" ("transfer_id" uuid,"production_request_output_id" uuid, PRIMARY KEY ("transfer_id","production_request_output_id"));
GRANT INSERT,UPDATE,SELECT ON public."studio_media_transfer_targets" TO service_role;
CREATE TABLE public."studio_render_claims_4403" ("claim_id" uuid,"retry_of" uuid,"output_id" uuid,"group_key" text,"source_snapshot" jsonb,"payload" jsonb,"state" text,"job_id" text,"status_url" text,"render_url" text,"terminal_proof" jsonb,"artifact_reservation" jsonb,"qa_receipt" jsonb, PRIMARY KEY ("claim_id"));
GRANT INSERT,UPDATE,SELECT ON public."studio_render_claims_4403" TO service_role;
CREATE TABLE public."studio_shared_render_qa_4403" ("target_id" uuid,"source_claim_id" uuid,"source_id" uuid,"target_snapshot" jsonb,"qa_receipt" jsonb, PRIMARY KEY ("target_id","source_claim_id"));
GRANT INSERT,UPDATE,SELECT ON public."studio_shared_render_qa_4403" TO service_role;
CREATE TABLE public."studio_story_narration_claims" ("content_record_id" text,"fingerprint" text,"claim_token" uuid,"output_record_id" text,"profile_id" uuid,"voice_id" text,"script_sha256" text,"state" text,"provider_receipt" jsonb,"normalized_sha256" text, PRIMARY KEY ("content_record_id","fingerprint"));
CREATE TABLE public."tiktok_handoff_claims" ("claim_key" text,"output_record_id" text,"publish_id" text, PRIMARY KEY ("claim_key"));
GRANT INSERT,UPDATE,SELECT ON public."tiktok_handoff_claims" TO service_role;
\ir ../sql/efficiency-6091-writer-shadow-stage-2.sql
\ir ../sql/efficiency-6091-writer-shadow-stage-3.sql
\ir ../sql/efficiency-6091-writer-shadow-stage-4.sql
\ir ../sql/efficiency-6091-writer-shadow-stage-5.sql
SET ROLE service_role;
INSERT INTO public."carousel_slides" ("id","airtable_record_id","ig_child_container_id","voiceover","creative_directives","fields") VALUES ('00000000-0000-0000-0001-000000000001'::uuid,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL,NULL);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."content_items" ("id","airtable_record_id","content_profile_id","production_request_id","preferred_music_asset_id","content_title","content_status","primary_location","voiceover_status","thumbnail_url","extras") VALUES ('00000000-0000-0000-0002-000000000001'::uuid,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
INSERT INTO public."factory_narration_render_4891" ("revision_id","audio_claim_id","source_sha256","render_props_sha256","payload","media_contract","state","binding","reservation","artifact","technical_qa","creative_qa","job_id","drive_id","preview_key") VALUES ('00000000-0000-0000-0003-000000000001'::uuid,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
SET ROLE service_role;
INSERT INTO public."idea_batches" ("id","airtable_record_id","batch_id","status","quality","content_profile_airtable_id","fields") VALUES ('00000000-0000-0000-0004-000000000001'::uuid,NULL,NULL,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."idea_candidates" ("id","airtable_record_id","content_profile_id","candidate_title","idea_summary","status","payload","production_mode","production_source") VALUES ('00000000-0000-0000-0005-000000000001'::uuid,NULL,NULL,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL,NULL);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."platform_output_hold_events" ("id","output_uuid","output_record_id","operation","reason","source","actor") VALUES ('fixture-6-id',NULL,'https://drive.google.com/file/d/1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ/view',NULL,NULL,NULL,NULL);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."platform_outputs" ("id","airtable_record_id","content_item_id","content_profile_id","platform","format","platform_output_type","studio_output_type","aspect_ratio","output_status","render_status","review_status","publish_status","publish_method","test_run_id","output_title","output_caption","output_hashtags","thumbnail_url","final_file_url","publish_asset_url","studio_preview_url","platform_post_url","remotion_job_id","selected_assets","remotion_props","render_clip_list","creative_render_manifest","platform_publish_response","insights_metrics","error_messages","output_filename","final_file_storage_status","render_heal_fields","youtube_stage","tiktok_draft_status","tiktok_draft_type","asset_aspect_family","fb_publish_status","fb_image_publish_mode","studio_effective_voiceover_mode","studio_effective_background_music_mode","ig_carousel_status","asset_set_revision","fb_resolved_publish_mode","content_item_airtable_id","selected_assets_text","creative_render_manifest_text","render_clip_list_text","remotion_props_text","platform_publish_response_text","insights_metrics_text","production_request_output_text","publish_hold_reason","publish_hold_source","publish_hold_actor","publish_hold_release_note","publish_hold_release_actor") VALUES ('00000000-0000-0000-0007-000000000001'::uuid,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."production_request_outputs" ("id","airtable_record_id","production_request_id","platform_output_id","content_item_id","organization_id","brand_id","platform","output_type","aspect_ratio","effective_resolution","notes","brand_airtable_id","brand_airtable_ids","production_request_airtable_id","production_request_airtable_ids") VALUES ('00000000-0000-0000-0008-000000000001'::uuid,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL,NULL,NULL,NULL,NULL);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."production_requests" ("id","airtable_record_id","production_request_id","organization_id","brand_id","idea_candidate_id","created_by_user_id","selected_music_asset_id","request_status","requested_title","production_notes","master_asset_status","output_plan_status","variant_status","master_assets","output_plan","variant_manifest","production_job","publish_status","origin","promoted_content_item_id") VALUES ('00000000-0000-0000-0009-000000000001'::uuid,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL,NULL,NULL,NULL,NULL,NULL);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."rendering_review_attempts" ("id","airtable_record_id","fields") VALUES ('fixture-10-id',NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."rendering_review_jobs" ("id","airtable_record_id","fields") VALUES ('fixture-11-id',NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."rendering_review_messages" ("id","airtable_record_id","fields") VALUES ('fixture-12-id',NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."rendering_review_plans" ("id","airtable_record_id","fields") VALUES ('fixture-13-id',NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."rendering_review_requirements" ("id","airtable_record_id","fields") VALUES ('fixture-14-id',NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."rendering_review_sessions" ("id","airtable_record_id","fields") VALUES ('fixture-15-id',NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
INSERT INTO public."studio_4874_bryant_media_admissions" ("phase","transfer_id") VALUES ('https://drive.google.com/file/d/1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ/view',NULL);
INSERT INTO public."studio_idea_mode_audit" ("id","idea_id","idea_record_id","profile_id","actor_record_id","previous_mode","next_mode") VALUES ('00000000-0000-0000-0017-000000000001'::uuid,NULL,'https://drive.google.com/file/d/1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ/view',NULL,NULL,NULL,NULL);
SET ROLE service_role;
INSERT INTO public."studio_media_transfer_queue" ("id","airtable_record_id","source_media_asset_id","generated_media_asset_id","status","error_message","preview_error","payload") VALUES ('00000000-0000-0000-0018-000000000001'::uuid,NULL,NULL,NULL,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."studio_media_transfer_targets" ("transfer_id","production_request_output_id") VALUES ('00000000-0000-0000-0019-000000000001'::uuid,'00000000-0000-0000-0019-000000000001'::uuid);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."studio_render_claims_4403" ("claim_id","retry_of","output_id","group_key","source_snapshot","payload","state","job_id","status_url","render_url","terminal_proof","artifact_reservation","qa_receipt") VALUES ('00000000-0000-0000-0020-000000000001'::uuid,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
RESET ROLE;
SET ROLE service_role;
INSERT INTO public."studio_shared_render_qa_4403" ("target_id","source_claim_id","source_id","target_snapshot","qa_receipt") VALUES ('00000000-0000-0000-0021-000000000001'::uuid,'00000000-0000-0000-0021-000000000001'::uuid,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL);
RESET ROLE;
INSERT INTO public."studio_story_narration_claims" ("content_record_id","fingerprint","claim_token","output_record_id","profile_id","voice_id","script_sha256","state","provider_receipt","normalized_sha256") VALUES ('fixture-22-content_record_id','fixture-22-fingerprint',NULL,NULL,NULL,NULL,NULL,NULL,'{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}'::jsonb,NULL);
SET ROLE service_role;
INSERT INTO public."tiktok_handoff_claims" ("claim_key","output_record_id","publish_id") VALUES ('fixture-23-claim_key','https://drive.google.com/file/d/1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ/view',NULL);
RESET ROLE;

-- Duplicate/no-change and rollback do not add sticky observations.
SET ROLE service_role;
UPDATE public.carousel_slides SET "voiceover"="voiceover";
BEGIN;
INSERT INTO public.carousel_slides(id,fields) VALUES ('00000000-0000-0000-9999-000000000001','{"drive":"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ"}');
ROLLBACK;
RESET ROLE;
DO $test$
BEGIN
 IF (SELECT count(*) FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND t.tgname='efficiency_6091_writer_shadow' AND t.tgenabled='O')<>23 THEN RAISE EXCEPTION 'writer installation incomplete'; END IF;
 IF (SELECT count(*) FROM efficiency_6091_shadow.writer_observed_reference)<>22 THEN RAISE EXCEPTION 'positive/rollback parity failed'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_observed_reference WHERE file_id<>'1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ') THEN RAISE EXCEPTION 'wrong candidate'; END IF;
 IF has_table_privilege('service_role','efficiency_6091_shadow.writer_observed_reference','UPDATE,DELETE') OR has_schema_privilege('authenticated','efficiency_6091_shadow','USAGE')
 THEN RAISE EXCEPTION 'unexpected privilege'; END IF;
END $test$;
-- Worst known projection (platform_outputs), no-match cost versus no trigger.
CREATE TABLE public.eff6091_platform_outputs_baseline (LIKE public.platform_outputs INCLUDING ALL);
DO $bench$
DECLARE started timestamptz; baseline_us numeric; shadow_us numeric;
BEGIN
 started:=clock_timestamp();
 INSERT INTO public.eff6091_platform_outputs_baseline(id,selected_assets) SELECT md5('eff6091-'||i)::uuid,jsonb_build_object('source','unrelated-'||i) FROM generate_series(1,1000) i;
 baseline_us:=extract(epoch FROM clock_timestamp()-started)*1000000;
 started:=clock_timestamp();
 INSERT INTO public.platform_outputs(id,selected_assets) SELECT md5('eff6091-'||i)::uuid,jsonb_build_object('source','unrelated-'||i) FROM generate_series(1,1000) i;
 shadow_us:=extract(epoch FROM clock_timestamp()-started)*1000000;
 IF (SELECT count(*) FROM efficiency_6091_shadow.writer_observed_reference)<>22 OR (SELECT count(*) FROM efficiency_6091_shadow.writer_capture_gap)<>0 THEN RAISE EXCEPTION 'unrelated row created evidence'; END IF;
 RAISE NOTICE 'EFFICIENCY_6091_WRITER_BENCH rows=1000 baseline_us=% shadow_us=%',baseline_us,shadow_us;
END $bench$;
INSERT INTO public.platform_outputs(id,selected_assets) SELECT '00000000-0000-0000-9999-000000000002',jsonb_build_object('large',string_agg(md5(i::text),'')) FROM generate_series(1,20000)i;
DO $test$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_capture_gap WHERE scope='platform_outputs' AND reason='oversize_projection') THEN RAISE EXCEPTION 'oversize gap missing'; END IF;
END $test$;
SELECT 'EFFICIENCY_6091_ALL_WRITER_SHADOW_FIXTURE_PASS';
