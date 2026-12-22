-- Incident-scoped source access correction; canary then signed completed canary gate for the other three.
-- No generic replay, approval, hold release, or publication.
CREATE OR REPLACE FUNCTION public.studio_4874_retry_echo_cdn_source(p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' SET statement_timeout='15s' AS $fn$
DECLARE
 scope constant jsonb:=$json$[{"number":10794,"id":"33ce74ab-09db-4573-92d2-cd4431f78ec9","record":"recgUcGLy1Ep3CpGH","prior_revision":"294ac7ed-0323-49bf-9c83-eda5db5d0794","next_revision":"e5bc22d3-af79-4ea2-91dc-ab9bcb7ab566","job":"job-20261222164337-ae059995-9df30b628769a8f89ad5a3ea00435f03","frames":1072,"quiet_revision":"7bd6285a-84dd-4e8d-a67e-72eace5596a5","quiet_job":"job-20261222160750-6aea06bd-9a904add163bab5f83996002a0dc39e9","quiet_sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a"},{"number":10806,"id":"acf515c9-c4ef-4ca8-b544-70133b157ab3","record":"recsnaD0cpxlyGMZS","prior_revision":"e241b487-e420-4f90-9e29-7b54adcf0806","next_revision":"eed6d9b6-4798-42b9-92e7-0f29e4d255e3","job":"job-20261222164507-85b76f9a-79a13930d284e57a0c52658b7f002180","frames":300,"quiet_revision":"53f388ab-d6e5-4d24-bc5a-7c518cfb5f31","quiet_job":"job-20261222160845-d821116f-6468a76855e00c9c6903836768cd656a","quiet_sha":"8282efd125674838f27d1e5b6f9150f503e20459e50eab271801c4b8f140e228"},{"number":10807,"id":"9998766a-a01d-4bcf-92c4-6d45c31bf12a","record":"recT4GaFiBYbJHcyT","prior_revision":"91da1ed2-2e27-45e9-9c97-52f497370807","next_revision":"54bde565-926e-43f7-bfcd-fd8db85da392","job":"job-20261222164628-0709d0b1-4a174ddb715610efe545942cb15cad45","frames":1072,"quiet_revision":"30f12354-a3c6-4c74-a379-cad3cfa5b346","quiet_job":"job-20261222160916-f11d5edf-726d8f0b7d7e4454f869ad5722894e26","quiet_sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a"},{"number":10808,"id":"a7745eee-866d-47cc-9f28-1c65c9b1ad7d","record":"recijHHakl6aez5b6","prior_revision":"bdb3f1b9-db23-47be-9a32-431c52200808","next_revision":"c0d151ad-a1a7-4281-bc82-68994cef5e8c","job":"job-20261222164803-38eddb8d-59544072a5ff6781d3649876be2e5886","frames":300,"quiet_revision":"b30f3591-520a-43e3-83d2-3f7dfb88299b","quiet_job":"job-20261222161010-fed1a433-a8e1964cafdf374f1b00dc7d7d0577e5","quiet_sha":"d509353657b7206d32306ed25e55e0010a8f69aaefc0d6086dce7a477b9ec321"}]$json$::jsonb;
 audio constant jsonb:=$audio${"original_asset_record":"recGi7dAEYQpjJE1Y","original_asset_id":"23b539bd-bd05-4a5d-a58e-e6998d8fbe01","original_drive_id":"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI","original_sha256":"6f7ec975072e0f7e8ab0b1714b831fa045a9f62f2f7c6802509eff691b66697c","derivative_drive_id":"1yQbvLadgO-GzaQHLekA1lmTN24ZzSQrE","derivative_sha256":"d3937d08d9745651cf51a48d7ddd87a05cbc366d31bae7485babd5ad61062bbe","derivative_bytes":5189215,"duration_seconds":216.189388,"gain_db":12,"source_lufs":-11.8,"source_peak_db":-2.16,"rights":"Owned","publishing_authorized":false}$audio$::jsonb;
 old_music constant text:='https://drive.google.com/uc?export=download&id=1yQbvLadgO-GzaQHLekA1lmTN24ZzSQrE';
 new_music constant text:='https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-AUDIO-d3937d08d9745651cf51a48d7ddd87a05cbc366d31bae7485babd5ad61062bbe.mp3';
 failed_error constant text:='Remotion render failed with exit code 1 [unclassified_exit]: Unclassified renderer exit; bounded same-input retry. (attempts=3; QA review required)';
 stage_proof constant jsonb:='{"run_id":51115400680,"sha256":"d3937d08d9745651cf51a48d7ddd87a05cbc366d31bae7485babd5ad61062bbe","bytes":5189215,"source_access_failure":"anonymous_drive_returned_html","verified_cdn":true}'::jsonb;
 s jsonb; o public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 a public.media_assets%ROWTYPE; q public.factory_scoped_mix_4324%ROWTYPE; keys text[]; plan jsonb; payload jsonb; new_mix jsonb; marker jsonb; bag jsonb;
 new_id uuid; old_id uuid; filename text; stamp timestamptz:=clock_timestamp(); receipt jsonb:='[]'::jsonb;
BEGIN
 IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('accepted',false,'reason','exact scope required'); END IF;
 SELECT array_agg(k ORDER BY k) INTO keys FROM jsonb_object_keys(p_expected) k;
 IF keys IS DISTINCT FROM ARRAY['10794']::text[] AND keys IS DISTINCT FROM ARRAY['10806','10807','10808']::text[] THEN RETURN jsonb_build_object('accepted',false,'reason','exact canary or remainder scope required'); END IF;
 IF keys=ARRAY['10806','10807','10808']::text[] AND NOT EXISTS(
  SELECT 1 FROM public.factory_scoped_mix_4324 c WHERE c.revision_id='e5bc22d3-af79-4ea2-91dc-ab9bcb7ab566'::uuid AND c.output_id='33ce74ab-09db-4573-92d2-cd4431f78ec9'::uuid
   AND c.state='completed' AND c.artifact_reservation IS NOT NULL AND c.corrective_technical_qa IS NOT NULL AND c.corrective_creative_qa IS NOT NULL
   AND c.payload->'music'->>'url'=new_music
 ) THEN RETURN jsonb_build_object('accepted',false,'reason','signed completed canary required'); END IF;
 SELECT * INTO a FROM public.media_assets WHERE airtable_record_id=audio->>'original_asset_record' FOR SHARE;
 IF NOT FOUND OR a.id::text IS DISTINCT FROM audio->>'original_asset_id' OR a.google_drive_file_id IS DISTINCT FROM audio->>'original_drive_id'
 OR a.asset_role IS DISTINCT FROM 'Music' OR a.asset_status IS DISTINCT FROM 'Available'
 OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false
 OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned'
 OR a.metadata->'music_duration_probe_v1'->>'sha256' IS DISTINCT FROM audio->>'original_sha256'
 OR a.metadata->'music_duration_probe_v1'->>'drive_file_id' IS DISTINCT FROM audio->>'original_drive_id'
 THEN RAISE EXCEPTION 'Echo original music authority changed'; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(scope) WHERE value->>'number'=ANY(keys) LOOP
  new_id:=(s->>'next_revision')::uuid; old_id:=(s->>'prior_revision')::uuid;
  SELECT * INTO o FROM public.platform_outputs WHERE id=(s->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR o.output_number::text IS DISTINCT FROM s->>'number' OR o.airtable_record_id IS DISTINCT FROM s->>'record'
   OR o.updated_at IS DISTINCT FROM (p_expected->>(s->>'number'))::timestamptz
   OR o.output_status IS DISTINCT FROM 'In Production' OR o.review_status IS DISTINCT FROM 'Changes Requested' OR o.render_status IS DISTINCT FROM 'Failed'
   OR o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324' OR o.publish_status IS DISTINCT FROM 'Not Ready'
   OR o.remotion_job_id IS DISTINCT FROM s->>'job' OR o.final_file_url IS NOT NULL OR o.studio_preview_url IS NOT NULL OR o.publish_asset_url IS NOT NULL
   OR o.error_messages->>'Remotion_Error_Message' IS DISTINCT FROM failed_error OR o.error_messages ? 'Studio_Media_Contract_Receipt_JSON'
   OR o.error_messages->'Studio_Scoped_Mix_4324'->>'revision_id' IS DISTINCT FROM old_id::text OR o.error_messages->'Studio_Scoped_Mix_4324'->>'state' IS DISTINCT FROM 'attached'
   OR o.error_messages->'Studio_Scoped_Mix_4324'->>'job_id' IS DISTINCT FROM s->>'job' OR o.error_messages->'Studio_Scoped_Mix_4324'->>'corrective' IS DISTINCT FROM 'true'
   OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR o.production_approved_at IS NOT NULL
   OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
   OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>''
   OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 WHERE revision_id=new_id)
   THEN RAISE EXCEPTION 'Echo CDN source exact output/version or retry conflict'; END IF;
  SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=old_id AND output_id=o.id FOR UPDATE;
  IF NOT FOUND OR r.job_id IS DISTINCT FROM s->>'job' OR r.state IS DISTINCT FROM 'attached'
   OR r.artifact_reservation IS NOT NULL OR r.corrective_technical_qa IS NOT NULL OR r.corrective_creative_qa IS NOT NULL
   OR r.previous_job IS DISTINCT FROM s->>'quiet_job' OR r.previous_final IS NULL OR r.previous_preview IS NULL
   OR r.mix->'corrective'->>'loudness_retry_of' IS DISTINCT FROM s->>'quiet_revision'
   OR r.mix->'corrective' ? 'cdn_source_retry_of' OR r.status_url IS DISTINCT FROM 'http://127.0.0.1:3333/status/'||(s->>'job')
   OR o.error_messages->>'Remotion_Status_URL' IS DISTINCT FROM r.status_url
   OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 WHERE output_id=o.id AND revision_id<>old_id AND state IN ('accepted','claimed','attached'))
   OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=o.id AND state IN ('claimed','attached'))
   THEN RAISE EXCEPTION 'Echo CDN source prior artifact or active authority changed'; END IF;
  SELECT * INTO q FROM public.factory_scoped_mix_4324 WHERE revision_id=(s->>'quiet_revision')::uuid AND output_id=o.id FOR SHARE;
  IF NOT FOUND OR q.state IS DISTINCT FROM 'superseded' OR q.job_id IS DISTINCT FROM s->>'quiet_job' OR q.artifact_reservation->>'sha256' IS DISTINCT FROM s->>'quiet_sha'
   OR q.artifact_reservation->>'drive_id' IS NULL OR r.previous_final IS DISTINCT FROM 'https://drive.google.com/file/d/'||(q.artifact_reservation->>'drive_id')||'/view'
   OR r.previous_preview IS DISTINCT FROM 'https://media.chicagoshining.com/studio/previews/'||o.airtable_record_id||'/jobs/'||q.job_id||'.mp4'
  THEN RAISE EXCEPTION 'Echo preserved image artifact changed'; END IF;
  plan:=r.mix->'corrective'->'plan'; payload:=plan->'payload';
  IF plan->>'incident' IS DISTINCT FROM '4874-echo' OR plan->>'revision_id' IS DISTINCT FROM old_id::text
   OR plan->>'actor' IS DISTINCT FROM r.actor OR plan->>'output_record_id' IS DISTINCT FROM o.airtable_record_id
   OR plan->'evidence'->'normalized_music' IS DISTINCT FROM audio OR plan->'required_audio' IS DISTINCT FROM '{"music":true,"voiceover":false}'::jsonb
   OR payload IS DISTINCT FROM r.payload OR payload IS DISTINCT FROM o.remotion_props
   OR payload->'music'->>'url' IS DISTINCT FROM old_music OR payload->'music'->>'volume' IS DISTINCT FROM '0.6'
   OR payload ? 'voiceover' OR payload ? 'voiceoverUrl'
   OR payload->>'durationInFrames' IS DISTINCT FROM s->>'frames'
   OR payload->'clips' IS DISTINCT FROM o.render_clip_list OR r.mix->'corrective'->'selected_assets' IS DISTINCT FROM o.selected_assets
   OR payload->>'filename' IS DISTINCT FROM o.output_filename
   OR o.output_filename !~ ('-correction-'||old_id::text||'[.]mp4$')
   OR o.studio_effective_voiceover_mode IS DISTINCT FROM 'No' OR o.studio_effective_background_music_mode IS DISTINCT FROM 'Yes'
   THEN RAISE EXCEPTION 'Echo CDN source frozen source changed'; END IF;
  filename:=regexp_replace(o.output_filename,'-correction-'||old_id::text||'[.]mp4$','-correction-'||new_id::text||'.mp4');
  payload:=jsonb_set(jsonb_set(payload,'{filename}',to_jsonb(filename)),'{music,url}',to_jsonb(new_music));
  plan:=plan||jsonb_build_object('revision_id',new_id,'expected_job_id',r.job_id,'payload',payload,
   'reason','Same normalized source bytes through verified renderer-accessible media CDN; private Drive link returned HTML; exact corrected image sequence preserved',
   'evidence',(plan->'evidence')||jsonb_build_object('normalized_music_cdn_stage',stage_proof,'prior_failed_gain_job',r.job_id));
  new_mix:=jsonb_set(r.mix,'{corrective}',(r.mix->'corrective')||jsonb_build_object('plan',plan,'previous',to_jsonb(o),
   'cdn_source_retry_of',old_id,'failed_gain_job_id',r.job_id,'failed_gain_error',failed_error));
  marker:=jsonb_build_object('revision_id',new_id,'state','accepted','accepted_at',stamp,'mix',plan->'mix','corrective',true);
  UPDATE public.factory_scoped_mix_4324 SET state='superseded',last_checked_at=stamp WHERE revision_id=old_id;
  INSERT INTO public.factory_scoped_mix_4324(revision_id,output_id,output_record_id,actor,mix,state,previous_final,previous_preview,previous_job,accepted_at)
   VALUES(new_id,o.id,o.airtable_record_id,r.actor,new_mix,'accepted',r.previous_final,r.previous_preview,r.job_id,stamp);
  bag:=o.error_messages-ARRAY['Final_File_ID','Final_File_Name','Output_URL','Remotion_Status_URL','Remotion_Props_JSON','Render_Server_URL',
   'Studio_Preview_R2_Key','Studio_Preview_Updated_At','Studio_Media_Contract_Receipt_JSON','Remotion_Error_Message','Final_File_Error_Message','Final_File_Storage_Status'];
  PERFORM set_config('studio.scoped_mix_write',old_id::text,true);
  UPDATE public.platform_outputs SET output_status='In Production',review_status='Changes Requested',render_status='Ready for Render',
    final_file_url=NULL,publish_asset_url=NULL,studio_preview_url=NULL,remotion_job_id=NULL,remotion_props=NULL,final_file_storage_status=NULL,
    output_filename=filename,error_messages=bag||jsonb_build_object('Studio_Scoped_Mix_4324',marker,'Output_Filename',filename,'Music_URL',new_music,
    'Studio_4874_Echo_CDN_Source_Retry',jsonb_build_object('previous_revision',old_id,'previous_job',r.job_id,'preserved_image_sha256',s->>'quiet_sha','failed_error',failed_error,'stage_proof',stage_proof,'publishing_authorized',false)),
    updated_at=stamp WHERE id=o.id RETURNING * INTO o;
  PERFORM set_config('studio.scoped_mix_write','',true);
  IF o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false OR o.publish_status IS DISTINCT FROM 'Not Ready'
   OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Ready for Render' OR o.review_status IS DISTINCT FROM 'Changes Requested'
   OR o.remotion_job_id IS NOT NULL OR o.final_file_url IS NOT NULL OR o.studio_preview_url IS NOT NULL OR o.publish_asset_url IS NOT NULL
   OR o.remotion_props_text IS NOT NULL OR o.selected_assets IS DISTINCT FROM r.mix->'corrective'->'selected_assets'
   OR o.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM marker
   OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR o.production_approved_at IS NOT NULL OR o.scheduled_post_date IS NOT NULL
   OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
   THEN RAISE EXCEPTION 'Echo CDN source held retry readback failed'; END IF;
  receipt:=receipt||jsonb_build_array(jsonb_build_object('output_number',o.output_number,'revision_id',new_id,'state','accepted'));
 END LOOP;
 RETURN jsonb_build_object('accepted',true,'outputs',receipt,'publishing_authorized',false,'human_approval_required',true);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4874_retry_echo_cdn_source(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4874_retry_echo_cdn_source(jsonb) TO service_role;
