\set ON_ERROR_STOP on
-- Run after the existing isolated #4403 fixture. No production credentials.
ALTER TABLE public.platform_outputs ADD COLUMN output_number integer,
 ADD COLUMN platform text, ADD COLUMN studio_output_type text,
 ADD COLUMN publish_hold_source text, ADD COLUMN publish_hold_actor text,
 ADD COLUMN scheduled_post_date timestamptz, ADD COLUMN youtube_scheduled_publish_at timestamptz,
 ADD COLUMN studio_effective_voiceover_mode text;
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text,
 promoted_content_item_id uuid,request_status text,production_job jsonb);
CREATE TABLE public.content_items(id uuid PRIMARY KEY,airtable_record_id text,
 production_request_id uuid,voiceover_status text,extras jsonb);
GRANT SELECT ON public.production_requests,public.content_items TO service_role;
\ir ../migrations/20261212_r4_claim_allow_recovery_fanout_hold.sql
\ir ../migrations/20261213_ventanita_render_only_3094.sql
INSERT INTO public.production_requests VALUES
 ('70000000-0000-4000-8000-000000000001','rec472ww2ehPCcbVk',
 '70000000-0000-4000-8000-000000000002','Promoted','{"job_id":"spj-095038538309","step":"render"}');
INSERT INTO public.content_items VALUES
 ('70000000-0000-4000-8000-000000000002','recymBDnQWmENz3PG',
 '70000000-0000-4000-8000-000000000001','Generated',
 '{"Voiceover_URL":"https://fixture.invalid/vo.mp3","Voiceover_Duration_Seconds":"41.889"}');
INSERT INTO public.platform_outputs(id,content_item_id,airtable_record_id,output_number,platform,studio_output_type,
 aspect_ratio,studio_effective_voiceover_mode,render_status,output_status,publish_status,output_filename,
 error_messages,do_not_publish,publish_hold_reason,publish_hold_source,publish_hold_actor,auto_publish_enabled)
 SELECT id::uuid,'70000000-0000-4000-8000-000000000002',rec,num,plat,'Reel','9:16','Yes','Ready for Render',
 'In Production','Not Ready','reel-'||num||'.mp4',
 '{"Voiceover_URL":"https://fixture.invalid/vo.mp3","Voiceover_Duration_Seconds":"41.889"}',
 true,'Voiceover URL missing; repair before rendering.','pipeline','system',false
 FROM (VALUES ('70000000-0000-4000-8000-000000000003','recW2VkcH90JzQfg3',11879,'Instagram'),
 ('70000000-0000-4000-8000-000000000004','recMOhu5hzfwlsEpa',11880,'Facebook'),
 ('70000000-0000-4000-8000-000000000005','rec00000000011881',11881,'Instagram')) v(id,rec,num,plat);
INSERT INTO public.platform_outputs(id,content_item_id,airtable_record_id,output_number,platform,studio_output_type,
 render_status,output_status,final_file_url,studio_preview_url,remotion_job_id,error_messages)
 VALUES('70000000-0000-4000-8000-000000000006','70000000-0000-4000-8000-000000000002',
 'recggwvhfSKio0Hwc',11895,'TikTok','Video Draft','Rendered','Ready for Review',
 'https://fixture.invalid/final.mp4','https://fixture.invalid/preview.mp4','fixture-tiktok',
 '{"Voiceover_URL":"https://fixture.invalid/vo.mp3"}');
INSERT INTO public.studio_render_claims_4403(claim_id,output_id,state,source_snapshot,payload,job_id,attached_at,settled_at,terminal_proof)
 VALUES('70000000-0000-4000-8000-000000000007','70000000-0000-4000-8000-000000000006','settled',
 '{}','{}','fixture-tiktok',now(),now(),'{"status":"completed"}');
DO $$ BEGIN
 IF has_function_privilege('anon','public.studio_3094_ventanita_render_only(jsonb,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_3094_ventanita_render_only(jsonb,text)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected public execution'; END IF;
END $$;
SET ROLE service_role;
DO $verify$
DECLARE a uuid:='70000000-0000-4000-8000-000000000003'; b uuid:='70000000-0000-4000-8000-000000000004';
 x uuid:='70000000-0000-4000-8000-000000000005'; t uuid; row_id uuid; s jsonb; r jsonb; p jsonb;
 j text; u text; v text; proof jsonb; reserve jsonb; media jsonb; key text; preview text;
BEGIN
 SELECT to_jsonb(o) INTO s FROM public.platform_outputs o WHERE id=a;
 IF NOT public.studio_3094_ventanita_render_only(s,NULL)
 OR public.studio_3094_ventanita_render_only(s,'other-group')
 OR public.studio_3094_ventanita_render_only(s||'{"publish_hold_source":"operator"}',NULL)
 OR public.studio_3094_ventanita_render_only(s||'{"do_not_publish":false}',NULL)
 OR public.studio_3094_ventanita_render_only(s||'{"scheduled_post_date":"2026-12-14T00:00:00Z"}',NULL)
 OR public.studio_3094_ventanita_render_only(jsonb_set(s,'{error_messages,Voiceover_URL}','"https://fixture.invalid/different.mp3"'),NULL)
 THEN RAISE EXCEPTION 'exact hold or media predicate regression'; END IF;
 r:=public.studio_4403_render_claim(x,'70000000-0000-4000-8000-000000000008',
 (SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=x),NULL,'{"filename":"reel-11881.mp4"}','claim');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unrelated held Reel admitted'; END IF;
 FOREACH row_id IN ARRAY ARRAY[a,b] LOOP
   SELECT to_jsonb(o) INTO s FROM public.platform_outputs o WHERE id=row_id;
   t:=CASE WHEN row_id=a THEN '70000000-0000-4000-8000-000000000009'::uuid ELSE '70000000-0000-4000-8000-000000000010'::uuid END;
   p:=jsonb_build_object('filename',s->>'output_filename');
   j:=CASE WHEN row_id=a THEN 'job-20261213150000-12345678-1234567890abcdef1234567890abcdef' ELSE 'job-20261213150000-12345678-2234567890abcdef1234567890abcdef' END;
   u:='http://127.0.0.1:3333/status/'||j;
   v:='http://127.0.0.1:3333/out/managed-v1-'||j||'-1234567890abcdef1234567890abcdef.mp4';
   r:=public.studio_4403_render_claim(row_id,t,s,NULL,p,'claim');
   IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'held independent claim rejected %',r; END IF;
   r:=public.studio_4403_render_claim(row_id,t,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=row_id),NULL,p,'attach',j,u,v);
   IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'held attach rejected %',r; END IF;
   r:=public.studio_4403_render_harvest(row_id,t,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=row_id),'verify');
   IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'held harvest rejected %',r; END IF;
   proof:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',t,'job_id',j,
    'filename',split_part(v,'/',5),'status','completed','artifact',jsonb_build_object('sha256',repeat('a',64),'size_bytes',2000));
   reserve:=jsonb_build_object('sha256',repeat('a',64),'size_bytes',2000,'filename',s->>'output_filename',
    'folder_id','fixture-folder-id','drive_id','fixture-drive-id');
   r:=public.studio_4403_render_harvest(row_id,t,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=row_id),'reserve',proof,reserve);
   IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'held reserve rejected %',r; END IF;
   key:='studio/previews/'||(s->>'airtable_record_id')||'/jobs/'||j||'.mp4';
   preview:='https://fixture.invalid/'||key;
   media:=jsonb_build_object('version',1,'job_id',j,'drive_file_id','fixture-drive-id','preview_url',preview,
    'sha256',repeat('a',64),'size_bytes',2000,'contract','{}'::jsonb,'encoded','{}'::jsonb,
    'renderer_terminal_proof',proof,'r2_preview_proof',jsonb_build_object('schema','studio.r2-render-preview.1',
    'key',key,'sha256',repeat('a',64),'size_bytes',2000));
   r:=public.studio_4403_render_harvest(row_id,t,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=row_id),
    'finalize',proof,reserve,media,key,preview);
   IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'held finalize rejected %',r; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE id=row_id AND render_status='Rendered'
    AND output_status='Ready for Review' AND do_not_publish IS TRUE AND publish_hold_source='pipeline'
    AND publish_hold_reason='Voiceover URL missing; repair before rendering.' AND auto_publish_enabled IS FALSE
    AND publish_status='Not Ready' AND published_at IS NULL)
   THEN RAISE EXCEPTION 'publication fence or output identity changed'; END IF;
 END LOOP;
END $verify$;
RESET ROLE;
SELECT 'VENTANITA_RENDER_ONLY_CONTRACT_PASS' AS proof;
