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
 final_file_url text,studio_preview_url text,render_clip_list jsonb,updated_at timestamptz DEFAULT now());
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT,UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261209_render_claim_ledger_4403.sql
INSERT INTO public.platform_outputs(id,content_item_id,render_status,output_status,publish_status,output_filename,error_messages,render_clip_list)
 SELECT ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 '20000000-0000-4000-8000-000000000001','Ready for Render','In Production','Not Ready','out-'||n||'.mp4',
 '{"preserve":"untouched"}','[{"id":"original"}]'::jsonb FROM generate_series(1,3)n;
DO $$ BEGIN
 IF has_table_privilege('anon','public.studio_render_claims_4403','SELECT') OR
 has_table_privilege('authenticated','public.studio_render_claims_4403','INSERT') OR
 has_function_privilege('anon','public.studio_4403_render_claim(uuid,uuid,jsonb,text,jsonb,text,text,text,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected public grant'; END IF;
END $$;
SET ROLE service_role;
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
 r:=public.studio_4403_render_claim(c,third,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=c),NULL,'{"filename":"out-3.mp4"}','claim');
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
RESET ROLE;
SELECT '4403_RENDER_CLAIM_CONTRACT_PASS' AS proof;
