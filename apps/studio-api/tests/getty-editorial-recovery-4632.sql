\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.content_items(id uuid PRIMARY KEY,production_request_id uuid,content_profile_id uuid,airtable_record_id text,voiceover_status text,extras jsonb);
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text,request_status text,production_job jsonb,idea_candidate_id uuid,promoted_content_item_id uuid);
CREATE TABLE public.idea_candidates(id uuid PRIMARY KEY,payload jsonb,status text,content_profile_id uuid);
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,content_item_id uuid,content_profile_id uuid,output_number int,airtable_record_id text,platform text,studio_output_type text,output_status text,render_status text,publish_status text,review_status text,do_not_publish bool,auto_publish_enabled bool,production_approved_at timestamptz,published_at timestamptz,scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,platform_post_url text,test_run_id text,publish_hold_reason text,publish_hold_source text,platform_publish_response jsonb,platform_publish_response_text text,publish_asset_url text,final_file_url text,studio_preview_url text,thumbnail_url text,remotion_job_id text,remotion_props jsonb,render_total_frames int,render_clip_list jsonb,selected_assets jsonb,error_messages jsonb,updated_at timestamptz);
CREATE TABLE public.production_request_outputs(airtable_record_id text,production_request_id uuid,content_item_id uuid,platform_output_id uuid,enabled bool,platform text,output_type text,aspect_ratio text);
CREATE TABLE public.studio_render_claims_4403(output_id uuid);
CREATE TABLE public.studio_r5_final_artifact_reservations(output_id uuid);
\ir ../migrations/20261216_getty_editorial_recovery_4632.sql
BEGIN;
DO $test$
DECLARE cid uuid:='2ad57882-6820-4c98-9880-a72ab0caa434'; rid uuid:='dbb85d81-f788-45d6-a265-39b6b2978702'; iid uuid:='f44c9ebf-1a14-48fa-a0b2-a631886e5758'; profile uuid:='aa4b857d-e588-46aa-97ba-77cdd3c25dff';
 ids uuid[]:=ARRAY['526732d7-f799-43ab-b30d-56a687f4e2a0','b77febee-0909-4ecb-89bd-ecc759bf4fcb','91eea084-c497-40ca-9a5a-da89121daf81','6e13f26b-b3f1-448b-9f83-7d2384df71c9']::uuid[];
 nums int[]:=ARRAY[13006,13024,13025,13026]; recs text[]:=ARRAY['recS59J7z6GUtSQwA','recM9vsDtvEGYWJ2E','rec95bnFTmNvRTK91','rechAFV3rhdHBTzFf'];
 platforms text[]:=ARRAY['Instagram','TikTok','Facebook','YouTube']; kinds text[]:=ARRAY['Reel','Video Draft','Reel','Short']; destinations text[]:=ARRAY['recAzpNGlWznpsqY9','recV7L8iBWGUl4Vvb','recAcKVpXOrarqwiR','recS79DgMMLTBeFAY'];
 files text[]:=ARRAY['1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV','18lTSlBIo1oHEY2Z4gUQbdpsU-w7zMLW9','1wAS-pRUueFRnMPRzqXfKWpILO7-T_dhW','1P-2hG3-kxjQHPFWhS_6Vf66fy32GD6SJ','1JrX8BxrAzsM1MYFsqjkzNKSuXXTs3zNB','1rxf2M53gREo-24B-vc9HJi4WY6Suoxx5'];
 pr jsonb:='{"version":1,"provider":"elevenlabs","content_id":"recduHSL1aE9tlFFB","profile_id":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","voice_id":"hv8WzBOrsvuSUeIQGOCM","file_id":"1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb","audio_sha256":"6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612","script_sha256":"120c6c67fa9460b7308742ece90c418b481424a9f828159156f454e8f459d1e5","url":"https://drive.google.com/uc?id=1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb&export=download","provider_receipts":[{"history_item_id":"m8mxV2sml8IZKlDFT9vi"}]}'::jsonb;
 p jsonb; r jsonb; os jsonb; proof jsonb; res jsonb; cliplist jsonb; sources jsonb; n int; cover text; keep jsonb;
BEGIN
 INSERT INTO public.production_requests VALUES(rid,'recvM3jIqO2vDNL1s','Promoted','{"job_id":"spj-b2ccd0761d53","step":"escalated","error":"moderation_blocked"}',iid,cid);
 INSERT INTO public.idea_candidates VALUES(iid,'{}','Promoted',profile);
 INSERT INTO public.content_items VALUES(cid,rid,profile,'recduHSL1aE9tlFFB','Generated',jsonb_build_object('Voiceover_URL',pr->>'url','Voiceover_Script','On this Getty texture hunt in Los Angeles, start by tracing travertine stone lines and shadow patterns.','Voiceover_Google_Drive_File_ID',pr->>'file_id','Voiceover_Normalization_Details','fixture'||E'\n[runner-narration-v1] '||pr::text));
 SELECT jsonb_agg(jsonb_build_object('googleDriveFileId',files[k],'durationFrames',150,'startFrame',(k-1)*150,'src','https://media.chicagoshining.com/studio/previews/item4/recvM3jIqO2vDNL1s/'||k||'.jpg') ORDER BY k) INTO cliplist FROM generate_series(1,6) k;
 SELECT jsonb_agg(jsonb_build_object('file',files[k],'sha256',repeat('a',64)) ORDER BY k) INTO sources FROM generate_series(1,6) k;
 FOR n IN 1..4 LOOP
  INSERT INTO public.production_request_outputs VALUES(destinations[n],rid,cid,ids[n],true,platforms[n],kinds[n],'9:16');
  INSERT INTO public.platform_outputs(id,content_item_id,content_profile_id,airtable_record_id,output_number,platform,studio_output_type,output_status,publish_status,review_status,do_not_publish,auto_publish_enabled,render_total_frames,render_clip_list,selected_assets,error_messages)
  VALUES(ids[n],cid,profile,recs[n],nums[n],platforms[n],kinds[n],'In Production','Not Ready','Pending Review',false,false,900,cliplist,'{"authority":"studio_owner_uploaded_exact_source","target_total_frames":900,"render_prep":{"render_status":"Ready for Render","voiceover_url":""}}',
  jsonb_build_object('preserve','one','Studio_Output_Directives_JSON','{"thumbnail_mode":"Yes","voiceover_mode":"Yes","background_music_mode":"Yes","video_duration_seconds":30}'));
 END LOOP;
 INSERT INTO public.platform_outputs(id,content_item_id,output_number,output_status,do_not_publish) VALUES('63e453fc-afb5-45c9-8f9e-43a24cdcc36e',cid,13027,'In Production',true);
 SELECT to_jsonb(x) INTO keep FROM public.platform_outputs x WHERE output_number=13027;
 SELECT to_jsonb(x) INTO p FROM public.content_items x WHERE id=cid;
 SELECT to_jsonb(x) INTO r FROM public.production_requests x WHERE id=rid;
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id=ANY(ids);
 cover:='https://media.chicagoshining.com/studio/previews/repairs/issue4632/getty/cover-9x16-'||repeat('b',64)||'.png';
 proof:=jsonb_build_object('origin','owned_photo_editorial_cover','audio_sha256',pr->>'audio_sha256','cover_url',cover,'cover_sha256',repeat('b',64),'cover_readback_verified',true,'paid_image_generation',false,'paid_synthesis',false,'source_hashes',sources,'parent_receipt',pr,'checked_at',clock_timestamp());
 res:=public.studio_4632_getty_editorial_bind(os,p,r,'{}',proof||'{"cover_readback_verified":false}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified cover accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=true WHERE id=ids[1];
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id=ANY(ids);
 res:=public.studio_4632_getty_editorial_bind(os,p,r,'{}',proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'hold accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=false WHERE id=ids[1];
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id=ANY(ids);
 INSERT INTO public.studio_render_claims_4403 VALUES(ids[2]);
 res:=public.studio_4632_getty_editorial_bind(os,p,r,'{}',proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'active claim accepted'; END IF;
 DELETE FROM public.studio_render_claims_4403;
 res:=public.studio_4632_getty_editorial_bind(os,p,r,'{}',proof);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'valid batch refused %',res; END IF;
 IF (SELECT count(*) FROM public.platform_outputs WHERE id=ANY(ids) AND thumbnail_url=cover AND error_messages->>'Voiceover_URL'=pr->>'url' AND error_messages->>'preserve'='one' AND output_status='In Production' AND render_status IS NULL AND publish_status='Not Ready')<>4
 OR NOT EXISTS(SELECT 1 FROM public.studio_4632_getty_editorial_audit WHERE parent_id=cid AND previous_outputs=os AND previous_request=r)
 OR (SELECT to_jsonb(x) FROM public.platform_outputs x WHERE output_number=13027) IS DISTINCT FROM keep
 OR (SELECT to_jsonb(x) FROM public.production_requests x WHERE id=rid) IS DISTINCT FROM r
 THEN RAISE EXCEPTION 'binding or preservation mismatch'; END IF;
 res:=public.studio_4632_getty_editorial_bind(os,p,r,'{}',proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'replay accepted'; END IF;
 IF has_function_privilege('anon','public.studio_4632_getty_editorial_bind(jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE') OR has_table_privilege('service_role','public.studio_4632_getty_editorial_audit','INSERT') THEN RAISE EXCEPTION 'permissions invalid'; END IF;
END $test$;
ROLLBACK;
SELECT 'GETTY_EDITORIAL_SQL_PASS';
