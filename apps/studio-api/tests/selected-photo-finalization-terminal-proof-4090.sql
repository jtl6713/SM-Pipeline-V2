\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.idea_candidates(id uuid PRIMARY KEY,content_profile_id uuid,status text,production_mode text,production_source text,payload jsonb);
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,idea_candidate_id uuid,airtable_record_id text,request_status text,production_job jsonb);
CREATE TABLE public.content_items(id uuid PRIMARY KEY,production_request_id uuid,content_profile_id uuid);
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,airtable_record_id text,content_item_id uuid,content_profile_id uuid,remotion_job_id text,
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
 'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','{"Remotion_Status_URL":"http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","preserve":"original"}','Rendering','In Production','Changes Requested','Not Ready',j,j
 FROM (SELECT jsonb_build_object('selected_photo_render_identity',production_job->'selected_photo_identity'||jsonb_build_object('production_job_id',production_job->>'job_id','content_profile_id','10000000-0000-4000-8000-000000000002')) j FROM public.production_requests) a;
UPDATE public.platform_outputs SET airtable_record_id='rec00000000000007',final_file_storage_status='Uploading';
\ir ../migrations/20261206_selected_photo_r5_artifact_reservation_cas_4090.sql
\ir ../migrations/20261206_selected_photo_finalization_artifact_proof_4090.sql
\ir ../migrations/20261206_selected_photo_finalization_terminal_proof_4090.sql
UPDATE public.platform_outputs SET
 error_messages=error_messages||jsonb_build_object(
  'Render_Server_URL','http://127.0.0.1:3333/out/managed-v1-job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.mp4',
  'Studio_Selected_Photo_Render_Claim',jsonb_build_object(
    'schema','studio.selected-photo.render-claim.1','claim_id','10000000-0000-4000-8000-000000000007',
    'state','attached','identity',selected_assets->'selected_photo_render_identity',
    'job_id','job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','status_url','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')),
 remotion_props=remotion_props||jsonb_build_object('studio_selected_photo_admission_v1',
    jsonb_build_object('claim_id','10000000-0000-4000-8000-000000000007','snapshot_sha256',repeat('c',64)));
DO $test$
BEGIN
 IF has_function_privilege('anon','public.studio_4090_selected_photo_render_finalize(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_render_finalize(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_render_finalize(uuid,jsonb,jsonb,jsonb,jsonb,text,text,text,text,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE o public.platform_outputs; r public.production_requests; i public.idea_candidates;
 ident jsonb; proof jsonb; bad jsonb; saved jsonb; n integer;
 k text:='studio/previews/rec00000000000007/jobs/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.mp4';
 u text:='https://media.chicagoshining.com/studio/previews/rec00000000000007/jobs/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.mp4';
 d text:='reserved-drive-id-123';
BEGIN
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 ident:=o.selected_assets->'selected_photo_render_identity';
 proof:=jsonb_build_object('version',1,'job_id','job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','drive_file_id',d,'preview_url',u,
 'sha256',repeat('a',64),'size_bytes',2000,'contract','{}'::jsonb,'encoded','{}'::jsonb,
 'r2_preview_proof',jsonb_build_object('schema','studio.r2-render-preview.1','key',k,'sha256',repeat('a',64),'size_bytes',2000),
 'renderer_terminal_proof',jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1',
  'claim_id','10000000-0000-4000-8000-000000000007','job_id','job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','filename','managed-v1-job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.mp4','status','completed',
  'artifact',jsonb_build_object('sha256',repeat('a',64),'size_bytes',2000)));
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,u,k,proof);
 IF n<>0 THEN RAISE EXCEPTION 'unreserved artifact admitted'; END IF;
 SELECT artifact_reservation INTO STRICT saved FROM public.studio_4090_selected_photo_r5_artifact_reserve(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,'folder-a','render.mp4',repeat('a',64),2000);
 SELECT * INTO STRICT o FROM public.platform_outputs;
 FOR bad IN SELECT v FROM (VALUES
  (proof-'renderer_terminal_proof'),
  (proof||'{"renderer_terminal_proof":null}'),
  (jsonb_set(proof,'{renderer_terminal_proof,claim_id}','"foreign"'::jsonb)),
  (jsonb_set(proof,'{renderer_terminal_proof,job_id}','"foreign"'::jsonb)),
  (jsonb_set(proof,'{renderer_terminal_proof,filename}','"foreign.mp4"'::jsonb)),
  (jsonb_set(proof,'{renderer_terminal_proof,status}','"failed"'::jsonb)),
  (jsonb_set(proof,'{renderer_terminal_proof,ok}','false'::jsonb)),
  (jsonb_set(proof,'{renderer_terminal_proof,artifact,sha256}',to_jsonb(repeat('b',64)))),
  (jsonb_set(proof,'{renderer_terminal_proof,artifact,size_bytes}','1999'::jsonb)),
  (proof-'r2_preview_proof'),
  (proof||'{"r2_preview_proof":null}'),
  (jsonb_set(proof,'{r2_preview_proof,key}',to_jsonb('foreign-key'::text))),
  (jsonb_set(proof,'{r2_preview_proof,sha256}',to_jsonb(repeat('b',64)))),
  (jsonb_set(proof,'{r2_preview_proof,size_bytes}','1999'::jsonb)),
  (jsonb_set(proof,'{r2_preview_proof,schema}','"wrong"'::jsonb)),
  (proof||jsonb_build_object('sha256',repeat('b',64))),
  (proof||'{"size_bytes":"2000"}'),
  (proof||'{"drive_file_id":"foreign-drive-id"}')
 ) t(v) LOOP
  SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,u,k,bad);
  IF n<>0 THEN RAISE EXCEPTION 'invalid artifact proof admitted: %',bad; END IF;
 END LOOP;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','foreign-drive-id',u,k,proof||'{"drive_file_id":"foreign-drive-id"}');
 IF n<>0 THEN RAISE EXCEPTION 'wrong Drive ID admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,'https://other.test/'||k,k,proof||jsonb_build_object('preview_url','https://other.test/'||k));
 IF n<>0 THEN RAISE EXCEPTION 'foreign public host admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,u,k||'x',jsonb_set(proof,'{r2_preview_proof,key}',to_jsonb(k||'x')));
 IF n<>0 THEN RAISE EXCEPTION 'wrong R2 key admitted'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs x WHERE to_jsonb(x) IS DISTINCT FROM to_jsonb(o)) THEN RAISE EXCEPTION 'rejection mutated output'; END IF;
 -- A matching caller-supplied proof is not enough if the canonical claim
 -- or admission marker changed, even with a fresh output snapshot.
 UPDATE public.platform_outputs SET error_messages=jsonb_set(error_messages,'{Studio_Selected_Photo_Render_Claim,state}','"claimed"'::jsonb);
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,o.remotion_job_id,o.error_messages->>'Remotion_Status_URL',d,u,k,proof);
 IF n<>0 THEN RAISE EXCEPTION 'unattached claim admitted'; END IF;
 UPDATE public.platform_outputs SET error_messages=jsonb_set(error_messages,'{Studio_Selected_Photo_Render_Claim,state}','"attached"'::jsonb),
 remotion_props=remotion_props-'studio_selected_photo_admission_v1';
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,o.remotion_job_id,o.error_messages->>'Remotion_Status_URL',d,u,k,proof);
 IF n<>0 THEN RAISE EXCEPTION 'missing admission marker admitted'; END IF;
 UPDATE public.platform_outputs SET remotion_props=remotion_props||jsonb_build_object('studio_selected_photo_admission_v1',
 jsonb_build_object('claim_id',error_messages->'Studio_Selected_Photo_Render_Claim'->>'claim_id','snapshot_sha256',repeat('c',64)));
 SELECT * INTO STRICT o FROM public.platform_outputs;
 UPDATE public.platform_outputs SET review_status='approved';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,u,k,proof);
 IF n<>0 THEN RAISE EXCEPTION 'stale snapshot admitted'; END IF;
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,u,k,proof);
 IF n<>0 THEN RAISE EXCEPTION 'lowercase approval admitted'; END IF;
 UPDATE public.platform_outputs SET review_status='Changes Requested';
 SELECT * INTO STRICT o FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,u,k,proof);
 IF n<>1 THEN RAISE EXCEPTION 'exact reserved artifact proof rejected'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs x WHERE x.output_status<>'Ready for Review'
 OR x.render_status<>'Rendered' OR x.review_status<>'Review Sent' OR x.publish_status<>'Not Ready'
 OR x.error_messages->'Studio_Selected_Photo_R5_Artifact_Reservation' IS DISTINCT FROM saved
 OR x.error_messages->>'preserve'<>'original' OR x.error_messages->>'Final_File_ID'<>d
 OR x.error_messages->>'Studio_Preview_R2_Key'<>k
 OR (x.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb IS DISTINCT FROM proof
 OR x.scheduled_post_date IS NOT NULL OR x.published_at IS NOT NULL)
 THEN RAISE EXCEPTION 'finalization proof or unrelated mutation'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_render_finalize(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,'job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','http://127.0.0.1:3333/status/job-20261206060000-12345678-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',d,u,k,proof);
 IF n<>0 THEN RAISE EXCEPTION 'replayed finalization admitted'; END IF;
END $test$;
