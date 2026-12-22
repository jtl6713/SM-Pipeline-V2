SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
-- The original duration-only superseded check disallows every retained artifact.
-- Preserve that original branch verbatim and allow only the four exact measured
-- negative-QA Echo Park artifacts. All other revisions retain the original rule.
ALTER TABLE public.factory_scoped_mix_4324 DROP CONSTRAINT factory_corrective_superseded_2593_check;
ALTER TABLE public.factory_scoped_mix_4324 ADD CONSTRAINT factory_corrective_superseded_2593_check CHECK (
 state <> 'superseded' OR (
  mix ? 'corrective' AND job_id IS NOT NULL AND corrective_technical_qa IS NULL AND corrective_creative_qa IS NULL
  AND (artifact_reservation IS NULL OR (
    mix->'corrective'->'plan'->>'incident' IS NOT DISTINCT FROM '4874-echo' AND artifact_reservation IS NOT NULL
    AND ((revision_id='7bd6285a-84dd-4e8d-a67e-72eace5596a5'::uuid AND output_id='33ce74ab-09db-4573-92d2-cd4431f78ec9'::uuid AND job_id='job-20261222160750-6aea06bd-9a904add163bab5f83996002a0dc39e9' AND artifact_reservation->>'sha256' IS NOT DISTINCT FROM '37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a' AND artifact_reservation->>'size_bytes' IS NOT DISTINCT FROM '11115486')
       OR (revision_id='53f388ab-d6e5-4d24-bc5a-7c518cfb5f31'::uuid AND output_id='acf515c9-c4ef-4ca8-b544-70133b157ab3'::uuid AND job_id='job-20261222160845-d821116f-6468a76855e00c9c6903836768cd656a' AND artifact_reservation->>'sha256' IS NOT DISTINCT FROM '8282efd125674838f27d1e5b6f9150f503e20459e50eab271801c4b8f140e228' AND artifact_reservation->>'size_bytes' IS NOT DISTINCT FROM '14083504')
       OR (revision_id='30f12354-a3c6-4c74-a379-cad3cfa5b346'::uuid AND output_id='9998766a-a01d-4bcf-92c4-6d45c31bf12a'::uuid AND job_id='job-20261222160916-f11d5edf-726d8f0b7d7e4454f869ad5722894e26' AND artifact_reservation->>'sha256' IS NOT DISTINCT FROM '37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a' AND artifact_reservation->>'size_bytes' IS NOT DISTINCT FROM '11115486')
       OR (revision_id='b30f3591-520a-43e3-83d2-3f7dfb88299b'::uuid AND output_id='a7745eee-866d-47cc-9f28-1c65c9b1ad7d'::uuid AND job_id='job-20261222161010-fed1a433-a8e1964cafdf374f1b00dc7d7d0577e5' AND artifact_reservation->>'sha256' IS NOT DISTINCT FROM 'd509353657b7206d32306ed25e55e0010a8f69aaefc0d6086dce7a477b9ec321' AND artifact_reservation->>'size_bytes' IS NOT DISTINCT FROM '10407821'))
  ))
 )
);
CREATE OR REPLACE FUNCTION public.guard_4874_echo_loudness_supersede() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $guard$
BEGIN
 IF OLD.state IS DISTINCT FROM 'superseded' AND NEW.state='superseded' AND OLD.artifact_reservation IS NOT NULL
 AND current_setting('studio.echo_loudness_retry',true) IS DISTINCT FROM OLD.revision_id::text
 THEN RAISE EXCEPTION 'Retained corrective artifact supersession requires exact loudness retry transaction'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER guard_4874_echo_loudness_supersede BEFORE UPDATE ON public.factory_scoped_mix_4324 FOR EACH ROW EXECUTE FUNCTION public.guard_4874_echo_loudness_supersede();
-- Incident-scoped candidate. No publication, approval, hold release, or generic retry.
-- Requires protected native Drive verification and explicit prior technical failures.
CREATE OR REPLACE FUNCTION public.studio_4874_retry_echo_loudness(p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' SET statement_timeout='15s' AS $fn$
DECLARE
 scope constant jsonb:=$json$[{"number":10794,"id":"33ce74ab-09db-4573-92d2-cd4431f78ec9","record":"recgUcGLy1Ep3CpGH","prior_revision":"7bd6285a-84dd-4e8d-a67e-72eace5596a5","next_revision":"294ac7ed-0323-49bf-9c83-eda5db5d0794","job":"job-20261222160750-6aea06bd-9a904add163bab5f83996002a0dc39e9","sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a","bytes":11115486,"frames":1072,"failed_run":"51108162260","lufs":-29.38},{"number":10806,"id":"acf515c9-c4ef-4ca8-b544-70133b157ab3","record":"recsnaD0cpxlyGMZS","prior_revision":"53f388ab-d6e5-4d24-bc5a-7c518cfb5f31","next_revision":"e241b487-e420-4f90-9e29-7b54adcf0806","job":"job-20261222160845-d821116f-6468a76855e00c9c6903836768cd656a","sha":"8282efd125674838f27d1e5b6f9150f503e20459e50eab271801c4b8f140e228","bytes":14083504,"frames":300,"failed_run":"51108162260","lufs":-30.92},{"number":10807,"id":"9998766a-a01d-4bcf-92c4-6d45c31bf12a","record":"recT4GaFiBYbJHcyT","prior_revision":"30f12354-a3c6-4c74-a379-cad3cfa5b346","next_revision":"91da1ed2-2e27-45e9-9c97-52f497370807","job":"job-20261222160916-f11d5edf-726d8f0b7d7e4454f869ad5722894e26","sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a","bytes":11115486,"frames":1072,"failed_run":"51108162260","lufs":-29.38},{"number":10808,"id":"a7745eee-866d-47cc-9f28-1c65c9b1ad7d","record":"recijHHakl6aez5b6","prior_revision":"b30f3591-520a-43e3-83d2-3f7dfb88299b","next_revision":"bdb3f1b9-db23-47be-9a32-431c52200808","job":"job-20261222161010-fed1a433-a8e1964cafdf374f1b00dc7d7d0577e5","sha":"d509353657b7206d32306ed25e55e0010a8f69aaefc0d6086dce7a477b9ec321","bytes":10407821,"frames":300,"failed_run":"51108192738","lufs":-30.92}]$json$::jsonb;
 audio constant jsonb:=$audio${"original_asset_record":"recGi7dAEYQpjJE1Y","original_asset_id":"23b539bd-bd05-4a5d-a58e-e6998d8fbe01","original_drive_id":"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI","original_sha256":"6f7ec975072e0f7e8ab0b1714b831fa045a9f62f2f7c6802509eff691b66697c","derivative_drive_id":"1yQbvLadgO-GzaQHLekA1lmTN24ZzSQrE","derivative_sha256":"d3937d08d9745651cf51a48d7ddd87a05cbc366d31bae7485babd5ad61062bbe","derivative_bytes":5189215,"duration_seconds":216.189388,"gain_db":12,"source_lufs":-11.8,"source_peak_db":-2.16,"rights":"Owned","publishing_authorized":false}$audio$::jsonb;
 old_music constant text:='https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI';
 new_music constant text:='https://drive.google.com/uc?export=download&id=1yQbvLadgO-GzaQHLekA1lmTN24ZzSQrE';
 s jsonb; o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 a public.media_assets%ROWTYPE; plan jsonb; payload jsonb; new_mix jsonb; marker jsonb; bag jsonb;
 new_id uuid; old_id uuid; filename text; stamp timestamptz:=clock_timestamp(); receipt jsonb:='[]'::jsonb;
BEGIN
 IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
 OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(p_expected) k) IS DISTINCT FROM ARRAY['10794','10806','10807','10808']::text[]
 THEN RETURN jsonb_build_object('accepted',false,'reason','exact four revision versions required'); END IF;
 SELECT * INTO a FROM public.media_assets WHERE airtable_record_id=audio->>'original_asset_record' FOR SHARE;
 IF NOT FOUND OR a.id::text IS DISTINCT FROM audio->>'original_asset_id' OR a.google_drive_file_id IS DISTINCT FROM audio->>'original_drive_id'
 OR a.asset_role IS DISTINCT FROM 'Music' OR a.asset_status IS DISTINCT FROM 'Available'
 OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false
 OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned'
 OR a.metadata->'music_duration_probe_v1'->>'sha256' IS DISTINCT FROM audio->>'original_sha256'
 OR a.metadata->'music_duration_probe_v1'->>'drive_file_id' IS DISTINCT FROM audio->>'original_drive_id'
 THEN RAISE EXCEPTION 'Echo original music authority changed'; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(scope) LOOP
  new_id:=(s->>'next_revision')::uuid; old_id:=(s->>'prior_revision')::uuid;
  SELECT * INTO o FROM public.platform_outputs WHERE id=(s->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR o.output_number::text IS DISTINCT FROM s->>'number' OR o.airtable_record_id IS DISTINCT FROM s->>'record'
   OR o.updated_at IS DISTINCT FROM (p_expected->>(s->>'number'))::timestamptz
   OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 WHERE revision_id=new_id)
   THEN RAISE EXCEPTION 'Echo loudness exact output/version or retry conflict'; END IF;
  SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=old_id AND output_id=o.id FOR UPDATE;
  IF NOT FOUND OR r.job_id IS DISTINCT FROM s->>'job' OR r.state IS DISTINCT FROM 'attached'
   OR r.artifact_reservation->>'sha256' IS DISTINCT FROM s->>'sha'
   OR r.artifact_reservation->>'size_bytes' IS DISTINCT FROM s->>'bytes'
   OR r.corrective_technical_qa IS NOT NULL OR r.corrective_creative_qa IS NOT NULL
   OR r.mix->'corrective' ? 'loudness_retry_of'
   OR NOT public.studio_2593_corrective_render_proof(to_jsonb(o),to_jsonb(r))
   OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 WHERE output_id=o.id AND revision_id<>old_id AND state IN ('accepted','claimed','attached'))
   OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=o.id AND state IN ('claimed','attached'))
   THEN RAISE EXCEPTION 'Echo loudness prior artifact or active authority changed'; END IF;
  plan:=r.mix->'corrective'->'plan'; payload:=plan->'payload';
  IF plan->>'incident' IS DISTINCT FROM '4874-echo' OR plan->>'revision_id' IS DISTINCT FROM old_id::text
   OR plan->>'actor' IS DISTINCT FROM r.actor OR plan->>'output_record_id' IS DISTINCT FROM o.airtable_record_id
   OR plan->'required_audio' IS DISTINCT FROM '{"music":true,"voiceover":false}'::jsonb
   OR payload IS DISTINCT FROM r.payload OR payload IS DISTINCT FROM o.remotion_props
   OR payload->'music'->>'url' IS DISTINCT FROM old_music OR payload->'music'->>'volume' IS DISTINCT FROM '0.6'
   OR payload ? 'voiceover' OR payload ? 'voiceoverUrl'
   OR payload->>'durationInFrames' IS DISTINCT FROM s->>'frames'
   OR payload->'clips' IS DISTINCT FROM o.render_clip_list OR r.mix->'corrective'->'selected_assets' IS DISTINCT FROM o.selected_assets
   OR payload->>'filename' IS DISTINCT FROM o.output_filename
   OR o.output_filename !~ ('-correction-'||old_id::text||'[.]mp4$')
   OR o.studio_effective_voiceover_mode IS DISTINCT FROM 'No' OR o.studio_effective_background_music_mode IS DISTINCT FROM 'Yes'
   THEN RAISE EXCEPTION 'Echo loudness frozen source changed'; END IF;
  filename:=regexp_replace(o.output_filename,'-correction-'||old_id::text||'[.]mp4$','-correction-'||new_id::text||'.mp4');
  payload:=jsonb_set(jsonb_set(payload,'{filename}',to_jsonb(filename)),'{music,url}',to_jsonb(new_music));
  plan:=plan||jsonb_build_object('revision_id',new_id,'expected_job_id',r.job_id,'payload',payload,
   'reason','Same-track +12 dB source derivative after independently measured technical loudness failure; exact corrected image sequence preserved',
   'evidence',(plan->'evidence')||jsonb_build_object('normalized_music',audio,'failed_technical_run',s->>'failed_run','failed_integrated_lufs',s->'lufs','prior_artifact_sha256',s->>'sha'));
  new_mix:=jsonb_set(r.mix,'{corrective}',(r.mix->'corrective')||jsonb_build_object('plan',plan,'previous',to_jsonb(o),
   'loudness_retry_of',old_id,'failed_job_id',r.job_id,'failed_technical_run',s->>'failed_run','failed_integrated_lufs',s->'lufs'));
  marker:=jsonb_build_object('revision_id',new_id,'state','accepted','accepted_at',stamp,'mix',plan->'mix','corrective',true);
  PERFORM set_config('studio.echo_loudness_retry',old_id::text,true);
  UPDATE public.factory_scoped_mix_4324 SET state='superseded',last_checked_at=stamp WHERE revision_id=old_id;
  PERFORM set_config('studio.echo_loudness_retry','',true);
  INSERT INTO public.factory_scoped_mix_4324(revision_id,output_id,output_record_id,actor,mix,state,previous_final,previous_preview,previous_job,accepted_at)
   VALUES(new_id,o.id,o.airtable_record_id,r.actor,new_mix,'accepted',o.final_file_url,o.studio_preview_url,r.job_id,stamp);
  bag:=o.error_messages-ARRAY['Final_File_ID','Final_File_Name','Output_URL','Remotion_Status_URL','Remotion_Props_JSON','Render_Server_URL',
   'Studio_Preview_R2_Key','Studio_Preview_Updated_At','Studio_Media_Contract_Receipt_JSON','Remotion_Error_Message','Final_File_Error_Message','Final_File_Storage_Status'];
  PERFORM set_config('studio.scoped_mix_write',old_id::text,true);
  UPDATE public.platform_outputs SET output_status='In Production',review_status='Changes Requested',render_status='Ready for Render',
    final_file_url=NULL,publish_asset_url=NULL,studio_preview_url=NULL,remotion_job_id=NULL,remotion_props=NULL,final_file_storage_status=NULL,
    output_filename=filename,error_messages=bag||jsonb_build_object('Studio_Scoped_Mix_4324',marker,'Output_Filename',filename,'Music_URL',new_music,
    'Studio_4874_Echo_Loudness_Retry',jsonb_build_object('previous_revision',old_id,'previous_job',r.job_id,'previous_sha256',s->>'sha','failed_technical_run',s->>'failed_run','failed_integrated_lufs',s->'lufs','normalized_music',audio,'publishing_authorized',false)),
    updated_at=stamp WHERE id=o.id RETURNING * INTO o;
  PERFORM set_config('studio.scoped_mix_write','',true);
  IF o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false OR o.publish_status IS DISTINCT FROM 'Not Ready'
   OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Ready for Render' OR o.review_status IS DISTINCT FROM 'Changes Requested'
   OR o.remotion_job_id IS NOT NULL OR o.final_file_url IS NOT NULL OR o.studio_preview_url IS NOT NULL OR o.publish_asset_url IS NOT NULL
   OR o.remotion_props_text IS NOT NULL OR o.selected_assets IS DISTINCT FROM r.mix->'corrective'->'selected_assets'
   OR o.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM marker
   OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR o.production_approved_at IS NOT NULL OR o.scheduled_post_date IS NOT NULL
   OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
   THEN RAISE EXCEPTION 'Echo loudness held retry readback failed'; END IF;
  receipt:=receipt||jsonb_build_array(jsonb_build_object('output_number',o.output_number,'revision_id',new_id,'state','accepted'));
 END LOOP;
 RETURN jsonb_build_object('accepted',true,'outputs',receipt,'publishing_authorized',false,'human_approval_required',true);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4874_retry_echo_loudness(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4874_retry_echo_loudness(jsonb) TO service_role;
