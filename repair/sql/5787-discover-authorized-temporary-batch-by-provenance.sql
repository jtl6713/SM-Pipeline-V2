-- #5787: replace the incomplete historical roster with verified batch provenance.
-- Applies only to the owner-authorized December 31 creation burst. No business
-- rows are changed, no holds lifted, and the existing release transaction
-- continues to enforce revision, media, ownership and request safety.
DO $migration$
DECLARE
  current_definition text := pg_get_functiondef('public.studio_temporary_manual_batch_candidates_5787()'::regprocedure);
  replacement text := $replacement$CREATE OR REPLACE FUNCTION public.studio_temporary_manual_batch_candidates_5787()
 RETURNS TABLE(idea_id text, profile_id text, request_id text, idea_revision timestamp with time zone, request_revision timestamp with time zone, mode text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select i.airtable_record_id,c.airtable_record_id,p.airtable_record_id,i.updated_at,p.updated_at,i.production_mode
  from public.idea_candidates i
  join public.content_profiles c on c.id=i.content_profile_id
    and c.airtable_record_id in ('recF7UAn0LkMZZrWZ','recgtK8Z7eNADNtVy','recpNlNn6U6eq0M9r','recT2rbKX3MF7cVFU')
  join public.production_requests p on p.idea_candidate_id=i.id
  where c.active and c.platform_setup->>'Autonomous_Produce_Enabled'='true'
    and i.created_at between '2026-12-31T05:47:50.674619Z' and '2026-12-31T05:58:48.346662Z'
    and p.created_at between i.created_at and i.created_at+interval '60 seconds'
    and p.publish_status->'Created_By'=jsonb_build_array('recaKAksAFrEv21RO')
    and p.production_notes like '%Await owner-supplied or owner-selected imagery before Production.%'
    and i.payload->>'Production_Content_Type'='Vertical Short Video'
    and p.publish_status->>'Master_Content_Type'='Vertical Short Video'
    and p.publish_status->'Target_Platforms'='["Instagram","Facebook","TikTok","YouTube"]'::jsonb
    and i.production_source='idea' and i.status in ('Generated','Approved')
    and coalesce(i.payload->>'Studio_Hold_At','')='' and coalesce(i.payload->>'Test_Run_ID','')=''
    and coalesce(i.payload->>'Promoted_Content_Record_ID','')=''
    and p.request_status='Draft' and p.master_asset_status='Ready'
    and p.output_plan_status='Needs Plan' and p.promoted_content_item_id is null
    and p.publish_status->>'Active'='true' and coalesce(p.publish_status->>'Test_Run_ID','')=''
    and ((i.production_mode='manual' and i.status='Generated'
          and not exists (select 1 from public.studio_idea_mode_audit a where a.idea_id=i.id and a.next_mode='manual' and a.created_at > '2026-12-31T19:06:00Z'))
      or (i.production_mode='automatic' and i.payload->'Studio_Temporary_Manual_Release_5787'->>'request_id'=p.airtable_record_id))
  order by i.updated_at asc limit 4;
$function$
$replacement$;
BEGIN
  IF current_definition = replacement THEN RETURN; END IF;
  IF md5(current_definition) <> 'ae89911a19da1940e5c55decba95cfcc' THEN
    RAISE EXCEPTION 'Temporary manual candidate definition changed; refusing to overwrite';
  END IF;
  EXECUTE replacement;
  IF NOT has_function_privilege('service_role','public.studio_temporary_manual_batch_candidates_5787()','EXECUTE')
     OR has_function_privilege('anon','public.studio_temporary_manual_batch_candidates_5787()','EXECUTE')
     OR has_function_privilege('authenticated','public.studio_temporary_manual_batch_candidates_5787()','EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected candidate discovery privileges';
  END IF;
END
$migration$;
