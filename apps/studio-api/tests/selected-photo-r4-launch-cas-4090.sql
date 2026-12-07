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
 platform_post_url text,test_run_id text,publish_hold_reason text,do_not_publish boolean,selected_assets jsonb,remotion_props jsonb,final_file_url text,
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
\ir ../migrations/20261206_selected_photo_r4_launch_cas_4090.sql
\ir ../migrations/20261207_selected_photo_r4_preapproval_reconcile_4090.sql
UPDATE public.platform_outputs SET remotion_job_id=NULL,remotion_props=NULL,
 render_status='Ready for Render',error_messages='{"preserve":"original"}';
DO $test$
BEGIN
 IF has_function_privilege('anon','public.studio_4090_selected_photo_r4_launch(uuid,jsonb,jsonb,jsonb,jsonb,uuid,text,jsonb,text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_r4_launch(uuid,jsonb,jsonb,jsonb,jsonb,uuid,text,jsonb,text,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_r4_launch(uuid,jsonb,jsonb,jsonb,jsonb,uuid,text,jsonb,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE o public.platform_outputs; r public.production_requests; i public.idea_candidates; ident jsonb; props jsonb; n integer;
 claim_id uuid:='10000000-0000-4000-8000-000000000011'; rival uuid:='10000000-0000-4000-8000-000000000012';
BEGIN
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 ident:=o.selected_assets->'selected_photo_render_identity';
 props:=jsonb_build_object('selected_photo_render_identity',ident,'durationInFrames',300);
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,claim_id,'attach',props,'render-a','https://renderer.test/status','https://renderer.test/render');
 IF n<>0 THEN RAISE EXCEPTION 'unclaimed receipt attached'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,claim_id,'claim',props,NULL,NULL,NULL);
 IF n<>1 THEN RAISE EXCEPTION 'valid claim rejected'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,rival,'claim',props,NULL,NULL,NULL);
 IF n<>0 THEN RAISE EXCEPTION 'stale rival admitted'; END IF;
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,rival,'claim',props,NULL,NULL,NULL);
 IF n<>0 THEN RAISE EXCEPTION 'fresh rival admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,rival,'attach',props,'wrong','https://renderer.test/status','https://renderer.test/render');
 IF n<>0 THEN RAISE EXCEPTION 'foreign claim attached'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,claim_id,'attach',props||'{"durationInFrames":301}','render-a','https://renderer.test/status','https://renderer.test/render');
 IF n<>0 THEN RAISE EXCEPTION 'changed render payload admitted'; END IF;
 UPDATE public.idea_candidates SET payload=payload||'{"Studio_Hold_At":"now"}';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,claim_id,'attach',props,'render-a','https://renderer.test/status','https://renderer.test/render');
 IF n<>0 THEN RAISE EXCEPTION 'held Idea attached'; END IF;
 UPDATE public.idea_candidates SET payload=payload-'Studio_Hold_At';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,claim_id,'attach',props,'render-a','https://renderer.test/status','https://renderer.test/render');
 IF n<>1 THEN RAISE EXCEPTION 'exact receipt rejected'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs WHERE render_status<>'Rendering' OR remotion_job_id<>'render-a'
 OR error_messages->'Studio_Selected_Photo_Render_Claim'->>'state'<>'attached'
 OR error_messages->>'preserve'<>'original' OR output_status<>'In Production' OR publish_status<>'Not Ready' OR review_status<>'Changes Requested')
 THEN RAISE EXCEPTION 'unexpected launch receipt or approval change'; END IF;
END $test$;

-- Production-shaped legacy unarmed seeds. Test a fresh exact snapshot for each fence.
DO $test$
DECLARE o public.platform_outputs; r public.production_requests; i public.idea_candidates; ident jsonb; props jsonb; n integer;
 claim_id uuid:='10000000-0000-4000-8000-000000000013'; scenario text;
BEGIN
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 FOR scenario IN SELECT unnest(ARRAY['approval_receipt','hold','armed','schedule','dispatch','reservation','review','null_armed','safe']) LOOP
  UPDATE public.platform_outputs SET remotion_job_id=NULL,remotion_props=NULL,render_status='Waiting in Render Queue',output_status='In Production',review_status=NULL,publish_status='Ready to Publish',auto_publish_enabled=false,do_not_publish=false,scheduled_post_date=NULL,error_messages='{"preserve":"original"}';
  IF scenario='approval_receipt' THEN UPDATE public.platform_outputs SET error_messages=error_messages||'{"SM_Factory_Supabase_Approval_Receipt":{"approved_at":"now"}}';
  ELSIF scenario='hold' THEN UPDATE public.platform_outputs SET do_not_publish=true;
  ELSIF scenario='armed' THEN UPDATE public.platform_outputs SET auto_publish_enabled=true;
  ELSIF scenario='null_armed' THEN UPDATE public.platform_outputs SET auto_publish_enabled=NULL;
  ELSIF scenario='schedule' THEN UPDATE public.platform_outputs SET scheduled_post_date=now();
  ELSIF scenario='dispatch' THEN UPDATE public.platform_outputs SET error_messages=error_messages||'{"Studio_Publish_Dispatch_Count":1}';
  ELSIF scenario='reservation' THEN UPDATE public.platform_outputs SET error_messages=error_messages||'{"Studio_Selected_Photo_R5_Artifact_Reservation":{"id":"existing"}}';
  ELSIF scenario='review' THEN UPDATE public.platform_outputs SET review_status='Changes Requested'; END IF;
  SELECT * INTO STRICT o FROM public.platform_outputs;
  ident:=o.selected_assets->'selected_photo_render_identity'; props:=jsonb_build_object('selected_photo_render_identity',ident,'durationInFrames',300);
  SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,claim_id,'claim',props,NULL,NULL,NULL);
  IF scenario='safe' THEN
   IF n<>1 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE publish_status='Not Ready' AND error_messages->'Studio_Selected_Photo_Render_Claim'->>'state'='claimed' AND auto_publish_enabled IS FALSE AND scheduled_post_date IS NULL AND production_approved_at IS NULL) THEN RAISE EXCEPTION 'legacy unarmed seed failed normalization'; END IF;
   SELECT * INTO STRICT o FROM public.platform_outputs;
   SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,claim_id,'attach',props,'render-b','https://renderer.test/status','https://renderer.test/render');
   IF n<>1 THEN RAISE EXCEPTION 'normalized seed failed attach'; END IF;
  ELSIF n<>0 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE publish_status='Ready to Publish' AND error_messages->'Studio_Selected_Photo_Render_Claim' IS NULL) THEN RAISE EXCEPTION 'unsafe legacy seed admitted: %',scenario; END IF;
 END LOOP;
END $test$;
