-- Exact obsolete pipeline hold-reason cleanup only.
-- Existing release events and subsequent original authenticated Factory approval are preserved.
-- 46426953679 proved current approved final/preview byte identity, original audio stems and duration.
-- 46362499822 found no initial fence/active reservation on #11221.
-- Original historical voice is retained; never regenerate solely to change that already approved voice.
DO $repair$
DECLARE
  scope jsonb := $proof$[{"output":11221,"record_id":"recZYUkGnBDBJrsDf","expected":"72e8b7bc9232b6a4d7839d87c3e484e6","approval_request":"070f376b-0754-4cbd-83a7-6acf69190004","final":"https://drive.google.com/file/d/1MX4sp-Bg8Kkhp2lDyO761ahXHKTNM1o1/view","preview":"https://media.chicagoshining.com/studio/previews/recZYUkGnBDBJrsDf/jobs/job-20261125161502-dcfbbcd3.mp4","music_asset":"rec2Tv0guQNHkcACP","voice_url":"https://media.chicagoshining.com/studio/previews/story-voiceover/rec1IvSP9aGeOQRfd/c794387245520b188bb45588addeb137cf4cc6237e5d7d2324b476f6b90ebfaa.mp3","final_sha":"37d9817241874b5f9371ae719c573f24a2b5a788c840f4cf735400c9132663cb","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"bc89fc89aa041a774362fb8d29ec23ccfa7051fc4f9de045847164ef5a2b1b63","seconds":10,"frames":300}]$proof$::jsonb;
  item jsonb; old public.platform_outputs; after_row public.platform_outputs; held_at timestamptz; released_at timestamptz;
BEGIN
  IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[11221]
    THEN RAISE EXCEPTION 'exact Vizcaya overdue scope required'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
    SELECT * INTO STRICT old FROM public.platform_outputs WHERE output_number=(item->>'output')::integer AND airtable_record_id=item->>'record_id' FOR UPDATE;
    IF md5(to_jsonb(old)::text) IS DISTINCT FROM item->>'expected'
      OR old.publish_hold_source IS DISTINCT FROM 'pipeline' OR old.publish_hold_actor IS DISTINCT FROM 'system'
      OR old.publish_hold_reason IS DISTINCT FROM 'Music duration not verified; repair before rendering.'
      OR old.publish_hold_released_at IS NULL OR old.publish_hold_released_at<=old.publish_hold_set_at
      OR old.publish_hold_release_actor IS DISTINCT FROM 'chatgpt_assistant_owner_requested_release_3017'
      OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM item->>'approval_request'
      OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM old.airtable_record_id
      OR (old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at')::timestamptz <=old.publish_hold_released_at
      OR (old.error_messages->>'Review_Decision_At')::timestamptz IS DISTINCT FROM (old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at')::timestamptz
      OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing' OR old.render_status IS DISTINCT FROM 'Rendered'
      OR old.publish_status IS DISTINCT FROM 'Ready to Schedule' OR old.publish_method IS DISTINCT FROM 'Automated'
      OR old.do_not_publish IS DISTINCT FROM false OR old.auto_publish_enabled IS DISTINCT FROM true OR old.publish_retry_eligible IS FALSE
      OR old.platform IS DISTINCT FROM 'Instagram' OR old.platform_output_type IS DISTINCT FROM 'Instagram Story'
      OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
      OR old.error_messages->>'IG_Story_Status' IS NOT NULL
      OR old.error_messages ?| ARRAY['Studio_Publish_Dispatch_Count','Studio_Publish_Dispatch_At','Publish_Attempt_Count','IG_Story_Container_ID','IG_Story_Post_ID','Instagram_Reel_Container_ID','Publish_Locked_By','Publish_Locked_At','IG_Story_Locked_By','IG_Story_Locked_At']
      OR old.test_run_id IS NOT NULL OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.scheduled_post_date>=now()
      OR old.final_file_url IS DISTINCT FROM item->>'final' OR old.studio_preview_url IS DISTINCT FROM item->>'preview'
      OR old.error_messages->>'Selected_Music_Media_Asset_ID' IS DISTINCT FROM item->>'music_asset'
      OR old.error_messages->>'Voiceover_URL' IS DISTINCT FROM item->>'voice_url'
      OR old.render_total_frames IS DISTINCT FROM (item->>'frames')::integer OR (item->>'frames')::integer<>300
      OR abs((item->>'seconds')::numeric-10)>.1
      OR old.error_messages ?| ARRAY['Studio_3096_Stale_Music_Hold_Resolution_v1','Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt']
    THEN RAISE EXCEPTION 'original hold/approval/media identity changed: %',old.output_number; END IF;
    SELECT max(occurred_at) FILTER(WHERE operation='held'),max(occurred_at) FILTER(WHERE operation='released') INTO held_at,released_at
      FROM public.platform_output_hold_events WHERE output_uuid=old.id;
    IF held_at IS NULL OR released_at IS NULL OR released_at<=held_at OR released_at>(old.error_messages->>'Review_Decision_At')::timestamptz
      OR EXISTS(SELECT 1 FROM public.platform_output_hold_events h WHERE h.output_uuid=old.id AND h.operation='held' AND h.occurred_at>released_at)
    THEN RAISE EXCEPTION 'existing release history unverified: %',old.output_number; END IF;
    UPDATE public.platform_outputs SET publish_hold_reason=NULL,
      error_messages=old.error_messages||jsonb_build_object('Studio_3096_Stale_Music_Hold_Resolution_v1',
      jsonb_build_object('version','3096-stale-music-hold-resolution-v1','original_hold_reason',old.publish_hold_reason,'original_hold_set_at',old.publish_hold_set_at,
      'original_hold_released_at',old.publish_hold_released_at,'original_release_note',old.publish_hold_release_note,'original_approval_at',old.error_messages->>'Review_Decision_At',
      'audio_proof_run','46426953679','audio_proof_job','141876338551','independent_nonnarrated_music_windows',2,'fence_proof_run','46362499822','final_sha256',item->>'final_sha','music_sha256',item->>'music_sha','original_voice_sha256',item->>'voice_sha',
      'original_audio_preserved',true,'duration_verified',true,'creative_changed',false,'qualification_required',true,'provider_writes',0)),
      updated_at=clock_timestamp() WHERE id=old.id;
    SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
    IF after_row.publish_hold_reason IS NOT NULL OR (to_jsonb(after_row)-ARRAY['publish_hold_reason','error_messages','updated_at']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['publish_hold_reason','error_messages','updated_at'])
      OR after_row.error_messages-'Studio_3096_Stale_Music_Hold_Resolution_v1' IS DISTINCT FROM old.error_messages
      THEN RAISE EXCEPTION 'unexpected canonical change: %',old.output_number; END IF;
  END LOOP;
END $repair$;
SELECT output_number,publish_hold_reason,review_status,publish_status,scheduled_post_date,publish_retry_eligible,
 error_messages->'Studio_3096_Stale_Music_Hold_Resolution_v1'->>'creative_changed' AS creative_changed
 FROM public.platform_outputs WHERE output_number IN (11221) ORDER BY output_number;
