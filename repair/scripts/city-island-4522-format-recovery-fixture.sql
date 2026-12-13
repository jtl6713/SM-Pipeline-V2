-- Disposable, synthetic PostgreSQL fixture; never run on production.
\set ON_ERROR_STOP on
CREATE TABLE public.idea_candidates(
 id uuid PRIMARY KEY,airtable_record_id text UNIQUE,status text,payload jsonb,updated_at timestamptz
);
CREATE TABLE public.production_requests(
 id uuid PRIMARY KEY,airtable_record_id text UNIQUE,idea_candidate_id uuid,request_status text,
 promoted_content_item_id uuid,publish_status jsonb,production_job jsonb,master_asset_status text,
 production_notes text,master_assets jsonb,output_plan jsonb,output_plan_status text,variant_manifest jsonb,
 variant_status text,updated_at timestamptz
);
CREATE TABLE public.content_items(
 id uuid PRIMARY KEY,airtable_record_id text UNIQUE,production_request_id uuid,content_profile_id uuid,
 extras jsonb,voiceover_status text,thumbnail_url text,preferred_music_asset_id uuid,updated_at timestamptz
);
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY,airtable_record_id text UNIQUE,output_number integer,content_item_id uuid,content_profile_id uuid,
 platform text,studio_output_type text,output_status text,review_status text,publish_status text,
 do_not_publish boolean,auto_publish_enabled boolean,publish_hold_source text,publish_hold_reason text,
 scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,
 published_at timestamptz,platform_post_url text,platform_publish_response jsonb,platform_publish_response_text text,
 publish_next_retry_at timestamptz,test_run_id text,production_approved_at timestamptz,remotion_job_id text,
 render_status text,final_file_url text,publish_asset_url text,publish_retry_eligible boolean,error_messages jsonb,updated_at timestamptz
);
CREATE TABLE public.production_request_outputs(
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,production_request_id uuid,platform text,output_type text,
 enabled boolean,platform_output_id uuid,updated_at timestamptz
);
CREATE TABLE public.studio_render_claims_4403(output_id uuid);
CREATE TABLE public.studio_r5_final_artifact_reservations(output_id uuid);
CREATE TABLE public.studio_global_workload_leases(lease_until timestamptz);
DO $fixture$
DECLARE
 rid uuid:='773aae0c-89eb-443d-b738-19f63a05b3e3';
 iid uuid:='7a624feb-248f-4a39-a9a8-7fe20f6e7887';
 cid uuid:='8becb054-6751-40be-ac01-79015a134706';
 profile uuid:='63c2e81b-0cd1-423d-a033-11366e69bdee';
 oid uuid:='d9a296c4-38c9-424b-adeb-430d094005c1';
 photos jsonb:='["recDVUEaQoQS0LAzY","recG9uXvaMwk6CmUk","recG8DGhWiynFnMJb","recFTAB36UJbi3V66","recVAtFIlBpd7B723","rec5znYpF5O9HljiK","recBzt5XT8P91eZjz","rec0tztuBN5voBrem"]';
 masters jsonb;
BEGIN
 SELECT jsonb_agg(jsonb_build_object('media_asset_record_id',value,'source','library','media_kind','photo','mime_type','image/jpeg','google_drive_file_id','fixture-'||ord,'order',ord) ORDER BY ord)
 INTO masters FROM jsonb_array_elements_text(photos) WITH ORDINALITY AS x(value,ord);
 INSERT INTO public.idea_candidates VALUES(iid,'rec0b6e1f24a7f437','Promoted',
   jsonb_build_object('Promoted_Content_Record_ID','recAXUfUCbt9VWvhp','Production Requests',jsonb_build_array('recJ0BBYDZLaHt6G0'),
     'Production_Content_Type','Vertical Short Video','Production_Config_Notes','Approved via I2/I3 video configuration form. fixture',
     'Studio_Matched_Media_Assets',photos,'unrelated','keep'),now());
 INSERT INTO public.production_requests VALUES(rid,'recJ0BBYDZLaHt6G0',iid,'Submitted',NULL,
   '{"Active":true,"Master_Content_Type":"Vertical Short Video","Submitted_At":"2026-12-13T00:00:39.914Z","unrelated":"keep"}',
   '{"job_id":"spj-207c944674bc","step":"stamp","percent":58}','Ready','origin=prepare-to-review'||E'\nfixture',
   masters,'{"original":"plan"}','Ready','{"complete":true}','Ready',now());
 INSERT INTO public.content_items VALUES(cid,'recAXUfUCbt9VWvhp',rid,profile,
   jsonb_build_object('Source_Candidate',jsonb_build_array('rec0b6e1f24a7f437'),'Content_Type','Vertical Short Video',
   'Include_Voiceover','Yes','Include_Background_Music','Yes','unrelated','keep'),'Not Started',NULL,NULL,now());
 INSERT INTO public.platform_outputs(id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,studio_output_type,
   output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,publish_hold_source,publish_hold_reason,
   production_approved_at,publish_retry_eligible,error_messages,updated_at)
 VALUES(oid,'recuY71cqPtUJKH4W',11908,cid,profile,'Instagram','Reel','In Production','Pending Review','Not Ready',
   true,false,'pipeline','Recovery fanout requires separate safety verification before publishing.','2026-12-13T00:00:39.914Z',true,'{"unrelated":"keep"}',now());
 INSERT INTO public.production_request_outputs(production_request_id,platform,output_type,enabled,updated_at)
 SELECT rid,p,t,true,now() FROM (VALUES('Facebook','Reel'),('Facebook','Story'),('Instagram','Reel'),('Instagram','Story'),('TikTok','Video Draft')) AS x(p,t);
END;
$fixture$;
CREATE TABLE public.fixture_original AS SELECT
 (SELECT to_jsonb(r) FROM public.production_requests r) AS request,
 (SELECT to_jsonb(i) FROM public.idea_candidates i) AS idea,
 (SELECT to_jsonb(c) FROM public.content_items c) AS parent,
 (SELECT to_jsonb(p) FROM public.platform_outputs p) AS output,
 (SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM public.production_request_outputs o) AS plans;
CREATE FUNCTION public.assert_original() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.fixture_original f WHERE
  f.request IS DISTINCT FROM (SELECT to_jsonb(r) FROM public.production_requests r)
  OR f.idea IS DISTINCT FROM (SELECT to_jsonb(i) FROM public.idea_candidates i)
  OR f.parent IS DISTINCT FROM (SELECT to_jsonb(c) FROM public.content_items c)
  OR f.output IS DISTINCT FROM (SELECT to_jsonb(p) FROM public.platform_outputs p)
  OR f.plans IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM public.production_request_outputs o))
 THEN RAISE EXCEPTION 'Rejected operation modified the original package'; END IF;
END $$;
CREATE FUNCTION public.inject_failure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Synthetic final request write failure'; END $$;
CREATE FUNCTION public.assert_recovered() RETURNS void LANGUAGE plpgsql AS $$
DECLARE r public.production_requests%ROWTYPE; p public.platform_outputs%ROWTYPE; c public.content_items%ROWTYPE;
BEGIN
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT p FROM public.platform_outputs;
 SELECT * INTO STRICT c FROM public.content_items;
 IF r.request_status IS DISTINCT FROM 'Draft' OR r.master_assets IS DISTINCT FROM (SELECT request->'master_assets' FROM public.fixture_original)
  OR r.publish_status->>'Master_Content_Type' IS DISTINCT FROM 'Photo Set'
  OR r.publish_status->'City_Island_4522_Recovery'->'original_job' IS DISTINCT FROM (SELECT request->'production_job' FROM public.fixture_original)
  OR r.publish_status->'City_Island_4522_Recovery'->'original_parent_extras' IS DISTINCT FROM (SELECT parent->'extras' FROM public.fixture_original)
  OR r.publish_status->>'unrelated' IS DISTINCT FROM 'keep'
  OR c.extras->>'Content_Type' IS DISTINCT FROM 'Carousel' OR c.voiceover_status IS DISTINCT FROM 'Not Needed'
  OR c.extras->>'Include_Background_Music' IS DISTINCT FROM 'No' OR c.extras->>'unrelated' IS DISTINCT FROM 'keep'
  OR c.production_request_id IS DISTINCT FROM r.id
  OR p.output_status IS DISTINCT FROM 'Skipped' OR p.do_not_publish IS DISTINCT FROM true
  OR p.publish_retry_eligible IS DISTINCT FROM false OR p.publish_status IS DISTINCT FROM 'Not Ready'
  OR p.production_approved_at IS DISTINCT FROM '2026-12-13T00:00:39.914Z'::timestamptz
  OR p.error_messages->'Studio_4522_Retirement'->>'retired_output_id' IS DISTINCT FROM p.id::text
  OR p.error_messages->>'unrelated' IS DISTINCT FROM 'keep'
  OR EXISTS(SELECT 1 FROM public.production_request_outputs WHERE enabled)
  OR (SELECT count(*) FROM public.production_request_outputs)<>5
  OR (SELECT payload->>'Production_Content_Type' FROM public.idea_candidates) IS DISTINCT FROM 'Photo Set'
  OR (SELECT payload->>'unrelated' FROM public.idea_candidates) IS DISTINCT FROM 'keep'
 THEN RAISE EXCEPTION 'Exact same-parent recovery invariant failed'; END IF;
END $$;
