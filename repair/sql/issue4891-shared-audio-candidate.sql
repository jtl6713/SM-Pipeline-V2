-- #4891 candidate only. Depends on the review-admission candidate; no deploy
-- marker. Exact cohort, one permanent paid attempt per canonical audio identity.
BEGIN;
CREATE TABLE public.factory_narration_audio_4891 (
 claim_id uuid PRIMARY KEY,
 content_item_id uuid NOT NULL, profile_id uuid NOT NULL, market_name text NOT NULL,
 voice_id text NOT NULL, script_sha256 text NOT NULL,
 policy text NOT NULL CHECK(policy='eleven_multilingual_v2/mp3_44100_128/speed1/-16lufs/-1.5dbtp/lra7/v1'),
 state text NOT NULL CHECK(state IN ('provider_reserved','provider_received','upload_reserved','committed')),
 provider_receipt jsonb, upload_receipt jsonb, committed_receipt jsonb,
 provider_request_id text UNIQUE, provider_history_id text UNIQUE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(content_item_id,profile_id,voice_id,script_sha256,policy)
);
CREATE UNIQUE INDEX factory_narration_audio_drive_4891 ON public.factory_narration_audio_4891((upload_receipt->>'file_id')) WHERE upload_receipt IS NOT NULL;
CREATE TABLE public.factory_narration_audio_member_4891 (
 revision_id uuid PRIMARY KEY REFERENCES public.factory_narration_correction_4891(revision_id),
 claim_id uuid NOT NULL REFERENCES public.factory_narration_audio_4891(claim_id),
 source_sha256 text NOT NULL, review_receipt_id text NOT NULL
);
CREATE INDEX factory_narration_audio_members_4891 ON public.factory_narration_audio_member_4891(claim_id);
ALTER TABLE public.factory_narration_audio_4891 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_narration_audio_member_4891 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.factory_narration_audio_4891,public.factory_narration_audio_member_4891 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.factory_narration_audio_4891 TO service_role;
GRANT SELECT,INSERT ON public.factory_narration_audio_member_4891 TO service_role;
CREATE POLICY narration_audio_service_4891 ON public.factory_narration_audio_4891 FOR ALL TO service_role USING(true) WITH CHECK(true);
CREATE POLICY narration_audio_member_service_4891 ON public.factory_narration_audio_member_4891 FOR ALL TO service_role USING(true) WITH CHECK(true);

-- Computed server-side only; no render package transfer. A trusted independent
-- source reviewer must inspect actual owned media, location and branding before
-- returning this exact fingerprint. Hash equality alone is NOT creative QA.
CREATE FUNCTION public.studio_4891_source_digest(p_output uuid)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' STABLE AS $$
 SELECT encode(sha256(convert_to(jsonb_build_object(
 'output',o.id,'selected',o.selected_assets,'clips',o.render_clip_list,
 'manifest',o.creative_render_manifest,'revision',o.asset_set_revision,
 'job',o.remotion_job_id,'final',o.final_file_url,'preview',o.studio_preview_url,
 'thumbnail',o.thumbnail_url)::text,'UTF8')),'hex')
 FROM public.platform_outputs o WHERE o.id=p_output
 AND jsonb_typeof(o.selected_assets) IN ('object','array')
 AND jsonb_typeof(o.render_clip_list)='array'
 AND jsonb_array_length(o.render_clip_list)>0
$$;

-- Independent evidence is installed only by the protected release authority.
-- Service role is read-only: callers cannot self-certify source reviews.
-- This candidate contains no production receipt writer or evidence seed.
CREATE TABLE public.factory_narration_source_review_4891 (
 review_receipt_id text PRIMARY KEY CHECK(review_receipt_id ~ '^[A-Za-z0-9_-]{8,128}$'),
 output_id uuid NOT NULL REFERENCES public.platform_outputs(id),
 source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[a-f0-9]{64}$'),
 profile_id uuid NOT NULL, content_item_id uuid NOT NULL, market_name text NOT NULL,
 intent jsonb NOT NULL CHECK(jsonb_typeof(intent)='object'),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[a-f0-9]{64}$'),
 max_audio_seconds numeric NOT NULL CHECK(max_audio_seconds BETWEEN 1 AND 120),
 reviewed_by text NOT NULL CHECK(length(btrim(reviewed_by)) BETWEEN 1 AND 300),
 reviewed_at timestamptz NOT NULL
);
CREATE INDEX factory_narration_source_review_output_4891 ON public.factory_narration_source_review_4891(output_id);
ALTER TABLE public.factory_narration_source_review_4891 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.factory_narration_source_review_4891 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.factory_narration_source_review_4891 TO service_role;
CREATE POLICY narration_source_review_read_4891 ON public.factory_narration_source_review_4891 FOR SELECT TO service_role USING(true);

-- Compact exact batch: the protected Runner obtains evidence from the durable
-- table, never a caller-supplied callback or an unbounded discovery query.
CREATE FUNCTION public.studio_4891_source_proofs(p_revisions uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' STABLE AS $$
DECLARE proofs jsonb; n int; distinct_n int;
BEGIN
 IF coalesce(cardinality(p_revisions),0) NOT BETWEEN 1 AND 9
 OR cardinality(p_revisions)<>(SELECT count(DISTINCT x) FROM unnest(p_revisions) x)
 THEN RETURN NULL; END IF;
 SELECT count(*),count(DISTINCT r.revision_id),jsonb_agg(jsonb_build_object(
  'revision_id',r.revision_id,'source_sha256',q.source_sha256,'review_receipt_id',q.review_receipt_id,
  'market',q.market_name,'location_verified',true,'branding_verified',true,'rights_verified',true) ORDER BY r.revision_id)
 INTO n,distinct_n,proofs
 FROM unnest(p_revisions) requested(revision_id)
 JOIN public.factory_narration_correction_4891 r ON r.revision_id=requested.revision_id
 JOIN public.factory_narration_source_review_4891 q ON q.output_id=r.output_id
  AND q.profile_id=r.profile_id AND q.content_item_id=r.content_item_id AND q.intent=r.intent
 WHERE q.source_sha256=public.studio_4891_source_digest(r.output_id)
 AND r.state='held_pending_narration';
 IF n<>cardinality(p_revisions) OR distinct_n<>n THEN RETURN NULL; END IF;
 RETURN proofs;
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_source_proofs(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_source_proofs(uuid[]) TO service_role;

-- No rows are selected by status, market, or script. Only supplied revision
-- UUIDs (1..9); immutable unique identity arbitrates concurrent reservations.
CREATE FUNCTION public.studio_4891_reserve_audio(p_claim uuid,p_revisions uuid[],p_voice text,p_script_sha256 text,p_proofs jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE a public.factory_narration_audio_4891%ROWTYPE; r public.factory_narration_correction_4891%ROWTYPE;
 m public.factory_narration_audio_member_4891%ROWTYPE;
 v uuid; content uuid; profile uuid; market text; voice text; proof jsonb; digest text; inserted boolean:=false;
 policy_id constant text:='eleven_multilingual_v2/mp3_44100_128/speed1/-16lufs/-1.5dbtp/lra7/v1';
BEGIN
 IF p_claim IS NULL OR coalesce(cardinality(p_revisions),0) NOT BETWEEN 1 AND 9
 OR cardinality(p_revisions)<>(SELECT count(DISTINCT x) FROM unnest(p_revisions) AS x)
 OR coalesce(p_voice,'') !~ '^[A-Za-z0-9_-]{8,128}$' OR coalesce(p_script_sha256,'') !~ '^[a-f0-9]{64}$'
 OR jsonb_typeof(p_proofs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_proofs) IS DISTINCT FROM cardinality(p_revisions)
 OR octet_length(p_proofs::text)>20000
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_cohort'); END IF;
 -- Acquire exact held output locks in deterministic revision UUID order; staged
 -- receipts are immutable (service_role has SELECT/INSERT only). Verify exact output
 -- receipt and unchanged source. Claim state is independent of original parent.
 FOR v IN SELECT x FROM unnest(p_revisions) AS x ORDER BY x LOOP
  SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE revision_id=v;
  IF FOUND THEN PERFORM 1 FROM public.platform_outputs WHERE id=r.output_id FOR UPDATE; END IF;
  IF NOT FOUND OR r.state IS DISTINCT FROM 'held_pending_narration'
  OR public.studio_4891_review_narration_receipt(v)->>'verified' IS DISTINCT FROM 'true'
  OR encode(sha256(convert_to(r.intent->>'narration','UTF8')),'hex') IS DISTINCT FROM p_script_sha256
  THEN RETURN jsonb_build_object('accepted',false,'reason','staged_intent_unverified'); END IF;
  IF content IS NULL THEN
   content:=r.content_item_id; profile:=r.profile_id;
   SELECT p.market_name,p.platform_setup->>'Default_Narration_Voice_ID' INTO market,voice
   FROM public.content_profiles p JOIN public.content_items c ON c.content_profile_id=p.id
   WHERE p.id=profile AND c.id=content;
   IF NOT FOUND OR coalesce(market,'')='' OR voice IS DISTINCT FROM p_voice
   THEN RETURN jsonb_build_object('accepted',false,'reason','profile_voice_unverified'); END IF;
  ELSIF content IS DISTINCT FROM r.content_item_id OR profile IS DISTINCT FROM r.profile_id THEN
   RETURN jsonb_build_object('accepted',false,'reason','incompatible_cohort');
  END IF;
  SELECT x INTO proof FROM jsonb_array_elements(p_proofs) x WHERE x->>'revision_id'=v::text;
  digest:=public.studio_4891_source_digest(r.output_id);
  IF (SELECT count(*) FROM jsonb_array_elements(p_proofs) x WHERE x->>'revision_id'=v::text)<>1
  OR digest IS NULL OR proof->>'source_sha256' IS DISTINCT FROM digest
  OR proof->>'market' IS DISTINCT FROM market OR proof->'location_verified' IS DISTINCT FROM 'true'::jsonb
  OR proof->'branding_verified' IS DISTINCT FROM 'true'::jsonb OR proof->'rights_verified' IS DISTINCT FROM 'true'::jsonb
  OR NOT EXISTS(SELECT 1 FROM public.factory_narration_source_review_4891 q
    WHERE q.review_receipt_id=proof->>'review_receipt_id' AND q.output_id=r.output_id
    AND q.source_sha256=digest AND q.profile_id=r.profile_id AND q.content_item_id=r.content_item_id
    AND q.market_name=market AND q.intent=r.intent)
  THEN RETURN jsonb_build_object('accepted',false,'reason','source_review_unverified'); END IF;
 END LOOP;
 -- One identity, ever. Reservation that loses its acknowledgement or never
 -- gets a provider receipt is ambiguous forever; there is no expiry/rearm.
 SELECT * INTO a FROM public.factory_narration_audio_4891 WHERE claim_id=p_claim;
 IF FOUND AND (a.content_item_id IS DISTINCT FROM content OR a.profile_id IS DISTINCT FROM profile
 OR a.voice_id IS DISTINCT FROM p_voice OR a.script_sha256 IS DISTINCT FROM p_script_sha256 OR a.market_name IS DISTINCT FROM market OR a.policy<>policy_id)
 THEN RETURN jsonb_build_object('accepted',false,'reason','claim_identity_conflict'); END IF;
 INSERT INTO public.factory_narration_audio_4891(claim_id,content_item_id,profile_id,market_name,voice_id,script_sha256,policy,state)
 VALUES(p_claim,content,profile,market,p_voice,p_script_sha256,policy_id,'provider_reserved')
 ON CONFLICT DO NOTHING RETURNING * INTO a;
 inserted:=FOUND;
 IF NOT inserted THEN
  SELECT * INTO a FROM public.factory_narration_audio_4891
  WHERE content_item_id=content AND profile_id=profile AND voice_id=p_voice AND script_sha256=p_script_sha256 AND policy=policy_id FOR UPDATE;
  IF NOT FOUND OR a.market_name IS DISTINCT FROM market THEN RETURN jsonb_build_object('accepted',false,'reason','claim_identity_conflict'); END IF;
 END IF;
 -- Committed reuse must fit every newly attached exact output duration.
 IF a.upload_receipt IS NOT NULL AND EXISTS(
 SELECT 1 FROM jsonb_array_elements(p_proofs) proof_row
 JOIN public.factory_narration_source_review_4891 q ON q.review_receipt_id=proof_row->>'review_receipt_id'
 WHERE (a.upload_receipt->>'duration_seconds')::numeric>q.max_audio_seconds
 ) THEN RETURN jsonb_build_object('accepted',false,'reason','audio_exceeds_reviewed_duration'); END IF;
 -- Do not grow a pending cohort after provider acceptance. A committed audio
 -- can be reused by another exact compatible, independently reviewed member.
 FOR v IN SELECT x FROM unnest(p_revisions) AS x ORDER BY x LOOP
  SELECT x INTO proof FROM jsonb_array_elements(p_proofs) x WHERE x->>'revision_id'=v::text;
  SELECT * INTO m FROM public.factory_narration_audio_member_4891 WHERE revision_id=v;
  IF FOUND THEN
   IF m.claim_id IS DISTINCT FROM a.claim_id OR m.source_sha256 IS DISTINCT FROM proof->>'source_sha256'
   OR m.review_receipt_id IS DISTINCT FROM proof->>'review_receipt_id'
   THEN RAISE EXCEPTION '4891 audio member conflict' USING ERRCODE='23514'; END IF;
  ELSIF inserted OR a.state='committed' THEN
   INSERT INTO public.factory_narration_audio_member_4891(revision_id,claim_id,source_sha256,review_receipt_id)
    VALUES(v,a.claim_id,proof->>'source_sha256',proof->>'review_receipt_id');
  ELSE RETURN jsonb_build_object('accepted',false,'reason','compatible_audio_in_progress');
  END IF;
 END LOOP;
 RETURN jsonb_build_object('accepted',true,'claim_id',a.claim_id,'state',a.state,'new_paid_reservation',inserted);
END $$;

-- Verify every original member still matches its staged receipt, exact source
-- hash and canonical configured voice. Maximum 9 initial members; committed
-- reuse can attach only within the same exact content and script identity.
CREATE FUNCTION public.studio_4891_audio_receipt(p_claim uuid,p_revisions uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' STABLE AS $$
DECLARE a public.factory_narration_audio_4891%ROWTYPE; v uuid; r public.factory_narration_correction_4891%ROWTYPE;
 m public.factory_narration_audio_member_4891%ROWTYPE; ok boolean:=true;
BEGIN
 IF coalesce(cardinality(p_revisions),0) NOT BETWEEN 1 AND 9 OR cardinality(p_revisions)<>(SELECT count(DISTINCT x) FROM unnest(p_revisions) x)
 THEN RETURN NULL; END IF;
 SELECT * INTO a FROM public.factory_narration_audio_4891 WHERE claim_id=p_claim;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.content_profiles p JOIN public.content_items c ON c.content_profile_id=p.id
 WHERE p.id=a.profile_id AND c.id=a.content_item_id AND p.market_name=a.market_name AND p.platform_setup->>'Default_Narration_Voice_ID'=a.voice_id)
 THEN ok:=false; END IF;
 FOR v IN SELECT x FROM unnest(p_revisions) x LOOP
  SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE revision_id=v;
  SELECT * INTO m FROM public.factory_narration_audio_member_4891 WHERE revision_id=v;
  IF m.claim_id IS DISTINCT FROM p_claim OR r.content_item_id IS DISTINCT FROM a.content_item_id
  OR r.profile_id IS DISTINCT FROM a.profile_id OR public.studio_4891_review_narration_receipt(v)->>'verified' IS DISTINCT FROM 'true'
  OR m.source_sha256 IS DISTINCT FROM public.studio_4891_source_digest(r.output_id)
  OR NOT EXISTS(SELECT 1 FROM public.factory_narration_source_review_4891 q
    WHERE q.review_receipt_id=m.review_receipt_id AND q.output_id=r.output_id
    AND q.source_sha256=m.source_sha256 AND q.profile_id=r.profile_id AND q.content_item_id=r.content_item_id
    AND q.market_name=a.market_name AND q.intent=r.intent
    AND (a.upload_receipt IS NULL OR (a.upload_receipt->>'duration_seconds')::numeric<=q.max_audio_seconds))
  THEN ok:=false; END IF;
 END LOOP;
 RETURN jsonb_build_object('claim_id',p_claim,'state',a.state,'verified',ok,'profile_id',a.profile_id,
 'content_item_id',a.content_item_id,'voice_id',a.voice_id,'script_sha256',a.script_sha256,'policy',a.policy,
 'provider_receipt',a.provider_receipt,'upload_receipt',a.upload_receipt,'committed_receipt',a.committed_receipt);
END $$;

CREATE FUNCTION public.studio_4891_advance_audio(p_claim uuid,p_revisions uuid[],p_phase text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE a public.factory_narration_audio_4891%ROWTYPE; prior jsonb; expected text;
BEGIN
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>2000
 OR coalesce(p_phase,'') NOT IN ('provider_received','upload_reserved','committed')
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_transition'); END IF;
 SELECT * INTO a FROM public.factory_narration_audio_4891 WHERE claim_id=p_claim FOR UPDATE;
 IF NOT FOUND OR public.studio_4891_audio_receipt(p_claim,p_revisions)->>'verified' IS DISTINCT FROM 'true'
 THEN RETURN jsonb_build_object('accepted',false,'reason','receipt_unverified'); END IF;
 -- A subset cannot advance a paid group while another member is stale. Only
 -- the full current binding set may transition; committed reuse has no writes.
 IF (SELECT count(*) FROM public.factory_narration_audio_member_4891 WHERE claim_id=p_claim)<>cardinality(p_revisions)
 THEN RETURN jsonb_build_object('accepted',false,'reason','incomplete_cohort'); END IF;
 prior:=CASE p_phase WHEN 'provider_received' THEN a.provider_receipt WHEN 'upload_reserved' THEN a.upload_receipt ELSE a.committed_receipt END;
 IF prior IS NOT NULL THEN
  RETURN jsonb_build_object('accepted',prior=p_payload,'state',a.state,'replayed',prior=p_payload);
 END IF;
 expected:=CASE p_phase WHEN 'provider_received' THEN 'provider_reserved' WHEN 'upload_reserved' THEN 'provider_received' ELSE 'upload_reserved' END;
 IF a.state IS DISTINCT FROM expected THEN RETURN jsonb_build_object('accepted',false,'reason','phase_conflict'); END IF;
 IF p_phase='provider_received' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_payload))<>5
  OR p_payload->>'provider' IS DISTINCT FROM 'elevenlabs' OR p_payload->>'requested_voice_id' IS DISTINCT FROM a.voice_id
  OR coalesce(p_payload->>'request_id','') !~ '^[A-Za-z0-9_-]{8,128}$'
  OR coalesce(p_payload->>'history_item_id','') !~ '^[A-Za-z0-9_-]{8,128}$'
  OR coalesce(p_payload->>'audio_sha256','') !~ '^[a-f0-9]{64}$'
  THEN RETURN jsonb_build_object('accepted',false,'reason','provider_receipt_invalid'); END IF;
  UPDATE public.factory_narration_audio_4891 SET state=p_phase,provider_receipt=p_payload,
   provider_request_id=p_payload->>'request_id',provider_history_id=p_payload->>'history_item_id',updated_at=clock_timestamp()
   WHERE claim_id=p_claim;
 ELSIF p_phase='upload_reserved' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_payload))<>6
  OR coalesce(p_payload->>'file_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
  OR coalesce(p_payload->>'history_sha256','') !~ '^[a-f0-9]{64}$'
  OR coalesce(p_payload->>'audio_sha256','') !~ '^[a-f0-9]{64}$'
  OR jsonb_typeof(p_payload->'duration_seconds') IS DISTINCT FROM 'number'
  OR jsonb_typeof(p_payload->'bytes') IS DISTINCT FROM 'number'
  OR (p_payload->>'duration_seconds')::numeric NOT BETWEEN 1 AND 120
  OR (p_payload->>'bytes')::numeric NOT BETWEEN 32 AND 16777216
  OR (p_payload->>'bytes')::numeric<>trunc((p_payload->>'bytes')::numeric)
  OR p_payload->>'normalizer_policy' IS DISTINCT FROM a.policy
  OR EXISTS(SELECT 1 FROM public.factory_narration_audio_member_4891 m
    JOIN public.factory_narration_source_review_4891 q ON q.review_receipt_id=m.review_receipt_id
    WHERE m.claim_id=p_claim AND (p_payload->>'duration_seconds')::numeric>q.max_audio_seconds)
  THEN RETURN jsonb_build_object('accepted',false,'reason','normalized_receipt_invalid'); END IF;
  UPDATE public.factory_narration_audio_4891 SET state=p_phase,upload_receipt=p_payload,updated_at=clock_timestamp() WHERE claim_id=p_claim;
 ELSE
  IF (SELECT count(*) FROM jsonb_object_keys(p_payload))<>4
  OR p_payload->>'file_id' IS DISTINCT FROM a.upload_receipt->>'file_id'
  OR p_payload->>'audio_sha256' IS DISTINCT FROM a.upload_receipt->>'audio_sha256'
  OR p_payload->'drive_verified' IS DISTINCT FROM 'true'::jsonb OR p_payload->'permission_verified' IS DISTINCT FROM 'true'::jsonb
  THEN RETURN jsonb_build_object('accepted',false,'reason','drive_receipt_invalid'); END IF;
  UPDATE public.factory_narration_audio_4891 SET state=p_phase,committed_receipt=p_payload,updated_at=clock_timestamp() WHERE claim_id=p_claim;
 END IF;
 RETURN jsonb_build_object('accepted',true,'state',p_phase,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_source_digest(uuid),public.studio_4891_reserve_audio(uuid,uuid[],text,text,jsonb),
 public.studio_4891_audio_receipt(uuid,uuid[]),public.studio_4891_advance_audio(uuid,uuid[],text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_source_digest(uuid),public.studio_4891_reserve_audio(uuid,uuid[],text,text,jsonb),
 public.studio_4891_audio_receipt(uuid,uuid[]),public.studio_4891_advance_audio(uuid,uuid[],text,jsonb) TO service_role;
COMMIT;
