-- Execute only after reviewed validator migration and worker deployment.
-- Exact owner-approved NYC archive receipts from protected 46824924842/143267717240.
DO $bind$
DECLARE
 scope constant jsonb := $scope$[{"output":5769,"id":"recRcxOgEgGsGWZaL","expected":"73961100704c08228a44459d26d25ca5","source":"1wGUnWZ1q5OWqMAmFq7z49BcYmL8MS92s","archive":"1M931xsbSD3CmlafUnyymZwsnj5hsqmHr","sha":"596376cb0ae1c4c5da98729fe19b54bfa5447862522796469ba1c6985871ad23","original_sha":"c5acacd301db20333a8239102c70ccc6432161c4129c43e2b40c9ae98197a67b","verified":"2026-12-02T06:29:22.289911Z","approval":"2026-10-18T22:28:31.629Z","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/5769-596376cb0ae1c4c5da98729fe19b54bfa5447862522796469ba1c6985871ad23.mp4"},{"output":7843,"id":"recvGSzv5KLcJJrNe","expected":"b251dfad36786d480d8470da85cb3bcc","source":"1QFchjA2EFeq5rIEf6biVTlDLMue1Ls3w","archive":"126mmaFXmFIkp0VrX0w2KfnIajS7jkgYn","sha":"2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738","original_sha":"e580a0cc081c529b0f51bae72c6a4b7bc8dfc21e172aa06c74f3eeca2e94bb64","verified":"2026-12-02T06:29:34.8222Z","approval":"2026-10-20T17:17:53.788Z","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/7843-2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738.mp4"},{"output":7868,"id":"rec0fA7mO3IO3PqqP","expected":"261848bcfe869ef32e5d6b57f9403ca8","source":"19hRcyhdv9tlTO_NdTlKH1t55lGTESw2W","archive":"19nWj21BLTeNt7bAPpbl3Bb2584M2aog6","sha":"31243a7746706bd0f10f00fd745dd590d471aac47f12a16124ecc5fe78b7385b","original_sha":"f47c3bb54338f42f5d2ee4689e12811477d5e3e5767acf2988c4414764f3ee24","verified":"2026-12-02T06:29:45.948866Z","approval":"2026-10-20T17:16:33.802Z","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/7868-31243a7746706bd0f10f00fd745dd590d471aac47f12a16124ecc5fe78b7385b.mp4"}]$scope$::jsonb;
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
  receipt:=jsonb_build_object('version','3096-owner-reviewed-media-v1','approval_comment','7336955093','review_provenance','owner_chat_acceptance_not_authenticated_factory_submission','owner_accepted_at','2026-12-02T06:23:12Z','output_record_id',o.airtable_record_id,'output_number',o.output_number,'original_approval_at',item->>'approval','original_scheduled_at',o.scheduled_post_date,'original_final_file_url',o.final_file_url,'source_verified_at',item->>'verified','source_archive_run','46824924842','candidate_run','46822540241','candidate_bound',true,'media_sha256',jsonb_build_array(item->>'sha'),'archives',jsonb_build_array(jsonb_build_object('file_id',item->>'archive','sha256',item->>'sha','drive_url',archive_url,'source_drive_id',item->>'source')),'target_seconds',30,'target_image_count',NULL);
  candidate:=o;
  candidate.final_file_url:=archive_url;
  candidate.publish_asset_url:=item->>'url';
  candidate.studio_preview_url:=item->>'url';
  candidate.render_total_frames:=900;
  candidate.asset_set_revision:='owner-review-3096-7336955093';
  candidate.error_messages:=o.error_messages||jsonb_build_object('Studio_3096_Owner_Reviewed_Media_v1',receipt,'Studio_3096_Pre_Owner_Review_Archive_v1',jsonb_build_object('original_final_file_url',o.final_file_url,'original_publish_asset_url',o.publish_asset_url,'original_studio_preview_url',o.studio_preview_url,'original_render_total_frames',o.render_total_frames,'original_asset_set_revision',o.asset_set_revision,'original_sha256',item->>'original_sha','original_history',o.error_messages),'Output_URL',archive_url,'Final_File_ID',item->>'archive','Publish_Asset_URL',item->>'url','Publish_Asset_File_Name','platform-output-'||o.output_number||'-'||(item->>'archive')||'.mp4','Render_Total_Frames',900);
  proof:=jsonb_build_object('original_approval_at',receipt->'original_approval_at','original_scheduled_at',receipt->'original_scheduled_at','checked_at',clock_timestamp(),'technical',jsonb_build_object('sha256',receipt->'media_sha256','owner_reviewed_repair',receipt));
  IF public.studio_3096_owner_reviewed_media_valid(to_jsonb(candidate),proof) IS DISTINCT FROM true THEN RAISE EXCEPTION 'exact candidate validation failed: %',o.output_number; END IF;
  UPDATE public.platform_outputs SET final_file_url=candidate.final_file_url,publish_asset_url=candidate.publish_asset_url,studio_preview_url=candidate.studio_preview_url,render_total_frames=900,asset_set_revision=candidate.asset_set_revision,error_messages=candidate.error_messages,updated_at=clock_timestamp() WHERE id=o.id;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed<>1 THEN RAISE EXCEPTION 'binding count changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=o.id AND (p.scheduled_post_date IS DISTINCT FROM o.scheduled_post_date OR p.studio_scheduled_at IS DISTINCT FROM o.studio_scheduled_at OR p.publish_retry_eligible IS DISTINCT FROM o.publish_retry_eligible OR p.review_status IS DISTINCT FROM o.review_status OR p.output_status IS DISTINCT FROM o.output_status OR p.publish_status IS DISTINCT FROM o.publish_status OR p.published_at IS DISTINCT FROM o.published_at OR p.final_file_url IS DISTINCT FROM archive_url OR p.publish_asset_url IS DISTINCT FROM item->>'url' OR p.render_total_frames IS DISTINCT FROM 900)) THEN RAISE EXCEPTION 'binding changed lifecycle or candidate'; END IF;
 END LOOP;
END $bind$;
SELECT output_number,render_total_frames,final_file_url,scheduled_post_date,studio_scheduled_at,error_messages->'Studio_3096_Owner_Reviewed_Media_v1'->>'approval_comment' AS approval_comment FROM public.platform_outputs WHERE output_number IN (5769,7843,7868) ORDER BY output_number;
