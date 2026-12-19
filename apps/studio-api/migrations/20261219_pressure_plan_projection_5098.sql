-- #5098 Compact same-row computed projection used solely by pressure admission.
-- Preserves exact multiplicity and conservative reserve; no data mutation or table scan.
CREATE OR REPLACE FUNCTION public.studio_pressure_plan_5098(p public.production_requests)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE a jsonb := p.output_plan->'items'; n integer := 0; items jsonb := NULL;
BEGIN
  IF jsonb_typeof(a) = 'array' THEN
    n := jsonb_array_length(a);
    IF n <= 32 THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'platform', CASE WHEN jsonb_typeof(v->'platform')='string' AND octet_length(v->>'platform')<=64 THEN v->>'platform' END,
        'output_type', CASE WHEN jsonb_typeof(v->'output_type')='string' AND octet_length(v->>'output_type')<=64 THEN v->>'output_type' END
      ) ORDER BY ord), '[]'::jsonb) INTO items
      FROM jsonb_array_elements(a) WITH ORDINALITY AS e(v,ord);
    END IF;
  END IF;
  RETURN jsonb_build_object('schema',1,'count',n,'items',items,
    'job_empty',p.production_job IS NULL OR p.production_job IN ('null'::jsonb,'{}'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.studio_pressure_plan_5098(public.production_requests) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_pressure_plan_5098(public.production_requests) TO service_role;
NOTIFY pgrst,'reload schema';
