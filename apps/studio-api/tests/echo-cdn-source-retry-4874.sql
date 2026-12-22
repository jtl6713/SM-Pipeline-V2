\set ON_ERROR_STOP on
\ir echo-loudness-retry-4874.sql
-- Reproduce exact terminal failed gain-only revisions in isolated fixture.
DO $failure$
DECLARE s jsonb; r public.factory_scoped_mix_4324%ROWTYPE; o public.platform_outputs%ROWTYPE; status text;
BEGIN
 FOR s IN SELECT value FROM jsonb_array_elements($scope$[{"number":10794,"id":"33ce74ab-09db-4573-92d2-cd4431f78ec9","record":"recgUcGLy1Ep3CpGH","prior_revision":"294ac7ed-0323-49bf-9c83-eda5db5d0794","next_revision":"e5bc22d3-af79-4ea2-91dc-ab9bcb7ab566","job":"job-20261222164337-ae059995-9df30b628769a8f89ad5a3ea00435f03","frames":1072,"quiet_revision":"7bd6285a-84dd-4e8d-a67e-72eace5596a5","quiet_job":"job-20261222160750-6aea06bd-9a904add163bab5f83996002a0dc39e9","quiet_sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a"},{"number":10806,"id":"acf515c9-c4ef-4ca8-b544-70133b157ab3","record":"recsnaD0cpxlyGMZS","prior_revision":"e241b487-e420-4f90-9e29-7b54adcf0806","next_revision":"eed6d9b6-4798-42b9-92e7-0f29e4d255e3","job":"job-20261222164507-85b76f9a-79a13930d284e57a0c52658b7f002180","frames":300,"quiet_revision":"53f388ab-d6e5-4d24-bc5a-7c518cfb5f31","quiet_job":"job-20261222160845-d821116f-6468a76855e00c9c6903836768cd656a","quiet_sha":"8282efd125674838f27d1e5b6f9150f503e20459e50eab271801c4b8f140e228"},{"number":10807,"id":"9998766a-a01d-4bcf-92c4-6d45c31bf12a","record":"recT4GaFiBYbJHcyT","prior_revision":"91da1ed2-2e27-45e9-9c97-52f497370807","next_revision":"54bde565-926e-43f7-bfcd-fd8db85da392","job":"job-20261222164628-0709d0b1-4a174ddb715610efe545942cb15cad45","frames":1072,"quiet_revision":"30f12354-a3c6-4c74-a379-cad3cfa5b346","quiet_job":"job-20261222160916-f11d5edf-726d8f0b7d7e4454f869ad5722894e26","quiet_sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a"},{"number":10808,"id":"a7745eee-866d-47cc-9f28-1c65c9b1ad7d","record":"recijHHakl6aez5b6","prior_revision":"bdb3f1b9-db23-47be-9a32-431c52200808","next_revision":"c0d151ad-a1a7-4281-bc82-68994cef5e8c","job":"job-20261222164803-38eddb8d-59544072a5ff6781d3649876be2e5886","frames":300,"quiet_revision":"b30f3591-520a-43e3-83d2-3f7dfb88299b","quiet_job":"job-20261222161010-fed1a433-a8e1964cafdf374f1b00dc7d7d0577e5","quiet_sha":"d509353657b7206d32306ed25e55e0010a8f69aaefc0d6086dce7a477b9ec321"}]$scope$::jsonb) LOOP
 SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=(s->>'prior_revision')::uuid;
 SELECT * INTO o FROM public.platform_outputs WHERE id=r.output_id;
 status:='http://127.0.0.1:3333/status/'||(s->>'job');
 UPDATE public.factory_scoped_mix_4324 SET state='attached',job_id=s->>'job',status_url=status,payload=r.mix->'corrective'->'plan'->'payload' WHERE revision_id=r.revision_id;
 PERFORM set_config('studio.scoped_mix_write',r.revision_id::text,true);
 UPDATE public.platform_outputs SET render_status='Failed',remotion_job_id=s->>'job',remotion_props=r.mix->'corrective'->'plan'->'payload',
 error_messages=error_messages||jsonb_build_object('Studio_Scoped_Mix_4324',(error_messages->'Studio_Scoped_Mix_4324')||jsonb_build_object('state','attached','job_id',s->>'job'),'Remotion_Status_URL',status,'Remotion_Error_Message','Remotion render failed with exit code 1 [unclassified_exit]: Unclassified renderer exit; bounded same-input retry. (attempts=3; QA review required)') WHERE id=o.id;
 PERFORM set_config('studio.scoped_mix_write','',true);
 END LOOP;
END $failure$;
\ir ../../../repair/sql/issue4874-echo-cdn-source-retry-candidate.sql
DO $test$
DECLARE canary jsonb; rest jsonb; result jsonb; failed boolean:=false; before jsonb;
BEGIN
 SELECT jsonb_object_agg(output_number,updated_at) INTO canary FROM public.platform_outputs WHERE output_number=10794;
 SELECT jsonb_object_agg(output_number,updated_at) INTO rest FROM public.platform_outputs WHERE output_number IN (10806,10807,10808);
 SELECT jsonb_agg(to_jsonb(o) ORDER BY output_number) INTO before FROM public.platform_outputs o WHERE output_number<>10794;
 IF public.studio_4874_retry_echo_cdn_source(canary||rest)->>'accepted' IS DISTINCT FROM 'false' OR public.studio_4874_retry_echo_cdn_source(rest)->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unvalidated cohort admitted'; END IF;
 BEGIN PERFORM public.studio_4874_retry_echo_cdn_source('{"10794":"2026-12-01T00:00:00Z"}'); EXCEPTION WHEN OTHERS THEN failed:=true; END;
 IF NOT failed THEN RAISE EXCEPTION 'stale canary admitted'; END IF;
 failed:=false;
 INSERT INTO public.studio_render_claims_4403 SELECT id,'claimed' FROM public.platform_outputs WHERE output_number=10794;
 BEGIN PERFORM public.studio_4874_retry_echo_cdn_source(canary); EXCEPTION WHEN OTHERS THEN failed:=true; END;
 IF NOT failed THEN RAISE EXCEPTION 'competing claim accepted'; END IF;
 DELETE FROM public.studio_render_claims_4403;
 result:=public.studio_4874_retry_echo_cdn_source(canary);
 IF result->>'accepted' IS DISTINCT FROM 'true' OR result->>'publishing_authorized' IS DISTINCT FROM 'false' OR jsonb_array_length(result->'outputs')<>1 THEN RAISE EXCEPTION 'canary admission failed'; END IF;
 IF before IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(o) ORDER BY output_number) FROM public.platform_outputs o WHERE output_number<>10794) THEN RAISE EXCEPTION 'sibling changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 n JOIN public.factory_scoped_mix_4324 old ON old.revision_id=(n.mix->'corrective'->>'cdn_source_retry_of')::uuid
 JOIN public.platform_outputs o ON o.id=n.output_id WHERE n.revision_id='e5bc22d3-af79-4ea2-91dc-ab9bcb7ab566' AND n.state='accepted' AND old.state='superseded' AND old.artifact_reservation IS NULL AND n.previous_final=old.previous_final AND n.previous_preview=old.previous_preview
 AND o.do_not_publish AND NOT o.auto_publish_enabled AND o.render_status='Ready for Render' AND n.mix->'corrective'->'selected_assets'=o.selected_assets
 AND (n.mix->'corrective'->'plan'->'payload')-'music'-'filename'=old.payload-'music'-'filename'
 AND (n.mix->'corrective'->'plan'->'payload'->'music')-'url'=(old.payload->'music')-'url'
 AND n.mix->'corrective'->'plan'->'payload'->'music'->>'url' LIKE 'https://media.chicagoshining.com/studio/previews/%') THEN RAISE EXCEPTION 'canary changed frozen sources or hold'; END IF;
 failed:=false;BEGIN PERFORM public.studio_4874_retry_echo_cdn_source(canary);EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed OR (SELECT count(*) FROM public.factory_scoped_mix_4324)<>9 OR public.studio_4874_retry_echo_cdn_source(rest)->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'replay or unsigned remainder admitted'; END IF;
 RAISE NOTICE 'ECHO_CDN_SOURCE_RETRY_CANARY_FIXTURE_PASS';
END $test$;
