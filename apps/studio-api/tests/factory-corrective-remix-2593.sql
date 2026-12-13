-- Disposable PostgreSQL fixtures only. Runs after the #4324 fixture suite.
\set ON_ERROR_STOP on
ALTER TABLE public.platform_outputs ADD COLUMN production_approved_at timestamptz;
ALTER TABLE public.content_items ADD COLUMN content_profile_id uuid, ADD COLUMN voiceover_status text, ADD COLUMN extras jsonb;
CREATE TABLE public.content_profiles(id uuid PRIMARY KEY,airtable_record_id text NOT NULL);
CREATE TABLE public.media_assets(id uuid PRIMARY KEY,airtable_record_id text,asset_role text,asset_status text,active boolean,do_not_use boolean,google_drive_file_id text,metadata jsonb);
\ir ../factory-corrective-remix-2593.sql
-- Model the actual Supabase generated column before testing the deployed replacements.
ALTER TABLE public.platform_outputs DROP COLUMN remotion_props_text;
ALTER TABLE public.platform_outputs ADD COLUMN remotion_props_text text GENERATED ALWAYS AS (remotion_props::text) STORED;
\ir ../migrations/20261212_factory_generated_render_props_2593_4324.sql
-- Preserve old admission only in the disposable fixture to simulate the historical failure.
ALTER FUNCTION public.studio_2593_accept_corrective_remix(jsonb,uuid,text,jsonb) RENAME TO studio_2593_test_legacy_accept;
\ir ../migrations/20261212_factory_corrective_duration_2593.sql
INSERT INTO public.content_profiles VALUES('40000000-0000-0000-0000-000000000099','recPPPPPPPPPPPPPP');
INSERT INTO public.content_items(id,content_profile_id,voiceover_status,extras) VALUES
 ('10000000-0000-0000-0000-000000000099','40000000-0000-0000-0000-000000000099','Generated',
 '{"Voiceover_Google_Drive_File_ID":"voiceDriveID123","Voiceover_URL":"https://drive.google.com/uc?id=voiceDriveID123","Voiceover_Normalization_Status":"Normalized","Voiceover_Duration_Seconds":"8"}');
INSERT INTO public.media_assets VALUES
 ('50000000-0000-0000-0000-000000000001','recMMMMMMMMMMMMMM','Music','Available',true,false,'musicDriveID123',
 jsonb_build_object('rights_status','Licensed','content_profile_airtable_id','recPPPPPPPPPPPPPP','music_duration_probe_v1',jsonb_build_object('drive_file_id','musicDriveID123','sha256',repeat('a',64),'duration_seconds',60))),
 ('50000000-0000-0000-0000-000000000002','recAAAAAAAAAAAAAA','Raw Photo','Available',true,false,'catalogDriveID123',
 '{"rights_status":"Owned","content_profile_airtable_id":"recPPPPPPPPPPPPPP","source_master_drive_id":"sourceMasterID123"}');
DO $test$
DECLARE old jsonb; other_rows jsonb; parents jsonb; plan jsonb; payload jsonb; clips jsonb; selection jsonb; mix jsonb;
 row_now jsonb; res jsonb; receipt jsonb; proof jsonb; tech jsonb; visual jsonb; key text; j text:='job-20261211123456-aaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
 rev uuid:='25930000-0000-4000-8000-000000000001'; rev2 uuid:='25930000-0000-4000-8000-000000000002';
 target uuid:='30000000-0000-0000-0000-000000000099';
BEGIN
 IF has_function_privilege('anon','public.studio_2593_accept_corrective_remix(jsonb,uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_2593_accept_corrective_remix(jsonb,uuid,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_2593_accept_corrective_remix(jsonb,uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'incorrect correction RPC permissions'; END IF;
 clips:='[{"id":"studio-source-1","order":1,"startFrame":0,"durationFrames":900,"mediaKind":"photo","mediaAssetRecordId":"recAAAAAAAAAAAAAA","googleDriveFileId":"variantDriveID123","url":"https://media.chicagoshining.com/studio/previews/photo.jpg","src":"https://media.chicagoshining.com/studio/previews/photo.jpg","caption":"preserve"}]';
 selection:='{"selected_clips":[{"id":"studio-source-1","order":1,"media_asset_record_id":"recAAAAAAAAAAAAAA","google_drive_file_id":"variantDriveID123","url":"https://media.chicagoshining.com/studio/previews/photo.jpg","src":"https://media.chicagoshining.com/studio/previews/photo.jpg"}]}';
 payload:=jsonb_build_object('compositionId','ChicagoShiningPhotoSequence','filename','studio-original.mp4','width',1080,'height',1920,'durationInFrames',900,'fps',30,'expectedClipCount',1,'clips',clips,'music','{"url":"","volume":0}'::jsonb,'watermarkRequired',true,'watermarkUrl','https://drive.google.com/uc?id=brandWatermark123');
 INSERT INTO public.platform_outputs(id,airtable_record_id,content_item_id,content_profile_id,platform,studio_output_type,
  output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,remotion_job_id,
  error_messages,updated_at,final_file_url,studio_preview_url,publish_asset_url,output_filename,render_total_frames,
  render_clip_list,selected_assets,remotion_props,final_file_storage_status,studio_effective_voiceover_mode,
  studio_effective_background_music_mode,publish_hold_source,publish_hold_reason,studio_scheduled_at)
 VALUES(target,'recOOOOOOOOOOOOOO','10000000-0000-0000-0000-000000000099','40000000-0000-0000-0000-000000000099','Instagram','Reel',
  'Approved for Publishing','Approved','Rendered','Ready to Schedule',true,true,'old-job',
  '{"Composition_ID":"ChicagoShiningPhotoSequence","Studio_Output_Directives_JSON":"{}","Final_File_ID":"oldDriveFileID123","SM_Creative_QA_Hold_2593":{"status":"failed","render_job_id":"old-job"},"SM_Factory_Supabase_Approval_Receipt":{"approved_at":"2026-11-23"}}',
  now(),'https://drive.google.com/file/d/oldDriveFileID123/view','https://media.chicagoshining.com/studio/previews/old.mp4',NULL,'studio-original.mp4',900,
  clips,selection,payload,'Uploaded','No','No','quality_assurance_2593','failed audio','2026-12-23T00:00:00Z');
 SELECT to_jsonb(o) INTO old FROM public.platform_outputs o WHERE id=target;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY id) INTO other_rows FROM public.platform_outputs o WHERE id<>target;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY id) INTO parents FROM public.production_requests p;
 mix:='{"music":0.5,"ducked":0.1,"voice":1,"ducking":true,"fade":6}';
 payload:=payload||jsonb_build_object('filename','studio-original-correction-'||rev::text||'.mp4','music',jsonb_build_object('url','https://drive.google.com/uc?export=download&id=musicDriveID123','volume',0.5,'startFromSeconds',0,'duckingEnabled',true,'duckingMultiplier',0.2,'duckFadeFrames',6),
 'voiceover',jsonb_build_object('url','https://drive.google.com/uc?export=download&id=voiceDriveID123','volume',1),'voiceoverUrl','https://drive.google.com/uc?export=download&id=voiceDriveID123');
 payload:=jsonb_set(payload,'{clips,0}',clips->0||jsonb_build_object('url','https://drive.google.com/uc?export=download&id=sourceMasterID123','src','https://drive.google.com/uc?export=download&id=sourceMasterID123','googleDriveFileId','sourceMasterID123'));
 plan:=jsonb_build_object('revision_id',rev,'output_record_id','recOOOOOOOOOOOOOO','expected_job_id','old-job','reason','correct audio and mark','actor','operator','profile','recPPPPPPPPPPPPPP','mix',mix,'payload',payload,
  'required_audio','{"music":true,"voiceover":true}'::jsonb,'evidence',jsonb_build_object('music',jsonb_build_object('asset_id','50000000-0000-0000-0000-000000000001','drive_id','musicDriveID123','sha256',repeat('a',64),'rights','Licensed'),
  'voiceover',jsonb_build_object('content_id','10000000-0000-0000-0000-000000000099','drive_id','voiceDriveID123','duration_seconds',8,'normalization','Normalized'),
  'sources','[{"clip_id":"studio-source-1","asset_id":"50000000-0000-0000-0000-000000000002","asset_record_id":"recAAAAAAAAAAAAAA","previous_drive_id":"variantDriveID123","master_drive_id":"sourceMasterID123"}]'::jsonb));
 res:=public.studio_2593_accept_corrective_remix(old||'{"output_status":"Published"}',rev,'operator',plan);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale snapshot accepted'; END IF;
 res:=public.studio_2593_accept_corrective_remix(old,rev,'operator',jsonb_set(plan,'{payload,clips,0,caption}','"tampered"'));
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unrelated creative mutation accepted'; END IF;
 UPDATE public.media_assets SET metadata=metadata||'{"rights_status":"Unknown"}' WHERE asset_role='Music';
 res:=public.studio_2593_accept_corrective_remix(old,rev,'operator',plan);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified rights accepted'; END IF;
 UPDATE public.media_assets SET metadata=metadata||'{"rights_status":"Licensed"}' WHERE asset_role='Music';
 res:=public.studio_2593_accept_corrective_remix(old,rev,'operator',plan);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unlocked timeline accepted'; END IF;
 BEGIN
  res:=public.studio_2593_accept_corrective_remix(old,rev,'operator',jsonb_set(plan,'{payload}',payload||'{"timingMode":"authoritative","durationIsExplicit":true}'::jsonb));
  IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'locked timeline rejected: %',res; END IF;
  RAISE EXCEPTION 'rollback_locked_fixture';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'rollback_locked_fixture' THEN RAISE; END IF; END;
 res:=public.studio_2593_test_legacy_accept(old,rev,'operator',plan);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'legacy fixture not admitted: %',res; END IF;
 SELECT to_jsonb(o) INTO row_now FROM public.platform_outputs o WHERE id=target;
 SELECT to_jsonb(r) INTO receipt FROM public.factory_scoped_mix_4324 r WHERE revision_id=rev;
 IF receipt->'mix'->'corrective'->'previous' IS DISTINCT FROM old
 OR row_now->>'do_not_publish' IS DISTINCT FROM 'true' OR row_now->>'auto_publish_enabled' IS DISTINCT FROM 'false'
 OR row_now->>'studio_scheduled_at' IS NOT NULL OR row_now->'error_messages' ? 'SM_Factory_Supabase_Approval_Receipt'
 OR row_now->>'render_status' IS DISTINCT FROM 'Ready for Render' OR row_now->>'remotion_job_id' IS NOT NULL
 OR row_now->>'studio_effective_voiceover_mode' IS DISTINCT FROM 'Yes'
 THEN RAISE EXCEPTION 'history and publication fence not preserved'; END IF;
 res:=public.studio_2593_accept_corrective_remix(old,rev,'operator',plan);
 IF res->>'already_accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'lost admission acknowledgement not recovered'; END IF;
 BEGIN
  PERFORM public.studio_4324_scoped_mix_launch(rev,row_now,'claim',payload||'{"fps":25}',NULL,NULL,NULL);
  RAISE EXCEPTION 'tampered launch accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'corrective revision is immutable%' THEN RAISE; END IF; END;
 res:=public.studio_4324_scoped_mix_launch(rev,row_now,'claim',payload,NULL,NULL,NULL);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'keyed claim failed: %',res; END IF;
 SELECT to_jsonb(o) INTO row_now FROM public.platform_outputs o WHERE id=target;
 res:=public.studio_4324_scoped_mix_launch(rev,row_now,'attach',payload,j,'http://127.0.0.1:3333/status/'||j,'http://127.0.0.1:3333/out/managed-v1-'||j||'-'||repeat('c',32)||'.mp4');
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'keyed attach failed: %',res; END IF;
 IF (SELECT remotion_props_text FROM public.platform_outputs WHERE id=target) IS DISTINCT FROM payload::text THEN RAISE EXCEPTION 'generated render props did not follow attached payload'; END IF;
 -- Simulate real duration-integrity rejection; not a new QA acceptance.
 UPDATE public.platform_outputs SET render_status='Blocked',
 error_messages=error_messages||jsonb_build_object('Remotion_Error_Message','Studio encoded media integrity guard: encoded duration 7s differs from planned 30s','Final_File_Error_Message','Studio encoded media integrity guard: encoded duration 7s differs from planned 30s') WHERE id=target;
 SELECT to_jsonb(o) INTO row_now FROM public.platform_outputs o WHERE id=target;
 SELECT to_jsonb(r) INTO receipt FROM public.factory_scoped_mix_4324 r WHERE revision_id=rev;
 res:=public.studio_2593_retry_corrective_duration(row_now||'{"do_not_publish":false}',rev,rev2);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale retry accepted'; END IF;
 res:=public.studio_2593_retry_corrective_duration(row_now,rev,rev2);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'duration recovery failed: %',res; END IF;
 res:=public.studio_2593_retry_corrective_duration(row_now,rev,rev2);
 IF res->>'already_accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'retry lost acknowledgement'; END IF;
 IF (SELECT to_jsonb(r)-ARRAY['state','last_checked_at'] FROM public.factory_scoped_mix_4324 r WHERE revision_id=rev) IS DISTINCT FROM receipt-ARRAY['state','last_checked_at']
 OR (SELECT state FROM public.factory_scoped_mix_4324 WHERE revision_id=rev) IS DISTINCT FROM 'superseded'
 THEN RAISE EXCEPTION 'failed receipt was not preserved'; END IF;
 rev:=rev2;
 j:='job-20261211123456-cccccccc-dddddddddddddddddddddddddddddddd';
 payload:=payload||'{"timingMode":"authoritative","durationIsExplicit":true}'::jsonb;
 SELECT to_jsonb(o) INTO row_now FROM public.platform_outputs o WHERE id=target;
 IF row_now->>'render_status' IS DISTINCT FROM 'Ready for Render' OR row_now->>'do_not_publish' IS DISTINCT FROM 'true' OR row_now->>'remotion_job_id' IS NOT NULL THEN RAISE EXCEPTION 'retry hold lost'; END IF;
 res:=public.studio_4324_scoped_mix_launch(rev,row_now,'claim',payload,NULL,NULL,NULL);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'retry claim failed: %',res; END IF;
 SELECT to_jsonb(o) INTO row_now FROM public.platform_outputs o WHERE id=target;
 res:=public.studio_4324_scoped_mix_launch(rev,row_now,'attach',payload,j,'http://127.0.0.1:3333/status/'||j,'http://127.0.0.1:3333/out/managed-v1-'||j||'-'||repeat('c',32)||'.mp4');
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'retry attach failed: %',res; END IF;
 UPDATE public.platform_outputs SET final_file_storage_status='Uploading' WHERE id=target;
 SELECT to_jsonb(o) INTO row_now FROM public.platform_outputs o WHERE id=target;
 res:=public.studio_2593_reserve_corrective_artifact(rev,row_now,'newDriveFileID123',jsonb_build_object('job_id',j,'folder_id','testFolderID123','filename',payload->>'filename','sha256',repeat('d',64),'size_bytes',2000));
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'artifact reservation failed: %',res; END IF;
 res:=public.studio_2593_reserve_corrective_artifact(rev,row_now,NULL,jsonb_build_object('job_id',j,'folder_id','testFolderID123','filename',payload->>'filename','sha256',repeat('d',64),'size_bytes',2000));
 IF res->'reservation'->>'drive_id' IS DISTINCT FROM 'newDriveFileID123' THEN RAISE EXCEPTION 'reservation replay changed Drive ID'; END IF;
 BEGIN
  UPDATE public.factory_scoped_mix_4324 SET state='completed' WHERE revision_id=rev;
  RAISE EXCEPTION 'technical-only completion accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'corrective revision is immutable%' THEN RAISE; END IF; END;
 key:='studio/previews/recOOOOOOOOOOOOOO/jobs/'||j||'.mp4';
 proof:=jsonb_build_object('version',1,'job_id',j,'sha256',repeat('d',64),'size_bytes',2000,'drive_file_id','newDriveFileID123','preview_url','https://media.chicagoshining.com/'||key,
 'renderer_terminal_proof',jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',rev,'job_id',j,'status','completed','artifact',jsonb_build_object('sha256',repeat('d',64),'size_bytes',2000)),
 'r2_preview_proof',jsonb_build_object('schema','studio.r2-render-preview.1','key',key,'sha256',repeat('d',64),'size_bytes',2000),
 'contract',jsonb_build_object('frames',900,'fps',30.0::numeric,'width',1080,'height',1920,'required_audio',jsonb_build_object('music',true,'voiceover',true)),
 'encoded',jsonb_build_object('duration_seconds',30,'encoded_frames',900,'width',1080,'height',1920,'audio_streams',1,'peak_db',-4,'mean_db',-20));
 UPDATE public.platform_outputs SET render_status='Rendered',output_status='Ready for Review',review_status='Review Sent',final_file_storage_status='Uploaded',
 final_file_url='https://drive.google.com/file/d/newDriveFileID123/view',studio_preview_url='https://media.chicagoshining.com/'||key,
 error_messages=error_messages||jsonb_build_object('Final_File_ID','newDriveFileID123','Studio_Media_Contract_Receipt_JSON',proof,'Studio_Preview_R2_Key',key,'Studio_Preview_Updated_At',clock_timestamp())
 WHERE id=target;
 SELECT to_jsonb(o) INTO row_now FROM public.platform_outputs o WHERE id=target;
 SELECT to_jsonb(r) INTO receipt FROM public.factory_scoped_mix_4324 r WHERE revision_id=rev;
 IF NOT public.studio_2593_corrective_render_proof(row_now,receipt) THEN RAISE EXCEPTION 'equivalent numeric FPS rejected'; END IF;
 IF public.studio_2593_corrective_render_proof(jsonb_set(row_now,'{error_messages,Studio_Media_Contract_Receipt_JSON,contract,fps}','29.97'::jsonb),receipt) THEN RAISE EXCEPTION 'different numeric FPS accepted'; END IF;
 IF public.studio_2593_corrective_render_proof(jsonb_set(row_now,'{error_messages,Studio_Media_Contract_Receipt_JSON,contract,fps}','"30"'::jsonb),receipt) THEN RAISE EXCEPTION 'non-numeric FPS accepted'; END IF;
 res:=public.studio_2593_complete_corrective_qa(row_now,rev);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'QA completion without observations'; END IF;
 tech:=jsonb_build_object('schema','studio.corrective-technical-qa.1','actor','service:studio-quality-agent','github_run_id','12345','github_sha',repeat('a',40),
 'revision_id',rev,'job_id',j,'sha256',repeat('d',64),'size_bytes',2000,'creative_approval',false,'publishing_authorized',false,
 'decode_ok',true,'width',1080,'height',1920,'audio_streams',1,'integrated_lufs',-17.5,'true_peak_db',-2,'duration_seconds',30);
 res:=public.studio_2593_record_technical_qa(row_now,rev,tech||'{"integrated_lufs":-90}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'silent media accepted'; END IF;
 res:=public.studio_2593_record_technical_qa(row_now,rev,tech||jsonb_build_object('sha256',repeat('b',64)));
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'wrong byte identity accepted'; END IF;
 res:=public.studio_2593_record_technical_qa(row_now,rev,tech);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'exact technical evidence rejected: %',res; END IF;
 res:=public.studio_2593_complete_corrective_qa(row_now,rev);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'technical-only hold release'; END IF;
 visual:=jsonb_build_object('schema','studio.corrective-creative-observation.1','actor','service:studio-quality-agent','github_run_id','12346','github_sha',repeat('b',40),
 'revision_id',rev,'job_id',j,'sha256',repeat('d',64),'technical_run_id','12345','assessment_method','reviewed_actual_audio_visual_inspection',
 'audio_verified',true,'visual_verified',true,'source_order_verified',true,'watermark_verified',true,'publishing_authorized',false,
 'audio_notes','Synthetic test fixture: narration and music inspected.','visual_notes','Synthetic test fixture: source order and watermark inspected.',
 'evidence_reference','https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/12345');
 res:=public.studio_2593_record_creative_qa(row_now,rev,visual||'{"github_run_id":"12345"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'same-run creative attestation accepted'; END IF;
 res:=public.studio_2593_record_creative_qa(row_now,rev,visual||'{"watermark_verified":false}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'failed watermark accepted'; END IF;
 res:=public.studio_2593_record_creative_qa(row_now,rev,visual);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'reviewed creative evidence rejected: %',res; END IF;
 res:=public.studio_2593_complete_corrective_qa(row_now,rev);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'exact independent QA completion rejected: %',res; END IF;
 SELECT to_jsonb(o) INTO row_now FROM public.platform_outputs o WHERE id=target;
 IF row_now->>'do_not_publish' IS DISTINCT FROM 'false' OR row_now->>'auto_publish_enabled' IS DISTINCT FROM 'false'
 OR row_now->>'publish_status' IS DISTINCT FROM 'Not Ready' OR row_now->>'review_status' IS DISTINCT FROM 'Review Sent'
 OR row_now->>'studio_scheduled_at' IS NOT NULL OR row_now->>'production_approved_at' IS NOT NULL
 OR row_now->'error_messages' ? 'SM_Factory_Supabase_Approval_Receipt' OR row_now->'error_messages' ? 'SM_Creative_QA_Hold'
 OR row_now->'error_messages' ? 'SM_Creative_QA_Hold_2593'
 OR row_now->'error_messages'->'SM_Corrective_QA_Receipt_2593'->>'sha256' IS DISTINCT FROM repeat('d',64)
 THEN RAISE EXCEPTION 'QA return improperly approved or scheduled'; END IF;
 BEGIN
  UPDATE public.platform_outputs SET error_messages=error_messages-'SM_Corrective_QA_Receipt_2593' WHERE id=target;
  RAISE EXCEPTION 'completed corrective history erased';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'completed corrective QA history%' THEN RAISE; END IF; END;
 IF (SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM public.platform_outputs o WHERE id<>target) IS DISTINCT FROM other_rows
 OR (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.production_requests p) IS DISTINCT FROM parents THEN RAISE EXCEPTION 'sibling or parent changed'; END IF;
 RAISE NOTICE 'Historical correction, frozen claim, reserved artifact, independent technical and creative QA, fresh review and sibling isolation verified';
END $test$;
