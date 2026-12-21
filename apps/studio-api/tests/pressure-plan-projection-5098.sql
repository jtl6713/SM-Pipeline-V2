\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.production_requests (output_plan jsonb, production_job jsonb);
\ir ../migrations/20261219_pressure_plan_projection_5098.sql
DO $$
DECLARE r jsonb; p public.production_requests;
BEGIN
  p.output_plan:=jsonb_build_object('items',jsonb_build_array(jsonb_build_object('platform','Instagram','output_type','Reel','manifest',repeat('x',131072)),jsonb_build_object('platform','Instagram','output_type','Reel','blob',repeat('y',131072))));
  p.production_job:=jsonb_build_object('log',repeat('z',131072));
  r:=public.studio_pressure_plan_5098(p);
  IF r IS DISTINCT FROM '{"schema":1,"count":2,"items":[{"platform":"Instagram","output_type":"Reel"},{"platform":"Instagram","output_type":"Reel"}],"job_empty":false}'::jsonb OR octet_length(r::text)>200 THEN RAISE EXCEPTION 'projection shape, multiplicity or size'; END IF;
  p.output_plan:='{"items":[null,1,{"platform":false,"output_type":{}}, {"platform":"Instagram","output_type":"Reel"}]}'::jsonb;
  p.production_job:='{}'; r:=public.studio_pressure_plan_5098(p);
  IF r->>'count'<>'4' OR (r->'items'->0) IS DISTINCT FROM '{"platform":null,"output_type":null}'::jsonb OR (r->'items'->2) IS DISTINCT FROM '{"platform":null,"output_type":null}'::jsonb OR r->>'job_empty'<>'true' THEN RAISE EXCEPTION 'malformed plan parity'; END IF;
  p.output_plan:=jsonb_build_object('items', (SELECT jsonb_agg(jsonb_build_object('platform','x','output_type',i::text)) FROM generate_series(1,33) i)); p.production_job:='null'; r:=public.studio_pressure_plan_5098(p);
  IF r->>'count'<>'33' OR r->'items' IS DISTINCT FROM 'null'::jsonb OR r->>'job_empty'<>'true' THEN RAISE EXCEPTION 'overflow count'; END IF;
  p.output_plan:=jsonb_build_object('items',jsonb_build_array(jsonb_build_object('platform',repeat('x',65),'output_type','Short'))); r:=public.studio_pressure_plan_5098(p);
  IF r->'items'->0->'platform' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'oversized string'; END IF;
  p.output_plan:='{"items":[]}'::jsonb; p.production_job:='[]'; r:=public.studio_pressure_plan_5098(p);
  IF r->'items' IS DISTINCT FROM '[]'::jsonb OR r->>'job_empty'<>'false' THEN RAISE EXCEPTION 'empty array semantics'; END IF;
  p.output_plan:='{"items":{}}'::jsonb; p.production_job:=NULL; r:=public.studio_pressure_plan_5098(p);
  IF r->>'count'<>'0' OR r->'items' IS DISTINCT FROM 'null'::jsonb OR r->>'job_empty'<>'true' THEN RAISE EXCEPTION 'nonarray semantics'; END IF;
  IF has_function_privilege('anon','public.studio_pressure_plan_5098(public.production_requests)','execute') OR has_function_privilege('authenticated','public.studio_pressure_plan_5098(public.production_requests)','execute') OR NOT has_function_privilege('service_role','public.studio_pressure_plan_5098(public.production_requests)','execute') THEN RAISE EXCEPTION 'function grants'; END IF;
END $$;
