\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.content_items(id uuid PRIMARY KEY,airtable_record_id text UNIQUE,content_profile_id uuid,production_request_id uuid,content_title text,updated_at timestamptz DEFAULT now());
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text UNIQUE,promoted_content_item_id uuid,variant_status text,updated_at timestamptz DEFAULT now());
CREATE TABLE public.production_request_outputs(id uuid PRIMARY KEY,airtable_record_id text UNIQUE,production_request_id uuid,platform_output_id uuid,content_item_id uuid,platform text,output_type text,enabled boolean,aspect_ratio text,production_request_airtable_id text,production_request_airtable_ids jsonb,brand_airtable_id text,updated_at timestamptz DEFAULT now());
CREATE INDEX ON public.production_request_outputs(production_request_id);
CREATE INDEX ON public.production_request_outputs(platform_output_id);
CREATE TABLE public.carousel_slides(id uuid PRIMARY KEY,deleted_from_carousel boolean,fields jsonb);
CREATE INDEX ON public.carousel_slides USING gin ((fields->'PO_Output_ID') jsonb_path_ops) WHERE deleted_from_carousel=false;
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY,output_number integer UNIQUE,airtable_record_id text UNIQUE,content_item_id uuid,content_profile_id uuid,platform text,
 platform_output_type text,output_title text,studio_preview_url text,updated_at timestamptz DEFAULT now(),
 output_status text,render_status text,review_status text,publish_status text,do_not_publish boolean,auto_publish_enabled boolean,
 publish_retry_eligible boolean,publish_hold_reason text,publish_hold_source text,publish_hold_set_at timestamptz,test_run_id text,
 production_approved_at timestamptz,scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,
 published_at timestamptz,platform_post_url text,platform_publish_response jsonb,platform_publish_response_text text,
 publish_asset_url text,selected_assets jsonb,render_clip_list jsonb,selected_clip_count integer,image_count integer,aspect_ratio text,
 error_messages jsonb,final_file_url text,output_caption text,output_hashtags text);
\ir ../migrations/20261221_meta_bulk_recovery_4630.sql
\ir ../migrations/20261221_meta_bulk_story_metadata_4630.sql
GRANT SELECT,UPDATE ON ALL TABLES IN SCHEMA public TO service_role;
CREATE FUNCTION pg_temp.assert_true(ok boolean,msg text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'assert: %',msg;END IF;END$$;
SELECT pg_temp.assert_true(NOT has_function_privilege('anon','public.studio_meta_bulk_recovery_4630(integer[],jsonb)','EXECUTE'),'anon denied');
SELECT pg_temp.assert_true(NOT has_function_privilege('authenticated','public.studio_meta_bulk_recovery_4630(integer[],jsonb)','EXECUTE'),'authenticated denied');
SELECT pg_temp.assert_true(has_function_privilege('service_role','public.studio_meta_bulk_recovery_4630(integer[],jsonb)','EXECUTE'),'service granted');
INSERT INTO content_items(id,airtable_record_id,content_profile_id,content_title)
SELECT md5('parent'||g)::uuid,'parent'||g,md5('profile')::uuid,'Fixture '||g FROM generate_series(1,3) g;
INSERT INTO production_requests(id,airtable_record_id,variant_status)
SELECT md5('request'||g)::uuid,'rec'||lpad(g::text,14,'0'),'Ready' FROM generate_series(1,3) g;
INSERT INTO production_request_outputs(id,airtable_record_id,platform,output_type,enabled,production_request_airtable_id,production_request_airtable_ids,brand_airtable_id)
SELECT md5('link'||n)::uuid,'rec'||lpad((n+100)::text,14,'0'),CASE WHEN n%2=1 THEN 'Instagram' ELSE 'Facebook' END,
 CASE WHEN n%2=1 THEN 'Carousel' ELSE 'Multi-Image Post' END,true,'rec'||lpad(((n+1)/2)::text,14,'0'),jsonb_build_array('rec'||lpad(((n+1)/2)::text,14,'0')),'samebrand'
 FROM generate_series(1,6) n;
INSERT INTO platform_outputs(id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,output_title,
 studio_preview_url,output_status,render_status,publish_status,do_not_publish,auto_publish_enabled,selected_clip_count,aspect_ratio,error_messages)
SELECT md5('output'||n)::uuid,n,'out'||n,md5('parent'||((n+1)/2))::uuid,md5('profile')::uuid,
 CASE WHEN n%2=1 THEN 'Instagram' ELSE 'Facebook' END,CASE WHEN n%2=1 THEN 'Instagram Carousel' ELSE 'Facebook Photo Set' END,
 'Fixture '||((n+1)/2),'https://media.chicagoshining.com/studio/previews/item4/rec'||lpad(((n+1)/2)::text,14,'0')||'/cover.jpg',
 'In Production','Native Photo Route','Not Ready',true,false,4,'4:5',
 jsonb_build_object('Production_Request_Output',jsonb_build_array('rec'||lpad((n+100)::text,14,'0')),
 'SM_False_Changes_Requested_Recovery_2563','{"issue":2563,"operation":"false_human_revision_reclassification","reason":"production_media_recovery_required","publishing_authorized":false,"publish_hold_preserved":true}'::jsonb,
 'Studio_Future_Preflight_Repair_20261120','{"reason":"native_gallery_has_zero_prepared_slides","provider_mutations":0}'::jsonb,
 'SM_Factory_User_Submitted_Approval_Reconciled_20261117','{"manual_owner_approval_intent":true,"factory_server_batch_accepted":false,"external_platform_publish_attempted":false}'::jsonb,
 'untouched','original') FROM generate_series(1,6) n;
-- one independent pair with provider evidence, one with a conflicting preexisting slide
UPDATE platform_outputs SET platform_post_url='https://example.test/claimed' WHERE output_number=3;
INSERT INTO carousel_slides VALUES(md5('slide')::uuid,false,'{"PO_Output_ID":[5]}');
-- twenty-five-output batch: nineteen irrelevant/excluded placeholders, six focused fixtures.
INSERT INTO platform_outputs(id,output_number,airtable_record_id,platform,test_run_id)
SELECT md5('extra'||n)::uuid,n,'out'||n,'Instagram','test' FROM generate_series(7,25) n;
SELECT pg_temp.assert_true(public.studio_meta_bulk_recovery_4630(ARRAY[]::int[])='[]'::jsonb,'idle zero');
SELECT pg_temp.assert_true(jsonb_array_length(public.studio_meta_bulk_recovery_4630(ARRAY(SELECT generate_series(1,25))))=25,'preflight row count');
SELECT pg_temp.assert_true((SELECT count(*) FROM content_items WHERE production_request_id IS NOT NULL)=0,'plan is read only');
SET LOCAL ROLE service_role;
CREATE TEMP TABLE actual AS SELECT public.studio_meta_bulk_recovery_4630(ARRAY(SELECT generate_series(1,25)),'[[1,2],[3,4],[5,6]]') AS value;
RESET ROLE;
SELECT pg_temp.assert_true((SELECT count(*) FROM jsonb_array_elements((SELECT value FROM actual)) x WHERE x->>'disposition'='repaired_metadata')=2,'only eligible pair changes');
SELECT pg_temp.assert_true((SELECT count(*) FROM production_request_outputs WHERE platform_output_id IS NOT NULL AND aspect_ratio='4:5')=2,'both links');
SELECT pg_temp.assert_true((SELECT count(*) FROM content_items WHERE production_request_id IS NOT NULL)=1,'one parent');
SELECT pg_temp.assert_true((SELECT count(*) FROM production_requests WHERE promoted_content_item_id IS NOT NULL)=1,'one request');
SELECT pg_temp.assert_true((SELECT count(*) FROM platform_outputs WHERE output_number BETWEEN 1 AND 6 AND do_not_publish AND NOT auto_publish_enabled AND output_status='In Production' AND scheduled_post_date IS NULL AND error_messages->>'untouched'='original')=6,'fences and history retained');
SELECT pg_temp.assert_true((SELECT count(*) FROM platform_outputs WHERE error_messages ? 'SM_4630_Bulk_Lineage_Receipt_v1')=2,'two durable receipts');
SELECT pg_temp.assert_true((public.studio_meta_bulk_recovery_4630(ARRAY[1,2],'[[1,2]]')->0->'attempt'->>'changed')='false','replay does not mutate');
DO $$BEGIN
  BEGIN PERFORM public.studio_meta_bulk_recovery_4630(ARRAY(SELECT generate_series(1,51))); RAISE EXCEPTION 'oversize accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM public.studio_meta_bulk_recovery_4630(ARRAY[1,2,2]); RAISE EXCEPTION 'duplicate accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM public.studio_meta_bulk_recovery_4630(ARRAY[1,2],'[[1,3]]'); RAISE EXCEPTION 'out of scope accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
-- Same existing isolated transaction, 25 explicit targets can be submitted.
SELECT pg_temp.assert_true(NOT has_function_privilege('anon','public.studio_meta_bulk_story_metadata_4630(jsonb)','EXECUTE'),'caption anon denied');
SELECT pg_temp.assert_true(NOT has_function_privilege('authenticated','public.studio_meta_bulk_story_metadata_4630(jsonb)','EXECUTE'),'caption auth denied');
SELECT pg_temp.assert_true(has_function_privilege('service_role','public.studio_meta_bulk_story_metadata_4630(jsonb)','EXECUTE'),'caption service allowed');
INSERT INTO platform_outputs(id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,output_title,studio_preview_url,output_status,render_status,publish_status,do_not_publish,auto_publish_enabled,aspect_ratio,error_messages,final_file_url)
SELECT md5('story'||n)::uuid,n,'story'||n,md5('story_parent')::uuid,md5('profile')::uuid,
'Instagram','Instagram Story','Story fixture','https://media.chicagoshining.com/studio/previews/fixture.mp4','In Production','Rendered','Not Ready',true,false,'9:16',
'{"SM_False_Changes_Requested_Recovery_2563":{"issue":2563,"operation":"false_human_revision_reclassification","publishing_authorized":false,"publish_hold_preserved":true},"Studio_Future_Preflight_Repair_20261120":{"reason":"output_caption_missing","provider_mutations":0},"history":"preserve"}',
'https://drive.google.com/file/d/fixture/view' FROM generate_series(101,125) n;
UPDATE platform_outputs SET error_messages=error_messages||'{"Platform_Post_ID":"already"}'::jsonb WHERE output_number=102;
UPDATE platform_outputs SET studio_preview_url='https://media.chicagoshining.com/studio/previews/wrong.mp4' WHERE output_number=103;
UPDATE platform_outputs SET output_caption='existing' WHERE output_number=104;
INSERT INTO platform_outputs(id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,output_title,studio_preview_url,output_status,render_status,publish_status,review_status,do_not_publish,auto_publish_enabled,aspect_ratio,error_messages,final_file_url,output_caption,output_hashtags)
VALUES(md5('source')::uuid,200,'source',md5('story_parent')::uuid,md5('profile')::uuid,'Facebook','Facebook Story','Story fixture','https://media.chicagoshining.com/studio/previews/fixture.mp4','Published','Rendered','Published','Approved',false,true,'9:16','{}','https://drive.google.com/file/d/fixture/view','Prior approved text','#Fixture');
SELECT pg_temp.assert_true(public.studio_meta_bulk_story_metadata_4630('[]')='[]','idle caption');
SET LOCAL ROLE service_role;
CREATE TEMP TABLE captions AS SELECT public.studio_meta_bulk_story_metadata_4630((SELECT jsonb_agg(jsonb_build_object('target',n,'source',200,'caption','Fresh proposed Story caption #Fixture','hashtags','#Fixture')) FROM generate_series(101,125) n)) value;
RESET ROLE;
SELECT pg_temp.assert_true((SELECT count(*) FROM jsonb_array_elements((SELECT value FROM captions)) x WHERE (x->>'changed')::boolean)=22,'22 of 25 independently eligible');
SELECT pg_temp.assert_true((SELECT count(*) FROM platform_outputs WHERE output_number BETWEEN 101 AND 125 AND error_messages ? 'SM_4630_Bulk_Story_Caption_Proposal_v1' AND error_messages->>'history'='preserve' AND do_not_publish AND NOT auto_publish_enabled AND output_status='In Production' AND scheduled_post_date IS NULL)=22,'no hold or schedule change; preserved history');
SELECT pg_temp.assert_true((SELECT output_caption FROM platform_outputs WHERE output_number=104)='existing','no overwrite');
SELECT pg_temp.assert_true((SELECT output_caption FROM platform_outputs WHERE output_number=200)='Prior approved text','source unchanged');
SELECT pg_temp.assert_true(public.studio_meta_bulk_story_metadata_4630('[{"target":101,"source":200,"caption":"Do not replay","hashtags":""}]')->0->>'changed'='false','idempotent');
DO $$BEGIN
  BEGIN PERFORM public.studio_meta_bulk_story_metadata_4630((SELECT jsonb_agg(jsonb_build_object('target',n,'source',200,'caption','test','hashtags','')) FROM generate_series(1,51) n)); RAISE EXCEPTION 'oversize accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM public.studio_meta_bulk_story_metadata_4630('[{"target":101,"source":200,"caption":"test","hashtags":""},{"target":101,"source":200,"caption":"test","hashtags":""}]'); RAISE EXCEPTION 'duplicate accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
ROLLBACK;
