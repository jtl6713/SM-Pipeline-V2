-- #4632: exact same-utterance parent narration reuse for the two Getty Stories.
-- Original absence of any Story claim is preserved. Actual parent audio and existing owned cover are verified. No paid call or lifecycle/hold/schedule mutation.
CREATE TABLE public.studio_4632_getty_story_reuse_audit(
 parent_id uuid PRIMARY KEY, previous_outputs jsonb NOT NULL, previous_story_claims jsonb NOT NULL,
 parent_receipt jsonb NOT NULL, evidence jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.studio_4632_getty_story_reuse_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4632_getty_story_reuse_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.studio_4632_getty_story_reuse_audit TO service_role;
CREATE POLICY getty_story_audit_service_read ON public.studio_4632_getty_story_reuse_audit FOR SELECT TO service_role USING(true);
CREATE FUNCTION public.studio_4632_getty_story_reuse(
 p_outputs jsonb,p_parent jsonb,p_request jsonb,p_idea jsonb,p_claim jsonb,p_proof jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s' AS $$
DECLARE c public.content_items%ROWTYPE; r public.production_requests%ROWTYPE; i public.idea_candidates%ROWTYPE;
 o public.platform_outputs%ROWTYPE; oids uuid[]:=ARRAY['63e453fc-afb5-45c9-8f9e-43a24cdcc36e','edcbd4e1-d233-4806-ab5a-18788002e25a']::uuid[];
 oid uuid; b jsonb; pr jsonb; binding jsonb; marker jsonb;
 fp constant text:='d063acef2102031eed548c3d3311aecf53bff98ebe67b41db69bdebf8474368c';
 hd constant text:='6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612';
 sc constant text:='120c6c67fa9460b7308742ece90c418b481424a9f828159156f454e8f459d1e5';
 vod constant text:='https://drive.google.com/uc?id=1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb&export=download';
 cache constant text:='https://media.chicagoshining.com/studio/previews/story-voiceover/recduHSL1aE9tlFFB/d063acef2102031eed548c3d3311aecf53bff98ebe67b41db69bdebf8474368c.mp3';
 txt constant text:='On this Getty texture hunt in Los Angeles, start by tracing travertine stone lines and shadow patterns.';
BEGIN
 IF jsonb_typeof(p_outputs) IS DISTINCT FROM 'object' OR jsonb_typeof(p_proof) IS DISTINCT FROM 'object'
 OR octet_length(p_proof::text)>16384 OR p_proof->>'origin' IS DISTINCT FROM 'verified_parent_narration_reuse'
 OR p_proof->>'sha256' IS DISTINCT FROM hd OR p_proof->>'cache_url' IS DISTINCT FROM cache
 OR p_proof->>'fingerprint' IS DISTINCT FROM fp OR p_proof->>'script_sha256' IS DISTINCT FROM sc
 OR p_proof->'cache_readback_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_proof->'paid_synthesis' IS DISTINCT FROM 'false'::jsonb
 OR p_proof->'cover_readback_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_proof->>'cover_url' IS DISTINCT FROM 'https://media.chicagoshining.com/studio/previews/repairs/issue4632/getty/cover-9x16-d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d.png'
 OR p_proof->>'cover_sha256' IS DISTINCT FROM 'd4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d'
 OR p_proof->>'source_sha256' IS DISTINCT FROM '54abcb11f7f01bcab35c9232eb4cf5b2299c8fcef21fb303518237052fa72642'
 OR coalesce(p_proof->>'seconds','') !~ '^[0-9]+(\.[0-9]+)?$'
 OR (p_proof->>'seconds')::numeric NOT BETWEEN 5.8 AND 6.3
 OR p_proof->>'checked_at' IS NULL OR (p_proof->>'checked_at')::timestamptz NOT BETWEEN clock_timestamp()-interval '3 minutes' AND clock_timestamp()+interval '5 seconds'
 THEN RETURN '{"accepted":false,"reason":"proof"}'; END IF;
 SELECT * INTO r FROM public.production_requests WHERE id='dbb85d81-f788-45d6-a265-39b6b2978702' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(r) IS DISTINCT FROM p_request OR r.airtable_record_id IS DISTINCT FROM 'recvM3jIqO2vDNL1s'
 OR r.request_status IS DISTINCT FROM 'Promoted' OR r.production_job->>'job_id' IS DISTINCT FROM 'spj-b2ccd0761d53'
 OR r.production_job->>'step' IS DISTINCT FROM 'escalated' OR position('moderation_blocked' in coalesce(r.production_job->>'error',''))=0 THEN RETURN '{"accepted":false,"reason":"request"}'; END IF;
 SELECT * INTO i FROM public.idea_candidates WHERE id=r.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR i.payload IS DISTINCT FROM p_idea OR i.status NOT IN ('Approved','Promoted')
 OR coalesce(i.payload->>'Studio_Hold_At','')<>'' OR coalesce(i.payload->>'Test_Run_ID','')<>''
 THEN RETURN '{"accepted":false,"reason":"idea"}'; END IF;
 SELECT * INTO c FROM public.content_items WHERE id='2ad57882-6820-4c98-9880-a72ab0caa434' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(c) IS DISTINCT FROM p_parent OR c.airtable_record_id IS DISTINCT FROM 'recduHSL1aE9tlFFB'
 OR c.production_request_id IS DISTINCT FROM r.id OR r.promoted_content_item_id IS DISTINCT FROM c.id
 OR c.content_profile_id IS DISTINCT FROM 'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid
 OR c.content_profile_id IS DISTINCT FROM i.content_profile_id OR c.voiceover_status IS DISTINCT FROM 'Generated'
 OR c.extras->>'Voiceover_URL' IS DISTINCT FROM vod OR c.extras->>'Voiceover_Script' IS DISTINCT FROM txt
 OR c.extras->>'Voiceover_Google_Drive_File_ID' IS DISTINCT FROM '1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb'
 THEN RETURN '{"accepted":false,"reason":"parent"}'; END IF;
 pr:=split_part(c.extras->>'Voiceover_Normalization_Details',E'\n[runner-narration-v1] ',2)::jsonb;
 IF pr IS DISTINCT FROM p_proof->'parent_receipt' OR pr->>'content_id' IS DISTINCT FROM c.airtable_record_id
 OR pr->>'profile_id' IS DISTINCT FROM c.content_profile_id::text OR pr->>'voice_id' IS DISTINCT FROM 'hv8WzBOrsvuSUeIQGOCM'
 OR pr->>'script_sha256' IS DISTINCT FROM sc OR pr->>'audio_sha256' IS DISTINCT FROM hd OR pr->>'url' IS DISTINCT FROM vod
 OR pr->>'file_id' IS DISTINCT FROM '1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb'
 OR pr->>'provider' IS DISTINCT FROM 'elevenlabs' OR pr->>'version' IS DISTINCT FROM '1'
 OR jsonb_array_length(pr->'provider_receipts') IS DISTINCT FROM 1
 OR pr->'provider_receipts'->0->>'history_item_id' IS DISTINCT FROM 'm8mxV2sml8IZKlDFT9vi'
 OR pr->'provider_receipts'->0->>'request_id' IS DISTINCT FROM 't3yQKDwTZgSMZHSueLYc'
 THEN RETURN '{"accepted":false,"reason":"parent_receipt"}'; END IF;
 -- No prior Story generation or reservation exists; the shared parent resource slot
 -- is held by the protected Runner, and the exact parent row is locked here.
 IF p_claim IS DISTINCT FROM '[]'::jsonb
 OR EXISTS(SELECT 1 FROM public.studio_story_narration_claims WHERE content_record_id=c.airtable_record_id)
 OR EXISTS(SELECT 1 FROM public.studio_4632_getty_story_reuse_audit WHERE parent_id=c.id)
 OR NOT EXISTS(SELECT 1 FROM public.studio_4632_getty_editorial_audit e WHERE e.parent_id=c.id
   AND e.parent_receipt=pr AND e.evidence->>'audio_sha256'=hd
   AND e.evidence->>'cover_sha256'='d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d'
   AND e.evidence->>'cover_url'=p_proof->>'cover_url'
   AND e.evidence->'source_hashes'->0->>'sha256'=p_proof->>'source_sha256')
 THEN RETURN '{"accepted":false,"reason":"original_claim_or_editorial_proof"}'; END IF;
 FOREACH oid IN ARRAY oids LOOP
  SELECT * INTO o FROM public.platform_outputs WHERE id=oid FOR UPDATE;
  IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_outputs->o.output_number::text
  OR o.content_item_id IS DISTINCT FROM c.id OR o.content_profile_id IS DISTINCT FROM c.content_profile_id
  OR (oid=oids[1] AND (o.output_number IS DISTINCT FROM 13027 OR o.airtable_record_id IS DISTINCT FROM 'recoBARlwOk7loXrb' OR o.platform IS DISTINCT FROM 'Instagram'))
  OR (oid=oids[2] AND (o.output_number IS DISTINCT FROM 13028 OR o.airtable_record_id IS DISTINCT FROM 'recFVEW7YM95KxZNo' OR o.platform IS DISTINCT FROM 'Facebook'))
  OR o.studio_output_type IS DISTINCT FROM 'Story' OR o.output_status IS DISTINCT FROM 'In Production'
  OR o.render_status IS DISTINCT FROM 'Blocked' OR o.publish_status IS DISTINCT FROM 'Ready to Publish'
  OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Review Sent')
  OR o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS TRUE
  OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL OR o.scheduled_post_date IS NOT NULL
  OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
  OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
  OR coalesce(o.publish_hold_reason,'')<>'' OR coalesce(o.publish_hold_source,'')<>''
  OR o.platform_publish_response IS NOT NULL OR coalesce(o.platform_publish_response_text,'')<>''
  OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(o.publish_asset_url,'')<>''
  OR o.remotion_job_id IS NOT NULL OR o.remotion_props IS NOT NULL
 OR coalesce(o.thumbnail_url,'')<>'' OR coalesce(o.output_caption,'')<>''
  OR o.render_total_frames IS DISTINCT FROM 300 OR jsonb_array_length(o.render_clip_list) IS DISTINCT FROM 1
  OR o.render_clip_list->0->>'mediaAssetRecordId' IS DISTINCT FROM 'recD9JwoQUmrjD5ew'
  OR o.render_clip_list->0->>'durationFrames' IS DISTINCT FROM '300'
 OR o.render_clip_list->0->>'startFrame' IS DISTINCT FROM '0'
 OR o.render_clip_list->0->>'googleDriveFileId' IS DISTINCT FROM '1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV'
 OR o.render_clip_list->0->>'src' IS DISTINCT FROM 'https://media.chicagoshining.com/studio/previews/item4/recvM3jIqO2vDNL1s/ITEM4-VARIANT-fill-crop-v2-recvM3jIqO2vDNL1s-e8295afed2b04b5791-9x16-1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV.jpg'
  OR o.selected_assets->>'target_total_frames' IS DISTINCT FROM '300'
  OR o.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
  OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=o.id)
  OR EXISTS(SELECT 1 FROM public.studio_r5_final_artifact_reservations WHERE output_id=o.id)
  THEN RETURN '{"accepted":false,"reason":"output"}'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.production_request_outputs d WHERE d.production_request_id=r.id AND d.content_item_id=c.id
   AND d.platform_output_id=o.id AND d.enabled IS TRUE AND d.platform=o.platform AND d.output_type='Story' AND d.aspect_ratio='9:16'
   AND d.airtable_record_id=CASE WHEN oid=oids[1] THEN 'recUmYMUMQ9EUZry6' ELSE 'recfR5RHcVnZgYj1F' END)
  THEN RETURN '{"accepted":false,"reason":"destination"}'; END IF;
  b:=o.error_messages;
  IF coalesce(b->>'Voiceover_URL','')<>'' OR b->>'Remotion_Error_Message' IS DISTINCT FROM
   'Studio Story narration integrity guard: Story needs a complete concise narration sentence'
  OR EXISTS(SELECT 1 FROM unnest(ARRAY['Final_File_ID','Studio_Preview_R2_Key','Studio_Selected_Photo_R5_Artifact_Reservation','Studio_R4_Render_Claim_4403','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324','SM_Factory_Supabase_Approval_Receipt','SM_2618_Creative_QA_Hold','Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID','IG_Story_Container_ID','IG_Story_Post_ID','Review_Decision_At']) k WHERE coalesce(b->>k,'') NOT IN ('','null'))
  OR coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0') OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
  OR lower(coalesce(b->>'Studio_Render_Review_Hold_Active','false')) IN ('true','1')
  THEN RETURN '{"accepted":false,"reason":"state_fence"}'; END IF;
  IF coalesce(b->>'Studio_Story_Voiceover_Receipt_JSON','')<>'' OR b->>'Music_URL' IS DISTINCT FROM 'https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI'
  THEN RETURN '{"accepted":false,"reason":"unexpected_prior_receipt_or_music"}'; END IF;
 END LOOP;
 INSERT INTO public.studio_4632_getty_story_reuse_audit(parent_id,previous_outputs,previous_story_claims,parent_receipt,evidence)
 VALUES(c.id,p_outputs,p_claim,pr,p_proof);
 -- This is a checksum-bound prepared cache receipt, not a purported Story provider receipt.
 -- The existing normal rearm function verifies cached bytes before any render is admitted.
 binding:=jsonb_build_object('fingerprint',fp,'state','prepared','url',cache,'sha256',hd,
 'receipt_origin','verified_parent_narration_reuse','parent_file_id',pr->>'file_id','original_story_claims_absent',true,'text',txt);
 -- Both siblings now have a verified checksum-bound original utterance. The
 -- existing cache-only guard is truthful and prohibits duplicate synthesis.
 UPDATE public.platform_outputs SET thumbnail_url=p_proof->>'cover_url',
 output_caption='Look closer at the Getty Center in Los Angeles: follow the travertine stone lines and shadow patterns.',
 error_messages=error_messages||jsonb_build_object('Studio_Story_Voiceover_Receipt_JSON',binding::text,
 'Remotion_Error_Message','Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation'),updated_at=clock_timestamp()
 WHERE id=ANY(oids);
 RETURN jsonb_build_object('accepted',true,'outputs',jsonb_build_array(13027,13028),'sha256',hd);
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_getty_story_reuse(jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_getty_story_reuse(jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) TO service_role;
