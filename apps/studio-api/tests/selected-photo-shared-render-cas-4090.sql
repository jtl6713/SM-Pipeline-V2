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
DO $test$
BEGIN
 IF has_function_privilege('anon','public.studio_4090_selected_photo_render_finalize(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_render_finalize(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_render_finalize(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE o public.platform_outputs; r public.production_requests; i public.idea_candidates; ident jsonb; proof jsonb; n integer;
BEGIN
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 ident:=o.selected_assets->'selected_photo_render_identity';
 proof:=jsonb_build_object('version',1,'job_id','render-a','drive_file_id','drive-a','preview_url','https://preview.test/a','sha256',repeat('a',64),'size_bytes',100,'contract','{}'::jsonb,'encoded','{}'::jsonb);
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-b','https://renderer.test/status','drive-a','https://preview.test/a','key-a',proof);
 IF n<>0 THEN RAISE EXCEPTION 'foreign provider job admitted'; END IF;
 UPDATE public.platform_outputs SET review_status='Approved';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','drive-a','https://preview.test/a','key-a',proof);
 IF n<>0 THEN RAISE EXCEPTION 'stale review overwritten'; END IF;
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','drive-a','https://preview.test/a','key-a',proof);
 IF n<>0 THEN RAISE EXCEPTION 'approved output admitted'; END IF;
 UPDATE public.platform_outputs SET review_status='Changes Requested';
 SELECT * INTO STRICT o FROM public.platform_outputs;
 UPDATE public.idea_candidates SET payload=payload||'{"Studio_Hold_At":"now"}';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','drive-a','https://preview.test/a','key-a',proof);
 IF n<>0 THEN RAISE EXCEPTION 'changed Idea admitted'; END IF;
 UPDATE public.idea_candidates SET payload=payload-'Studio_Hold_At';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','drive-a','https://preview.test/a','key-a',proof||'{"drive_file_id":"wrong"}');
 IF n<>0 THEN RAISE EXCEPTION 'wrong media proof admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','drive-a','https://preview.test/a','key-a',proof);
 IF n<>1 THEN RAISE EXCEPTION 'exact finalization rejected'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs WHERE output_status<>'Ready for Review' OR render_status<>'Rendered' OR review_status<>'Review Sent'
 OR publish_status<>'Not Ready' OR error_messages->>'preserve'<>'original' OR remotion_job_id<>'render-a' OR scheduled_post_date IS NOT NULL)
 THEN RAISE EXCEPTION 'unexpected finalization or publication mutation'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'render-a','https://renderer.test/status','drive-a','https://preview.test/a','key-a',proof);
 IF n<>0 THEN RAISE EXCEPTION 'stale replay accepted'; END IF;
END $test$;

RESET ROLE;
ALTER TABLE public.platform_outputs ADD COLUMN render_clip_list jsonb, ADD COLUMN render_total_frames integer;
\ir ../migrations/20261206_selected_photo_shared_render_cas_4090.sql
\ir ../migrations/20261207_selected_photo_shared_render_reconcile_4090.sql
INSERT INTO public.platform_outputs(id,content_item_id,content_profile_id,error_messages,render_status,output_status,publish_status,selected_assets)
 SELECT '10000000-0000-4000-8000-000000000006',content_item_id,content_profile_id,'{"preserve":"sibling"}','Ready for Render','In Production','Not Ready',selected_assets
 FROM public.platform_outputs WHERE id='10000000-0000-4000-8000-000000000005';
DO $test$
BEGIN
 IF has_function_privilege('anon','public.studio_4090_selected_photo_share_render(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_share_render(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_share_render(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE s public.platform_outputs; t public.platform_outputs; r public.production_requests; i public.idea_candidates; ident jsonb; n integer;
BEGIN
 SELECT * INTO STRICT s FROM public.platform_outputs WHERE id='10000000-0000-4000-8000-000000000005';
 SELECT * INTO STRICT t FROM public.platform_outputs WHERE id='10000000-0000-4000-8000-000000000006';
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 ident:=s.selected_assets->'selected_photo_render_identity';
 UPDATE public.platform_outputs SET review_status='Approved' WHERE id=t.id;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_share_render(s.id,t.id,to_jsonb(s),to_jsonb(t),to_jsonb(r),i.payload,ident);
 IF n<>0 THEN RAISE EXCEPTION 'stale target admitted'; END IF;
 SELECT * INTO STRICT t FROM public.platform_outputs WHERE id=t.id;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_share_render(s.id,t.id,to_jsonb(s),to_jsonb(t),to_jsonb(r),i.payload,ident);
 IF n<>0 THEN RAISE EXCEPTION 'approved target admitted'; END IF;
 UPDATE public.platform_outputs SET review_status=NULL,remotion_job_id='other-render' WHERE id=t.id;
 SELECT * INTO STRICT t FROM public.platform_outputs WHERE id=t.id;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_share_render(s.id,t.id,to_jsonb(s),to_jsonb(t),to_jsonb(r),i.payload,ident);
 IF n<>0 THEN RAISE EXCEPTION 'active sibling render admitted'; END IF;
 UPDATE public.platform_outputs SET remotion_job_id=NULL WHERE id=t.id;
 SELECT * INTO STRICT t FROM public.platform_outputs WHERE id=t.id;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_share_render(s.id,t.id,to_jsonb(s),to_jsonb(t),to_jsonb(r),i.payload,ident||'{"selection_revision":"wrong"}');
 IF n<>0 THEN RAISE EXCEPTION 'wrong revision admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_share_render(s.id,t.id,to_jsonb(s),to_jsonb(t),to_jsonb(r),i.payload,ident);
 IF n<>1 THEN RAISE EXCEPTION 'exact shared artifact rejected'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs WHERE id=t.id AND (output_status<>'Ready for Review' OR final_file_url IS DISTINCT FROM s.final_file_url OR remotion_job_id IS NOT NULL OR error_messages->>'preserve'<>'sibling' OR remotion_props->>'shared_render_source_job_id' IS DISTINCT FROM s.remotion_job_id)) THEN RAISE EXCEPTION 'bad sibling receipt'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_share_render(s.id,t.id,to_jsonb(s),to_jsonb(t),to_jsonb(r),i.payload,ident);
 IF n<>0 THEN RAISE EXCEPTION 'stale replay admitted'; END IF;
END $test$;

-- Actual queued-sibling state observed after the first completed source render.
DO $test$
DECLARE s public.platform_outputs; t public.platform_outputs; r public.production_requests; i public.idea_candidates; ident jsonb; n integer; scenario text;
BEGIN
 SELECT * INTO STRICT s FROM public.platform_outputs WHERE id='10000000-0000-4000-8000-000000000005';
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 ident:=s.selected_assets->'selected_photo_render_identity';
 FOR scenario IN SELECT unnest(ARRAY['claim','reservation','receipt','file','hold','armed','schedule','dispatch','review','null_armed','queued_not_ready','queued_legacy']) LOOP
  UPDATE public.platform_outputs SET final_file_url=NULL,studio_preview_url=NULL,final_file_storage_status=NULL,remotion_job_id=NULL,remotion_props=NULL,render_status='Waiting in Render Queue',output_status='In Production',review_status=NULL,publish_status='Ready to Publish',auto_publish_enabled=false,do_not_publish=false,scheduled_post_date=NULL,error_messages='{"preserve":"sibling"}' WHERE id='10000000-0000-4000-8000-000000000006';
  IF scenario='claim' THEN UPDATE public.platform_outputs SET error_messages=error_messages||'{"Studio_Selected_Photo_Render_Claim":{"state":"claimed"}}' WHERE id<>s.id;
  ELSIF scenario='reservation' THEN UPDATE public.platform_outputs SET error_messages=error_messages||'{"Studio_Selected_Photo_R5_Artifact_Reservation":{"id":"existing"}}' WHERE id<>s.id;
  ELSIF scenario='receipt' THEN UPDATE public.platform_outputs SET error_messages=error_messages||'{"SM_Factory_Supabase_Approval_Receipt":{"approved_at":"now"}}' WHERE id<>s.id;
  ELSIF scenario='file' THEN UPDATE public.platform_outputs SET error_messages=error_messages||'{"Final_File_ID":"existing"}' WHERE id<>s.id;
  ELSIF scenario='hold' THEN UPDATE public.platform_outputs SET do_not_publish=true WHERE id<>s.id;
  ELSIF scenario='armed' THEN UPDATE public.platform_outputs SET auto_publish_enabled=true WHERE id<>s.id;
  ELSIF scenario='null_armed' THEN UPDATE public.platform_outputs SET auto_publish_enabled=NULL WHERE id<>s.id;
  ELSIF scenario='schedule' THEN UPDATE public.platform_outputs SET scheduled_post_date=now() WHERE id<>s.id;
  ELSIF scenario='dispatch' THEN UPDATE public.platform_outputs SET error_messages=error_messages||'{"Studio_Publish_Dispatch_Count":1}' WHERE id<>s.id;
  ELSIF scenario='review' THEN UPDATE public.platform_outputs SET review_status='Changes Requested' WHERE id<>s.id;
  ELSIF scenario='queued_not_ready' THEN UPDATE public.platform_outputs SET publish_status='Not Ready' WHERE id<>s.id; END IF;
  SELECT * INTO STRICT t FROM public.platform_outputs WHERE id<>s.id;
  SELECT count(*) INTO n FROM public.studio_4090_selected_photo_share_render(s.id,t.id,to_jsonb(s),to_jsonb(t),to_jsonb(r),i.payload,ident);
  IF scenario IN ('queued_not_ready','queued_legacy') THEN
   IF n<>1 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE id=t.id AND render_status='Rendered' AND output_status='Ready for Review' AND publish_status='Not Ready' AND review_status IS NULL AND production_approved_at IS NULL AND scheduled_post_date IS NULL AND auto_publish_enabled IS FALSE AND remotion_job_id IS NULL AND final_file_url=s.final_file_url AND studio_preview_url=s.studio_preview_url) THEN RAISE EXCEPTION 'queued exact sibling rejected: %',scenario; END IF;
  ELSIF n<>0 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE id=t.id AND final_file_url IS NULL AND render_status='Waiting in Render Queue') THEN RAISE EXCEPTION 'unsafe queued sibling admitted: %',scenario; END IF;
 END LOOP;
END $test$;
