-- #4522 / #3094: reviewed one-time format correction. No schema changes.
-- Run only after the matching Worker readback safeguard is deployed, and
-- under the protected production recovery window with no active producer.
-- Every predicate is exact. Any changed state rolls the entire operation back.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
DO $recovery$
DECLARE
  req public.production_requests%ROWTYPE;
  idea public.idea_candidates%ROWTYPE;
  parent public.content_items%ROWTYPE;
  wrong public.platform_outputs%ROWTYPE;
  proof jsonb;
  n integer;
  photo_ids jsonb := '["recDVUEaQoQS0LAzY","recG9uXvaMwk6CmUk","recG8DGhWiynFnMJb","recFTAB36UJbi3V66","recVAtFIlBpd7B723","rec5znYpF5O9HljiK","recBzt5XT8P91eZjz","rec0tztuBN5voBrem"]';
BEGIN
  SELECT * INTO STRICT req FROM public.production_requests
    WHERE id='773aae0c-89eb-443d-b738-19f63a05b3e3' AND airtable_record_id='recJ0BBYDZLaHt6G0' FOR UPDATE;
  IF req.publish_status ? 'City_Island_4522_Recovery' THEN
    RAISE EXCEPTION 'Recovery receipt already exists; resume ordinary production, do not repeat';
  END IF;
  SELECT * INTO STRICT idea FROM public.idea_candidates
    WHERE id=req.idea_candidate_id AND airtable_record_id='rec0b6e1f24a7f437' FOR UPDATE;
  SELECT * INTO STRICT parent FROM public.content_items
    WHERE id='8becb054-6751-40be-ac01-79015a134706' AND airtable_record_id='recAXUfUCbt9VWvhp' AND production_request_id=req.id FOR UPDATE;
  SELECT * INTO STRICT wrong FROM public.platform_outputs
    WHERE id='d9a296c4-38c9-424b-adeb-430d094005c1' AND airtable_record_id='recuY71cqPtUJKH4W' AND output_number=11908 AND content_item_id=parent.id FOR UPDATE;
  PERFORM 1 FROM public.production_request_outputs WHERE production_request_id=req.id FOR UPDATE;
  IF req.request_status IS DISTINCT FROM 'Submitted' OR req.promoted_content_item_id IS NOT NULL
    OR req.publish_status->>'Active' IS DISTINCT FROM 'true'
    OR COALESCE(req.publish_status->>'Test_Run_ID','') <> ''
    OR req.publish_status->>'Master_Content_Type' IS DISTINCT FROM 'Vertical Short Video'
    OR req.production_job->>'job_id' IS DISTINCT FROM 'spj-207c944674bc'
    OR req.production_job->>'step' IS DISTINCT FROM 'stamp'
    OR req.production_job->>'percent' IS DISTINCT FROM '58'
    OR req.master_asset_status IS DISTINCT FROM 'Ready'
    OR req.production_notes NOT LIKE 'origin=prepare-to-review%'
    OR idea.status IS DISTINCT FROM 'Promoted'
    OR idea.payload->>'Promoted_Content_Record_ID' IS DISTINCT FROM parent.airtable_record_id
    OR idea.payload->'Production Requests' IS DISTINCT FROM jsonb_build_array(req.airtable_record_id)
    OR idea.payload->>'Production_Content_Type' IS DISTINCT FROM 'Vertical Short Video'
    OR idea.payload->>'Production_Config_Notes' NOT LIKE 'Approved via I2/I3 video configuration form.%'
    OR idea.payload->'Studio_Matched_Media_Assets' IS DISTINCT FROM photo_ids
    OR (SELECT jsonb_agg(a->>'media_asset_record_id' ORDER BY ord) FROM jsonb_array_elements(req.master_assets) WITH ORDINALITY AS x(a,ord)) IS DISTINCT FROM photo_ids
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(req.master_assets) a WHERE a->>'source' IS DISTINCT FROM 'library' OR a->>'media_kind' IS DISTINCT FROM 'photo' OR a->>'mime_type' IS DISTINCT FROM 'image/jpeg' OR COALESCE(a->>'google_drive_file_id','')='')
    OR (SELECT count(*) FROM public.production_requests WHERE idea_candidate_id=idea.id AND request_status IN ('Draft','Ready','Submitted','Promoted'))<>1
    OR (SELECT count(*) FROM public.content_items WHERE production_request_id=req.id)<>1
    OR (SELECT count(*) FROM public.platform_outputs WHERE content_item_id=parent.id)<>1
    OR parent.extras->'Source_Candidate' IS DISTINCT FROM jsonb_build_array(idea.airtable_record_id)
    OR parent.extras->>'Content_Type' IS DISTINCT FROM 'Vertical Short Video'
    OR COALESCE(parent.extras->>'Voiceover_URL','')<>'' OR COALESCE(parent.thumbnail_url,'')<>''
    OR parent.preferred_music_asset_id IS NOT NULL
    OR wrong.content_profile_id IS DISTINCT FROM parent.content_profile_id
    OR wrong.platform IS DISTINCT FROM 'Instagram' OR wrong.studio_output_type IS DISTINCT FROM 'Reel'
    OR wrong.output_status IS DISTINCT FROM 'In Production'
    OR wrong.review_status IS DISTINCT FROM 'Pending Review'
    OR wrong.publish_status IS DISTINCT FROM 'Not Ready'
    OR wrong.do_not_publish IS DISTINCT FROM true
    OR wrong.auto_publish_enabled IS DISTINCT FROM false
    OR wrong.publish_hold_source IS DISTINCT FROM 'pipeline'
    OR wrong.publish_hold_reason IS DISTINCT FROM 'Recovery fanout requires separate safety verification before publishing.'
    OR wrong.scheduled_post_date IS NOT NULL OR wrong.studio_scheduled_at IS NOT NULL OR wrong.youtube_scheduled_publish_at IS NOT NULL
    OR wrong.published_at IS NOT NULL OR COALESCE(wrong.platform_post_url,'')<>''
    OR wrong.platform_publish_response IS NOT NULL OR COALESCE(wrong.platform_publish_response_text,'')<>''
    OR wrong.publish_next_retry_at IS NOT NULL OR COALESCE(wrong.test_run_id,'')<>''
    OR wrong.production_approved_at IS DISTINCT FROM (req.publish_status->>'Submitted_At')::timestamptz
    OR EXISTS(SELECT 1 FROM unnest(ARRAY['SM_Factory_Supabase_Approval_Receipt','Review_Decision_At','Studio_Selected_Photo_Render_Claim','Studio_Selected_Photo_R5_Artifact_Reservation','Final_File_ID','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','TikTok_Draft_Publish_ID','Instagram_Reel_Container_ID','IG_Story_Container_ID','IG_Story_Post_ID','FB_Slideshow_Meta_Video_ID']) k WHERE COALESCE(wrong.error_messages->>k,'')<>'')
    OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k WHERE COALESCE(wrong.error_messages->>k,'') NOT IN ('','0'))
    OR COALESCE(wrong.remotion_job_id,'')<>''
    OR COALESCE(wrong.render_status,'')<>'' OR COALESCE(wrong.final_file_url,'')<>'' OR COALESCE(wrong.publish_asset_url,'')<>''
    OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=wrong.id)
    OR EXISTS(SELECT 1 FROM public.studio_r5_final_artifact_reservations WHERE output_id=wrong.id)
    OR EXISTS(SELECT 1 FROM public.studio_global_workload_leases WHERE lease_until>now())
    OR (SELECT count(*) FROM public.production_request_outputs WHERE production_request_id=req.id AND enabled)=0
    OR (SELECT array_agg(platform||'::'||output_type ORDER BY platform||'::'||output_type) FROM public.production_request_outputs WHERE production_request_id=req.id AND enabled)
      IS DISTINCT FROM ARRAY['Facebook::Reel','Facebook::Story','Instagram::Reel','Instagram::Story','TikTok::Video Draft']
    OR EXISTS(SELECT 1 FROM public.production_request_outputs WHERE production_request_id=req.id AND platform_output_id IS NOT NULL)
  THEN RAISE EXCEPTION 'City Island exact recovery precondition changed; no writes'; END IF;
  proof := jsonb_build_object('schema','studio.city-island-format-recovery.1','request_id',req.id,'content_id',parent.id,'retired_output_id',wrong.id,
      'owner_confirmed','2026-12-12: Photo Set, not video','recorded_at',clock_timestamp(),
      'original_job',req.production_job,'original_plan',req.output_plan,'original_variant_manifest',req.variant_manifest,
      'original_idea_config',idea.payload->'Production_Config_Notes','original_parent_extras',parent.extras,
      'original_parent_voiceover_status',parent.voiceover_status,'ordered_photos',photo_ids);
  -- Keep the erroneous output for audit with its existing hold. Never release,
  -- delete, repurpose or change its original platform/type or approval timestamp.
  UPDATE public.platform_outputs SET output_status='Skipped',publish_retry_eligible=false,
      error_messages=error_messages||jsonb_build_object('Studio_4522_Retirement',jsonb_build_object(
        'schema',proof->>'schema','request_id',req.id,'content_id',parent.id,'retired_output_id',wrong.id)),
      updated_at=clock_timestamp()
    WHERE id=wrong.id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Retirement count mismatch'; END IF;
  UPDATE public.production_request_outputs SET enabled=false,updated_at=clock_timestamp()
    WHERE production_request_id=req.id AND enabled;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>5 THEN RAISE EXCEPTION 'Old destination count mismatch'; END IF;
  UPDATE public.idea_candidates SET payload=payload||jsonb_build_object(
    'Production_Content_Type','Photo Set','Production_Target_Platforms',jsonb_build_array('Instagram','Facebook','TikTok'),
    'Production_Config_Notes','media_asset_ids='||(SELECT string_agg(value,',' ORDER BY ord) FROM jsonb_array_elements_text(photo_ids) WITH ORDINALITY AS x(value,ord))||E'\norigin=prepare-to-review',
    'Production_Include_Voiceover','No','Production_Include_Background_Music','No','Production_Carousel_Image_Mode','Manual Upload','Production_Carousel_Slide_Count',8,
    'Production_Video_Duration',NULL,'Production_Video_Clip_Count',NULL),updated_at=clock_timestamp()
    WHERE id=idea.id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Idea correction count mismatch'; END IF;
  -- Correct the original I4 parent in the same transaction. The normal
  -- directive sync does not set Content_Type; retaining the video parent would
  -- let P2/P3 choose narration/video defaults even with a native destination plan.
  UPDATE public.content_items SET extras=COALESCE(extras,'{}'::jsonb)||jsonb_build_object(
      'Content_Type','Carousel','Include_Voiceover','No','Include_Background_Music','No','Include_Thumbnail','No',
      'Carousel_Image_Mode','Manual Upload','Carousel_Slide_Count',8,'Thumbnail_Status','Not Needed',
      'Content_Duration',NULL,'Video_Clip_Count',NULL),voiceover_status='Not Needed',updated_at=clock_timestamp()
    WHERE id=parent.id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Parent format correction count mismatch'; END IF;
  -- Open an explicit, audited same-parent revision, not an unguarded retry.
  -- Preserve the old job/plan in the receipt. Normal plan and variant builders
  -- must supply the replacement destinations and valid crop receipts.
  UPDATE public.production_requests SET request_status='Draft',production_job='{}',output_plan='{}',output_plan_status='None',
    variant_manifest='{}',variant_status='None',production_notes=production_notes||E'\n[factory-revision-open] by=owner-confirmed-4522',
    publish_status=publish_status||jsonb_build_object('City_Island_4522_Recovery',proof,'Submitted_At',NULL,
      'Master_Content_Type','Photo Set','Target_Platforms',jsonb_build_array('Instagram','Facebook','TikTok'),
      'Voiceover_Mode','No','Background_Music_Mode','No','Thumbnail_Mode','No',
      'Carousel_Image_Mode','Manual Upload','Carousel_Slide_Count_Mode','Exact','Carousel_Slide_Count_Exact',8,
      'Video_Clip_Count_Mode','AI decides','Video_Clip_Count_Exact',NULL,'Video_Duration_Seconds',NULL,
      'Studio_Item4_State','Assets Ready','Studio_Output_Plan_Status','None','Studio_Variant_Status','None'),
    updated_at=clock_timestamp() WHERE id=req.id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Request correction count mismatch'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.production_requests WHERE id=req.id AND master_assets=req.master_assets AND request_status='Draft' AND publish_status->'City_Island_4522_Recovery'=proof)
    OR NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE id=wrong.id AND output_status='Skipped' AND do_not_publish AND publish_retry_eligible=false)
    OR NOT EXISTS(SELECT 1 FROM public.content_items WHERE id=parent.id AND production_request_id=req.id AND extras->>'Content_Type'='Carousel' AND extras->>'Include_Voiceover'='No' AND extras->>'Include_Background_Music'='No' AND voiceover_status='Not Needed')
    OR EXISTS(SELECT 1 FROM public.production_request_outputs WHERE production_request_id=req.id AND enabled)
  THEN RAISE EXCEPTION 'Recovery commit readback failed'; END IF;
END;
$recovery$;
COMMIT;
