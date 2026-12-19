-- #4891 isolated render/QA bridge candidate. No production migration.
-- The original platform output stays frozen while a separate exact journal is
-- advanced. Only the final transaction, after two independent QA receipts,
-- can change the creative package. No publisher authorization is granted.
BEGIN;
ALTER TABLE public.factory_narration_source_review_4891
 ADD COLUMN render_props_sha256 text CHECK(render_props_sha256 ~ '^[a-f0-9]{64}$');
ALTER TABLE public.factory_narration_correction_4891 DROP CONSTRAINT factory_narration_correction_4891_state_check;
ALTER TABLE public.factory_narration_correction_4891 ADD CHECK(state IN ('held_pending_narration','completed'));
CREATE TABLE public.factory_narration_render_4891 (
 revision_id uuid PRIMARY KEY REFERENCES public.factory_narration_correction_4891(revision_id),
 audio_claim_id uuid NOT NULL REFERENCES public.factory_narration_audio_4891(claim_id),
 source_sha256 text NOT NULL, render_props_sha256 text NOT NULL,
 payload jsonb NOT NULL, media_contract jsonb NOT NULL, state text NOT NULL CHECK(state IN ('bound','attached','artifact_reserved','awaiting_qa','technical_verified','creative_verified','completed')),
 binding jsonb, reservation jsonb, artifact jsonb, technical_qa jsonb, creative_qa jsonb,
 job_id text UNIQUE, drive_id text UNIQUE, preview_key text UNIQUE, updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.factory_narration_render_4891 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.factory_narration_render_4891 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.factory_narration_render_4891 TO service_role;
CREATE POLICY narration_render_read_4891 ON public.factory_narration_render_4891 FOR SELECT TO service_role USING(true);

CREATE FUNCTION public.studio_4891_props_digest(p_props jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT encode(sha256(convert_to(p_props::text,'UTF8')),'hex')
$$;

-- Protected exact group admission: the Runner supplies only the reviewed
-- deployment-pinned IDs and CAS stamps. Intent is taken from trusted receipts,
-- never from an HTTP request. All rows stage in the same transaction or none.
CREATE FUNCTION public.studio_4891_stage_exact_group(p_members jsonb,p_actor text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE x jsonb; o public.platform_outputs%ROWTYPE; q public.factory_narration_source_review_4891%ROWTYPE;
 r public.factory_narration_correction_4891%ROWTYPE; res jsonb; done jsonb:='[]'; stamp timestamptz; rev uuid;
BEGIN
 IF jsonb_typeof(p_members) IS DISTINCT FROM 'array' OR jsonb_array_length(p_members) NOT BETWEEN 1 AND 4
 OR octet_length(p_members::text)>5000 OR coalesce(p_actor,'')<>'protected-runner:4891'
 OR (SELECT count(DISTINCT v->>'record_id') FROM jsonb_array_elements(p_members) v)<>jsonb_array_length(p_members)
 OR (SELECT count(DISTINCT v->>'revision_id') FROM jsonb_array_elements(p_members) v)<>jsonb_array_length(p_members)
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_exact_group'); END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_members) ORDER BY value->>'record_id' LOOP
  IF jsonb_typeof(x) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(x))<>4
  OR coalesce(x->>'record_id','') !~ '^rec[A-Za-z0-9]{14}$'
  OR coalesce(x->>'revision_id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
  OR coalesce(x->>'expected_updated_at','')='' OR jsonb_typeof(x->'intent') IS DISTINCT FROM 'object'
  THEN RAISE EXCEPTION 'invalid exact group member'; END IF;
  rev:=(x->>'revision_id')::uuid; stamp:=(x->>'expected_updated_at')::timestamptz;
  SELECT * INTO o FROM public.platform_outputs WHERE airtable_record_id=x->>'record_id' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'exact output absent'; END IF;
  SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE revision_id=rev;
  IF FOUND THEN
   IF r.output_id IS DISTINCT FROM o.id OR r.actor IS DISTINCT FROM p_actor OR r.expected_updated_at IS DISTINCT FROM stamp OR r.intent IS DISTINCT FROM x->'intent'
   OR public.studio_4891_review_narration_receipt(rev)->>'verified' IS DISTINCT FROM 'true'
   THEN RAISE EXCEPTION 'staged group replay conflict'; END IF;
  ELSE
   SELECT * INTO q FROM public.factory_narration_source_review_4891 WHERE output_id=o.id
   AND profile_id=o.content_profile_id AND content_item_id=o.content_item_id AND intent=x->'intent'
   AND source_sha256=public.studio_4891_source_digest(o.id) AND render_props_sha256=public.studio_4891_props_digest(o.remotion_props);
   IF NOT FOUND OR o.updated_at IS DISTINCT FROM stamp OR (SELECT count(*) FROM public.factory_narration_source_review_4891
    WHERE output_id=o.id AND intent=x->'intent' AND source_sha256=q.source_sha256 AND render_props_sha256=q.render_props_sha256)<>1
   THEN RAISE EXCEPTION 'protected source review missing or stale'; END IF;
   res:=public.studio_4891_stage_review_narration(rev,o.airtable_record_id,o.output_number,o.content_profile_id,o.content_item_id,stamp,p_actor,q.intent,
    jsonb_build_object('outcome','confirmed_no_external_post','source','canonical_never_dispatched','output_record_id',o.airtable_record_id,'observed_updated_at',stamp));
   IF res->>'accepted' IS DISTINCT FROM 'true' OR public.studio_4891_review_narration_receipt(rev)->>'verified' IS DISTINCT FROM 'true'
   THEN RAISE EXCEPTION 'protected group admission refused'; END IF;
  END IF;
  done:=done||jsonb_build_array(jsonb_build_object('record_id',o.airtable_record_id,'revision_id',rev));
 END LOOP;
 RETURN jsonb_build_object('accepted',true,'members',done,'publishing_authorized',false);
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_stage_exact_group(jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_stage_exact_group(jsonb,text) TO service_role;

-- No source URL, script, filename or rendering payload is accepted from a caller.
-- Canonical original props are cloned; only voiceover, text, duration metadata
-- and the unique revision-specific filename are changed. No parent is rebuilt.
CREATE FUNCTION public.studio_4891_bind_render(p_revision uuid,p_claim uuid,p_record text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE r public.factory_narration_correction_4891%ROWTYPE; o public.platform_outputs%ROWTYPE;
 l public.factory_narration_render_4891%ROWTYPE; a public.factory_narration_audio_4891%ROWTYPE;
 q public.factory_narration_source_review_4891%ROWTYPE; d text; p jsonb; vo text; seconds numeric; frames int; fps int;
BEGIN
 SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE revision_id=p_revision;
 IF NOT FOUND OR r.output_record_id IS DISTINCT FROM p_record THEN RETURN jsonb_build_object('accepted',false,'reason','revision_missing'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=r.output_id FOR UPDATE;
 IF NOT FOUND OR public.studio_4891_review_narration_receipt(p_revision)->>'verified' IS DISTINCT FROM 'true'
 THEN RETURN jsonb_build_object('accepted',false,'reason','staged_output_changed'); END IF;
 SELECT * INTO l FROM public.factory_narration_render_4891 WHERE revision_id=p_revision;
 IF FOUND THEN
  IF l.audio_claim_id IS DISTINCT FROM p_claim OR l.source_sha256 IS DISTINCT FROM public.studio_4891_source_digest(o.id)
  OR l.render_props_sha256 IS DISTINCT FROM public.studio_4891_props_digest(o.remotion_props)
  THEN RETURN jsonb_build_object('accepted',false,'reason','binding_conflict'); END IF;
  RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'state',l.state,'payload',CASE WHEN l.state='bound' THEN l.payload ELSE NULL END);
 END IF;
 SELECT * INTO a FROM public.factory_narration_audio_4891 WHERE claim_id=p_claim;
 IF NOT FOUND OR a.state<>'committed' OR public.studio_4891_audio_receipt(p_claim,ARRAY[p_revision])->>'verified' IS DISTINCT FROM 'true'
 THEN RETURN jsonb_build_object('accepted',false,'reason','committed_audio_unverified'); END IF;
 SELECT q1.* INTO q FROM public.factory_narration_audio_member_4891 m
 JOIN public.factory_narration_source_review_4891 q1 ON q1.review_receipt_id=m.review_receipt_id
 WHERE m.revision_id=p_revision AND m.claim_id=p_claim;
 d:=public.studio_4891_props_digest(o.remotion_props); p:=o.remotion_props;
 IF NOT FOUND OR q.render_props_sha256 IS DISTINCT FROM d OR jsonb_typeof(p) IS DISTINCT FROM 'object'
 OR p->>'compositionId' IS DISTINCT FROM 'ChicagoShiningPhotoSequence'
 OR o.studio_effective_background_music_mode NOT IN ('Yes','No')
 OR o.studio_effective_background_music_mode IS NULL
 OR (o.studio_effective_background_music_mode='Yes' AND (coalesce(p->'music'->>'url','')='' OR
     coalesce(p->'music'->>'volume','') !~ '^[0-9]+([.][0-9]+)?$' OR (p->'music'->>'volume')::numeric<=0))
 OR p->>'filename' IS DISTINCT FROM o.output_filename OR coalesce(o.output_filename,'') !~ '^studio-[A-Za-z0-9_-]+[.]mp4$'
 OR jsonb_typeof(p->'clips') IS DISTINCT FROM 'array' OR p->'clips' IS DISTINCT FROM o.render_clip_list
 OR jsonb_array_length(p->'clips') NOT BETWEEN 1 AND 40
 OR p->>'expectedClipCount' IS DISTINCT FROM jsonb_array_length(p->'clips')::text
 OR p->>'width' IS DISTINCT FROM '1080' OR p->>'height' IS DISTINCT FROM '1920'
 OR p->'durationIsExplicit' IS DISTINCT FROM 'true'::jsonb
 OR p->'spokenCaptionsEnabled' IS DISTINCT FROM 'false'::jsonb
 OR p->'sceneVoiceoverAuthority'='true'::jsonb OR p ? 'studio_selected_photo_admission_v1' OR p ? 'selected_photo_render_identity'
 OR jsonb_typeof(p->'voiceover') IS DISTINCT FROM 'object' OR coalesce(p->'voiceover'->>'url','')=''
 OR coalesce(p->'voiceover'->>'volume','') !~ '^[0-9]+([.][0-9]+)?$'
 OR (p->'voiceover'->>'volume')::numeric NOT BETWEEN 0.01 AND 1.25
 OR coalesce(p->>'durationInFrames','') !~ '^[0-9]+$' OR coalesce(p->>'fps','') !~ '^[0-9]+$'
 THEN RETURN jsonb_build_object('accepted',false,'reason','reviewed_render_props_unverified'); END IF;
 frames:=(p->>'durationInFrames')::int; fps:=(p->>'fps')::int;
 seconds:=(a.upload_receipt->>'duration_seconds')::numeric;
 IF frames NOT BETWEEN 1 AND 10800 OR fps NOT BETWEEN 24 AND 60 OR o.render_total_frames IS DISTINCT FROM frames
 OR seconds NOT BETWEEN 1 AND q.max_audio_seconds OR seconds>frames::numeric/fps
 OR coalesce(a.committed_receipt->>'file_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
 THEN RETURN jsonb_build_object('accepted',false,'reason','render_timing_mismatch'); END IF;
 vo:='https://drive.google.com/uc?export=download&id='||(a.committed_receipt->>'file_id');
 p:=jsonb_set(p,'{voiceover,url}',to_jsonb(vo));
 p:=p||jsonb_build_object('filename',left(regexp_replace(o.output_filename,'[.]mp4$',''),120)||'-narration-'||p_revision||'.mp4',
 'voiceoverUrl',vo,'voiceoverText',r.intent->>'narration','voiceoverDurationSeconds',seconds);
 IF p ? 'voiceoverEndFrame' THEN p:=jsonb_set(p,'{voiceoverEndFrame}',to_jsonb(ceil(seconds*fps)::int)); END IF;
 INSERT INTO public.factory_narration_render_4891(revision_id,audio_claim_id,source_sha256,render_props_sha256,payload,media_contract,state)
 VALUES(p_revision,p_claim,q.source_sha256,d,p,jsonb_build_object('frames',frames,'fps',fps,'seconds',frames::numeric/fps,
 'story',coalesce(o.studio_output_type='Story' OR o.format='Story',false),'width',1080,'height',1920,
 'required_audio',jsonb_build_object('voiceover',true,'music',o.studio_effective_background_music_mode='Yes'),
 'input_source_hashes',jsonb_build_object('voiceover',encode(sha256(convert_to(vo,'UTF8')),'hex'))||
 CASE WHEN o.studio_effective_background_music_mode='Yes' THEN jsonb_build_object('music',encode(sha256(convert_to(p->'music'->>'url','UTF8')),'hex')) ELSE '{}'::jsonb END),'bound');
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'state','bound','payload',p);
END $$;

-- Compact exact status. The full immutable payload crosses the boundary only
-- on the bind/launch attempt where the actual renderer needs it.
CREATE FUNCTION public.studio_4891_render_receipt(p_revision uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' STABLE AS $$
 SELECT jsonb_build_object('revision_id',l.revision_id,'output_record_id',r.output_record_id,'output_number',r.output_number,
 'state',l.state,'audio_claim_id',l.audio_claim_id,'binding',l.binding,'reservation',l.reservation,'artifact',l.artifact,
 'technical_qa',l.technical_qa,'creative_qa',l.creative_qa,'frames',l.payload->'durationInFrames','fps',l.payload->'fps',
 'filename',l.payload->>'filename','media_contract',l.media_contract,'intent',r.intent,'publishing_authorized',false,'verified',
 CASE WHEN l.state='completed' THEN r.state='completed' AND o.do_not_publish
 AND o.output_status='Ready for Review' AND o.review_status='Review Sent'
 AND o.publish_status='Not Ready' AND o.auto_publish_enabled IS FALSE AND o.publish_retry_eligible IS FALSE AND o.remotion_job_id=l.job_id
 AND o.publish_hold_source IS NOT DISTINCT FROM r.original_hold->>'source' AND o.publish_hold_reason IS NOT DISTINCT FROM r.original_hold->>'reason'
 AND o.thumbnail_url IS NOT DISTINCT FROM r.original_artifact->>'thumbnail' AND o.publish_asset_url IS NULL
 AND o.scheduled_post_date IS NULL AND o.studio_scheduled_at IS NULL AND o.youtube_scheduled_publish_at IS NULL
 AND o.published_at IS NULL AND coalesce(o.platform_post_url,'')=''
 AND o.output_caption=r.intent->>'caption' AND o.output_hashtags=r.intent->>'hashtags'
 AND o.final_file_url='https://drive.google.com/file/d/'||l.drive_id||'/view'
 AND o.studio_preview_url='https://media.chicagoshining.com/'||(l.artifact->'r2'->>'key')
 AND o.remotion_props=l.payload
 ELSE public.studio_4891_review_narration_receipt(l.revision_id)->>'verified'='true'
 AND l.source_sha256=public.studio_4891_source_digest(o.id)
 AND l.render_props_sha256=public.studio_4891_props_digest(o.remotion_props) END)
 FROM public.factory_narration_render_4891 l JOIN public.factory_narration_correction_4891 r USING(revision_id)
 JOIN public.platform_outputs o ON o.id=r.output_id WHERE l.revision_id=p_revision
$$;

CREATE FUNCTION public.studio_4891_advance_render(p_revision uuid,p_phase text,p_evidence jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE l public.factory_narration_render_4891%ROWTYPE; r public.factory_narration_correction_4891%ROWTYPE;
 o public.platform_outputs%ROWTYPE; old jsonb; expected text; job text; file text; k text; terminal jsonb; a jsonb; proof jsonb;
BEGIN
 IF coalesce(p_phase,'') NOT IN ('attached','artifact_reserved','awaiting_qa','technical_verified','creative_verified')
 OR jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' OR octet_length(p_evidence::text)>12000
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_phase_or_evidence'); END IF;
 SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE revision_id=p_revision;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','revision_missing'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=r.output_id FOR UPDATE;
 SELECT * INTO l FROM public.factory_narration_render_4891 WHERE revision_id=p_revision FOR UPDATE;
 IF NOT FOUND OR public.studio_4891_render_receipt(p_revision)->>'verified' IS DISTINCT FROM 'true'
 THEN RETURN jsonb_build_object('accepted',false,'reason','current_output_unverified'); END IF;
 old:=CASE p_phase WHEN 'attached' THEN l.binding WHEN 'artifact_reserved' THEN l.reservation WHEN 'awaiting_qa' THEN l.artifact
 WHEN 'technical_verified' THEN l.technical_qa ELSE l.creative_qa END;
 IF old IS NOT NULL THEN RETURN jsonb_build_object('accepted',old=p_evidence,'state',l.state,'replayed',old=p_evidence); END IF;
 expected:=CASE p_phase WHEN 'attached' THEN 'bound' WHEN 'artifact_reserved' THEN 'attached' WHEN 'awaiting_qa' THEN 'artifact_reserved'
 WHEN 'technical_verified' THEN 'awaiting_qa' ELSE 'technical_verified' END;
 IF l.state<>expected THEN RETURN jsonb_build_object('accepted',false,'reason','phase_conflict'); END IF;
 IF p_phase='attached' THEN
  job:=p_evidence->>'job_id'; file:=p_evidence->>'filename';
  IF (SELECT count(*) FROM jsonb_object_keys(p_evidence))<>5 OR p_evidence->>'claim_id' IS DISTINCT FROM p_revision::text
  OR coalesce(job,'') !~ '^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$' OR job=o.remotion_job_id
  OR p_evidence->>'status_url' IS DISTINCT FROM 'http://127.0.0.1:3333/status/'||job
  OR coalesce(file,'') !~ ('^managed-v1-'||job||'-[a-f0-9]{32}[.]mp4$')
  OR p_evidence->>'render_url' IS DISTINCT FROM 'http://127.0.0.1:3333/out/'||file
  THEN RETURN jsonb_build_object('accepted',false,'reason','renderer_binding_invalid'); END IF;
  UPDATE public.factory_narration_render_4891 SET binding=p_evidence,job_id=job,preview_key='studio/previews/'||r.output_record_id||'/jobs/'||job||'.mp4',state=p_phase,updated_at=clock_timestamp() WHERE revision_id=p_revision;
 ELSIF p_phase='artifact_reserved' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_evidence))<>5 OR p_evidence->>'filename' IS DISTINCT FROM l.payload->>'filename'
  OR coalesce(p_evidence->>'drive_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
  OR coalesce(p_evidence->>'folder_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
  OR coalesce(p_evidence->>'sha256','') !~ '^[a-f0-9]{64}$'
  OR coalesce(p_evidence->>'size_bytes','') !~ '^[0-9]{1,9}$' OR (p_evidence->>'size_bytes')::int NOT BETWEEN 1001 AND 33554432
  THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_reservation_invalid'); END IF;
  UPDATE public.factory_narration_render_4891 SET reservation=p_evidence,drive_id=p_evidence->>'drive_id',state=p_phase,updated_at=clock_timestamp() WHERE revision_id=p_revision;
 ELSIF p_phase='awaiting_qa' THEN
  terminal:=p_evidence->'terminal'; proof:=p_evidence->'r2'; a:=terminal->'artifact'; k:=l.preview_key;
  IF (SELECT count(*) FROM jsonb_object_keys(p_evidence))<>5 OR p_evidence->>'drive_id' IS DISTINCT FROM l.drive_id
  OR p_evidence->'drive_verified' IS DISTINCT FROM 'true'::jsonb
  OR terminal->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1' OR terminal->'ok' IS DISTINCT FROM 'true'::jsonb
  OR terminal->>'status' IS DISTINCT FROM 'completed' OR terminal->>'claim_id' IS DISTINCT FROM p_revision::text
  OR terminal->>'job_id' IS DISTINCT FROM l.job_id OR terminal->>'filename' IS DISTINCT FROM l.binding->>'filename'
  OR a->>'sha256' IS DISTINCT FROM l.reservation->>'sha256' OR a->'size_bytes' IS DISTINCT FROM l.reservation->'size_bytes'
  OR proof->>'schema' IS DISTINCT FROM 'studio.r2-render-preview.1' OR proof->>'key' IS DISTINCT FROM k
  OR proof->>'sha256' IS DISTINCT FROM l.reservation->>'sha256' OR proof->'size_bytes' IS DISTINCT FROM l.reservation->'size_bytes'
  OR p_evidence->'media_proof'->'contract' IS DISTINCT FROM l.media_contract
  OR p_evidence->'media_proof'->>'sha256' IS DISTINCT FROM l.reservation->>'sha256'
  OR p_evidence->'media_proof'->>'job_id' IS DISTINCT FROM l.job_id
  OR p_evidence->'media_proof'->'size_bytes' IS DISTINCT FROM l.reservation->'size_bytes'
  OR p_evidence->'media_proof'->>'version' IS DISTINCT FROM '1'
  OR p_evidence->'media_proof'->'encoded'->>'audio_streams' IS DISTINCT FROM '1'
  OR p_evidence->'media_proof'->'encoded'->>'width' IS DISTINCT FROM '1080'
  OR p_evidence->'media_proof'->'encoded'->>'height' IS DISTINCT FROM '1920'
  OR jsonb_typeof(p_evidence->'media_proof'->'encoded'->'duration_seconds') IS DISTINCT FROM 'number'
  OR abs((p_evidence->'media_proof'->'encoded'->>'duration_seconds')::numeric-(l.media_contract->>'seconds')::numeric)>.04
  OR jsonb_typeof(p_evidence->'media_proof'->'encoded'->'peak_db') IS DISTINCT FROM 'number'
  OR jsonb_typeof(p_evidence->'media_proof'->'encoded'->'mean_db') IS DISTINCT FROM 'number'
  OR (p_evidence->'media_proof'->'encoded'->>'peak_db')::numeric<=-35
  OR (p_evidence->'media_proof'->'encoded'->>'mean_db')::numeric<=-50
  THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_proof_invalid'); END IF;
  UPDATE public.factory_narration_render_4891 SET artifact=p_evidence,state=p_phase,updated_at=clock_timestamp() WHERE revision_id=p_revision;
 ELSE
  IF p_evidence->>'actor' IS DISTINCT FROM 'service:studio-quality-agent'
  OR coalesce(p_evidence->>'github_run_id','') !~ '^[0-9]{1,20}$' OR coalesce(p_evidence->>'github_sha','') !~ '^[a-f0-9]{40}$'
  OR p_evidence->>'revision_id' IS DISTINCT FROM p_revision::text OR p_evidence->>'job_id' IS DISTINCT FROM l.job_id
  OR p_evidence->>'sha256' IS DISTINCT FROM l.reservation->>'sha256' OR p_evidence->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
  THEN RETURN jsonb_build_object('accepted',false,'reason','qa_identity_invalid'); END IF;
  IF p_phase='technical_verified' THEN
   IF p_evidence->'decode_ok' IS DISTINCT FROM 'true'::jsonb OR p_evidence->>'audio_streams' IS DISTINCT FROM '1'
   OR p_evidence->>'width' IS DISTINCT FROM '1080' OR p_evidence->>'height' IS DISTINCT FROM '1920'
   OR p_evidence->'size_bytes' IS DISTINCT FROM l.reservation->'size_bytes'
   OR jsonb_typeof(p_evidence->'duration_seconds') IS DISTINCT FROM 'number'
   OR jsonb_typeof(p_evidence->'integrated_lufs') IS DISTINCT FROM 'number' OR jsonb_typeof(p_evidence->'true_peak_db') IS DISTINCT FROM 'number'
   OR abs((p_evidence->>'duration_seconds')::numeric-(l.payload->>'durationInFrames')::numeric/(l.payload->>'fps')::numeric)>.08
   OR (p_evidence->>'integrated_lufs')::numeric NOT BETWEEN -24 AND 0 OR (p_evidence->>'true_peak_db')::numeric NOT BETWEEN -100 AND 0
   THEN RETURN jsonb_build_object('accepted',false,'reason','technical_qa_invalid'); END IF;
   UPDATE public.factory_narration_render_4891 SET technical_qa=p_evidence,state=p_phase,updated_at=clock_timestamp() WHERE revision_id=p_revision;
  ELSE
   IF p_evidence->>'technical_run_id' IS DISTINCT FROM l.technical_qa->>'github_run_id'
   OR p_evidence->>'github_run_id'=l.technical_qa->>'github_run_id'
   OR p_evidence->>'assessment_method' IS DISTINCT FROM 'reviewed_actual_audio_visual_and_copy_inspection'
   OR p_evidence->'intent_sha256' IS DISTINCT FROM jsonb_build_object('caption',encode(sha256(convert_to(r.intent->>'caption','UTF8')),'hex'),
   'hashtags',encode(sha256(convert_to(r.intent->>'hashtags','UTF8')),'hex'),'narration',encode(sha256(convert_to(r.intent->>'narration','UTF8')),'hex'))
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['audio_verified','visual_verified','source_order_verified','watermark_verified','caption_verified','location_verified']) k1
      WHERE p_evidence->k1 IS DISTINCT FROM 'true'::jsonb)
   OR coalesce(length(btrim(p_evidence->>'audio_notes')),0) NOT BETWEEN 20 AND 1500
   OR coalesce(length(btrim(p_evidence->>'visual_notes')),0) NOT BETWEEN 20 AND 1500
   OR coalesce(length(btrim(p_evidence->>'caption_notes')),0) NOT BETWEEN 20 AND 1500
   OR p_evidence->>'evidence_reference' IS DISTINCT FROM 'https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/'||(l.technical_qa->>'github_run_id')
   THEN RETURN jsonb_build_object('accepted',false,'reason','independent_creative_qa_invalid'); END IF;
   UPDATE public.factory_narration_render_4891 SET creative_qa=p_evidence,state=p_phase,updated_at=clock_timestamp() WHERE revision_id=p_revision;
  END IF;
 END IF;
 RETURN jsonb_build_object('accepted',true,'revision_id',p_revision,'state',p_phase,'replayed',false,'receipt',p_evidence);
END $$;

-- Build the exact final error/transport metadata. Preserve all unrelated keys
-- and retain the original artifact and hold in the immutable admission ledger.
CREATE FUNCTION public.studio_4891_final_bag(p_old jsonb,p_revision uuid,p_binding jsonb,p_reservation jsonb,p_artifact jsonb,p_payload jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(p_old,'{}'::jsonb)||jsonb_build_object(
 'Studio_Narration_Correction_4891',jsonb_build_object('revision_id',p_revision,'state','completed','publishing_authorized',false),
 'Voiceover_URL',p_payload->>'voiceoverUrl','Voiceover_Script',p_payload->>'voiceoverText','Final_File_ID',p_reservation->>'drive_id','Remotion_Status_URL',p_binding->>'status_url','Render_Server_URL',p_binding->>'render_url',
 'Studio_Preview_R2_Key',p_artifact->'r2'->>'key','Studio_Media_Contract_Receipt_JSON',(p_artifact->'media_proof')||jsonb_build_object(
 'version',1,'job_id',p_binding->>'job_id','drive_file_id',p_reservation->>'drive_id',
 'preview_url','https://media.chicagoshining.com/'||(p_artifact->'r2'->>'key'),'sha256',p_reservation->>'sha256','size_bytes',p_reservation->'size_bytes',
 'renderer_terminal_proof',p_artifact->'terminal','r2_preview_proof',p_artifact->'r2'))
$$;

-- Replace the stage-only fence: while staged, all changes are denied except
-- an exact final swap authorized by the immutable completed journal.
CREATE OR REPLACE FUNCTION public.studio_4891_guard_staged_narration() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE l public.factory_narration_render_4891%ROWTYPE; r public.factory_narration_correction_4891%ROWTYPE;
 allowed constant text[]:=ARRAY['output_status','review_status','output_caption','output_hashtags','final_file_url','studio_preview_url',
 'publish_asset_url','remotion_job_id','remotion_props','output_filename','error_messages','updated_at'];
BEGIN
 IF OLD.error_messages->'Studio_Narration_Correction_4891'->>'state' IS DISTINCT FROM 'held_pending_narration' THEN RETURN NEW; END IF;
 IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
 SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE output_id=OLD.id;
 SELECT * INTO l FROM public.factory_narration_render_4891 WHERE revision_id=r.revision_id;
 IF NOT FOUND OR l.state<>'completed' OR l.technical_qa IS NULL OR l.creative_qa IS NULL
 OR to_jsonb(NEW)-allowed IS DISTINCT FROM to_jsonb(OLD)-allowed
 OR NEW.output_status IS DISTINCT FROM 'Ready for Review' OR NEW.review_status IS DISTINCT FROM 'Review Sent'
 OR NEW.output_caption IS DISTINCT FROM r.intent->>'caption' OR NEW.output_hashtags IS DISTINCT FROM r.intent->>'hashtags'
 OR NEW.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||l.drive_id||'/view'
 OR NEW.studio_preview_url IS DISTINCT FROM 'https://media.chicagoshining.com/'||(l.artifact->'r2'->>'key')
 OR NEW.publish_asset_url IS NOT NULL OR NEW.remotion_job_id IS DISTINCT FROM l.job_id OR NEW.remotion_props IS DISTINCT FROM l.payload
 OR NEW.output_filename IS DISTINCT FROM l.payload->>'filename'
 OR NEW.error_messages IS DISTINCT FROM public.studio_4891_final_bag(OLD.error_messages,r.revision_id,l.binding,l.reservation,l.artifact,l.payload)
 THEN RAISE EXCEPTION '4891 pending narration correction owns selected output' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION public.studio_4891_complete_render(p_revision uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE l public.factory_narration_render_4891%ROWTYPE; r public.factory_narration_correction_4891%ROWTYPE; o public.platform_outputs%ROWTYPE;
BEGIN
 SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE revision_id=p_revision;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','revision_missing'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=r.output_id FOR UPDATE;
 SELECT * INTO l FROM public.factory_narration_render_4891 WHERE revision_id=p_revision FOR UPDATE;
 IF NOT FOUND OR public.studio_4891_render_receipt(p_revision)->>'verified' IS DISTINCT FROM 'true'
 THEN RETURN jsonb_build_object('accepted',false,'reason','current_output_unverified'); END IF;
 IF l.state='completed' THEN RETURN jsonb_build_object('accepted',true,'state','completed','replayed',true,'publishing_authorized',false); END IF;
 IF l.state<>'creative_verified' OR l.technical_qa IS NULL OR l.creative_qa IS NULL
 THEN RETURN jsonb_build_object('accepted',false,'reason','independent_qa_incomplete'); END IF;
 UPDATE public.factory_narration_render_4891 SET state='completed',updated_at=clock_timestamp() WHERE revision_id=p_revision;
 UPDATE public.platform_outputs SET output_status='Ready for Review',review_status='Review Sent',output_caption=r.intent->>'caption',
 output_hashtags=r.intent->>'hashtags',final_file_url='https://drive.google.com/file/d/'||l.drive_id||'/view',
 studio_preview_url='https://media.chicagoshining.com/'||(l.artifact->'r2'->>'key'),publish_asset_url=NULL,
 remotion_job_id=l.job_id,remotion_props=l.payload,output_filename=l.payload->>'filename',
 error_messages=public.studio_4891_final_bag(o.error_messages,r.revision_id,l.binding,l.reservation,l.artifact,l.payload),updated_at=clock_timestamp()
 WHERE id=o.id;
 UPDATE public.factory_narration_correction_4891 SET state='completed' WHERE revision_id=p_revision;
 IF public.studio_4891_render_receipt(p_revision)->>'verified' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION '4891 final readback failed'; END IF;
 RETURN jsonb_build_object('accepted',true,'state','completed','replayed',false,'publishing_authorized',false);
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_props_digest(jsonb),public.studio_4891_bind_render(uuid,uuid,text),
 public.studio_4891_render_receipt(uuid),public.studio_4891_advance_render(uuid,text,jsonb),
 public.studio_4891_final_bag(jsonb,uuid,jsonb,jsonb,jsonb,jsonb),public.studio_4891_complete_render(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_props_digest(jsonb),public.studio_4891_bind_render(uuid,uuid,text),
 public.studio_4891_render_receipt(uuid),public.studio_4891_advance_render(uuid,text,jsonb),
 public.studio_4891_final_bag(jsonb,uuid,jsonb,jsonb,jsonb,jsonb),public.studio_4891_complete_render(uuid) TO service_role;
COMMIT;
