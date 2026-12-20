-- #4874: parent-evidenced fanout only; no-parent I4 requests are a separate recovery stage.
-- #5098: one guarded discovery request, same three independent top-eight lanes.
-- No broad global LIMIT, no admission or mutation authority. Preserve the Map
-- union's first position and last matching lane's idea embed. Deterministic ID
-- tie-break applies only where the previous ordering was otherwise undefined.
CREATE OR REPLACE FUNCTION public.studio_guarded_production_discovery()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
WITH selected AS (
  SELECT p.id, p.airtable_record_id,
         p.publish_status->>'Studio_Approval_Recovery_Last_Attempt_At' AS attempt, p.updated_at
  FROM public.production_requests p
  JOIN public.idea_candidates i ON i.id=p.idea_candidate_id
  WHERE i.status='Promoted'
    AND i.payload->>'Promoted_Content_Record_ID' ~ '^rec[A-Za-z0-9]{14}$'
    AND i.payload->'Content Items'=jsonb_build_array(i.payload->>'Promoted_Content_Record_ID')
    AND p.request_status='Submitted' AND p.publish_status->>'Active'='true'
    AND (p.publish_status->>'Test_Run_ID' IS NULL OR p.publish_status->>'Test_Run_ID'='')
    AND p.production_job->>'step'='stamp' AND p.production_job->'selected_photo_identity' IS NOT NULL
  ORDER BY attempt ASC NULLS FIRST,p.updated_at ASC NULLS LAST,p.id ASC LIMIT 8
), library AS (
  SELECT p.id,p.airtable_record_id,
         p.publish_status->>'Studio_Approval_Recovery_Last_Attempt_At' AS attempt,p.updated_at
  FROM public.production_requests p
  JOIN public.idea_candidates i ON i.id=p.idea_candidate_id
  WHERE i.status='Promoted'
    AND i.payload->>'Promoted_Content_Record_ID' ~ '^rec[A-Za-z0-9]{14}$'
    AND i.payload->'Content Items'=jsonb_build_array(i.payload->>'Promoted_Content_Record_ID')
    AND p.request_status='Submitted' AND p.publish_status->>'Active'='true'
    AND (p.publish_status->>'Test_Run_ID' IS NULL OR p.publish_status->>'Test_Run_ID'='')
    AND p.production_job->>'step'='stamp' AND p.production_job->>'route'='uploaded:photo_sequence'
    AND p.production_notes LIKE 'origin=autonomous cited_trend=library%'
  ORDER BY attempt ASC NULLS FIRST,p.updated_at ASC NULLS LAST,p.id ASC LIMIT 8
), ordinary AS (
  SELECT p.id,p.airtable_record_id,
         p.publish_status->>'Studio_Approval_Recovery_Last_Attempt_At' AS attempt,p.updated_at
  FROM public.production_requests p
  JOIN public.idea_candidates i ON i.id=p.idea_candidate_id
  WHERE i.status='Promoted'
    AND i.payload->>'Promoted_Content_Record_ID' ~ '^rec[A-Za-z0-9]{14}$'
    AND i.payload->'Content Items'=jsonb_build_array(i.payload->>'Promoted_Content_Record_ID')
    AND p.request_status='Submitted' AND p.publish_status->>'Active'='true'
    AND (p.publish_status->>'Test_Run_ID' IS NULL OR p.publish_status->>'Test_Run_ID'='')
    AND p.production_job->>'step'='stamp' AND p.production_job->>'route'='uploaded:photo_sequence'
    AND (p.production_notes='origin=autonomous' OR ((rtrim(split_part(p.production_notes,chr(10),1),chr(13))='origin=prepare-to-review') AND p.production_job->>'detail'='Waiting for complete committed platform destination handoff'
      AND (NULLIF(p.publish_status->>'Studio_Approval_Recovery_Last_Attempt_At','') IS NULL OR p.publish_status->>'Studio_Approval_Recovery_Last_Attempt_At' < to_char(now() AT TIME ZONE 'UTC' - interval '30 minutes','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))))
  ORDER BY attempt ASC NULLS FIRST,p.updated_at ASC NULLS LAST,p.id ASC LIMIT 8
), picked AS (
  SELECT id,airtable_record_id,1 AS lane,row_number() OVER(ORDER BY attempt ASC NULLS FIRST,updated_at ASC NULLS LAST,id ASC) AS pos FROM selected
  UNION ALL
  SELECT id,airtable_record_id,2,row_number() OVER(ORDER BY attempt ASC NULLS FIRST,updated_at ASC NULLS LAST,id ASC) FROM library
  UNION ALL
  SELECT id,airtable_record_id,3,row_number() OVER(ORDER BY attempt ASC NULLS FIRST,updated_at ASC NULLS LAST,id ASC) FROM ordinary
), ordered AS (
  SELECT id,airtable_record_id,lane,min(lane*100+pos) OVER(PARTITION BY airtable_record_id) AS first_pos
  FROM picked
), dedup AS (
  SELECT DISTINCT ON(airtable_record_id) id,airtable_record_id,lane,first_pos
  FROM ordered ORDER BY airtable_record_id,lane DESC
)
SELECT coalesce(jsonb_agg(
  jsonb_build_object('airtable_record_id',p.airtable_record_id,'request_status',p.request_status,
    'production_notes',p.production_notes,
    -- Initial ownership proof consumes these job/identity fields only. Exact
    -- post-admission reads still use the authoritative full request.
    'production_job',jsonb_build_object(
      'schema_version',p.production_job->'schema_version','step',p.production_job->'step',
      'job_id',p.production_job->'job_id','error',p.production_job->'error','detail',p.production_job->'detail',
      'heal',jsonb_build_object('recovery_class',p.production_job#>'{heal,recovery_class}',
                                'selected_photo_escalation',p.production_job#>'{heal,selected_photo_escalation}'),
      'selected_photo_identity',CASE WHEN jsonb_typeof(p.production_job->'selected_photo_identity')='object'
        THEN (SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) FROM jsonb_each(p.production_job->'selected_photo_identity')
              WHERE key IN ('production_request_id','selection_revision','selected_ids'))
        ELSE p.production_job->'selected_photo_identity' END),
    'publish_status',jsonb_build_object(
      'idea_candidate_airtable_id',p.publish_status->'idea_candidate_airtable_id',
      'Idea_Candidate',p.publish_status->'Idea_Candidate',
      'promoted_content_airtable_id',p.publish_status->'promoted_content_airtable_id',
      'Created_At',p.publish_status->'Created_At','Submitted_At',p.publish_status->'Submitted_At',
      'Studio_Approval_Recovery_Last_Attempt_At',p.publish_status->'Studio_Approval_Recovery_Last_Attempt_At'),
    'created_at',p.created_at,'updated_at',p.updated_at,
    'idea_candidates',CASE WHEN d.lane>1 AND i.airtable_record_id IS NOT NULL
      THEN jsonb_build_object('airtable_record_id',i.airtable_record_id) ELSE NULL END)
  ORDER BY d.first_pos),'[]'::jsonb)
FROM dedup d JOIN public.production_requests p ON p.id=d.id
LEFT JOIN public.idea_candidates i ON d.lane>1 AND i.id=p.idea_candidate_id;
$$;
REVOKE ALL ON FUNCTION public.studio_guarded_production_discovery() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_guarded_production_discovery() TO service_role;
NOTIFY pgrst, 'reload schema';
