-- #4090: one transaction for selected-photo Ready and internal Idea acceptance.
-- Factory approval, scheduling, provider publication and output creation excluded.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_4090_selected_photo_acceptance_cas(
 p_request_id uuid,p_expected_request jsonb,p_idea_id uuid,
 p_expected_idea_updated_at timestamptz,p_expected_idea_payload jsonb,
 p_expected_pending jsonb,p_ready_notes text,p_config_notes text
) RETURNS TABLE(request_id uuid,idea_row jsonb)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
 req public.production_requests%ROWTYPE;
 idea public.idea_candidates%ROWTYPE;
 pending jsonb; ids jsonb; assets jsonb; timeline jsonb; line text;
 script text; duration integer; timeline_count integer; matched integer;
 revision text; ordered_ids text; accepted_at timestamptz;
BEGIN
 IF p_request_id IS NULL OR p_idea_id IS NULL OR p_expected_idea_updated_at IS NULL
 OR jsonb_typeof(p_expected_request) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_idea_payload) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_pending) IS DISTINCT FROM 'object'
 OR p_ready_notes IS NULL OR char_length(p_ready_notes)>9900
 OR p_config_notes IS NULL OR char_length(p_config_notes)>10000 THEN RETURN; END IF;
 -- Same row-lock order as the manifest/job CAS. All subsequent changes are
 -- inside this transaction, including validation via the existing manifest RPC.
 SELECT p.* INTO req FROM public.production_requests p WHERE p.id=p_request_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(req) IS DISTINCT FROM p_expected_request
 OR req.idea_candidate_id IS DISTINCT FROM p_idea_id
 OR req.master_asset_status IS DISTINCT FROM 'Ready'
 OR req.request_status NOT IN ('Draft','Ready') THEN RETURN; END IF;
 SELECT i.* INTO idea FROM public.idea_candidates i WHERE i.id=p_idea_id FOR UPDATE;
 IF NOT FOUND OR idea.updated_at IS DISTINCT FROM p_expected_idea_updated_at
 OR idea.payload IS DISTINCT FROM p_expected_idea_payload THEN RETURN; END IF;
 pending:=idea.payload->'Studio_Selected_VO_Pending';
 IF pending IS DISTINCT FROM p_expected_pending THEN RETURN; END IF;
 ids:=pending->'selected_ids'; assets:=pending->'preparation'->'assets'; revision:=pending->>'selection_revision';
 IF jsonb_typeof(ids) IS DISTINCT FROM 'array' OR jsonb_typeof(assets) IS DISTINCT FROM 'array'
 OR req.master_assets IS DISTINCT FROM assets THEN RETURN; END IF;
 IF jsonb_array_length(ids) NOT BETWEEN 2 AND 10 OR jsonb_array_length(assets)<>jsonb_array_length(ids) THEN RETURN; END IF;
 SELECT string_agg(v,',' ORDER BY pos) INTO ordered_ids FROM jsonb_array_elements_text(ids) WITH ORDINALITY a(v,pos);
 -- The exact persisted narration must survive the Ready transition.
 SELECT count(*),min(btrim(l)) INTO timeline_count,line
 FROM regexp_split_to_table(req.production_notes,E'\\r?\\n') a(l)
 WHERE btrim(l) LIKE '[timed-script]%';
 IF timeline_count<>1 THEN RETURN; END IF;
 IF (SELECT count(*) FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l) LIKE '[timed-script]%')<>1
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l)=line)
 OR (SELECT count(*) FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l) LIKE '[selected-vo-revision.1]%')<>1
 OR (SELECT count(*) FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l) LIKE '[selected-vo-intake.1]%')<>1
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l)='[selected-vo-revision.1] '||revision)
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l)='[selected-vo-intake.1] '||ordered_ids)
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l)='ez-photo-wait=off')
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l)='origin=prepare-to-review')
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(p_ready_notes,E'\\r?\\n') a(l) WHERE btrim(l)='idea-vo-timeline=1') THEN RETURN; END IF;
 BEGIN
  timeline:=btrim(substr(line,length('[timed-script]')+1))::jsonb;
  IF jsonb_typeof(timeline->'segments') IS DISTINCT FROM 'array' OR jsonb_typeof(timeline->'duration_seconds') IS DISTINCT FROM 'number' THEN RETURN; END IF;
  duration:=greatest(5,round((timeline->>'duration_seconds')::numeric)::integer);
 EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN;
 END;
 IF jsonb_array_length(timeline->'segments')<>jsonb_array_length(ids) OR duration>600
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(timeline->'segments') WITH ORDINALITY a(s,pos)
 WHERE s->>'asset_id' IS DISTINCT FROM ids->>((pos-1)::integer)) THEN RETURN; END IF;
 SELECT string_agg(btrim(s->>'voiceover_text'),' ' ORDER BY pos) FILTER(WHERE coalesce(btrim(s->>'voiceover_text'),'')<>''),count(*) FILTER(WHERE coalesce(btrim(s->>'voiceover_text'),'')<>'')
 INTO script,matched FROM jsonb_array_elements(timeline->'segments') WITH ORDINALITY a(s,pos);
 IF matched<2 OR script IS DISTINCT FROM req.publish_status->>'Requested_Script'
 OR (SELECT count(*) FROM jsonb_array_elements(timeline->'segments') a(s) WHERE coalesce(btrim(s->>'suggested_visual'),'')<>'')<2 THEN RETURN; END IF;
 -- Reuse the reviewed manifest RPC as the single ordered-receipt/hold/profile
 -- authority. If any later write raises, this checkpoint rolls back too.
 SELECT count(*) INTO matched FROM public.studio_4090_selected_photo_manifest_cas(
 p_request_id,p_expected_request,p_idea_id,p_expected_idea_updated_at,p_expected_pending,assets);
 IF matched<>1 THEN RETURN; END IF;
 accepted_at:=clock_timestamp();
 UPDATE public.production_requests p SET request_status='Ready',production_notes=p_ready_notes,
 publish_status=p.publish_status||jsonb_build_object(
 'Voiceover_Mode','Yes','Background_Music_Mode','Yes','Script_Mode','Force exact',
 'Requested_Script',script,'Video_Duration_Seconds',duration,'Voiceover_Tail_Seconds',0,
 'Video_Clip_Count_Mode','Exact','Video_Clip_Count_Exact',jsonb_array_length(ids),
 'Studio_Master_Asset_Status','Ready','Studio_Master_Asset_Count',jsonb_array_length(ids),
 'Updated_At',accepted_at),updated_at=accepted_at
 WHERE p.id=req.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'selected-photo Ready write lost'; END IF;
 UPDATE public.idea_candidates i SET status='Approved',updated_at=accepted_at,
 payload=i.payload||jsonb_build_object(
 'Studio_Selected_VO_Pending',NULL,'Candidate_Status','Approved','Approved_At',accepted_at,
 'Studio_Selected_VO_Receipt',jsonb_build_object('schema','studio.selected-vo.1',
 'request_id',req.airtable_record_id,'actor_id',pending->>'actor_id','accepted_at',accepted_at,
 'selected_ids',ids,'selection_revision',revision),
 'Production_Content_Type','Vertical Short Video','Production_Include_Voiceover','Yes',
 'Production_Video_Clip_Count',jsonb_array_length(ids),'Production_Carousel_Image_Mode','Manual Upload',
 'Studio_Matched_Media_Assets',ids,'Studio_Photo_Wait_Status','Not Needed',
 'Production_Config_Notes',p_config_notes)
 ||CASE WHEN jsonb_typeof(i.payload->'Studio_Candidate_Photo_Watch')='object'
 THEN jsonb_build_object('Studio_Candidate_Photo_Watch',(i.payload->'Studio_Candidate_Photo_Watch')||'{"enabled":false,"status":"stopped"}'::jsonb)
 ELSE '{}'::jsonb END
 WHERE i.id=idea.id RETURNING i.* INTO idea;
 IF NOT FOUND THEN RAISE EXCEPTION 'selected-photo acceptance write lost'; END IF;
 RETURN QUERY SELECT req.id,to_jsonb(idea);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4090_selected_photo_acceptance_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4090_selected_photo_acceptance_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb,text,text) TO service_role;
COMMIT;
