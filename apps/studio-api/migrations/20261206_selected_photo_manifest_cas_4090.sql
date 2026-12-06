-- #4090: commit exactly the completed ordered preparation receipts.
-- Do not accept the Idea or authorize publishing. Existing request + Idea only.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_4090_selected_photo_manifest_cas(
 p_request_id uuid,p_expected_request jsonb,p_idea_id uuid,
 p_expected_idea_updated_at timestamptz,p_expected_pending jsonb,p_assets jsonb
) RETURNS TABLE(request_id uuid,master_assets jsonb,updated_at timestamptz)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
 req public.production_requests%ROWTYPE;
 idea public.idea_candidates%ROWTYPE;
 pending jsonb; prep jsonb; ids jsonb; revision text; ordered_ids text;
 count_ids integer; distinct_ids integer; rev_count integer; selection_count integer;
BEGIN
 IF p_request_id IS NULL OR p_idea_id IS NULL OR p_expected_idea_updated_at IS NULL
 OR jsonb_typeof(p_expected_request) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_pending) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_assets) IS DISTINCT FROM 'array'
 OR octet_length(p_assets::text)>262144 THEN RETURN; END IF;
 SELECT p.* INTO req FROM public.production_requests p WHERE p.id=p_request_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(req) IS DISTINCT FROM p_expected_request
 OR req.idea_candidate_id IS DISTINCT FROM p_idea_id
 OR req.request_status NOT IN ('Draft','Ready') OR req.promoted_content_item_id IS NOT NULL
 OR req.production_job<>'{}'::jsonb OR coalesce(req.publish_status->>'Test_Run_ID','')<>''
 OR req.publish_status->>'Active'='false' THEN RETURN; END IF;
 SELECT i.* INTO idea FROM public.idea_candidates i WHERE i.id=p_idea_id FOR UPDATE;
 IF NOT FOUND OR idea.updated_at IS DISTINCT FROM p_expected_idea_updated_at
 OR idea.status NOT IN ('Generated','Approved')
 OR idea.production_mode='manual' OR coalesce(idea.production_source,'') NOT IN ('','idea')
 OR coalesce(idea.payload->>'Studio_Hold_At','')<>''
 OR coalesce(idea.payload->>'Studio_Photo_Wait_Status','') NOT IN ('','Not Needed')
 OR coalesce(idea.payload->>'Test_Run_ID','')<>''
 OR coalesce(idea.payload->>'Promoted_Content_Record_ID','')<>''
 THEN RETURN; END IF;
 pending:=idea.payload->'Studio_Selected_VO_Pending';
 IF pending IS DISTINCT FROM p_expected_pending
 OR pending->>'schema' IS DISTINCT FROM 'studio.selected-vo.pending.1'
 OR pending->>'status' IS DISTINCT FROM 'queued'
 OR pending->>'idea_id' IS DISTINCT FROM idea.airtable_record_id
 OR coalesce(pending->>'actor_id','') !~ '^rec[A-Za-z0-9]{14}$'
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles cp WHERE cp.id=idea.content_profile_id
 AND cp.airtable_record_id=pending->>'profile_id') THEN RETURN; END IF;
 revision:=pending->>'selection_revision'; ids:=pending->'selected_ids'; prep:=pending->'preparation';
 IF coalesce(revision,'') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
 OR pending->>'id' IS DISTINCT FROM revision OR jsonb_typeof(ids) IS DISTINCT FROM 'array'
 OR prep->>'schema' IS DISTINCT FROM 'studio.selected-vo.preparation.1'
 OR prep->>'revision' IS DISTINCT FROM revision
 OR prep->>'request_id' IS DISTINCT FROM req.airtable_record_id
 OR prep->'assets' IS DISTINCT FROM p_assets THEN RETURN; END IF;
 count_ids:=jsonb_array_length(ids);
 IF count_ids NOT BETWEEN 2 AND 10 OR jsonb_array_length(p_assets)<>count_ids THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(ids) a(v)
 WHERE jsonb_typeof(v)<>'string' OR (v #>> '{}') !~ '^rec[A-Za-z0-9]{14}$') THEN RETURN; END IF;
 SELECT string_agg(v,',' ORDER BY pos), count(DISTINCT v) INTO ordered_ids,distinct_ids
 FROM jsonb_array_elements_text(ids) WITH ORDINALITY a(v,pos);
 IF distinct_ids<>count_ids OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_assets) WITH ORDINALITY a(asset,pos)
 WHERE jsonb_typeof(asset)<>'object'
 OR asset->>'media_asset_record_id' IS DISTINCT FROM ids->>((pos-1)::integer)
 OR asset->>'order' IS DISTINCT FROM pos::text
 OR asset->>'media_kind' IS DISTINCT FROM 'photo'
 OR asset->>'authoritative_storage' IS DISTINCT FROM 'google_drive'
 OR coalesce(asset->>'id','')='' OR coalesce(asset->>'google_drive_file_id','')='')
 THEN RETURN; END IF;
 SELECT count(*) FILTER(WHERE btrim(line) LIKE '[selected-vo-revision.1]%'),
 count(*) FILTER(WHERE btrim(line) LIKE '[selected-vo-intake.1]%')
 INTO rev_count,selection_count FROM regexp_split_to_table(req.production_notes,E'\\r?\\n') a(line);
 IF rev_count<>1 OR selection_count<>1
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(req.production_notes,E'\\r?\\n') a(line)
 WHERE btrim(line)='[selected-vo-revision.1] '||revision)
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(req.production_notes,E'\\r?\\n') a(line)
 WHERE btrim(line)='[selected-vo-intake.1] '||ordered_ids) THEN RETURN; END IF;
 RETURN QUERY UPDATE public.production_requests p SET
 master_assets=p_assets,master_asset_status='Ready',
 output_plan_status='Needs Plan',output_plan='{}'::jsonb,
 variant_status='None',variant_manifest='{}'::jsonb,
 publish_status=p.publish_status||jsonb_build_object(
 'Studio_Master_Asset_Status','Ready','Studio_Master_Asset_Count',count_ids,
 'Studio_Master_Media_Assets',ids,'Updated_At',clock_timestamp()),
 updated_at=clock_timestamp()
 WHERE p.id=req.id RETURNING p.id,p.master_assets,p.updated_at;
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_manifest_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_manifest_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb) TO service_role;
COMMIT;
