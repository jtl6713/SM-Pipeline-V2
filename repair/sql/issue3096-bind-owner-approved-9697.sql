-- Execute only after reviewed validator migration and worker deployment.
-- Exact owner-approved #9697 archive from protected 46994782716/143871557414; acceptance recorded by 16:58Z checkpoint.
DO $bind$
DECLARE
 scope constant jsonb := $scope$[{"output":9697,"id":"rechzj3ciSq5yPR47","expected":"34a9543a32ee8702f67248ef29139b90","source":"118w2Rq3ldZHdsyLrfefiCfl3erEnaJHD","archive":"1dqnmP_lGKpLD8SAbz9Bi6utYiSe_6BWL","sha":"98a4cd159be8c546b5ff9c5a63efb78d10e0197c92fe470cb6a59180041508c5","original_sha":"0dd953d810dd2d073ccae01197ad7034f6948b1387d06dc1db1c83e348bdf16f","verified":"2026-12-02T23:28:40.040727+00:00","approval":"2026-11-03T00:22:01.384Z","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/four-duration-batch/9697-98a4cd159be8c546b5ff9c5a63efb78d10e0197c92fe470cb6a59180041508c5.mp4"}]$scope$::jsonb;
 item jsonb; o public.platform_outputs; candidate public.platform_outputs;
 receipt jsonb; proof jsonb; archive_url text; changed integer;
BEGIN
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT o FROM public.platform_outputs WHERE output_number=(item->>'output')::int AND airtable_record_id=item->>'id' FOR UPDATE;
  IF md5(to_jsonb(o)::text) IS DISTINCT FROM item->>'expected'
   OR o.review_status IS DISTINCT FROM 'Approved' OR o.output_status IS DISTINCT FROM 'Approved for Publishing'
   OR o.publish_status IS DISTINCT FROM 'Ready to Schedule' OR o.auto_publish_enabled IS DISTINCT FROM true
   OR o.do_not_publish IS DISTINCT FROM false OR o.publish_retry_eligible IS FALSE
   OR o.published_at IS NOT NULL OR o.platform_post_url IS NOT NULL OR o.test_run_id IS NOT NULL
   OR nullif(o.publish_hold_reason,'') IS NOT NULL
   OR o.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||(item->>'source')||'/view'
   OR o.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'approval'
   OR o.error_messages ?| ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','Studio_3096_Owner_Reviewed_Media_v1']
   THEN RAISE EXCEPTION 'original approved revision changed: %',o.output_number; END IF;
  archive_url:='https://drive.google.com/file/d/'||(item->>'archive')||'/view';
  receipt:=jsonb_build_object('version','3096-owner-reviewed-media-v1','approval_comment','7352691426','review_provenance','owner_chat_acceptance_not_authenticated_factory_submission','owner_accepted_at','2026-12-02T16:58:00Z','output_record_id',o.airtable_record_id,'output_number',o.output_number,'original_approval_at',item->>'approval','original_scheduled_at',o.scheduled_post_date,'original_final_file_url',o.final_file_url,'source_verified_at',item->>'verified','source_archive_run','46994782716','candidate_run','46899496552','candidate_bound',true,'media_sha256',jsonb_build_array(item->>'sha'),'archives',jsonb_build_array(jsonb_build_object('file_id',item->>'archive','sha256',item->>'sha','drive_url',archive_url,'source_drive_id',item->>'source')),'target_seconds',15,'target_image_count',NULL);
  candidate:=o;
  candidate.final_file_url:=archive_url;
  candidate.publish_asset_url:=item->>'url';
  candidate.studio_preview_url:=item->>'url';
  candidate.render_total_frames:=450;
  candidate.asset_set_revision:='owner-review-3096-7352691426';
  candidate.error_messages:=o.error_messages||jsonb_build_object('Studio_3096_Owner_Reviewed_Media_v1',receipt,'Studio_3096_Pre_Owner_Review_Archive_v1',jsonb_build_object('original_final_file_url',o.final_file_url,'original_publish_asset_url',o.publish_asset_url,'original_studio_preview_url',o.studio_preview_url,'original_render_total_frames',o.render_total_frames,'original_asset_set_revision',o.asset_set_revision,'original_sha256',item->>'original_sha','original_history',o.error_messages),'Output_URL',archive_url,'Final_File_ID',item->>'archive','Publish_Asset_URL',item->>'url','Publish_Asset_File_Name','platform-output-'||o.output_number||'-'||(item->>'archive')||'.mp4','Render_Total_Frames',450);
  proof:=jsonb_build_object('original_approval_at',receipt->'original_approval_at','original_scheduled_at',receipt->'original_scheduled_at','checked_at',clock_timestamp(),'technical',jsonb_build_object('sha256',receipt->'media_sha256','owner_reviewed_repair',receipt));
  IF public.studio_3096_owner_reviewed_media_valid(to_jsonb(candidate),proof) IS DISTINCT FROM true THEN RAISE EXCEPTION 'exact candidate validation failed: %',o.output_number; END IF;
  UPDATE public.platform_outputs SET final_file_url=candidate.final_file_url,publish_asset_url=candidate.publish_asset_url,studio_preview_url=candidate.studio_preview_url,render_total_frames=450,asset_set_revision=candidate.asset_set_revision,error_messages=candidate.error_messages,updated_at=clock_timestamp() WHERE id=o.id AND md5(to_jsonb(platform_outputs)::text)=item->>'expected';
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed<>1 THEN RAISE EXCEPTION 'binding count changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=o.id AND (p.scheduled_post_date IS DISTINCT FROM o.scheduled_post_date OR p.studio_scheduled_at IS DISTINCT FROM o.studio_scheduled_at OR p.publish_retry_eligible IS DISTINCT FROM o.publish_retry_eligible OR p.review_status IS DISTINCT FROM o.review_status OR p.output_status IS DISTINCT FROM o.output_status OR p.publish_status IS DISTINCT FROM o.publish_status OR p.published_at IS DISTINCT FROM o.published_at OR p.final_file_url IS DISTINCT FROM archive_url OR p.publish_asset_url IS DISTINCT FROM item->>'url' OR p.render_total_frames IS DISTINCT FROM 450)) THEN RAISE EXCEPTION 'binding changed lifecycle or candidate'; END IF;
 END LOOP;
END $bind$;
SELECT output_number,render_total_frames,final_file_url,scheduled_post_date,studio_scheduled_at,error_messages->'Studio_3096_Owner_Reviewed_Media_v1'->>'approval_comment' AS approval_comment FROM public.platform_outputs WHERE output_number IN (9697) ORDER BY output_number;
