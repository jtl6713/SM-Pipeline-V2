\set ON_ERROR_STOP on
\ir render-claim-ledger-4403.sql
ALTER TABLE public.platform_outputs ADD COLUMN selected_assets jsonb, ADD COLUMN output_number integer, ADD COLUMN platform text, ADD COLUMN studio_output_type text,
 ADD COLUMN scheduled_post_date timestamptz, ADD COLUMN youtube_scheduled_publish_at timestamptz, ADD COLUMN publish_hold_source text, ADD COLUMN platform_publish_response jsonb,
 ADD COLUMN platform_publish_response_text text, ADD COLUMN publish_asset_url text, ADD COLUMN thumbnail_url text, ADD COLUMN output_caption text;
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text,request_status text,production_job jsonb,idea_candidate_id uuid,promoted_content_item_id uuid);
CREATE TABLE public.idea_candidates(id uuid PRIMARY KEY,payload jsonb,status text,content_profile_id uuid);
CREATE TABLE public.content_items(id uuid PRIMARY KEY,production_request_id uuid,content_profile_id uuid,airtable_record_id text,voiceover_status text,extras jsonb);
CREATE TABLE public.production_request_outputs(airtable_record_id text,production_request_id uuid,content_item_id uuid,platform_output_id uuid,enabled bool,platform text,output_type text,aspect_ratio text);
CREATE TABLE public.studio_r5_final_artifact_reservations(output_id uuid);
CREATE TABLE public.studio_story_narration_claims(content_record_id text,fingerprint text,claim_token uuid,output_record_id text,
 profile_id uuid,voice_id text,script_sha256 text,timeline_frames int,state text,provider_receipt jsonb,normalized_sha256 text,PRIMARY KEY(content_record_id,fingerprint));
CREATE TABLE public.studio_4632_getty_editorial_audit(parent_id uuid PRIMARY KEY,parent_receipt jsonb,evidence jsonb);
\ir ../migrations/20261217_getty_story_reuse_4632.sql
BEGIN;
DO $test$
DECLARE a uuid:='63e453fc-afb5-45c9-8f9e-43a24cdcc36e'; b uuid:='edcbd4e1-d233-4806-ab5a-18788002e25a';
 cid uuid:='2ad57882-6820-4c98-9880-a72ab0caa434'; reqid uuid:='dbb85d81-f788-45d6-a265-39b6b2978702'; iid uuid:='c6e11b02-d3dd-4a92-8288-e89ced1fd0a0'; profile uuid:='aa4b857d-e588-46aa-97ba-77cdd3c25dff';
 fp text:='d063acef2102031eed548c3d3311aecf53bff98ebe67b41db69bdebf8474368c'; sh text:='6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612';
 script_sha text:='120c6c67fa9460b7308742ece90c418b481424a9f828159156f454e8f459d1e5';
 cache text:='https://media.chicagoshining.com/studio/previews/story-voiceover/recduHSL1aE9tlFFB/'||fp||'.mp3';
 pr jsonb:='{"attempt":"tts-lease:1797281368882:0ec16e8a4526:9994fafe6d57d78c","audio_sha256":"6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612","content_id":"recduHSL1aE9tlFFB","file_id":"1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb","generated_at":"2026-12-14T20:49:38.621302+00:00","profile_id":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","provider":"elevenlabs","provider_receipts":[{"audio_sha256":"e2532e2ec75787fb300b800a3027227dfb76b53d9b5a839f9e9f7227eefa4895","history_item_id":"m8mxV2sml8IZKlDFT9vi","provider":"elevenlabs","request_id":"t3yQKDwTZgSMZHSueLYc","requested_voice_id":"hv8WzBOrsvuSUeIQGOCM"}],"script_sha256":"120c6c67fa9460b7308742ece90c418b481424a9f828159156f454e8f459d1e5","timeline_sha256":"74234e98afe7498fb5daf1f36ac2d78acc339464f950703b8c019892f982b90b","url":"https://drive.google.com/uc?id=1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb&export=download","version":1,"voice_id":"hv8WzBOrsvuSUeIQGOCM"}'::jsonb;
 p jsonb; r jsonb; i jsonb; cl jsonb; os jsonb; proof jsonb; z jsonb; prev jsonb;
BEGIN
 INSERT INTO public.production_requests VALUES(reqid,'recvM3jIqO2vDNL1s','Promoted','{"job_id":"spj-b2ccd0761d53","step":"escalated","error":"moderation_blocked"}',iid,cid);
 INSERT INTO public.idea_candidates VALUES(iid,'{}','Promoted',profile);
 INSERT INTO public.content_items VALUES(cid,reqid,profile,'recduHSL1aE9tlFFB','Generated',
 jsonb_build_object('Voiceover_URL',pr->>'url','Voiceover_Script','On this Getty texture hunt in Los Angeles, start by tracing travertine stone lines and shadow patterns.',
 'Voiceover_Google_Drive_File_ID',pr->>'file_id','Voiceover_Normalization_Details','fixture'||E'\n[runner-narration-v1] '||pr::text));
 INSERT INTO public.studio_4632_getty_editorial_audit VALUES(cid,pr,jsonb_build_object('audio_sha256',sh,'cover_sha256','d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d','cover_url','https://media.chicagoshining.com/studio/previews/repairs/issue4632/getty/cover-9x16-d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d.png','source_hashes',jsonb_build_array(jsonb_build_object('sha256','54abcb11f7f01bcab35c9232eb4cf5b2299c8fcef21fb303518237052fa72642'))));
 INSERT INTO public.production_request_outputs VALUES('recUmYMUMQ9EUZry6',reqid,cid,a,true,'Instagram','Story','9:16'),('recfR5RHcVnZgYj1F',reqid,cid,b,true,'Facebook','Story','9:16');
 INSERT INTO public.platform_outputs(id,content_item_id,content_profile_id,airtable_record_id,output_number,platform,studio_output_type,render_status,output_status,publish_status,do_not_publish,auto_publish_enabled,selected_assets,render_total_frames,render_clip_list,error_messages)
 VALUES(a,cid,profile,'recoBARlwOk7loXrb',13027,'Instagram','Story','Blocked','In Production','Ready to Publish',false,false,'{"authority":"studio_owner_uploaded_exact_source","target_total_frames":300}',300,'[{"mediaAssetRecordId":"recD9JwoQUmrjD5ew","durationFrames":300,"startFrame":0,"googleDriveFileId":"1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV","src":"https://media.chicagoshining.com/studio/previews/item4/recvM3jIqO2vDNL1s/ITEM4-VARIANT-fill-crop-v2-recvM3jIqO2vDNL1s-e8295afed2b04b5791-9x16-1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV.jpg"}]',jsonb_build_object('preserve','one','Remotion_Error_Message','Studio Story narration integrity guard: Story needs a complete concise narration sentence','Music_URL','https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI')),
 (b,cid,profile,'recFVEW7YM95KxZNo',13028,'Facebook','Story','Blocked','In Production','Ready to Publish',false,false,'{"authority":"studio_owner_uploaded_exact_source","target_total_frames":300}',300,'[{"mediaAssetRecordId":"recD9JwoQUmrjD5ew","durationFrames":300,"startFrame":0,"googleDriveFileId":"1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV","src":"https://media.chicagoshining.com/studio/previews/item4/recvM3jIqO2vDNL1s/ITEM4-VARIANT-fill-crop-v2-recvM3jIqO2vDNL1s-e8295afed2b04b5791-9x16-1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV.jpg"}]',jsonb_build_object('preserve','two','Remotion_Error_Message','Studio Story narration integrity guard: Story needs a complete concise narration sentence','Music_URL','https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI'));
 SELECT to_jsonb(x) INTO p FROM public.content_items x WHERE id=cid;
 SELECT to_jsonb(x) INTO r FROM public.production_requests x WHERE id=reqid;
 SELECT payload INTO i FROM public.idea_candidates WHERE id=iid;
 cl:='[]'::jsonb;
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id IN(a,b);
 proof:=jsonb_build_object('origin','verified_parent_narration_reuse','sha256',sh,'cache_url',cache,'fingerprint',fp,'script_sha256',script_sha,'cache_readback_verified',true,'paid_synthesis',false,'cover_readback_verified',true,'cover_sha256','d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d','cover_url','https://media.chicagoshining.com/studio/previews/repairs/issue4632/getty/cover-9x16-d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d.png','source_sha256','54abcb11f7f01bcab35c9232eb4cf5b2299c8fcef21fb303518237052fa72642','seconds',6.037,'checked_at',clock_timestamp(),'parent_receipt',pr);
 z:=public.studio_4632_getty_story_reuse(os,p,r,i,cl,proof||'{"cache_readback_verified":false}');
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified cache accepted'; END IF;
 z:=public.studio_4632_getty_story_reuse(os,p,r,i,cl,proof||'{"sha256":"wrong"}');
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'wrong source accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=true WHERE id=a;
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id IN(a,b);
 z:=public.studio_4632_getty_story_reuse(os,p,r,i,cl,proof);
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'hold accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=false WHERE id=a;
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id IN(a,b);
 IF EXISTS(SELECT 1 FROM public.studio_4632_getty_story_reuse_audit) THEN RAISE EXCEPTION 'rejected audit leaked'; END IF;
 INSERT INTO public.studio_story_narration_claims VALUES('recduHSL1aE9tlFFB',fp,'5203420c-0b58-49bc-a4e3-902524c096f0','recFVEW7YM95KxZNo',profile,'hv8WzBOrsvuSUeIQGOCM',script_sha,300,'failed',NULL,NULL);
 z:=public.studio_4632_getty_story_reuse(os,p,r,i,cl,proof);
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'prior claim accepted'; END IF;
 DELETE FROM public.studio_story_narration_claims WHERE content_record_id='recduHSL1aE9tlFFB';
 z:=public.studio_4632_getty_story_reuse(os,p,r,i,cl,proof);
 IF z->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'valid batch refused %',z; END IF;
 IF (SELECT count(*) FROM public.platform_outputs WHERE id IN(a,b) AND render_status='Blocked' AND output_status='In Production' AND publish_status='Ready to Publish'
 AND thumbnail_url=proof->>'cover_url' AND output_caption IS NOT NULL AND (error_messages->>'Studio_Story_Voiceover_Receipt_JSON')::jsonb->>'sha256'=sh
 AND (error_messages->>'Studio_Story_Voiceover_Receipt_JSON')::jsonb->>'receipt_origin'='verified_parent_narration_reuse')<>2
 OR NOT EXISTS(SELECT 1 FROM public.studio_4632_getty_story_reuse_audit WHERE parent_id=cid AND previous_outputs=os AND previous_story_claims=cl)
 OR EXISTS(SELECT 1 FROM public.studio_story_narration_claims WHERE content_record_id='recduHSL1aE9tlFFB')
 THEN RAISE EXCEPTION 'binding or preserved claim mismatch'; END IF;
 z:=public.studio_4632_getty_story_reuse(os,p,r,i,cl,proof);
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'replay accepted'; END IF;
 IF has_function_privilege('anon','public.studio_4632_getty_story_reuse(jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE') OR has_table_privilege('service_role','public.studio_4632_getty_story_reuse_audit','INSERT') THEN RAISE EXCEPTION 'audit permissions invalid'; END IF;
END $test$;
ROLLBACK;
SELECT 'GETTY_STORY_REUSE_SQL_PASS';
