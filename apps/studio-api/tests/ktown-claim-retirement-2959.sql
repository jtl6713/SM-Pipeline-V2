\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.content_items(id uuid PRIMARY KEY,content_profile_id uuid);
CREATE TABLE public.platform_outputs(
id uuid PRIMARY KEY,output_number int,airtable_record_id text,content_item_id uuid,content_profile_id uuid,platform text,
output_status text,render_status text,review_status text,publish_status text,do_not_publish boolean,auto_publish_enabled boolean,
publish_retry_eligible boolean,updated_at timestamptz,error_messages jsonb,test_run_id text,published_at timestamptz,platform_post_url text,
scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,publish_next_retry_at timestamptz,
platform_publish_response jsonb,youtube_stage text,tiktok_draft_status text,fb_publish_status text,ig_carousel_status text,
output_caption text,final_file_url text,publish_hold_reason text,publish_hold_source text);
CREATE TABLE public.studio_render_claims_4403(output_id uuid,state text);
CREATE TABLE public.factory_scoped_mix_4324(output_id uuid,state text);
CREATE TABLE public.factory_narration_correction_4891(revision_id uuid PRIMARY KEY,output_id uuid UNIQUE,output_record_id text,output_number int,content_item_id uuid,profile_id uuid,intent jsonb,state text CONSTRAINT factory_narration_correction_4891_state_check CHECK(state IN ('held_pending_narration','completed')));
CREATE TABLE public.factory_narration_render_4891(revision_id uuid PRIMARY KEY,audio_claim_id uuid,state text CONSTRAINT factory_narration_render_4891_state_check CHECK(state IN ('bound','attached','artifact_reserved','awaiting_qa','technical_verified','creative_verified','completed')),job_id text,binding jsonb,reservation jsonb,artifact jsonb,drive_id text,technical_qa jsonb,creative_qa jsonb,preview_key text,payload jsonb,updated_at timestamptz);
CREATE TABLE public.factory_narration_audio_4891(claim_id uuid PRIMARY KEY,state text);
CREATE TABLE public.factory_narration_audio_member_4891(revision_id uuid PRIMARY KEY,claim_id uuid);
ALTER TABLE public.platform_outputs ADD COLUMN output_hashtags text, ADD COLUMN studio_preview_url text, ADD COLUMN publish_asset_url text, ADD COLUMN remotion_job_id text, ADD COLUMN remotion_props jsonb, ADD COLUMN output_filename text;
CREATE FUNCTION public.studio_4891_final_bag(jsonb,uuid,jsonb,jsonb,jsonb,jsonb) RETURNS jsonb LANGUAGE sql AS $$ SELECT $1 $$;
CREATE TABLE public.factory_held_caption_4891(output_id uuid);
CREATE TABLE public.tiktok_handoff_claims(output_record_id text);
INSERT INTO public.content_items VALUES
('a1198948-b07c-48a3-b561-85a4427dbc26','aa4b857d-e588-46aa-97ba-77cdd3c25dff'),
('cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2','aa4b857d-e588-46aa-97ba-77cdd3c25dff');
INSERT INTO public.platform_outputs(id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,updated_at,error_messages) VALUES
('7556cc27-5b35-4d5a-a3b9-b10b6a41387d',12977,'recnRiEibzoPjGorD','a1198948-b07c-48a3-b561-85a4427dbc26','aa4b857d-e588-46aa-97ba-77cdd3c25dff','Instagram','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}'),
('a052d926-9026-4c1e-b4f9-549f26b7898f',13154,'reclzyAJvjBppnBeQ','a1198948-b07c-48a3-b561-85a4427dbc26','aa4b857d-e588-46aa-97ba-77cdd3c25dff','Facebook','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}'),
('4f03fd77-5701-456d-a3d7-814dab097ec0',13155,'recHsXbr3d6Hf9XBH','a1198948-b07c-48a3-b561-85a4427dbc26','aa4b857d-e588-46aa-97ba-77cdd3c25dff','TikTok','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}'),
('9ce666d2-e474-4e1e-a669-1b00ec9add85',13156,'recCVgxxVgphRfGED','a1198948-b07c-48a3-b561-85a4427dbc26','aa4b857d-e588-46aa-97ba-77cdd3c25dff','YouTube','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}'),
('94820539-4423-43ec-aab7-f07f933b6c2d',13188,'recd8QxtBZwt8BI6F','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2','aa4b857d-e588-46aa-97ba-77cdd3c25dff','Facebook','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}'),
('f3b214d4-7e0f-4b3c-bbe3-8a6eaecf23fc',13189,'recyvYL3VEw8h7BIT','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2','aa4b857d-e588-46aa-97ba-77cdd3c25dff','TikTok','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}'),
('960e74ad-b15a-48de-ad62-73baa822a60e',13190,'recAmnTDNQLWrGXIQ','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2','aa4b857d-e588-46aa-97ba-77cdd3c25dff','Instagram','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}'),
('77017fd9-f2e9-4313-9d8c-e42403761310',13191,'recvrFCBp7mEiwP6k','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2','aa4b857d-e588-46aa-97ba-77cdd3c25dff','Facebook','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}'),
('bf63e10d-5db3-44c0-aa3a-4b85b3aa13c0',13192,'recjgrQMUF6hq7vQU','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2','aa4b857d-e588-46aa-97ba-77cdd3c25dff','Instagram','Ready for Review','Rendered',NULL,'Not Ready',false,false,false,'2026-12-19T16:00:00Z','{}');
INSERT INTO public.platform_outputs SELECT 'ffffffff-ffff-4fff-8fff-ffffffffffff',12917,'recPublishedSibling',content_item_id,content_profile_id,platform,
 'Published','Rendered','Approved','Published',false,false,false,updated_at,'{"archive":"preserve"}',NULL,clock_timestamp(),'https://example.test/published',
 NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'sibling','original','hold','pipeline'
 FROM public.platform_outputs WHERE output_number=13188;
UPDATE public.platform_outputs SET output_caption='old',final_file_url='original',publish_hold_reason='existing hold',publish_hold_source='pipeline',do_not_publish=true,error_messages='{"old":"keep"}' WHERE output_number=13188;
UPDATE public.platform_outputs SET scheduled_post_date=clock_timestamp() WHERE output_number=13189;
UPDATE public.platform_outputs SET error_messages='{"Platform_Post_ID":"known"}' WHERE output_number=13190;
UPDATE public.platform_outputs SET youtube_stage='YT1' WHERE output_number=12977;
ALTER TABLE public.platform_outputs
 ADD COLUMN publish_hold_actor text, ADD COLUMN publish_hold_set_at timestamptz,
 ADD COLUMN publish_hold_released_at timestamptz, ADD COLUMN publish_hold_release_note text, ADD COLUMN publish_hold_release_actor text;
-- Reproduce the production trigger's new-hold stamp. Existing holds must not change.
CREATE FUNCTION public.fixture_stamp_hold() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.do_not_publish IS TRUE AND OLD.do_not_publish IS DISTINCT FROM true THEN
  NEW.publish_hold_reason:='Output was cancelled or skipped';
  NEW.publish_hold_source:='pipeline'; NEW.publish_hold_actor:='system';
  NEW.publish_hold_set_at:=clock_timestamp();
  NEW.publish_hold_released_at:=NULL; NEW.publish_hold_release_note:=NULL; NEW.publish_hold_release_actor:=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER stamp_platform_output_publish_hold BEFORE UPDATE OF do_not_publish ON public.platform_outputs
 FOR EACH ROW EXECUTE FUNCTION public.fixture_stamp_hold();

INSERT INTO public.factory_narration_correction_4891
SELECT v.revision,p.id,p.airtable_record_id,p.output_number,p.content_item_id,p.content_profile_id,'{"caption":"unchanged"}','held_pending_narration'
FROM public.platform_outputs p JOIN (VALUES
(13188,'a7183320-e467-47a6-abbc-3c6bf3abea91'::uuid),(13189,'10a04259-7a85-4cc9-8068-d71ff623f342'::uuid),
(13190,'7dda49ad-4962-414b-aea1-325ddd4fc6e2'::uuid),(13191,'1a6c7049-f695-40d8-97df-36986b9c53d0'::uuid),
(13192,'4e53508c-a715-42c2-873b-53abd1e91370'::uuid)) v(num,revision) ON p.output_number=v.num;
UPDATE public.platform_outputs p SET output_status='In Production',render_status='Rendered',do_not_publish=true,scheduleD_post_date=NULL,
 error_messages=jsonb_build_object('Studio_Narration_Correction_4891',jsonb_build_object('revision_id',c.revision_id,'state','held_pending_narration'),'original','preserve'),
 updated_at=v.stamp FROM public.factory_narration_correction_4891 c,
 (VALUES (13188,'2026-12-19 04:36:51.53458+00'::timestamptz),(13189,'2026-12-19 04:36:51.543064+00'::timestamptz),
 (13190,'2026-12-19 04:36:51.493082+00'::timestamptz),(13191,'2026-12-19 04:19:55.103812+00'::timestamptz),(13192,'2026-12-19 04:19:55.088871+00'::timestamptz)) v(num,stamp)
 WHERE c.output_id=p.id AND p.output_number=v.num;
INSERT INTO public.factory_narration_audio_4891 VALUES ('b695663a-58eb-462d-9c43-230052627ff5','committed');
INSERT INTO public.factory_narration_audio_member_4891 SELECT revision_id,'b695663a-58eb-462d-9c43-230052627ff5' FROM public.factory_narration_correction_4891 WHERE output_number IN (13191,13192);
INSERT INTO public.factory_narration_render_4891(revision_id,audio_claim_id,state,job_id,binding,updated_at)
 VALUES ('1a6c7049-f695-40d8-97df-36986b9c53d0','b695663a-58eb-462d-9c43-230052627ff5','attached','job-20261219042124-4aa06b7d-c433638d455d3b6b8462f7922c80d6e8',
 '{"claim_id":"1a6c7049-f695-40d8-97df-36986b9c53d0","job_id":"job-20261219042124-4aa06b7d-c433638d455d3b6b8462f7922c80d6e8","filename":"managed-v1-job-20261219042124-4aa06b7d-c433638d455d3b6b8462f7922c80d6e8-d3fda0bbe31c92f5b38f7e4b3ecc4168.mp4"}',clock_timestamp()),
 ('4e53508c-a715-42c2-873b-53abd1e91370','b695663a-58eb-462d-9c43-230052627ff5','bound',NULL,NULL,clock_timestamp());
-- Production uses stored generated columns; BEFORE UPDATE sees undefined NEW values.
ALTER TABLE public.platform_outputs
 ADD COLUMN remotion_props_text text GENERATED ALWAYS AS (remotion_props::text) STORED,
 ADD COLUMN production_request_output_text text GENERATED ALWAYS AS (coalesce(error_messages->>'Production_Request_Output','')) STORED,
 ADD COLUMN home_failure_candidate boolean GENERATED ALWAYS AS (lower(coalesce(output_status,'')) LIKE '%failed%') STORED;
\ir ../migrations/20261219_ktown_claim_retirement_2959.sql
\ir ../migrations/20261219_ktown_retirement_generated_guard_2959.sql
CREATE TRIGGER guard_staged_narration BEFORE UPDATE ON public.platform_outputs FOR EACH ROW EXECUTE FUNCTION public.studio_4891_guard_staged_narration();
DO $$
DECLARE e jsonb:=jsonb_build_object('schema','studio.ktown-discard-host.1','correction_disabled',true,'runner_idle',true,'bound_admission_absent',true,'terminal','{"schema":1,"claim":"1a6c7049-f695-40d8-97df-36986b9c53d0","jobId":"job-20261219042124-4aa06b7d-c433638d455d3b6b8462f7922c80d6e8","filename":"managed-v1-job-20261219042124-4aa06b7d-c433638d455d3b6b8462f7922c80d6e8-d3fda0bbe31c92f5b38f7e4b3ecc4168.mp4","admissionDigest":"6ed0cb0124451d858613420cf481fe35eea4bca5ba9617182d7e7f730fc0fc8c","status":"completed","createdAt":"2026-12-19T04:21:24.017Z","updatedAt":"2026-12-19T04:21:43.938Z","completedAt":"2026-12-19T04:21:43.938Z","artifact":{"bytes":5878176,"sha256":"45ff433303ede56aab5e0e4eb6ddf9eab837a14af1ad2c829eb3f9fe7584e6a5"}}'::jsonb);
 response jsonb; siblings jsonb; immutable jsonb;
BEGIN
 IF has_function_privilege('anon','public.studio_2959_discard_ktown_revisions(jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.studio_2959_discard_ktown_revisions(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'unsafe access'; END IF;
 BEGIN
  UPDATE public.platform_outputs SET output_status='Skipped' WHERE output_number=13188;
  RAISE EXCEPTION 'generic skip accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM public.studio_2959_discard_ktown_revisions(e||'{"bound_admission_absent":false}');
  RAISE EXCEPTION 'bad evidence accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'host_evidence_unverified' THEN RAISE; END IF; END;
 -- A conflicting claim must roll back all earlier mutations in the same call.
 INSERT INTO public.studio_render_claims_4403 SELECT id,'attached' FROM public.platform_outputs WHERE output_number=13190;
 BEGIN
  PERFORM public.studio_2959_discard_ktown_revisions(e);
  RAISE EXCEPTION 'conflict ignored';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'output_fenced_13190' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM public.factory_narration_correction_4891 WHERE state<>'held_pending_narration') THEN RAISE EXCEPTION 'partial cancellation'; END IF;
 DELETE FROM public.studio_render_claims_4403;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY id) INTO siblings FROM public.platform_outputs p WHERE output_number NOT BETWEEN 13188 AND 13192;
 SELECT jsonb_agg(to_jsonb(p)-ARRAY['output_status','review_status','publish_retry_eligible','error_messages','updated_at'] ORDER BY id) INTO immutable FROM public.platform_outputs p WHERE output_number BETWEEN 13188 AND 13192;
 response:=public.studio_2959_discard_ktown_revisions(e);
 IF (SELECT count(*) FROM jsonb_array_elements(response->'outputs') q WHERE q->>'disposition'='retired')<>5
 OR (SELECT count(*) FROM public.platform_outputs WHERE output_number BETWEEN 13188 AND 13192 AND output_status='Skipped' AND do_not_publish AND error_messages->>'original'='preserve')<>5
 OR (SELECT count(*) FROM public.factory_narration_correction_4891 WHERE state='owner_discarded')<>5
 OR (SELECT count(*) FROM public.factory_narration_render_4891 WHERE state='owner_discarded')<>2
 OR siblings IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.platform_outputs p WHERE output_number NOT BETWEEN 13188 AND 13192)
 OR immutable IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(p)-ARRAY['output_status','review_status','publish_retry_eligible','error_messages','updated_at'] ORDER BY id) FROM public.platform_outputs p WHERE output_number BETWEEN 13188 AND 13192)
 THEN RAISE EXCEPTION 'retirement mismatch %',response; END IF;
 response:=public.studio_2959_discard_ktown_revisions(e);
 IF (SELECT count(*) FROM jsonb_array_elements(response->'outputs') q WHERE q->>'disposition'='already_retired')<>5 THEN RAISE EXCEPTION 'idempotence failed'; END IF;
END $$;

-- Little Tokyo was already skipped by the ordinary authorized Delete path.
UPDATE public.platform_outputs SET output_status='Skipped',review_status='Skipped',do_not_publish=true
 WHERE output_number=12977;
CREATE TEMP TABLE prior_receipt_state AS
 SELECT id,to_jsonb(p) row_json FROM public.platform_outputs p;
\ir ../migrations/20261219_little_tokyo_existing_delete_receipt_2959.sql
CREATE TEMP TABLE first_receipt_state AS SELECT id,to_jsonb(p) row_json FROM public.platform_outputs p;
\ir ../migrations/20261219_little_tokyo_existing_delete_receipt_2959.sql
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.platform_outputs p JOIN prior_receipt_state q USING(id)
  WHERE CASE WHEN p.output_number=12977 THEN
    to_jsonb(p)-ARRAY['error_messages','updated_at'] IS DISTINCT FROM q.row_json-ARRAY['error_messages','updated_at']
    OR p.error_messages-'Studio_Factory_Exact_Retirement_2959' IS DISTINCT FROM q.row_json->'error_messages'
    OR p.error_messages->'Studio_Factory_Exact_Retirement_2959'->>'source' IS DISTINCT FROM 'verified_existing_owner_delete'
   ELSE to_jsonb(p) IS DISTINCT FROM q.row_json END)
 OR EXISTS(SELECT 1 FROM public.platform_outputs p JOIN first_receipt_state q USING(id) WHERE to_jsonb(p) IS DISTINCT FROM q.row_json)
 THEN RAISE EXCEPTION 'existing-delete receipt mutated output or was not idempotent'; END IF;
END $$;
