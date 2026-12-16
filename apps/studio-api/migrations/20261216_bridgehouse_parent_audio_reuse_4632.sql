-- #4632: exact same-utterance parent narration reuse for the two Bridgehouse Stories.
-- No replacement of the failed paid Story claim; no paid call, lifecycle, hold or schedule change.
CREATE TABLE public.studio_4632_bridgehouse_audio_reuse_audit(
 parent_id uuid PRIMARY KEY, previous_outputs jsonb NOT NULL, previous_claim jsonb NOT NULL,
 parent_receipt jsonb NOT NULL, evidence jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.studio_4632_bridgehouse_audio_reuse_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4632_bridgehouse_audio_reuse_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.studio_4632_bridgehouse_audio_reuse_audit TO service_role;
CREATE POLICY bridgehouse_audit_service_read ON public.studio_4632_bridgehouse_audio_reuse_audit FOR SELECT TO service_role USING(true);
CREATE FUNCTION public.studio_4632_bridgehouse_audio_reuse(
 p_outputs jsonb,p_parent jsonb,p_request jsonb,p_idea jsonb,p_claim jsonb,p_proof jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s' AS $$
DECLARE c public.content_items%ROWTYPE; r public.production_requests%ROWTYPE; i public.idea_candidates%ROWTYPE;
 cl public.studio_story_narration_claims%ROWTYPE; o public.platform_outputs%ROWTYPE; oids uuid[]:=ARRAY['5c8abf1f-9b0a-496b-b687-c64c8604984e','d193c0cc-3b99-49ea-9dfe-be9ea5ce428b']::uuid[];
 oid uuid; b jsonb; pr jsonb; binding jsonb; marker jsonb; previous jsonb;
 fp constant text:='27f9fac12c22bdddd769f234d45c52e956009831fc8ca36645361e868c64c683';
 hd constant text:='eab0dbceb82236a05f3a58a1be6970e166107560dd7bfbc489e55fed65b5f7aa';
 sc constant text:='518abba329b6424977e7a886009fbddd633aa84910ee3215db714241e42f8c01';
 vod constant text:='https://drive.google.com/uc?id=1w9vJ90TfXx4MxDnsCGvhBzCTdiHVS7lT&export=download';
 cache constant text:='https://media.chicagoshining.com/studio/previews/story-voiceover/recgCkMZ695w57bXE/27f9fac12c22bdddd769f234d45c52e956009831fc8ca36645361e868c64c683.mp3';
 txt constant text:='In Chicago, catch golden-hour views at the Wrigley Building clock tower by the river.';
BEGIN
 IF jsonb_typeof(p_outputs) IS DISTINCT FROM 'object' OR jsonb_typeof(p_proof) IS DISTINCT FROM 'object'
 OR octet_length(p_proof::text)>16384 OR p_proof->>'origin' IS DISTINCT FROM 'verified_parent_narration_reuse'
 OR p_proof->>'sha256' IS DISTINCT FROM hd OR p_proof->>'cache_url' IS DISTINCT FROM cache
 OR p_proof->>'fingerprint' IS DISTINCT FROM fp OR p_proof->>'script_sha256' IS DISTINCT FROM sc
 OR p_proof->'cache_readback_verified' IS DISTINCT FROM 'true'::jsonb
 OR p_proof->'paid_synthesis' IS DISTINCT FROM 'false'::jsonb
 OR coalesce(p_proof->>'seconds','') !~ '^[0-9]+(\.[0-9]+)?$'
 OR (p_proof->>'seconds')::numeric NOT BETWEEN 5.25 AND 5.80
 OR p_proof->>'checked_at' IS NULL OR (p_proof->>'checked_at')::timestamptz NOT BETWEEN clock_timestamp()-interval '3 minutes' AND clock_timestamp()+interval '5 seconds'
 THEN RETURN '{"accepted":false,"reason":"proof"}'; END IF;
 SELECT * INTO r FROM public.production_requests WHERE id='12ed5cb0-3163-4793-847c-bf3cd5c1d32b' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(r) IS DISTINCT FROM p_request OR r.airtable_record_id IS DISTINCT FROM 'rectAPP6Spws7tSHC'
 OR r.request_status IS DISTINCT FROM 'Promoted' OR r.production_job->>'job_id' IS DISTINCT FROM 'spj-86ce254347e0'
 OR r.production_job->>'step' IS DISTINCT FROM 'render' THEN RETURN '{"accepted":false,"reason":"request"}'; END IF;
 SELECT * INTO i FROM public.idea_candidates WHERE id=r.idea_candidate_id FOR UPDATE;
 IF NOT FOUND OR i.payload IS DISTINCT FROM p_idea OR i.status NOT IN ('Approved','Promoted')
 OR coalesce(i.payload->>'Studio_Hold_At','')<>'' OR coalesce(i.payload->>'Test_Run_ID','')<>''
 THEN RETURN '{"accepted":false,"reason":"idea"}'; END IF;
 SELECT * INTO c FROM public.content_items WHERE id='5415230e-4937-46ec-8bdc-1b62ee30053e' FOR UPDATE;
 IF NOT FOUND OR to_jsonb(c) IS DISTINCT FROM p_parent OR c.airtable_record_id IS DISTINCT FROM 'recgCkMZ695w57bXE'
 OR c.production_request_id IS DISTINCT FROM r.id OR r.promoted_content_item_id IS DISTINCT FROM c.id
 OR c.content_profile_id IS DISTINCT FROM '3d0d5221-9e53-4513-972c-67b70963a97d'::uuid
 OR c.content_profile_id IS DISTINCT FROM i.content_profile_id OR c.voiceover_status IS DISTINCT FROM 'Generated'
 OR c.extras->>'Voiceover_URL' IS DISTINCT FROM vod OR c.extras->>'Voiceover_Script' IS DISTINCT FROM txt
 OR c.extras->>'Voiceover_Google_Drive_File_ID' IS DISTINCT FROM '1w9vJ90TfXx4MxDnsCGvhBzCTdiHVS7lT'
 THEN RETURN '{"accepted":false,"reason":"parent"}'; END IF;
 pr:=split_part(c.extras->>'Voiceover_Normalization_Details',E'\n[runner-narration-v1] ',2)::jsonb;
 IF pr IS DISTINCT FROM p_proof->'parent_receipt' OR pr->>'content_id' IS DISTINCT FROM c.airtable_record_id
 OR pr->>'profile_id' IS DISTINCT FROM c.content_profile_id::text OR pr->>'voice_id' IS DISTINCT FROM 'xVQH621DS3eyBYrseRt5'
 OR pr->>'script_sha256' IS DISTINCT FROM sc OR pr->>'audio_sha256' IS DISTINCT FROM hd OR pr->>'url' IS DISTINCT FROM vod
 OR pr->>'file_id' IS DISTINCT FROM '1w9vJ90TfXx4MxDnsCGvhBzCTdiHVS7lT'
 OR pr->>'provider' IS DISTINCT FROM 'elevenlabs' OR pr->>'version' IS DISTINCT FROM '1'
 OR jsonb_array_length(pr->'provider_receipts') IS DISTINCT FROM 1
 OR pr->'provider_receipts'->0->>'history_item_id' IS DISTINCT FROM 'oSlrYxN4wYRfAwn0ds5Q'
 OR pr->'provider_receipts'->0->>'request_id' IS DISTINCT FROM 'wPu2bxGZGfq1ycg7kspT'
 THEN RETURN '{"accepted":false,"reason":"parent_receipt"}'; END IF;
 SELECT * INTO cl FROM public.studio_story_narration_claims WHERE content_record_id=c.airtable_record_id AND fingerprint=fp FOR UPDATE;
 IF NOT FOUND OR to_jsonb(cl) IS DISTINCT FROM p_claim OR cl.state IS DISTINCT FROM 'failed'
 OR cl.claim_token IS DISTINCT FROM '5203420c-0b58-49bc-a4e3-902524c096f0'::uuid
 OR cl.output_record_id IS DISTINCT FROM 'recq7zjvVuM2DUDR5'
 OR cl.profile_id IS DISTINCT FROM c.content_profile_id OR cl.voice_id IS DISTINCT FROM pr->>'voice_id'
 OR cl.script_sha256 IS DISTINCT FROM sc OR cl.timeline_frames IS DISTINCT FROM 300
 OR cl.provider_receipt IS NOT NULL OR cl.normalized_sha256 IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.studio_4632_bridgehouse_audio_reuse_audit WHERE parent_id=c.id)
 THEN RETURN '{"accepted":false,"reason":"original_claim"}'; END IF;
 FOREACH oid IN ARRAY oids LOOP
  SELECT * INTO o FROM public.platform_outputs WHERE id=oid FOR UPDATE;
  IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_outputs->o.output_number::text
  OR o.content_item_id IS DISTINCT FROM c.id OR o.content_profile_id IS DISTINCT FROM c.content_profile_id
  OR (oid=oids[1] AND (o.output_number IS DISTINCT FROM 13071 OR o.airtable_record_id IS DISTINCT FROM 'recvTHBLvHCCZvJ7X' OR o.platform IS DISTINCT FROM 'Instagram'))
  OR (oid=oids[2] AND (o.output_number IS DISTINCT FROM 13072 OR o.airtable_record_id IS DISTINCT FROM 'recq7zjvVuM2DUDR5' OR o.platform IS DISTINCT FROM 'Facebook'))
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
  OR o.render_total_frames IS DISTINCT FROM 300 OR jsonb_array_length(o.render_clip_list) IS DISTINCT FROM 1
  OR o.render_clip_list->0->>'mediaAssetRecordId' IS DISTINCT FROM 'recFbhx46PCmUacj7'
  OR o.render_clip_list->0->>'durationFrames' IS DISTINCT FROM '300'
  OR o.selected_assets->>'target_total_frames' IS DISTINCT FROM '300'
  OR o.selected_assets->>'authority' IS DISTINCT FROM 'studio_owner_uploaded_exact_source'
  OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=o.id)
  OR EXISTS(SELECT 1 FROM public.studio_r5_final_artifact_reservations WHERE output_id=o.id)
  THEN RETURN '{"accepted":false,"reason":"output"}'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.production_request_outputs d WHERE d.production_request_id=r.id AND d.content_item_id=c.id
   AND d.platform_output_id=o.id AND d.enabled IS TRUE AND d.platform=o.platform AND d.output_type='Story' AND d.aspect_ratio='9:16'
   AND d.airtable_record_id=CASE WHEN oid=oids[1] THEN 'recaMIOynbiLnNuk3' ELSE 'recRwVvJtKAkZEhwD' END)
  THEN RETURN '{"accepted":false,"reason":"destination"}'; END IF;
  b:=o.error_messages;
  IF coalesce(b->>'Voiceover_URL','')<>'' OR b->>'Remotion_Error_Message' IS DISTINCT FROM
   (CASE WHEN oid=oids[1] THEN 'Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation'
    ELSE 'Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt' END)
  OR EXISTS(SELECT 1 FROM unnest(ARRAY['Final_File_ID','Studio_Preview_R2_Key','Studio_Selected_Photo_R5_Artifact_Reservation','Studio_R4_Render_Claim_4403','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324','SM_Factory_Supabase_Approval_Receipt','SM_2618_Creative_QA_Hold','Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID','IG_Story_Container_ID','IG_Story_Post_ID','Review_Decision_At']) k WHERE coalesce(b->>k,'') NOT IN ('','null'))
  OR coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0') OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
  OR lower(coalesce(b->>'Studio_Render_Review_Hold_Active','false')) IN ('true','1')
  THEN RETURN '{"accepted":false,"reason":"state_fence"}'; END IF;
  IF oid=oids[1] AND coalesce(b->>'Studio_Story_Voiceover_Receipt_JSON','')<>'' THEN RETURN '{"accepted":false,"reason":"sibling_receipt"}'; END IF;
  IF oid=oids[2] THEN
   previous:=(b->>'Studio_Story_Voiceover_Receipt_JSON')::jsonb;
   IF previous->>'fingerprint' IS DISTINCT FROM fp OR previous->>'claim_token' IS DISTINCT FROM cl.claim_token::text
    OR previous->>'state' NOT IN ('generating','failed') OR previous->>'url' IS DISTINCT FROM cache
    OR previous->>'sha256' IS NOT NULL THEN RETURN '{"accepted":false,"reason":"owner_receipt"}'; END IF;
  END IF;
 END LOOP;
 INSERT INTO public.studio_4632_bridgehouse_audio_reuse_audit(parent_id,previous_outputs,previous_claim,parent_receipt,evidence)
 VALUES(c.id,p_outputs,to_jsonb(cl),pr,p_proof);
 -- This is a checksum-bound prepared cache receipt, not a purported Story provider receipt.
 -- The existing normal rearm function verifies cached bytes before any render is admitted.
 binding:=jsonb_build_object('fingerprint',fp,'state','prepared','url',cache,'sha256',hd,
 'receipt_origin','verified_parent_narration_reuse','parent_file_id',pr->>'file_id','original_story_claim',cl.claim_token,'text',txt);
 UPDATE public.platform_outputs SET error_messages=error_messages||jsonb_build_object('Studio_Story_Voiceover_Receipt_JSON',binding::text),updated_at=clock_timestamp()
 WHERE id=ANY(oids);
 RETURN jsonb_build_object('accepted',true,'outputs',jsonb_build_array(13071,13072),'sha256',hd);
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_bridgehouse_audio_reuse(jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_bridgehouse_audio_reuse(jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) TO service_role;
