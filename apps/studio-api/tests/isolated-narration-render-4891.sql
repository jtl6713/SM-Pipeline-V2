-- Disposable PostgreSQL after admission/audio/held-caption tests.
\set ON_ERROR_STOP on
ALTER TABLE public.platform_outputs ADD COLUMN output_filename text, ADD COLUMN render_total_frames int, ADD COLUMN studio_output_type text, ADD COLUMN studio_effective_background_music_mode text;
\ir ../../../repair/sql/issue4891-isolated-render-candidate.sql
DO $test$
DECLARE o public.platform_outputs%ROWTYPE; rev uuid:='cccccccc-cccc-4ccc-8ccc-ccccccccccca'; claim uuid:='dddddddd-dddd-4ddd-8ddd-ddddddddddd9';
 profile uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; content uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 target uuid:='60000000-0000-4000-8000-000000000001';
 stamp timestamptz:='2026-12-17T23:52:19.525123Z'; intent jsonb:='{"caption":"Koreatown after dark, Los Angeles","hashtags":"#LosAngeles","narration":"New exact LA narration."}';
 script text:=encode(sha256(convert_to(intent->>'narration','UTF8')),'hex');
 proof jsonb; res jsonb; before_row jsonb; before_siblings jsonb; before_parents jsonb; props jsonb; bind jsonb; reservation jsonb; artifact jsonb; technical jsonb; creative jsonb;
 job text:='job-20261219000000-aabbccdd-1234567890abcdef1234567890abcdef';
 file text:='managed-v1-job-20261219000000-aabbccdd-1234567890abcdef1234567890abcdef-1234567890abcdef1234567890abcdef.mp4';
BEGIN
 IF has_table_privilege('service_role','public.factory_narration_render_4891','INSERT')
 OR has_table_privilege('service_role','public.factory_narration_render_4891','UPDATE')
 OR has_function_privilege('anon','public.studio_4891_advance_render(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unsafe render journal ACL'; END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE output_number=13188;
 o.id:=target; o.output_number:=13200; o.airtable_record_id:='recR1111111111111';
 o.output_status:='Ready for Review'; o.review_status:='Review Sent'; o.do_not_publish:=false;
 o.output_caption:='Chicago old'; o.output_hashtags:='#Chicago'; o.error_messages:='{"unrelated":"keep"}'; o.updated_at:=stamp;
 o.output_filename:='studio-test-instagram-story.mp4'; o.render_total_frames:=300; o.studio_output_type:='Story'; o.studio_effective_background_music_mode:='Yes';
 o.render_clip_list:='[{"url":"https://example.test/owned.jpg","durationFrames":300}]';
 o.remotion_props:=jsonb_build_object('compositionId','ChicagoShiningPhotoSequence','filename',o.output_filename,'clips',o.render_clip_list,
 'expectedClipCount',1,'width',1080,'height',1920,'durationIsExplicit',true,'spokenCaptionsEnabled',false,'durationInFrames',300,'fps',30,
 'voiceover',jsonb_build_object('url','https://example.test/chicago.mp3','volume',1),'voiceoverUrl','https://example.test/chicago.mp3','voiceoverText','Chicago old',
 'music',jsonb_build_object('url','https://example.test/music.mp3','volume',0.15),'coverUrl','https://example.test/cover.png','watermarkUrl','https://example.test/watermark.png');
 INSERT INTO public.platform_outputs SELECT (o).*;
 BEGIN
  res:=public.studio_4891_stage_exact_group(jsonb_build_array(jsonb_build_object('record_id',o.airtable_record_id,'revision_id',rev,'expected_updated_at',stamp,'intent',intent)),'protected-runner:4891');
  RAISE EXCEPTION 'missing source review accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='missing source review accepted' THEN RAISE; END IF;
 END;
 IF (SELECT do_not_publish FROM public.platform_outputs WHERE id=target) IS DISTINCT FROM false THEN RAISE EXCEPTION 'unreviewed stage mutated row'; END IF;
 INSERT INTO public.factory_narration_source_review_4891(review_receipt_id,output_id,source_sha256,profile_id,content_item_id,market_name,intent,evidence_sha256,max_audio_seconds,reviewed_by,reviewed_at,render_props_sha256)
 VALUES('review_render_bridge',target,public.studio_4891_source_digest(target),profile,content,'Los Angeles',intent,repeat('e',64),10,'fixture_owner',clock_timestamp(),public.studio_4891_props_digest(o.remotion_props));
 res:=public.studio_4891_stage_exact_group(jsonb_build_array(jsonb_build_object('record_id',o.airtable_record_id,'revision_id',rev,'expected_updated_at',stamp,'intent',intent)),'protected-runner:4891');
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'protected group stage refused %',res; END IF;
 proof:=public.studio_4891_source_proofs(ARRAY[rev]);
 SET LOCAL ROLE service_role;
 res:=public.studio_4891_reserve_audio(claim,ARRAY[rev],'canonical_voice_01',script,proof);
 IF res->>'new_paid_reservation' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'audio reserve refused %',res; END IF;
 res:=public.studio_4891_bind_render(rev,claim,o.airtable_record_id);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'uncommitted audio accepted'; END IF;
 res:=public.studio_4891_advance_audio(claim,ARRAY[rev],'provider_received',jsonb_build_object('provider','elevenlabs','requested_voice_id','canonical_voice_01','request_id','request_render_9','history_item_id','history_render_9','audio_sha256',repeat('a',64)));
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'provider receipt refused %',res; END IF;
 res:=public.studio_4891_advance_audio(claim,ARRAY[rev],'upload_reserved',jsonb_build_object('file_id','audio_render_bridge_9','history_sha256',repeat('a',64),'audio_sha256',repeat('b',64),'duration_seconds',5.5,'bytes',100,'normalizer_policy','eleven_multilingual_v2/mp3_44100_128/speed1/-16lufs/-1.5dbtp/lra7/v1'));
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'upload refused %',res; END IF;
 res:=public.studio_4891_advance_audio(claim,ARRAY[rev],'committed',jsonb_build_object('file_id','audio_render_bridge_9','audio_sha256',repeat('b',64),'drive_verified',true,'permission_verified',true));
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'audio commit refused %',res; END IF;
 RESET ROLE;
 -- Deliberately invalidate the separate trusted full-props hash.
 UPDATE public.factory_narration_source_review_4891 SET render_props_sha256=repeat('a',64) WHERE review_receipt_id='review_render_bridge';
 SET LOCAL ROLE service_role;
 res:=public.studio_4891_bind_render(rev,claim,o.airtable_record_id);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale reviewed props accepted'; END IF;
 RESET ROLE;
 UPDATE public.factory_narration_source_review_4891 SET render_props_sha256=public.studio_4891_props_digest(o.remotion_props) WHERE review_receipt_id='review_render_bridge';
 SELECT to_jsonb(p) INTO before_row FROM public.platform_outputs p WHERE id=target;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY id) INTO before_siblings FROM public.platform_outputs p WHERE id<>target;
 SELECT jsonb_agg(to_jsonb(c)) INTO before_parents FROM public.content_items c;
 SET LOCAL ROLE service_role;
 res:=public.studio_4891_bind_render(rev,claim,o.airtable_record_id);
 IF res->>'accepted' IS DISTINCT FROM 'true' OR res->'payload'->>'voiceoverText' IS DISTINCT FROM intent->>'narration'
 OR res->'payload'->'voiceover'->>'url' IS DISTINCT FROM 'https://drive.google.com/uc?export=download&id=audio_render_bridge_9'
 OR res->'payload'->'clips' IS DISTINCT FROM o.render_clip_list OR res->'payload'->'music' IS DISTINCT FROM o.remotion_props->'music'
 OR res->'payload'->'watermarkUrl' IS DISTINCT FROM o.remotion_props->'watermarkUrl' OR res->'payload'->'durationInFrames' IS DISTINCT FROM '300'::jsonb
 THEN RAISE EXCEPTION 'isolated bind failed %',res; END IF;
 props:=res->'payload';
 res:=public.studio_4891_bind_render(rev,claim,o.airtable_record_id);
 IF res->'payload' IS DISTINCT FROM props THEN RAISE EXCEPTION 'lost bind ack changed payload'; END IF;
 bind:=jsonb_build_object('claim_id',rev,'job_id',job,'filename',file,'status_url','http://127.0.0.1:3333/status/'||job,'render_url','http://127.0.0.1:3333/out/'||file);
 res:=public.studio_4891_advance_render(rev,'attached',bind||'{"status_url":"https://evil.test"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'arbitrary renderer accepted'; END IF;
 res:=public.studio_4891_advance_render(rev,'attached',bind);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'attach refused %',res; END IF;
 reservation:=jsonb_build_object('drive_id','corrected_video_123','folder_id','fixture_folder_123','filename',props->>'filename','sha256',repeat('c',64),'size_bytes',12345);
 res:=public.studio_4891_advance_render(rev,'artifact_reserved',reservation);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'artifact reserve refused %',res; END IF;
 res:=public.studio_4891_advance_render(rev,'artifact_reserved',reservation||'{"drive_id":"different_drive_123"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'changed reserved ID accepted'; END IF;
 artifact:=jsonb_build_object('drive_id','corrected_video_123','drive_verified',true,
 'terminal',jsonb_build_object('schema','studio.selected-photo-terminal.1','ok',true,'status','completed','claim_id',rev,'job_id',job,'filename',file,
 'artifact',jsonb_build_object('sha256',repeat('c',64),'size_bytes',12345)),
 'r2',jsonb_build_object('schema','studio.r2-render-preview.1','key','studio/previews/'||o.airtable_record_id||'/jobs/'||job||'.mp4','sha256',repeat('c',64),'size_bytes',12345),
 'media_proof',jsonb_build_object('version',1,'job_id',job,'sha256',repeat('c',64),'size_bytes',12345,'contract',public.studio_4891_render_receipt(rev)->'media_contract',
 'encoded',jsonb_build_object('duration_seconds',10,'encoded_frames',300,'width',1080,'height',1920,'audio_streams',1,'peak_db',-5,'mean_db',-20)));
 res:=public.studio_4891_advance_render(rev,'awaiting_qa',artifact||'{"drive_verified":false}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified media accepted'; END IF;
 res:=public.studio_4891_advance_render(rev,'awaiting_qa',artifact);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'artifact proof refused %',res; END IF;
 res:=public.studio_4891_complete_render(rev);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'final before QA accepted'; END IF;
 technical:=jsonb_build_object('actor','service:studio-quality-agent','github_run_id','123','github_sha',repeat('d',40),'revision_id',rev,'job_id',job,'sha256',repeat('c',64),'publishing_authorized',false,
 'decode_ok',true,'audio_streams',1,'width',1080,'height',1920,'size_bytes',12345,'duration_seconds',10,'integrated_lufs',-16,'true_peak_db',-1);
 res:=public.studio_4891_advance_render(rev,'technical_verified',technical||'{"duration_seconds":9}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'incorrect duration QA accepted'; END IF;
 res:=public.studio_4891_advance_render(rev,'technical_verified',technical);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'technical refused %',res; END IF;
 creative:=jsonb_build_object('actor','service:studio-quality-agent','github_run_id','456','github_sha',repeat('e',40),'revision_id',rev,'job_id',job,'sha256',repeat('c',64),'publishing_authorized',false,
 'technical_run_id','123','intent_sha256',jsonb_build_object('caption',encode(sha256(convert_to(intent->>'caption','UTF8')),'hex'),'hashtags',encode(sha256(convert_to(intent->>'hashtags','UTF8')),'hex'),'narration',script),'assessment_method','reviewed_actual_audio_visual_and_copy_inspection','audio_verified',true,'visual_verified',true,'source_order_verified',true,'watermark_verified',true,'caption_verified',true,'location_verified',true,
 'audio_notes','Exact new narration audible and aligned.','visual_notes','Exact ordered LA visuals and mark seen.','caption_notes','Exact output caption and tags match Los Angeles.','evidence_reference','https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/123');
 res:=public.studio_4891_advance_render(rev,'creative_verified',creative||'{"github_run_id":"123"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'same-run creative QA accepted'; END IF;
 res:=public.studio_4891_advance_render(rev,'creative_verified',creative||'{"caption_verified":false}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified caption approved'; END IF;
 res:=public.studio_4891_advance_render(rev,'creative_verified',creative);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'creative refused %',res; END IF;
 IF before_row IS DISTINCT FROM (SELECT to_jsonb(p) FROM public.platform_outputs p WHERE id=target) THEN RAISE EXCEPTION 'original row mutated early'; END IF;
 res:=public.studio_4891_complete_render(rev);
 IF res->>'accepted' IS DISTINCT FROM 'true' OR res->>'publishing_authorized' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'final rejected %',res; END IF;
 res:=public.studio_4891_render_receipt(rev);
 IF res->>'verified' IS DISTINCT FROM 'true' OR res->>'state' IS DISTINCT FROM 'completed' THEN RAISE EXCEPTION 'final readback rejected %',res; END IF;
 res:=public.studio_4891_complete_render(rev);
 IF res->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'final replay rejected'; END IF;
 RESET ROLE;
 IF (SELECT output_caption FROM public.platform_outputs WHERE id=target) IS DISTINCT FROM intent->>'caption'
 OR (SELECT do_not_publish FROM public.platform_outputs WHERE id=target) IS DISTINCT FROM true
 OR (SELECT publish_hold_reason FROM public.platform_outputs WHERE id=target) IS DISTINCT FROM o.publish_hold_reason
 OR (SELECT thumbnail_url FROM public.platform_outputs WHERE id=target) IS DISTINCT FROM o.thumbnail_url
 OR before_siblings IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.platform_outputs p WHERE id<>target)
 OR before_parents IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(c)) FROM public.content_items c)
 THEN RAISE EXCEPTION 'finalization modified protected scope'; END IF;
END $test$;
