-- #4891 protected release candidate: source review authority and bounded
-- preflight. Do not apply source receipt installation until reviewed actual
-- photos, cover, shared watermark, music rights and canonical props fingerprint
-- are pinned in the protected main evidence manifest. Service role cannot
-- install receipts; the existing protected SQL release authority alone can.
BEGIN;
CREATE FUNCTION public.studio_4891_exact_la_output(p_record text,p_number int)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT (p_record,p_number) IN (
 ('recnRiEibzoPjGorD',12977),('reclzyAJvjBppnBeQ',13154),('recHsXbr3d6Hf9XBH',13155),('recCVgxxVgphRfGED',13156),
 ('recd8QxtBZwt8BI6F',13188),('recyvYL3VEw8h7BIT',13189),('recAmnTDNQLWrGXIQ',13190),('recvrFCBp7mEiwP6k',13191),('recjgrQMUF6hq7vQU',13192))
$$;

-- One exact 1..9 batch. No full output, media JSON, parent script or provider
-- response is transferred. The reviewed canonical payload hash fences future
-- cloning; URLs needed for independent source playback are narrow projections.
CREATE FUNCTION public.studio_4891_source_review_preflight(p_outputs uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' STABLE AS $$
DECLARE n int; refs jsonb;
BEGIN
 IF coalesce(cardinality(p_outputs),0) NOT BETWEEN 1 AND 9 OR cardinality(p_outputs)<>(SELECT count(DISTINCT x) FROM unnest(p_outputs) x)
 THEN RETURN NULL; END IF;
 SELECT count(*),jsonb_agg(jsonb_build_object('output_id',o.id,'record_id',o.airtable_record_id,'output_number',o.output_number,
 'expected_updated_at',o.updated_at,'profile_id',o.content_profile_id,'content_item_id',o.content_item_id,
 'source_sha256',public.studio_4891_source_digest(o.id),'render_props_sha256',public.studio_4891_props_digest(o.remotion_props),
 'frames',o.remotion_props->'durationInFrames','fps',o.remotion_props->'fps','cover_url',o.remotion_props->>'coverUrl',
 'thumbnail_url',o.thumbnail_url,'watermark_url',o.remotion_props->>'watermarkUrl','music_url',o.remotion_props->'music'->>'url',
 'ordered_asset_ids',(SELECT jsonb_agg(x->>'mediaAssetRecordId' ORDER BY ord) FROM jsonb_array_elements(o.render_clip_list) WITH ORDINALITY AS t(x,ord)))
 ORDER BY o.output_number)
 INTO n,refs FROM unnest(p_outputs) u(id) JOIN public.platform_outputs o ON o.id=u.id
 WHERE public.studio_4891_exact_la_output(o.airtable_record_id,o.output_number)
 AND o.content_profile_id='aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid
 AND jsonb_typeof(o.render_clip_list)='array' AND jsonb_array_length(o.render_clip_list) BETWEEN 1 AND 40
 AND jsonb_typeof(o.remotion_props)='object';
 IF n<>cardinality(p_outputs) THEN RETURN NULL; END IF;
 RETURN refs;
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_exact_la_output(text,int),public.studio_4891_source_review_preflight(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4891_exact_la_output(text,int),public.studio_4891_source_review_preflight(uuid[]) TO service_role;

-- Owner-only, no service-role EXECUTE or table write grant. The approved
-- release manifest contains the actual review artifact digest, exact creative
-- intent and canonical source/props SHA. Missing proof or stale canonical
-- catalog data aborts the complete supplied cohort. No output row is modified.
CREATE FUNCTION public.studio_4891_install_reviewed_sources(p_reviews jsonb,p_review_run text,p_evidence_sha256 text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE x jsonb; o public.platform_outputs%ROWTYPE; p jsonb; a public.media_assets%ROWTYPE; pr public.content_profiles%ROWTYPE;
 q public.factory_narration_source_review_4891%ROWTYPE; clip jsonb; photo jsonb; n int; i int; area text; photo_id text; music_id text; nrows int:=0;
 duration numeric;
BEGIN
 IF jsonb_typeof(p_reviews) IS DISTINCT FROM 'array' OR jsonb_array_length(p_reviews) NOT BETWEEN 1 AND 9
 OR octet_length(p_reviews::text)>48000 OR coalesce(p_review_run,'') !~ '^https://github[.]com/jtl6713/SM-Pipeline-V2/actions/runs/[0-9]{1,20}$'
 OR coalesce(p_evidence_sha256,'') !~ '^[a-f0-9]{64}$'
 OR (SELECT count(DISTINCT v->>'output_id') FROM jsonb_array_elements(p_reviews) v)<>jsonb_array_length(p_reviews)
 THEN RAISE EXCEPTION 'invalid protected source review batch'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_reviews) ORDER BY value->>'output_id' LOOP
  SELECT * INTO o FROM public.platform_outputs WHERE id=(x->>'output_id')::uuid FOR SHARE;
  IF NOT FOUND OR NOT public.studio_4891_exact_la_output(o.airtable_record_id,o.output_number)
  OR o.airtable_record_id IS DISTINCT FROM x->>'record_id' OR o.output_number::text IS DISTINCT FROM x->>'output_number'
  OR o.content_profile_id IS DISTINCT FROM 'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid
  OR o.content_profile_id::text IS DISTINCT FROM x->>'profile_id' OR o.content_item_id::text IS DISTINCT FROM x->>'content_item_id'
  OR o.updated_at IS DISTINCT FROM (x->>'expected_updated_at')::timestamptz
  OR public.studio_4891_source_digest(o.id) IS DISTINCT FROM x->>'source_sha256'
  OR public.studio_4891_props_digest(o.remotion_props) IS DISTINCT FROM x->>'render_props_sha256'
  OR jsonb_typeof(x->'intent') IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM unnest(ARRAY['caption','hashtags','narration']) k WHERE coalesce(length(btrim(x->'intent'->>k)),0) NOT BETWEEN 1 AND 4000)
  OR coalesce(x->>'cover_sha256','') !~ '^[a-f0-9]{64}$' OR coalesce(x->>'watermark_sha256','') !~ '^[a-f0-9]{64}$'
  OR coalesce(x->>'review_receipt_id','') !~ '^[A-Za-z0-9_-]{8,128}$'
  THEN RAISE EXCEPTION 'protected source identity or independent evidence changed'; END IF;
  SELECT * INTO pr FROM public.content_profiles WHERE id=o.content_profile_id FOR SHARE;
  IF NOT FOUND OR pr.airtable_record_id IS DISTINCT FROM 'recF7UAn0LkMZZrWZ' OR pr.market_name IS DISTINCT FROM 'Los Angeles'
  THEN RAISE EXCEPTION 'canonical LA profile changed'; END IF;
  area:=CASE WHEN o.output_number>=13188 THEN 'Koreatown' ELSE 'Little Tokyo' END;
  p:=o.remotion_props;
  IF p->'clips' IS DISTINCT FROM o.render_clip_list OR jsonb_typeof(p->'clips') IS DISTINCT FROM 'array'
  OR jsonb_typeof(x->'ordered_photos') IS DISTINCT FROM 'array'
  OR jsonb_array_length(p->'clips') NOT BETWEEN 1 AND 40 OR jsonb_array_length(p->'clips')<>jsonb_array_length(x->'ordered_photos')
  OR p->>'coverUrl' IS DISTINCT FROM x->>'cover_url' OR coalesce(p->>'coverUrl','')=''
  OR o.thumbnail_url IS DISTINCT FROM x->>'thumbnail_url' OR coalesce(o.thumbnail_url,'')=''
  OR p->>'watermarkUrl' IS DISTINCT FROM 'https://drive.google.com/uc?export=download&id=1WQyd5W1__HkaEkWyC38IMErW8702Rd4u'
  OR p->'watermarkRequired' IS DISTINCT FROM 'true'::jsonb
  OR p->>'durationInFrames' IS DISTINCT FROM x->>'frames' OR p->>'fps' IS DISTINCT FROM x->>'fps'
  THEN RAISE EXCEPTION 'reviewed media package changed'; END IF;
  n:=jsonb_array_length(p->'clips');duration:=(p->>'durationInFrames')::numeric/(p->>'fps')::numeric;
  IF duration NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'reviewed duration invalid'; END IF;
  FOR i IN 0..n-1 LOOP
   clip:=p->'clips'->i;photo:=x->'ordered_photos'->i;photo_id:=photo->>'asset';
   IF coalesce(photo->>'sha','') !~ '^[a-f0-9]{64}$' OR coalesce(photo_id,'') !~ '^rec[A-Za-z0-9]{14}$'
   OR clip->>'mediaAssetRecordId' IS DISTINCT FROM photo_id OR clip->>'mediaKind' IS DISTINCT FROM 'photo'
   THEN RAISE EXCEPTION 'reviewed ordered photo changed'; END IF;
   SELECT * INTO a FROM public.media_assets WHERE airtable_record_id=photo_id FOR SHARE;
   IF NOT FOUND OR a.asset_role IS DISTINCT FROM 'Raw Photo' OR a.asset_status IS DISTINCT FROM 'Available'
   OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false
   OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned' OR a.metadata->>'content_profile_airtable_id' IS DISTINCT FROM pr.airtable_record_id
   OR position(lower(area) in lower(coalesce(a.metadata->>'location','')))=0
   OR position('los angeles' in lower(coalesce(a.metadata->>'location','')))=0
   THEN RAISE EXCEPTION 'reviewed photo rights or location changed'; END IF;
  END LOOP;
  SELECT * INTO a FROM public.media_assets WHERE airtable_record_id='recTnq3abS2rcsTzK' FOR SHARE;
  IF NOT FOUND OR a.asset_role IS DISTINCT FROM 'Watermark' OR a.asset_status IS DISTINCT FROM 'Available' OR a.active IS DISTINCT FROM true
  OR a.do_not_use IS DISTINCT FROM false OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned'
  OR a.metadata->>'content_profile_airtable_id' IS DISTINCT FROM 'recT2rbKX3MF7cVFU'
  OR a.google_drive_file_id IS DISTINCT FROM '1WQyd5W1__HkaEkWyC38IMErW8702Rd4u'
  OR x->>'watermark_sha256' IS DISTINCT FROM '2199893b2668e976e350631e5386e33aece14d0b96a77907538ab67bbf50b344'
  THEN RAISE EXCEPTION 'shared authorized watermark changed'; END IF;
  IF o.studio_effective_background_music_mode='Yes' THEN
   music_id:=substring(p->'music'->>'url' from '^https://drive[.]google[.]com/uc[?]export=download&id=([A-Za-z0-9_-]{10,200})$');
   IF music_id IS NULL THEN RAISE EXCEPTION 'music source identity unverified'; END IF;
   IF (SELECT count(*) FROM public.media_assets WHERE google_drive_file_id=music_id AND asset_role='Music')<>1
   THEN RAISE EXCEPTION 'music catalog ambiguous'; END IF;
   SELECT * INTO a FROM public.media_assets WHERE google_drive_file_id=music_id AND asset_role='Music' FOR SHARE;
   IF NOT FOUND OR a.asset_status IS DISTINCT FROM 'Available' OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false
   OR coalesce(a.metadata->>'rights_status','') NOT IN ('Owned','Licensed')
   OR coalesce(a.metadata->>'content_profile_airtable_id',pr.airtable_record_id)<>pr.airtable_record_id
   OR p->'music'->>'url' IS DISTINCT FROM x->>'music_url'
   THEN RAISE EXCEPTION 'music rights or exact source unverified'; END IF;
  ELSIF o.studio_effective_background_music_mode IS DISTINCT FROM 'No' THEN RAISE EXCEPTION 'music intent unverified'; END IF;
  INSERT INTO public.factory_narration_source_review_4891(review_receipt_id,output_id,source_sha256,profile_id,content_item_id,market_name,intent,
    evidence_sha256,max_audio_seconds,reviewed_by,reviewed_at,render_props_sha256)
  VALUES(x->>'review_receipt_id',o.id,x->>'source_sha256',o.content_profile_id,o.content_item_id,'Los Angeles',x->'intent',
    p_evidence_sha256,duration,p_review_run,clock_timestamp(),x->>'render_props_sha256') ON CONFLICT DO NOTHING;
  SELECT * INTO q FROM public.factory_narration_source_review_4891 WHERE review_receipt_id=x->>'review_receipt_id';
  IF NOT FOUND OR q.output_id IS DISTINCT FROM o.id OR q.source_sha256 IS DISTINCT FROM x->>'source_sha256'
   OR q.render_props_sha256 IS DISTINCT FROM x->>'render_props_sha256' OR q.intent IS DISTINCT FROM x->'intent'
   OR q.evidence_sha256 IS DISTINCT FROM p_evidence_sha256 OR q.reviewed_by IS DISTINCT FROM p_review_run OR q.max_audio_seconds IS DISTINCT FROM duration
  THEN RAISE EXCEPTION 'immutable source review conflict'; END IF;
  nrows:=nrows+1;
 END LOOP;
 RETURN jsonb_build_object('accepted',true,'reviewed_count',nrows,'publishing_authorized',false);
END $$;
REVOKE ALL ON FUNCTION public.studio_4891_install_reviewed_sources(jsonb,text,text) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
