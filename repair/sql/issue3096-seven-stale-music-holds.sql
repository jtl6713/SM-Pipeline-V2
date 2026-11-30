-- Exact obsolete pipeline hold-reason cleanup only.
-- Existing release events and subsequent original authenticated Factory approval are preserved.
-- 46297576261 proved current approved final/preview byte identity, original audio stems and duration.
-- 46362499822 found no initial fences/active reservations on these seven.
-- Original historical voice is retained; never regenerate solely to change that already approved voice.
DO $repair$
DECLARE
  scope jsonb := $proof$[{"output":11211,"record_id":"recfzLLFKupf9S2zq","expected":"904966aa72cb98ecb8a125711e4550b8","approval_request":"c0fb3276-7b4b-4490-8184-3bba5dede227","final":"https://drive.google.com/file/d/1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS/view","preview":"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4","music_asset":"recu1x77Gy50AlYLI","voice_url":"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download","final_sha":"8d03a35f90e8fcd617a902d7c8a9a2b7ecdc366c8447fd751e33a08b393decfe","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"415035bcf313d4efab6a372281c932470a42c91e165ac93938b2419b44afd9de","seconds":30,"frames":900},{"output":11231,"record_id":"rec6ZCHaBK3OPtzOd","expected":"1eb559a5708d8cce16dd29fed166ddd2","approval_request":"070f376b-0754-4cbd-83a7-6acf69190004","final":"https://drive.google.com/file/d/1LsOKr-i0vgCEZ1Y17NzqRptDzzI2HFUa/view","preview":"https://media.chicagoshining.com/studio/previews/rec9QBtII1D3mQize/jobs/job-20261125065416-b41da04f.mp4","music_asset":"recu1x77Gy50AlYLI","voice_url":"https://drive.google.com/uc?id=1kC3r_zk6lcMQZRXUnT22mkaSmDOCmt19&export=download","final_sha":"f2aac0c9ef21e3d36eb283ea1247cc2ef90d9a895e20d284c55ceabf7fb7336a","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"ee4a5ebc745c6d2342aebcf54ae001581d4a25fb5a5466cef462607c6b0b274a","seconds":30,"frames":900},{"output":11236,"record_id":"recDpIhU2YQzjNX8a","expected":"3ee0a45d8cce8e24335f0ebe89e5ff3c","approval_request":"c926cf36-e993-42c9-816c-b0366265641f","final":"https://drive.google.com/file/d/1OQOKhg8eUdrIXRhPPj3-fq7JLTxN7EEK/view","preview":"https://media.chicagoshining.com/studio/previews/recDpIhU2YQzjNX8a/jobs/job-20261125154939-64d7cd09.mp4","music_asset":"recGi7dAEYQpjJE1Y","voice_url":"https://drive.google.com/uc?id=12JWSIHpxeRtKmz4LGt_9ZqQagKpBAndi&export=download","final_sha":"20fc9cf73afc4e4998b64e371745919ecd0419cf8fd226407a430014be386679","music_sha":"6f7ec975072e0f7e8ab0b1714b831fa045a9f62f2f7c6802509eff691b66697c","voice_sha":"f2542db9dbcc8ccbfaddcb633a3cb90505572b774c7bc913dcd9c360c73c3818","seconds":30,"frames":900},{"output":11265,"record_id":"recdpFoKZso5MJvqP","expected":"adb2e6e89dc7efe3306ae45d854c532c","approval_request":"070f376b-0754-4cbd-83a7-6acf69190004","final":"https://drive.google.com/file/d/17WH3ddVp-qvcmoCDGLjfP-aVgVPhLCmr/view","preview":"https://media.chicagoshining.com/studio/previews/recB1EBNPlsSH2wic/jobs/job-20261125132434-a0b2afff.mp4","music_asset":"recu1x77Gy50AlYLI","voice_url":"https://drive.google.com/uc?id=1lHPNwvW95PSxfXnPYIVqLdOVX4V0qsh3&export=download","final_sha":"c120da85c993d9aba6b663734faf711787ff81c111576d2d848f8d514dae3a44","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"5dc920352c6c9179e2dc9f34c3da7a30e6842b15297c5862b9e7a4eade6f1e4d","seconds":30,"frames":900},{"output":11313,"record_id":"recNSZat1EbYwKHYP","expected":"a87d1c0e0d48542767ecaccfcab374ba","approval_request":"c926cf36-e993-42c9-816c-b0366265641f","final":"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view","preview":"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4","music_asset":"rec2Tv0guQNHkcACP","voice_url":"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download","final_sha":"49b8dfea9eef9f0e2ace5b36212ae667ddd6438d87f040c277c5443b2748fd18","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"a1e93c69d3010b3640eefa9483bfde3ccc340ccaef7c588a4ea91cb6c5ba454f","seconds":30,"frames":900},{"output":11315,"record_id":"rec14ac9uFPpXEwJ4","expected":"52181907180dcf8a5b0eb06478584d76","approval_request":"0f84471f-514e-4c8f-8096-345b4828111f","final":"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view","preview":"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4","music_asset":"rec2Tv0guQNHkcACP","voice_url":"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download","final_sha":"49b8dfea9eef9f0e2ace5b36212ae667ddd6438d87f040c277c5443b2748fd18","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"a1e93c69d3010b3640eefa9483bfde3ccc340ccaef7c588a4ea91cb6c5ba454f","seconds":30,"frames":900},{"output":11326,"record_id":"rec3ryKwcQbNcODCb","expected":"1c7e5381a074c94927e009cd90f46f7c","approval_request":"7871ea2c-aa48-44f3-be0b-697f11975974","final":"https://drive.google.com/file/d/1ydZzdOcuks9IyRhmC3d72MO0r6YVvSHM/view","preview":"https://media.chicagoshining.com/studio/previews/recf2NMDrZMXhQXA1/jobs/job-20261125172039-7d3402c0.mp4","music_asset":"rec2Tv0guQNHkcACP","voice_url":"https://drive.google.com/uc?id=1CO6PKM5lxo3Quwsse374P7Ki6U_TvFyx&export=download","final_sha":"c48839609a10cc228cc5dfb829e7d32a53b5b9e36a25629368d1a98db297a0a1","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"fe26e902fdee617d7965954635a0cbd4af63204c015091b32fcb6bb8c335f714","seconds":30,"frames":900}]$proof$::jsonb;
  item jsonb; old public.platform_outputs; after_row public.platform_outputs; held_at timestamptz; released_at timestamptz;
BEGIN
  IF (SELECT array_agg((x->>'output')::integer ORDER BY (x->>'output')::integer) FROM jsonb_array_elements(scope) x) IS DISTINCT FROM ARRAY[11211,11231,11236,11265,11313,11315,11326]
    THEN RAISE EXCEPTION 'exact seven scope required'; END IF;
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
      'audio_proof_run','46297576261','fence_proof_run','46362499822','final_sha256',item->>'final_sha','music_sha256',item->>'music_sha','original_voice_sha256',item->>'voice_sha',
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
 FROM public.platform_outputs WHERE output_number IN (11211,11231,11236,11265,11313,11315,11326) ORDER BY output_number;
