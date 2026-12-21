\set ON_ERROR_STOP on
\ir render-claim-ledger-4403.sql
ALTER TABLE public.platform_outputs ADD COLUMN selected_assets jsonb, ADD COLUMN output_number integer, ADD COLUMN platform text, ADD COLUMN studio_output_type text,
 ADD COLUMN scheduled_post_date timestamptz, ADD COLUMN youtube_scheduled_publish_at timestamptz, ADD COLUMN publish_hold_source text, ADD COLUMN platform_publish_response jsonb,
 ADD COLUMN platform_publish_response_text text, ADD COLUMN publish_asset_url text;
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text,request_status text,production_job jsonb,idea_candidate_id uuid,promoted_content_item_id uuid);
CREATE TABLE public.idea_candidates(id uuid PRIMARY KEY,payload jsonb,status text,content_profile_id uuid);
CREATE TABLE public.content_items(id uuid PRIMARY KEY,production_request_id uuid,content_profile_id uuid,airtable_record_id text,voiceover_status text,extras jsonb);
CREATE TABLE public.production_request_outputs(airtable_record_id text,production_request_id uuid,content_item_id uuid,platform_output_id uuid,enabled bool,platform text,output_type text,aspect_ratio text);
CREATE TABLE public.studio_r5_final_artifact_reservations(output_id uuid);
CREATE TABLE public.studio_story_narration_claims(content_record_id text,fingerprint text,claim_token uuid,output_record_id text,
 profile_id uuid,voice_id text,script_sha256 text,timeline_frames int,state text,provider_receipt jsonb,normalized_sha256 text,PRIMARY KEY(content_record_id,fingerprint));
\ir ../migrations/20261216_bridgehouse_parent_audio_reuse_4632.sql
BEGIN;
DO $test$
DECLARE a uuid:='5c8abf1f-9b0a-496b-b687-c64c8604984e'; b uuid:='d193c0cc-3b99-49ea-9dfe-be9ea5ce428b';
 cid uuid:='5415230e-4937-46ec-8bdc-1b62ee30053e'; reqid uuid:='12ed5cb0-3163-4793-847c-bf3cd5c1d32b'; iid uuid:='c6e11b02-d3dd-4a92-8288-e89ced1fd0a0'; profile uuid:='3d0d5221-9e53-4513-972c-67b70963a97d';
 fp text:='27f9fac12c22bdddd769f234d45c52e956009831fc8ca36645361e868c64c683'; sh text:='eab0dbceb82236a05f3a58a1be6970e166107560dd7bfbc489e55fed65b5f7aa';
 script_sha text:='518abba329b6424977e7a886009fbddd633aa84910ee3215db714241e42f8c01';
 cache text:='https://media.chicagoshining.com/studio/previews/story-voiceover/recgCkMZ695w57bXE/'||fp||'.mp3';
 pr jsonb:='{"attempt":"tts-lease:1797281368882:0ec16e8a4526:9994fafe6d57d78c","audio_sha256":"eab0dbceb82236a05f3a58a1be6970e166107560dd7bfbc489e55fed65b5f7aa","content_id":"recgCkMZ695w57bXE","file_id":"1w9vJ90TfXx4MxDnsCGvhBzCTdiHVS7lT","generated_at":"2026-12-14T20:49:38.621302+00:00","profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","provider":"elevenlabs","provider_receipts":[{"audio_sha256":"e2532e2ec75787fb300b800a3027227dfb76b53d9b5a839f9e9f7227eefa4895","history_item_id":"oSlrYxN4wYRfAwn0ds5Q","provider":"elevenlabs","request_id":"wPu2bxGZGfq1ycg7kspT","requested_voice_id":"xVQH621DS3eyBYrseRt5"}],"script_sha256":"518abba329b6424977e7a886009fbddd633aa84910ee3215db714241e42f8c01","timeline_sha256":"74234e98afe7498fb5daf1f36ac2d78acc339464f950703b8c019892f982b90b","url":"https://drive.google.com/uc?id=1w9vJ90TfXx4MxDnsCGvhBzCTdiHVS7lT&export=download","version":1,"voice_id":"xVQH621DS3eyBYrseRt5"}'::jsonb;
 p jsonb; r jsonb; i jsonb; cl jsonb; os jsonb; proof jsonb; z jsonb; prev jsonb;
BEGIN
 INSERT INTO public.production_requests VALUES(reqid,'rectAPP6Spws7tSHC','Promoted','{"job_id":"spj-86ce254347e0","step":"render"}',iid,cid);
 INSERT INTO public.idea_candidates VALUES(iid,'{}','Promoted',profile);
 INSERT INTO public.content_items VALUES(cid,reqid,profile,'recgCkMZ695w57bXE','Generated',
 jsonb_build_object('Voiceover_URL',pr->>'url','Voiceover_Script','In Chicago, catch golden-hour views at the Wrigley Building clock tower by the river.',
 'Voiceover_Google_Drive_File_ID',pr->>'file_id','Voiceover_Normalization_Details','fixture'||E'\n[runner-narration-v1] '||pr::text));
 INSERT INTO public.studio_story_narration_claims VALUES('recgCkMZ695w57bXE',fp,'5203420c-0b58-49bc-a4e3-902524c096f0','recq7zjvVuM2DUDR5',profile,'xVQH621DS3eyBYrseRt5',script_sha,300,'failed',NULL,NULL);
 INSERT INTO public.production_request_outputs VALUES('recaMIOynbiLnNuk3',reqid,cid,a,true,'Instagram','Story','9:16'),('recRwVvJtKAkZEhwD',reqid,cid,b,true,'Facebook','Story','9:16');
 INSERT INTO public.platform_outputs(id,content_item_id,content_profile_id,airtable_record_id,output_number,platform,studio_output_type,render_status,output_status,publish_status,do_not_publish,auto_publish_enabled,selected_assets,render_total_frames,render_clip_list,error_messages)
 VALUES(a,cid,profile,'recvTHBLvHCCZvJ7X',13071,'Instagram','Story','Blocked','In Production','Ready to Publish',false,false,'{"authority":"studio_owner_uploaded_exact_source","target_total_frames":300}',300,'[{"mediaAssetRecordId":"recFbhx46PCmUacj7","durationFrames":300}]',jsonb_build_object('preserve','one','Remotion_Error_Message','Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation')),
 (b,cid,profile,'recq7zjvVuM2DUDR5',13072,'Facebook','Story','Blocked','In Production','Ready to Publish',false,false,'{"authority":"studio_owner_uploaded_exact_source","target_total_frames":300}',300,'[{"mediaAssetRecordId":"recFbhx46PCmUacj7","durationFrames":300}]',jsonb_build_object('preserve','two','Remotion_Error_Message','Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt','Studio_Story_Voiceover_Receipt_JSON',jsonb_build_object('fingerprint',fp,'url',cache,'state','generating','claim_token','5203420c-0b58-49bc-a4e3-902524c096f0')::text));
 SELECT to_jsonb(x) INTO p FROM public.content_items x WHERE id=cid;
 SELECT to_jsonb(x) INTO r FROM public.production_requests x WHERE id=reqid;
 SELECT payload INTO i FROM public.idea_candidates WHERE id=iid;
 SELECT to_jsonb(x) INTO cl FROM public.studio_story_narration_claims x;
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id IN(a,b);
 proof:=jsonb_build_object('origin','verified_parent_narration_reuse','sha256',sh,'cache_url',cache,'fingerprint',fp,'script_sha256',script_sha,'cache_readback_verified',true,'paid_synthesis',false,'seconds',5.526,'checked_at',clock_timestamp(),'parent_receipt',pr);
 z:=public.studio_4632_bridgehouse_audio_reuse(os,p,r,i,cl,proof||'{"cache_readback_verified":false}');
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified cache accepted'; END IF;
 z:=public.studio_4632_bridgehouse_audio_reuse(os,p,r,i,cl,proof||'{"sha256":"wrong"}');
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'wrong source accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=true WHERE id=a;
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id IN(a,b);
 z:=public.studio_4632_bridgehouse_audio_reuse(os,p,r,i,cl,proof);
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'hold accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=false WHERE id=a;
 SELECT jsonb_object_agg(output_number,to_jsonb(x)) INTO os FROM public.platform_outputs x WHERE id IN(a,b);
 IF EXISTS(SELECT 1 FROM public.studio_4632_bridgehouse_audio_reuse_audit) THEN RAISE EXCEPTION 'rejected audit leaked'; END IF;
 z:=public.studio_4632_bridgehouse_audio_reuse(os,p,r,i,cl,proof);
 IF z->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'valid batch refused %',z; END IF;
 IF (SELECT count(*) FROM public.platform_outputs WHERE id IN(a,b) AND render_status='Blocked' AND output_status='In Production' AND publish_status='Ready to Publish'
 AND (error_messages->>'Studio_Story_Voiceover_Receipt_JSON')::jsonb->>'sha256'=sh
 AND (error_messages->>'Studio_Story_Voiceover_Receipt_JSON')::jsonb->>'receipt_origin'='verified_parent_narration_reuse')<>2
 OR NOT EXISTS(SELECT 1 FROM public.studio_4632_bridgehouse_audio_reuse_audit WHERE parent_id=cid AND previous_outputs=os AND previous_claim=cl)
 OR (SELECT to_jsonb(x) FROM public.studio_story_narration_claims x) IS DISTINCT FROM cl
 THEN RAISE EXCEPTION 'binding or preserved claim mismatch'; END IF;
 z:=public.studio_4632_bridgehouse_audio_reuse(os,p,r,i,cl,proof);
 IF z->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'replay accepted'; END IF;
 IF has_function_privilege('anon','public.studio_4632_bridgehouse_audio_reuse(jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE') OR has_table_privilege('service_role','public.studio_4632_bridgehouse_audio_reuse_audit','INSERT') THEN RAISE EXCEPTION 'audit permissions invalid'; END IF;
END $test$;
ROLLBACK;
SELECT 'BRIDGEHOUSE_AUDIO_REUSE_SQL_PASS';
