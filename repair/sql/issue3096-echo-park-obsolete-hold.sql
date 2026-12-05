-- Exact obsolete pipeline hold-reason cleanup only.
-- Existing release events and subsequent original authenticated Factory approval are preserved.
-- 46373086540 proved current approved final/preview byte identity, original audio stems and duration.
-- 46362499822 found no initial fence/active reservation on #11256.
-- Original historical voice is retained; never regenerate solely to change that already approved voice.
DO $repair$
DECLARE
  scope jsonb := $proof$[{"output":11256,"record_id":"rec6VUskSZmVWAFuY","expected":"c491fef8752c78319491ebcf46b597bc","approval_request":"5dd2e5f2-c2cd-46a5-9958-584177b13bfe","final":"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view","preview":"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4","music_asset":"receQJXFhy6T5Q2XT","voice_url":"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download","final_sha":"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029","music_sha":"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931","voice_sha":"ccf101af778bd541d569a96738ba7c7c072eaf20739f41ae170d9d3c9c91e0cb","seconds":30,"frames":900}]$proof$::jsonb;
  item jsonb; old public.platform_outputs; after_row public.platform_outputs; held_at timestamptz; released_at timestamptz;
BEGIN
  IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[11256]
    THEN RAISE EXCEPTION 'exact Echo Park overdue scope required'; END IF;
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
      OR old.platform IS DISTINCT FROM 'TikTok' OR old.platform_output_type IS DISTINCT FROM 'TikTok Video'
      OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
      OR old.tiktok_draft_status IS NOT NULL
      OR old.error_messages ?| ARRAY['Studio_Publish_Dispatch_Count','Studio_Publish_Dispatch_At','Publish_Attempt_Count','TikTok_Draft_Publish_ID','Publish_Locked_By','Publish_Locked_At']
      OR old.test_run_id IS NOT NULL OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.scheduled_post_date>=now()
      OR old.final_file_url IS DISTINCT FROM item->>'final' OR old.studio_preview_url IS DISTINCT FROM item->>'preview'
      OR old.error_messages->>'Selected_Music_Media_Asset_ID' IS DISTINCT FROM item->>'music_asset'
      OR old.error_messages->>'Voiceover_URL' IS DISTINCT FROM item->>'voice_url'
      OR old.render_total_frames IS DISTINCT FROM (item->>'frames')::integer OR (item->>'frames')::integer<>900
      OR abs((item->>'seconds')::numeric-30)>.1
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
      'audio_proof_run','46373086540','audio_proof_job','141694292357','short_stem_heldout_windows',8,'fence_proof_run','46362499822','final_sha256',item->>'final_sha','music_sha256',item->>'music_sha','original_voice_sha256',item->>'voice_sha',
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
 FROM public.platform_outputs WHERE output_number IN (11256) ORDER BY output_number;
