\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.content_profiles(id uuid PRIMARY KEY,airtable_record_id text UNIQUE);
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,output_number int UNIQUE,airtable_record_id text UNIQUE,content_item_id uuid,content_profile_id uuid,platform text,platform_output_type text,output_title text,output_status text,review_status text,render_status text,publish_status text,do_not_publish boolean,auto_publish_enabled boolean,publish_retry_eligible boolean,published_at timestamptz,platform_post_url text,platform_publish_response jsonb,platform_publish_response_text text,scheduled_post_date timestamptz,studio_scheduled_at timestamptz,publish_hold_reason text,publish_hold_source text,test_run_id text,selected_assets jsonb,render_clip_list jsonb,selected_clip_count int,image_count int,aspect_ratio text,error_messages jsonb,updated_at timestamptz);
CREATE TABLE public.carousel_slides(id uuid PRIMARY KEY,airtable_record_id text UNIQUE,current_order int,deleted_from_carousel boolean,fields jsonb,ig_child_container_id text,updated_at timestamptz);
CREATE INDEX ON public.carousel_slides USING gin ((fields->'PO_Output_ID') jsonb_path_ops) WHERE deleted_from_carousel=false;
CREATE TABLE public.media_assets(id uuid PRIMARY KEY,airtable_record_id text UNIQUE,google_drive_file_id text,asset_name text,active boolean,do_not_use boolean,media_class text,asset_status text,metadata jsonb);
\ir ../migrations/20261221_meta_bulk_gallery_sources_4630.sql
GRANT SELECT,UPDATE ON ALL TABLES IN SCHEMA public TO service_role;
CREATE FUNCTION pg_temp.ok(v boolean,m text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF v IS DISTINCT FROM true THEN RAISE EXCEPTION '%',m;END IF;END$$;
SELECT pg_temp.ok(NOT has_function_privilege('anon','public.studio_meta_bulk_restore_gallery_sources_4630(jsonb)','EXECUTE'),'anon denied');
SELECT pg_temp.ok(NOT has_function_privilege('authenticated','public.studio_meta_bulk_restore_gallery_sources_4630(jsonb)','EXECUTE'),'authenticated denied');
SELECT pg_temp.ok(has_function_privilege('service_role','public.studio_meta_bulk_restore_gallery_sources_4630(jsonb)','EXECUTE'),'service allowed');
INSERT INTO content_profiles VALUES(md5('profile')::uuid,'rec00000000000001');
INSERT INTO media_assets
SELECT md5('asset'||i)::uuid,'rec'||lpad((100+i)::text,14,'0'),'owned_drive_'||lpad(i::text,10,'0'),'image'||i,true,false,'Image','Available','{"rights_status":"Owned","content_profile_airtable_id":"rec00000000000001"}' FROM generate_series(1,2)i;
INSERT INTO platform_outputs(id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,output_title,output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,selected_clip_count,image_count,aspect_ratio,error_messages,updated_at)
VALUES(md5('target')::uuid,2,'rec00000000000002',md5('parent')::uuid,md5('profile')::uuid,'Facebook','Facebook Photo Set','same','In Production',NULL,'Native Photo Route','Not Ready',true,false,2,2,'4:5','{"SM_False_Changes_Requested_Recovery_2563":{"reason":"provider_reconciliation_required","publish_hold_preserved":true},"Studio_Recovery_Source_Gallery_Verified_20261121":{"source_image_count":2,"source_order_unique_and_cover_verified":true},"Studio_Overdue_Preflight_Repair_20261120":{"no_saved_creation_identity_found":true},"Publish_Attempt_Count":2,"untouched":"yes"}','2026-11-21T00:00:00Z'),
(md5('source')::uuid,1,'rec00000000000003',md5('parent')::uuid,md5('profile')::uuid,'Instagram','Instagram Carousel','same','Approved for Publishing','Approved','Native Photo Route','Ready to Publish',false,true,2,2,'4:5','{}','2026-11-21T00:00:00Z');
WITH c AS (SELECT jsonb_agg(jsonb_build_object('order',i,'url','https://media.chicagoshining.com/studio/previews/lettered/rec00000000000003/'||(i-1)||'.jpg','googleDriveFileId','owned_drive_'||lpad(i::text,10,'0'),'mediaAssetRecordId','owned_drive_'||lpad(i::text,10,'0')) ORDER BY i) AS clips FROM generate_series(1,2)i)
UPDATE platform_outputs SET selected_assets=jsonb_build_object('selected_clips',c.clips),render_clip_list=c.clips FROM c WHERE output_number=1;
INSERT INTO carousel_slides
SELECT md5('slide'||i)::uuid,'rec'||lpad((200+i)::text,14,'0'),i,false,
jsonb_build_object('PO_Output_ID',jsonb_build_array(2),'Platform Output',jsonb_build_array('rec00000000000002'),'Slide Number',i,'Current Order',i,'Final Image URL',u,'Current Image URL',u,'Asset_4x5_Public_URL',u,'Asset_4x5_Public_Status','Ready','Review Status','Final Approved','Shared_Asset_Approved',true,'Is Cover',i=1),NULL,'2026-11-21T00:00:00Z'
FROM generate_series(1,2)i CROSS JOIN LATERAL (SELECT 'https://media.chicagoshining.com/studio/previews/lettered/rec00000000000002/'||(i-1)||'.jpg' u)x;
CREATE TEMP TABLE payload AS
SELECT jsonb_build_array(jsonb_build_object('target_id',md5('target')::uuid,'source_id',md5('source')::uuid,'target_revision','2026-11-21T00:00:00Z','source_revision','2026-11-21T00:00:00Z','proof_run',123456789,'slides',
jsonb_agg(jsonb_build_object('order',i,'slide_record','rec'||lpad((200+i)::text,14,'0'),'slide_revision','2026-11-21T00:00:00Z','asset_record','rec'||lpad((100+i)::text,14,'0'),'drive_id','owned_drive_'||lpad(i::text,10,'0'),'source_url','https://media.chicagoshining.com/studio/previews/lettered/rec00000000000003/'||(i-1)||'.jpg','target_url','https://media.chicagoshining.com/studio/previews/lettered/rec00000000000002/'||(i-1)||'.jpg','source_sha256',repeat(i::text,64),'target_sha256',repeat(i::text,64)) ORDER BY i))) v FROM generate_series(1,2)i;
SELECT pg_temp.ok(public.studio_meta_bulk_restore_gallery_sources_4630('[]')='[]','empty batch');
SELECT pg_temp.ok(public.studio_meta_bulk_restore_gallery_sources_4630(jsonb_set((SELECT v FROM payload),'{0,slides,1,target_sha256}',to_jsonb(repeat('f',64))))->0->>'disposition'='unchanged','late proof failure');
SELECT pg_temp.ok((SELECT count(*) FROM carousel_slides WHERE fields ? 'Asset_Family_Key')=0,'first slide update rolled back');
SELECT pg_temp.ok((SELECT selected_assets IS NULL FROM platform_outputs WHERE output_number=2),'target unchanged');
UPDATE media_assets SET do_not_use=true WHERE asset_name='image2';
SELECT pg_temp.ok(public.studio_meta_bulk_restore_gallery_sources_4630((SELECT v FROM payload))->0->>'reason'='catalog_provenance_invalid','excluded source');
UPDATE media_assets SET do_not_use=false WHERE asset_name='image2';
UPDATE carousel_slides SET ig_child_container_id='provider' WHERE current_order=2;
SELECT pg_temp.ok(public.studio_meta_bulk_restore_gallery_sources_4630((SELECT v FROM payload))->0->>'reason'='original_slide_changed','provider evidence refused');
UPDATE carousel_slides SET ig_child_container_id=NULL WHERE current_order=2;
GRANT SELECT ON payload TO service_role;
SET LOCAL ROLE service_role;
CREATE TEMP TABLE actual AS SELECT public.studio_meta_bulk_restore_gallery_sources_4630((SELECT v FROM payload)) v;
RESET ROLE;
SELECT pg_temp.ok((SELECT v->0->>'disposition'='metadata_repaired_held' FROM actual),'successful exact repair');
SELECT pg_temp.ok((SELECT selected_assets->'selected_clips'=render_clip_list AND jsonb_array_length(render_clip_list)=2 AND do_not_publish AND NOT auto_publish_enabled AND review_status IS NULL AND output_status='In Production' AND publish_status='Not Ready' AND scheduled_post_date IS NULL AND error_messages->>'Publish_Attempt_Count'='2' AND error_messages->>'untouched'='yes' FROM platform_outputs WHERE output_number=2),'only metadata changed');
SELECT pg_temp.ok((SELECT count(*) FROM carousel_slides WHERE fields ? 'Asset_Family_Key' AND fields->>'Review Status'='Final Approved' AND fields->>'Shared_Asset_Approved'='true' AND NOT(fields ? 'Approved For Final'))=2,'original review flags unchanged');
SELECT pg_temp.ok((SELECT updated_at='2026-11-21T00:00:00Z'::timestamptz AND auto_publish_enabled FROM platform_outputs WHERE output_number=1),'source untouched');
SELECT pg_temp.ok(public.studio_meta_bulk_restore_gallery_sources_4630((SELECT v FROM payload))->0->>'reason'='target_revision_changed','no replay');
ROLLBACK;
