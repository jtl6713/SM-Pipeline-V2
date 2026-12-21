-- #4632 Getty four main outputs. Local editorial cover from owned source.
-- Preserve original rejected image-generation job and all Story siblings.
CREATE TABLE public.studio_4632_getty_editorial_audit(
 parent_id uuid PRIMARY KEY, previous_outputs jsonb NOT NULL, previous_request jsonb NOT NULL,
 parent_receipt jsonb NOT NULL, evidence jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.studio_4632_getty_editorial_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4632_getty_editorial_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.studio_4632_getty_editorial_audit TO service_role;
CREATE POLICY getty_editorial_read ON public.studio_4632_getty_editorial_audit FOR SELECT TO service_role USING(true);
CREATE FUNCTION public.studio_4632_getty_editorial_bind(p_outputs jsonb,p_parent jsonb,p_request jsonb,p_idea jsonb,p_proof jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s' AS $$
DECLARE
 c public.content_items%ROWTYPE; r public.production_requests%ROWTYPE; i public.idea_candidates%ROWTYPE;
 o public.platform_outputs%ROWTYPE; n integer; k integer; b jsonb; pr jsonb; clip jsonb; dirs jsonb;
 ids uuid[]:=ARRAY['526732d7-f799-43ab-b30d-56a687f4e2a0','b77febee-0909-4ecb-89bd-ecc759bf4fcb','91eea084-c497-40ca-9a5a-da89121daf81','6e13f26b-b3f1-448b-9f83-7d2384df71c9']::uuid[];
 nums int[]:=ARRAY[13006,13024,13025,13026];
 recs text[]:=ARRAY['recS59J7z6GUtSQwA','recM9vsDtvEGYWJ2E','rec95bnFTmNvRTK91','rechAFV3rhdHBTzFf'];
 platforms text[]:=ARRAY['Instagram','TikTok','Facebook','YouTube'];
 kinds text[]:=ARRAY['Reel','Video Draft','Reel','Short'];
 destinations text[]:=ARRAY['recAzpNGlWznpsqY9','recV7L8iBWGUl4Vvb','recAcKVpXOrarqwiR','recS79DgMMLTBeFAY'];
 files text[]:=ARRAY['1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV','18lTSlBIo1oHEY2Z4gUQbdpsU-w7zMLW9','1wAS-pRUueFRnMPRzqXfKWpILO7-T_dhW','1P-2hG3-kxjQHPFWhS_6Vf66fy32GD6SJ','1JrX8BxrAzsM1MYFsqjkzNKSuXXTs3zNB','1rxf2M53gREo-24B-vc9HJi4WY6Suoxx5'];
 vod constant text:='https://drive.google.com/uc?id=1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb&export=download';
 hd constant text:='6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612';
 sc constant text:='120c6c67fa9460b7308742ece90c418b481424a9f828159156f454e8f459d1e5';
 cover text;
BEGIN
 cover:=p_proof->>'cover_url';
 IF jsonb_typeof(p_outputs) IS DISTINCT FROM 'object' OR jsonb_typeof(p_proof) IS DISTINCT FROM 'object'
 OR octet_length(p_proof::text)>18000 OR p_proof->>'origin' IS DISTINCT FROM 'owned_photo_editorial_cover'
 OR p_proof->>'audio_sha256' IS DISTINCT FROM hd OR p_proof->>'cover_sha256' IS NULL OR p_proof->>'cover_sha256' !~ '^[a-f0-9]{64}$'
 OR cover IS DISTINCT FROM 'https://media.chicagoshining.com/studio/previews/repairs/issue4632/getty/cover-9x16-'||(p_proof->>'cover_sha256')||'.png'
 OR p_proof->'cover_readback_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_proof->'paid_image_generation' IS DISTINCT FROM 'false'::jsonb OR p_proof->'paid_synthesis' IS DISTINCT FROM 'false'::jsonb
 OR jsonb_array_length(p_proof->'source_hashes') IS DISTINCT FROM 6
 OR p_proof->>'checked_at' IS NULL OR (p_proof->>'checked_at')::timestamptz NOT BETWEEN clock_timestamp()-interval '3 minutes' AND clock_timestamp()+interval '5 seconds'
 THEN RETURN '{"accepted":false,"reason":"proof"}'; END IF;
 FOR k IN 0..5 LOOP
  IF p_proof->'source_hashes'->k->>'file' IS DISTINCT FROM files[k+1] OR coalesce(p_proof->'source_hashes'->k->>'sha256','') !~ '^[a-f0-9]{64}$'
  THEN RETURN '{"accepted":false,"reason":"source_proof"}'; END IF;
 END LOOP;
 SELECT * INTO r FROM public.production_requests WHERE id='dbb85d81-f788-45d6-a265-39b6b2978702' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(r) IS DISTINCT FROM p_request OR r.airtable_record_id IS DISTINCT FROM 'recvM3jIqO2vDNL1s'
 OR r.request_status IS DISTINCT FROM 'Promoted' OR r.production_job->>'job_id' IS DISTINCT FROM 'spj-b2ccd0761d53'
 OR r.production_job->>'step' IS DISTINCT FROM 'escalated' OR position('moderation_blocked' in coalesce(r.production_job->>'error',''))=0
 THEN RETURN '{"accepted":false,"reason":"request"}'; END IF;
 SELECT * INTO i FROM public.idea_candidates WHERE id=r.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR i.payload IS DISTINCT FROM p_idea OR i.status NOT IN ('Approved','Promoted') OR coalesce(i.payload->>'Studio_Hold_At','')<>'' OR coalesce(i.payload->>'Test_Run_ID','')<>''
 THEN RETURN '{"accepted":false,"reason":"idea"}'; END IF;
 SELECT * INTO c FROM public.content_items WHERE id='2ad57882-6820-4c98-9880-a72ab0caa434' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(c) IS DISTINCT FROM p_parent OR c.airtable_record_id IS DISTINCT FROM 'recduHSL1aE9tlFFB'
 OR c.production_request_id IS DISTINCT FROM r.id OR r.promoted_content_item_id IS DISTINCT FROM c.id
 OR c.content_profile_id IS DISTINCT FROM 'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid OR c.content_profile_id IS DISTINCT FROM i.content_profile_id
 OR c.voiceover_status IS DISTINCT FROM 'Generated' OR c.extras->>'Voiceover_URL' IS DISTINCT FROM vod
 OR c.extras->>'Voiceover_Script' IS DISTINCT FROM 'On this Getty texture hunt in Los Angeles, start by tracing travertine stone lines and shadow patterns.'
 OR c.extras->>'Voiceover_Google_Drive_File_ID' IS DISTINCT FROM '1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb'
 OR EXISTS(SELECT 1 FROM public.studio_4632_getty_editorial_audit WHERE parent_id=c.id)
 THEN RETURN '{"accepted":false,"reason":"parent"}'; END IF;
 pr:=split_part(c.extras->>'Voiceover_Normalization_Details',E'\n[runner-narration-v1] ',2)::jsonb;
 IF pr IS DISTINCT FROM p_proof->'parent_receipt' OR pr->>'content_id' IS DISTINCT FROM c.airtable_record_id
 OR pr->>'profile_id' IS DISTINCT FROM c.content_profile_id::text OR pr->>'voice_id' IS DISTINCT FROM 'hv8WzBOrsvuSUeIQGOCM'
 OR pr->>'script_sha256' IS DISTINCT FROM sc OR pr->>'audio_sha256' IS DISTINCT FROM hd OR pr->>'url' IS DISTINCT FROM vod
 OR pr->>'file_id' IS DISTINCT FROM '1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb' OR pr->>'provider' IS DISTINCT FROM 'elevenlabs'
 OR pr->>'version' IS DISTINCT FROM '1' OR jsonb_array_length(pr->'provider_receipts') IS DISTINCT FROM 1
 OR pr->'provider_receipts'->0->>'history_item_id' IS DISTINCT FROM 'm8mxV2sml8IZKlDFT9vi'
 THEN RETURN '{"accepted":false,"reason":"receipt"}'; END IF;
 FOR n IN 1..4 LOOP
  SELECT * INTO o FROM public.platform_outputs WHERE id=ids[n] FOR UPDATE;
  IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_outputs->nums[n]::text
  OR o.content_item_id IS DISTINCT FROM c.id OR o.content_profile_id IS DISTINCT FROM c.content_profile_id
  OR o.output_number IS DISTINCT FROM nums[n] OR o.airtable_record_id IS DISTINCT FROM recs[n] OR o.platform IS DISTINCT FROM platforms[n] OR o.studio_output_type IS DISTINCT FROM kinds[n]
  OR o.output_status IS DISTINCT FROM 'In Production' OR coalesce(o.render_status,'')<>''
  OR coalesce(o.publish_status,'') NOT IN ('','Not Ready') OR coalesce(o.review_status,'') NOT IN ('','Pending Review')
  OR o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS TRUE OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
  OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
  OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>'' OR coalesce(o.publish_hold_reason,'')<>'' OR coalesce(o.publish_hold_source,'')<>''
  OR o.platform_publish_response IS NOT NULL OR coalesce(o.platform_publish_response_text,'')<>'' OR coalesce(o.publish_asset_url,'')<>''
  OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(o.thumbnail_url,'')<>'' 
  OR coalesce(o.remotion_job_id,'')<>'' OR o.remotion_props IS NOT NULL
  OR o.render_total_frames IS DISTINCT FROM 900 OR jsonb_array_length(o.render_clip_list) IS DISTINCT FROM 6
  OR o.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
  OR o.selected_assets->>'target_total_frames' IS DISTINCT FROM '900' OR o.selected_assets->'render_prep'->>'render_status' IS DISTINCT FROM 'Ready for Render'
  OR coalesce(o.selected_assets->'render_prep'->>'voiceover_url','')<>''
  OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=o.id)
  OR EXISTS(SELECT 1 FROM public.studio_r5_final_artifact_reservations WHERE output_id=o.id)
  THEN RETURN '{"accepted":false,"reason":"output"}'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.production_request_outputs d WHERE d.production_request_id=r.id AND d.content_item_id=c.id AND d.platform_output_id=o.id 
   AND d.enabled IS TRUE AND d.platform=o.platform AND d.output_type=o.studio_output_type AND d.aspect_ratio='9:16' AND d.airtable_record_id=destinations[n])
  THEN RETURN '{"accepted":false,"reason":"destination"}'; END IF;
  FOR k IN 0..5 LOOP
   clip:=o.render_clip_list->k;
   IF clip->>'googleDriveFileId' IS DISTINCT FROM files[k+1] OR clip->>'durationFrames' IS DISTINCT FROM '150' OR clip->>'startFrame' IS DISTINCT FROM (k*150)::text
   OR clip->>'src' NOT LIKE 'https://media.chicagoshining.com/studio/previews/item4/recvM3jIqO2vDNL1s/%'
   THEN RETURN '{"accepted":false,"reason":"clip"}'; END IF;
  END LOOP;
  b:=o.error_messages;
  dirs:=(b->>'Studio_Output_Directives_JSON')::jsonb;
  IF dirs->>'thumbnail_mode' IS DISTINCT FROM 'Yes' OR dirs->>'voiceover_mode' IS DISTINCT FROM 'Yes' OR dirs->>'background_music_mode' IS DISTINCT FROM 'Yes'
  OR dirs->>'video_duration_seconds' IS DISTINCT FROM '30' OR coalesce(b->>'Voiceover_URL','')<>''
  OR EXISTS(SELECT 1 FROM unnest(ARRAY['Final_File_ID','Studio_Preview_R2_Key','Studio_Selected_Photo_R5_Artifact_Reservation','Studio_R4_Render_Claim_4403','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324','SM_Factory_Supabase_Approval_Receipt','SM_2618_Creative_QA_Hold','Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID','Review_Decision_At']) key WHERE coalesce(b->>key,'') NOT IN ('','null'))
  OR coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0') OR lower(coalesce(b->>'Studio_Render_Review_Hold_Active','false')) IN ('true','1')
  THEN RETURN '{"accepted":false,"reason":"fence"}'; END IF;
 END LOOP;
 INSERT INTO public.studio_4632_getty_editorial_audit(parent_id,previous_outputs,previous_request,parent_receipt,evidence) VALUES(c.id,p_outputs,to_jsonb(r),pr,p_proof);
 UPDATE public.platform_outputs SET thumbnail_url=cover,error_messages=error_messages||jsonb_build_object('Voiceover_URL',vod,'Voiceover_Duration_Seconds',6.037,'Studio_4632_Getty_Editorial_Receipt',p_proof),updated_at=clock_timestamp() WHERE id=ANY(ids);
 RETURN jsonb_build_object('accepted',true,'outputs',to_jsonb(nums));
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_getty_editorial_bind(jsonb,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_getty_editorial_bind(jsonb,jsonb,jsonb,jsonb,jsonb) TO service_role;
