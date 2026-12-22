-- Candidate only. Do not install or invoke before protected fixture CI and release.
-- Exact one-time Echo Park incident from #4874/#5552; no generic hold bypass.
-- Reuse #4324/#2593 independently keyed corrective render+QA ledger.
CREATE OR REPLACE FUNCTION public.studio_4874_admit_echo_corrective(p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' SET statement_timeout='15s' AS $fn$
DECLARE
 manifest constant jsonb := $manifest${"run":51092319494,"commit":"3159211658e3be53806583b99e2b9aecc32235ca","images":[{"family":"Echo","record":"reclgHudgyjh9PSYO","raw_drive_id":"1neyDsw7QrtCifptkwXehNqy3hfu8Fq-_","original_sha256":"369f1d5eb8ba7007cb2428be68eae683985e842d631d842b9e96ed112d5fc9ae","original_dimensions":[2500,3334],"url":"https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-248e2f1547d58e12dbc1e5dd3fe6bc5cf528687e6dac87c311040a0f6a5ee2d2.jpg","sha256":"248e2f1547d58e12dbc1e5dd3fe6bc5cf528687e6dac87c311040a0f6a5ee2d2","bytes":409364,"dimensions":[1080,1920],"stage_result":"created","name":"Echo Park 20"},{"family":"Echo","record":"recC3gk2HImc4Ejh0","raw_drive_id":"15hAA-ggE4QNOGSb9Z2pEt_dr8qt-6rIZ","original_sha256":"b32079f4133e829a0ddaed7989670aff522aea4fe4265deffdf63d43ba24fe19","original_dimensions":[1920,1440],"url":"https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-a961688b7909de7311fc26d3cbc0b808dd761634ef0a467fb935524758117b16.jpg","sha256":"a961688b7909de7311fc26d3cbc0b808dd761634ef0a467fb935524758117b16","bytes":338174,"dimensions":[1080,1920],"stage_result":"created","name":"Echo Park 19"},{"family":"Echo","record":"recxALG4pEa7wO98B","raw_drive_id":"1HdnMZ3PflGoKWd9aMpLVOXLOSXQ-xof3","original_sha256":"1fcb2cafb142171a5d6339cd58c5cb91e42cc8ef7715473aab87c6879fcfc1e0","original_dimensions":[1170,2239],"url":"https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-69a7295e3836f8d5585ef4487300c496a1c0e190cc8f8cd1c9d2c25cb7c304d0.jpg","sha256":"69a7295e3836f8d5585ef4487300c496a1c0e190cc8f8cd1c9d2c25cb7c304d0","bytes":343059,"dimensions":[1080,1920],"stage_result":"created","name":"Echo Park 14"},{"family":"Echo","record":"rec9S63alkMVBq1Nn","raw_drive_id":"1Qqs28UsyDMDRUX8RvtoekchCqsPTEmn2","original_sha256":"4276b3069fa3ae98a7819ec305ac8de614b821af26c8f82f4fc12df3662337a2","original_dimensions":[960,1280],"url":"https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-f1d0261a32e0304763d0e0d13ec6a89d426a9cdb58b41debdf52e5ece3ab2364.jpg","sha256":"f1d0261a32e0304763d0e0d13ec6a89d426a9cdb58b41debdf52e5ece3ab2364","bytes":336731,"dimensions":[1080,1920],"stage_result":"created","name":"Echo Park 6"}],"outputs":[{"number":10794,"record":"recgUcGLy1Ep3CpGH","job":"job-20261118034441-0836c2e0","old_asset_ids":["recANjBPNH1GHB9P2","recg88HMjiteeeVfm","rechFS7WKCWm5AorE","recUFNZY4yQZWvgLT","recInJsN4NgS3ctFm","reciSas7SmTss6s5Z","rec3HSrqWu4r89Pnc","rec0rm8I0NAmg3g8x","rec2xl5bwk0ImrQtU","recUN7zZwpUtETGVb"],"old_filename":"studio-PR-20261118033320-DTL5PD-instagram-reel.mp4","frames":1072,"n":10,"platform":"Instagram","type":"Reel","id":"33ce74ab-09db-4573-92d2-cd4431f78ec9","revision":"7bd6285a-84dd-4e8d-a67e-72eace5596a5","image_order":[0,1,3,2,0,3,1,2,3,0]},{"number":10806,"record":"recsnaD0cpxlyGMZS","job":"job-20261118034700-cf8e85dc","old_asset_ids":["recANjBPNH1GHB9P2"],"old_filename":"studio-PR-20261118033320-DTL5PD-facebook-story.mp4","frames":300,"n":1,"platform":"Facebook","type":"Story","id":"acf515c9-c4ef-4ca8-b544-70133b157ab3","revision":"53f388ab-d6e5-4d24-bc5a-7c518cfb5f31","image_order":[0]},{"number":10807,"record":"recT4GaFiBYbJHcyT","job":"job-20261118034752-abe505ed","old_asset_ids":["recANjBPNH1GHB9P2","recg88HMjiteeeVfm","rechFS7WKCWm5AorE","recUFNZY4yQZWvgLT","recInJsN4NgS3ctFm","reciSas7SmTss6s5Z","rec3HSrqWu4r89Pnc","rec0rm8I0NAmg3g8x","rec2xl5bwk0ImrQtU","recUN7zZwpUtETGVb"],"old_filename":"studio-PR-20261118033320-DTL5PD-facebook-reel.mp4","frames":1072,"n":10,"platform":"Facebook","type":"Reel","id":"9998766a-a01d-4bcf-92c4-6d45c31bf12a","revision":"30f12354-a3c6-4c74-a379-cad3cfa5b346","image_order":[0,1,3,2,0,3,1,2,3,0]},{"number":10808,"record":"recijHHakl6aez5b6","job":"job-20261118034912-86cd90d5","old_asset_ids":["recANjBPNH1GHB9P2"],"old_filename":"studio-PR-20261118033320-DTL5PD-instagram-story.mp4","frames":300,"n":1,"platform":"Instagram","type":"Story","id":"a7745eee-866d-47cc-9f28-1c65c9b1ad7d","revision":"b30f3591-520a-43e3-83d2-3f7dfb88299b","image_order":[1]}]}$manifest$::jsonb;
 scope jsonb; image jsonb; o public.platform_outputs%ROWTYPE; a public.media_assets%ROWTYPE;
 r public.factory_scoped_mix_4324%ROWTYPE;
 oldrow jsonb; bag jsonb; prev_job text; payload jsonb; oldclips jsonb; oldsel jsonb; 
 clips jsonb; selclips jsonb; selected jsonb; clip jsonb; sel jsonb; plan jsonb; marker jsonb;
 mix constant jsonb := '{"music":0.6,"ducked":0.6,"voice":1,"fade":12,"ducking":false}'::jsonb;
 expected_music constant text := 'https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI';
 watermark constant text := 'https://drive.google.com/uc?export=download&id=1WQyd5W1__HkaEkWyC38IMErW8702Rd4u';
 parent constant uuid := '6536e130-0b1d-48fd-999e-bc210955853b';
 profile constant uuid := 'aa4b857d-e588-46aa-97ba-77cdd3c25dff';
 actor constant text := 'service:4874-echo-media-correction';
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
   THEN RAISE EXCEPTION 'Echo Park exact output identity changed'; END IF;
   SELECT * INTO r FROM public.factory_scoped_mix_4324 WHERE revision_id=(scope->>'revision')::uuid;
   IF FOUND THEN
     IF r.output_id IS DISTINCT FROM o.id OR r.actor IS DISTINCT FROM actor OR r.mix->'corrective'->'plan'->>'incident' IS DISTINCT FROM '4874-echo'
     THEN RAISE EXCEPTION 'Echo Park correction revision collision'; END IF;
     existing:=existing+1;
     receipt:=receipt||jsonb_build_array(jsonb_build_object('output_number',o.output_number,'revision_id',r.revision_id,'state',r.state));
   END IF;
 END LOOP;
 IF existing=4 THEN RETURN jsonb_build_object('accepted',true,'already_accepted',true,'outputs',receipt,'publishing_authorized',false); END IF;
 IF existing<>0 THEN RAISE EXCEPTION 'Partial batch receipt, reconcile without retry'; END IF;
 -- Catalog must still own all four hash-verified originals. No open-ended asset search.
 FOR image IN SELECT value FROM jsonb_array_elements(manifest->'images') LOOP
   SELECT * INTO a FROM public.media_assets WHERE airtable_record_id=image->>'record' FOR SHARE;
   IF NOT FOUND OR a.google_drive_file_id IS DISTINCT FROM image->>'raw_drive_id' OR a.asset_name IS DISTINCT FROM image->>'name'
    OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false OR a.asset_status IS DISTINCT FROM 'Available'
    OR a.asset_role IS DISTINCT FROM 'Raw Photo' OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned'
    OR a.metadata->>'content_profile_airtable_id' IS DISTINCT FROM 'recF7UAn0LkMZZrWZ'
   THEN RAISE EXCEPTION 'Echo Park exact owned source changed'; END IF;
 END LOOP;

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
   OR bag->'Studio_LA_Media_Mismatch_Repair'->>'correct_topic' IS DISTINCT FROM 'Echo Park'
   OR bag->'Studio_LA_Media_Mismatch_Repair'->>'incorrect_source' IS DISTINCT FROM 'Runyon Canyon media'
   OR bag->'Studio_LA_Media_Mismatch_Repair'->>'action' IS DISTINCT FROM 'Request matching media and restore creative; rerender and obtain new review approval before rescheduling'
   OR bag ? 'Studio_Scoped_Mix_4324' OR bag ? 'SM_Factory_Held_Review_Receipt' OR bag ? 'SM_Creative_QA_Hold' OR bag ? 'SM_Creative_QA_Hold_2593'
   OR EXISTS (SELECT 1 FROM public.studio_render_claims_4403 c WHERE c.output_id=o.id AND c.state IN ('claimed','attached'))
   OR EXISTS (SELECT 1 FROM public.factory_scoped_mix_4324 c WHERE c.output_id=o.id AND c.state<>'completed')
   OR EXISTS (SELECT 1 FROM jsonb_each_text(bag) j(k,v) WHERE
     (j.k ~* '^(Platform_(Post|Media)_ID|Publish_(Started|Locked)_At|Publish_Locked_By|Studio_Publish_Dispatch_(At|Count)|IG_Story_(Container|Post)_ID|IG_(Carousel|Reel)_Container_ID|FB_(Post|Video|Reel)_ID|YouTube_(Video_ID|Upload_ID)|TikTok_(Publish_ID|Draft_ID|Draft_Publish_ID|Upload_ID)|Last_Publish_Attempt_At|.*(Publish|Draft|Story|Reel|Carousel)_Attempt_Count)$'
      OR j.k ~ '^Studio_(Selected_Photo_|Concurrent_Render_Claim|R4_Render_Claim_4403|Shared_Render_Receipt_4403|Render_Review_Hold_)') AND coalesce(j.v,'') NOT IN ('','0','false','null'))
   OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
   OR o.selected_assets->>'production_request_record_id' IS DISTINCT FROM 'recDcsvN9hM2YGrF2'
   OR o.selected_assets->'render_prep'->>'output_filename' IS DISTINCT FROM scope->>'old_filename'
   OR o.selected_assets->'render_prep'->>'render_total_frames' IS DISTINCT FROM f::text
   THEN RAISE EXCEPTION 'Echo Park held scope or version changed for %',o.output_number; END IF;
   oldclips:=(o.selected_assets->'render_prep'->>'render_clip_list_json')::jsonb;
   oldsel:=o.selected_assets->'selected_clips';
   IF jsonb_typeof(oldclips) IS DISTINCT FROM 'array' OR jsonb_typeof(oldsel) IS DISTINCT FROM 'array'
     OR jsonb_array_length(oldclips)<>n OR jsonb_array_length(oldsel)<>n
   THEN RAISE EXCEPTION 'Echo Park historical sources incomplete'; END IF;
   IF o.remotion_job_id IS DISTINCT FROM scope->>'job' OR o.output_status IS DISTINCT FROM 'Ready for Review'
       OR o.review_status IS NOT NULL OR bag->'SM_False_Changes_Requested_Recovery_2563'->>'reason' IS DISTINCT FROM 'production_media_recovery_required'
   THEN RAISE EXCEPTION 'Echo Park Meta historical media hold changed'; END IF;
   payload:=o.remotion_props;prev_job:=o.remotion_job_id;
   cover:=manifest->'images'->((scope->'image_order'->>0)::int)->>'url';
   IF payload->>'compositionId' IS DISTINCT FROM 'ChicagoShiningPhotoSequence' OR payload->>'fps' IS DISTINCT FROM '30'
     OR payload->>'width' IS DISTINCT FROM '1080' OR payload->>'height' IS DISTINCT FROM '1920'
     OR payload->>'durationInFrames' IS DISTINCT FROM f::text OR payload->>'expectedClipCount' IS DISTINCT FROM n::text
     OR payload->'clips' IS DISTINCT FROM oldclips OR payload->'music'->>'url' IS DISTINCT FROM expected_music
     OR payload->'music'->>'volume' IS DISTINCT FROM '0.6' OR payload->>'watermarkUrl' IS DISTINCT FROM watermark
     OR payload->>'watermarkRequired' IS DISTINCT FROM 'true' OR payload ? 'voiceover' OR payload ? 'voiceoverUrl'
     OR payload ? 'studio_selected_photo_admission_v1'
   THEN RAISE EXCEPTION 'Echo Park exact creative package changed'; END IF;
   clips:='[]'::jsonb;selclips:='[]'::jsonb;cursor_frames:=0;
   FOR i IN 0..n-1 LOOP
     clip:=oldclips->i;sel:=oldsel->i;image:=manifest->'images'->((scope->'image_order'->>i)::int);
     IF clip->>'mediaAssetRecordId' IS DISTINCT FROM scope->'old_asset_ids'->>i
      OR sel->>'media_asset_record_id' IS DISTINCT FROM clip->>'mediaAssetRecordId'
      OR clip->>'id' IS DISTINCT FROM 'studio-source-'||(i+1)::text OR clip->>'order' IS DISTINCT FROM (i+1)::text
      OR clip->>'startFrame' IS DISTINCT FROM cursor_frames::text OR (clip->>'durationFrames')::int<=0
      OR clip->>'mediaKind' IS DISTINCT FROM 'photo'
     THEN RAISE EXCEPTION 'Echo Park ordered source/timing changed'; END IF;
     cursor_frames:=cursor_frames+(clip->>'durationFrames')::int;
     clip:=clip||jsonb_build_object('src',image->>'url','url',image->>'url','mediaAssetRecordId',image->>'record','assetName',image->>'name',
        'googleDriveFileId',image->>'raw_drive_id','fitMode','full_with_solid_background');
     sel:=sel||clip||jsonb_build_object('asset_name',image->>'name','media_asset_record_id',image->>'record','google_drive_file_id',image->>'raw_drive_id',
       'google_drive_url','https://drive.google.com/file/d/'||(image->>'raw_drive_id')||'/view','source_asset_id',image->>'record',
       'source','studio_4874_verified_owned_recovery','sha256',image->>'sha256');
     clips:=clips||jsonb_build_array(clip);selclips:=selclips||jsonb_build_array(sel);
   END LOOP;
   IF cursor_frames<>f THEN RAISE EXCEPTION 'Echo Park timing mismatch'; END IF;
   newname:=regexp_replace(scope->>'old_filename','[.]mp4$','')||'-correction-'||revision::text||'.mp4';
   payload:=payload||jsonb_build_object('clips',clips,'filename',newname,'coverUrl',cover,'thumbnailUrl',cover,
    'blackFrameGuard',(payload->'blackFrameGuard')||jsonb_build_object('fallbackUrl',cover),
    'music',(payload->'music')||jsonb_build_object('duckingEnabled',false,'duckingMultiplier',0,'duckFadeFrames',12));
   selected:=jsonb_set(o.selected_assets,'{selected_clips}',selclips);
   selected:=jsonb_set(selected,'{render_prep}',selected->'render_prep'||jsonb_build_object('output_filename',newname,'render_total_frames',f,'render_clip_list_json',clips::text));
   plan:=jsonb_build_object('incident','4874-echo','revision_id',revision,'actor',actor,'output_record_id',o.airtable_record_id,
     'expected_job_id',prev_job,'reason','Replace incorrect Runyon Canyon imagery with exact verified Echo Park candidates; preserve timing, copy, music and watermark',
     'profile','recF7UAn0LkMZZrWZ','payload',payload,'mix',mix,'required_audio',jsonb_build_object('music',true,'voiceover',false),
     'evidence',jsonb_build_object('stage_run',manifest->'run','stage_commit',manifest->'commit','sources',manifest->'images',
        'old_shared_artifact',false,'old_typed_job',o.remotion_job_id,'publishing_authorized',false));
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
     publish_hold_source='factory-scoped-mix-4324',publish_hold_reason='Echo Park media correction requires independent creative QA and fresh human review',publish_hold_actor=actor,
     final_file_url=NULL,publish_asset_url=NULL,studio_preview_url=NULL,remotion_job_id=NULL,remotion_props=NULL,final_file_storage_status=NULL,
     output_filename=newname,render_total_frames=f,render_clip_list=clips,selected_assets=selected,thumbnail_url=cover,
     studio_effective_voiceover_mode='No',studio_effective_background_music_mode='Yes',
     error_messages=bag||jsonb_build_object('Studio_Scoped_Mix_4324',marker,'SM_Creative_QA_Hold',jsonb_build_object('status','failed','render_job_id',prev_job,'correction_revision',revision),
      'Studio_4874_LA_Correction_Archive',jsonb_build_object('revision_id',revision,'incident',oldrow->'error_messages'->'Studio_LA_Media_Mismatch_Repair','prior_reclassification',oldrow->'error_messages'->'SM_False_Changes_Requested_Recovery_2563','publishing_authorized',false),
      'Review_Decision_At',stamp,'Review_Notes',concat_ws(E'\n',nullif(bag->>'Review_Notes',''),'Studio review mix applied by '||actor||' at '||(to_jsonb(stamp)#>>'{}')||': owner-requested Echo Park media correction; fresh review required'),
      'Output_Filename',newname,'Render_Total_Frames',f,'Studio_Output_Directives_JSON',directives::text,
      'Music_URL',expected_music,'Music_Volume',0.6,'Music_Ducked_Volume',0.6,'Music_Ducking_Enabled',false,'Music_Duck_Fade_Frames',12,'Voiceover_Volume',1,'Voiceover_Render_Volume',1),
     updated_at=stamp WHERE id=o.id RETURNING * INTO o;
   IF o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false OR o.output_status IS DISTINCT FROM 'In Production'
      OR o.render_status IS DISTINCT FROM 'Ready for Render' OR o.review_status IS DISTINCT FROM 'Changes Requested'
      OR o.publish_hold_source IS DISTINCT FROM 'factory-scoped-mix-4324' OR o.error_messages->'Studio_Scoped_Mix_4324' IS DISTINCT FROM marker
      OR o.remotion_job_id IS NOT NULL OR o.final_file_url IS NOT NULL OR o.studio_preview_url IS NOT NULL
      OR o.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR o.selected_assets IS DISTINCT FROM selected
      OR o.render_clip_list_text IS DISTINCT FROM clips::text OR o.selected_assets_text IS DISTINCT FROM selected::text OR o.remotion_props_text IS NOT NULL
   THEN RAISE EXCEPTION 'Echo Park correction readback not verified'; END IF;
   receipt:=receipt||jsonb_build_array(jsonb_build_object('output_number',o.output_number,'revision_id',revision,'state','accepted'));
 END LOOP;
 RETURN jsonb_build_object('accepted',true,'already_accepted',false,'outputs',receipt,'publishing_authorized',false,'human_approval_required',true);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4874_admit_echo_corrective(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4874_admit_echo_corrective(jsonb) TO service_role;
