-- Exact #7841/#7849/#7869 owner-approved media binding + NYC MAE reservation reconciliation + preventive qualification.
-- Preserve Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1 scheduled_for / studio clocks. No provider writes.
-- Execute only after reviewed validator + predue NYC exact migrations.
DO $bind$
DECLARE
 scope constant jsonb := $scope$[
  {"output":7841,"id":"recZ4N4wlmbX4AIOa","parent":"recERUh2cykIOpXrY","platform":"Instagram","type":"Instagram Reel","expected":"REPLACE_HASH_7841","source":"1QFchjA2EFeq5rIEf6biVTlDLMue1Ls3w","archive":"126mmaFXmFIkp0VrX0w2KfnIajS7jkgYn","sha":"2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738","original_sha":"e580a0cc081c529b0f51bae72c6a4b7bc8dfc21e172aa06c74f3eeca2e94bb64","verified":"2026-12-05T14:15:12.909671+00:00","approval":"2026-10-20T17:20:03.476Z","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/7843-2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738.mp4","candidate_run":"46822540241","slot":"2026-12-29T08:31:00.000Z"},
  {"output":7849,"id":"recb8w8x9xnZSeSIp","parent":"rec9WOj2HBB0WSE5A","platform":"Instagram","type":"Instagram Reel","expected":"REPLACE_HASH_7849","source":"1rb1DpaHZQOSANzyLiANFTV-24czm5HHV","archive":"1WCDNOw1bHoREw6fmFtezA1hSVyG69AcA","sha":"2cbcc10fea7f69ef8931893e35eba16322d281e929be28eb1cc9f4a004c9e11b","original_sha":"368965acaf3953bc5d6e63a7f6200666354761cc0704519eb2406bdec5650231","verified":"2026-12-05T14:15:23.251097+00:00","approval":"2026-10-20T17:17:14.073Z","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/7851-duration/7851-2cbcc10fea7f69ef8931893e35eba16322d281e929be28eb1cc9f4a004c9e11b.mp4","candidate_run":"46897811686","slot":"2026-12-27T08:31:00.000Z"},
  {"output":7869,"id":"reckGYeM93u3vGchi","parent":"recBy944iD464It3Q","platform":"Facebook","type":"Facebook Reel","expected":"REPLACE_HASH_7869","source":"1Nk2yo9lMOlWStGSMo1sIk9xfLJdsC3nl","archive":"15VyxA51fp_T8oXDzOa03SMuxXH4Kvzwl","sha":"499bdf9f9c91f585935e66e842d2a8b1d3b11d21df59da04383225efaa5684a7","original_sha":"08bc86ec6c36e5c1dce2348d5dbf3662caf5487b47cff746579a23d6f4cb8b15","verified":"2026-12-05T14:15:33.562081+00:00","approval":"2026-10-20T17:21:00.938Z","url":"https://media.chicagoshining.com/studio/previews/repairs/issue3096/7869-duration/7869-499bdf9f9c91f585935e66e842d2a8b1d3b11d21df59da04383225efaa5684a7.mp4","candidate_run":"47478349669","slot":"2027-01-04T03:25:00.000Z"}
 ]$scope$::jsonb;
 item jsonb; o public.platform_outputs; candidate public.platform_outputs; v public.platform_outputs;
 receipt jsonb; proof jsonb; archive_url text; nyc jsonb; expected jsonb; qualified uuid;
 source_commit constant text := '491994053265f8dd427617f52e14e74576b08ec7';
BEGIN
 FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT o FROM public.platform_outputs WHERE output_number=(item->>'output')::int AND airtable_record_id=item->>'id' FOR UPDATE;
  nyc:=o.error_messages->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1';
  IF md5(to_jsonb(o)::text) IS DISTINCT FROM item->>'expected'
   OR o.content_item_airtable_id IS DISTINCT FROM item->>'parent'
   OR o.platform IS DISTINCT FROM item->>'platform' OR o.platform_output_type IS DISTINCT FROM item->>'type'
   OR NOT EXISTS(SELECT 1 FROM public.content_profiles p WHERE p.id=o.content_profile_id AND p.airtable_record_id='recgtK8Z7eNADNtVy')
   OR o.review_status IS DISTINCT FROM 'Approved' OR o.output_status IS DISTINCT FROM 'Approved for Publishing'
   OR o.publish_status IS DISTINCT FROM 'Ready to Schedule' OR o.publish_method IS DISTINCT FROM 'Automated'
   OR o.auto_publish_enabled IS DISTINCT FROM true OR o.do_not_publish IS DISTINCT FROM false
   OR o.publish_retry_eligible IS FALSE OR o.published_at IS NOT NULL OR o.platform_post_url IS NOT NULL OR o.test_run_id IS NOT NULL
   OR nullif(o.publish_hold_reason,'') IS NOT NULL OR o.publish_hold_set_at IS NOT NULL OR o.publish_hold_released_at IS NOT NULL
   OR o.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||(item->>'source')||'/view'
   OR o.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'approval'
   OR o.scheduled_post_date IS DISTINCT FROM (item->>'slot')::timestamptz
   OR o.studio_scheduled_at IS DISTINCT FROM (item->>'slot')::timestamptz
   OR nyc IS NULL OR nyc->>'state' IS DISTINCT FROM 'committed' OR nyc->>'version' IS DISTINCT FROM 'nyc-ambiguous-dispatch-mae-v1'
   OR nyc->>'output_record_id' IS DISTINCT FROM o.airtable_record_id
   OR (nyc->>'scheduled_for')::timestamptz IS DISTINCT FROM o.scheduled_post_date
   OR nyc->>'final_file_url' IS DISTINCT FROM o.final_file_url
   OR o.error_messages ?| ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','Studio_3096_Owner_Reviewed_Media_v1','SM_Factory_Supabase_Approval_Receipt','Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','Instagram_Reel_Container_ID','FB_Post_ID','FB_Video_ID','Studio_Render_Review_Hold_Active','Publish_Attempt_Count']
  THEN RAISE EXCEPTION 'original approved NYC MAE revision changed: %', o.output_number; END IF;

  archive_url:='https://drive.google.com/file/d/'||(item->>'archive')||'/view';
  receipt:=jsonb_build_object(
    'version','3096-owner-reviewed-media-v1',
    'approval_comment','7439302205',
    'review_provenance','owner_chat_acceptance_not_authenticated_factory_submission',
    'owner_accepted_at','2026-12-05T14:07:00Z',
    'acceptance_time_basis','recorded approval comment before archive run',
    'output_record_id',o.airtable_record_id,
    'output_number',o.output_number,
    'original_approval_at',item->>'approval',
    'original_scheduled_at',o.scheduled_post_date,
    'original_final_file_url',o.final_file_url,
    'source_verified_at',item->>'verified',
    'source_archive_run','47529387389',
    'candidate_run',item->>'candidate_run',
    'candidate_bound',true,
    'media_sha256',jsonb_build_array(item->>'sha'),
    'archives',jsonb_build_array(jsonb_build_object(
      'file_id',item->>'archive','sha256',item->>'sha','drive_url',archive_url,'source_drive_id',item->>'source','verified_at',item->>'verified','url',item->>'url'
    )),
    'target_seconds',30,
    'target_image_count',NULL
  );
  candidate:=o;
  candidate.final_file_url:=archive_url;
  candidate.publish_asset_url:=item->>'url';
  candidate.studio_preview_url:=item->>'url';
  candidate.render_total_frames:=900;
  candidate.asset_set_revision:='owner-review-3096-7439302205';
  candidate.error_messages:=o.error_messages
    || jsonb_build_object(
      'Studio_3096_Owner_Reviewed_Media_v1',receipt,
      'Studio_3096_Pre_Owner_Review_Archive_v1',jsonb_build_object(
        'original_final_file_url',o.final_file_url,
        'original_publish_asset_url',o.publish_asset_url,
        'original_studio_preview_url',o.studio_preview_url,
        'original_render_total_frames',o.render_total_frames,
        'original_asset_set_revision',o.asset_set_revision,
        'original_sha256',item->>'original_sha',
        'original_history',o.error_messages
      ),
      'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1', nyc || jsonb_build_object(
        'final_file_url',archive_url,
        'prior_final_file_url',o.final_file_url,
        'media_reconciled_at',item->>'verified',
        'media_reconcile_approval_comment','7439302205'
      ),
      'Output_URL',archive_url,
      'Final_File_ID',item->>'archive',
      'Publish_Asset_URL',item->>'url',
      'Publish_Asset_File_Name','platform-output-'||o.output_number||'-'||(item->>'archive')||'.mp4',
      'Render_Total_Frames',900,
      'Studio_Preview_R2_Key',replace(item->>'url','https://media.chicagoshining.com/','')
    );
  proof:=jsonb_build_object(
    'original_approval_at',receipt->'original_approval_at',
    'original_scheduled_at',receipt->'original_scheduled_at',
    'checked_at',clock_timestamp(),
    'technical',jsonb_build_object('sha256',receipt->'media_sha256','owner_reviewed_repair',receipt)
  );
  IF public.studio_3096_owner_reviewed_media_valid(to_jsonb(candidate),proof) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'exact candidate validation failed: %', o.output_number;
  END IF;
  UPDATE public.platform_outputs SET
    final_file_url=candidate.final_file_url,
    publish_asset_url=candidate.publish_asset_url,
    studio_preview_url=candidate.studio_preview_url,
    render_total_frames=900,
    asset_set_revision=candidate.asset_set_revision,
    error_messages=candidate.error_messages,
    updated_at=clock_timestamp()
  WHERE id=o.id AND md5(to_jsonb(platform_outputs)::text)=item->>'expected';
  IF NOT FOUND THEN RAISE EXCEPTION 'binding CAS failed: %', o.output_number; END IF;

  SELECT * INTO STRICT v FROM public.platform_outputs WHERE id=o.id;
  IF v.scheduled_post_date IS DISTINCT FROM o.scheduled_post_date
   OR v.studio_scheduled_at IS DISTINCT FROM o.studio_scheduled_at
   OR v.review_status IS DISTINCT FROM o.review_status
   OR v.output_status IS DISTINCT FROM o.output_status
   OR v.publish_status IS DISTINCT FROM o.publish_status
   OR v.published_at IS DISTINCT FROM o.published_at
   OR v.final_file_url IS DISTINCT FROM archive_url
   OR v.publish_asset_url IS DISTINCT FROM item->>'url'
   OR v.render_total_frames IS DISTINCT FROM 900
   OR v.error_messages->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'scheduled_for' IS DISTINCT FROM nyc->>'scheduled_for'
   OR v.error_messages->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'final_file_url' IS DISTINCT FROM archive_url
   OR NOT public.studio_3096_owner_reviewed_media_valid(to_jsonb(v),proof)
  THEN RAISE EXCEPTION 'binding changed lifecycle or reservation: %', o.output_number; END IF;

  proof:=jsonb_build_object(
    'version','3159-predue-qualification-v1',
    'authorization_scope','3159-prevention-owner-directive',
    'scope_source','predue_canonical_future',
    'output_record_id',v.airtable_record_id,
    'profile_record_id','recgtK8Z7eNADNtVy',
    'checked_at',item->>'verified',
    'original_scheduled_at',v.scheduled_post_date,
    'original_studio_scheduled_at',v.studio_scheduled_at,
    'original_approval_at',receipt->'original_approval_at',
    'source_commit',source_commit,
    'workflow_run','47529387389',
    'historical_nonpublication_proved',false,
    'provider_disposition','no_known_success_or_active_operation',
    'technical',jsonb_build_object(
      'original_approved_revision',false,
      'full_decode',true,
      'geometry_duration_audio',true,
      'source_ownership',true,
      'sha256',receipt->'media_sha256',
      'owner_reviewed_repair',receipt
    ),
    'media',(SELECT jsonb_object_agg(k,to_jsonb(v)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k),
    'original_history',v.error_messages
  );
  SELECT jsonb_object_agg(k,to_jsonb(v)->k) INTO expected FROM unnest(ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count']) k;
  IF public.studio_3096_exact_reviewed_future_nyc_mae(proof) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'exact NYC MAE preventive approval unverified: %', o.output_number;
  END IF;
  SELECT id INTO qualified FROM public.studio_3159_predue_qualify(expected,proof);
  IF qualified IS DISTINCT FROM v.id THEN RAISE EXCEPTION 'preventive qualification CAS refused: %', o.output_number; END IF;
 END LOOP;
END $bind$;

SELECT output_number,
 render_total_frames,
 scheduled_post_date,
 studio_scheduled_at,
 final_file_url,
 error_messages->'Studio_3096_Owner_Reviewed_Media_v1'->>'approval_comment' AS binding,
 error_messages->'Studio_3096_Historical_Qualification'->>'workflow_run' AS qualification,
 error_messages->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'scheduled_for' AS nyc_slot,
 error_messages->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'final_file_url' AS nyc_final
FROM public.platform_outputs
WHERE output_number IN (7841,7849,7869)
ORDER BY output_number;
