-- Only in the disposable PostgreSQL test database after factory-revision-atomic-4324.sql.
\set ON_ERROR_STOP on
ALTER TABLE public.platform_outputs
 ADD COLUMN platform text, ADD COLUMN studio_output_type text,
 ADD COLUMN final_file_url text, ADD COLUMN studio_preview_url text, ADD COLUMN publish_asset_url text,
 ADD COLUMN output_filename text, ADD COLUMN render_total_frames int, ADD COLUMN render_clip_list jsonb,
 ADD COLUMN creative_render_manifest jsonb, ADD COLUMN selected_assets jsonb,
 ADD COLUMN remotion_props jsonb, ADD COLUMN remotion_props_text text, ADD COLUMN final_file_storage_status text,
 ADD COLUMN content_profile_id uuid, ADD COLUMN publish_hold_source text, ADD COLUMN publish_hold_reason text,
 ADD COLUMN publish_hold_actor text, ADD COLUMN publish_hold_release_actor text, ADD COLUMN publish_hold_release_note text,
 ADD COLUMN scheduled_post_date timestamptz, ADD COLUMN studio_scheduled_at timestamptz, ADD COLUMN youtube_scheduled_publish_at timestamptz,
 ADD COLUMN studio_effective_voiceover_mode text, ADD COLUMN studio_effective_background_music_mode text;
\ir ../migrations/20261207_factory_scoped_mix_4324.sql
-- Use independent test rows so original full-content fixtures remain intact.
INSERT INTO public.content_items VALUES('10000000-0000-0000-0000-000000000004');
INSERT INTO public.platform_outputs(id,airtable_record_id,content_item_id,content_profile_id,platform,studio_output_type,
 output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,remotion_job_id,
 error_messages,updated_at,final_file_url,studio_preview_url,publish_asset_url,output_filename,render_total_frames,render_clip_list,
 final_file_storage_status,studio_effective_voiceover_mode,studio_effective_background_music_mode,scheduled_post_date)
SELECT ('30000000-0000-0000-0000-00000000000'||n)::uuid,'rec'||repeat(n::text,14),'10000000-0000-0000-0000-000000000004',
 '40000000-0000-0000-0000-000000000004',
 CASE n WHEN 3 THEN 'Instagram' WHEN 4 THEN 'Facebook' ELSE 'YouTube' END,
 'Reel',CASE n WHEN 4 THEN 'Published' WHEN 5 THEN 'In Production' ELSE 'Ready for Review' END,
 CASE n WHEN 4 THEN 'Approved' ELSE 'Review Sent' END,
 CASE n WHEN 5 THEN 'Rendering' ELSE 'Rendered' END,
 CASE n WHEN 4 THEN 'Published' ELSE 'Not Ready' END,false,n=4,'old-job-'||n,
 '{"Composition_ID":"studio","Studio_Output_Directives_JSON":"{\"music\":true}","unrelated":"preserve"}',
 now(),'https://drive.google.com/file/d/old'||n||'/view','https://media.example/old'||n||'.mp4',
 'https://media.example/old'||n||'.mp4','studio-test-'||n||'.mp4',300,'[{"url":"https://media.example/clip"}]',
 'Uploaded','Yes','Yes','2026-12-15T00:00:00Z' FROM generate_series(3,5) n;
DO $test$
DECLARE row_before jsonb; siblings jsonb; parent_before jsonb; current_row jsonb; result jsonb; receipt jsonb;
 rev uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; job text:='job-20261207123456-aaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
 status text; url text; payload jsonb; proof jsonb;
 mix jsonb:='{"music":0.5,"ducked":0.1,"voice":0.8,"ducking":true,"fade":6}';
BEGIN
 IF has_function_privilege('authenticated','public.studio_4324_accept_scoped_mix(jsonb,uuid,text,jsonb)','EXECUTE')
 OR has_table_privilege('anon','public.factory_scoped_mix_4324','SELECT') THEN RAISE EXCEPTION 'scoped permissions unsafe'; END IF;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) INTO siblings FROM public.platform_outputs o WHERE o.airtable_record_id IN ('rec44444444444444','rec55555555555555');
 SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) INTO parent_before FROM public.production_requests p;
 SELECT to_jsonb(o) INTO row_before FROM public.platform_outputs o WHERE o.airtable_record_id='rec33333333333333';
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec44444444444444';
 result:=public.studio_4324_accept_scoped_mix(current_row,rev,'operator',mix);
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'published target accepted'; END IF;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec55555555555555';
 result:=public.studio_4324_accept_scoped_mix(current_row,rev,'operator',mix);
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'active target accepted'; END IF;
 result:=public.studio_4324_accept_scoped_mix(row_before,rev,'operator',mix);
 IF result->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'eligible target rejected: %',result; END IF;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec33333333333333';
 IF current_row->>'render_status'<>'Ready for Render' OR current_row->>'do_not_publish'<>'true'
 OR current_row->>'final_file_url' IS NOT NULL OR current_row->>'studio_preview_url' IS NOT NULL
 OR current_row->>'scheduled_post_date' IS DISTINCT FROM row_before->>'scheduled_post_date'
 OR current_row->'error_messages'->>'unrelated'<>'preserve' THEN RAISE EXCEPTION 'target reset not verified'; END IF;
 IF (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) FROM public.platform_outputs o WHERE o.airtable_record_id IN ('rec44444444444444','rec55555555555555')) IS DISTINCT FROM siblings
 OR (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.production_requests p) IS DISTINCT FROM parent_before
 THEN RAISE EXCEPTION 'sibling or parent changed'; END IF;
 result:=public.studio_4324_accept_scoped_mix(row_before,rev,'operator',mix);
 IF result->>'already_accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'lost acknowledgement not recovered'; END IF;
 result:=public.studio_4324_accept_scoped_mix(row_before,rev,'operator',mix||'{"voice":0.7}');
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'changed mix replay accepted'; END IF;
 BEGIN
  UPDATE public.platform_outputs SET do_not_publish=false WHERE airtable_record_id='rec33333333333333';
  RAISE EXCEPTION 'unsafe hold release succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM IS DISTINCT FROM 'scoped mix owns this pending output' THEN RAISE; END IF; END;
 payload:=jsonb_build_object('filename',current_row->>'output_filename','durationInFrames',300,'fps',30,
   'music',jsonb_build_object('url','https://media.example/music','volume',0.5,'duckingEnabled',true,'duckingMultiplier',0.2,'duckFadeFrames',6),
   'voiceover',jsonb_build_object('url','https://media.example/voice','volume',0.8));
 result:=public.studio_4324_scoped_mix_launch(rev,current_row,'claim',payload,NULL,NULL,NULL);
 IF result->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'claim rejected %',result; END IF;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec33333333333333';
 status:='http://127.0.0.1:3333/status/'||job; url:='http://127.0.0.1:3333/out/managed-v1-'||job||'-'||repeat('c',32)||'.mp4';
 result:=public.studio_4324_scoped_mix_launch(rev,current_row,'attach',payload||'{"fps":25}',job,status,url);
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'different provider payload accepted'; END IF;
 result:=public.studio_4324_scoped_mix_launch(rev,current_row,'attach',payload,job,status,url);
 IF result->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'exact provider receipt attach failed %',result; END IF;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec33333333333333';
 result:=public.studio_4324_reconcile_scoped_mix(rev,current_row,'complete');
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'premature QA release'; END IF;
 BEGIN
  UPDATE public.platform_outputs SET render_status='Rendered',final_file_url='https://drive.google.com/file/d/old3/view',
   studio_preview_url='https://media.example/old3.mp4' WHERE airtable_record_id='rec33333333333333';
  RAISE EXCEPTION 'unsafe old preview write succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM IS DISTINCT FROM 'scoped mix stale renderer artifact' THEN RAISE; END IF; END;
 proof:=jsonb_build_object('version',1,'job_id',job,'sha256',repeat('a',64),'size_bytes',2000,'drive_file_id','new3','preview_url','https://media.example/new3.mp4',
  'renderer_terminal_proof',jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',rev,'job_id',job,'status','completed','artifact',jsonb_build_object('sha256',repeat('a',64),'size_bytes',2000)),
  'r2_preview_proof',jsonb_build_object('schema','studio.r2-render-preview.1','key','studio/previews/rec33333333333333/jobs/'||job||'.mp4','sha256',repeat('a',64),'size_bytes',2000),
  'contract',jsonb_build_object('frames',300,'fps',30,'width',1080,'height',1920,'required_audio',jsonb_build_object('music',true,'voiceover',true)),
  'encoded',jsonb_build_object('duration_seconds',10,'encoded_frames',300,'width',1080,'height',1920,'audio_streams',1,'peak_db',-4,'mean_db',-20));
 UPDATE public.platform_outputs SET render_status='Rendered',output_status='Ready for Review',review_status='Review Sent',
  final_file_url='https://drive.google.com/file/d/new3/view',studio_preview_url='https://media.example/new3.mp4',
  error_messages=error_messages||jsonb_build_object('Studio_Media_Contract_Receipt_JSON',proof,'Studio_Preview_Updated_At',clock_timestamp(),'Studio_Preview_R2_Key','studio/previews/rec33333333333333/jobs/'||job||'.mp4')
  WHERE airtable_record_id='rec33333333333333';
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec33333333333333';
 UPDATE public.platform_outputs SET error_messages=error_messages||jsonb_build_object('Studio_Media_Contract_Receipt_JSON',proof-'renderer_terminal_proof') WHERE airtable_record_id='rec33333333333333';
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec33333333333333';
 result:=public.studio_4324_reconcile_scoped_mix(rev,current_row,'complete');
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'QA released without terminal proof'; END IF;
 UPDATE public.platform_outputs SET error_messages=error_messages||jsonb_build_object('Studio_Media_Contract_Receipt_JSON',proof) WHERE airtable_record_id='rec33333333333333';
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec33333333333333';
 result:=public.studio_4324_reconcile_scoped_mix(rev,current_row,'complete');
 IF result->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'fresh exact QA failed: %',result; END IF;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE o.airtable_record_id='rec33333333333333';
 IF current_row->>'do_not_publish' IS DISTINCT FROM 'false' OR current_row->>'publish_status' IS DISTINCT FROM 'Not Ready'
 OR current_row->>'auto_publish_enabled' IS DISTINCT FROM 'false' OR current_row->>'review_status' IS DISTINCT FROM 'Review Sent'
 OR current_row->'error_messages'->'Studio_Scoped_Mix_4324'->>'state' IS DISTINCT FROM 'completed'
 THEN RAISE EXCEPTION 'QA must return to human review only'; END IF;
 IF (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) FROM public.platform_outputs o WHERE o.airtable_record_id IN ('rec44444444444444','rec55555555555555')) IS DISTINCT FROM siblings
 OR (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.production_requests p) IS DISTINCT FROM parent_before
 THEN RAISE EXCEPTION 'non-target rows changed'; END IF;
 RAISE NOTICE 'Scoped mix acceptance, sibling immutability, keyed claim, lost acknowledgement, stale artifact rejection and exact QA passed';
END $test$;
