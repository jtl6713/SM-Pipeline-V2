-- Exact, read-only, compact terminal census. No output JSON or URLs returned.
CREATE OR REPLACE FUNCTION public.studio_4891_terminal_consumer_census(p_jobs jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO '' SET statement_timeout TO '8s'
AS $$
DECLARE n integer; uniq integer; invalid integer; refs bigint; max_refs bigint; pre jsonb; review_clear boolean;
BEGIN
 IF jsonb_typeof(p_jobs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_jobs) NOT BETWEEN 1 AND 1024 THEN RAISE EXCEPTION 'terminal_census_input_size'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_jobs) j WHERE jsonb_typeof(j) IS DISTINCT FROM 'object'
 OR coalesce(j->>'jobId','') !~ '^job-[A-Za-z0-9_-]{8,150}$' OR coalesce(j->>'status','') NOT IN ('completed','failed')
 OR (SELECT count(*) FROM jsonb_object_keys(j))<>2) THEN RAISE EXCEPTION 'terminal_census_input_identity'; END IF;
 SELECT count(*),count(DISTINCT j->>'jobId') INTO n,uniq FROM jsonb_array_elements(p_jobs) j;
 IF n<>uniq THEN RAISE EXCEPTION 'terminal_census_duplicate'; END IF;
 pre:=public.studio_4403_pretrial_inventory();
 SELECT NOT EXISTS(SELECT 1 FROM public.rendering_review_jobs LIMIT 1) INTO review_clear;
 WITH wanted AS (SELECT j->>'jobId' AS job_id,j->>'status' AS status FROM jsonb_array_elements(p_jobs) j),
 matched AS (
   SELECT w.job_id,count(o.id) AS refs,
    count(o.id) FILTER (WHERE NOT (
      (w.status='completed' AND coalesce(o.render_status,'')='Rendered' AND coalesce(o.final_file_url,'')<>'' AND coalesce(o.studio_preview_url,'')<>'')
      OR (w.status='failed' AND coalesce(o.render_status,'')='Failed' AND coalesce(o.final_file_url,'')='' AND coalesce(o.studio_preview_url,'')='')
    )) AS invalid
   FROM wanted w LEFT JOIN public.platform_outputs o ON o.remotion_job_id=w.job_id GROUP BY w.job_id
 )
 SELECT coalesce(sum(m.refs),0),coalesce(sum(m.invalid),0),coalesce(max(m.refs),0) INTO refs,invalid,max_refs FROM matched m;
 RETURN jsonb_build_object('schema','studio.terminal-consumer-census.1','read_only',true,'input_jobs',n,
  'canonical_refs',refs,'invalid_refs',invalid,'max_refs_per_job',max_refs,'pretrial',pre,'review_clear',review_clear);
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_terminal_consumer_census(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_terminal_consumer_census(jsonb) TO service_role;
