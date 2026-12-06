-- #4090: one atomic checkpoint for the existing selected-photo production job.
-- No queue, no external side effects, no approval or publication writes.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_4090_selected_photo_job_cas(
  p_request_id uuid, p_expected_notes text, p_expected_job jsonb,
  p_expected_idea_id uuid, p_expected_profile_id uuid, p_expected_receipt jsonb,
  p_next_job jsonb
) RETURNS TABLE(request_id uuid, production_job jsonb, updated_at timestamptz)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
  req public.production_requests%ROWTYPE;
  idea public.idea_candidates%ROWTYPE;
  receipt jsonb;
  identity jsonb;
  prior_identity jsonb;
  revision text;
  source_ids text;
  next_step text;
  revision_lines integer;
  source_lines integer;
BEGIN
  IF p_request_id IS NULL OR p_expected_idea_id IS NULL OR p_expected_profile_id IS NULL
     OR jsonb_typeof(p_expected_job) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_next_job) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_expected_receipt) IS DISTINCT FROM 'object'
     OR octet_length(p_next_job::text)>65536
     OR p_expected_notes IS NULL THEN RETURN; END IF;
  -- Serialize competing writers on the existing request and its Idea.
  SELECT p.* INTO req FROM public.production_requests p WHERE p.id=p_request_id FOR UPDATE;
  IF NOT FOUND OR req.idea_candidate_id IS DISTINCT FROM p_expected_idea_id
     OR req.production_notes IS DISTINCT FROM p_expected_notes
     OR req.production_job IS DISTINCT FROM p_expected_job
     OR req.request_status NOT IN ('Submitted','Promoted') THEN RETURN; END IF;
  SELECT i.* INTO idea FROM public.idea_candidates i WHERE i.id=req.idea_candidate_id FOR UPDATE;
  IF NOT FOUND OR idea.content_profile_id IS DISTINCT FROM p_expected_profile_id
     OR idea.status NOT IN ('Approved','Promoted')
     OR idea.production_mode='manual'
     OR coalesce(idea.production_source,'') NOT IN ('','idea')
     OR coalesce(idea.payload->>'Studio_Hold_At','')<>''
     OR coalesce(idea.payload->>'Studio_Photo_Wait_Status','') NOT IN ('','Not Needed')
     OR coalesce(idea.payload->>'Test_Run_ID','')<>'' THEN RETURN; END IF;
  receipt:=idea.payload->'Studio_Selected_VO_Receipt';
  IF receipt IS DISTINCT FROM p_expected_receipt
     OR receipt->>'schema' IS DISTINCT FROM 'studio.selected-vo.1'
     OR receipt->>'request_id' IS DISTINCT FROM req.airtable_record_id
     OR coalesce(receipt->>'actor_id','') !~ '^rec[A-Za-z0-9]{14}$'
     OR coalesce(receipt->>'accepted_at','')='' THEN RETURN; END IF;
  revision:=receipt->>'selection_revision';
  IF coalesce(revision,'') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR jsonb_typeof(receipt->'selected_ids') IS DISTINCT FROM 'array' THEN RETURN; END IF;
  IF jsonb_array_length(receipt->'selected_ids') NOT BETWEEN 2 AND 10 THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(receipt->'selected_ids') a(v)
      WHERE jsonb_typeof(v)<>'string' OR (v #>> '{}') !~ '^rec[A-Za-z0-9]{14}$') THEN RETURN; END IF;
  SELECT string_agg(v,',' ORDER BY pos),count(DISTINCT v)
    INTO source_ids,source_lines FROM jsonb_array_elements_text(receipt->'selected_ids') WITH ORDINALITY a(v,pos);
  IF source_lines<>jsonb_array_length(receipt->'selected_ids') THEN RETURN; END IF;
  SELECT count(*) FILTER(WHERE btrim(line) LIKE '[selected-vo-revision.1]%'),
         count(*) FILTER(WHERE btrim(line) LIKE '[selected-vo-intake.1]%')
    INTO revision_lines,source_lines FROM regexp_split_to_table(req.production_notes,E'\\r?\\n') a(line);
  IF revision_lines<>1 OR source_lines<>1
     OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(req.production_notes,E'\\r?\\n') a(line)
        WHERE btrim(line)='[selected-vo-revision.1] '||revision)
     OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(req.production_notes,E'\\r?\\n') a(line)
        WHERE btrim(line)='[selected-vo-intake.1] '||source_ids) THEN RETURN; END IF;
  identity:=jsonb_build_object('selection_revision',revision,'production_request_id',req.airtable_record_id,
                               'selected_ids',receipt->'selected_ids');
  prior_identity:=req.production_job->'selected_photo_identity';
  next_step:=p_next_job->>'step';
  IF p_next_job->'selected_photo_identity' IS DISTINCT FROM identity
     OR p_next_job->>'schema_version' IS DISTINCT FROM 'studio.production-job.1'
     OR coalesce(p_next_job->>'job_id','') !~ '^spj-[0-9a-f]{12}$'
     OR next_step IS NULL
     OR next_step NOT IN ('themes','audio','images','ingest','queue_crops','crops','stamp','render','done','blocked','escalated')
     OR jsonb_typeof(p_next_job->'attempt') IS DISTINCT FROM 'number'
     OR coalesce(p_next_job->>'updated_at','')='' THEN RETURN; END IF;
  -- A fresh job may be bound once. Never relabel an advanced or completed job.
  IF req.production_job='{}'::jsonb THEN
    IF next_step<>'themes' OR p_next_job->>'attempt'<>'1' THEN RETURN; END IF;
  ELSE
    IF req.production_job->>'job_id' IS DISTINCT FROM p_next_job->>'job_id'
       OR (prior_identity IS NOT NULL AND prior_identity IS DISTINCT FROM identity)
       OR (prior_identity IS NULL AND (req.production_job->>'step' IS DISTINCT FROM 'themes'
           OR req.production_job->>'attempt' IS DISTINCT FROM '1' OR next_step<>'themes'))
       OR (req.production_job->>'step'='done' AND p_next_job IS DISTINCT FROM req.production_job)
       THEN RETURN; END IF;
  END IF;
  -- No changes to approval, schedules, outputs, manifests, or acceptance.
  RETURN QUERY UPDATE public.production_requests p
    SET production_job=p_next_job,updated_at=clock_timestamp()
    WHERE p.id=req.id
    RETURNING p.id,p.production_job,p.updated_at;
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_job_cas(uuid,text,jsonb,uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_job_cas(uuid,text,jsonb,uuid,uuid,jsonb,jsonb) TO service_role;
COMMIT;
