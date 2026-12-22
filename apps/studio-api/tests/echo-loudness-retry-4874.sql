\set ON_ERROR_STOP on
\ir echo-corrective-admission-4874.sql
ALTER TABLE public.media_assets ADD COLUMN id uuid;
ALTER TABLE public.factory_scoped_mix_4324 ADD COLUMN payload jsonb, ADD COLUMN job_id text, ADD COLUMN status_url text,
 ADD COLUMN source_snapshot jsonb, ADD COLUMN artifact_reservation jsonb, ADD COLUMN corrective_technical_qa jsonb,
 ADD COLUMN corrective_creative_qa jsonb, ADD COLUMN last_checked_at timestamptz;
INSERT INTO public.media_assets(id,airtable_record_id,google_drive_file_id,asset_name,active,do_not_use,asset_status,asset_role,metadata)
 VALUES('23b539bd-bd05-4a5d-a58e-e6998d8fbe01','recGi7dAEYQpjJE1Y','1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI','Calm Down.mp3',true,false,'Available','Music',
 '{"rights_status":"Owned","music_duration_probe_v1":{"drive_file_id":"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI","sha256":"6f7ec975072e0f7e8ab0b1714b831fa045a9f62f2f7c6802509eff691b66697c","duration_seconds":216.084898}}');
-- Synthetic isolated artifact proof exercising the real proof predicate; no production connection.
DO $fixture$
DECLARE s jsonb; r public.factory_scoped_mix_4324%ROWTYPE; o public.platform_outputs%ROWTYPE; a jsonb; p jsonb; k text; d text; u text;
BEGIN
 FOR s IN SELECT value FROM jsonb_array_elements($scope$[{"number":10794,"id":"33ce74ab-09db-4573-92d2-cd4431f78ec9","record":"recgUcGLy1Ep3CpGH","prior_revision":"7bd6285a-84dd-4e8d-a67e-72eace5596a5","next_revision":"294ac7ed-0323-49bf-9c83-eda5db5d0794","job":"job-20261222160750-6aea06bd-9a904add163bab5f83996002a0dc39e9","sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a","bytes":11115486,"frames":1072,"failed_run":"51108162260","lufs":-29.38},{"number":10806,"id":"acf515c9-c4ef-4ca8-b544-70133b157ab3","record":"recsnaD0cpxlyGMZS","prior_revision":"53f388ab-d6e5-4d24-bc5a-7c518cfb5f31","next_revision":"e241b487-e420-4f90-9e29-7b54adcf0806","job":"job-20261222160845-d821116f-6468a76855e00c9c6903836768cd656a","sha":"8282efd125674838f27d1e5b6f9150f503e20459e50eab271801c4b8f140e228","bytes":14083504,"frames":300,"failed_run":"51108162260","lufs":-30.92},{"number":10807,"id":"9998766a-a01d-4bcf-92c4-6d45c31bf12a","record":"recT4GaFiBYbJHcyT","prior_revision":"30f12354-a3c6-4c74-a379-cad3cfa5b346","next_revision":"91da1ed2-2e27-45e9-9c97-52f497370807","job":"job-20261222160916-f11d5edf-726d8f0b7d7e4454f869ad5722894e26","sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a","bytes":11115486,"frames":1072,"failed_run":"51108162260","lufs":-29.38},{"number":10808,"id":"a7745eee-866d-47cc-9f28-1c65c9b1ad7d","record":"recijHHakl6aez5b6","prior_revision":"b30f3591-520a-43e3-83d2-3f7dfb88299b","next_revision":"bdb3f1b9-db23-47be-9a32-431c52200808","job":"job-20261222161010-fed1a433-a8e1964cafdf374f1b00dc7d7d0577e5","sha":"d509353657b7206d32306ed25e55e0010a8f69aaefc0d6086dce7a477b9ec321","bytes":10407821,"frames":300,"failed_run":"51108192738","lufs":-30.92}]$scope$::jsonb) LOOP
  SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=(s->>'prior_revision')::uuid;
  SELECT * INTO o FROM public.platform_outputs WHERE id=r.output_id;
  d:='fixtureDrive'||o.output_number::text;
  k:='studio/previews/'||o.airtable_record_id||'/jobs/'||(s->>'job')||'.mp4';u:='https://media.chicagoshining.com/'||k;
  a:=jsonb_build_object('sha256',s->>'sha','size_bytes',s->'bytes','job_id',s->>'job','filename',o.output_filename,'drive_id',d);
  p:=jsonb_build_object('version',1,'job_id',s->>'job','sha256',s->>'sha','size_bytes',s->'bytes','drive_file_id',d,'preview_url',u,
   'renderer_terminal_proof',jsonb_build_object('schema','studio.selected-photo-terminal.1','ok',true,'status','completed','claim_id',r.revision_id,'job_id',s->>'job','artifact',a),
   'r2_preview_proof',jsonb_build_object('schema','studio.r2-render-preview.1','key',k,'sha256',s->>'sha','size_bytes',s->'bytes'),
   'contract',jsonb_build_object('frames',s->'frames','fps',r.mix->'corrective'->'plan'->'payload'->'fps','required_audio',r.mix->'corrective'->'plan'->'required_audio'),
   'encoded',jsonb_build_object('width',1080,'height',1920,'audio_streams',1,'peak_db',-18.36,'mean_db',-31));
  UPDATE public.factory_scoped_mix_4324 SET state='attached',job_id=s->>'job',status_url='http://127.0.0.1:3333/status/'||(s->>'job'),
     payload=mix->'corrective'->'plan'->'payload',artifact_reservation=a WHERE revision_id=r.revision_id;
  UPDATE public.platform_outputs SET render_status='Rendered',output_status='Ready for Review',review_status='Review Sent',
   remotion_job_id=s->>'job',remotion_props=r.mix->'corrective'->'plan'->'payload',final_file_url='https://drive.google.com/file/d/'||d||'/view',studio_preview_url=u,
   final_file_storage_status='Uploaded',error_messages=error_messages||jsonb_build_object('Studio_Scoped_Mix_4324',
    (error_messages->'Studio_Scoped_Mix_4324')||jsonb_build_object('state','attached','job_id',s->>'job'),
    'Final_File_ID',d,'Studio_Preview_R2_Key',k,'Studio_Preview_Updated_At',clock_timestamp(),'Studio_Media_Contract_Receipt_JSON',p) WHERE id=o.id;
 END LOOP;
END $fixture$;
CREATE OR REPLACE FUNCTION public.studio_2593_corrective_render_proof(p_row jsonb,p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $proof$
DECLARE b jsonb:=p_row->'error_messages'; m jsonb:=b->'Studio_Scoped_Mix_4324'; p jsonb; a jsonb:=p_receipt->'artifact_reservation'; k text;
BEGIN
 IF jsonb_typeof(b->'Studio_Media_Contract_Receipt_JSON')='object' THEN p:=b->'Studio_Media_Contract_Receipt_JSON';
 ELSE p:=(b->>'Studio_Media_Contract_Receipt_JSON')::jsonb; END IF;
 k:='studio/previews/'||(p_row->>'airtable_record_id')||'/jobs/'||(p_row->>'remotion_job_id')||'.mp4';
 RETURN coalesce(
   p_receipt->'mix' ? 'corrective' AND p_receipt->>'state'='attached'
   AND p_receipt->>'output_id'=p_row->>'id' AND p_receipt->>'output_record_id'=p_row->>'airtable_record_id'
   AND m->>'corrective'='true' AND m->>'state'='attached' AND m->>'revision_id'=p_receipt->>'revision_id'
   AND m->>'job_id'=p_row->>'remotion_job_id' AND p_receipt->>'job_id'=p_row->>'remotion_job_id'
   AND p_receipt->>'previous_job'<>p_row->>'remotion_job_id'
   AND p_row->>'render_status'='Rendered' AND p_row->>'output_status'='Ready for Review'
   AND p_row->>'do_not_publish'='true' AND p_row->>'auto_publish_enabled'='false'
   AND p_row->>'publish_hold_source'='factory-scoped-mix-4324' AND p_row->>'publish_status'='Not Ready'
   AND p_row->>'studio_scheduled_at' IS NULL AND p_row->>'scheduled_post_date' IS NULL AND p_row->>'youtube_scheduled_publish_at' IS NULL
   AND p_row->>'published_at' IS NULL AND coalesce(p_row->>'platform_post_url','')=''
   AND p_row->>'production_approved_at' IS NULL AND NOT(b ? 'SM_Factory_Supabase_Approval_Receipt')
   AND p_row->'selected_assets'=p_receipt->'mix'->'corrective'->'selected_assets'
   AND p_row->'remotion_props'=p_receipt->'payload' AND p_receipt->'payload'=p_receipt->'mix'->'corrective'->'plan'->'payload'
   AND p->>'version'='1' AND p->>'job_id'=p_row->>'remotion_job_id' AND p->>'sha256' ~ '^[a-f0-9]{64}$'
   AND jsonb_typeof(p->'size_bytes')='number' AND (p->>'size_bytes')::numeric BETWEEN 1001 AND 33554432
   AND p->>'sha256'=a->>'sha256' AND p->>'size_bytes'=a->>'size_bytes' AND a->>'job_id'=p_row->>'remotion_job_id'
   AND a->>'filename'=p_row->>'output_filename' AND a->>'drive_id'=p->>'drive_file_id'
   AND p->>'drive_file_id'=b->>'Final_File_ID'
   AND p_row->>'final_file_url'='https://drive.google.com/file/d/'||(a->>'drive_id')||'/view'
   AND p_row->>'final_file_url'<>p_receipt->>'previous_final'
   AND p_row->>'studio_preview_url'<>p_receipt->>'previous_preview'
   AND p_row->>'studio_preview_url'='https://media.chicagoshining.com/'||k AND p->>'preview_url'=p_row->>'studio_preview_url'
   AND b->>'Studio_Preview_R2_Key'=k AND (b->>'Studio_Preview_Updated_At')::timestamptz >= (p_receipt->>'accepted_at')::timestamptz
   AND p->'renderer_terminal_proof'->>'schema'='studio.selected-photo-terminal.1'
   AND p->'renderer_terminal_proof'->>'ok'='true' AND p->'renderer_terminal_proof'->>'status'='completed'
   AND p->'renderer_terminal_proof'->>'claim_id'=p_receipt->>'revision_id' AND p->'renderer_terminal_proof'->>'job_id'=p_receipt->>'job_id'
   AND p->'renderer_terminal_proof'->'artifact'->>'sha256'=p->>'sha256'
   AND p->'renderer_terminal_proof'->'artifact'->>'size_bytes'=p->>'size_bytes'
   AND p->'r2_preview_proof'->>'schema'='studio.r2-render-preview.1' AND p->'r2_preview_proof'->>'key'=k
   AND p->'r2_preview_proof'->>'sha256'=p->>'sha256' AND p->'r2_preview_proof'->>'size_bytes'=p->>'size_bytes'
   AND p->'contract'->>'frames'=p_row->>'render_total_frames'
   -- JSONB numeric equality accepts equivalent 30.0 and 30, not a different frame rate.
   AND jsonb_typeof(p->'contract'->'fps')='number'
   AND jsonb_typeof(p_row->'remotion_props'->'fps')='number'
   AND p->'contract'->'fps'=p_row->'remotion_props'->'fps'
   AND p->'contract'->'required_audio'=p_receipt->'mix'->'corrective'->'plan'->'required_audio'
   AND p->'encoded'->>'width'='1080' AND p->'encoded'->>'height'='1920'
   AND p->'encoded'->>'audio_streams'='1' AND (p->'encoded'->>'peak_db')::numeric > -35
   AND (p->'encoded'->>'mean_db')::numeric > -50, false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END $proof$;
CREATE OR REPLACE FUNCTION public.guard_corrective_remix_receipt_2593() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $guard$
BEGIN
 IF NOT (OLD.mix ? 'corrective') THEN RETURN NEW; END IF;
 IF NEW.mix IS DISTINCT FROM OLD.mix OR NEW.actor IS DISTINCT FROM OLD.actor OR NEW.output_id IS DISTINCT FROM OLD.output_id
 OR NEW.output_record_id IS DISTINCT FROM OLD.output_record_id OR NEW.previous_job IS DISTINCT FROM OLD.previous_job
 OR NEW.previous_final IS DISTINCT FROM OLD.previous_final OR NEW.previous_preview IS DISTINCT FROM OLD.previous_preview
 OR (NEW.payload IS NOT NULL AND NEW.payload IS DISTINCT FROM OLD.mix->'corrective'->'plan'->'payload')
 OR (OLD.corrective_technical_qa IS NOT NULL AND NEW.corrective_technical_qa IS DISTINCT FROM OLD.corrective_technical_qa)
 OR (OLD.corrective_creative_qa IS NOT NULL AND NEW.corrective_creative_qa IS DISTINCT FROM OLD.corrective_creative_qa)
 OR (NEW.corrective_technical_qa IS DISTINCT FROM OLD.corrective_technical_qa AND current_setting('studio.corrective_technical_qa',true) IS DISTINCT FROM OLD.revision_id::text)
 OR (NEW.corrective_creative_qa IS DISTINCT FROM OLD.corrective_creative_qa AND current_setting('studio.corrective_creative_qa',true) IS DISTINCT FROM OLD.revision_id::text)
 OR (NEW.state='completed' AND (current_setting('studio.corrective_complete',true) IS DISTINCT FROM OLD.revision_id::text
     OR OLD.corrective_technical_qa IS NULL OR OLD.corrective_creative_qa IS NULL))
 THEN RAISE EXCEPTION 'corrective revision is immutable and awaits independent creative QA completion'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER guard_corrective_remix_receipt_2593 BEFORE UPDATE ON public.factory_scoped_mix_4324 FOR EACH ROW EXECUTE FUNCTION public.guard_corrective_remix_receipt_2593();
CREATE OR REPLACE FUNCTION public.guard_corrective_remix_output_2593()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF OLD.error_messages->'Studio_Scoped_Mix_4324'->>'corrective' IS DISTINCT FROM 'true' THEN RETURN NEW; END IF;
 IF current_setting('studio.corrective_complete',true)=OLD.error_messages->'Studio_Scoped_Mix_4324'->>'revision_id' THEN RETURN NEW; END IF;
 IF OLD.error_messages->'Studio_Scoped_Mix_4324'->>'state'='completed' THEN
   IF NEW.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM OLD.error_messages->'Studio_Scoped_Mix_4324'
    OR NEW.error_messages->'SM_Corrective_QA_Receipt_2593' IS DISTINCT FROM OLD.error_messages->'SM_Corrective_QA_Receipt_2593'
   THEN RAISE EXCEPTION 'completed corrective QA history cannot be erased'; END IF;
   RETURN NEW;
 END IF;
 IF NEW.selected_assets IS DISTINCT FROM OLD.selected_assets
 OR NEW.studio_effective_voiceover_mode IS DISTINCT FROM OLD.studio_effective_voiceover_mode
 OR NEW.studio_effective_background_music_mode IS DISTINCT FROM OLD.studio_effective_background_music_mode
 OR NEW.error_messages->'SM_Creative_QA_Hold' IS DISTINCT FROM OLD.error_messages->'SM_Creative_QA_Hold'
 OR NEW.error_messages->'SM_Creative_QA_Hold_2593' IS DISTINCT FROM OLD.error_messages->'SM_Creative_QA_Hold_2593'
 OR NEW.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR NEW.production_approved_at IS NOT NULL
 OR NEW.do_not_publish IS DISTINCT FROM true OR NEW.auto_publish_enabled IS TRUE
 OR NEW.scheduled_post_date IS NOT NULL OR NEW.studio_scheduled_at IS NOT NULL OR NEW.youtube_scheduled_publish_at IS NOT NULL
 THEN RAISE EXCEPTION 'corrective output requires independent creative QA; no authorization or source changes'; END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.guard_scoped_mix_4324()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE old_marker jsonb:=OLD.error_messages->'Studio_Scoped_Mix_4324';
 new_marker jsonb:=NEW.error_messages->'Studio_Scoped_Mix_4324'; proof jsonb; k text;
BEGIN
 IF old_marker IS NULL THEN RETURN NEW; END IF;
 IF current_setting('studio.scoped_mix_write',true)=old_marker->>'revision_id' THEN RETURN NEW; END IF;
 IF old_marker->>'state'='completed' THEN
  IF new_marker IS NULL THEN RAISE EXCEPTION 'scoped mix isolation receipt cannot be erased'; END IF;
  RETURN NEW;
 END IF;
 IF old_marker ? 'source_identity' AND (
  NEW.selected_assets IS DISTINCT FROM OLD.selected_assets
  OR NEW.error_messages ? 'Studio_Selected_Photo_Render_Claim'
  OR NEW.error_messages ? 'Studio_Selected_Photo_R5_Artifact_Reservation'
 ) THEN RAISE EXCEPTION 'scoped Story source identity cannot change'; END IF;
 IF new_marker IS DISTINCT FROM old_marker OR NEW.do_not_publish IS DISTINCT FROM true
 OR NEW.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324'
 OR NEW.publish_status IS DISTINCT FROM 'Not Ready' OR NEW.auto_publish_enabled IS TRUE
 OR NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.platform_post_url IS DISTINCT FROM OLD.platform_post_url
 OR NEW.scheduled_post_date IS DISTINCT FROM OLD.scheduled_post_date OR NEW.studio_scheduled_at IS DISTINCT FROM OLD.studio_scheduled_at
 OR NEW.youtube_scheduled_publish_at IS DISTINCT FROM OLD.youtube_scheduled_publish_at
 OR coalesce(NEW.review_status,'') IN ('Approved','Final Approved')
 OR NEW.output_status NOT IN ('In Production','Ready for Review','Failed','Changes Requested')
 OR NEW.remotion_job_id IS DISTINCT FROM OLD.remotion_job_id
 OR NEW.remotion_props IS DISTINCT FROM OLD.remotion_props OR NEW.output_filename IS DISTINCT FROM OLD.output_filename
 OR NEW.content_item_id IS DISTINCT FROM OLD.content_item_id OR NEW.content_profile_id IS DISTINCT FROM OLD.content_profile_id
 OR NEW.render_clip_list IS DISTINCT FROM OLD.render_clip_list OR NEW.render_total_frames IS DISTINCT FROM OLD.render_total_frames
 OR NEW.creative_render_manifest IS DISTINCT FROM OLD.creative_render_manifest
 THEN RAISE EXCEPTION 'scoped mix owns this pending output'; END IF;
 FOR k IN SELECT unnest(ARRAY['Voiceover_Volume','Voiceover_Render_Volume','Music_Volume','Music_Ducked_Volume','Music_Ducking_Enabled','Music_Duck_Fade_Frames','Review_Decision_At']) LOOP
  IF NEW.error_messages->k IS DISTINCT FROM OLD.error_messages->k THEN RAISE EXCEPTION 'scoped mix input changed'; END IF;
 END LOOP;
 IF NEW.render_status='Rendered' OR NEW.final_file_url IS NOT NULL OR NEW.studio_preview_url IS NOT NULL THEN
  IF jsonb_typeof(NEW.error_messages->'Studio_Media_Contract_Receipt_JSON')='object' THEN proof:=NEW.error_messages->'Studio_Media_Contract_Receipt_JSON';
  ELSE proof:=(NEW.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb; END IF;
  IF old_marker->>'state' IS DISTINCT FROM 'attached' OR proof->>'job_id' IS DISTINCT FROM old_marker->>'job_id'
   OR proof->>'preview_url' IS DISTINCT FROM NEW.studio_preview_url
   OR coalesce(proof->>'drive_file_id','')='' OR position('/'||(proof->>'drive_file_id')||'/' in coalesce(NEW.final_file_url,''))=0
   THEN RAISE EXCEPTION 'scoped mix stale renderer artifact'; END IF;
 END IF;
 RETURN NEW;
END $function$
;
CREATE TRIGGER zz_guard_corrective_remix_2593 BEFORE UPDATE ON public.platform_outputs FOR EACH ROW EXECUTE FUNCTION public.guard_corrective_remix_output_2593();
CREATE TRIGGER guard_scoped_mix_4324 BEFORE UPDATE ON public.platform_outputs FOR EACH ROW EXECUTE FUNCTION public.guard_scoped_mix_4324();
ALTER TABLE public.factory_scoped_mix_4324 ADD CONSTRAINT factory_corrective_superseded_2593_check CHECK (state <> 'superseded' OR (mix ? 'corrective' AND job_id IS NOT NULL AND artifact_reservation IS NULL AND corrective_technical_qa IS NULL AND corrective_creative_qa IS NULL));
ALTER TABLE public.factory_scoped_mix_4324 ADD CONSTRAINT factory_scoped_mix_4324_state_check CHECK (state IN ('accepted','claimed','attached','completed','needs_attention','superseded'));
\ir ../../../repair/sql/issue4874-echo-loudness-retry-candidate.sql
DO $old_constraint$
DECLARE expected jsonb; failed boolean:=false;
BEGIN
 SELECT jsonb_object_agg(output_number,updated_at) INTO expected FROM public.platform_outputs;
 BEGIN PERFORM public.studio_4874_retry_echo_loudness(expected);EXCEPTION WHEN check_violation THEN failed:=true;END;
 IF NOT failed OR (SELECT count(*) FROM public.factory_scoped_mix_4324 WHERE state='attached')<>4 OR (SELECT count(*) FROM public.factory_scoped_mix_4324)<>4 THEN RAISE EXCEPTION 'prior check did not reproduce atomic rollback'; END IF;
END $old_constraint$;
\ir ../../../repair/sql/issue4874-echo-loudness-retry-constraint-candidate.sql
DO $negative$
DECLARE failed boolean:=false;
BEGIN
 BEGIN UPDATE public.factory_scoped_mix_4324 SET state='superseded' WHERE revision_id='7bd6285a-84dd-4e8d-a67e-72eace5596a5'; EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'direct retained artifact supersede accepted'; END IF;
 failed:=false;
 BEGIN
 INSERT INTO public.factory_scoped_mix_4324(revision_id,output_id,output_record_id,actor,mix,state,previous_final,previous_preview,previous_job,accepted_at,job_id,artifact_reservation)
 SELECT '90000000-0000-4000-8000-000000000099',output_id,output_record_id,actor,mix,'superseded',previous_final,previous_preview,previous_job,accepted_at,job_id,artifact_reservation FROM public.factory_scoped_mix_4324 LIMIT 1;
 EXCEPTION WHEN check_violation THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'unrelated retained artifact supersede accepted'; END IF;
END $negative$;
DO $test$
DECLARE expected jsonb; result jsonb; failed boolean; before jsonb; olds jsonb;
BEGIN
 SELECT jsonb_object_agg(output_number,updated_at) INTO expected FROM public.platform_outputs;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY output_number) INTO before FROM public.platform_outputs o;
 SELECT jsonb_agg(to_jsonb(r) ORDER BY output_record_id) INTO olds FROM public.factory_scoped_mix_4324 r;
 IF (SELECT count(*) FROM public.platform_outputs o JOIN public.factory_scoped_mix_4324 r ON r.output_id=o.id WHERE public.studio_2593_corrective_render_proof(to_jsonb(o),to_jsonb(r)))<>4 THEN RAISE EXCEPTION 'fixture real terminal proof false'; END IF;
 IF (public.studio_4874_retry_echo_loudness('{}')->>'accepted') IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'empty scope accepted'; END IF;
 failed:=false;BEGIN PERFORM public.studio_4874_retry_echo_loudness(expected||'{"10808":"2026-12-21T00:00:00Z"}');EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed OR before IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(o) ORDER BY output_number) FROM public.platform_outputs o) OR olds IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(r) ORDER BY output_record_id) FROM public.factory_scoped_mix_4324 r) THEN RAISE EXCEPTION 'stale batch not atomic'; END IF;
 UPDATE public.media_assets SET do_not_use=true WHERE airtable_record_id='recGi7dAEYQpjJE1Y';
 failed:=false;BEGIN PERFORM public.studio_4874_retry_echo_loudness(expected);EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'unavailable source accepted'; END IF;
 UPDATE public.media_assets SET do_not_use=false WHERE airtable_record_id='recGi7dAEYQpjJE1Y';
 INSERT INTO public.studio_render_claims_4403 SELECT id,'claimed' FROM public.platform_outputs WHERE output_number=10807;
 failed:=false;BEGIN PERFORM public.studio_4874_retry_echo_loudness(expected);EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed OR before IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(o) ORDER BY output_number) FROM public.platform_outputs o) THEN RAISE EXCEPTION 'competing claim accepted'; END IF;
 DELETE FROM public.studio_render_claims_4403;
 result:=public.studio_4874_retry_echo_loudness(expected);
 IF result->>'accepted' IS DISTINCT FROM 'true' OR result->>'publishing_authorized' IS DISTINCT FROM 'false' OR jsonb_array_length(result->'outputs')<>4 THEN RAISE EXCEPTION 'exact retry failed'; END IF;
 IF (SELECT count(*) FROM public.factory_scoped_mix_4324 WHERE state='superseded' AND artifact_reservation IS NOT NULL)<>4 OR
 (SELECT count(*) FROM public.factory_scoped_mix_4324 WHERE state='accepted' AND mix->'corrective' ? 'loudness_retry_of' AND corrective_technical_qa IS NULL)<>4 THEN RAISE EXCEPTION 'retry ledger incomplete'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs o JOIN public.factory_scoped_mix_4324 r ON r.output_id=o.id AND r.state='accepted' JOIN public.factory_scoped_mix_4324 old ON old.revision_id=(r.mix->'corrective'->>'loudness_retry_of')::uuid
 WHERE o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false OR o.render_status IS DISTINCT FROM 'Ready for Render' OR o.final_file_url IS NOT NULL
 OR o.output_filename=old.payload->>'filename' OR o.selected_assets IS DISTINCT FROM old.mix->'corrective'->'selected_assets'
 OR (r.mix->'corrective'->'plan'->'payload')-'music'-'filename' IS DISTINCT FROM old.payload-'music'-'filename'
 OR r.mix->'corrective'->'plan'->'payload'->'music'->>'url' IS DISTINCT FROM 'https://drive.google.com/uc?export=download&id=1yQbvLadgO-GzaQHLekA1lmTN24ZzSQrE') THEN RAISE EXCEPTION 'other source or safety state changed'; END IF;
 failed:=false;BEGIN PERFORM public.studio_4874_retry_echo_loudness(expected);EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed OR (SELECT count(*) FROM public.factory_scoped_mix_4324)<>8 THEN RAISE EXCEPTION 'retry replay admitted'; END IF;
 RAISE NOTICE 'ECHO_LOUDNESS_RETRY_FIXTURE_PASS';
END $test$;
