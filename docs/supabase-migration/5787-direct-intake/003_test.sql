-- Hermetic tests against the exact production migration, synthetic IDs only.
DO $$
DECLARE
  id_v text:='rec00000000000001'; id_f text:='rec00000000000002';
  id_old text:='rec00000000000003'; id_m text:='rec00000000000004';
  links jsonb:='{"idea_candidate_airtable_id":"rec00000000000005","content_profile_airtable_id":"rec00000000000006","Active":true,"Studio_Master_Asset_Count":1}';
  acceptance jsonb:='{"schema":"studio.direct-upload-acceptance.1","source":"direct_vibe_upload","request_id":"rec00000000000001","idea_id":"rec00000000000005","profile_id":"rec00000000000006","actor_id":"rec00000000000007","selection_revision":"12345678-1234-4234-8234-123456789abc","asset_ids":["asset-1"],"upload_times":["2026-12-27T12:00:00.000Z"]}';
  source_asset jsonb:='{"id":"asset-1","media_kind":"video","uploaded_at":"2026-12-27T12:00:00.000Z","upload_status":"complete","compression_status":"pending","compression_needed":true,"size_bytes":200000000,"r2_key":"original"}';
  finished_asset jsonb; proof jsonb; auth jsonb; b jsonb; k text:='Studio_Direct_Upload_Acceptance'; p text:='Studio_Direct_Arming_Receipt';
BEGIN
  INSERT INTO public.production_requests(airtable_record_id,request_status,production_notes,master_asset_status,publish_status) VALUES
   (id_v,'Draft',E'origin=ez-wizard; ez-input=vibe-cut\n[vibe-cut] {}','Uploading',links),
   (id_f,'Draft','origin=az-finished-video; ez-input=finished-video','Uploading',links),
   (id_old,'Draft','origin=az-finished-video; ez-input=finished-video','Ready',links),
   (id_m,'Draft','origin=az-finished-video; ez-input=finished-video','Uploading',links);
  UPDATE production_requests SET master_assets=jsonb_build_array(source_asset),publish_status=links||jsonb_build_object(k,acceptance) WHERE airtable_record_id=id_v;
  SELECT publish_status INTO b FROM production_requests WHERE airtable_record_id=id_v;
  auth:=b->k;
  IF auth->>'authorized_at' IS NULL OR b?p THEN RAISE EXCEPTION 'Vibe pending must have auth only'; END IF;
  -- Preservation first, compression later, as the real Runner writes.
  UPDATE production_requests SET master_asset_status='Ready',master_assets=jsonb_build_array(source_asset||'{"google_drive_file_id":"drive","media_asset_record_id":"rec00000000000008"}') WHERE airtable_record_id=id_v;
  IF (SELECT publish_status?p FROM production_requests WHERE airtable_record_id=id_v) THEN RAISE EXCEPTION 'uncompressed Vibe armed'; END IF;
  UPDATE production_requests SET master_assets=jsonb_build_array(source_asset||'{"google_drive_file_id":"drive","media_asset_record_id":"rec00000000000008","compression_status":"ready","compression_needed":false,"size_bytes":50000000}') WHERE airtable_record_id=id_v;
  SELECT publish_status->p INTO proof FROM production_requests WHERE airtable_record_id=id_v;
  IF proof->>'armed_at' IS NULL OR (proof->>'armed_at')::timestamptz<(auth->>'authorized_at')::timestamptz THEN RAISE EXCEPTION 'Vibe last event not sealed'; END IF;
  -- Same original retries do not reset the original deadline.
  UPDATE production_requests SET master_asset_status='Uploading' WHERE airtable_record_id=id_v;
  UPDATE production_requests SET master_asset_status='Ready' WHERE airtable_record_id=id_v;
  IF (SELECT publish_status->p FROM production_requests WHERE airtable_record_id=id_v) IS DISTINCT FROM proof THEN RAISE EXCEPTION 'Vibe receipt reset'; END IF;
  -- Stale/historical different master cannot keep this receipt.
  UPDATE production_requests SET master_assets=jsonb_build_array(source_asset||'{"id":"different"}') WHERE airtable_record_id=id_v;
  IF (SELECT publish_status?p FROM production_requests WHERE airtable_record_id=id_v) THEN RAISE EXCEPTION 'wrong master receipt'; END IF;
  -- Finished Video compression final commit may leave master status Uploading;
  -- the existing actual ready predicate relies on the public/Drive preview.
  acceptance:=acceptance||jsonb_build_object('source','direct_finished_video_upload','request_id',id_f);
  UPDATE production_requests SET master_assets=jsonb_build_array(source_asset),publish_status=links||jsonb_build_object(k,acceptance) WHERE airtable_record_id=id_f;
  IF (SELECT publish_status?p FROM production_requests WHERE airtable_record_id=id_f) THEN RAISE EXCEPTION 'pending finished video armed'; END IF;
  finished_asset:=source_asset||'{"compression_status":"ready","compression_needed":false,"size_bytes":50000000,"url":"https://media.chicagoshining.com/studio/previews/fixture.mp4"}';
  UPDATE production_requests SET master_assets=jsonb_build_array(finished_asset) WHERE airtable_record_id=id_f;
  SELECT publish_status->p INTO proof FROM production_requests WHERE airtable_record_id=id_f;
  IF proof->>'armed_at' IS NULL THEN RAISE EXCEPTION 'Runner-only compression finish not stamped'; END IF;
  UPDATE production_requests SET publish_status=publish_status||'{"other":"metadata"}' WHERE airtable_record_id=id_f;
  IF (SELECT publish_status->p FROM production_requests WHERE airtable_record_id=id_f) IS DISTINCT FROM proof THEN RAISE EXCEPTION 'metadata reset'; END IF;
  -- Historical Ready update receives no new receipt.
  UPDATE production_requests SET master_assets=jsonb_build_array(finished_asset) WHERE airtable_record_id=id_old;
  IF (SELECT publish_status?p FROM production_requests WHERE airtable_record_id=id_old) THEN RAISE EXCEPTION 'invented historical proof'; END IF;
  -- Fresh finished upload without compression seals both events in one write.
  acceptance:=acceptance||jsonb_build_object('request_id',id_m);
  UPDATE production_requests SET master_assets=jsonb_build_array(finished_asset||'{"compression_status":"skipped"}'),master_asset_status='Ready',
    publish_status=links||jsonb_build_object(k,acceptance) WHERE airtable_record_id=id_m;
  SELECT publish_status INTO b FROM production_requests WHERE airtable_record_id=id_m;
  IF b->p->>'armed_at' IS DISTINCT FROM b->k->>'authorized_at' OR NOT (b?p) THEN RAISE EXCEPTION 'atomic ready receipt'; END IF;
  -- Changed authorization without media change cannot invent a fresh clock.
  UPDATE production_requests SET publish_status=jsonb_set(publish_status,ARRAY[k,'selection_revision'],'"22345678-1234-4234-8234-123456789abc"') WHERE airtable_record_id=id_m;
  IF (SELECT publish_status?p FROM production_requests WHERE airtable_record_id=id_m) THEN RAISE EXCEPTION 'metadata-only acceptance'; END IF;
  RAISE NOTICE 'direct intake trigger regression PASS';
END; $$;
