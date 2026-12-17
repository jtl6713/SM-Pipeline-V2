-- Exact single-output source correction; no publication or schedule mutation.
CREATE OR REPLACE FUNCTION public.studio_4632_tram_retire_bad_attempt(p_expected jsonb,p_terminal jsonb,p_revision jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' SET lock_timeout TO '2s'
AS $$
DECLARE o public.platform_outputs%ROWTYPE; d public.platform_outputs%ROWTYPE; e public.platform_outputs%ROWTYPE;
 c public.studio_render_claims_4403%ROWTYPE; a public.studio_render_claims_4403%ROWTYPE; z public.studio_render_claims_4403%ROWTYPE;
 b jsonb; rev jsonb; clips jsonb; sel jsonb; i integer; k text; expected_proof jsonb;
BEGIN
 PERFORM id FROM public.platform_outputs WHERE output_number IN (13017,13059,13060) ORDER BY id FOR UPDATE;
 SELECT * INTO o FROM public.platform_outputs WHERE output_number=13017;
 SELECT * INTO d FROM public.platform_outputs WHERE output_number=13059;
 SELECT * INTO e FROM public.platform_outputs WHERE output_number=13060;
 IF o.id IS DISTINCT FROM 'f4d5f018-4ba5-47fe-a376-3bb8f5de3b02'::uuid OR to_jsonb(o) IS DISTINCT FROM p_expected
 OR o.airtable_record_id IS DISTINCT FROM 'rec6NGQg3qr4aB4XP' OR o.platform IS DISTINCT FROM 'TikTok'
 OR o.studio_output_type IS DISTINCT FROM 'Video Draft' OR o.content_item_id IS DISTINCT FROM 'd94a7dae-938b-4141-b38e-87a028840c89'::uuid
 OR o.content_profile_id IS DISTINCT FROM '63c2e81b-0cd1-423d-a033-11366e69bdee'::uuid
 OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Rendering'
 OR o.render_total_frames IS DISTINCT FROM 147 OR o.publish_status IS DISTINCT FROM 'Ready to Publish'
 OR o.scheduled_post_date IS DISTINCT FROM '2027-01-05 08:31:00+00'::timestamptz
 OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL OR o.studio_scheduled_at IS NOT NULL
 OR o.auto_publish_enabled IS TRUE OR o.do_not_publish IS DISTINCT FROM FALSE
 OR coalesce(o.review_status,'') NOT IN ('','Pending Review') OR coalesce(o.publish_hold_reason,'')<>''
 OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>'' OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
 OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>'' THEN RAISE EXCEPTION 'tram_target_fenced'; END IF;
 b:=o.error_messages;
 IF b ? 'Studio_Tram_Source_Revision_4632' OR b ? 'Studio_4632_Retired_Claim'
 OR b->'Production_Request_Output' IS DISTINCT FROM '["recEBdqWG1DuNkgSq"]'::jsonb THEN RAISE EXCEPTION 'tram_already_revised'; END IF;
 FOREACH k IN ARRAY ARRAY['Final_File_ID','Studio_Preview_R2_Key','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324','Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner','Factory_Review_Handoff_Safety_Hold_At','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID'] LOOP
 IF coalesce(b->>k,'') NOT IN ('','null') THEN RAISE EXCEPTION 'tram_provider_or_hold'; END IF; END LOOP;
 IF coalesce(b->>'Studio_Render_Review_Hold_Active','false')='true' OR coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0') OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0') THEN RAISE EXCEPTION 'tram_provider_or_hold'; END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id='ced658f1-5df5-4b75-940c-39b57acc3080' FOR UPDATE;
 IF c.output_id IS DISTINCT FROM o.id OR c.state IS DISTINCT FROM 'attached' OR c.artifact_reservation IS NOT NULL OR c.qa_receipt IS NOT NULL
 OR c.job_id IS DISTINCT FROM 'job-20261214192739-3c96d467-8b3a4e59bfe942439a23eb7e32a6f8fe'
 OR c.job_id IS DISTINCT FROM o.remotion_job_id OR c.payload IS DISTINCT FROM o.remotion_props
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(o))
 OR b->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM c.claim_id::text
 OR b->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'attached'
 OR b->'Studio_R4_Render_Claim_4403'->>'job_id' IS DISTINCT FROM c.job_id
 OR b->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url OR b->>'Render_Server_URL' IS DISTINCT FROM c.render_url
 OR (SELECT count(*) FROM public.studio_render_claims_4403 x WHERE x.output_id=o.id)<>1 THEN RAISE EXCEPTION 'tram_old_claim_changed'; END IF;
 expected_proof:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','status','completed','claim_id',c.claim_id,'job_id',c.job_id,'filename',split_part(c.render_url,'/',5),
 'artifact',jsonb_build_object('sha256','1aa0b5eb0afccc5f28a4d206f60c152152b95bcae0e0cb9f5c5d1024059bcb34','size_bytes',9931756));
 IF p_terminal IS DISTINCT FROM expected_proof THEN RAISE EXCEPTION 'tram_terminal_evidence_changed'; END IF;
 SELECT * INTO a FROM public.studio_render_claims_4403 WHERE claim_id='60a70d73-8f66-42ff-aa39-d61a6bb02c8e' FOR UPDATE;
 SELECT * INTO z FROM public.studio_render_claims_4403 WHERE claim_id='e88aac8d-e7d1-4cb4-b860-06d85d9df6c8' FOR UPDATE;
 IF d.id IS NULL OR e.id IS NULL OR d.content_item_id IS DISTINCT FROM o.content_item_id OR e.content_item_id IS DISTINCT FROM o.content_item_id
 OR d.content_profile_id IS DISTINCT FROM o.content_profile_id OR e.content_profile_id IS DISTINCT FROM o.content_profile_id
 OR d.render_status IS DISTINCT FROM 'Rendered' OR e.render_status IS DISTINCT FROM 'Rendered'
 OR d.render_total_frames IS DISTINCT FROM 900 OR e.render_total_frames IS DISTINCT FROM 900
 OR a.output_id IS DISTINCT FROM d.id OR z.output_id IS DISTINCT FROM e.id
 OR a.state IS DISTINCT FROM 'settled' OR z.state IS DISTINCT FROM 'settled'
 OR a.qa_receipt->>'status' IS DISTINCT FROM 'technical_verified' OR z.qa_receipt->>'status' IS DISTINCT FROM 'technical_verified'
 OR a.qa_receipt->>'sha256' IS DISTINCT FROM '30cae2bbc9d3aa8a720ca376bac978c63ac9c0d19f92576bb4651cfbd5d05325'
 OR z.qa_receipt->>'sha256' IS DISTINCT FROM a.qa_receipt->>'sha256'
 OR a.terminal_proof->'artifact' IS DISTINCT FROM z.terminal_proof->'artifact'
 OR a.payload-'filename' IS DISTINCT FROM z.payload-'filename'
 OR a.payload IS DISTINCT FROM d.remotion_props OR z.payload IS DISTINCT FROM e.remotion_props
 OR a.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(d)) OR z.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(e))
 OR a.payload-ARRAY['clips','coverUrl','filename','thumbnailUrl','blackFrameGuard','durationSeconds','durationInFrames'] IS DISTINCT FROM c.payload-ARRAY['clips','coverUrl','filename','thumbnailUrl','blackFrameGuard','durationSeconds','durationInFrames']
 OR d.render_clip_list IS DISTINCT FROM e.render_clip_list OR d.thumbnail_url IS DISTINCT FROM e.thumbnail_url
 THEN RAISE EXCEPTION 'tram_sibling_proof_changed'; END IF;
 rev:=d.error_messages->'Studio_Tram_Source_Revision_4632';
 IF rev->'source_receipts' IS DISTINCT FROM e.error_messages->'Studio_Tram_Source_Revision_4632'->'source_receipts'
 OR rev->>'voice_sha256' IS DISTINCT FROM 'ca19c2e9ffbbcb1a938c6e8df3331973329f183eb19769bc5cfbf5683ca20ad1'
 OR rev->>'cover_sha256' IS DISTINCT FROM 'cce8254275e770a951cca9d09470aa26d32284668c07e6db70cf985d20d18070'
 OR jsonb_array_length(rev->'source_receipts') IS DISTINCT FROM 8
 OR p_revision IS DISTINCT FROM jsonb_build_object('source_receipts',rev->'source_receipts','cover_sha256',rev->'cover_sha256','voice_sha256',rev->'voice_sha256')
 THEN RAISE EXCEPTION 'tram_revision_proof_changed'; END IF;
 clips:=d.render_clip_list;
 sel:=o.selected_assets||jsonb_build_object('authority','studio_owner_authorized_library_source_revision','production_request_output_record_id','recEBdqWG1DuNkgSq','target_total_frames',900,'validation_status','Valid','selected_clips',d.selected_assets->'selected_clips',
 'render_prep',(o.selected_assets->'render_prep')||jsonb_build_object('render_total_frames',900,'render_clip_list_json',clips::text));
 -- Genuine provider completion was rejected for wrong location and duration.
 -- Preserve original provider proof, payload and source snapshot; never upload rejected bytes.
 UPDATE public.studio_render_claims_4403 SET state='settled',terminal_proof=p_terminal,settled_at=clock_timestamp() WHERE claim_id=c.claim_id;
 UPDATE public.platform_outputs SET error_messages=b||jsonb_build_object('Studio_R4_Render_Claim_4403',(b->'Studio_R4_Render_Claim_4403')||'{"state":"settled"}'::jsonb) WHERE id=o.id;
 b:=b-ARRAY['Studio_R4_Render_Claim_4403','Remotion_Status_URL','Render_Server_URL','Remotion_Job_ID','Studio_Media_Contract_Receipt_JSON'];
 b:=b||jsonb_build_object('Render_Total_Frames',900,'Timing_Status','Skipped','Asset_Selection_Notes','Exact owned Roosevelt Island source revision; prior incompatible completed render quarantined.',
 'Studio_Tram_Source_Revision_4632',p_revision||jsonb_build_object('origin','owner_authorized_wrong_location_revision','recorded_at',clock_timestamp(),'original_sources',jsonb_build_object('selected_assets',o.selected_assets,'render_clip_list',o.render_clip_list,'render_total_frames',o.render_total_frames,'thumbnail_url',o.thumbnail_url,'error_messages',o.error_messages)),
 'Studio_4632_Retired_Claim',jsonb_build_object('claim_id',c.claim_id,'job_id',c.job_id,'provider_terminal_status','completed','disposition','rejected_wrong_location_and_duration','protected_observation_run','49888744505','replacement_source_claim',a.claim_id,'publishing_authorized',false));
 FOR i IN 1..3 LOOP
 b:=b||jsonb_build_object(format('Clip_%s_URL',i),clips->(i-1)->'url',format('Selected_Clip_%s_URL',i),clips->(i-1)->'url',format('Selected_Clip_%s_Media_Asset_ID',i),clips->(i-1)->'mediaAssetRecordId',format('Clip_%s_Duration_Frames',i),clips->(i-1)->'durationFrames');
 END LOOP;
 UPDATE public.platform_outputs SET remotion_job_id=NULL,remotion_props=NULL,render_status='Ready for Render',render_total_frames=900,render_clip_list=clips,selected_assets=sel,thumbnail_url=d.thumbnail_url,error_messages=b,updated_at=clock_timestamp() WHERE id=o.id;
 RETURN jsonb_build_object('accepted',true,'output',13017,'retired_claim',c.claim_id);
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_tram_retire_bad_attempt(jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_tram_retire_bad_attempt(jsonb,jsonb,jsonb) TO service_role;
