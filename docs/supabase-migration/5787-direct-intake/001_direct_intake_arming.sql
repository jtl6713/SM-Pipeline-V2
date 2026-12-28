-- #5787. Capture exact direct-master arming in the same canonical request
-- row write, including legacy Runner compression completion. No backfill,
-- table scan, new table, query, scheduler, privilege, or admission authority.
-- Apply BEFORE the Worker starts emitting authenticated acceptance receipts.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
CREATE SCHEMA sm_handoff_sla_5787;
REVOKE ALL ON SCHEMA sm_handoff_sla_5787 FROM PUBLIC;
CREATE OR REPLACE FUNCTION sm_handoff_sla_5787.capture_direct_arming()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  k constant text := 'Studio_Direct_Upload_Acceptance';
  p constant text := 'Studio_Direct_Arming_Receipt';
  a jsonb; prior jsonb; old_proof jsonb; ids jsonb; uploads jsonb;
  source text; stamp text; asset jsonb; videos integer := 0; all_ready boolean := true;
  same_revision boolean := false;
BEGIN
  -- Trigger is observational. A malformed or unsupported receipt must not
  -- stop production. All JSON operations below are type/shape guarded.
  IF jsonb_typeof(NEW.publish_status) IS DISTINCT FROM 'object'
     OR jsonb_typeof(NEW.master_assets) IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
  IF jsonb_array_length(NEW.master_assets) NOT BETWEEN 1 AND 20 THEN
    NEW.publish_status := NEW.publish_status - k - p;
    RETURN NEW;
  END IF;
  prior := OLD.publish_status -> k;
  a := NEW.publish_status -> k;
  old_proof := OLD.publish_status -> p;
  -- Preserve missing metadata from a narrow/stale bag writer, but never an
  -- explicitly replaced receipt or a receipt for different immutable media.
  IF a IS NULL AND jsonb_typeof(prior)='object' THEN a := prior; END IF;
  IF jsonb_typeof(a) IS DISTINCT FROM 'object' THEN RETURN NEW; END IF;
  source := a ->> 'source';
  IF a ->> 'schema' IS DISTINCT FROM 'studio.direct-upload-acceptance.1'
     OR source IS NULL OR source NOT IN ('direct_vibe_upload','direct_finished_video_upload')
     OR a ->> 'request_id' IS DISTINCT FROM NEW.airtable_record_id
     OR coalesce(a ->> 'request_id','') !~ '^rec[A-Za-z0-9]{14}$'
     OR coalesce(a ->> 'idea_id','') !~ '^rec[A-Za-z0-9]{14}$'
     OR coalesce(a ->> 'profile_id','') !~ '^rec[A-Za-z0-9]{14}$'
     OR coalesce(a ->> 'actor_id','') !~ '^rec[A-Za-z0-9]{14}$'
     OR coalesce(a ->> 'selection_revision','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR coalesce(NEW.publish_status->>'idea_candidate_airtable_id',NEW.publish_status->'Idea_Candidate'->>0) IS DISTINCT FROM a->>'idea_id'
     OR coalesce(NEW.publish_status->>'content_profile_airtable_id',NEW.publish_status->'Content_Profile'->>0) IS DISTINCT FROM a->>'profile_id'
     OR coalesce(NEW.publish_status->>'Test_Run_ID','') <> ''
     OR coalesce(NEW.publish_status->>'Active','true') = 'false'
     OR coalesce(NEW.production_notes,'') ~* '\[(factory-revision-open|factory-producer-revision[^]]*state=pending)'
     OR (source='direct_vibe_upload' AND (coalesce(NEW.production_notes,'') !~* 'ez-input=vibe-cut' OR coalesce(NEW.production_notes,'') !~* '\[vibe-cut\]'))
     OR (source='direct_finished_video_upload' AND coalesce(NEW.production_notes,'') !~* '(^|[;[:space:]])origin=az-finished-video([;[:space:]]|$)')
     THEN NEW.publish_status := NEW.publish_status-k-p; RETURN NEW; END IF;
  SELECT jsonb_agg(x->'id' ORDER BY ord),jsonb_agg(x->'uploaded_at' ORDER BY ord)
    INTO ids,uploads FROM jsonb_array_elements(NEW.master_assets) WITH ORDINALITY AS m(x,ord);
  IF ids IS DISTINCT FROM a->'asset_ids' OR uploads IS DISTINCT FROM a->'upload_times'
     OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(ids) AS m(x))<>jsonb_array_length(ids)
     THEN NEW.publish_status:=NEW.publish_status-k-p; RETURN NEW; END IF;
  FOR asset IN SELECT x FROM jsonb_array_elements(NEW.master_assets) AS m(x) LOOP
    IF coalesce(asset->>'id','') !~ '^[A-Za-z0-9_-]{1,80}$'
       OR coalesce(asset->>'uploaded_at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$'
       OR asset->>'upload_status' IS DISTINCT FROM 'complete' THEN
       NEW.publish_status:=NEW.publish_status-k-p; RETURN NEW; END IF;
    IF asset->>'media_kind'='video' THEN videos:=videos+1; END IF;
    IF asset->>'compression_needed'='true'
       OR lower(coalesce(asset->>'compression_status','')) IN ('pending','queued','compressing','downloading','failed')
       OR (asset->>'media_kind'='video' AND coalesce(asset->>'compression_status','') NOT IN ('ready','skipped'))
       OR (asset->>'compression_status'='ready' AND asset->>'compression_provider'='adobe-media-encoder'
           AND CASE WHEN jsonb_typeof(asset->'size_bytes')='number' THEN (asset->>'size_bytes')::numeric>99614720 ELSE true END)
       THEN all_ready:=false; END IF;
    IF source='direct_vibe_upload' THEN
      IF asset->>'media_kind' IS DISTINCT FROM 'video' OR coalesce(asset->>'google_drive_file_id','')=''
         OR coalesce(asset->>'media_asset_record_id','') !~ '^rec[A-Za-z0-9]{14}$'
         OR NEW.master_asset_status IS DISTINCT FROM 'Ready' OR coalesce(NEW.publish_status->>'Studio_Master_Asset_Count','')<>'1' THEN all_ready:=false; END IF;
    ELSE
      IF NOT (coalesce(asset->>'url','') LIKE 'https://media.chicagoshining.com/%'
         OR (coalesce(asset->>'google_drive_file_id','')<>'' AND coalesce(asset->>'media_asset_record_id','') ~ '^rec[A-Za-z0-9]{14}$'))
         THEN all_ready:=false; END IF;
    END IF;
  END LOOP;
  IF videos<>1 OR (source='direct_vibe_upload' AND jsonb_array_length(ids)<>1)
     THEN NEW.publish_status:=NEW.publish_status-k-p; RETURN NEW; END IF;
  same_revision := jsonb_typeof(prior)='object' AND (prior-'authorized_at')=(a-'authorized_at');
  stamp := to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  IF same_revision THEN
    -- Preserve canonical authorization and previous arming even through
    -- compression/Drive retry or a temporarily unavailable dependency.
    IF coalesce(prior->>'authorized_at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$' THEN RETURN NEW; END IF;
    a:=prior;
  ELSE
    -- Never turn an existing Ready row or a replay into a new authorization.
    -- Only a new receipt accompanying the actual changed master upload can
    -- earn a database authorization timestamp.
    IF NEW.publish_status->k IS NULL OR NEW.request_status NOT IN ('Draft','Ready')
       OR NEW.master_assets IS NOT DISTINCT FROM OLD.master_assets
       OR (jsonb_typeof(prior)='object' AND prior->>'selection_revision'=a->>'selection_revision')
       THEN NEW.publish_status:=NEW.publish_status-k-p; RETURN NEW; END IF;
    a:=(a-'authorized_at')||jsonb_build_object('authorized_at',stamp);
  END IF;
  NEW.publish_status:=jsonb_set(NEW.publish_status,ARRAY[k],a,true);
  IF same_revision AND jsonb_typeof(old_proof)='object' AND old_proof->>'schema'='studio.direct-arming.1'
     AND (old_proof-'schema'-'armed_at'-'actor_id')=(a-'schema'-'actor_id')
     AND coalesce(old_proof->>'armed_at','') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$'
     THEN NEW.publish_status:=jsonb_set(NEW.publish_status,ARRAY[p],old_proof,true); RETURN NEW; END IF;
  IF all_ready AND NEW.request_status IN ('Draft','Ready','Submitted') AND
     (NOT coalesce(same_revision,false) OR OLD.master_assets IS DISTINCT FROM NEW.master_assets
       OR OLD.master_asset_status IS DISTINCT FROM NEW.master_asset_status) THEN
    NEW.publish_status:=jsonb_set(NEW.publish_status,ARRAY[p],
      (a-'schema'-'actor_id')||jsonb_build_object('schema','studio.direct-arming.1','armed_at',stamp),true);
  ELSE NEW.publish_status:=NEW.publish_status-p; END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION sm_handoff_sla_5787.capture_direct_arming() FROM PUBLIC;
-- Narrow WHEN: ordinary requests do not execute the function. This metadata
-- DDL does not rewrite rows; short lock timeout refuses a busy table.
CREATE TRIGGER studio_direct_arming_5787 BEFORE UPDATE OF master_assets, master_asset_status, publish_status
ON public.production_requests FOR EACH ROW
WHEN ((NEW.publish_status ? 'Studio_Direct_Upload_Acceptance') OR (OLD.publish_status ? 'Studio_Direct_Upload_Acceptance'))
EXECUTE FUNCTION sm_handoff_sla_5787.capture_direct_arming();
COMMIT;
