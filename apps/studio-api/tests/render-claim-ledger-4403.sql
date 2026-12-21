\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY,content_item_id uuid,content_profile_id uuid,
 remotion_job_id text,error_messages jsonb,render_status text,output_status text,
 review_status text,publish_status text,production_approved_at timestamptz,published_at timestamptz,
 studio_scheduled_at timestamptz,auto_publish_enabled boolean,platform_post_url text,test_run_id text,
 publish_hold_reason text,do_not_publish boolean,output_filename text,remotion_props jsonb,
 airtable_record_id text,final_file_storage_status text,final_file_url text,studio_preview_url text,render_clip_list jsonb,render_total_frames integer,aspect_ratio text,updated_at timestamptz DEFAULT now());
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT,UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261209_render_claim_ledger_4403.sql
INSERT INTO public.platform_outputs(id,content_item_id,render_status,output_status,publish_status,output_filename,error_messages,render_clip_list,airtable_record_id)
 SELECT ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 '20000000-0000-4000-8000-000000000001','Ready for Render','In Production','Not Ready','out-'||n||'.mp4',
 '{"preserve":"untouched"}','[{"id":"original"}]'::jsonb,'rec'||lpad(n::text,14,'0') FROM generate_series(1,3)n;
DO $$ BEGIN
 IF has_table_privilege('anon','public.studio_render_claims_4403','SELECT') OR
 has_table_privilege('authenticated','public.studio_render_claims_4403','INSERT') OR
 has_function_privilege('anon','public.studio_4403_render_harvest(uuid,uuid,jsonb,text,jsonb,jsonb,jsonb,text,text)','EXECUTE') OR
 has_function_privilege('anon','public.studio_4403_render_claim(uuid,uuid,jsonb,text,jsonb,text,text,text,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected public grant'; END IF;
END $$;
INSERT INTO public.platform_outputs(id,content_item_id,render_status,output_status,publish_status,output_filename,error_messages,airtable_record_id)
 SELECT ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 '20000000-0000-4000-8000-000000000002','Ready for Render','In Production','Not Ready','out-'||n||'.mp4',
 '{}'::jsonb,'rec'||lpad(n::text,14,'0') FROM generate_series(4,7)n;
INSERT INTO public.platform_outputs(id,content_item_id,render_status,output_status,publish_status,output_filename,error_messages,airtable_record_id,aspect_ratio)
 VALUES('10000000-0000-4000-8000-000000000008','20000000-0000-4000-8000-000000000001','Ready for Render','In Production','Not Ready','out-8.mp4','{"Composition_ID":"test","preserve":"target"}','rec00000000000008','9:16');
UPDATE public.platform_outputs SET aspect_ratio='9:16',render_total_frames=300,
 error_messages=error_messages||'{"Composition_ID":"test"}' WHERE id='10000000-0000-4000-8000-000000000003';
SET ROLE service_role;
DO $group_test$
DECLARE a uuid:='10000000-0000-4000-8000-000000000004'; b uuid:='10000000-0000-4000-8000-000000000005';
 c uuid:='10000000-0000-4000-8000-000000000006'; d uuid:='10000000-0000-4000-8000-000000000007';
 t1 uuid:='30000000-0000-4000-8000-000000000004'; t2 uuid:='30000000-0000-4000-8000-000000000005';
 g text:='20000000-0000-4000-8000-000000000002|same-composition|9:16';
 g2 text:='20000000-0000-4000-8000-000000000002|other-composition|9:16';
 r jsonb; marker jsonb; props jsonb;
BEGIN
 r:=public.studio_4403_render_claim(a,t1,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),g,'{"filename":"out-4.mp4"}','claim');
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'group ordinary claim failed %',r; END IF;
 marker:=jsonb_build_object('Studio_Selected_Photo_Render_Claim',jsonb_build_object('state','claimed','claim_id',t2));
 props:=jsonb_build_object('studio_selected_photo_admission_v1',jsonb_build_object('claim_id',t2,'shared_group_key',g));
 BEGIN
 UPDATE public.platform_outputs SET error_messages=marker,remotion_props=props WHERE id=b;
 RAISE EXCEPTION 'selected-photo contender admitted over ordinary owner';
 EXCEPTION WHEN check_violation THEN NULL; END;
 -- A distinct composition retains independent capacity.
 props:=jsonb_set(props,'{studio_selected_photo_admission_v1,shared_group_key}',to_jsonb(g2));
 UPDATE public.platform_outputs SET error_messages=marker,remotion_props=props WHERE id=b;
 BEGIN
 r:=public.studio_4403_render_claim(c,'30000000-0000-4000-8000-000000000006',(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=c),g2,'{"filename":"out-6.mp4"}','claim');
 RAISE EXCEPTION 'ordinary contender admitted over selected-photo owner';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=c) THEN RAISE EXCEPTION 'rejected claim transaction leaked'; END IF;
 BEGIN
 UPDATE public.platform_outputs SET error_messages=marker,remotion_props=props WHERE id=d;
 RAISE EXCEPTION 'second selected-photo contender admitted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 -- Generic metadata and attaching the same group remain permitted;
 -- erasing or changing a pending group's identity does not.
 UPDATE public.platform_outputs SET error_messages=error_messages||'{"preserve":"metadata"}' WHERE id=b;
 BEGIN
 UPDATE public.platform_outputs SET remotion_props=remotion_props-'studio_selected_photo_admission_v1' WHERE id=b;
 RAISE EXCEPTION 'selected-photo group removed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.platform_outputs SET remotion_props=jsonb_set(remotion_props,'{studio_selected_photo_admission_v1,shared_group_key}',to_jsonb(g)) WHERE id=b;
 RAISE EXCEPTION 'selected-photo group changed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.platform_outputs SET error_messages=error_messages-'Studio_Selected_Photo_Render_Claim' WHERE id=b;
 RAISE EXCEPTION 'selected-photo claim removed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.platform_outputs SET error_messages=jsonb_set(error_messages,'{Studio_Selected_Photo_Render_Claim,state}','"attached"') WHERE id=b;
 IF (SELECT error_messages->'Studio_Selected_Photo_Render_Claim'->>'state' FROM public.platform_outputs WHERE id=b) IS DISTINCT FROM 'attached'
 THEN RAISE EXCEPTION 'exact selected-photo attach rejected'; END IF;
 -- Unshared jobs are not blocked by an unrelated group.
 r:=public.studio_4403_render_claim(d,'30000000-0000-4000-8000-000000000007',(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=d),NULL,'{"filename":"out-7.mp4"}','claim');
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'unshared claim blocked %',r; END IF;
END $group_test$;
DO $test$
DECLARE a uuid:='10000000-0000-4000-8000-000000000001'; b uuid:='10000000-0000-4000-8000-000000000002';
 c uuid:='10000000-0000-4000-8000-000000000003'; token uuid:='30000000-0000-4000-8000-000000000001';
 rival uuid:='30000000-0000-4000-8000-000000000002'; third uuid:='30000000-0000-4000-8000-000000000003';
 g text:='20000000-0000-4000-8000-000000000001|shared';
 j text:='job-20261209200000-12345678-1234567890abcdef1234567890abcdef';
 u text; v text; p jsonb:='{"filename":"out-1.mp4","durationInFrames":300}'; q jsonb:='{"filename":"out-2.mp4"}'; r jsonb;
 snapshot jsonb; proof jsonb;
BEGIN
 u:='http://127.0.0.1:3333/status/'||j; v:='http://127.0.0.1:3333/out/managed-v1-'||j||'-1234567890abcdef1234567890abcdef.mp4';
 SELECT to_jsonb(o) INTO snapshot FROM public.platform_outputs o WHERE id=a;
 r:=public.studio_4403_render_claim(a,token,snapshot,g,p,'claim');
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'claim failed %',r; END IF;
 SELECT to_jsonb(o) INTO snapshot FROM public.platform_outputs o WHERE id=a;
 IF snapshot->'error_messages'->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'claimed' THEN RAISE EXCEPTION 'pending marker absent'; END IF;
 BEGIN
 UPDATE public.platform_outputs SET error_messages=error_messages-'Studio_R4_Render_Claim_4403' WHERE id=a;
 RAISE EXCEPTION 'legacy marker deletion allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.platform_outputs SET error_messages=error_messages||'{"Studio_Selected_Photo_Render_Claim":{"state":"claimed"}}' WHERE id=a;
 RAISE EXCEPTION 'competing selected-photo claim allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.platform_outputs SET error_messages=error_messages||'{"Studio_Scoped_Mix_4324":{"state":"claimed"}}' WHERE id=a;
 RAISE EXCEPTION 'competing scoped mix allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.platform_outputs SET final_file_url='https://example.invalid/other.mp4' WHERE id=a;
 RAISE EXCEPTION 'competing shared artifact allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.platform_outputs SET remotion_job_id='unkeyed-duplicate' WHERE id=a;
 RAISE EXCEPTION 'unconfirmed provider binding allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 r:=public.studio_4403_render_claim(a,token,snapshot,g,p,'claim');
 IF r->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'exact replay failed'; END IF;
 UPDATE public.platform_outputs SET publish_hold_reason='operator_hold' WHERE id=a;
 r:=public.studio_4403_render_claim(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),g,p,'claim');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'held claim replay admitted'; END IF;
 UPDATE public.platform_outputs SET publish_hold_reason=NULL WHERE id=a;
 SELECT to_jsonb(o) INTO snapshot FROM public.platform_outputs o WHERE id=a;
 r:=public.studio_4403_render_claim(a,rival,snapshot,g,p,'claim');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'duplicate output admitted'; END IF;
 r:=public.studio_4403_render_claim(b,rival,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=b),g,q,'claim');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'duplicate group admitted'; END IF;
 r:=public.studio_4403_render_claim(c,third,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=c),'20000000-0000-4000-8000-000000000001|other','{"filename":"out-3.mp4"}','claim');
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'unrelated output blocked'; END IF;
 UPDATE public.platform_outputs SET render_clip_list='[{"id":"changed"}]' WHERE id=a;
 r:=public.studio_4403_render_claim(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),g,p,'attach',j,u,v);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale source attached'; END IF;
 UPDATE public.platform_outputs SET render_clip_list='[{"id":"original"}]' WHERE id=a;
 SELECT to_jsonb(o) INTO snapshot FROM public.platform_outputs o WHERE id=a;
 r:=public.studio_4403_render_claim(a,token,snapshot,g,p,'attach',j,u,v);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'exact attach failed %',r; END IF;
 SELECT to_jsonb(o) INTO snapshot FROM public.platform_outputs o WHERE id=a;
 IF snapshot->>'render_status' IS DISTINCT FROM 'Rendering' OR snapshot->'error_messages'->>'preserve' IS DISTINCT FROM 'untouched' THEN RAISE EXCEPTION 'unexpected output mutation'; END IF;
 BEGIN
 UPDATE public.platform_outputs SET remotion_job_id=NULL,remotion_props=NULL,error_messages=error_messages-'Remotion_Status_URL' WHERE id=a;
 RAISE EXCEPTION 'legacy retry erased exact attached job';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.platform_outputs SET error_messages=jsonb_set(error_messages,'{Studio_R4_Render_Claim_4403,state}','"settled"') WHERE id=a;
 RAISE EXCEPTION 'unverified claim settlement allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 r:=public.studio_4403_render_claim(a,token,snapshot,g,p,'attach',j,u,v);
 IF r->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'attach replay failed'; END IF;
 proof:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',token,'job_id',j,'filename',split_part(v,'/',5),'status','failed','artifact',NULL);
 r:=public.studio_4403_render_claim(a,token,snapshot,g,p,'settle',j,u,v,proof);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'premature settle allowed'; END IF;
 UPDATE public.platform_outputs SET render_status='Failed' WHERE id=a;
 r:=public.studio_4403_render_claim(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),g,p,'settle',j,u,v,proof-'schema');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified terminal schema allowed'; END IF;
 r:=public.studio_4403_render_claim(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),g,p,'settle',j,u,v,proof);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'terminal settlement failed %',r; END IF;
 r:=public.studio_4403_render_claim(b,rival,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=b),g,q,'claim');
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'verified released group still blocked'; END IF;
END $test$;
DO $harvest$
DECLARE a uuid:='10000000-0000-4000-8000-000000000003';
 token uuid:='30000000-0000-4000-8000-000000000003';
 j text:='job-20261209200000-12345678-2234567890abcdef1234567890abcdef';
 u text; v text; p jsonb:='{"filename":"out-3.mp4"}'; r jsonb; proof jsonb; reservation jsonb;
 media jsonb; preview_key text; preview_url text; hash text:=repeat('a',64);
BEGIN
 u:='http://127.0.0.1:3333/status/'||j; v:='http://127.0.0.1:3333/out/managed-v1-'||j||'-1234567890abcdef1234567890abcdef.mp4';
 r:=public.studio_4403_render_claim(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'20000000-0000-4000-8000-000000000001|other',p,'attach',j,u,v);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'attach failed %',r; END IF;
 proof:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',token,'job_id',j,'filename',split_part(v,'/',5),'status','completed','artifact',jsonb_build_object('sha256',hash,'size_bytes',5000));
 reservation:=jsonb_build_object('drive_id','drivefile123456','folder_id','folder123456','filename','out-3.mp4','sha256',hash,'size_bytes',5000);
 r:=public.studio_4403_render_harvest(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'reserve',proof,reservation);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'reserve failed %',r; END IF;
 r:=public.studio_4403_render_harvest(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'reserve',proof,reservation||'{"drive_id":"otherdrive123456"}');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'reservation changed'; END IF;
 r:=public.studio_4403_render_harvest(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'reserve',proof,reservation);
 IF r->'claim'->'artifact_reservation' IS DISTINCT FROM reservation THEN RAISE EXCEPTION 'exact reservation replay failed'; END IF;
 preview_key:='studio/previews/rec00000000000003/jobs/'||j||'.mp4'; preview_url:='https://media.example/'||preview_key;
 media:=jsonb_build_object('version',1,'job_id',j,'drive_file_id',reservation->>'drive_id','preview_url',preview_url,
 'sha256',hash,'size_bytes',5000,'contract','{}'::jsonb,'encoded','{}'::jsonb,'renderer_terminal_proof',proof,
 'r2_preview_proof',jsonb_build_object('schema','studio.r2-render-preview.1','key',preview_key,'sha256',hash,'size_bytes',5000));
 UPDATE public.platform_outputs SET publish_hold_reason='operator' WHERE id=a;
 r:=public.studio_4403_render_harvest(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'finalize',proof,reservation,media,preview_key,preview_url);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'held output finalized'; END IF;
 UPDATE public.platform_outputs SET publish_hold_reason=NULL WHERE id=a;
 r:=public.studio_4403_render_harvest(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'finalize',proof,reservation,media||'{"sha256":"wrong"}',preview_key,preview_url);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'bad proof finalized'; END IF;
 r:=public.studio_4403_render_harvest(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'finalize',proof,reservation,media,preview_key,preview_url);
 IF r->>'accepted' IS DISTINCT FROM 'true' OR r->'claim'->>'state' IS DISTINCT FROM 'settled'
 OR r->'output'->>'output_status' IS DISTINCT FROM 'Ready for Review'
 OR r->'output'->>'publish_status' IS DISTINCT FROM 'Not Ready'
 OR r->'output'->'error_messages'->>'preserve' IS DISTINCT FROM 'untouched'
 THEN RAISE EXCEPTION 'atomic harvest finalization failed %',r; END IF;
END $harvest$;
DO $qa$
DECLARE a uuid:='10000000-0000-4000-8000-000000000003';
 token uuid:='30000000-0000-4000-8000-000000000003';
 c public.studio_render_claims_4403%ROWTYPE; o jsonb; r jsonb; receipt jsonb;
BEGIN
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=token;
 SELECT to_jsonb(x) INTO o FROM public.platform_outputs x WHERE id=a;
 receipt:=jsonb_build_object('schema','studio.render-qa.1','claim_id',token,'job_id',c.job_id,'output_id',a,
 'status','technical_verified','reason','independent_preview_sha256_match','preview_bytes_verified',true,
 'publishing_authorized',false,'creative_approval',false,'sha256',c.terminal_proof->'artifact'->>'sha256',
 'size_bytes',c.terminal_proof->'artifact'->'size_bytes','preview_key',o->'error_messages'->>'Studio_Preview_R2_Key');
 r:=public.studio_4403_record_render_qa(token,o,c.terminal_proof,receipt||'{"publishing_authorized":true}');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'publishing authority fabricated'; END IF;
 r:=public.studio_4403_record_render_qa(token,o,c.terminal_proof,receipt||'{"sha256":"wrong"}');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'false QA passed'; END IF;
 r:=public.studio_4403_record_render_qa(token,o,c.terminal_proof,receipt);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'QA receipt rejected %',r; END IF;
 IF (SELECT to_jsonb(x) FROM public.platform_outputs x WHERE id=a) IS DISTINCT FROM o THEN RAISE EXCEPTION 'QA mutated output'; END IF;
 r:=public.studio_4403_record_render_qa(token,o,c.terminal_proof,receipt);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'QA idempotency failed'; END IF;
 r:=public.studio_4403_record_render_qa(token,o,c.terminal_proof,receipt||'{"reason":"other"}');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'QA evidence overwritten'; END IF;
END $qa$;
DO $share_test$
DECLARE a uuid:='10000000-0000-4000-8000-000000000003'; b uuid:='10000000-0000-4000-8000-000000000008';
 src jsonb; dst jsonb; r jsonb; g text:='20000000-0000-4000-8000-000000000001|other';
BEGIN
 SELECT to_jsonb(o) INTO src FROM public.platform_outputs o WHERE id=a;
 SELECT to_jsonb(o) INTO dst FROM public.platform_outputs o WHERE id=b;
 UPDATE public.platform_outputs SET publish_hold_reason='operator' WHERE id=b;
 r:=public.studio_4403_share_render(a,b,src,dst,g);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale target share allowed'; END IF;
 r:=public.studio_4403_share_render(a,b,src,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=b),g);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'held target share allowed'; END IF;
 UPDATE public.platform_outputs SET publish_hold_reason=NULL WHERE id=b;
 SELECT to_jsonb(o) INTO dst FROM public.platform_outputs o WHERE id=b;
 r:=public.studio_4403_share_render(a,b,src,dst,g||'-wrong');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'wrong group share allowed'; END IF;
 r:=public.studio_4403_share_render(a,b,src,dst,g);
 IF r->>'accepted' IS DISTINCT FROM 'true' OR r->'output'->>'output_status' IS DISTINCT FROM 'Ready for Review'
 OR r->'output'->>'publish_status' IS DISTINCT FROM 'Not Ready'
 OR r->'output'->>'final_file_url' IS DISTINCT FROM src->>'final_file_url'
 OR r->'output'->'error_messages'->>'preserve' IS DISTINCT FROM 'target'
 OR r->'output'->'error_messages'->'Studio_Shared_Render_Receipt_4403'->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'shared CAS failed %',r; END IF;
 IF (SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a) IS DISTINCT FROM src
 THEN RAISE EXCEPTION 'source mutated'; END IF;
 r:=public.studio_4403_share_render(a,b,src,dst,g);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale share replay allowed'; END IF;
END $share_test$;
DO $sharedqa_test$
DECLARE b uuid:='10000000-0000-4000-8000-000000000008'; q public.studio_shared_render_qa_4403%ROWTYPE;
 c public.studio_render_claims_4403%ROWTYPE; d jsonb; receipt jsonb; r jsonb;
BEGIN
 SELECT * INTO q FROM public.studio_shared_render_qa_4403 WHERE target_id=b;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=q.source_claim_id;
 SELECT to_jsonb(o) INTO d FROM public.platform_outputs o WHERE id=b;
 IF q.target_snapshot IS DISTINCT FROM d THEN RAISE EXCEPTION 'shared QA queue not atomic'; END IF;
 receipt:=jsonb_build_object('schema','studio.shared-render-qa.1','target_id',b,'source_claim_id',c.claim_id,
 'source_output_id',q.source_id,'source_job_id',c.job_id,'status','technical_verified','reason','independent_shared_preview_sha256_match',
 'publishing_authorized',false,'creative_approval',false,'preview_bytes_verified',true,
 'sha256',c.terminal_proof->'artifact'->>'sha256','size_bytes',c.terminal_proof->'artifact'->'size_bytes',
 'preview_key',d->'error_messages'->>'Studio_Preview_R2_Key');
 r:=public.studio_4403_record_shared_qa(b,c.claim_id,d,receipt||'{"sha256":"wrong"}');
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'false shared QA accepted'; END IF;
 r:=public.studio_4403_record_shared_qa(b,c.claim_id,d,receipt);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'shared QA failed %',r; END IF;
 IF (SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=b) IS DISTINCT FROM d THEN RAISE EXCEPTION 'QA mutated target'; END IF;
 r:=public.studio_4403_record_shared_qa(b,c.claim_id,d,receipt);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'shared QA replay failed'; END IF;
END $sharedqa_test$;
RESET ROLE;
INSERT INTO public.platform_outputs(id,content_item_id,render_status,output_status,publish_status,output_filename,error_messages,airtable_record_id)
 VALUES('10000000-0000-4000-8000-000000000009','20000000-0000-4000-8000-000000000003','Ready for Render','In Production','Not Ready','out-9.mp4','{}','rec00000000000009');
SET ROLE service_role;
DO $retry_test$
DECLARE a uuid:='10000000-0000-4000-8000-000000000009'; old uuid:='30000000-0000-4000-8000-000000000009';
 new uuid:='30000000-0000-4000-8000-000000000010'; j text:='job-20261209200000-12345678-9234567890abcdef1234567890abcdef';
 u text; v text; p jsonb:='{"filename":"out-9.mp4"}'; proof jsonb; qa jsonb; r jsonb; snap jsonb;
BEGIN
 u:='http://127.0.0.1:3333/status/'||j; v:='http://127.0.0.1:3333/out/managed-v1-'||j||'-1234567890abcdef1234567890abcdef.mp4';
 r:=public.studio_4403_render_claim(a,old,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),NULL,p,'claim');
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'retry fixture claim failed %',r; END IF;
 r:=public.studio_4403_render_claim(a,old,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),NULL,p,'attach',j,u,v);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'retry fixture attach failed %',r; END IF;
 proof:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',old,'job_id',j,
 'filename',split_part(v,'/',5),'status','failed','artifact',NULL,'recovery_class','transient_child_exit_retry_exhausted');
 r:=public.studio_4403_render_harvest(a,old,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'fail',proof);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'retry fixture fail failed %',r; END IF;
 SELECT to_jsonb(o) INTO snap FROM public.platform_outputs o WHERE id=a;
 r:=public.studio_4403_rearm_failed_render(a,old,new,snap);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'retry without QA/backoff'; END IF;
 qa:=jsonb_build_object('schema','studio.render-qa.1','claim_id',old,'job_id',j,'output_id',a,
 'status','failure_observed','reason','renderer_terminal_failed','publishing_authorized',false,'creative_approval',false,'preview_bytes_verified',false);
 r:=public.studio_4403_record_render_qa(old,snap,proof,qa);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'retry QA fixture failed %',r; END IF;
 r:=public.studio_4403_rearm_failed_render(a,old,new,snap);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'retry ignored backoff'; END IF;
 -- Fixture-only passage of time.
 UPDATE public.studio_render_claims_4403 SET settled_at=clock_timestamp()-interval '11 minutes' WHERE claim_id=old;
 UPDATE public.platform_outputs SET publish_hold_reason='operator' WHERE id=a;
 r:=public.studio_4403_rearm_failed_render(a,old,new,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a));
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'held retry admitted'; END IF;
 UPDATE public.platform_outputs SET publish_hold_reason=NULL WHERE id=a;
 r:=public.studio_4403_rearm_failed_render(a,old,new,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a));
 IF r->>'accepted' IS DISTINCT FROM 'true' OR r->'claim'->>'retry_of' IS DISTINCT FROM old::text
 OR r->'output'->>'render_status' IS DISTINCT FROM 'Ready for Render'
 OR r->'output'->>'remotion_job_id' IS NOT NULL
 THEN RAISE EXCEPTION 'retry atomic reservation failed %',r; END IF;
 IF (SELECT terminal_proof FROM public.studio_render_claims_4403 WHERE claim_id=old) IS DISTINCT FROM proof
 THEN RAISE EXCEPTION 'old terminal receipt changed'; END IF;
 r:=public.studio_4403_rearm_failed_render(a,old,'30000000-0000-4000-8000-000000000011',(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a));
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'duplicate retry admitted'; END IF;
END $retry_test$;
DO $inventory_test$
DECLARE r jsonb; before_row jsonb; after_row jsonb;
BEGIN
 SELECT to_jsonb(o) INTO before_row FROM public.platform_outputs o WHERE id='10000000-0000-4000-8000-000000000005';
 r:=public.studio_4403_pretrial_inventory();
 IF r->>'schema' IS DISTINCT FROM 'studio.render-pretrial-inventory.1'
 OR r->'canonical_quiescent' IS DISTINCT FROM 'false'::jsonb
 OR r->'activation_authorized' IS DISTINCT FROM 'false'::jsonb
 OR (r->>'open_ledger')::int<1 OR (r->>'grouped_selected')::int<1
 THEN RAISE EXCEPTION 'pretrial inventory missing active ownership %',r; END IF;
 SELECT to_jsonb(o) INTO after_row FROM public.platform_outputs o WHERE id='10000000-0000-4000-8000-000000000005';
 IF before_row IS DISTINCT FROM after_row THEN RAISE EXCEPTION 'inventory wrote output'; END IF;
END $inventory_test$;
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.studio_4403_pretrial_inventory()','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4403_pretrial_inventory()','EXECUTE')
 THEN RAISE EXCEPTION 'inventory exposed'; END IF;
END $$;
SELECT '4403_RENDER_CLAIM_CONTRACT_PASS' AS proof;
