-- #6091 owner-approved one-time indexed historical bootstrap.
-- Positive-only evidence; never authorizes retirement or claims complete dependencies.
BEGIN;
SET LOCAL lock_timeout='100ms';
SET LOCAL statement_timeout='3s';
CREATE TABLE efficiency_6091_shadow.bootstrap_run (
 singleton boolean PRIMARY KEY CHECK(singleton),
 state text NOT NULL CHECK(state IN ('active','lexical_complete','blocked_gap','blocked_pressure','budget_exhausted')),
 steps integer NOT NULL DEFAULT 0 CHECK(steps BETWEEN 0 AND 399),
 rows_examined bigint NOT NULL DEFAULT 0 CHECK(rows_examined BETWEEN 0 AND 200000),
 started_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE efficiency_6091_shadow.bootstrap_scope (
 scope text PRIMARY KEY,
 ordinal integer UNIQUE NOT NULL,
 pk_columns text[] NOT NULL,
 projection_columns text[] NOT NULL,
 high_key jsonb,
 last_key jsonb,
 exhausted boolean NOT NULL DEFAULT false,
 rows_examined bigint NOT NULL DEFAULT 0
);
INSERT INTO efficiency_6091_shadow.bootstrap_scope(scope,ordinal,pk_columns,projection_columns) VALUES
('carousel_slides',1,ARRAY['id'],ARRAY['id','airtable_record_id','ig_child_container_id','voiceover','creative_directives','fields']),
('content_items',2,ARRAY['id'],ARRAY['id','airtable_record_id','content_profile_id','production_request_id','preferred_music_asset_id','content_title','content_status','primary_location','voiceover_status','thumbnail_url','extras']),
('factory_narration_render_4891',3,ARRAY['revision_id'],ARRAY['revision_id','audio_claim_id','source_sha256','render_props_sha256','payload','media_contract','state','binding','reservation','artifact','technical_qa','creative_qa','job_id','drive_id','preview_key']),
('idea_batches',4,ARRAY['id'],ARRAY['id','airtable_record_id','batch_id','status','quality','content_profile_airtable_id','fields']),
('idea_candidates',5,ARRAY['id'],ARRAY['id','airtable_record_id','content_profile_id','candidate_title','idea_summary','status','payload','production_mode','production_source']),
('media_assets',6,ARRAY['id'],ARRAY['id','airtable_record_id','asset_name','media_class','asset_role','asset_status','google_drive_file_id','google_drive_url','mime_type','file_extension','metadata']),
('platform_output_hold_events',7,ARRAY['id'],ARRAY['output_uuid','output_record_id','operation','reason','source','actor']),
('platform_outputs',8,ARRAY['id'],ARRAY['id','airtable_record_id','content_item_id','content_profile_id','platform','format','platform_output_type','studio_output_type','aspect_ratio','output_status','render_status','review_status','publish_status','publish_method','test_run_id','output_title','output_caption','output_hashtags','thumbnail_url','final_file_url','publish_asset_url','studio_preview_url','platform_post_url','remotion_job_id','selected_assets','remotion_props','render_clip_list','creative_render_manifest','platform_publish_response','insights_metrics','error_messages','output_filename','final_file_storage_status','render_heal_fields','youtube_stage','tiktok_draft_status','tiktok_draft_type','asset_aspect_family','fb_publish_status','fb_image_publish_mode','studio_effective_voiceover_mode','studio_effective_background_music_mode','ig_carousel_status','asset_set_revision','fb_resolved_publish_mode','content_item_airtable_id','selected_assets_text','creative_render_manifest_text','render_clip_list_text','remotion_props_text','platform_publish_response_text','insights_metrics_text','production_request_output_text','publish_hold_reason','publish_hold_source','publish_hold_actor','publish_hold_release_note','publish_hold_release_actor']),
('production_request_outputs',9,ARRAY['id'],ARRAY['id','airtable_record_id','production_request_id','platform_output_id','content_item_id','organization_id','brand_id','platform','output_type','aspect_ratio','effective_resolution','notes','brand_airtable_id','brand_airtable_ids','production_request_airtable_id','production_request_airtable_ids']),
('production_requests',10,ARRAY['id'],ARRAY['id','airtable_record_id','production_request_id','organization_id','brand_id','idea_candidate_id','created_by_user_id','selected_music_asset_id','request_status','requested_title','production_notes','master_asset_status','output_plan_status','variant_status','master_assets','output_plan','variant_manifest','production_job','publish_status','origin','promoted_content_item_id']),
('rendering_review_attempts',11,ARRAY['id'],ARRAY['airtable_record_id','fields']),
('rendering_review_jobs',12,ARRAY['id'],ARRAY['airtable_record_id','fields']),
('rendering_review_messages',13,ARRAY['id'],ARRAY['airtable_record_id','fields']),
('rendering_review_plans',14,ARRAY['id'],ARRAY['airtable_record_id','fields']),
('rendering_review_requirements',15,ARRAY['id'],ARRAY['airtable_record_id','fields']),
('rendering_review_sessions',16,ARRAY['id'],ARRAY['airtable_record_id','fields']),
('studio_4874_bryant_media_admissions',17,ARRAY['phase'],ARRAY['phase','transfer_id']),
('studio_idea_mode_audit',18,ARRAY['id'],ARRAY['id','idea_id','idea_record_id','profile_id','actor_record_id','previous_mode','next_mode']),
('studio_media_transfer_queue',19,ARRAY['id'],ARRAY['id','airtable_record_id','source_media_asset_id','generated_media_asset_id','status','error_message','preview_error','payload']),
('studio_media_transfer_targets',20,ARRAY['transfer_id','production_request_output_id'],ARRAY['transfer_id','production_request_output_id']),
('studio_render_claims_4403',21,ARRAY['claim_id'],ARRAY['claim_id','retry_of','output_id','group_key','source_snapshot','payload','state','job_id','status_url','render_url','terminal_proof','artifact_reservation','qa_receipt']),
('studio_shared_render_qa_4403',22,ARRAY['target_id','source_claim_id'],ARRAY['target_id','source_claim_id','source_id','target_snapshot','qa_receipt']),
('studio_story_narration_claims',23,ARRAY['content_record_id','fingerprint'],ARRAY['content_record_id','fingerprint','claim_token','output_record_id','profile_id','voice_id','script_sha256','state','provider_receipt','normalized_sha256']),
('tiktok_handoff_claims',24,ARRAY['claim_key'],ARRAY['claim_key','output_record_id','publish_id']);
CREATE TABLE efficiency_6091_shadow.bootstrap_positive (
 scope text NOT NULL REFERENCES efficiency_6091_shadow.bootstrap_scope(scope),
 file_id text NOT NULL REFERENCES efficiency_6091_shadow.candidate_only(file_id),
 consumer_key text NOT NULL CHECK(octet_length(consumer_key)<=1024),
 PRIMARY KEY(scope,file_id,consumer_key)
);
CREATE TABLE efficiency_6091_shadow.bootstrap_gap (
 scope text NOT NULL REFERENCES efficiency_6091_shadow.bootstrap_scope(scope),
 consumer_key text NOT NULL,
 reason text NOT NULL CHECK(reason IN ('oversize_projection','oversize_key')),
 PRIMARY KEY(scope,consumer_key)
);
ALTER TABLE efficiency_6091_shadow.bootstrap_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_shadow.bootstrap_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_shadow.bootstrap_positive ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_shadow.bootstrap_gap ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_shadow.bootstrap_run,efficiency_6091_shadow.bootstrap_scope,efficiency_6091_shadow.bootstrap_positive,efficiency_6091_shadow.bootstrap_gap FROM PUBLIC,anon,authenticated,service_role;
-- Only the privileged database operator can start this single durable run.
CREATE FUNCTION efficiency_6091_shadow.bootstrap_start() RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $start$
DECLARE s record; keys text; ord text; key jsonb; tbl text; initial_gaps boolean;
BEGIN
 IF EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_run) THEN RAISE EXCEPTION '6091 bootstrap already started; no new run'; END IF;
 IF (SELECT count(*) FROM efficiency_6091_shadow.candidate_only)<>29 OR
 (SELECT count(*) FROM efficiency_6091_shadow.candidate_only WHERE file_id IN ('1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ','1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-','1q92eTd9b9_eiickEJgsArjmiPE98cUYn','1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB','1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe','1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2','1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL','1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F','19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk','1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go','1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD','15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B','1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7','1BveoHphClxPivwhG9Gom4p5oK4WpDlGs','1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5','1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h','1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J','1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO','1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt','1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP','1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg','1tizhzQnWoJqjYEXPgHYW_txwN2foAc56','1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV','1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d','1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8','1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku'))<>29
 THEN RAISE EXCEPTION '6091 candidate drift'; END IF;
 IF (SELECT count(DISTINCT c.relname) FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace JOIN efficiency_6091_shadow.bootstrap_scope b ON b.scope=c.relname WHERE n.nspname='public' AND t.tgenabled='O' AND t.tgname IN ('efficiency_6091_writer_shadow','efficiency_6091_media_assets_shadow'))<>24
 THEN RAISE EXCEPTION '6091 writer installation incomplete'; END IF;
 initial_gaps:=EXISTS(SELECT 1 FROM efficiency_6091_shadow.capture_gap) OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_capture_gap);
 INSERT INTO efficiency_6091_shadow.bootstrap_run(singleton,state) VALUES(true,CASE WHEN initial_gaps THEN 'blocked_gap' ELSE 'active' END);
 IF initial_gaps THEN RETURN jsonb_build_object('state','blocked_gap','steps',0,'rows',0); END IF;
 FOR s IN SELECT scope,pk_columns,projection_columns FROM efficiency_6091_shadow.bootstrap_scope ORDER BY ordinal LOOP
  tbl:=format('public.%I',s.scope);
  IF (SELECT ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.attnum ORDER BY k.ord) FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_index i ON i.indexrelid=c.conindid AND i.indisvalid AND i.indisready WHERE c.conrelid=tbl::regclass AND c.contype='p') IS DISTINCT FROM s.pk_columns OR
   (SELECT count(*) FROM pg_catalog.pg_attribute a WHERE a.attrelid=tbl::regclass AND a.attnum>0 AND NOT a.attisdropped AND a.attname=ANY(s.projection_columns))<>cardinality(s.projection_columns)
  THEN RAISE EXCEPTION '6091 bootstrap primary-key or projection drift: %',s.scope; END IF;
  SELECT string_agg(format('%L,t.%I',x,x),',' ORDER BY i),string_agg(format('t.%I DESC',x),',' ORDER BY i) INTO keys,ord FROM unnest(s.pk_columns) WITH ORDINALITY u(x,i);
  -- Primary-key backward point lookup only; no count or historical scan.
  EXECUTE format('SELECT jsonb_build_object(%s) FROM %s t ORDER BY %s LIMIT 1',keys,tbl,ord) INTO key;
  UPDATE efficiency_6091_shadow.bootstrap_scope SET high_key=key,exhausted=(key IS NULL) WHERE scope=s.scope;
 END LOOP;
 RETURN jsonb_build_object('state','active','steps',0,'rows',0);
END $start$;
CREATE FUNCTION efficiency_6091_shadow.bootstrap_step(p_expected_steps integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $step$
DECLARE r efficiency_6091_shadow.bootstrap_run%ROWTYPE; s efficiency_6091_shadow.bootstrap_scope%ROWTYPE;
 tbl text; keys text; ord text; pk text; lower_expr text; upper_expr text; fields text; sizes text; query text;
 row_data record; n integer:=0; positives integer:=0; inserted integer; k text; last_seen jsonb; gap boolean:=false; lim integer; began timestamptz:=clock_timestamp(); new_state text:='active';
BEGIN
 PERFORM set_config('lock_timeout','100ms',true);
 SELECT * INTO r FROM efficiency_6091_shadow.bootstrap_run WHERE singleton FOR UPDATE NOWAIT;
 IF NOT FOUND OR r.steps IS DISTINCT FROM p_expected_steps THEN RAISE EXCEPTION '6091 expected step mismatch; reconcile before any continuation'; END IF;
 IF r.state<>'active' THEN RETURN jsonb_build_object('state',r.state,'steps',r.steps,'rows',r.rows_examined); END IF;
 IF r.steps>=399 OR r.rows_examined>=200000 THEN UPDATE efficiency_6091_shadow.bootstrap_run SET state='budget_exhausted',updated_at=clock_timestamp() WHERE singleton; RETURN jsonb_build_object('state','budget_exhausted','steps',r.steps,'rows',r.rows_examined); END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_shadow.capture_gap) OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_capture_gap) THEN UPDATE efficiency_6091_shadow.bootstrap_run SET state='blocked_gap',updated_at=clock_timestamp() WHERE singleton; RETURN jsonb_build_object('state','blocked_gap','steps',r.steps,'rows',r.rows_examined); END IF;
 SELECT * INTO s FROM efficiency_6091_shadow.bootstrap_scope WHERE NOT exhausted ORDER BY ordinal LIMIT 1;
 IF NOT FOUND THEN UPDATE efficiency_6091_shadow.bootstrap_run SET state='lexical_complete',updated_at=clock_timestamp() WHERE singleton; RETURN jsonb_build_object('state','lexical_complete','steps',r.steps,'rows',r.rows_examined); END IF;
 lim:=least(500,200000-r.rows_examined)::integer;
 tbl:=format('public.%I',s.scope);
 SELECT string_agg(format('%L,t.%I',x,x),',' ORDER BY i),string_agg(format('t.%I',x),',' ORDER BY i),
 string_agg(format('(jsonb_populate_record(NULL::%s,$1)).%I',tbl,x),',' ORDER BY i),
 string_agg(format('(jsonb_populate_record(NULL::%s,$2)).%I',tbl,x),',' ORDER BY i)
 INTO keys,pk,lower_expr,upper_expr FROM unnest(s.pk_columns) WITH ORDINALITY u(x,i);
 ord:=pk;
 SELECT string_agg(format('t.%I',x),',' ORDER BY i),string_agg(format('coalesce(pg_column_size(t.%I),0)::bigint',x),'+' ORDER BY i)
 INTO fields,sizes FROM unnest(s.projection_columns) WITH ORDINALITY u(x,i);
 -- Keyset tuple comparison with actual PK types; separate first-page selector.
 -- At most 500 selected rows, exact projected fields examined on server.
 query:=format('SELECT jsonb_build_object(%s) AS k,CASE WHEN (%s)>262144 THEN NULL ELSE concat_ws('' '',%s) END AS projection FROM %s t WHERE ROW(%s)<=ROW(%s)%s ORDER BY %s LIMIT $3', keys,sizes,fields,tbl,pk,upper_expr,CASE WHEN s.last_key IS NULL THEN '' ELSE format(' AND ROW(%s)>ROW(%s)',pk,lower_expr) END,ord);
 FOR row_data IN EXECUTE query USING s.last_key,s.high_key,lim LOOP
  n:=n+1;last_seen:=row_data.k;k:=row_data.k::text;
  IF octet_length(k)>1024 THEN
   INSERT INTO efficiency_6091_shadow.bootstrap_gap(scope,consumer_key,reason) VALUES(s.scope,'oversize-sha256:'||encode(sha256(convert_to(k,'UTF8')),'hex'),'oversize_key') ON CONFLICT DO NOTHING;gap:=true;
  ELSIF row_data.projection IS NULL OR octet_length(row_data.projection)>262144 THEN
   INSERT INTO efficiency_6091_shadow.bootstrap_gap(scope,consumer_key,reason) VALUES(s.scope,k,'oversize_projection') ON CONFLICT DO NOTHING;gap:=true;
  ELSIF row_data.projection ~ '1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ|1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-|1q92eTd9b9_eiickEJgsArjmiPE98cUYn|1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB|1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe|1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2|1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL|1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk|1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go|1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9|1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B|1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7|1BveoHphClxPivwhG9Gom4p5oK4WpDlGs|1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5|1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h|1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J|1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO|1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt|1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP|1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg|1tizhzQnWoJqjYEXPgHYW_txwN2foAc56|1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV|1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d|1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8|1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku' THEN
   INSERT INTO efficiency_6091_shadow.bootstrap_positive(scope,file_id,consumer_key)
   SELECT s.scope,file_id,k FROM efficiency_6091_shadow.candidate_only WHERE position(file_id IN row_data.projection)>0 ON CONFLICT DO NOTHING;
   GET DIAGNOSTICS inserted=ROW_COUNT; positives:=positives+inserted;
  END IF;
  -- Break promptly on first coverage gap or measured pressure; no replay.
  IF gap OR clock_timestamp()-began>interval '1 second' THEN EXIT; END IF;
 END LOOP;
 UPDATE efficiency_6091_shadow.bootstrap_scope SET last_key=coalesce(last_seen,last_key),rows_examined=rows_examined+n,
 exhausted=(NOT gap AND (n<lim OR last_seen=high_key) AND clock_timestamp()-began<=interval '1 second') WHERE scope=s.scope;
 IF gap THEN new_state:='blocked_gap';
 ELSIF clock_timestamp()-began>interval '1 second' THEN new_state:='blocked_pressure';
 ELSIF NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_scope WHERE NOT exhausted) THEN new_state:='lexical_complete';
 ELSIF r.steps+1>=399 OR r.rows_examined+n>=200000 THEN new_state:='budget_exhausted'; END IF;
 UPDATE efficiency_6091_shadow.bootstrap_run SET state=new_state,steps=steps+1,rows_examined=rows_examined+n,updated_at=clock_timestamp() WHERE singleton;
 RETURN jsonb_build_object('state',new_state,'steps',r.steps+1,'scope',s.scope,'batch',n,'rows',r.rows_examined+n,'positive',positives);
END $step$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.bootstrap_start(),efficiency_6091_shadow.bootstrap_step(integer) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
