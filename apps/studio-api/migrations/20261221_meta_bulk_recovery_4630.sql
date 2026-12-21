-- #4630: one bounded, operator-invoked bulk recovery transaction.
-- No scheduler/approval/provider/media state changes. Only exact, independently
-- corroborated legacy gallery lineage repair is admitted; other rows classified.
-- Review the index before release; lock_timeout prevents a busy-table migration.
SET LOCAL lock_timeout = '2s';
CREATE INDEX IF NOT EXISTS content_items_bulk_recovery_request_4630_idx
  ON public.content_items(production_request_id) WHERE production_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.studio_meta_bulk_recovery_4630(
  p_ids integer[], p_legacy_pairs jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  pair jsonb; n integer; a_num integer; b_num integer;
  taken integer[] := '{}'; result jsonb := '[]'; outcomes jsonb := '{}'::jsonb;
  r record; a record; b record; l1 record; l2 record; parent record; req record;
  qty integer; touched integer; key1 text; key2 text; reqkey text;
  reason text; disposition text; repaired boolean; now_at timestamptz;
  active_count integer;
BEGIN
  IF p_ids IS NULL OR cardinality(p_ids)>50 OR
     EXISTS (SELECT 1 FROM unnest(p_ids) v WHERE v IS NULL OR v<=0) OR
     cardinality(p_ids)<>(SELECT count(DISTINCT v) FROM unnest(p_ids) v)
  THEN RAISE EXCEPTION 'bulk_scope_invalid' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_legacy_pairs) IS DISTINCT FROM 'array' OR
     jsonb_array_length(p_legacy_pairs)>25
  THEN RAISE EXCEPTION 'legacy_pair_scope_invalid' USING ERRCODE='22023'; END IF;
  -- Validate every requested pair before any mutation. No caller-supplied patch.
  FOR pair IN SELECT value FROM jsonb_array_elements(p_legacy_pairs) LOOP
    IF jsonb_typeof(pair) IS DISTINCT FROM 'array' OR jsonb_array_length(pair)<>2
    THEN RAISE EXCEPTION 'legacy_pair_shape' USING ERRCODE='22023'; END IF;
    IF (pair->>0) !~ '^[1-9][0-9]{0,8}$' OR (pair->>1) !~ '^[1-9][0-9]{0,8}$'
    THEN RAISE EXCEPTION 'legacy_pair_identity' USING ERRCODE='22023'; END IF;
    a_num:=(pair->>0)::int; b_num:=(pair->>1)::int;
    IF a_num=b_num OR NOT a_num=ANY(p_ids) OR NOT b_num=ANY(p_ids)
       OR a_num=ANY(taken) OR b_num=ANY(taken)
    THEN RAISE EXCEPTION 'legacy_pair_overlap_or_outside_scope' USING ERRCODE='22023'; END IF;
    taken:=taken||ARRAY[a_num,b_num];
  END LOOP;
  IF cardinality(p_ids)=0 THEN RETURN '[]'::jsonb; END IF;

  <<pair_loop>>
  FOR pair IN SELECT value FROM jsonb_array_elements(p_legacy_pairs) LOOP
    a_num:=least((pair->>0)::int,(pair->>1)::int);
    b_num:=greatest((pair->>0)::int,(pair->>1)::int);
    reason:='legacy_pair_precondition_failed'; repaired:=false;
    BEGIN
      -- One transaction/savepoint per parent pair; locks are exact-indexed,
      -- NOWAIT, and always in a deterministic order. No row returned to client.
      qty:=0;
      FOR r IN
        SELECT p.id,p.output_number,p.airtable_record_id,p.content_item_id,p.content_profile_id,
          p.platform,p.platform_output_type,p.output_title,p.studio_preview_url,p.updated_at,
          p.output_status,p.render_status,p.review_status,p.publish_status,p.do_not_publish,
          p.auto_publish_enabled,p.publish_retry_eligible,p.publish_hold_reason,p.publish_hold_source,
          p.publish_hold_set_at,p.test_run_id,p.production_approved_at,p.scheduled_post_date,
          p.studio_scheduled_at,p.youtube_scheduled_publish_at,p.published_at,p.platform_post_url,
          p.platform_publish_response,p.platform_publish_response_text,p.publish_asset_url,
          p.selected_assets,p.render_clip_list,p.selected_clip_count,p.image_count,p.aspect_ratio,
          p.error_messages->'Production_Request_Output' AS legacy_link,
          p.error_messages->'SM_False_Changes_Requested_Recovery_2563' AS hold,
          p.error_messages->'Studio_Future_Preflight_Repair_20261120' AS preflight,
          p.error_messages->'SM_Factory_User_Submitted_Approval_Reconciled_20261117' AS prior,
          p.error_messages->'SM_4630_Bulk_Lineage_Receipt_v1' AS lineage,
          (p.error_messages ?| ARRAY['SM_Factory_Supabase_Approval_Receipt','Studio_LA_Media_Mismatch_Repair',
            'Publish_Started_At','Last_Publish_Attempt_At','Publish_Locked_At','Platform_Post_ID',
            'Platform_Media_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID',
            'IG_Carousel_Children_JSON','FB_Photo_ID','SM_2618_Creative_QA_Hold','Factory_Review_Handoff_Safety_Hold_At']) AS competing
        FROM public.platform_outputs p WHERE p.output_number IN (a_num,b_num)
        ORDER BY p.output_number FOR UPDATE NOWAIT
      LOOP
        qty:=qty+1;
        IF qty=1 THEN a:=r; ELSE b:=r; END IF;
      END LOOP;
      IF qty<>2 THEN reason:='missing_exact_output'; RAISE SQLSTATE 'P0463'; END IF;
      IF a.lineage IS NOT NULL OR b.lineage IS NOT NULL THEN
        reason:='existing_lineage_receipt_no_replay'; RAISE SQLSTATE 'P0463';
      END IF;
      -- This signature admits exact historical preflight failures only; no
      -- external creation, no approval changes, no arbitrary media adoption.
      FOR r IN
        SELECT p.id FROM public.platform_outputs p
        WHERE p.id IN (a.id,b.id)
        AND p.output_status='In Production' AND p.render_status='Native Photo Route'
        AND coalesce(p.review_status,'')='' AND p.publish_status='Not Ready'
        AND p.do_not_publish IS TRUE AND p.auto_publish_enabled IS FALSE
        AND p.publish_retry_eligible IS NOT TRUE AND p.test_run_id IS NULL
        AND p.publish_hold_reason IS NULL AND p.publish_hold_source IS NULL AND p.publish_hold_set_at IS NULL
        AND p.production_approved_at IS NULL AND p.scheduled_post_date IS NULL AND p.studio_scheduled_at IS NULL
        AND p.youtube_scheduled_publish_at IS NULL AND p.published_at IS NULL AND p.platform_post_url IS NULL
        AND p.platform_publish_response IS NULL AND p.platform_publish_response_text IS NULL AND p.publish_asset_url IS NULL
        AND p.selected_assets IS NULL AND p.render_clip_list IS NULL AND p.selected_clip_count=4
        AND p.image_count IS NULL AND p.aspect_ratio='4:5'
        AND p.error_messages->'SM_False_Changes_Requested_Recovery_2563' @>
          '{"issue":2563,"operation":"false_human_revision_reclassification","reason":"production_media_recovery_required","publishing_authorized":false,"publish_hold_preserved":true}'
        AND p.error_messages->'Studio_Future_Preflight_Repair_20261120' @>
          '{"reason":"native_gallery_has_zero_prepared_slides","provider_mutations":0}'
        AND p.error_messages->'SM_Factory_User_Submitted_Approval_Reconciled_20261117' @>
          '{"manual_owner_approval_intent":true,"factory_server_batch_accepted":false,"external_platform_publish_attempted":false}'
      LOOP
        qty:=qty+1;
      END LOOP;
      IF qty<>4 OR coalesce(a.competing,true) OR coalesce(b.competing,true)
      THEN reason:='held_or_provider_preflight_not_proven'; RAISE SQLSTATE 'P0463'; END IF;
      IF a.content_item_id IS NULL OR a.content_item_id IS DISTINCT FROM b.content_item_id
        OR a.content_profile_id IS NULL OR a.content_profile_id IS DISTINCT FROM b.content_profile_id
        OR a.platform=b.platform OR NOT ((a.platform='Instagram' AND a.platform_output_type='Instagram Carousel' AND b.platform='Facebook' AND b.platform_output_type='Facebook Photo Set') OR
         (b.platform='Instagram' AND b.platform_output_type='Instagram Carousel' AND a.platform='Facebook' AND a.platform_output_type='Facebook Photo Set'))
        OR a.output_title IS NULL OR a.output_title IS DISTINCT FROM b.output_title
        OR a.legacy_link IS NULL OR b.legacy_link IS NULL
        OR jsonb_typeof(a.legacy_link) IS DISTINCT FROM 'array' OR jsonb_typeof(b.legacy_link) IS DISTINCT FROM 'array'
      THEN reason:='parent_or_platform_identity_not_proven'; RAISE SQLSTATE 'P0463'; END IF;
      IF jsonb_array_length(a.legacy_link)<>1 OR jsonb_array_length(b.legacy_link)<>1
      THEN reason:='ambiguous_legacy_link'; RAISE SQLSTATE 'P0463'; END IF;
      key1:=a.legacy_link->>0; key2:=b.legacy_link->>0;
      IF key1 IS NULL OR key2 IS NULL OR key1=key2 OR key1 !~ '^rec[A-Za-z0-9]{14}$' OR key2 !~ '^rec[A-Za-z0-9]{14}$'
      THEN reason:='invalid_legacy_link'; RAISE SQLSTATE 'P0463'; END IF;
      SELECT x.id,x.airtable_record_id,x.production_request_id,x.platform_output_id,x.content_item_id,
             x.platform,x.output_type,x.enabled,x.aspect_ratio,x.production_request_airtable_id,
             x.production_request_airtable_ids,x.brand_airtable_id
      INTO l1 FROM public.production_request_outputs x WHERE x.airtable_record_id=key1 FOR UPDATE NOWAIT;
      IF NOT FOUND THEN reason:='missing_first_legacy_row'; RAISE SQLSTATE 'P0463'; END IF;
      SELECT x.id,x.airtable_record_id,x.production_request_id,x.platform_output_id,x.content_item_id,
             x.platform,x.output_type,x.enabled,x.aspect_ratio,x.production_request_airtable_id,
             x.production_request_airtable_ids,x.brand_airtable_id
      INTO l2 FROM public.production_request_outputs x WHERE x.airtable_record_id=key2 FOR UPDATE NOWAIT;
      IF NOT FOUND THEN reason:='missing_second_legacy_row'; RAISE SQLSTATE 'P0463'; END IF;
      reqkey:=l1.production_request_airtable_id;
      IF reqkey IS NULL OR reqkey !~ '^rec[A-Za-z0-9]{14}$' OR reqkey IS DISTINCT FROM l2.production_request_airtable_id
        OR l1.production_request_airtable_ids IS DISTINCT FROM jsonb_build_array(reqkey)
        OR l2.production_request_airtable_ids IS DISTINCT FROM jsonb_build_array(reqkey)
        OR l1.platform IS DISTINCT FROM a.platform OR l2.platform IS DISTINCT FROM b.platform
        OR l1.output_type IS DISTINCT FROM (CASE WHEN a.platform='Instagram' THEN 'Carousel' ELSE 'Multi-Image Post' END)
        OR l2.output_type IS DISTINCT FROM (CASE WHEN b.platform='Instagram' THEN 'Carousel' ELSE 'Multi-Image Post' END)
        OR l1.enabled IS NOT TRUE OR l2.enabled IS NOT TRUE
        OR l1.production_request_id IS NOT NULL OR l2.production_request_id IS NOT NULL
        OR l1.platform_output_id IS NOT NULL OR l2.platform_output_id IS NOT NULL
        OR l1.content_item_id IS NOT NULL OR l2.content_item_id IS NOT NULL
        OR l1.aspect_ratio IS NOT NULL OR l2.aspect_ratio IS NOT NULL
        OR l1.brand_airtable_id IS NULL OR l1.brand_airtable_id IS DISTINCT FROM l2.brand_airtable_id
        OR a.studio_preview_url IS NULL OR b.studio_preview_url IS NULL
        OR a.studio_preview_url NOT LIKE ('https://media.chicagoshining.com/studio/previews/item4/'||reqkey||'/%')
        OR b.studio_preview_url IS DISTINCT FROM a.studio_preview_url
      THEN reason:='legacy_request_identity_conflict'; RAISE SQLSTATE 'P0463'; END IF;
      SELECT c.id,c.airtable_record_id,c.content_profile_id,c.production_request_id,c.content_title
        INTO parent FROM public.content_items c WHERE c.id=a.content_item_id FOR UPDATE NOWAIT;
      IF NOT FOUND OR parent.content_profile_id IS DISTINCT FROM a.content_profile_id
        OR parent.content_title IS DISTINCT FROM a.output_title OR parent.production_request_id IS NOT NULL
      THEN reason:='parent_identity_or_existing_link_conflict'; RAISE SQLSTATE 'P0463'; END IF;
      SELECT x.id,x.airtable_record_id,x.promoted_content_item_id,x.variant_status
        INTO req FROM public.production_requests x WHERE x.airtable_record_id=reqkey FOR UPDATE NOWAIT;
      IF NOT FOUND OR req.promoted_content_item_id IS NOT NULL OR req.variant_status IS DISTINCT FROM 'Ready'
      THEN reason:='request_identity_or_existing_link_conflict'; RAISE SQLSTATE 'P0463'; END IF;
      -- Every negative check uses the output number, GIN slide link, request or FK index.
      IF EXISTS(SELECT 1 FROM public.content_items c WHERE c.production_request_id=req.id)
        OR EXISTS(SELECT 1 FROM public.production_request_outputs x WHERE x.production_request_id=req.id OR x.platform_output_id IN (a.id,b.id))
        OR EXISTS(SELECT 1 FROM public.carousel_slides s WHERE s.deleted_from_carousel=false AND
          ((s.fields->'PO_Output_ID') @> jsonb_build_array(a_num) OR (s.fields->'PO_Output_ID') @> jsonb_build_array(b_num)))
      THEN reason:='existing_canonical_relationship_or_slide_conflict'; RAISE SQLSTATE 'P0463'; END IF;
      now_at:=clock_timestamp();
      UPDATE public.content_items SET production_request_id=req.id,updated_at=now_at
        WHERE id=parent.id AND production_request_id IS NULL;
      GET DIAGNOSTICS touched=ROW_COUNT;
      IF touched<>1 THEN reason:='parent_cas'; RAISE SQLSTATE 'P0463'; END IF;
      UPDATE public.production_requests SET promoted_content_item_id=parent.id,updated_at=now_at
        WHERE id=req.id AND promoted_content_item_id IS NULL;
      GET DIAGNOSTICS touched=ROW_COUNT;
      IF touched<>1 THEN reason:='request_cas'; RAISE SQLSTATE 'P0463'; END IF;
      UPDATE public.production_request_outputs SET production_request_id=req.id,content_item_id=parent.id,
        platform_output_id=CASE WHEN id=l1.id THEN a.id ELSE b.id END,aspect_ratio='4:5',updated_at=now_at
        WHERE id IN(l1.id,l2.id) AND production_request_id IS NULL AND platform_output_id IS NULL AND content_item_id IS NULL AND aspect_ratio IS NULL;
      GET DIAGNOSTICS touched=ROW_COUNT;
      IF touched<>2 THEN reason:='link_cas'; RAISE SQLSTATE 'P0463'; END IF;
      UPDATE public.platform_outputs p SET error_messages=p.error_messages||jsonb_build_object('SM_4630_Bulk_Lineage_Receipt_v1',
        jsonb_build_object('at',now_at,'request_id',req.id,'request_record',reqkey,'parent_id',parent.id,
          'link_id',CASE WHEN p.id=a.id THEN l1.id ELSE l2.id END,
          'link_record',CASE WHEN p.id=a.id THEN key1 ELSE key2 END,
          'source','reciprocal_legacy_request_output_and_original_preview','publishing_authorized',false)),
        updated_at=now_at
        WHERE p.id IN(a.id,b.id) AND p.do_not_publish IS TRUE AND p.auto_publish_enabled IS FALSE
        AND ((p.id=a.id AND p.updated_at=a.updated_at) OR (p.id=b.id AND p.updated_at=b.updated_at));
      GET DIAGNOSTICS touched=ROW_COUNT;
      IF touched<>2 THEN reason:='output_receipt_cas'; RAISE SQLSTATE 'P0463'; END IF;
      -- Authoritative readback inside the same transaction before success.
      IF NOT EXISTS(SELECT 1 FROM public.content_items c WHERE c.id=parent.id AND c.production_request_id=req.id)
        OR NOT EXISTS(SELECT 1 FROM public.production_requests x WHERE x.id=req.id AND x.promoted_content_item_id=parent.id)
        OR (SELECT count(*) FROM public.production_request_outputs x WHERE x.production_request_id=req.id AND x.content_item_id=parent.id AND x.aspect_ratio='4:5' AND ((x.id=l1.id AND x.platform_output_id=a.id) OR (x.id=l2.id AND x.platform_output_id=b.id)))<>2
        OR (SELECT count(*) FROM public.platform_outputs p WHERE p.id IN(a.id,b.id) AND p.do_not_publish IS TRUE AND p.auto_publish_enabled IS FALSE AND coalesce(p.review_status,'')='' AND p.output_status='In Production' AND p.scheduled_post_date IS NULL AND p.studio_scheduled_at IS NULL AND p.published_at IS NULL AND p.error_messages->'SM_4630_Bulk_Lineage_Receipt_v1'->>'request_id'=req.id::text)<>2
      THEN reason:='lineage_readback_failed'; RAISE SQLSTATE 'P0463'; END IF;
      repaired:=true;reason:='exact_legacy_relationships_repaired';
    EXCEPTION WHEN SQLSTATE 'P0463' THEN
      -- Pair's subtransaction rolls back; remaining independently eligible pairs proceed.
      repaired:=false;
    WHEN lock_not_available THEN
      repaired:=false;reason:='busy_retry_existing_operation_later';
    WHEN unique_violation OR foreign_key_violation OR check_violation THEN
      repaired:=false;reason:='constraint_conflict_no_replay';
    END;
    outcomes:=outcomes||jsonb_build_object(a_num::text,jsonb_build_object('changed',repaired,'reason',reason),
                                         b_num::text,jsonb_build_object('changed',repaired,'reason',reason));
  END LOOP pair_loop;

  -- One small result per explicitly requested output, no wide JSON returned.
  FOREACH n IN ARRAY p_ids LOOP
    SELECT p.output_number,p.platform,p.platform_output_type,p.output_status,p.render_status,
      p.review_status,p.publish_status,p.do_not_publish,p.auto_publish_enabled,p.test_run_id,
      p.scheduled_post_date,p.studio_scheduled_at,p.published_at,p.platform_post_url,p.final_file_url,
      p.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' AS receipt_at,
      p.error_messages->'SM_False_Changes_Requested_Recovery_2563'->>'reason' AS lane,
      p.error_messages->'Studio_Future_Preflight_Repair_20261120'->>'reason' AS preflight,
      p.error_messages ? 'Studio_LA_Media_Mismatch_Repair' AS mismatch,
      p.error_messages ? 'SM_4630_Bulk_Lineage_Receipt_v1' AS lineage
    INTO r FROM public.platform_outputs p WHERE p.output_number=n;
    active_count:=0;
    IF NOT FOUND THEN disposition:='missing';reason:='exact_output_missing';
    ELSIF r.platform NOT IN('Instagram','Facebook') OR r.test_run_id IS NOT NULL THEN disposition:='excluded';reason:='not_live_meta_output';
    ELSIF r.published_at IS NOT NULL OR r.platform_post_url IS NOT NULL THEN disposition:='delivery_evidence';reason:='reconcile_provider_receipt';
    ELSIF r.output_status='Approved for Publishing' AND r.review_status='Approved' AND r.do_not_publish IS FALSE
       AND r.auto_publish_enabled IS TRUE AND r.receipt_at IS NOT NULL AND r.scheduled_post_date IS NOT NULL
       AND r.scheduled_post_date=r.studio_scheduled_at THEN disposition:='scheduled';reason:='canonical_approval_and_schedule';
    ELSIF r.scheduled_post_date IS NOT NULL OR r.studio_scheduled_at IS NOT NULL THEN disposition:='held';reason:='historical_or_inconsistent_schedule';
    ELSIF r.output_status='Ready for Review' AND r.do_not_publish IS FALSE THEN disposition:='review';reason:='await_authenticated_factory_approval';
    ELSIF coalesce((outcomes->n::text->>'changed')::boolean,false) THEN disposition:='repaired_metadata';reason:='lineage_repaired_needs_verified_media_package';
    ELSIF r.lineage THEN disposition:='held';reason:='lineage_receipt_exists_needs_verified_media_package';
    ELSIF r.mismatch THEN disposition:='held';reason:='creative_mismatch_requires_correction';
    ELSIF r.lane='provider_reconciliation_required' THEN disposition:='held';reason:=r.lane;
    ELSIF r.preflight IS NOT NULL THEN disposition:='held';reason:=r.preflight;
    ELSIF r.platform_output_type IN('Instagram Carousel','Facebook Photo Set') THEN
      SELECT count(*) INTO active_count FROM
      (SELECT s.id FROM public.carousel_slides s WHERE s.deleted_from_carousel=false AND (s.fields->'PO_Output_ID') @> jsonb_build_array(n) LIMIT 13) x;
      disposition:='held';reason:=CASE WHEN active_count=0 THEN 'gallery_has_no_active_slides' WHEN active_count=13 THEN 'gallery_inventory_exceeds_bound' ELSE 'gallery_requires_exact_source_qa' END;
    ELSIF r.final_file_url IS NULL THEN disposition:='held';reason:='final_media_missing';
    ELSE disposition:='held';reason:='existing_media_requires_preflight_and_qa';
    END IF;
    result:=result||jsonb_build_array(jsonb_build_object('output',n,'disposition',disposition,'reason',reason,'active_slides',active_count,
      'attempt',outcomes->n::text));
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.studio_meta_bulk_recovery_4630(integer[],jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_meta_bulk_recovery_4630(integer[],jsonb) TO service_role;
