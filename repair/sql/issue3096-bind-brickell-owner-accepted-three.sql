-- Execute only after reviewed validator migration and worker deployment.
-- Exact owner-approved Brickell archive 47480305826/145549505777; independent lane proof 47480588147/145550344600.
DO $bind$
DECLARE
 scope constant jsonb := $scope$[{"output":11246,"id":"rechGp2O1CBjGyetM","expected":"18c83a029cd42e8c1c250fcef0c28e3a","approval":"2026-11-29T17:01:31.740Z","verified":"2026-12-05T04:46:00.707856Z","platform":"Instagram","type":"Instagram Reel","sha":"bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/brickell-shared-audio/bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78.mp4","archive":"1x4fGcVkVz4tgYnDRDVUSLqd2n_vnbJBN","source":"1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb","original_sha":"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b"},{"output":11247,"id":"recKuxwvLaWscxH96","expected":"6ee9b19809a27f81b7d8063ea3f3fcf6","approval":"2026-11-29T17:01:34.699Z","verified":"2026-12-05T04:46:00.802348Z","platform":"Facebook","type":"Facebook Reel","sha":"bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/brickell-shared-audio/bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78.mp4","archive":"1x4fGcVkVz4tgYnDRDVUSLqd2n_vnbJBN","source":"1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb","original_sha":"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b"},{"output":11249,"id":"recgr10CGfPa5AsIM","expected":"c463418d0f7a25fe10f74d85bc00cc04","approval":"2026-11-29T17:01:28.881Z","verified":"2026-12-05T04:46:00.892062Z","platform":"YouTube","type":"YouTube Short","sha":"bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/brickell-shared-audio/bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78.mp4","archive":"1x4fGcVkVz4tgYnDRDVUSLqd2n_vnbJBN","source":"1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb","original_sha":"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b"}]$scope$::jsonb;
 item jsonb; o public.platform_outputs; candidate public.platform_outputs;
 receipt jsonb; proof jsonb; archive_url text; changed integer;
BEGIN
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT o FROM public.platform_outputs WHERE output_number=(item->>'output')::int AND airtable_record_id=item->>'id' FOR UPDATE;
  IF md5(to_jsonb(o)::text) IS DISTINCT FROM item->>'expected'
   OR o.review_status IS DISTINCT FROM 'Approved' OR o.output_status IS DISTINCT FROM 'Approved for Publishing'
   OR o.publish_status IS DISTINCT FROM 'Ready to Schedule' OR o.auto_publish_enabled IS DISTINCT FROM true
   OR o.do_not_publish IS DISTINCT FROM false OR o.publish_retry_eligible IS DISTINCT FROM false
   OR o.published_at IS NOT NULL OR o.platform_post_url IS NOT NULL OR o.test_run_id IS NOT NULL
   OR o.publish_hold_reason IS DISTINCT FROM 'Music duration not verified; repair before rendering.'
   OR o.platform IS DISTINCT FROM item->>'platform' OR o.platform_output_type IS DISTINCT FROM item->>'type'
   OR o.content_profile_id IS DISTINCT FROM '65e9071a-d2fd-4898-88a4-111bf8a3bfb5'::uuid
   OR o.content_item_id IS DISTINCT FROM '4b2180bc-a9f3-4662-8a08-2a412fee61ec'::uuid
   OR o.publish_hold_released_at<=o.publish_hold_set_at OR (item->>'approval')::timestamptz<=o.publish_hold_released_at
   OR NOT EXISTS(SELECT 1 FROM public.platform_output_hold_events e WHERE e.output_uuid=o.id AND e.operation='released' AND e.actor='recaKAksAFrEv21RO' AND e.occurred_at>o.publish_hold_set_at AND e.occurred_at<=(item->>'approval')::timestamptz)
   OR EXISTS(SELECT 1 FROM public.platform_output_hold_events e WHERE e.output_uuid=o.id AND e.operation='held' AND e.occurred_at>o.publish_hold_released_at)
   OR o.platform_publish_response IS NOT NULL OR o.platform_publish_response_text IS NOT NULL OR o.publish_next_retry_at IS NOT NULL
   OR o.error_messages ?| ARRAY['Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','Studio_Publish_Dispatch_Count','Publish_Attempt_Count','Publish_Started_At','Last_Publish_Attempt_At','Studio_Render_Review_Hold_Active','SM_2618_Creative_QA_Hold']
   OR o.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'actor_provenance' IS DISTINCT FROM 'authenticated_factory_submission'
   OR o.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM item->>'approval'
   OR o.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'request_id' IS DISTINCT FROM '45cd739a-9cdb-4e1a-bd04-6a96c2e1168e'
   OR o.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'output_record_id' IS DISTINCT FROM o.airtable_record_id
   OR o.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'profile_record_id' IS DISTINCT FROM 'recpNlNn6U6eq0M9r'
   OR o.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'published' IS DISTINCT FROM 'false'
   OR o.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'scheduled' IS DISTINCT FROM 'true'
   OR o.studio_preview_url IS DISTINCT FROM 'https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4'
   OR o.publish_asset_url IS NOT NULL OR o.render_total_frames IS DISTINCT FROM 805
   OR o.studio_scheduled_at IS DISTINCT FROM o.scheduled_post_date OR o.scheduled_post_date>=now()
   OR o.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'approval'
   OR o.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||(item->>'source')||'/view'
   OR o.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'approval'
   OR o.error_messages ?| ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','Studio_3096_Owner_Reviewed_Media_v1']
   THEN RAISE EXCEPTION 'original approved revision changed: %',o.output_number; END IF;
  archive_url:='https://drive.google.com/file/d/'||(item->>'archive')||'/view';
  receipt:=jsonb_build_object('version','3096-owner-reviewed-media-v1','approval_comment','7432067657','review_provenance','owner_chat_acceptance_not_authenticated_factory_submission','owner_accepted_at','2026-12-05T04:44:37Z','output_record_id',o.airtable_record_id,'output_number',o.output_number,'original_approval_at',item->>'approval','original_scheduled_at',o.scheduled_post_date,'original_final_file_url',o.final_file_url,'source_verified_at',item->>'verified','source_archive_run','47480305826','candidate_run','47479590218','candidate_bound',true,'media_sha256',jsonb_build_array(item->>'sha'),'archives',jsonb_build_array(jsonb_build_object('file_id',item->>'archive','sha256',item->>'sha','drive_url',archive_url,'source_drive_id',item->>'source')),'target_seconds',805.0/30,'target_image_count',NULL);
  candidate:=o;
  candidate.final_file_url:=archive_url;
  candidate.publish_asset_url:=item->>'url';
  candidate.studio_preview_url:=item->>'url';
  candidate.render_total_frames:=805;
  candidate.asset_set_revision:='owner-review-3096-7432067657';
  candidate.error_messages:=o.error_messages||jsonb_build_object('Studio_3096_Owner_Reviewed_Media_v1',receipt,'Studio_3096_Pre_Owner_Review_Archive_v1',jsonb_build_object('original_final_file_url',o.final_file_url,'original_publish_asset_url',o.publish_asset_url,'original_studio_preview_url',o.studio_preview_url,'original_render_total_frames',o.render_total_frames,'original_asset_set_revision',o.asset_set_revision,'original_sha256',item->>'original_sha','original_history',o.error_messages,'original_hold_reason',o.publish_hold_reason,'original_retry_eligible',o.publish_retry_eligible),'Output_URL',archive_url,'Final_File_ID',item->>'archive','Publish_Asset_URL',item->>'url','Publish_Asset_File_Name','platform-output-'||o.output_number||'-'||(item->>'archive')||'.mp4','Render_Total_Frames',805,'Studio_Preview_R2_Key',replace(item->>'url','https://media.chicagoshining.com/',''),'Studio_3096_Brickell_Repair_Proof_v1',jsonb_build_object('archive_run','47480305826','candidate_run','47479590218','fence_run','47480588147','sha256',item->>'sha','voice_verified',true,'music_verified',true,'visual_packet_identical',true,'original_contract_preserved_as_job_history',true,'technical_hold_resolved',true,'retry_remains_disabled',true));
  proof:=jsonb_build_object('original_approval_at',receipt->'original_approval_at','original_scheduled_at',receipt->'original_scheduled_at','checked_at',clock_timestamp(),'technical',jsonb_build_object('sha256',receipt->'media_sha256','owner_reviewed_repair',receipt));
  IF public.studio_3096_owner_reviewed_media_valid(to_jsonb(candidate),proof) IS DISTINCT FROM true THEN RAISE EXCEPTION 'exact candidate validation failed: %',o.output_number; END IF;
  UPDATE public.platform_outputs SET publish_hold_reason=NULL,final_file_url=candidate.final_file_url,publish_asset_url=candidate.publish_asset_url,studio_preview_url=candidate.studio_preview_url,render_total_frames=805,asset_set_revision=candidate.asset_set_revision,error_messages=candidate.error_messages,updated_at=clock_timestamp() WHERE id=o.id AND md5(to_jsonb(platform_outputs)::text)=item->>'expected';
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed<>1 THEN RAISE EXCEPTION 'binding count changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=o.id AND (p.scheduled_post_date IS DISTINCT FROM o.scheduled_post_date OR p.studio_scheduled_at IS DISTINCT FROM o.studio_scheduled_at OR p.publish_retry_eligible IS DISTINCT FROM o.publish_retry_eligible OR p.review_status IS DISTINCT FROM o.review_status OR p.output_status IS DISTINCT FROM o.output_status OR p.publish_status IS DISTINCT FROM o.publish_status OR p.published_at IS DISTINCT FROM o.published_at OR p.final_file_url IS DISTINCT FROM archive_url OR p.publish_asset_url IS DISTINCT FROM item->>'url' OR p.render_total_frames IS DISTINCT FROM 805 OR p.publish_hold_reason IS NOT NULL OR p.youtube_scheduled_publish_at IS DISTINCT FROM o.youtube_scheduled_publish_at OR p.publish_hold_set_at IS DISTINCT FROM o.publish_hold_set_at OR p.publish_hold_released_at IS DISTINCT FROM o.publish_hold_released_at OR p.error_messages->'SM_Factory_Supabase_Approval_Receipt' IS DISTINCT FROM o.error_messages->'SM_Factory_Supabase_Approval_Receipt')) THEN RAISE EXCEPTION 'binding changed lifecycle or candidate'; END IF;
 END LOOP;
END $bind$;
SELECT output_number,render_total_frames,final_file_url,scheduled_post_date,studio_scheduled_at,error_messages->'Studio_3096_Owner_Reviewed_Media_v1'->>'approval_comment' AS approval_comment FROM public.platform_outputs WHERE output_number IN (11246,11247,11249) ORDER BY output_number;
