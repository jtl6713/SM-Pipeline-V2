CREATE OR REPLACE FUNCTION public.studio_3096_archive_expired_immediate_qualification(p_expected jsonb, p_observation jsonb)
 RETURNS TABLE(id uuid)
 LANGUAGE plpgsql
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
DECLARE expected_keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 observed public.platform_outputs%ROWTYPE; locked_row public.platform_outputs%ROWTYPE; proof jsonb; exact_slot timestamptz; exact_old timestamptz; exact_generation integer; exact_item text; exact_reservation text;
BEGIN
 IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object' OR NOT(p_expected ?& expected_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_expected) k WHERE NOT(k=ANY(expected_keys)))
 OR octet_length(p_expected::text)>262144 THEN RETURN; END IF;
 observed:=jsonb_populate_record(NULL::public.platform_outputs,p_expected);
 IF observed.id IS NULL THEN RETURN; END IF;
 SELECT o.* INTO locked_row FROM public.platform_outputs o WHERE o.id=observed.id FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM unnest(expected_keys) k WHERE to_jsonb(locked_row)->k IS DISTINCT FROM to_jsonb(observed)->k) THEN RETURN; END IF;
 proof:=locked_row.error_messages->'Studio_3096_Historical_Qualification';
 -- Exact historical immediate reservations observed in protected run 47468828256.
 -- Only expire the unused qualification; never alter either schedule clock or a provider/MAE receipt.
 SELECT v.old_slot,v.new_slot,v.generation,v.item,v.reservation
 INTO exact_old,exact_slot,exact_generation,exact_item,exact_reservation
 FROM (VALUES
    (7757,'recfwAATtEgHO73Ua','Instagram','2026-12-02T17:40:00+00:00'::timestamptz,'2026-12-05T00:52:35.461Z'::timestamptz,7695,'recG2ynfl5FdCrrie','recfwAATtEgHO73Ua::schedule:recfwAATtEgHO73Ua:2026-12-02T17:40:00+00:00->immediate'),
    (7763,'recYk8Yc7tSBZn1QQ','Instagram','2026-12-02T11:40:00+00:00'::timestamptz,'2026-12-05T00:52:26.679Z'::timestamptz,7693,'recj6A77R7aSWXQkZ','recYk8Yc7tSBZn1QQ::schedule:recYk8Yc7tSBZn1QQ:2026-12-02T11:40:00+00:00->immediate'),
    (7836,'recBj13ZbelqlY9fx','Facebook','2026-12-02T11:40:00+00:00'::timestamptz,'2026-12-05T00:52:21.576Z'::timestamptz,118,'rec4MP8EGRjWTY0UN','recBj13ZbelqlY9fx::schedule:recBj13ZbelqlY9fx:2026-12-02T11:40:00+00:00->immediate'),
    (11033,'recBlShZbe7cqtGAG','Instagram','2026-12-03T01:21:00+00:00'::timestamptz,'2026-12-05T00:52:14.496Z'::timestamptz,7691,'recJZpW6lLIy621oY','recBlShZbe7cqtGAG::schedule:recBlShZbe7cqtGAG:2026-12-03T01:21:00+00:00->immediate'),
    (11034,'recHmu20eEQmX4JLq','Facebook','2026-12-03T01:23:00+00:00'::timestamptz,'2026-12-05T00:52:11.400Z'::timestamptz,116,'recJZpW6lLIy621oY','recHmu20eEQmX4JLq::schedule:recHmu20eEQmX4JLq:2026-12-03T01:23:00+00:00->immediate')
 ) v(output_number,record_id,platform,old_slot,new_slot,generation,item,reservation)
 WHERE v.output_number=locked_row.output_number AND v.record_id=locked_row.airtable_record_id
   AND v.platform=locked_row.platform AND v.item=locked_row.content_item_airtable_id;
 IF NOT FOUND OR locked_row.scheduled_post_date IS DISTINCT FROM exact_slot
 OR locked_row.studio_scheduled_at IS NOT NULL OR locked_row.youtube_scheduled_publish_at IS NOT NULL
 OR exact_slot>now()-interval '20 minutes'
 OR (proof->>'original_scheduled_at')::timestamptz IS DISTINCT FROM exact_old
 OR locked_row.publish_status NOT IN ('Ready to Schedule','Ready to Publish')
 OR locked_row.publish_next_retry_at>now()
 OR coalesce(locked_row.platform_publish_response,'{}'::jsonb) NOT IN ('{}'::jsonb,'null'::jsonb)
 OR coalesce(locked_row.platform_publish_response_text,'') NOT IN ('','null','{}','[]')
 OR locked_row.error_messages ?| ARRAY['Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt','Studio_3096_Historical_MAE_Receipt']
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Publish_Locked_At','IG_Story_Locked_By','IG_Story_Locked_At','Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID','YouTube_Upload_Job_ID','IG_Story_Container_ID','IG_Story_Post_ID','Instagram_Reel_Container_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Post_ID','FB_Photo_ID','FB_Video_ID','FB_Slideshow_Meta_Video_ID','TikTok_Draft_Publish_ID','Manual_Published_URL']) k WHERE nullif(btrim(locked_row.error_messages->>k),'') IS NOT NULL)
 OR jsonb_typeof(p_observation) IS DISTINCT FROM 'object'
 OR p_observation->>'output' IS DISTINCT FROM locked_row.output_number::text
 OR p_observation->>'fence_observation' IS DISTINCT FROM 'not_found'
 OR p_observation->>'lane_enabled' IS DISTINCT FROM 'true'
 OR p_observation->>'quarantine' IS DISTINCT FROM 'false'
 OR p_observation->>'lane_busy' IS DISTINCT FROM 'false'
 OR p_observation->>'exact_active' IS DISTINCT FROM 'false'
 OR p_observation->>'exact_committed' IS DISTINCT FROM 'true'
 OR p_observation->>'checked_this_hour' IS DISTINCT FROM 'false'
 OR p_observation->>'observed_at' IS NULL
 OR (p_observation->>'observed_at')::timestamptz NOT BETWEEN now()-interval '15 minutes' AND now()
 OR jsonb_typeof(p_observation->'exact_committed_slots') IS DISTINCT FROM 'array'
 THEN RETURN; END IF;
 IF jsonb_array_length(p_observation->'exact_committed_slots')<>1 OR NOT EXISTS(
 SELECT 1 FROM jsonb_array_elements(p_observation->'exact_committed_slots') x
 WHERE x->>'reservation_id'=exact_reservation
 AND x->>'content_item_id'=exact_item
 AND (x->>'fencing_generation')::integer=exact_generation
 AND (x->>'scheduled_iso')::timestamptz=exact_slot
 AND (x->>'committed_timestamp')::timestamptz>=exact_slot
 AND (x->>'committed_timestamp')::timestamptz<exact_slot+interval '1 minute'
 ) THEN RETURN; END IF;

 IF NOT coalesce(CASE WHEN proof->>'scope_source'='predue_canonical_future'
 THEN public.studio_3159_predue_proof_valid(proof) AND ((proof->>'checked_at')::timestamptz<now()-interval '24 hours' OR locked_row.scheduled_post_date<=now()-interval '20 minutes')
 ELSE
  proof->>'version'='3096-historical-qualification-v1' AND proof->>'authorization_comment'='7264651050'
  AND coalesce(proof->>'scope_source','rolling_canonical_overdue')='rolling_canonical_overdue'
  AND proof->>'historical_nonpublication_proved'='false'
  AND proof->>'provider_disposition'='no_known_success_or_active_operation'
  AND proof->>'source_commit' ~ '^[a-f0-9]{40}$' AND proof->>'workflow_run' ~ '^[0-9]+$'
  AND (proof->>'checked_at')::timestamptz<now()-interval '24 hours'
  AND locked_row.scheduled_post_date<=now()-interval '20 minutes'
  AND (proof->>'original_scheduled_at')::timestamptz<(proof->>'checked_at')::timestamptz
  AND (proof->>'original_approval_at')::timestamptz<=(proof->>'original_scheduled_at')::timestamptz
  AND proof->>'original_approval_at'=coalesce(locked_row.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at',locked_row.error_messages->>'Review_Decision_At')
  AND proof->'technical'->>'original_approved_revision'='true'
  AND proof->'technical'->>'full_decode'='true'
  AND proof->'technical'->>'geometry_duration_audio'='true'
  AND proof->'technical'->>'source_ownership'='true'
  AND jsonb_typeof(proof->'technical'->'sha256')='array'
  AND jsonb_array_length(proof->'technical'->'sha256')>0
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(proof->'technical'->'sha256') h WHERE h !~ '^[a-f0-9]{64}$')
  AND NOT(locked_row.error_messages ?| ARRAY['Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt'])
 END,false)
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles p WHERE p.id=locked_row.content_profile_id AND p.airtable_record_id=proof->>'profile_record_id')

 OR locked_row.error_messages ? 'Studio_3096_Historical_MAE_Receipt'
 OR proof->'original_history' IS DISTINCT FROM locked_row.error_messages-'Studio_3096_Historical_Qualification'
 OR (proof->>'original_scheduled_at')::timestamptz IS DISTINCT FROM exact_old
 OR proof->>'output_record_id' IS DISTINCT FROM locked_row.airtable_record_id
 OR locked_row.studio_scheduled_at IS NOT NULL OR locked_row.publish_hold_set_at IS NOT NULL
 OR (locked_row.publish_hold_released_at IS NOT NULL AND NOT coalesce(
     locked_row.output_number IN (11033,11034)
     AND locked_row.publish_hold_release_actor='owner-chat-explicit-2026-11-23-screenshots'
     AND locked_row.publish_hold_released_at=CASE locked_row.output_number WHEN 11033 THEN '2026-11-23T04:47:52.015299Z'::timestamptz ELSE '2026-11-23T04:47:52.017385Z'::timestamptz END
     AND locked_row.publish_hold_released_at<(proof->>'original_approval_at')::timestamptz
     AND locked_row.publish_hold_reason IS NULL,false))
 OR locked_row.publish_hold_reason IS NOT NULL OR locked_row.published_at IS NOT NULL OR locked_row.platform_post_url IS NOT NULL
 OR locked_row.review_status IS DISTINCT FROM 'Approved' OR locked_row.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR locked_row.publish_method IS DISTINCT FROM 'Automated' OR locked_row.do_not_publish IS DISTINCT FROM false
 OR locked_row.auto_publish_enabled IS DISTINCT FROM true OR locked_row.publish_retry_eligible IS FALSE OR locked_row.test_run_id IS NOT NULL
 OR proof->'media' IS DISTINCT FROM (SELECT jsonb_object_agg(k,to_jsonb(locked_row)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k)
 THEN RETURN; END IF;
 INSERT INTO public.studio_3159_predue_qualification_archive(output_id,output_record_id,checked_at,archived_at,proof)
 VALUES(locked_row.id,locked_row.airtable_record_id,(proof->>'checked_at')::timestamptz,now(),proof)
 ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY UPDATE public.platform_outputs o SET error_messages=proof->'original_history',updated_at=now()
 WHERE o.id=locked_row.id RETURNING o.id;
END;$function$;

REVOKE ALL ON FUNCTION public.studio_3096_archive_expired_immediate_qualification(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_archive_expired_immediate_qualification(jsonb,jsonb) TO service_role;

-- A malformed expected row or missing exact observation must never archive anything.
DO $test$
BEGIN
 IF EXISTS(SELECT 1 FROM public.studio_3096_archive_expired_immediate_qualification('{}'::jsonb,'{}'::jsonb)) THEN RAISE EXCEPTION 'empty CAS accepted'; END IF;
 IF EXISTS(SELECT 1 FROM public.studio_3096_archive_expired_immediate_qualification(NULL,NULL)) THEN RAISE EXCEPTION 'null CAS accepted'; END IF;
END;$test$;
