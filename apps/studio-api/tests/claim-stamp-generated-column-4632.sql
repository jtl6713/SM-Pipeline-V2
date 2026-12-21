\set ON_ERROR_STOP on
-- Reuse the original ledger contract on the same disposable database.
\ir render-claim-ledger-4403.sql
ALTER TABLE public.platform_outputs ADD COLUMN selected_assets jsonb,
 ADD COLUMN render_clip_list_text text GENERATED ALWAYS AS (render_clip_list::text) STORED;
\ir ../migrations/20261215_claim_stamp_fence_4632.sql
INSERT INTO public.platform_outputs(id,content_item_id,render_status,output_status,publish_status,output_filename,error_messages,render_clip_list,selected_assets,airtable_record_id)
 VALUES
 ('10000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000004','Ready for Render','In Production','Not Ready','out-10.mp4','{}','[{"id":"original"}]','{"source":"original"}','rec00000000000010'),
 ('10000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000004','Ready for Render','In Production','Not Ready','out-11.mp4','{}','[]','{}','rec00000000000011');
-- Show the previous guard rejecting a harmless update on the real schema.
SET ROLE service_role;
DO $repro$
DECLARE a uuid:='10000000-0000-4000-8000-000000000010';
 token uuid:='30000000-0000-4000-8000-000000000012';
 r jsonb;
BEGIN
 r:=public.studio_4403_render_claim(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),NULL,'{"filename":"out-10.mp4"}','claim');
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'fixture claim failed %',r; END IF;
 BEGIN
 UPDATE public.platform_outputs SET updated_at=clock_timestamp() WHERE id=a;
 RAISE EXCEPTION 'old false positive not reproduced';
 EXCEPTION WHEN check_violation THEN
 IF SQLERRM IS DISTINCT FROM '4632 active render source package is immutable' THEN RAISE; END IF;
 END;
END $repro$;
RESET ROLE;
\ir ../migrations/20261215_claim_stamp_generated_column_4632.sql
SET ROLE service_role;
DO $test$
DECLARE a uuid:='10000000-0000-4000-8000-000000000010';
 b uuid:='10000000-0000-4000-8000-000000000011';
 token uuid:='30000000-0000-4000-8000-000000000012';
 j text:='job-20261215200000-12345678-1234567890abcdef1234567890abcdef';
 u text; v text; p jsonb:='{"filename":"out-10.mp4"}'; r jsonb; proof jsonb; before_row jsonb;
BEGIN
 u:='http://127.0.0.1:3333/status/'||j;
 v:='http://127.0.0.1:3333/out/managed-v1-'||j||'-1234567890abcdef1234567890abcdef.mp4';
 r:=public.studio_4403_render_claim(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),NULL,p,'claim');
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'fixture claim failed %',r; END IF;
 UPDATE public.platform_outputs SET updated_at=clock_timestamp() WHERE id=a;
 UPDATE public.platform_outputs SET render_status='Ready for Render' WHERE id=a;
 IF (SELECT render_clip_list_text FROM public.platform_outputs WHERE id=a) IS DISTINCT FROM (SELECT render_clip_list::text FROM public.platform_outputs WHERE id=a) THEN RAISE EXCEPTION 'derived text mismatch'; END IF;
 BEGIN
 UPDATE public.platform_outputs SET render_clip_list='[{"id":"changed"}]' WHERE id=a;
 RAISE EXCEPTION 'claimed source overwrite allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 r:=public.studio_4403_render_claim(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),NULL,p,'attach',j,u,v);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'fixture attach failed %',r; END IF;
 SELECT to_jsonb(o) INTO before_row FROM public.platform_outputs o WHERE id=a;
 BEGIN
 UPDATE public.platform_outputs SET selected_assets='{"source":"changed"}',render_status='Ready for Render' WHERE id=a;
 RAISE EXCEPTION 'restamp overwrite allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.platform_outputs SET render_status='Waiting in Render Queue' WHERE id=a;
 RAISE EXCEPTION 'status regression allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF (SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a) IS DISTINCT FROM before_row
 THEN RAISE EXCEPTION 'rejected writes mutated row'; END IF;
 UPDATE public.platform_outputs SET publish_hold_reason='operator safety hold' WHERE id=a;
 IF (SELECT publish_hold_reason FROM public.platform_outputs WHERE id=a) IS DISTINCT FROM 'operator safety hold'
 THEN RAISE EXCEPTION 'safety hold not preserved'; END IF;
 UPDATE public.platform_outputs SET publish_hold_reason=NULL WHERE id=a;
 UPDATE public.platform_outputs SET selected_assets='{"source":"new"}',render_clip_list='[{"id":"new"}]' WHERE id=b;
 IF (SELECT render_clip_list_text FROM public.platform_outputs WHERE id=b) IS DISTINCT FROM '[{"id": "new"}]'
 THEN RAISE EXCEPTION 'unclaimed sibling blocked'; END IF;
 proof:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','claim_id',token,'job_id',j,
 'filename',split_part(v,'/',5),'status','failed','artifact',NULL);
 r:=public.studio_4403_render_harvest(a,token,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a),'fail',proof);
 IF r->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'ordinary terminal settlement blocked %',r; END IF;
 IF (SELECT state FROM public.studio_render_claims_4403 WHERE claim_id=token) IS DISTINCT FROM 'settled'
 THEN RAISE EXCEPTION 'claim not settled'; END IF;
END $test$;
RESET ROLE;
SELECT '4632_GENERATED_COLUMN_CLAIM_FENCE_PASS' AS proof;
