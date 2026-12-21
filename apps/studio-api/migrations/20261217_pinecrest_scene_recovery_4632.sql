-- Owner authorization in #4632 recovery chat: original opening sentence only for two Stories,
-- one bounded attempt for each missing scene 5-8, no retries or competing producer.
CREATE TABLE public.studio_4632_pinecrest_scene_recovery(
 scene integer PRIMARY KEY CHECK(scene BETWEEN 1 AND 8),
 script_sha256 text NOT NULL CHECK(script_sha256 ~ '^[a-f0-9]{64}$'),
 origin text NOT NULL CHECK(origin IN ('original_history','owner_authorized_missing_scene')),
 state text NOT NULL CHECK(state IN ('reserved','received')),
 receipt jsonb,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 received_at timestamptz,
 CHECK((state='reserved' AND origin='owner_authorized_missing_scene' AND receipt IS NULL AND received_at IS NULL) OR (state='received' AND receipt IS NOT NULL AND received_at IS NOT NULL)),
 CHECK(origin='original_history' OR scene BETWEEN 5 AND 8)
);
ALTER TABLE public.studio_4632_pinecrest_scene_recovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4632_pinecrest_scene_recovery FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.studio_4632_pinecrest_scene_recovery TO service_role;
CREATE TABLE public.studio_4632_pinecrest_recovery_audit(
 parent_id uuid PRIMARY KEY, previous_parent jsonb NOT NULL, previous_request jsonb NOT NULL,
 previous_outputs jsonb NOT NULL, state text NOT NULL CHECK(state IN ('upload_reserved','committed')),
 evidence jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.studio_4632_pinecrest_recovery_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4632_pinecrest_recovery_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.studio_4632_pinecrest_recovery_audit TO service_role;
-- Internal security-definer routines need narrowly scoped grants because the
-- append-only evidence ledger cannot be directly mutated by the service role.
CREATE OR REPLACE FUNCTION public.studio_4632_pinecrest_checkpoint()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' SET lock_timeout TO '2s'
AS $$
DECLARE p public.content_items%ROWTYPE; r public.production_requests%ROWTYPE; o public.platform_outputs%ROWTYPE; n integer; a jsonb; b jsonb; k text;
BEGIN
 SELECT * INTO r FROM public.production_requests WHERE id='ea7acfc7-938d-44df-8068-72a76aedb64d' FOR UPDATE;
 SELECT * INTO p FROM public.content_items WHERE id='aa0ed831-ac8b-4324-8637-ac84e958e942' FOR UPDATE;
 IF r.airtable_record_id IS DISTINCT FROM 'recAPc7latcrSRAI6' OR r.request_status IS DISTINCT FROM 'Promoted'
 OR r.promoted_content_item_id IS DISTINCT FROM p.id OR p.airtable_record_id IS DISTINCT FROM 'recVuxNADc4DJ6Zjb'
 OR p.production_request_id IS DISTINCT FROM r.id OR p.content_profile_id IS DISTINCT FROM '65e9071a-d2fd-4898-88a4-111bf8a3bfb5'::uuid
 OR r.production_job->>'job_id' IS DISTINCT FROM 'spj-9a15d468284b' OR r.production_job->>'step' IS DISTINCT FROM 'escalated'
 OR r.production_job->>'error' IS DISTINCT FROM 'voiceover_claim_or_attempt_reconciliation_required'
 OR r.production_job->'selected_photo_identity'->>'selection_revision' IS DISTINCT FROM '321a50ce-40e9-45a7-a9a0-8e37d6e1051b'
 OR r.production_job->'selected_photo_identity'->'selected_ids' IS DISTINCT FROM '["recuNkjmsQdC29g7b","recPWIwHGboTFsFIx","recfv7XLvsGF4Fxp9","recmf47aktTHA2P66","recsTQIAvfwoZd35o","recvu9dY6rIAJqF7P","recjGsA7OXhiKWBo1","recrusyMjyJ1lbjvi"]'::jsonb
 OR p.voiceover_status IS DISTINCT FROM 'Ready' OR p.content_status IS DISTINCT FROM 'Ready for Voiceover'
 OR p.extras->>'Voiceover_Normalization_Details' IS DISTINCT FROM 'tts-lease:1797390512767:e92b31d29706:adc02407705a08d9'
 OR p.extras->>'Voice_ID' IS DISTINCT FROM 'hv8WzBOrsvuSUeIQGOCM'
 OR coalesce(p.extras->>'Voiceover_URL','')<>'' OR coalesce(p.extras->>'Voiceover_Google_Drive_File_ID','')<>''
 OR coalesce(r.publish_status->>'Submitted_At','')<>'' OR r.variant_status IS DISTINCT FROM 'Ready'
 THEN RAISE EXCEPTION 'pinecrest_original_checkpoint_changed'; END IF;
 a:='[]'::jsonb;
 FOR o IN SELECT * FROM public.platform_outputs WHERE content_item_id=p.id ORDER BY output_number FOR UPDATE LOOP
  IF o.output_number NOT BETWEEN 13224 AND 13229 OR o.content_profile_id IS DISTINCT FROM p.content_profile_id
  OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS NOT NULL
  OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.scheduled_post_date IS NOT NULL
  OR o.do_not_publish IS DISTINCT FROM FALSE OR o.auto_publish_enabled IS TRUE OR coalesce(o.publish_hold_reason,'')<>''
  OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>'' OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Review Sent')
  OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(o.remotion_job_id,'')<>'' OR o.remotion_props IS NOT NULL
  OR o.selected_assets IS NOT NULL OR o.render_clip_list IS NOT NULL OR coalesce(o.thumbnail_url,'')<>'' OR o.output_filename IS NOT NULL
  OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 c WHERE c.output_id=o.id)
  OR NOT EXISTS(SELECT 1 FROM public.production_request_outputs l WHERE l.production_request_id=r.id AND l.content_item_id=p.id AND l.platform_output_id=o.id AND l.enabled AND l.platform=o.platform AND l.output_type=o.studio_output_type)
  THEN RAISE EXCEPTION 'pinecrest_output_fenced'; END IF;
  b:=o.error_messages;
  FOREACH k IN ARRAY ARRAY['Studio_Story_Voiceover_Receipt_JSON','Voiceover_URL','Final_File_ID','Studio_Preview_R2_Key','Studio_R4_Render_Claim_4403','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324','Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner','SM_Factory_Supabase_Approval_Receipt','Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID'] LOOP
   IF coalesce(b->>k,'') NOT IN ('','null') THEN RAISE EXCEPTION 'pinecrest_provider_or_hold'; END IF;
  END LOOP;
  IF coalesce(b->>'Studio_Render_Review_Hold_Active','false')='true' OR coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0') OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0') THEN RAISE EXCEPTION 'pinecrest_provider_or_hold'; END IF;
  a:=a||jsonb_build_array(to_jsonb(o));
 END LOOP;
 IF jsonb_array_length(a)<>6 OR (SELECT count(*) FROM public.production_request_outputs WHERE production_request_id=r.id AND enabled)<>6
 OR EXISTS(SELECT 1 FROM public.studio_story_narration_claims WHERE content_record_id=p.airtable_record_id)
 THEN RAISE EXCEPTION 'pinecrest_family_or_story_claim_changed'; END IF;
 RETURN jsonb_build_object('parent',to_jsonb(p),'request',to_jsonb(r),'outputs',a);
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_pinecrest_checkpoint() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_pinecrest_checkpoint() TO service_role;
CREATE OR REPLACE FUNCTION public.studio_4632_pinecrest_scene(p_scene integer,p_phase text,p_receipt jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s'
AS $$
DECLARE ck jsonb; tl jsonb; txt text; hd text; rr public.studio_4632_pinecrest_scene_recovery%ROWTYPE;
BEGIN
 IF p_scene IS NULL OR p_scene NOT BETWEEN 1 AND 8 OR p_phase IS NULL OR p_phase NOT IN ('reuse','reserve','complete') THEN RAISE EXCEPTION 'pinecrest_scene_input'; END IF;
 ck:=public.studio_4632_pinecrest_checkpoint();
 tl:=substring(ck->'request'->>'production_notes' from '\[timed-script\] ([^\n]+)')::jsonb;
 txt:=tl->'segments'->(p_scene-1)->>'voiceover_text';
 IF txt IS NULL OR tl->'segments'->(p_scene-1)->>'asset_id' IS DISTINCT FROM ck->'request'->'production_job'->'selected_photo_identity'->'selected_ids'->>(p_scene-1)
 THEN RAISE EXCEPTION 'pinecrest_scene_identity'; END IF;
 hd:=encode(sha256(convert_to(txt,'UTF8')),'hex');
 IF p_phase='reserve' THEN
  IF p_scene<5 OR p_receipt IS NOT NULL OR (SELECT count(*) FROM public.studio_4632_pinecrest_scene_recovery WHERE scene BETWEEN 1 AND 4 AND origin='original_history' AND state='received')<>4 THEN RAISE EXCEPTION 'pinecrest_reserve_fenced'; END IF;
  INSERT INTO public.studio_4632_pinecrest_scene_recovery(scene,script_sha256,origin,state)
  VALUES(p_scene,hd,'owner_authorized_missing_scene','reserved') ON CONFLICT DO NOTHING RETURNING * INTO rr;
  IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','already_claimed_never_replay'); END IF;
 ELSE
  IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'provider' IS DISTINCT FROM 'elevenlabs'
  OR p_receipt->>'requested_voice_id' IS DISTINCT FROM 'hv8WzBOrsvuSUeIQGOCM'
  OR p_receipt->>'text_sha256' IS DISTINCT FROM hd OR coalesce(p_receipt->>'audio_sha256','') !~ '^[a-f0-9]{64}$'
  OR coalesce(p_receipt->>'request_id','') !~ '^[A-Za-z0-9_-]{8,128}$' OR coalesce(p_receipt->>'history_item_id','') !~ '^[A-Za-z0-9_-]{8,128}$'
  OR EXISTS(SELECT 1 FROM public.studio_4632_pinecrest_scene_recovery x WHERE x.scene<>p_scene AND (x.receipt->>'request_id'=p_receipt->>'request_id' OR x.receipt->>'history_item_id'=p_receipt->>'history_item_id'))
  THEN RAISE EXCEPTION 'pinecrest_provider_receipt_invalid'; END IF;
  IF p_phase='reuse' THEN
   IF p_receipt->>'origin' IS DISTINCT FROM 'original_history' OR coalesce(p_receipt->>'date_unix','') !~ '^[0-9]{10}$'
   OR (p_receipt->>'date_unix')::bigint NOT BETWEEN 1797390512 AND 1797391712 THEN RAISE EXCEPTION 'pinecrest_original_receipt_window'; END IF;
   INSERT INTO public.studio_4632_pinecrest_scene_recovery(scene,script_sha256,origin,state,receipt,received_at)
   VALUES(p_scene,hd,'original_history','received',p_receipt,clock_timestamp()) ON CONFLICT DO NOTHING RETURNING * INTO rr;
  ELSE
   IF p_receipt->>'origin' IS DISTINCT FROM 'owner_authorized_missing_scene' THEN RAISE EXCEPTION 'pinecrest_new_receipt_origin'; END IF;
   UPDATE public.studio_4632_pinecrest_scene_recovery SET state='received',receipt=p_receipt,received_at=clock_timestamp()
   WHERE scene=p_scene AND state='reserved' AND script_sha256=hd RETURNING * INTO rr;
  END IF;
  IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','scene_receipt_conflict_no_replay'); END IF;
 END IF;
 RETURN jsonb_build_object('accepted',true,'scene',p_scene,'state',rr.state,'origin',rr.origin);
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_pinecrest_scene(integer,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_pinecrest_scene(integer,text,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.studio_4632_pinecrest_commit(p_phase text,p_proof jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s'
AS $$
DECLARE ck jsonb; oldtl jsonb; newtl jsonb; i integer; receipt jsonb; receipts jsonb; story jsonb; a public.studio_4632_pinecrest_recovery_audit%ROWTYPE;
 n numeric; duration numeric; story_duration numeric; header text; expected_script text;
BEGIN
 IF p_phase IS NULL OR p_phase NOT IN ('reserve_upload','commit') OR jsonb_typeof(p_proof) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'pinecrest_commit_input'; END IF;
 ck:=public.studio_4632_pinecrest_checkpoint();
 SELECT jsonb_agg(s.receipt ORDER BY s.scene) INTO receipts FROM public.studio_4632_pinecrest_scene_recovery s WHERE s.state='received';
 IF jsonb_array_length(receipts) IS DISTINCT FROM 8 THEN RAISE EXCEPTION 'pinecrest_incomplete_scene_receipts'; END IF;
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
 OR a.evidence->'provider_receipts' IS DISTINCT FROM receipts THEN RAISE EXCEPTION 'pinecrest_upload_or_checkpoint_changed'; END IF;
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
