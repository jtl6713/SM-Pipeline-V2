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


\ir ../migrations/20261210_factory_scoped_story_mix_4324.sql
DO $story$
DECLARE
 oid uuid:='30000000-0000-0000-0000-000000000006';
 rev uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 old_claim uuid:='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 old_job text:='job-20261207123456-aaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
 new_job text:='job-20261208123456-bbbbbbbb-cccccccccccccccccccccccccccccccc';
 identity jsonb; source_props jsonb; old_proof jsonb; bag jsonb; before_row jsonb;
 current_row jsonb; res jsonb; siblings jsonb; parents jsonb; payload jsonb; receipt jsonb;
 artifact jsonb; proof jsonb;
 mix jsonb:='{"music":0.3,"ducked":0.1,"voice":1,"ducking":true,"fade":6}';
BEGIN
 identity:=jsonb_build_object('production_request_id','rec'||repeat('R',14),
  'production_job_id','spj-fixture','content_profile_id','40000000-0000-0000-0000-000000000004',
  'selection_revision','11111111-1111-4111-8111-111111111111','selected_ids',jsonb_build_array('rec'||repeat('A',14)));
 source_props:=jsonb_build_object('filename','studio-test-story.mp4','fps',30,'durationInFrames',300,
  'clips','[{"url":"https://media.example/clip","durationFrames":300}]'::jsonb,
  'music','{"url":"https://media.example/music","volume":0.6,"duckingEnabled":true,"duckingMultiplier":0.35,"duckFadeFrames":6}'::jsonb,
  'voiceover','{"url":"https://media.example/voice","volume":1}'::jsonb,
  'selected_photo_render_identity',identity,'studio_selected_photo_admission_v1',jsonb_build_object('claim_id',old_claim));
 old_proof:=jsonb_build_object('version',1,'job_id',old_job,'sha256',repeat('a',64),'size_bytes',2000,
  'drive_file_id','oldDriveFixture','preview_url','https://media.example/story.mp4',
  'renderer_terminal_proof',jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',old_claim,'job_id',old_job,'status','completed','artifact',jsonb_build_object('sha256',repeat('a',64),'size_bytes',2000)),
  'r2_preview_proof',jsonb_build_object('schema','studio.r2-render-preview.1','key','studio/previews/rec66666666666666/jobs/'||old_job||'.mp4','sha256',repeat('a',64),'size_bytes',2000),
  'contract',jsonb_build_object('frames',300,'fps',30,'width',1080,'height',1920,'required_audio',jsonb_build_object('music',true,'voiceover',true),'input_source_hashes',jsonb_build_object('music',repeat('d',64),'voiceover',repeat('e',64))),
  'encoded',jsonb_build_object('duration_seconds',10,'encoded_frames',300,'width',1080,'height',1920,'audio_streams',1,'peak_db',-4,'mean_db',-20));
 bag:=jsonb_build_object('Composition_ID','studio','Studio_Output_Directives_JSON','{"music":true}',
  'Studio_Selected_Photo_Render_Claim',jsonb_build_object('schema','studio.selected-photo.render-claim.1','state','attached','claim_id',old_claim,'job_id',old_job,'identity',identity,'status_url','http://127.0.0.1:3333/status/'||old_job),
  'Studio_Selected_Photo_R5_Artifact_Reservation',jsonb_build_object('schema','studio.selected-photo-r5-artifact.1','job_id',old_job,'output_id',oid,'identity',identity,'drive_id','oldDriveFixture','sha256',repeat('a',64),'size_bytes',2000),
  'Studio_Media_Contract_Receipt_JSON',old_proof,'Studio_Preview_R2_Key',old_proof->'r2_preview_proof'->>'key',
  'Remotion_Status_URL','http://127.0.0.1:3333/status/'||old_job);
 INSERT INTO public.platform_outputs(id,airtable_record_id,content_item_id,content_profile_id,platform,studio_output_type,
  output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,remotion_job_id,error_messages,updated_at,
  final_file_url,studio_preview_url,publish_asset_url,output_filename,render_total_frames,render_clip_list,selected_assets,remotion_props,
  final_file_storage_status,studio_effective_voiceover_mode,studio_effective_background_music_mode)
 VALUES(oid,'rec66666666666666','10000000-0000-0000-0000-000000000004','40000000-0000-0000-0000-000000000004','Facebook','Story',
  'Ready for Review','Review Sent','Rendered','Not Ready',false,false,old_job,bag,now(),
  'https://drive.google.com/file/d/oldDriveFixture/view','https://media.example/story.mp4','https://media.example/story.mp4',
  'studio-test-story.mp4',300,'[{"url":"https://media.example/clip"}]',jsonb_build_object('selected_photo_render_identity',identity),source_props,'Uploaded','Yes','Yes');
 SELECT jsonb_agg(to_jsonb(o) ORDER BY id) INTO siblings FROM public.platform_outputs o WHERE id<>oid;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY id) INTO parents FROM public.production_requests p;
 -- Reject unfinished original source proof, even when row labels say Rendered.
 UPDATE public.platform_outputs SET error_messages=bag||jsonb_build_object('Studio_Media_Contract_Receipt_JSON',old_proof-'renderer_terminal_proof') WHERE id=oid;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE id=oid;
 res:=public.studio_4324_accept_scoped_mix(current_row,rev,'operator',mix);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified original Story accepted'; END IF;
 UPDATE public.platform_outputs SET error_messages=bag WHERE id=oid;
 SELECT to_jsonb(o) INTO before_row FROM public.platform_outputs o WHERE id=oid;
 res:=public.studio_4324_accept_scoped_mix(before_row,rev,'operator',mix);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'completed selected Story rejected: %',res; END IF;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE id=oid;
 SELECT to_jsonb(r) INTO receipt FROM public.factory_scoped_mix_4324 r WHERE revision_id=rev;
 IF receipt->'source_snapshot'->'props' IS DISTINCT FROM source_props
 OR receipt->'source_snapshot'->'claim' IS DISTINCT FROM bag->'Studio_Selected_Photo_Render_Claim'
 OR receipt->'source_snapshot'->'reservation' IS DISTINCT FROM bag->'Studio_Selected_Photo_R5_Artifact_Reservation'
 OR current_row->'selected_assets' IS DISTINCT FROM before_row->'selected_assets'
 OR current_row->'error_messages' ? 'Studio_Selected_Photo_Render_Claim'
 OR current_row->'error_messages' ? 'Studio_Selected_Photo_R5_Artifact_Reservation'
 OR current_row->>'do_not_publish' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Story source snapshot or hold lost'; END IF;
 res:=public.studio_4324_accept_scoped_mix(before_row,rev,'operator',mix);
 IF res->>'already_accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Story remix receipt replay not recovered'; END IF;
 payload:=(source_props-'studio_selected_photo_admission_v1')||jsonb_build_object('filename',current_row->>'output_filename','music',
  (source_props->'music')||jsonb_build_object('volume',0.3,'duckingMultiplier',0.3333333333333333));
 res:=public.studio_4324_scoped_mix_launch(rev,current_row,'claim',payload||'{"fps":25}',NULL,NULL,NULL);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'changed source timing accepted'; END IF;
 res:=public.studio_4324_scoped_mix_launch(rev,current_row,'claim',payload,NULL,NULL,NULL);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'immutable Story payload rejected %',res; END IF;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE id=oid;
 res:=public.studio_4324_scoped_mix_launch(rev,current_row,'attach',payload,new_job,
  'http://127.0.0.1:3333/status/'||new_job,'http://127.0.0.1:3333/out/managed-v1-'||new_job||'-'||repeat('d',32)||'.mp4');
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'new Story job attachment failed %',res; END IF;
 UPDATE public.platform_outputs SET final_file_storage_status='Uploading' WHERE id=oid;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE id=oid;
 artifact:=jsonb_build_object('job_id',new_job,'folder_id','fixtureFolderId','filename',current_row->>'output_filename','sha256',repeat('b',64),'size_bytes',2100);
 res:=public.studio_4324_reserve_story_mix_artifact(rev,current_row,'newDriveFixture',artifact);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Story artifact reservation failed %',res; END IF;
 res:=public.studio_4324_reserve_story_mix_artifact(rev,current_row,'otherDriveFixture',artifact);
 IF res->'reservation'->>'drive_id' IS DISTINCT FROM 'newDriveFixture' THEN RAISE EXCEPTION 'duplicate Drive reservation'; END IF;
 res:=public.studio_4324_reserve_story_mix_artifact(rev,current_row,NULL,artifact||'{"size_bytes":2200}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'changed artifact accepted'; END IF;
 proof:=old_proof||jsonb_build_object('job_id',new_job,'sha256',repeat('b',64),'size_bytes',2100,'drive_file_id','newDriveFixture','preview_url','https://media.example/new-story.mp4',
  'renderer_terminal_proof',jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',rev,'job_id',new_job,'status','completed','artifact',jsonb_build_object('sha256',repeat('b',64),'size_bytes',2100)),
  'r2_preview_proof',jsonb_build_object('schema','studio.r2-render-preview.1','key','studio/previews/rec66666666666666/jobs/'||new_job||'.mp4','sha256',repeat('b',64),'size_bytes',2100));
 UPDATE public.platform_outputs SET render_status='Rendered',output_status='Ready for Review',review_status='Review Sent',
  final_file_url='https://drive.google.com/file/d/newDriveFixture/view',studio_preview_url='https://media.example/new-story.mp4',
  error_messages=error_messages||jsonb_build_object('Studio_Media_Contract_Receipt_JSON',proof,'Studio_Preview_Updated_At',clock_timestamp(),'Studio_Preview_R2_Key',proof->'r2_preview_proof'->>'key')
  WHERE id=oid;
 SELECT to_jsonb(o) INTO current_row FROM public.platform_outputs o WHERE id=oid;
 res:=public.studio_4324_reconcile_scoped_mix(rev,current_row,'complete');
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Story QA release failed %',res; END IF;
 IF (SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM public.platform_outputs o WHERE id<>oid) IS DISTINCT FROM siblings
 OR (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.production_requests p) IS DISTINCT FROM parents
 THEN RAISE EXCEPTION 'Story remix changed unrelated output or parent'; END IF;
 RAISE NOTICE 'Exact selected Story remix, duplicate fence, artifact reservation and QA passed';
END $story$;
