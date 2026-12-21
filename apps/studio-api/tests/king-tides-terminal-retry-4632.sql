\set ON_ERROR_STOP on
\ir render-claim-ledger-4403.sql
ALTER TABLE public.platform_outputs ADD COLUMN selected_assets jsonb,
 ADD COLUMN output_number integer, ADD COLUMN platform text, ADD COLUMN studio_output_type text,
 ADD COLUMN scheduled_post_date timestamptz, ADD COLUMN youtube_scheduled_publish_at timestamptz,
 ADD COLUMN publish_hold_source text, ADD COLUMN platform_publish_response jsonb,
 ADD COLUMN platform_publish_response_text text, ADD COLUMN publish_asset_url text;
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text,request_status text,production_job jsonb,idea_candidate_id uuid,promoted_content_item_id uuid);
CREATE TABLE public.idea_candidates(id uuid PRIMARY KEY,payload jsonb,status text,content_profile_id uuid);
CREATE TABLE public.content_items(id uuid PRIMARY KEY,production_request_id uuid,content_profile_id uuid);
CREATE TABLE public.production_request_outputs(airtable_record_id text,production_request_id uuid,content_item_id uuid,platform_output_id uuid,enabled bool,platform text,output_type text,aspect_ratio text);
CREATE TABLE public.studio_r5_final_artifact_reservations(output_id uuid);
\ir ../migrations/20261216_king_tides_selected_photo_retry_4632.sql
BEGIN;
DO $test$
DECLARE id0 uuid:='0ef706df-d6f5-4211-af79-2435162789d2'; cid uuid:='4312c5a5-9614-4961-837a-3d7a17b6ac56'; rid uuid:='fcc3d233-27e3-42be-9669-fb34ea00d583'; iid uuid:='87a6b3c9-1c9f-4dcf-843d-b4ab338a512e';
 ident jsonb:='{"selected_ids":["recSzy1bMzzeVQvlN","recyjtYfegnXL1u8U","recjrojMsN0NvEDpD","recqCr35Snur1JWv5","recrCUTv3EBdllf2W","recagt9yr2G9yQg84","recU0fcCv7bcODQUP","recnSuL3GgFy6BVRH","rec2zlYD56HIE8avA","recmcDt1rCnmLztxu"],"production_job_id":"spj-4e4172eeb8eb","content_profile_id":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","selection_revision":"f2a512e2-3552-4bbd-b2fc-3a7dbc1f0730","production_request_id":"recZpT0I3h9BnmdMF"}'; receipt jsonb:='{"schema":"studio.selected-vo.1","actor_id":"recaKAksAFrEv21RO","request_id":"recZpT0I3h9BnmdMF","accepted_at":"2026-12-14T03:29:29.61471+00:00","selected_ids":["recSzy1bMzzeVQvlN","recyjtYfegnXL1u8U","recjrojMsN0NvEDpD","recqCr35Snur1JWv5","recrCUTv3EBdllf2W","recagt9yr2G9yQg84","recU0fcCv7bcODQUP","recnSuL3GgFy6BVRH","rec2zlYD56HIE8avA","recmcDt1rCnmLztxu"],"selection_revision":"f2a512e2-3552-4bbd-b2fc-3a7dbc1f0730"}'; previous jsonb:='{"state":"attached","job_id":"job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c","schema":"studio.selected-photo.render-claim.1","claim_id":"989cbf1f-8953-4d9d-9dc5-bf85701274d0","identity":{"selected_ids":["recSzy1bMzzeVQvlN","recyjtYfegnXL1u8U","recjrojMsN0NvEDpD","recqCr35Snur1JWv5","recrCUTv3EBdllf2W","recagt9yr2G9yQg84","recU0fcCv7bcODQUP","recnSuL3GgFy6BVRH","rec2zlYD56HIE8avA","recmcDt1rCnmLztxu"],"production_job_id":"spj-4e4172eeb8eb","content_profile_id":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","selection_revision":"f2a512e2-3552-4bbd-b2fc-3a7dbc1f0730","production_request_id":"recZpT0I3h9BnmdMF"},"claimed_at":"2026-12-14T03:57:03.324864+00:00","status_url":"http://127.0.0.1:3333/status/job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c","attached_at":"2026-12-14T03:57:06.949632+00:00"}';
 props jsonb:=jsonb_build_object('selected_photo_render_identity',ident,'studio_selected_photo_admission_v1','{"claim_id":"989cbf1f-8953-4d9d-9dc5-bf85701274d0","snapshot_sha256":"76cc41637dbbdaa12304635439f95292724830969aa72b2d03ba18839628d70c","shared_group_key":"4312c5a5-9614-4961-837a-3d7a17b6ac56|e62f8b57cd025a6e6528f73743da219c9476cad50ca08936b6a7a5ffd5557e16|9:16"}'::jsonb,'fixture','original');
 newtoken uuid:='10000000-0000-4000-8000-000000000099'; badtoken uuid:='10000000-0000-4000-8000-000000000098';
 oldrow jsonb; req jsonb; idea jsonb; parent jsonb; proof jsonb; a jsonb; rr jsonb; actual jsonb;
BEGIN
 INSERT INTO public.production_requests VALUES(rid,'recZpT0I3h9BnmdMF','Promoted',
 jsonb_build_object('step','render','job_id','spj-4e4172eeb8eb','selected_photo_identity',ident-'content_profile_id'-'production_job_id'),iid,cid);
 INSERT INTO public.idea_candidates VALUES(iid,jsonb_build_object('Studio_Selected_VO_Receipt',receipt),'Promoted','65e9071a-d2fd-4898-88a4-111bf8a3bfb5');
 INSERT INTO public.content_items VALUES(cid,rid,'65e9071a-d2fd-4898-88a4-111bf8a3bfb5');
 INSERT INTO public.production_request_outputs VALUES('recFAl9WINamWYv6I',rid,cid,id0,true,'YouTube','Short','9:16');
 INSERT INTO public.platform_outputs(id,content_item_id,content_profile_id,airtable_record_id,output_number,platform,studio_output_type,render_status,output_status,publish_status,do_not_publish,remotion_job_id,remotion_props,selected_assets,render_total_frames,render_clip_list,error_messages)
 VALUES(id0,cid,'65e9071a-d2fd-4898-88a4-111bf8a3bfb5','recoeFKi6nCDfhzty',12838,'YouTube','Short','Failed','In Production','Not Ready',false,'job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c',props,jsonb_build_object('selected_photo_render_identity',ident),1503,
 '[1,2,3,4,5,6,7,8,9,10]',
 jsonb_build_object('Studio_Selected_Photo_Render_Claim',previous,'Remotion_Status_URL',previous->>'status_url','Render_Server_URL','http://127.0.0.1:3333/out/managed-v1-job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c-2e0d5deb2598c81bd7989a19ff2ac7b2.mp4','Remotion_Error_Message','Download failed 500: http://127.0.0.1:3350/internal/drive-media/1Qu1gA4_EIJ2de6ldrbziwq_vequ8tkkt','preserve','yes'));
 SELECT to_jsonb(o) INTO oldrow FROM public.platform_outputs o WHERE o.id=id0;
 SELECT to_jsonb(p) INTO req FROM public.production_requests p WHERE p.id=rid;
 SELECT to_jsonb(p) INTO parent FROM public.content_items p WHERE p.id=cid;
 SELECT p.payload INTO idea FROM public.idea_candidates p WHERE p.id=iid;
 proof:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',previous->>'claim_id','job_id','job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c','filename','managed-v1-job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c-2e0d5deb2598c81bd7989a19ff2ac7b2.mp4','status','failed','artifact',NULL);
 a:=jsonb_build_object('terminal_proof',proof,'error','Download failed 500: http://127.0.0.1:3350/internal/drive-media/1Qu1gA4_EIJ2de6ldrbziwq_vequ8tkkt','failed_drive_sha256','cda438d4459cdbdf668d9c4c07ace7b4df65b555127292acc835bfece520337f','source_sha256',jsonb_build_array(repeat('a',64),repeat('a',64),repeat('a',64),'cda438d4459cdbdf668d9c4c07ace7b4df65b555127292acc835bfece520337f',repeat('a',64),repeat('a',64),repeat('a',64),repeat('a',64),repeat('a',64),repeat('a',64)),'narration_sha256',repeat('b',64),'music_sha256',repeat('c',64),'checked_at',clock_timestamp());
 BEGIN
  UPDATE public.platform_outputs SET error_messages=error_messages-'Studio_Selected_Photo_Render_Claim' WHERE id=id0;
  RAISE EXCEPTION 'unproven deletion permitted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 rr:=public.studio_4632_king_tides_retry(oldrow,req,idea,parent,badtoken,a||jsonb_build_object('terminal_proof',proof||'{"status":"completed"}'));
 IF rr->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'nonfailed proof accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=true WHERE id=id0;
 rr:=public.studio_4632_king_tides_retry((SELECT to_jsonb(o) FROM public.platform_outputs o WHERE o.id=id0),req,idea,parent,badtoken,a);
 IF rr->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'hold bypass'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=false WHERE id=id0;
 SELECT to_jsonb(o) INTO oldrow FROM public.platform_outputs o WHERE o.id=id0;
 IF EXISTS(SELECT 1 FROM public.studio_4632_king_tides_retry_audit) THEN RAISE EXCEPTION 'rejected audit leaked'; END IF;
 rr:=public.studio_4632_king_tides_retry(oldrow,req,idea,parent,newtoken,a);
 IF rr->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'valid exact terminal retry rejected: %',rr; END IF;
 SELECT to_jsonb(o) INTO actual FROM public.platform_outputs o WHERE id=id0;
 IF actual->>'render_status' IS DISTINCT FROM 'Ready for Render' OR actual->>'output_status' IS DISTINCT FROM 'In Production'
 OR actual->>'remotion_job_id' IS NOT NULL
 OR actual->'error_messages'->'Studio_Selected_Photo_Render_Claim'->>'claim_id' IS DISTINCT FROM newtoken::text
 OR actual->'error_messages'->>'preserve' IS DISTINCT FROM 'yes'
 OR actual->'selected_assets' IS DISTINCT FROM oldrow->'selected_assets'
 OR actual->'render_clip_list' IS DISTINCT FROM oldrow->'render_clip_list'
 OR NOT EXISTS(SELECT 1 FROM public.studio_4632_king_tides_retry_audit WHERE output_id=id0 AND previous_output=oldrow AND new_claim_id=newtoken)
 THEN RAISE EXCEPTION 'incorrect mutation or missing history'; END IF;
 rr:=public.studio_4632_king_tides_retry(oldrow,req,idea,parent,badtoken,a);
 IF rr->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'repeat allowed'; END IF;
 IF has_function_privilege('anon','public.studio_4632_king_tides_retry(jsonb,jsonb,jsonb,jsonb,uuid,jsonb)','EXECUTE') OR has_table_privilege('service_role','public.studio_4632_king_tides_retry_audit','INSERT') THEN RAISE EXCEPTION 'audit permissions invalid'; END IF;
END $test$;
ROLLBACK;
SELECT 'KING_TIDES_TERMINAL_RETRY_SQL_PASS';
