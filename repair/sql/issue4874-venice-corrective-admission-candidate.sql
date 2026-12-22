-- Candidate only. Do not install or invoke before protected fixture CI and release.
-- Exact one-time Venice incident from #4874/#5534; no generic hold bypass.
-- Reuse #4324/#2593 independently keyed corrective render+QA ledger.
CREATE OR REPLACE FUNCTION public.studio_4874_admit_venice_corrective(p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' SET statement_timeout='15s' AS $fn$
DECLARE
 manifest constant jsonb := $manifest${"run":51076974231,"commit":"1bbacdf50f64fdce56bb193ce6228a25de495caf","images":[{"family":"Venice","record":"recoHsPELqNrUVW4a","raw_drive_id":"1lDD-SJIKABPgHG-qYWANggn4H5R-SH6M","original_sha256":"d9d38aa6a150a4db92f75a505dbd7c5a402a6c41bdee9cf8a4fdeb2beda40d7b","original_dimensions":[3024,4032],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-f99e60d327374796b57c3a60763d7980820fd343d6acd65ef74999c0b9ec829d.jpg","sha256":"f99e60d327374796b57c3a60763d7980820fd343d6acd65ef74999c0b9ec829d","bytes":294592,"dimensions":[1080,1920],"stage_result":"reused","name":"Los Angeles Venice Canals 12"},{"family":"Venice","record":"recgLdyGGZOFvksom","raw_drive_id":"1YlgkHp-kpRcpZ3bDlRVz-F0p70MTSDU_","original_sha256":"9d85630c7d2b297cb887474a70c4d7f784309447c8cadeb77ffecb0a81b2c75f","original_dimensions":[2431,3646],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-a54d22b23912151a830b97ef195327bc1234800054e04765e81eca3e84bf0bec.jpg","sha256":"a54d22b23912151a830b97ef195327bc1234800054e04765e81eca3e84bf0bec","bytes":731233,"dimensions":[1080,1920],"stage_result":"reused","name":"Los Angeles Venice Canals 11"},{"family":"Venice","record":"recVWP3x44kUwvO5q","raw_drive_id":"1KMdC3yJwssaHhaeAM5Tzb57Y41Rw34m5","original_sha256":"c6b07d2766e5675fd8c1da06a18b00ff6ce75f1eee6c4e4c434952e6cd3af083","original_dimensions":[3400,5094],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-2ba2b4dfcb0da08f7f53412621ba73849a9aa723b500616c23f169409daaedb9.jpg","sha256":"2ba2b4dfcb0da08f7f53412621ba73849a9aa723b500616c23f169409daaedb9","bytes":658828,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 10"},{"family":"Venice","record":"recniKMqVxjfFK4Pr","raw_drive_id":"1JoOYsk0vGNrYhpXChB0MCFWlZMjrQs-y","original_sha256":"cdd598718dfca5f79d99800bd59b65b48c06d92d5c71185bb3269aa55ecd420f","original_dimensions":[3000,4000],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-064afe58d8b896b8573333ff145c40a57cb1f3c7bcabc603d8a987ab8f5067aa.jpg","sha256":"064afe58d8b896b8573333ff145c40a57cb1f3c7bcabc603d8a987ab8f5067aa","bytes":305036,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 9"},{"family":"Venice","record":"rec9nE4iz4KdZhNdm","raw_drive_id":"1kU8xATKwHFDYnnP1u30jXSKs1qilJoUd","original_sha256":"a5e4fd582d7add3747ea8b795f5d1f00705053a99334f599c04721e1bfda3afa","original_dimensions":[4160,6240],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-f90790eceeb5763b17fb50461f87f151523b12f1275bbc1984471113a560aa5d.jpg","sha256":"f90790eceeb5763b17fb50461f87f151523b12f1275bbc1984471113a560aa5d","bytes":602269,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 8"},{"family":"Venice","record":"recIZvRX6e0z9tSH5","raw_drive_id":"1qaKeOoJyXln9IOFx6Aij-1Xic_bS_Q5K","original_sha256":"5c64e6c92af49777ec9bb6f4c546464730df12149067c00d942a2d8096157029","original_dimensions":[3670,5505],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-ec883255620e9cb5e1b738e5148ee407a34fdcf3626fc87266a79edd1737d96c.jpg","sha256":"ec883255620e9cb5e1b738e5148ee407a34fdcf3626fc87266a79edd1737d96c","bytes":397230,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 7"},{"family":"Venice","record":"recc9vczyy5uMMUwk","raw_drive_id":"1iSnu0kEtJgwDWe3pjwaSzN0sdTF2K2dV","original_sha256":"7e48b3f35185825a4ed8c1716d1fd4a6965c02d05a99fd87a57b4a0c8daf5fd8","original_dimensions":[3024,4032],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-f788a17304b6c07eb09c63e05ca74d2d63f4ee9f5b187d2cbcb19f463b405a6f.jpg","sha256":"f788a17304b6c07eb09c63e05ca74d2d63f4ee9f5b187d2cbcb19f463b405a6f","bytes":391930,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 6"},{"family":"Venice","record":"recS3oCn7gIOJ8kud","raw_drive_id":"1k4z8Zb1N8nFzjffvS-cUStGAiLL4jfWO","original_sha256":"73fb56624d4c768513967af163c6c813f47e82cb0b21536f039e9bc35c32dfa1","original_dimensions":[3489,5234],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-bff8b6e3d8f25376a19adbc3307956699d8fe022e7b5b24c256687ed06753990.jpg","sha256":"bff8b6e3d8f25376a19adbc3307956699d8fe022e7b5b24c256687ed06753990","bytes":631145,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 5"},{"family":"Venice","record":"recxxcSYu0fACyHie","raw_drive_id":"1HCVaKptLUAKLrUPjU6Pkc3dmRGry6mi4","original_sha256":"8f6208d198ff068fe046462645d6e164f5a4bd6938d479d93d7ff8c9f2e40585","original_dimensions":[2961,3951],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-c4e872d319ce43db907e853040d3179fe99d749cd8ed4dedb3f477145b33026b.jpg","sha256":"c4e872d319ce43db907e853040d3179fe99d749cd8ed4dedb3f477145b33026b","bytes":568117,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 4"},{"family":"Venice","record":"reckfQETr7rYWzeC4","raw_drive_id":"1emtobdW01d2YvkS2GCiGtd4CYaaUqPrW","original_sha256":"b6e405efa90f0b528fd0f377d345c15dcc369014b17bb054af8dea9079fb2dd4","original_dimensions":[3000,4000],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-cdb1dfe4762ad5445f79e9c6cd329decaf337603fa9407c1caa80133e28efa19.jpg","sha256":"cdb1dfe4762ad5445f79e9c6cd329decaf337603fa9407c1caa80133e28efa19","bytes":338726,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 3"}],"outputs":[{"number":10796,"record":"recTVyRzJFB9ZzJzK","job":"job-20261118033833-cb819bc3","old_asset_ids":["recTQKJjx1AiAA8Uu"],"old_filename":"studio-PR-20261118033157-8Y5159-instagram-story.mp4","frames":300,"n":1,"platform":"Instagram","type":"Story","id":"97576348-64ca-41b1-8dcd-2b2e87bdcd09","revision":"1cd5db42-e78c-419b-8d2b-18eaca1845f9"},{"number":10797,"record":"recvhqYrMfAFBIntZ","job":null,"old_asset_ids":["recTQKJjx1AiAA8Uu","recKWxy8gKyVjL70U","rec5ilVvySmecrEHZ","recNpmepXtSAKJdJF","rec4eF2mtmCMv5QfB","recSY5yanQkf3Wi2l","recRzQO9Cpsh3KO35","recUUMpeaS3EkuI1t","recG82JwJ12sBVazW","recY2N8cV09qn7vcF"],"old_filename":"studio-PR-20261118033157-8Y5159-youtube-short.mp4","frames":1524,"n":10,"platform":"YouTube","type":"Short","id":"ac19bcdc-8060-42fd-9277-6e9ac39cdb4f","revision":"3dc4b343-c8d7-4935-beeb-3a05b04d7b9a"},{"number":10798,"record":"recXR2YH9OgDc74gO","job":"job-20261118033926-3a9856da","old_asset_ids":["recTQKJjx1AiAA8Uu","recKWxy8gKyVjL70U","rec5ilVvySmecrEHZ","recNpmepXtSAKJdJF","rec4eF2mtmCMv5QfB","recSY5yanQkf3Wi2l","recRzQO9Cpsh3KO35","recUUMpeaS3EkuI1t","recG82JwJ12sBVazW","recY2N8cV09qn7vcF"],"old_filename":"studio-PR-20261118033157-8Y5159-instagram-reel.mp4","frames":1524,"n":10,"platform":"Instagram","type":"Reel","id":"6f70f9de-8882-41d1-9264-400b59b4747c","revision":"3ce66090-9cd9-4aa0-b56f-d5512ec9265c"},{"number":10799,"record":"reczqX7ld3D9ahVrT","job":null,"old_asset_ids":["recTQKJjx1AiAA8Uu","recKWxy8gKyVjL70U","rec5ilVvySmecrEHZ","recNpmepXtSAKJdJF","rec4eF2mtmCMv5QfB","recSY5yanQkf3Wi2l","recRzQO9Cpsh3KO35","recUUMpeaS3EkuI1t","recG82JwJ12sBVazW","recY2N8cV09qn7vcF"],"old_filename":"studio-PR-20261118033157-8Y5159-tiktok-video-draft.mp4","frames":1524,"n":10,"platform":"TikTok","type":"Video Draft","id":"06aca9eb-984d-422f-9e40-53b0fc22fa4a","revision":"a7b9c0e5-86dc-480c-9b74-8802d5be9ddc"}]}$manifest$::jsonb;
 scope jsonb; image jsonb; o public.platform_outputs%ROWTYPE; a public.media_assets%ROWTYPE;
 donor public.platform_outputs%ROWTYPE; r public.factory_scoped_mix_4324%ROWTYPE;
 oldrow jsonb; bag jsonb; prev_job text; payload jsonb; oldclips jsonb; oldsel jsonb; 
 clips jsonb; selclips jsonb; selected jsonb; clip jsonb; sel jsonb; plan jsonb; marker jsonb;
 mix constant jsonb := '{"music":0.6,"ducked":0.6,"voice":1,"fade":12,"ducking":false}'::jsonb;
 expected_music constant text := 'https://drive.google.com/uc?export=download&id=17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X';
 watermark constant text := 'https://drive.google.com/uc?export=download&id=1WQyd5W1__HkaEkWyC38IMErW8702Rd4u';
 parent constant uuid := '26a0acf9-6922-49b9-ad14-55044c9569c0';
 profile constant uuid := 'aa4b857d-e588-46aa-97ba-77cdd3c25dff';
 actor constant text := 'service:4874-venice-media-correction';
 shared_job constant text := 'job-20261118033926-3a9856da';
 shared_preview constant text := 'https://media.chicagoshining.com/studio/previews/recXR2YH9OgDc74gO/jobs/job-20261118033926-3a9856da.mp4';
 newname text; cover text; k text; i int; n int; f int; cursor_frames int;
 revision uuid; stamp timestamptz:=clock_timestamp(); receipt jsonb:='[]'::jsonb; existing int:=0; directives jsonb;
BEGIN
 IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object' OR
 (SELECT count(*) FROM jsonb_object_keys(p_expected))<>4
 THEN RETURN jsonb_build_object('accepted',false,'reason','exact_four_expected_versions_required'); END IF;
 -- First lock exactly four immutable IDs in fixed order. Replays do not dispatch or change rows.
 FOR scope IN SELECT value FROM jsonb_array_elements(manifest->'outputs') LOOP
   SELECT * INTO o FROM public.platform_outputs WHERE id=(scope->>'id')::uuid FOR UPDATE;
   IF NOT FOUND OR o.output_number IS DISTINCT FROM (scope->>'number')::int OR o.airtable_record_id IS DISTINCT FROM scope->>'record'
   THEN RAISE EXCEPTION 'Venice exact output identity changed'; END IF;
   SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=(scope->>'revision')::uuid;
   IF FOUND THEN
     IF r.output_id IS DISTINCT FROM o.id OR r.actor IS DISTINCT FROM actor OR r.mix->'corrective'->'plan'->>'incident' IS DISTINCT FROM '4874-venice'
     THEN RAISE EXCEPTION 'Venice correction revision collision'; END IF;
     existing:=existing+1;
     receipt:=receipt||jsonb_build_array(jsonb_build_object('output_number',o.output_number,'revision_id',r.revision_id,'state',r.state));
   END IF;
 END LOOP;
 IF existing=4 THEN RETURN jsonb_build_object('accepted',true,'already_accepted',true,'outputs',receipt,'publishing_authorized',false); END IF;
 IF existing<>0 THEN RAISE EXCEPTION 'Partial batch receipt, reconcile without retry'; END IF;
 -- Catalog must still own all ten hash-verified originals. No open-ended asset search.
 FOR image IN SELECT value FROM jsonb_array_elements(manifest->'images') LOOP
   SELECT * INTO a FROM public.media_assets WHERE airtable_record_id=image->>'record' FOR SHARE;
   IF NOT FOUND OR a.google_drive_file_id IS DISTINCT FROM image->>'raw_drive_id' OR a.asset_name IS DISTINCT FROM image->>'name'
    OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false OR a.asset_status IS DISTINCT FROM 'Available'
    OR a.asset_role IS DISTINCT FROM 'Raw Photo' OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned'
    OR a.metadata->>'content_profile_airtable_id' IS DISTINCT FROM 'recF7UAn0LkMZZrWZ'
   THEN RAISE EXCEPTION 'Venice exact owned source changed'; END IF;
 END LOOP;
 SELECT * INTO donor FROM public.platform_outputs WHERE id='6f70f9de-8882-41d1-9264-400b59b4747c'::uuid;
 IF donor.remotion_job_id IS DISTINCT FROM shared_job OR donor.studio_preview_url IS DISTINCT FROM shared_preview
  OR jsonb_typeof(donor.remotion_props) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Venice prior shared artifact lineage changed'; END IF;
 cover:=manifest->'images'->0->>'url';
 FOR scope IN SELECT value FROM jsonb_array_elements(manifest->'outputs') LOOP
   SELECT * INTO o FROM public.platform_outputs WHERE id=(scope->>'id')::uuid;
   revision:=(scope->>'revision')::uuid; n:=(scope->>'n')::int; f:=(scope->>'frames')::int;
   bag:=coalesce(o.error_messages,'{}'::jsonb); oldrow:=to_jsonb(o);
   IF o.updated_at IS DISTINCT FROM (p_expected->>(scope->>'number'))::timestamptz
   OR o.content_item_id IS DISTINCT FROM parent OR o.content_profile_id IS DISTINCT FROM profile
   OR o.platform IS DISTINCT FROM scope->>'platform' OR o.studio_output_type IS DISTINCT FROM scope->>'type'
   OR o.render_status IS DISTINCT FROM 'Rendered' OR o.publish_status IS DISTINCT FROM 'Not Ready'
   OR o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false
   OR coalesce(o.publish_hold_source,'')<>'' OR coalesce(o.publish_hold_reason,'')<>''
   OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>'' OR o.test_run_id IS NOT NULL
   OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
   OR o.production_approved_at IS NOT NULL OR o.publish_retry_eligible IS TRUE
   OR coalesce(oldrow->>'platform_publish_response','') NOT IN ('','{}','null') OR coalesce(oldrow->>'platform_publish_response_text','')<>''
   OR bag->'Studio_LA_Media_Mismatch_Repair'->>'correct_topic' IS DISTINCT FROM 'Venice Canals'
   OR bag->'Studio_LA_Media_Mismatch_Repair'->>'incorrect_source' IS DISTINCT FROM 'Muscle Beach media'
   OR bag->'Studio_LA_Media_Mismatch_Repair'->>'action' IS DISTINCT FROM 'Request matching media and restore creative; rerender and obtain new review approval before rescheduling'
   OR bag ? 'Studio_Scoped_Mix_4324' OR bag ? 'SM_Factory_Held_Review_Receipt' OR bag ? 'SM_Creative_QA_Hold' OR bag ? 'SM_Creative_QA_Hold_2593'
   OR EXISTS (SELECT 1 FROM public.studio_render_claims_4403 c WHERE c.output_id=o.id AND c.state IN ('claimed','attached'))
   OR EXISTS (SELECT 1 FROM public.factory_scoped_mix_4324 c WHERE c.output_id=o.id AND c.state<>'completed')
   OR EXISTS (SELECT 1 FROM jsonb_each_text(bag) j(k,v) WHERE
     (j.k ~* '^(Platform_(Post|Media)_ID|Publish_(Started|Locked)_At|Publish_Locked_By|Studio_Publish_Dispatch_(At|Count)|IG_Story_(Container|Post)_ID|IG_(Carousel|Reel)_Container_ID|FB_(Post|Video|Reel)_ID|YouTube_(Video_ID|Upload_ID)|TikTok_(Publish_ID|Draft_ID|Draft_Publish_ID|Upload_ID)|Last_Publish_Attempt_At|.*(Publish|Draft|Story|Reel|Carousel)_Attempt_Count)$'
      OR j.k ~ '^Studio_(Selected_Photo_|Concurrent_Render_Claim|R4_Render_Claim_4403|Shared_Render_Receipt_4403|Render_Review_Hold_)') AND coalesce(j.v,'') NOT IN ('','0','false','null'))
   OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
   OR o.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'recTdRt2oiZUmL21V'
   OR o.selected_assets->'render_prep'->>'output_filename' IS DISTINCT FROM scope->>'old_filename'
   OR o.selected_assets->'render_prep'->>'render_total_frames' IS DISTINCT FROM f::text
   THEN RAISE EXCEPTION 'Venice held scope or version changed for %',o.output_number; END IF;
   oldclips:=(o.selected_assets->'render_prep'->>'render_clip_list_json')::jsonb;
   oldsel:=o.selected_assets->'selected_clips';
   IF jsonb_typeof(oldclips) IS DISTINCT FROM 'array' OR jsonb_typeof(oldsel) IS DISTINCT FROM 'array'
     OR jsonb_array_length(oldclips)<>n OR jsonb_array_length(oldsel)<>n
   THEN RAISE EXCEPTION 'Venice historical sources incomplete'; END IF;
   IF scope->>'job' IS NULL THEN
     -- The typed job is absent, not invented: both old artifact URLs equal the proven donor.
     IF o.remotion_job_id IS NOT NULL OR o.remotion_props IS NOT NULL OR o.studio_preview_url IS DISTINCT FROM shared_preview
        OR o.final_file_url IS DISTINCT FROM donor.final_file_url OR o.output_status IS DISTINCT FROM 'Changes Requested'
        OR o.review_status IS DISTINCT FROM 'Changes Requested'
        OR oldclips IS DISTINCT FROM (donor.selected_assets->'render_prep'->>'render_clip_list_json')::jsonb
     THEN RAISE EXCEPTION 'Venice shared legacy package changed'; END IF;
     payload:=donor.remotion_props;prev_job:=shared_job;
   ELSE
     IF o.remotion_job_id IS DISTINCT FROM scope->>'job' OR o.output_status IS DISTINCT FROM 'Ready for Review'
       OR o.review_status IS NOT NULL OR bag->'SM_False_Changes_Requested_Recovery_2563'->>'reason' IS DISTINCT FROM 'production_media_recovery_required'
     THEN RAISE EXCEPTION 'Venice Meta historical media hold changed'; END IF;
     payload:=o.remotion_props;prev_job:=o.remotion_job_id;
   END IF;
   IF payload->>'compositionId' IS DISTINCT FROM 'ChicagoShiningPhotoSequence' OR payload->>'fps' IS DISTINCT FROM '30'
     OR payload->>'width' IS DISTINCT FROM '1080' OR payload->>'height' IS DISTINCT FROM '1920'
     OR payload->>'durationInFrames' IS DISTINCT FROM f::text OR payload->>'expectedClipCount' IS DISTINCT FROM n::text
     OR payload->'clips' IS DISTINCT FROM oldclips OR payload->'music'->>'url' IS DISTINCT FROM expected_music
     OR payload->'music'->>'volume' IS DISTINCT FROM '0.6' OR payload->>'watermarkUrl' IS DISTINCT FROM watermark
     OR payload->>'watermarkRequired' IS DISTINCT FROM 'true' OR payload ? 'voiceover' OR payload ? 'voiceoverUrl'
     OR payload ? 'studio_selected_photo_admission_v1'
   THEN RAISE EXCEPTION 'Venice exact creative package changed'; END IF;
   clips:='[]'::jsonb;selclips:='[]'::jsonb;cursor_frames:=0;
   FOR i IN 0..n-1 LOOP
     clip:=oldclips->i;sel:=oldsel->i;image:=manifest->'images'->i;
     IF clip->>'mediaAssetRecordId' IS DISTINCT FROM scope->'old_asset_ids'->>i
      OR sel->>'media_asset_record_id' IS DISTINCT FROM clip->>'mediaAssetRecordId'
      OR clip->>'id' IS DISTINCT FROM 'studio-source-'||(i+1)::text OR clip->>'order' IS DISTINCT FROM (i+1)::text
      OR clip->>'startFrame' IS DISTINCT FROM cursor_frames::text OR (clip->>'durationFrames')::int<=0
      OR clip->>'mediaKind' IS DISTINCT FROM 'photo'
     THEN RAISE EXCEPTION 'Venice ordered source/timing changed'; END IF;
     cursor_frames:=cursor_frames+(clip->>'durationFrames')::int;
     clip:=clip||jsonb_build_object('src',image->>'url','url',image->>'url','mediaAssetRecordId',image->>'record','assetName',image->>'name',
        'googleDriveFileId',image->>'raw_drive_id','fitMode','full_with_solid_background');
     sel:=sel||clip||jsonb_build_object('asset_name',image->>'name','media_asset_record_id',image->>'record','google_drive_file_id',image->>'raw_drive_id',
       'google_drive_url','https://drive.google.com/file/d/'||(image->>'raw_drive_id')||'/view','source_asset_id',image->>'record',
       'source','studio_4874_verified_owned_recovery','sha256',image->>'sha256');
     clips:=clips||jsonb_build_array(clip);selclips:=selclips||jsonb_build_array(sel);
   END LOOP;
   IF cursor_frames<>f THEN RAISE EXCEPTION 'Venice timing mismatch'; END IF;
   newname:=regexp_replace(scope->>'old_filename','[.]mp4$','')||'-correction-'||revision::text||'.mp4';
   payload:=payload||jsonb_build_object('clips',clips,'filename',newname,'coverUrl',cover,'thumbnailUrl',cover,
    'blackFrameGuard',(payload->'blackFrameGuard')||jsonb_build_object('fallbackUrl',cover),
    'music',(payload->'music')||jsonb_build_object('duckingEnabled',false,'duckingMultiplier',0,'duckFadeFrames',12));
   selected:=jsonb_set(o.selected_assets,'{selected_clips}',selclips);
   selected:=jsonb_set(selected,'{render_prep}',selected->'render_prep'||jsonb_build_object('output_filename',newname,'render_total_frames',f,'render_clip_list_json',clips::text));
   plan:=jsonb_build_object('incident','4874-venice','revision_id',revision,'actor',actor,'output_record_id',o.airtable_record_id,
     'expected_job_id',prev_job,'reason','Replace incorrect Muscle Beach imagery with exact verified Venice Canals candidates; preserve timing, copy, music and watermark',
     'profile','recF7UAn0LkMZZrWZ','payload',payload,'mix',mix,'required_audio',jsonb_build_object('music',true,'voiceover',false),
     'evidence',jsonb_build_object('stage_run',manifest->'run','stage_commit',manifest->'commit','sources',manifest->'images',
       'old_shared_artifact',scope->>'job' IS NULL,'old_typed_job',o.remotion_job_id,'publishing_authorized',false));
   marker:=jsonb_build_object('revision_id',revision,'state','accepted','accepted_at',stamp,'mix',mix,'corrective',true);
   INSERT INTO public.factory_scoped_mix_4324(revision_id,output_id,output_record_id,actor,mix,state,previous_final,previous_preview,previous_job,accepted_at)
    VALUES(revision,o.id,o.airtable_record_id,actor,mix||jsonb_build_object('corrective',jsonb_build_object('plan',plan,'previous',oldrow,'selected_assets',selected)),
     'accepted',o.final_file_url,o.studio_preview_url,prev_job,stamp);
   directives:=(bag->>'Studio_Output_Directives_JSON')::jsonb||jsonb_build_object('voiceover_mode','No','background_music_mode','Yes','voiceover_duration_seconds',0);
   -- Old hold and approval are archived unchanged in durable previous snapshot.
   -- The exact new corrective owner remains held at all times. No approval/schedule/provider authority.
   bag:=bag-ARRAY['Studio_LA_Media_Mismatch_Repair','SM_False_Changes_Requested_Recovery_2563','Final_File_ID','Final_File_Name','Output_URL','Remotion_Status_URL','Remotion_Props_JSON','Render_Server_URL',
     'Studio_Preview_R2_Key','Studio_Preview_Updated_At','Studio_Media_Contract_Receipt_JSON','Remotion_Error_Message','Final_File_Error_Message','Final_File_Storage_Status',
     'SM_Factory_Supabase_Approval_Receipt','SM_Scheduling_Approval_Preflight_v1','Voiceover_URL','Music_URL'];
   FOR i IN 1..3 LOOP
      k:='Clip_'||i||'_URL';bag:=bag-k;
      k:='Selected_Clip_'||i||'_URL';bag:=bag-k;
      k:='Selected_Clip_'||i||'_Media_Asset_ID';bag:=bag-k;
      IF i<=n THEN bag:=bag||jsonb_build_object('Clip_'||i||'_URL',clips->(i-1)->>'url','Selected_Clip_'||i||'_URL',clips->(i-1)->>'url','Selected_Clip_'||i||'_Media_Asset_ID',clips->(i-1)->>'mediaAssetRecordId'); END IF;
   END LOOP;
   UPDATE public.platform_outputs SET output_status='In Production',review_status='Changes Requested',render_status='Ready for Render',publish_status='Not Ready',
     do_not_publish=true,auto_publish_enabled=false,publish_retry_eligible=false,production_approved_at=NULL,
     publish_hold_source='factory-scoped-mix-4324',publish_hold_reason='Venice media correction requires independent creative QA and fresh human review',publish_hold_actor=actor,
     final_file_url=NULL,publish_asset_url=NULL,studio_preview_url=NULL,remotion_job_id=NULL,remotion_props=NULL,final_file_storage_status=NULL,
     output_filename=newname,render_total_frames=f,render_clip_list=clips,selected_assets=selected,thumbnail_url=cover,
     studio_effective_voiceover_mode='No',studio_effective_background_music_mode='Yes',
     error_messages=bag||jsonb_build_object('Studio_Scoped_Mix_4324',marker,'SM_Creative_QA_Hold',jsonb_build_object('status','failed','render_job_id',prev_job,'correction_revision',revision),
      'Studio_4874_LA_Correction_Archive',jsonb_build_object('revision_id',revision,'incident',oldrow->'error_messages'->'Studio_LA_Media_Mismatch_Repair','prior_reclassification',oldrow->'error_messages'->'SM_False_Changes_Requested_Recovery_2563','publishing_authorized',false),
      'Review_Decision_At',stamp,'Review_Notes',concat_ws(E'\n',nullif(bag->>'Review_Notes',''),'Studio review mix applied by '||actor||' at '||(to_jsonb(stamp)#>>'{}')||': owner-requested Venice media correction; fresh review required'),
      'Output_Filename',newname,'Render_Total_Frames',f,'Studio_Output_Directives_JSON',directives::text,
      'Music_URL',expected_music,'Music_Volume',0.6,'Music_Ducked_Volume',0.6,'Music_Ducking_Enabled',false,'Music_Duck_Fade_Frames',12,'Voiceover_Volume',1,'Voiceover_Render_Volume',1),
     updated_at=stamp WHERE id=o.id RETURNING * INTO o;
   IF o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false OR o.output_status IS DISTINCT FROM 'In Production'
      OR o.render_status IS DISTINCT FROM 'Ready for Render' OR o.review_status IS DISTINCT FROM 'Changes Requested'
      OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324' OR o.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM marker
      OR o.remotion_job_id IS NOT NULL OR o.final_file_url IS NOT NULL OR o.studio_preview_url IS NOT NULL
      OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR o.selected_assets IS DISTINCT FROM selected
      OR o.render_clip_list_text IS DISTINCT FROM clips::text OR o.selected_assets_text IS DISTINCT FROM selected::text OR o.remotion_props_text IS NOT NULL
   THEN RAISE EXCEPTION 'Venice correction readback not verified'; END IF;
   receipt:=receipt||jsonb_build_array(jsonb_build_object('output_number',o.output_number,'revision_id',revision,'state','accepted'));
 END LOOP;
 RETURN jsonb_build_object('accepted',true,'already_accepted',false,'outputs',receipt,'publishing_authorized',false,'human_approval_required',true);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4874_admit_venice_corrective(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4874_admit_venice_corrective(jsonb) TO service_role;
