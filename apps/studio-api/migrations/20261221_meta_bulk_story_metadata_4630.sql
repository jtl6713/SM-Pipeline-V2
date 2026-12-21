-- #4630 story caption recovery, part of the same bounded operator lane.
-- Explicit, independently reviewed source and draft; no status or hold changes.
CREATE OR REPLACE FUNCTION public.studio_meta_bulk_story_metadata_4630(p_plan jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  item jsonb; targets integer[]:='{}'; target_id integer; source_id integer;
  a record; b record; draft text; tags text; at_time timestamptz; touched integer;
  changed boolean; why text; result jsonb:='[]'; marker jsonb;
BEGIN
  IF jsonb_typeof(p_plan) IS DISTINCT FROM 'array' OR jsonb_array_length(p_plan)>50
  THEN RAISE EXCEPTION 'story_metadata_scope_invalid' USING ERRCODE='22023'; END IF;
  -- Reject malformed or overlapping targets before any write.
  FOR item IN SELECT value FROM jsonb_array_elements(p_plan) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR
      coalesce(item->>'target','') !~ '^[1-9][0-9]{0,8}$' OR coalesce(item->>'source','') !~ '^[1-9][0-9]{0,8}$'
      OR jsonb_typeof(item->'caption') IS DISTINCT FROM 'string'
      OR jsonb_typeof(item->'hashtags') IS DISTINCT FROM 'string'
    THEN RAISE EXCEPTION 'invalid_story_metadata_item' USING ERRCODE='22023'; END IF;
    target_id:=(item->>'target')::int;source_id:=(item->>'source')::int;
    draft:=btrim(item->>'caption');tags:=btrim(item->>'hashtags');
    IF target_id=source_id OR target_id=ANY(targets) OR length(draft) NOT BETWEEN 1 AND 2200 OR length(tags)>400
      OR (SELECT count(*) FROM regexp_matches(draft,'#[[:alnum:]_]+','g'))>5
      OR (SELECT count(*) FROM regexp_matches(tags,'#[[:alnum:]_]+','g'))>5
    THEN RAISE EXCEPTION 'invalid_draft_or_scope' USING ERRCODE='22023'; END IF;
    targets:=array_append(targets,target_id);
  END LOOP;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_plan) x WHERE (x->>'source')::int=ANY(targets))
    THEN RAISE EXCEPTION 'source_cannot_be_target' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_plan) LOOP
    target_id:=(item->>'target')::int;source_id:=(item->>'source')::int;
    draft:=btrim(item->>'caption');tags:=btrim(item->>'hashtags');changed:=false;why:='ineligible_target';
    BEGIN
      SELECT p.id,p.output_number,p.content_item_id,p.content_profile_id,p.output_title,p.platform,p.platform_output_type,
        p.final_file_url,p.studio_preview_url,p.aspect_ratio,p.updated_at,p.error_messages
      INTO a FROM public.platform_outputs p WHERE p.output_number=target_id
        AND p.platform IN('Instagram','Facebook') AND p.platform_output_type=p.platform||' Story'
        AND p.output_status='In Production' AND p.render_status='Rendered' AND coalesce(p.review_status,'')=''
        AND p.publish_status='Not Ready' AND p.do_not_publish IS TRUE AND p.auto_publish_enabled IS FALSE
        AND p.publish_retry_eligible IS NOT TRUE AND p.test_run_id IS NULL
        AND p.publish_hold_reason IS NULL AND p.publish_hold_source IS NULL AND p.publish_hold_set_at IS NULL
        AND p.production_approved_at IS NULL AND p.scheduled_post_date IS NULL AND p.studio_scheduled_at IS NULL
        AND p.youtube_scheduled_publish_at IS NULL AND p.published_at IS NULL AND p.platform_post_url IS NULL
        AND p.platform_publish_response IS NULL AND p.platform_publish_response_text IS NULL AND p.publish_asset_url IS NULL
        AND nullif(btrim(p.output_caption),'') IS NULL AND nullif(btrim(p.output_hashtags),'') IS NULL
        AND p.aspect_ratio='9:16' AND p.content_item_id IS NOT NULL AND p.content_profile_id IS NOT NULL AND p.output_title IS NOT NULL
        AND p.final_file_url LIKE 'https://drive.google.com/file/d/%' AND p.studio_preview_url LIKE 'https://media.chicagoshining.com/studio/previews/%.mp4'
        AND p.error_messages->'SM_False_Changes_Requested_Recovery_2563' @>
          '{"issue":2563,"operation":"false_human_revision_reclassification","publishing_authorized":false,"publish_hold_preserved":true}'
        AND (p.error_messages->'Studio_Future_Preflight_Repair_20261120' @> '{"reason":"output_caption_missing","provider_mutations":0}'
          OR (p.error_messages->'Studio_Overdue_Preflight_Repair_20261120' @> '{"reason":"missing_output_caption","no_provider_call_executed":true}'
          AND p.error_messages->'Studio_Overdue_Provider_Lane_V2_20261120' @> '{"lane":"no_saved_dispatch_preflight_required","new_upload_authorized":false}'))
        AND NOT (p.error_messages ?| ARRAY['SM_4630_Bulk_Story_Caption_Proposal_v1','SM_Factory_Supabase_Approval_Receipt',
          'Publish_Started_At','Last_Publish_Attempt_At','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID',
          'Studio_Publish_Dispatch_At','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','IG_Carousel_Children_JSON','FB_Photo_ID',
          'SM_2618_Creative_QA_Hold','Factory_Review_Handoff_Safety_Hold_At','Studio_Render_Review_Hold_Active','Studio_LA_Media_Mismatch_Repair'])
      FOR UPDATE NOWAIT;
      IF NOT FOUND THEN RAISE SQLSTATE 'P0463'; END IF;
      why:='approved_exact_sibling_not_proven';
      SELECT p.id,p.output_number,p.platform,p.platform_output_type,p.output_caption,p.output_hashtags,p.updated_at
      INTO b FROM public.platform_outputs p WHERE p.output_number=source_id
        AND p.content_item_id=a.content_item_id AND p.content_profile_id=a.content_profile_id AND p.output_title=a.output_title
        AND p.final_file_url=a.final_file_url AND p.studio_preview_url=a.studio_preview_url AND p.aspect_ratio='9:16'
        AND p.platform IN('Instagram','Facebook') AND p.platform_output_type IN('Instagram Story','Facebook Story','Instagram Reel','Facebook Reel')
        AND p.output_status IN('Approved for Publishing','Published') AND p.review_status='Approved'
        AND p.test_run_id IS NULL AND p.do_not_publish IS FALSE AND nullif(btrim(p.output_caption),'') IS NOT NULL
        AND NOT coalesce(p.error_messages ?| ARRAY['SM_2618_Creative_QA_Hold','Factory_Review_Handoff_Safety_Hold_At','Studio_Render_Review_Hold_Active','Studio_LA_Media_Mismatch_Repair'],false)
      FOR SHARE NOWAIT;
      IF NOT FOUND THEN RAISE SQLSTATE 'P0463'; END IF;
      -- If an exact prior candidate exists, it must be the one corroborated.
      IF a.error_messages ? 'Studio_Recovery_Sibling_Caption_Candidate_20261121' AND
         (a.error_messages->'Studio_Recovery_Sibling_Caption_Candidate_20261121'->>'candidate_output_number') IS DISTINCT FROM source_id::text
      THEN why:='prior_caption_candidate_conflict'; RAISE SQLSTATE 'P0463'; END IF;
      at_time:=clock_timestamp();
      marker:=jsonb_build_object('at',at_time,'source_output_number',source_id,'source_output_id',b.id,
        'source_updated_at',b.updated_at,'source_platform',b.platform,'source_caption_md5',md5(b.output_caption),
        'source_hashtags_md5',md5(coalesce(b.output_hashtags,'')),'proposed_caption_md5',md5(draft),
        'same_exact_final_file_and_preview',true,'same_parent_and_profile',true,'reviewed_recovery_draft',true,
        'fresh_authenticated_factory_review_required',true,'approval_inherited',false,'publishing_authorized',false,'provider_writes',0);
      UPDATE public.platform_outputs p SET output_caption=draft,output_hashtags=nullif(tags,''),
        error_messages=p.error_messages||jsonb_build_object('SM_4630_Bulk_Story_Caption_Proposal_v1',marker),updated_at=at_time
        WHERE p.id=a.id AND p.updated_at=a.updated_at AND p.do_not_publish IS TRUE AND p.auto_publish_enabled IS FALSE
          AND nullif(btrim(p.output_caption),'') IS NULL AND nullif(btrim(p.output_hashtags),'') IS NULL;
      GET DIAGNOSTICS touched=ROW_COUNT;
      IF touched<>1 THEN why:='caption_cas_failed'; RAISE SQLSTATE 'P0463'; END IF;
      IF NOT EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=a.id AND p.output_caption=draft
          AND p.output_hashtags IS NOT DISTINCT FROM nullif(tags,'') AND p.error_messages->'SM_4630_Bulk_Story_Caption_Proposal_v1'=marker
          AND p.output_status='In Production' AND coalesce(p.review_status,'')='' AND p.do_not_publish IS TRUE
          AND p.auto_publish_enabled IS FALSE AND p.scheduled_post_date IS NULL AND p.studio_scheduled_at IS NULL AND p.published_at IS NULL)
      THEN why:='caption_readback_failed'; RAISE SQLSTATE 'P0463'; END IF;
      changed:=true;why:='caption_draft_restored_requires_fresh_review';
    EXCEPTION WHEN SQLSTATE 'P0463' THEN changed:=false;
      WHEN lock_not_available THEN changed:=false;why:='busy_retry_later';
      WHEN unique_violation OR foreign_key_violation OR check_violation THEN changed:=false;why:='constraint_conflict_no_replay';
    END;
    result:=result||jsonb_build_array(jsonb_build_object('output',target_id,'source',source_id,'changed',changed,'reason',why));
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.studio_meta_bulk_story_metadata_4630(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_meta_bulk_story_metadata_4630(jsonb) TO service_role;
