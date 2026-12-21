\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,remotion_job_id text,render_status text,final_file_url text,studio_preview_url text);
CREATE INDEX fixture_job_lookup ON public.platform_outputs(remotion_job_id);
CREATE TABLE public.rendering_review_jobs(id int PRIMARY KEY);
CREATE TABLE public.fixture_pretrial(blocked boolean);
INSERT INTO public.fixture_pretrial VALUES(false);
CREATE FUNCTION public.studio_4403_pretrial_inventory() RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('schema','studio.render-pretrial-inventory.1','read_only',true,'canonical_quiescent',NOT blocked,
  'open_ledger',CASE WHEN blocked THEN 1 ELSE 0 END,'orphan_ledger',0,'active_outputs',0,'orphan_markers',0,'grouped_selected',0,'other_unresolved',0,'ungrouped_selected',0,'ordinary_open_markers',0)
 FROM public.fixture_pretrial
$$;
\ir ../migrations/20261219_terminal_consumer_census_4891.sql
DO $$
DECLARE jobs jsonb; r jsonb;
BEGIN
 SELECT jsonb_agg(jsonb_build_object('jobId','job-fixture-'||lpad(i::text,6,'0'),'status',CASE WHEN i=862 THEN 'failed' ELSE 'completed' END) ORDER BY i) INTO jobs FROM generate_series(1,862) i;
 INSERT INTO public.platform_outputs VALUES('00000000-0000-4000-8000-000000000001','job-fixture-000001','Rendered','url-a','url-b'),('00000000-0000-4000-8000-000000000002','job-fixture-000862','Failed',NULL,NULL);
 r:=public.studio_4891_terminal_consumer_census(jobs);
 IF r->>'input_jobs'<>'862' OR r->>'canonical_refs'<>'2' OR r->>'invalid_refs'<>'0' OR r->>'review_clear'<>'true' OR r->'pretrial'->>'canonical_quiescent'<>'true' THEN RAISE EXCEPTION 'unexpected valid census'; END IF;
 UPDATE public.platform_outputs SET studio_preview_url=NULL WHERE remotion_job_id='job-fixture-000001';
 IF public.studio_4891_terminal_consumer_census(jobs)->>'invalid_refs'<>'1' THEN RAISE EXCEPTION 'missing preview not detected'; END IF;
 INSERT INTO public.rendering_review_jobs VALUES(1);
 IF public.studio_4891_terminal_consumer_census(jobs)->>'review_clear'<>'false' THEN RAISE EXCEPTION 'review job not detected'; END IF;
 UPDATE public.fixture_pretrial SET blocked=true;
 IF public.studio_4891_terminal_consumer_census(jobs)->'pretrial'->>'canonical_quiescent'<>'false' THEN RAISE EXCEPTION 'open claim not detected'; END IF;
 BEGIN
  PERFORM public.studio_4891_terminal_consumer_census(jobs||jsonb_build_array(jobs->0));
  RAISE EXCEPTION 'duplicate accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'terminal_census_duplicate' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.studio_4891_terminal_consumer_census('[{"jobId":"job-fixture-000001","status":"rendering"}]');
  RAISE EXCEPTION 'nonterminal accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'terminal_census_input_identity' THEN RAISE; END IF; END;
 IF has_function_privilege('anon','public.studio_4891_terminal_consumer_census(jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.studio_4891_terminal_consumer_census(jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.studio_4891_terminal_consumer_census(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'bad census grants'; END IF;
 RAISE NOTICE '862-job compact terminal census passes';
END $$;
