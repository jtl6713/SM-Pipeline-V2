-- Isolated PostgreSQL fixture only; never run against production.
\set ON_ERROR_STOP on
CREATE TABLE public.platform_outputs (
  id uuid PRIMARY KEY,
  airtable_record_id text UNIQUE NOT NULL,
  remotion_job_id text,
  final_file_url text,
  final_file_storage_status text,
  studio_preview_url text,
  error_messages jsonb
);
INSERT INTO public.platform_outputs
SELECT md5(i::text)::uuid, 'rec'||lpad(i::text,14,'0'),
       'job-fixture-'||i, NULL, NULL, NULL, NULL
FROM generate_series(1,20000) i;
-- Duplicate render job is deliberately legal and must be protected by caller.
INSERT INTO public.platform_outputs(id,airtable_record_id,remotion_job_id)
VALUES (md5('duplicate')::uuid,'rec99999999999999','job-fixture-7');
\ir efficiency-6124-legacy-job-index.sql
ANALYZE public.platform_outputs;
DO $fixture$
DECLARE plan json;
BEGIN
  EXECUTE $q$EXPLAIN (FORMAT JSON) SELECT id,airtable_record_id,remotion_job_id,
    final_file_url,final_file_storage_status,studio_preview_url,
    error_messages->'Final_File_ID' AS drive_id,
    error_messages->'Studio_Preview_R2_Key' AS preview_key
  FROM public.platform_outputs
  WHERE remotion_job_id IN ('job-fixture-7','job-fixture-8','job-fixture-absent')
  LIMIT 25$q$ INTO plan;
  IF plan::text NOT LIKE '%platform_outputs_remotion_job_id_6124_idx%' THEN
    RAISE EXCEPTION '6124 exact projection did not use reviewed index: %', plan;
  END IF;
  IF (SELECT count(*) FROM public.platform_outputs WHERE remotion_job_id='job-fixture-7')<>2
  OR (SELECT count(*) FROM public.platform_outputs WHERE remotion_job_id='job-fixture-8')<>1
  OR (SELECT count(*) FROM public.platform_outputs WHERE remotion_job_id='job-fixture-absent')<>0
  THEN RAISE EXCEPTION '6124 fixture identity mismatch'; END IF;
END
$fixture$;
SELECT '6124 isolated index plan and duplicate/missing fixture passed' AS result;
