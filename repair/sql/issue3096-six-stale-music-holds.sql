-- Exact obsolete pipeline hold-reason cleanup only.
-- Existing release events and subsequent original authenticated Factory approval are preserved.
-- Protected proof 47474642497: original approved media, original owned stems, verified music duration, full decode.
-- Protected proof 47474642417: all six exact lane/fence observations clear at 03:41:49Z.
-- Original historical voice is retained; never regenerate solely to change that already approved voice.
DO $repair$
DECLARE
  scope jsonb := $proof$[{"output":11201,"record_id":"recU8UApFqpBbWWED","expected":"885826afcbf288f28b6a4f05bb791e1a","updated_at":"2026-11-26 06:22:29+00","platform":"YouTube","platform_output_type":"YouTube Short","slot":"2026-12-04 11:31:00+00","profile_id":"recF7UAn0LkMZZrWZ","approval_request":"c0fb3276-7b4b-4490-8184-3bba5dede227","final":"https://drive.google.com/file/d/1bA9dHYtqv9Hk5KunnE7GgxRTEfU9JnOC/view","preview":"https://media.chicagoshining.com/studio/previews/recDq8zXGSpvm0GIH/jobs/job-20261125030923-716fed86.mp4","music_asset":"recYjnGsspoRJue6C","voice_url":"https://drive.google.com/uc?id=1LhqIafwEgPVYcARCyNXq4Z-1NGENaNDw&export=download","final_sha":"add787a0a17ab0f99e32621b9b34fa547b20a9b1039c35be8290a11c905a42c4","music_sha":"9a75c528f5a2184fdfe03242ba39adbdec0d749556ed9a964382c9f1e33ae614","voice_sha":"4f4ceec3d7ca885a8756b1ec9c9606374c5b6574a32748a8432bf2219d6856df","frames":900,"seconds":30},{"output":11210,"record_id":"recctOKeqA368twCE","expected":"4f5b91ada36606995f9390df52fd77e9","updated_at":"2026-11-26 06:22:11.889+00","platform":"Facebook","platform_output_type":"Facebook Reel","slot":"2026-12-04 06:06:00+00","profile_id":"recF7UAn0LkMZZrWZ","approval_request":"c0fb3276-7b4b-4490-8184-3bba5dede227","final":"https://drive.google.com/file/d/1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS/view","preview":"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4","music_asset":"recu1x77Gy50AlYLI","voice_url":"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download","final_sha":"8d03a35f90e8fcd617a902d7c8a9a2b7ecdc366c8447fd751e33a08b393decfe","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"415035bcf313d4efab6a372281c932470a42c91e165ac93938b2419b44afd9de","frames":900,"seconds":30},{"output":11212,"record_id":"rec6JL5TPIL7rhLCH","expected":"e7cce42ba2651295d8731498d69df8a9","updated_at":"2026-11-26 06:21:52.593+00","platform":"YouTube","platform_output_type":"YouTube Short","slot":"2026-12-02 11:31:00+00","profile_id":"recF7UAn0LkMZZrWZ","approval_request":"5dd2e5f2-c2cd-46a5-9958-584177b13bfe","final":"https://drive.google.com/file/d/1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS/view","preview":"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4","music_asset":"recu1x77Gy50AlYLI","voice_url":"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download","final_sha":"8d03a35f90e8fcd617a902d7c8a9a2b7ecdc366c8447fd751e33a08b393decfe","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"415035bcf313d4efab6a372281c932470a42c91e165ac93938b2419b44afd9de","frames":900,"seconds":30},{"output":11254,"record_id":"rec6Pg44RA2TwOnBW","expected":"cdb106b9ee6326d17ee0934cd34b46ce","updated_at":"2026-11-26 06:21:55.918+00","platform":"Facebook","platform_output_type":"Facebook Reel","slot":"2026-12-02 16:30:00+00","profile_id":"recF7UAn0LkMZZrWZ","approval_request":"5dd2e5f2-c2cd-46a5-9958-584177b13bfe","final":"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view","preview":"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4","music_asset":"receQJXFhy6T5Q2XT","voice_url":"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download","final_sha":"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029","music_sha":"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931","voice_sha":"ccf101af778bd541d569a96738ba7c7c072eaf20739f41ae170d9d3c9c91e0cb","frames":900,"seconds":30},{"output":11255,"record_id":"recabAE8rU96FLUO2","expected":"d6884913d72cb767568173775932adc5","updated_at":"2026-11-26 06:22:07.727+00","platform":"YouTube","platform_output_type":"YouTube Short","slot":"2026-12-03 11:31:00+00","profile_id":"recF7UAn0LkMZZrWZ","approval_request":"5dd2e5f2-c2cd-46a5-9958-584177b13bfe","final":"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view","preview":"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4","music_asset":"receQJXFhy6T5Q2XT","voice_url":"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download","final_sha":"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029","music_sha":"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931","voice_sha":"ccf101af778bd541d569a96738ba7c7c072eaf20739f41ae170d9d3c9c91e0cb","frames":900,"seconds":30},{"output":11337,"record_id":"recrYAgLe1h1HIWzs","expected":"3d8e686ab5190fdb4505de95a03ea345","updated_at":"2026-11-26 13:27:16.861+00","platform":"Instagram","platform_output_type":"Instagram Reel","slot":"2026-12-03 03:25:00+00","profile_id":"recpNlNn6U6eq0M9r","approval_request":"0f84471f-514e-4c8f-8096-345b4828111f","final":"https://drive.google.com/file/d/13ihaa4b8iSrxBv2adbHWcxRUBsWOudu5/view","preview":"https://media.chicagoshining.com/studio/previews/recrYAgLe1h1HIWzs/jobs/job-20261125145346-0b0386cd.mp4","music_asset":"rec2Tv0guQNHkcACP","voice_url":"https://drive.google.com/uc?id=1PJlDeoK6J7xJ_PnZLoJkXywKoxpe1gLi&export=download","final_sha":"cd86ecce9c3f01c117b6fa8fd3e3b70237ac2a778f15fa8f68ea29163eb80da8","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"64d218de4d00c5330494d87b798f6088009b564f5cd35e0362fe703ee67c81af","frames":900,"seconds":30}]$proof$::jsonb;
  item jsonb; old public.platform_outputs; after_row public.platform_outputs; held_at timestamptz; released_at timestamptz;
BEGIN
  IF clock_timestamp() > '2026-12-05T04:11:49Z'::timestamptz THEN RAISE EXCEPTION 'live fence proof expired'; END IF;
  IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[11201,11210,11212,11254,11255,11337]
    THEN RAISE EXCEPTION 'exact six scope required'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
    SELECT * INTO STRICT old FROM public.platform_outputs WHERE output_number=(item->>'output')::integer AND airtable_record_id=item->>'record_id' FOR UPDATE;
    IF md5(to_jsonb(old)::text) IS DISTINCT FROM item->>'expected'
      OR old.updated_at IS DISTINCT FROM (item->>'updated_at')::timestamptz
      OR old.platform IS DISTINCT FROM item->>'platform' OR old.platform_output_type IS DISTINCT FROM item->>'platform_output_type'
      OR old.scheduled_post_date IS DISTINCT FROM (item->>'slot')::timestamptz
      OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'authority' IS DISTINCT FROM 'supabase'
      OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'actor_provenance' IS DISTINCT FROM 'authenticated_factory_submission'
      OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'profile_record_id' IS DISTINCT FROM item->>'profile_id'
      OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->'scheduled' IS DISTINCT FROM 'true'::jsonb
      OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->'published' IS DISTINCT FROM 'false'::jsonb
      OR old.error_messages->>'Studio_Effective_Video_Duration_Seconds' IS DISTINCT FROM '30'
      OR (old.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb->>'sha256' IS DISTINCT FROM item->>'final_sha'
      OR (old.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb->'contract'->>'frames' IS DISTINCT FROM '900'
      OR (old.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb->'contract'->'seconds' IS DISTINCT FROM '30'::jsonb
      OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
      OR EXISTS (SELECT 1 FROM jsonb_each(old.error_messages) e WHERE (e.key ~* '(Lock|Dispatch|Attempt|Post_ID|Media_ID|Container_ID|Response_JSON|Manual_Fallback|Hold_Active|Historical_Qualification|MAE_Receipt|Creative_QA_Hold|Stale_Music_Hold_Resolution)') AND e.value NOT IN ('null'::jsonb,'false'::jsonb,'""'::jsonb,'{}'::jsonb,'[]'::jsonb))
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
      'audio_proof_run','47474642497','fence_proof_run','47474642417','final_sha256',item->>'final_sha','music_sha256',item->>'music_sha','original_voice_sha256',item->>'voice_sha',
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
 FROM public.platform_outputs WHERE output_number IN (11201,11210,11212,11254,11255,11337) ORDER BY output_number;
