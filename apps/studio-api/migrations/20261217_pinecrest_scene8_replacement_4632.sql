-- #4632 owner explicitly authorized ONE replacement for Pinecrest scene 8 only.
-- Preserve all eight original immutable receipts; append a separate, single-use
-- reservation and proof for the previously rejected recording. No retry on error.
CREATE TABLE public.studio_4632_pinecrest_scene8_replacement(
 scene integer PRIMARY KEY CHECK(scene=8), state text NOT NULL CHECK(state IN ('reserved','received')),
 original_receipt jsonb NOT NULL, original_audio_proof jsonb NOT NULL, receipt jsonb,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), received_at timestamptz,
 CHECK((state='reserved' AND receipt IS NULL AND received_at IS NULL) OR (state='received' AND receipt IS NOT NULL AND received_at IS NOT NULL))
);
ALTER TABLE public.studio_4632_pinecrest_scene8_replacement ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4632_pinecrest_scene8_replacement FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.studio_4632_pinecrest_scene8_replacement TO service_role;
CREATE OR REPLACE FUNCTION public.studio_4632_pinecrest_replace_scene8(p_phase text,p_original_proof jsonb,p_receipt jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s'
AS $$
DECLARE ck jsonb; orig jsonb; rep public.studio_4632_pinecrest_scene8_replacement%ROWTYPE; peak numeric; seconds numeric;
BEGIN
 IF p_phase IS NULL OR p_phase NOT IN ('reserve','complete') OR jsonb_typeof(p_original_proof) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'pinecrest_scene8_input'; END IF;
 ck:=public.studio_4632_pinecrest_checkpoint();
 IF (SELECT count(*) FROM public.studio_4632_pinecrest_scene_recovery WHERE state='received')<>8
 OR EXISTS(SELECT 1 FROM public.studio_4632_pinecrest_recovery_audit) THEN RAISE EXCEPTION 'pinecrest_scene8_family_checkpoint'; END IF;
 SELECT receipt INTO orig FROM public.studio_4632_pinecrest_scene_recovery WHERE scene=8 AND state='received' AND origin='owner_authorized_missing_scene';
 IF orig->>'audio_sha256' IS DISTINCT FROM '2567e36df8ceb1a52b20d031533fc67fb31de760cef90116042fb8dbe5518db7'
 OR orig->>'history_item_id' IS DISTINCT FROM 'Aj12Gyu35H8LBDedrvzH'
 OR orig->>'request_id' IS DISTINCT FROM 'a5VBY0sQxiJAALrCxXVL'
 OR p_original_proof->'original_receipt' IS DISTINCT FROM orig
 OR p_original_proof->>'history_audio_sha256' IS DISTINCT FROM '54acebf117e5f5f62cf24021f5e99824bdc9f08a6eff47ebcab5967fb703af41'
 OR p_original_proof->>'rejection' IS DISTINCT FROM 'quiet_scene_outside_verified_recovery_window'
 THEN RAISE EXCEPTION 'pinecrest_scene8_original_receipt_fence'; END IF;
 peak:=(p_original_proof->>'peak_db')::numeric;seconds:=(p_original_proof->>'seconds')::numeric;
 IF peak IS NULL OR seconds IS NULL OR peak>=-18 OR seconds NOT BETWEEN 1 AND 20 OR (peak>=-32 AND seconds BETWEEN 3 AND 12)
 THEN RAISE EXCEPTION 'pinecrest_scene8_original_quality_not_rejected'; END IF;
 IF p_phase='reserve' THEN
  IF p_receipt IS NOT NULL THEN RAISE EXCEPTION 'pinecrest_scene8_reserve_has_receipt'; END IF;
  INSERT INTO public.studio_4632_pinecrest_scene8_replacement(scene,state,original_receipt,original_audio_proof)
  VALUES(8,'reserved',orig,p_original_proof) ON CONFLICT DO NOTHING RETURNING * INTO rep;
  IF NOT FOUND THEN RETURN '{"accepted":false,"reason":"replacement_already_claimed_never_replay"}'::jsonb; END IF;
 ELSE
  IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'provider' IS DISTINCT FROM 'elevenlabs'
  OR p_receipt->>'requested_voice_id' IS DISTINCT FROM 'hv8WzBOrsvuSUeIQGOCM'
  OR p_receipt->>'origin' IS DISTINCT FROM 'owner_authorized_scene8_replacement'
  OR p_receipt->>'text_sha256' IS DISTINCT FROM orig->>'text_sha256'
  OR coalesce(p_receipt->>'audio_sha256','') !~ '^[a-f0-9]{64}$' OR p_receipt->>'audio_sha256' IS NOT DISTINCT FROM orig->>'audio_sha256'
  OR coalesce(p_receipt->>'request_id','') !~ '^[A-Za-z0-9_-]{8,128}$' OR coalesce(p_receipt->>'history_item_id','') !~ '^[A-Za-z0-9_-]{8,128}$'
  OR EXISTS(SELECT 1 FROM public.studio_4632_pinecrest_scene_recovery s WHERE s.receipt->>'request_id'=p_receipt->>'request_id' OR s.receipt->>'history_item_id'=p_receipt->>'history_item_id')
  THEN RAISE EXCEPTION 'pinecrest_scene8_replacement_receipt_fence'; END IF;
  UPDATE public.studio_4632_pinecrest_scene8_replacement SET state='received',receipt=p_receipt,received_at=clock_timestamp()
  WHERE scene=8 AND state='reserved' AND original_receipt=orig AND original_audio_proof=p_original_proof RETURNING * INTO rep;
  IF NOT FOUND THEN RETURN '{"accepted":false,"reason":"replacement_completion_conflict_no_replay"}'::jsonb; END IF;
 END IF;
 RETURN jsonb_build_object('accepted',true,'state',rep.state,'scene',rep.scene);
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_pinecrest_replace_scene8(text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_pinecrest_replace_scene8(text,jsonb,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.studio_4632_pinecrest_commit(p_phase text,p_proof jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s'
AS $$
DECLARE ck jsonb; oldtl jsonb; newtl jsonb; i integer; receipt jsonb; receipts jsonb; story jsonb; a public.studio_4632_pinecrest_recovery_audit%ROWTYPE;
 n numeric; duration numeric; story_duration numeric; header text; expected_script text; rep public.studio_4632_pinecrest_scene8_replacement%ROWTYPE; original_receipts jsonb;
BEGIN
 IF p_phase IS NULL OR p_phase NOT IN ('reserve_upload','commit') OR jsonb_typeof(p_proof) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'pinecrest_commit_input'; END IF;
 ck:=public.studio_4632_pinecrest_checkpoint();
 SELECT jsonb_agg(s.receipt ORDER BY s.scene) INTO receipts FROM public.studio_4632_pinecrest_scene_recovery s WHERE s.state='received';
 IF jsonb_array_length(receipts) IS DISTINCT FROM 8 THEN RAISE EXCEPTION 'pinecrest_incomplete_scene_receipts'; END IF;
 SELECT * INTO rep FROM public.studio_4632_pinecrest_scene8_replacement WHERE scene=8 FOR UPDATE;
 IF FOUND THEN
   original_receipts:=receipts;
   IF rep.state IS DISTINCT FROM 'received' OR rep.original_receipt IS DISTINCT FROM receipts->7
   OR p_proof->'original_provider_receipts' IS DISTINCT FROM original_receipts
   OR p_proof->'rejected_scene8' IS DISTINCT FROM rep.original_audio_proof
   THEN RAISE EXCEPTION 'pinecrest_scene8_replacement_not_reconciled'; END IF;
   receipts:=jsonb_set(receipts,'{7}',rep.receipt,FALSE);
 END IF;
 IF p_proof->'provider_receipts' IS DISTINCT FROM receipts OR coalesce(p_proof->>'audio_sha256','') !~ '^[a-f0-9]{64}$' OR coalesce(p_proof->>'audio_bytes','') !~ '^[0-9]+$'
 OR (p_proof->>'audio_bytes')::bigint NOT BETWEEN 1001 AND 33554432
 THEN RAISE EXCEPTION 'pinecrest_complete_audio_proof'; END IF;
 IF p_phase='reserve_upload' THEN
  INSERT INTO public.studio_4632_pinecrest_recovery_audit(parent_id,previous_parent,previous_request,previous_outputs,state,evidence)
  VALUES('aa0ed831-ac8b-4324-8637-ac84e958e942',ck->'parent',ck->'request',ck->'outputs','upload_reserved',p_proof) ON CONFLICT DO NOTHING RETURNING * INTO a;
  IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','upload_already_reserved_no_replay'); END IF;
  RETURN '{"accepted":true,"state":"upload_reserved"}'::jsonb;
 END IF;
 SELECT * INTO a FROM public.studio_4632_pinecrest_recovery_audit WHERE parent_id='aa0ed831-ac8b-4324-8637-ac84e958e942' FOR UPDATE;
 IF a.state IS DISTINCT FROM 'upload_reserved' OR a.previous_parent IS DISTINCT FROM ck->'parent' OR a.previous_request IS DISTINCT FROM ck->'request'
 OR a.evidence->>'audio_sha256' IS DISTINCT FROM p_proof->>'audio_sha256' OR a.evidence->>'audio_bytes' IS DISTINCT FROM p_proof->>'audio_bytes'
 OR a.evidence->'provider_receipts' IS DISTINCT FROM receipts OR a.evidence->'original_provider_receipts' IS DISTINCT FROM p_proof->'original_provider_receipts' OR a.evidence->'rejected_scene8' IS DISTINCT FROM p_proof->'rejected_scene8' THEN RAISE EXCEPTION 'pinecrest_upload_or_checkpoint_changed'; END IF;
 oldtl:=substring(ck->'request'->>'production_notes' from '\[timed-script\] ([^\n]+)')::jsonb;
 newtl:=substring(p_proof->>'notes' from '\[timed-script\] ([^\n]+)')::jsonb;
 IF jsonb_array_length(oldtl->'segments') IS DISTINCT FROM 8 OR jsonb_array_length(newtl->'segments') IS DISTINCT FROM 8
 OR regexp_replace(ck->'request'->>'production_notes','\[timed-script\] [^\n]+','[timed-script]') IS DISTINCT FROM regexp_replace(p_proof->>'notes','\[timed-script\] [^\n]+','[timed-script]')
 THEN RAISE EXCEPTION 'pinecrest_measured_timeline'; END IF;
 FOR i IN 0..7 LOOP
  IF oldtl->'segments'->i->>'voiceover_text' IS DISTINCT FROM newtl->'segments'->i->>'voiceover_text'
  OR oldtl->'segments'->i->>'asset_id' IS DISTINCT FROM newtl->'segments'->i->>'asset_id'
  OR (newtl->'segments'->i->>'duration_seconds')::numeric NOT BETWEEN 1 AND 20
  THEN RAISE EXCEPTION 'pinecrest_measured_source_changed'; END IF;
 END LOOP;
 n:=(p_proof->>'seconds')::numeric;duration:=(newtl->>'duration_seconds')::numeric;story_duration:=(p_proof->>'story_seconds')::numeric;
 IF n IS NULL OR duration IS NULL OR story_duration IS NULL OR n NOT BETWEEN 15 AND 90 OR abs(n-duration)>1 OR story_duration NOT BETWEEN 1 AND 9.9 THEN RAISE EXCEPTION 'pinecrest_duration_fence'; END IF;
 receipt:=p_proof->'narration_receipt'; story:=p_proof->'story_receipt';
 expected_script:=ck->'parent'->'extras'->>'Voiceover_Script';
 IF receipt->>'content_id' IS DISTINCT FROM 'recVuxNADc4DJ6Zjb' OR receipt->>'profile_id' IS DISTINCT FROM '65e9071a-d2fd-4898-88a4-111bf8a3bfb5' OR receipt->>'voice_id' IS DISTINCT FROM 'hv8WzBOrsvuSUeIQGOCM'
 OR receipt->>'attempt' IS DISTINCT FROM 'tts-lease:1797390512767:e92b31d29706:adc02407705a08d9' OR receipt->>'provider' IS DISTINCT FROM 'elevenlabs' OR receipt->'provider_receipts' IS DISTINCT FROM receipts
 OR receipt->>'audio_sha256' IS DISTINCT FROM p_proof->>'audio_sha256' OR receipt->>'script_sha256' IS DISTINCT FROM encode(sha256(convert_to(expected_script,'UTF8')),'hex')
 OR coalesce(receipt->>'timeline_sha256','') !~ '^[a-f0-9]{64}$'
 OR coalesce(receipt->>'file_id','') !~ '^[A-Za-z0-9_-]{10,128}$' OR receipt->>'url' IS DISTINCT FROM ('https://drive.google.com/uc?id='||(receipt->>'file_id')||'&export=download')
 OR substring(p_proof->>'normalization_details' from '\[runner-narration-v1\] (.+)$')::jsonb IS DISTINCT FROM receipt
 OR story->>'text' IS DISTINCT FROM oldtl->'segments'->0->>'voiceover_text'
 OR coalesce(story->>'sha256','') !~ '^[a-f0-9]{64}$' OR coalesce(story->>'fingerprint','') !~ '^[a-f0-9]{64}$'
 OR story->>'url' IS DISTINCT FROM ('https://media.chicagoshining.com/studio/previews/story-voiceover/recVuxNADc4DJ6Zjb/'||(story->>'fingerprint')||'.mp3')
 OR story->>'state' IS DISTINCT FROM 'prepared' OR story->'original_scene_receipt' IS DISTINCT FROM receipts->0
 THEN RAISE EXCEPTION 'pinecrest_audio_or_story_binding'; END IF;
 -- The exact original paid lease is retained as receipt attempt and in the audit.
 UPDATE public.content_items SET voiceover_status='Generated',updated_at=clock_timestamp(),
 extras=extras||jsonb_build_object('Voiceover_URL',receipt->>'url','Voiceover_Google_Drive_File_ID',receipt->>'file_id','Voiceover_Normalization_Details',p_proof->>'normalization_details','Voiceover_Normalization_Status','Normalized','Voiceover_Normalized_At',receipt->>'generated_at','Voiceover_Render_Volume','1','Voiceover_Duration_Seconds',n,'Content_Duration',duration)
 WHERE id='aa0ed831-ac8b-4324-8637-ac84e958e942';
 UPDATE public.platform_outputs SET updated_at=clock_timestamp(),error_messages=error_messages||CASE WHEN studio_output_type='Story' THEN
 jsonb_build_object('Studio_Story_Voiceover_Receipt_JSON',story::text,'Voiceover_URL',story->>'url','Voiceover_Duration_Seconds',story_duration,'Studio_Effective_Voiceover_Duration_Seconds',story_duration,'Voiceover_Render_Volume',1,'Studio_4632_Story_Teaser_Authorization',jsonb_build_object('text',story->>'text','origin','owner_approved_opening_sentence','original_scene',1))
 ELSE jsonb_build_object('Studio_Effective_Video_Duration_Seconds',duration,'Target_Final_Length',duration,'Voiceover_Duration_Seconds',n,'Studio_Effective_Voiceover_Duration_Seconds',n,'Studio_Effective_Voiceover_Tail_Seconds',0) END
 WHERE content_item_id='aa0ed831-ac8b-4324-8637-ac84e958e942';
 UPDATE public.production_requests SET production_notes=p_proof->>'notes',updated_at=clock_timestamp(),
 publish_status=publish_status||jsonb_build_object('Video_Duration_Seconds',duration,'Voiceover_Duration_Seconds',n,'Voiceover_Tail_Seconds',0),
 production_job=production_job||jsonb_build_object('step','stamp','detail','Owner-authorized narration reconciled; resume original committed source producer','error',NULL,'updated_at',clock_timestamp(),'heal',(production_job->'heal')||jsonb_build_object('pinecrest_audio_reconciled_at',clock_timestamp(),'pinecrest_preserve_previous_escalation',production_job->'heal'->'selected_photo_escalation'))
 WHERE id='ea7acfc7-938d-44df-8068-72a76aedb64d';
 UPDATE public.studio_4632_pinecrest_recovery_audit SET state='committed',evidence=p_proof WHERE parent_id='aa0ed831-ac8b-4324-8637-ac84e958e942';
 RETURN '{"accepted":true,"state":"committed"}'::jsonb;
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_pinecrest_commit(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_pinecrest_commit(text,jsonb) TO service_role;
