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
CREATE TABLE public.factory_narration_correction_4891(output_id uuid);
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
INSERT INTO public.studio_render_claims_4403 SELECT id,'attached' FROM public.platform_outputs WHERE output_number=13191;
INSERT INTO public.factory_narration_correction_4891 SELECT id FROM public.platform_outputs WHERE output_number=13192;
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
\ir ../migrations/20261219_factory_exact_retirement_2959.sql
\ir ../migrations/20261219_factory_exact_retirement_hold_audit_2959.sql
DO $$
DECLARE inspected jsonb; applied jsonb; before_other jsonb; prior jsonb; target_id uuid; rid text; before_targets jsonb;
BEGIN
 IF has_function_privilege('authenticated','public.studio_factory_exact_retire_2959(boolean,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.studio_factory_exact_retire_2959(boolean,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unsafe RPC access'; END IF;
 SELECT id,airtable_record_id,to_jsonb(o) INTO target_id,rid,prior FROM public.platform_outputs o WHERE output_number=13188;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY id) INTO before_other FROM public.platform_outputs o WHERE id<>target_id;
 inspected:=public.studio_factory_exact_retire_2959(false,'{}');
 IF jsonb_array_length(inspected->'outputs')<>9 OR (SELECT count(*) FROM jsonb_array_elements(inspected->'outputs') j WHERE j->>'disposition'='eligible')<>4 THEN RAISE EXCEPTION 'inspection incorrect %',inspected; END IF;
 applied:=public.studio_factory_exact_retire_2959(true,jsonb_build_object(rid,'2026-12-19T15:00:00Z'));
 IF applied->'outputs'->0->>'disposition'<>'blocked' THEN RAISE EXCEPTION 'stale write accepted'; END IF;
 BEGIN
  PERFORM public.studio_factory_exact_retire_2959(true,'{"recPublishedSibling":"2026-12-19T16:00:00Z"}');
  RAISE EXCEPTION 'unauthorized accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'retirement manifest contains unauthorized identity' THEN RAISE; END IF;
 END;
 applied:=public.studio_factory_exact_retire_2959(true,jsonb_build_object(rid,'2026-12-19T16:00:00Z'));
 IF applied->'outputs'->0->>'disposition'<>'retired' THEN RAISE EXCEPTION 'eligible retirement failed %',applied; END IF;
 IF (SELECT output_status FROM public.platform_outputs WHERE id=target_id)<>'Skipped'
 OR (SELECT error_messages->>'old' FROM public.platform_outputs WHERE id=target_id)<>'keep'
 OR (SELECT to_jsonb(o)-ARRAY['output_status','review_status','do_not_publish','auto_publish_enabled','publish_retry_eligible','error_messages','updated_at'] FROM public.platform_outputs o WHERE id=target_id)
   IS DISTINCT FROM prior-ARRAY['output_status','review_status','do_not_publish','auto_publish_enabled','publish_retry_eligible','error_messages','updated_at']
 OR before_other IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM public.platform_outputs o WHERE id<>target_id)
 THEN RAISE EXCEPTION 'sibling or evidence changed'; END IF;
 applied:=public.studio_factory_exact_retire_2959(true,jsonb_build_object(rid,'2026-12-19T16:00:00Z'));
 IF applied->'outputs'->0->>'disposition'<>'already_retired' THEN RAISE EXCEPTION 'lost acknowledgement not recognized'; END IF;
END $$;

-- Regression: new hold must survive the canonical audit stamp, retaining all other data.
DO $$
DECLARE previous jsonb; after_row jsonb; applied jsonb; other_rows jsonb;
 excluded text[]:=ARRAY['output_status','review_status','do_not_publish','auto_publish_enabled','publish_retry_eligible','error_messages','updated_at','publish_hold_reason','publish_hold_source','publish_hold_actor','publish_hold_set_at','publish_hold_released_at','publish_hold_release_note','publish_hold_release_actor'];
BEGIN
 SELECT to_jsonb(o) INTO previous FROM public.platform_outputs o WHERE output_number=13154;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY id) INTO other_rows FROM public.platform_outputs o WHERE output_number<>13154;
 applied:=public.studio_factory_exact_retire_2959(true,'{"reclzyAJvjBppnBeQ":"2026-12-19T16:00:00Z"}');
 IF applied->'outputs'->0->>'disposition'<>'retired' THEN RAISE EXCEPTION 'new hold retirement failed'; END IF;
 SELECT to_jsonb(o) INTO after_row FROM public.platform_outputs o WHERE output_number=13154;
 IF after_row->>'publish_hold_reason'<>'Output was cancelled or skipped' OR after_row->>'publish_hold_actor'<>'system'
 OR after_row->>'publish_hold_set_at' IS NULL OR after_row->>'output_status'<>'Skipped'
 OR after_row->>'do_not_publish'<>'true' OR previous-excluded IS DISTINCT FROM after_row-excluded
 OR other_rows IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM public.platform_outputs o WHERE output_number<>13154)
 THEN RAISE EXCEPTION 'new hold audit or immutable data mismatch'; END IF;
END $$;
