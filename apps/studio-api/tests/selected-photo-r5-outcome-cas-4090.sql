\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.idea_candidates(id uuid PRIMARY KEY,content_profile_id uuid,status text,production_mode text,production_source text,payload jsonb);
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,idea_candidate_id uuid,airtable_record_id text,request_status text,production_job jsonb);
CREATE TABLE public.content_items(id uuid PRIMARY KEY,production_request_id uuid,content_profile_id uuid);
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,content_item_id uuid,content_profile_id uuid,remotion_job_id text,
 error_messages jsonb,render_status text,output_status text,review_status text,publish_status text,production_approved_at timestamptz,published_at timestamptz,
 scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,auto_publish_enabled boolean,
 platform_post_url text,test_run_id text,publish_hold_reason text,selected_assets jsonb,remotion_props jsonb,final_file_url text,
 studio_preview_url text,final_file_storage_status text,updated_at timestamptz DEFAULT now());
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT,UPDATE ON public.idea_candidates,public.production_requests,public.content_items,public.platform_outputs TO service_role;
\ir ../migrations/20261206_selected_photo_render_finalization_cas_4090.sql
INSERT INTO public.idea_candidates VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','Promoted',NULL,'idea',
 '{"Studio_Selected_VO_Receipt":{"schema":"studio.selected-vo.1","request_id":"rec00000000000001","selection_revision":"revision-a","selected_ids":["a","b"]}}');
INSERT INTO public.production_requests VALUES ('10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','rec00000000000001','Promoted',
 '{"job_id":"spj-aaaaaaaaaaaa","selected_photo_identity":{"selection_revision":"revision-a","production_request_id":"rec00000000000001","selected_ids":["a","b"]}}');
INSERT INTO public.content_items VALUES ('10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002');
INSERT INTO public.platform_outputs(id,content_item_id,content_profile_id,remotion_job_id,error_messages,render_status,output_status,review_status,publish_status,selected_assets,remotion_props)
 SELECT '10000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000002',
 'render-a','{"Remotion_Status_URL":"https://renderer.test/status","preserve":"original"}','Rendering','In Production','Changes Requested','Not Ready',j,j
 FROM (SELECT jsonb_build_object('selected_photo_render_identity',production_job->'selected_photo_identity'||jsonb_build_object('production_job_id',production_job->>'job_id','content_profile_id','10000000-0000-4000-8000-000000000002')) j FROM public.production_requests) a;
\ir ../migrations/20261206_selected_photo_r5_outcome_cas_4090.sql
DO $test$
BEGIN
 IF has_function_privilege('anon','public.studio_4090_selected_photo_r5_outcome(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_r5_outcome(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_r5_outcome(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE o public.platform_outputs; r public.production_requests; i public.idea_candidates; ident jsonb; n integer;
BEGIN
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 ident:=o.selected_assets->'selected_photo_render_identity';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'wrong','https://renderer.test/status','provider_failed','failed');
 IF n<>0 THEN RAISE EXCEPTION 'wrong job admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','Rendered','bad');
 IF n<>0 THEN RAISE EXCEPTION 'arbitrary outcome admitted'; END IF;
 UPDATE public.platform_outputs SET review_status='Approved';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','provider_failed','failed');
 IF n<>0 THEN RAISE EXCEPTION 'stale snapshot admitted'; END IF;
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','provider_failed','failed');
 IF n<>0 THEN RAISE EXCEPTION 'approved output admitted'; END IF;
 UPDATE public.platform_outputs SET review_status='Changes Requested',final_file_url='https://existing.test/video';
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','media_blocked','failed');
 IF n<>0 THEN RAISE EXCEPTION 'committed artifact demoted'; END IF;
 UPDATE public.platform_outputs SET final_file_url=NULL;
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','uploading','');
 IF n<>1 THEN RAISE EXCEPTION 'upload checkpoint rejected'; END IF;
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','harvest_retry','timeout');
 IF n<>1 THEN RAISE EXCEPTION 'transient harvest checkpoint rejected'; END IF;
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','media_blocked','encoded media invalid');
 IF n<>1 THEN RAISE EXCEPTION 'media block rejected'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs WHERE render_status<>'Blocked' OR output_status<>'In Production'
 OR review_status<>'Changes Requested' OR publish_status<>'Not Ready' OR remotion_job_id<>'render-a'
 OR error_messages->>'preserve'<>'original' OR error_messages->>'Final_File_Error_Message'<>'encoded media invalid')
 THEN RAISE EXCEPTION 'bad outcome or unrelated mutation'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r5_outcome(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','harvest_failed','late failure');
 IF n<>0 THEN RAISE EXCEPTION 'stale replay admitted'; END IF;
END $test$;
