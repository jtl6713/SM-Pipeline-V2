\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.content_items(id uuid primary key,airtable_record_id text,production_request_id uuid,content_profile_id uuid,voiceover_status text,content_status text,extras jsonb,updated_at timestamptz);
CREATE TABLE public.production_requests(id uuid primary key,airtable_record_id text,request_status text,promoted_content_item_id uuid,production_job jsonb,publish_status jsonb,variant_status text,production_notes text,updated_at timestamptz);
CREATE TABLE public.platform_outputs(id uuid primary key,output_number int,content_item_id uuid,content_profile_id uuid,platform text,studio_output_type text,output_status text,render_status text,production_approved_at timestamptz,published_at timestamptz,studio_scheduled_at timestamptz,scheduled_post_date timestamptz,do_not_publish bool,auto_publish_enabled bool,publish_hold_reason text,platform_post_url text,test_run_id text,review_status text,final_file_url text,studio_preview_url text,remotion_job_id text,remotion_props jsonb,selected_assets jsonb,render_clip_list jsonb,thumbnail_url text,output_filename text,error_messages jsonb,updated_at timestamptz);
CREATE TABLE public.production_request_outputs(production_request_id uuid,content_item_id uuid,platform_output_id uuid,enabled bool,platform text,output_type text);
CREATE TABLE public.studio_render_claims_4403(output_id uuid);
CREATE TABLE public.studio_story_narration_claims(content_record_id text);
\ir ../migrations/20261217_pinecrest_scene_recovery_4632.sql
\ir ../migrations/20261217_pinecrest_scene8_replacement_4632.sql
DO $$
DECLARE pid uuid:='aa0ed831-ac8b-4324-8637-ac84e958e942'; rid uuid:='ea7acfc7-938d-44df-8068-72a76aedb64d'; profile uuid:='65e9071a-d2fd-4898-88a4-111bf8a3bfb5'; lease text:='tts-lease:1797390512767:e92b31d29706:adc02407705a08d9'; voice text:='hv8WzBOrsvuSUeIQGOCM';
 ids jsonb:='["recuNkjmsQdC29g7b","recPWIwHGboTFsFIx","recfv7XLvsGF4Fxp9","recmf47aktTHA2P66","recsTQIAvfwoZd35o","recvu9dY6rIAJqF7P","recjGsA7OXhiKWBo1","recrusyMjyJ1lbjvi"]'; segments jsonb:='[]'; tl jsonb; job jsonb; txt text:=''; proof jsonb; receipts jsonb; provider jsonb; receipt jsonb; story jsonb; original_receipts jsonb; original_proof jsonb; replacement jsonb; result jsonb; notes text; i int; oid uuid; p text; kind text;
BEGIN
 FOR i IN 1..8 LOOP
  segments:=segments||jsonb_build_array(jsonb_build_object('voiceover_text','Scene '||i,'asset_id',ids->>(i-1),'duration_seconds',4));
  txt:=concat_ws(' ',nullif(txt,''),'Scene '||i);
 END LOOP;
 tl:=jsonb_build_object('segments',segments,'duration_seconds',32);
 notes:='origin=fixture'||chr(10)||'[timed-script] '||tl::text||chr(10)||'[selected-vo] preserve';
 job:=jsonb_build_object('job_id','spj-9a15d468284b','step','escalated','error','voiceover_claim_or_attempt_reconciliation_required','heal','{}'::jsonb,'selected_photo_identity',jsonb_build_object('selection_revision','321a50ce-40e9-45a7-a9a0-8e37d6e1051b','selected_ids',ids));
 INSERT INTO public.content_items VALUES(pid,'recVuxNADc4DJ6Zjb',rid,profile,'Ready','Ready for Voiceover',jsonb_build_object('Voiceover_Normalization_Details',lease,'Voice_ID',voice,'Voiceover_Script',txt),clock_timestamp());
 INSERT INTO public.production_requests VALUES(rid,'recAPc7latcrSRAI6','Promoted',pid,job,'{"Submitted_At":null}'::jsonb,'Ready',notes,clock_timestamp());
 FOR i IN 1..6 LOOP
  oid:=gen_random_uuid();p:=CASE i WHEN 1 THEN 'Facebook' WHEN 2 THEN 'TikTok' WHEN 3 THEN 'YouTube' WHEN 4 THEN 'Instagram' WHEN 5 THEN 'Instagram' ELSE 'Facebook' END;kind:=CASE i WHEN 1 THEN 'Reel' WHEN 2 THEN 'Video Draft' WHEN 3 THEN 'Short' WHEN 4 THEN 'Reel' ELSE 'Story' END;
  INSERT INTO public.platform_outputs(id,output_number,content_item_id,content_profile_id,platform,studio_output_type,output_status,do_not_publish,error_messages) VALUES(oid,13223+i,pid,profile,p,kind,'In Production',false,'{}');
  INSERT INTO public.production_request_outputs VALUES(rid,pid,oid,true,p,kind);
 END LOOP;
 PERFORM public.studio_4632_pinecrest_checkpoint();
 BEGIN PERFORM public.studio_4632_pinecrest_scene(5,'reserve',NULL); RAISE EXCEPTION 'unsafe reserve succeeded'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'pinecrest_reserve_fenced' THEN RAISE; END IF; END;
 FOR i IN 1..8 LOOP
  provider:=jsonb_build_object('provider','elevenlabs','requested_voice_id',voice,'origin',CASE WHEN i<=4 THEN 'original_history' ELSE 'owner_authorized_missing_scene' END,'text_sha256',encode(sha256(convert_to('Scene '||i,'UTF8')),'hex'),'audio_sha256',repeat('a',64),'request_id','request12345'||i,'history_item_id','history12345'||i,'date_unix',1797390512+i);
  IF i=8 THEN provider:=provider||jsonb_build_object('audio_sha256','2567e36df8ceb1a52b20d031533fc67fb31de760cef90116042fb8dbe5518db7','history_item_id','Aj12Gyu35H8LBDedrvzH','request_id','a5VBY0sQxiJAALrCxXVL'); END IF;
  IF i<=4 THEN result:=public.studio_4632_pinecrest_scene(i,'reuse',provider);
  ELSE
   result:=public.studio_4632_pinecrest_scene(i,'reserve',NULL);
   IF result->>'accepted'<>'true' THEN RAISE EXCEPTION 'reservation rejected'; END IF;
   result:=public.studio_4632_pinecrest_scene(i,'reserve',NULL);
   IF result->>'accepted'<>'false' THEN RAISE EXCEPTION 'duplicate reserve accepted'; END IF;
   result:=public.studio_4632_pinecrest_scene(i,'complete',provider);
  END IF;
  IF result->>'accepted'<>'true' THEN RAISE EXCEPTION 'scene rejected'; END IF;
 END LOOP;
 SELECT jsonb_agg(s.receipt ORDER BY scene) INTO receipts FROM public.studio_4632_pinecrest_scene_recovery s;
 original_receipts:=receipts;
 original_proof:=jsonb_build_object('original_receipt',receipts->7,'history_audio_sha256','54acebf117e5f5f62cf24021f5e99824bdc9f08a6eff47ebcab5967fb703af41','rejection','quiet_scene_outside_verified_recovery_window','peak_db',-39,'seconds',5);
 BEGIN PERFORM public.studio_4632_pinecrest_replace_scene8('reserve',original_proof||'{"peak_db":-8}',NULL); RAISE EXCEPTION 'usable original accepted for replacement'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'pinecrest_scene8_original_quality_not_rejected' THEN RAISE; END IF; END;
 result:=public.studio_4632_pinecrest_replace_scene8('reserve',original_proof,NULL); IF result->>'accepted'<>'true' THEN RAISE EXCEPTION 'replacement not reserved'; END IF;
 result:=public.studio_4632_pinecrest_replace_scene8('reserve',original_proof,NULL); IF result->>'accepted'<>'false' THEN RAISE EXCEPTION 'replacement replay accepted'; END IF;
 BEGIN PERFORM public.studio_4632_pinecrest_commit('reserve_upload',jsonb_build_object('provider_receipts',receipts,'audio_sha256',repeat('b',64),'audio_bytes',300000)); RAISE EXCEPTION 'unreceived replacement committed'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'pinecrest_scene8_replacement_not_reconciled' THEN RAISE; END IF; END;
 replacement:=(receipts->7)||jsonb_build_object('origin','owner_authorized_scene8_replacement','audio_sha256',repeat('f',64),'request_id','replacementrequest123','history_item_id','replacementhistory123');
 BEGIN PERFORM public.studio_4632_pinecrest_replace_scene8('complete',original_proof,replacement||jsonb_build_object('request_id','a5VBY0sQxiJAALrCxXVL')); RAISE EXCEPTION 'duplicate original request accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'pinecrest_scene8_replacement_receipt_fence' THEN RAISE; END IF; END;
 result:=public.studio_4632_pinecrest_replace_scene8('complete',original_proof,replacement); IF result->>'accepted'<>'true' THEN RAISE EXCEPTION 'replacement receipt not recorded'; END IF;
 result:=public.studio_4632_pinecrest_replace_scene8('complete',original_proof,replacement); IF result->>'accepted'<>'false' THEN RAISE EXCEPTION 'replacement replay accepted'; END IF;
 receipts:=jsonb_set(receipts,'{7}',replacement,FALSE);
 proof:=jsonb_build_object('original_provider_receipts',original_receipts,'rejected_scene8',original_proof,'provider_receipts',receipts,'audio_sha256',repeat('b',64),'audio_bytes',300000,'seconds',32,'story_seconds',4);
 result:=public.studio_4632_pinecrest_commit('reserve_upload',proof);
 IF result->>'accepted'<>'true' THEN RAISE EXCEPTION 'upload reserve'; END IF;
 result:=public.studio_4632_pinecrest_commit('reserve_upload',proof);
 IF result->>'accepted'<>'false' THEN RAISE EXCEPTION 'duplicate upload reserve'; END IF;
 receipt:=jsonb_build_object('content_id','recVuxNADc4DJ6Zjb','profile_id',profile,'voice_id',voice,'attempt',lease,'provider','elevenlabs','provider_receipts',receipts,'audio_sha256',repeat('b',64),'script_sha256',encode(sha256(convert_to(txt,'UTF8')),'hex'),'timeline_sha256',repeat('c',64),'file_id','fixture1234567','url','https://drive.google.com/uc?id=fixture1234567&export=download','generated_at','2026-12-17T04:00:00Z');
 story:=jsonb_build_object('text','Scene 1','sha256',repeat('d',64),'fingerprint',repeat('e',64),'url','https://media.chicagoshining.com/studio/previews/story-voiceover/recVuxNADc4DJ6Zjb/'||repeat('e',64)||'.mp3','state','prepared','original_scene_receipt',receipts->0);
 proof:=proof||jsonb_build_object('narration_receipt',receipt,'normalization_details','fixture'||chr(10)||'[runner-narration-v1] '||receipt::text,'notes',notes,'story_receipt',story);
 BEGIN PERFORM public.studio_4632_pinecrest_commit('commit',proof||jsonb_build_object('story_receipt',story||'{"text":"Unapproved teaser"}'::jsonb)); RAISE EXCEPTION 'bad story accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'pinecrest_audio_or_story_binding' THEN RAISE; END IF; END;
 result:=public.studio_4632_pinecrest_commit('commit',proof);
 IF result->>'accepted'<>'true' OR (SELECT state FROM public.studio_4632_pinecrest_recovery_audit WHERE parent_id=pid)<>'committed' THEN RAISE EXCEPTION 'reconciliation not committed'; END IF;
 IF (SELECT count(*) FROM public.platform_outputs WHERE content_item_id=pid AND output_status='In Production' AND production_approved_at IS NULL AND published_at IS NULL AND scheduled_post_date IS NULL)<>6
 OR (SELECT count(*) FROM public.platform_outputs WHERE content_item_id=pid AND studio_output_type='Story' AND error_messages->>'Voiceover_URL'=story->>'url')<>2 OR (SELECT production_job->>'step' FROM public.production_requests WHERE id=rid)<>'stamp'
 OR (SELECT extras->>'Voiceover_Script' FROM public.content_items WHERE id=pid)<>txt THEN RAISE EXCEPTION 'incorrect lifecycle or original script'; END IF;
 IF (SELECT s.receipt FROM public.studio_4632_pinecrest_scene_recovery s WHERE s.scene=8) IS DISTINCT FROM original_receipts->7 OR (SELECT s.receipt FROM public.studio_4632_pinecrest_scene8_replacement s WHERE s.scene=8) IS DISTINCT FROM replacement OR has_table_privilege('service_role','public.studio_4632_pinecrest_scene8_replacement','insert') OR has_function_privilege('anon','public.studio_4632_pinecrest_replace_scene8(text,jsonb,jsonb)','execute') OR has_function_privilege('anon','public.studio_4632_pinecrest_scene(integer,text,jsonb)','execute') OR has_table_privilege('service_role','public.studio_4632_pinecrest_scene_recovery','insert') OR NOT has_function_privilege('service_role','public.studio_4632_pinecrest_commit(text,jsonb)','execute') THEN RAISE EXCEPTION 'grants'; END IF;
END $$;
SELECT 'PINECREST_SCENE8_REPLACEMENT_FIXTURE_PASS';
