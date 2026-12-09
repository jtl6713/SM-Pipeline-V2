-- #4403 durable execution receipts; platform_outputs remains the queue.
-- This schema carries no queue ranking, scheduler or publishing authority.
BEGIN;
CREATE TABLE public.studio_render_claims_4403 (
 claim_id uuid PRIMARY KEY,
 output_id uuid NOT NULL REFERENCES public.platform_outputs(id),
 group_key text,
 source_snapshot jsonb NOT NULL,
 payload jsonb NOT NULL,
 state text NOT NULL DEFAULT 'claimed' CHECK (state IN ('claimed','attached','settled')),
 claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 attached_at timestamptz,
 settled_at timestamptz,
 job_id text UNIQUE,
 status_url text,
 render_url text,
 terminal_proof jsonb,
 artifact_reservation jsonb,
 qa_checked_at timestamptz,
 qa_receipt jsonb,
 CHECK ((qa_checked_at IS NULL AND qa_receipt IS NULL) OR
   (state='settled' AND qa_checked_at IS NOT NULL AND jsonb_typeof(qa_receipt)='object')),
 CHECK (artifact_reservation IS NULL OR jsonb_typeof(artifact_reservation)='object'),
 CHECK (group_key IS NULL OR char_length(group_key) BETWEEN 1 AND 256),
 CHECK (jsonb_typeof(source_snapshot)='object' AND jsonb_typeof(payload)='object'),
 CHECK (
  (state='claimed' AND job_id IS NULL AND attached_at IS NULL AND settled_at IS NULL AND terminal_proof IS NULL)
  OR (state='attached' AND job_id IS NOT NULL AND status_url IS NOT NULL AND render_url IS NOT NULL
      AND attached_at IS NOT NULL AND settled_at IS NULL AND terminal_proof IS NULL)
  OR (state='settled' AND job_id IS NOT NULL AND attached_at IS NOT NULL AND settled_at IS NOT NULL AND terminal_proof IS NOT NULL)
 )
);
CREATE UNIQUE INDEX studio_4403_one_open_output ON public.studio_render_claims_4403(output_id) WHERE state IN ('claimed','attached');
CREATE UNIQUE INDEX studio_4403_one_open_group ON public.studio_render_claims_4403(group_key) WHERE state IN ('claimed','attached') AND group_key IS NOT NULL;
CREATE INDEX studio_4403_pending_qa ON public.studio_render_claims_4403(settled_at,claim_id)
 WHERE state='settled' AND qa_checked_at IS NULL;
ALTER TABLE public.studio_render_claims_4403 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.studio_render_claims_4403 FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.studio_render_claims_4403 TO service_role;
CREATE POLICY studio_4403_service_role_only ON public.studio_render_claims_4403 TO service_role USING (true) WITH CHECK (true);

-- Defense in depth for exact-output claim ownership. A legacy or special
-- route can race after application readback; the row write must fail closed.
CREATE FUNCTION public.studio_4403_guard_output_claim() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $guard$
DECLARE before_bag jsonb:=coalesce(OLD.error_messages,'{}'::jsonb);
 after_bag jsonb:=coalesce(NEW.error_messages,'{}'::jsonb);
 old_marker jsonb; new_marker jsonb; c public.studio_render_claims_4403%ROWTYPE;
BEGIN
 old_marker:=before_bag->'Studio_R4_Render_Claim_4403';
 new_marker:=after_bag->'Studio_R4_Render_Claim_4403';
 IF (old_marker IS NULL OR old_marker IN ('null'::jsonb,'""'::jsonb) OR old_marker->>'state'='settled')
 AND (new_marker IS NULL OR new_marker IN ('null'::jsonb,'""'::jsonb) OR new_marker IS NOT DISTINCT FROM old_marker)
 THEN RETURN NEW; END IF;
 IF jsonb_typeof(new_marker) IS DISTINCT FROM 'object'
 OR coalesce(new_marker->>'claim_id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12} Compatibility bag can change for
-- unrelated metadata; source-relevant fields must not change across launch.
CREATE FUNCTION public.studio_4403_render_source(p_row jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $fn$
 SELECT jsonb_build_object('typed', coalesce((
   SELECT jsonb_object_agg(k,p_row->k)
   FROM unnest(ARRAY['id','content_item_id','content_profile_id','platform','studio_output_type',
    'platform_output_type','aspect_ratio','output_filename','render_clip_list',
    'render_clip_list_text','creative_render_manifest','creative_render_manifest_text',
    'render_total_frames','selected_assets','voiceover_url','music_url',
    'voiceover_render_volume','music_volume','music_ducked_volume','music_ducking_enabled',
    'music_duck_fade_frames','video_duration_seconds_override','studio_effective_voiceover_mode',
    'studio_effective_background_music_mode','asset_set_revision','thumbnail_url']) k
 ),'{}'::jsonb),'bag',coalesce((
   SELECT jsonb_object_agg(k,p_row->'error_messages'->k)
   FROM unnest(ARRAY['Composition_ID','Studio_Story_Voiceover_Receipt_JSON',
    'Studio_Scoped_Mix_4324','Studio_Creative_Revision','Studio_Render_Package_Revision',
    'Render_Clip_List_JSON','Creative_Render_Manifest_JSON','Render_Total_Frames',
    'Voiceover_URL','Music_URL','Voiceover_Render_Volume','Music_Volume',
    'Music_Ducked_Volume','Music_Ducking_Enabled','Music_Duck_Fade_Frames',
    'Studio_Effective_Voiceover_Mode','Studio_Effective_Background_Music_Mode',
    'Studio_Selected_Photo_Render_Claim','Studio_Render_Review_Hold_ID','Studio_Creative_Settings_JSON',
    'Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner',
    'Studio_Render_Review_Session_ID','Studio_Render_Review_Hold_Active','Timing_Timeline_JSON',
    'Voiceover_Volume','Video_Duration_Seconds_Override','Output_Notes','Studio_Output_Directives_JSON',
    'Studio_Story_Voiceover_Receipt_JSON','Studio_Visual_Integrity_Receipt_JSON']) k
 ),'{}'::jsonb));
$fn$;
REVOKE ALL ON FUNCTION public.studio_4403_render_source(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_render_source(jsonb) TO service_role;

-- All mutations lock the exact output first, then its immutable claim.
-- A timed-out POST may have committed; a different token can never replace it.
-- Expiry alone is never evidence that the renderer subprocess exited.
CREATE FUNCTION public.studio_4403_render_claim(
 p_output_id uuid,p_claim_id uuid,p_expected_output jsonb,p_group_key text,
 p_payload jsonb,p_phase text,p_job_id text DEFAULT NULL,
 p_status_url text DEFAULT NULL,p_render_url text DEFAULT NULL,p_terminal_proof jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 bag jsonb; proof_state text; source jsonb; k text;
BEGIN
 IF p_output_id IS NULL OR p_claim_id IS NULL
 OR p_phase IS NULL OR p_phase NOT IN ('claim','attach','settle')
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
 OR octet_length(p_payload::text)>1048576
 OR (p_group_key IS NOT NULL AND (char_length(p_group_key)<1 OR char_length(p_group_key)>256))
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_claim_input'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output THEN
   RETURN jsonb_build_object('accepted',false,'reason','output_changed'); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_output_bag'); END IF;
 source:=public.studio_4403_render_source(to_jsonb(o));
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id FOR UPDATE;
 IF FOUND AND (c.output_id IS DISTINCT FROM p_output_id OR c.group_key IS DISTINCT FROM p_group_key
   OR c.payload IS DISTINCT FROM p_payload) THEN
   RETURN jsonb_build_object('accepted',false,'reason','claim_identity_conflict'); END IF;

 IF p_phase='claim' THEN
   IF coalesce(o.remotion_job_id,'')<>'' OR coalesce(bag->>'Remotion_Status_URL','')<>''
   OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(bag->>'Final_File_ID','')<>''
   OR o.render_status IS NULL OR o.render_status NOT IN ('Ready for Render','Waiting in Render Queue')
   OR o.output_status IS DISTINCT FROM 'In Production'
   OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
   OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
   OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
   OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
   OR coalesce(o.publish_hold_reason,'')<>'' OR o.do_not_publish IS TRUE
   OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
   OR coalesce(bag->>'Studio_Review_Hold_ID','')<>'' OR coalesce(bag->>'Studio_Review_Hold_Owner','')<>''
   OR coalesce(bag->>'Studio_Render_Review_Hold_Owner','')<>'' OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
   OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
   OR coalesce(bag->>'Studio_Selected_Photo_Render_Claim','') NOT IN ('','null')
   OR coalesce(bag->>'Studio_Scoped_Mix_4324','') NOT IN ('','null')
   OR coalesce(bag->>'Studio_Render_Review_Hold_ID','')<>''
   OR coalesce(p_payload->>'filename','')='' OR p_payload->>'filename' IS DISTINCT FROM o.output_filename
   THEN RETURN jsonb_build_object('accepted',false,'reason','output_not_eligible'); END IF;
   FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
    'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID'] LOOP
     IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
     IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   -- Callers use the established shared-render grouping. Bind every supplied
   -- group to its canonical content parent; a claim must not fence another parent.
   IF p_group_key IS NOT NULL AND (o.content_item_id IS NULL OR p_group_key NOT LIKE o.content_item_id::text||'|%') THEN
     RETURN jsonb_build_object('accepted',false,'reason','group_identity_conflict'); END IF;
   IF c.claim_id IS NOT NULL THEN
     IF c.state='claimed' AND c.source_snapshot=source
       AND bag->'Studio_R4_Render_Claim_4403'->>'claim_id'=p_claim_id::text
       AND bag->'Studio_R4_Render_Claim_4403'->>'state'='claimed' THEN
       RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true);
     END IF;
     RETURN jsonb_build_object('accepted',false,'reason','claim_not_launchable');
   END IF;
   INSERT INTO public.studio_render_claims_4403(claim_id,output_id,group_key,source_snapshot,payload)
   VALUES(p_claim_id,p_output_id,p_group_key,source,p_payload) ON CONFLICT DO NOTHING RETURNING * INTO c;
   IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_contended'); END IF;
   UPDATE public.platform_outputs SET updated_at=clock_timestamp(),
     error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
       'claim_id',p_claim_id,'state','claimed')) WHERE id=p_output_id;
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
 END IF;
 IF c.claim_id IS NULL THEN RETURN jsonb_build_object('accepted',false,'reason','claim_missing'); END IF;
 IF p_phase='attach' THEN
   IF coalesce(p_job_id,'') !~ '^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$'
   OR p_status_url IS DISTINCT FROM 'http://127.0.0.1:3333/status/'||p_job_id
   OR coalesce(p_render_url,'') !~ ('^http://127[.]0[.]0[.]1:3333/out/managed-v1-'||p_job_id||'-[a-f0-9]{32}[.]mp4$')
   THEN RETURN jsonb_build_object('accepted',false,'reason','provider_receipt_invalid'); END IF;
   IF c.state='attached' AND c.job_id=p_job_id AND c.status_url=p_status_url AND c.render_url=p_render_url
    AND o.remotion_job_id=p_job_id AND bag->>'Remotion_Status_URL'=p_status_url
    AND bag->'Studio_R4_Render_Claim_4403'->>'claim_id'=p_claim_id::text AND o.remotion_props=p_payload THEN
      RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true);
   END IF;
   IF c.state<>'claimed' OR c.source_snapshot IS DISTINCT FROM source
   OR bag->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM p_claim_id::text
   OR bag->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'claimed'
   OR coalesce(o.remotion_job_id,'')<>'' OR coalesce(bag->>'Remotion_Status_URL','')<>''
   OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
   OR o.render_status IS NULL OR o.render_status NOT IN ('Ready for Render','Waiting in Render Queue')
   OR o.output_status IS DISTINCT FROM 'In Production'
   OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
   OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
   OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
   OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
   OR coalesce(o.publish_hold_reason,'')<>'' OR o.do_not_publish IS TRUE
   OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
   OR coalesce(bag->>'Studio_Review_Hold_ID','')<>'' OR coalesce(bag->>'Studio_Review_Hold_Owner','')<>''
   OR coalesce(bag->>'Studio_Render_Review_Hold_Owner','')<>'' OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
   OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
   THEN RETURN jsonb_build_object('accepted',false,'reason','claim_source_changed'); END IF;
   FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
    'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID'] LOOP
     IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
     IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   UPDATE public.studio_render_claims_4403 SET state='attached',job_id=p_job_id,status_url=p_status_url,
    render_url=p_render_url,attached_at=clock_timestamp() WHERE claim_id=p_claim_id RETURNING * INTO c;
   UPDATE public.platform_outputs SET remotion_job_id=p_job_id,render_status='Rendering',
    remotion_props=p_payload,updated_at=clock_timestamp(),
    error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
     'claim_id',p_claim_id,'state','attached','job_id',p_job_id,'status_url',p_status_url),
     'Remotion_Status_URL',p_status_url,'Render_Server_URL',p_render_url,'Remotion_Error_Message','','Final_File_Error_Message','',
     'Studio_Media_Contract_Receipt_JSON','','Render_Status','','Remotion_Job_ID','')
    WHERE id=p_output_id;
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
 END IF;

 -- Settle only with the exact keyed provider terminal proof and canonical
 -- terminal writeback. Caller must have authenticated the journal before RPC.
 -- Do not turn a missing process or elapsed time into a terminal proof.
 proof_state:=p_terminal_proof->>'status';
 IF jsonb_typeof(p_terminal_proof) IS DISTINCT FROM 'object'
 OR p_terminal_proof->'ok' IS DISTINCT FROM 'true'::jsonb
 OR p_terminal_proof->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
 OR p_terminal_proof->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR p_terminal_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_job_id IS DISTINCT FROM c.job_id OR p_status_url IS DISTINCT FROM c.status_url
 OR p_render_url IS DISTINCT FROM c.render_url
 OR proof_state IS NULL OR proof_state NOT IN ('completed','failed')
 OR p_terminal_proof->>'filename' IS DISTINCT FROM split_part(c.render_url,'/',5)
 OR (proof_state='failed' AND p_terminal_proof->'artifact' IS DISTINCT FROM 'null'::jsonb)
 THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_proof_invalid'); END IF;
 IF c.state='settled' AND c.terminal_proof=p_terminal_proof THEN
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true); END IF;
 IF c.state<>'attached' OR o.remotion_job_id IS DISTINCT FROM c.job_id
 OR bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url
 OR (proof_state='completed' AND (o.render_status IS DISTINCT FROM 'Rendered'
    OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
    OR coalesce(p_terminal_proof->'artifact'->>'sha256','') !~ '^[a-f0-9]{64}$'
    OR CASE WHEN jsonb_typeof(p_terminal_proof->'artifact'->'size_bytes')='number'
        THEN (p_terminal_proof->'artifact'->>'size_bytes')::numeric NOT BETWEEN 1001 AND 1073741824
          OR (p_terminal_proof->'artifact'->>'size_bytes')::numeric <> trunc((p_terminal_proof->'artifact'->>'size_bytes')::numeric)
        ELSE true END))
 OR (proof_state='failed' AND o.render_status IS DISTINCT FROM 'Failed')
 THEN RETURN jsonb_build_object('accepted',false,'reason','canonical_terminal_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=clock_timestamp(),terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET updated_at=clock_timestamp(),
 error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
  'claim_id',p_claim_id,'state','settled','job_id',p_job_id,'status_url',p_status_url)) WHERE id=p_output_id;
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4403_render_claim(uuid,uuid,jsonb,text,jsonb,text,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_render_claim(uuid,uuid,jsonb,text,jsonb,text,text,text,text,jsonb) TO service_role;
-- Atomic ordinary R5 reserve/finalize/fail. This reuses the exact claim,
-- prevents duplicate Drive creation, and never advances to publishing.
CREATE FUNCTION public.studio_4403_render_harvest(
 p_output_id uuid,p_claim_id uuid,p_expected_output jsonb,p_phase text,
 p_terminal_proof jsonb DEFAULT NULL,p_reservation jsonb DEFAULT NULL,
 p_media_proof jsonb DEFAULT NULL,p_preview_key text DEFAULT NULL,p_preview_url text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 bag jsonb; artifact jsonb; k text; file_id text; drive_url text; completed_at timestamptz;
BEGIN
 IF p_output_id IS NULL OR p_claim_id IS NULL OR p_phase IS NULL
 OR p_phase NOT IN ('verify','reserve','finalize','fail')
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_harvest_input'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output THEN
 RETURN jsonb_build_object('accepted',false,'reason','output_changed'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id AND output_id=p_output_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_missing'); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF c.state IS DISTINCT FROM 'attached' OR o.remotion_job_id IS DISTINCT FROM c.job_id
 OR o.remotion_props IS DISTINCT FROM c.payload
 OR bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url
 OR bag->>'Render_Server_URL' IS DISTINCT FROM c.render_url
 OR bag->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR bag->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'attached'
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(o))
 OR o.render_status IS DISTINCT FROM 'Rendering' OR o.output_status IS DISTINCT FROM 'In Production'
 OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
 OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
 OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
 OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
 OR coalesce(o.publish_hold_reason,'')<>'' OR o.do_not_publish IS TRUE
 OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
 OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
 OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
 OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(bag->>'Final_File_ID','')<>''
 THEN RETURN jsonb_build_object('accepted',false,'reason','canonical_harvest_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
 'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Render_Review_Hold_Owner','Studio_Review_Hold_Owner'] LOOP
 IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_or_hold_fence'); END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
 IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
 END LOOP;
 IF p_phase='verify' THEN RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o)); END IF;
 IF jsonb_typeof(p_terminal_proof) IS DISTINCT FROM 'object'
 OR p_terminal_proof->'ok' IS DISTINCT FROM 'true'::jsonb
 OR p_terminal_proof->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
 OR p_terminal_proof->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR p_terminal_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_terminal_proof->>'filename' IS DISTINCT FROM split_part(c.render_url,'/',5)
 THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_proof_invalid'); END IF;
 completed_at:=clock_timestamp();
 IF p_phase='fail' THEN
 IF p_terminal_proof->>'status' IS DISTINCT FROM 'failed'
 OR p_terminal_proof->'artifact' IS DISTINCT FROM 'null'::jsonb
 OR c.artifact_reservation IS NOT NULL THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_failure_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=completed_at,terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET render_status='Failed',updated_at=completed_at,
 error_messages=bag||jsonb_build_object('Render_Status','','Remotion_Error_Message','Keyed renderer reported a verified terminal failure',
 'Final_File_Error_Message','Render failed before artifact upload',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',p_claim_id,'state','settled','job_id',c.job_id,'status_url',c.status_url))
 WHERE id=p_output_id RETURNING * INTO o;
 ELSE
 artifact:=p_terminal_proof->'artifact';
 IF p_terminal_proof->>'status' IS DISTINCT FROM 'completed' OR jsonb_typeof(artifact) IS DISTINCT FROM 'object'
 OR coalesce(artifact->>'sha256','') !~ '^[a-f0-9]{64}$'
 OR (CASE WHEN jsonb_typeof(artifact->'size_bytes')='number'
   THEN (artifact->>'size_bytes')::numeric NOT BETWEEN 1001 AND 1073741824
      OR (artifact->>'size_bytes')::numeric<>trunc((artifact->>'size_bytes')::numeric)
   ELSE true END)
 OR jsonb_typeof(p_reservation) IS DISTINCT FROM 'object'
 OR p_reservation->>'sha256' IS DISTINCT FROM artifact->>'sha256'
 OR p_reservation->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR p_reservation->>'filename' IS DISTINCT FROM o.output_filename
 OR coalesce(p_reservation->>'folder_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
 OR coalesce(p_reservation->>'drive_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_reservation_invalid'); END IF;
 IF c.artifact_reservation IS NOT NULL AND c.artifact_reservation IS DISTINCT FROM p_reservation
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_reservation_conflict'); END IF;
 IF p_phase='reserve' THEN
 UPDATE public.studio_render_claims_4403 SET artifact_reservation=p_reservation WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET final_file_storage_status='Uploading',updated_at=completed_at,
 error_messages=bag||jsonb_build_object('Final_File_Storage_Status','Uploading')
 WHERE id=p_output_id RETURNING * INTO o;
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o)); END IF;
 file_id:=p_reservation->>'drive_id';
 IF c.artifact_reservation IS DISTINCT FROM p_reservation OR o.final_file_storage_status IS DISTINCT FROM 'Uploading'
 OR jsonb_typeof(p_media_proof) IS DISTINCT FROM 'object' OR octet_length(p_media_proof::text)>65536
 OR p_media_proof->>'version' IS DISTINCT FROM '1' OR p_media_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_media_proof->>'drive_file_id' IS DISTINCT FROM file_id OR p_media_proof->>'preview_url' IS DISTINCT FROM p_preview_url
 OR p_media_proof->>'sha256' IS DISTINCT FROM artifact->>'sha256' OR p_media_proof->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR jsonb_typeof(p_media_proof->'contract') IS DISTINCT FROM 'object' OR jsonb_typeof(p_media_proof->'encoded') IS DISTINCT FROM 'object'
 OR p_media_proof->'renderer_terminal_proof' IS DISTINCT FROM p_terminal_proof
 OR p_media_proof->'r2_preview_proof'->>'schema' IS DISTINCT FROM 'studio.r2-render-preview.1'
 OR p_media_proof->'r2_preview_proof'->>'key' IS DISTINCT FROM p_preview_key
 OR p_media_proof->'r2_preview_proof'->>'sha256' IS DISTINCT FROM artifact->>'sha256'
 OR p_media_proof->'r2_preview_proof'->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR coalesce(p_preview_key,'') !~ '^studio/previews/rec[A-Za-z0-9]{14}/jobs/job-[A-Za-z0-9-]+[.]mp4$'
 OR p_preview_key IS DISTINCT FROM 'studio/previews/'||(to_jsonb(o)->>'airtable_record_id')||'/jobs/'||c.job_id||'.mp4'
 OR coalesce(p_preview_url,'') !~ '^https://'
 OR right(p_preview_url,char_length(p_preview_key)+1) IS DISTINCT FROM '/'||p_preview_key
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_finalization_unverified'); END IF;
 drive_url:='https://drive.google.com/file/d/'||file_id||'/view';
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=completed_at,terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET final_file_url=drive_url,studio_preview_url=p_preview_url,
 final_file_storage_status='Uploaded',render_status='Rendered',output_status='Ready for Review',
 review_status=CASE WHEN lower(coalesce(o.review_status,''))='changes requested' THEN 'Review Sent' ELSE o.review_status END,
 updated_at=completed_at,error_messages=bag||jsonb_build_object(
 'Final_File_Error_Message','','Remotion_Error_Message','','Final_File_ID',file_id,
 'Output_URL',drive_url,'Studio_Preview_R2_Key',p_preview_key,'Studio_Preview_Updated_At',completed_at,
 'Studio_Media_Contract_Receipt_JSON',p_media_proof::text,'Final_File_URL','','Studio_Preview_URL','',
 'Render_Status','','Output_Status','','Review_Status','','Final_File_Storage_Status','Uploaded',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',p_claim_id,'state','settled','job_id',c.job_id,'status_url',c.status_url))
 WHERE id=p_output_id RETURNING * INTO o;
 END IF;
 
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o));
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4403_render_harvest(uuid,uuid,jsonb,text,jsonb,jsonb,jsonb,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_render_harvest(uuid,uuid,jsonb,text,jsonb,jsonb,jsonb,text,text) TO service_role;
-- Independent technical inspection receipt only. Never changes the output,
-- approval, hold, schedule, provider state or physical render claim ownership.
CREATE FUNCTION public.studio_4403_record_render_qa(
 p_claim_id uuid,p_expected_output jsonb,p_expected_terminal jsonb,p_receipt jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 oid uuid; outcome text; reason text; bag jsonb; artifact jsonb; marker jsonb;
BEGIN
 IF p_claim_id IS NULL OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_terminal) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR octet_length(p_receipt::text)>4096
 OR p_receipt->>'schema' IS DISTINCT FROM 'studio.render-qa.1'
 OR p_receipt->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR p_receipt->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 OR p_receipt->'creative_approval' IS DISTINCT FROM 'false'::jsonb
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_qa_receipt'); END IF;
 SELECT output_id INTO oid FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_missing'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output THEN
 RETURN jsonb_build_object('accepted',false,'reason','qa_output_changed'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id AND output_id=oid FOR UPDATE;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.terminal_proof IS DISTINCT FROM p_expected_terminal
 OR p_receipt->>'job_id' IS DISTINCT FROM c.job_id
 OR p_receipt->>'output_id' IS DISTINCT FROM oid::text
 THEN RETURN jsonb_build_object('accepted',false,'reason','qa_claim_changed'); END IF;
 IF c.qa_checked_at IS NOT NULL THEN
 RETURN jsonb_build_object('accepted',c.qa_receipt=p_receipt,'reason','qa_already_recorded','receipt',c.qa_receipt); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 marker:=bag->'Studio_R4_Render_Claim_4403'; artifact:=c.terminal_proof->'artifact';
 outcome:=p_receipt->>'status'; reason:=p_receipt->>'reason';
 IF outcome IS NULL OR reason IS NULL OR NOT (
 (outcome='technical_verified' AND reason='independent_preview_sha256_match')
 OR (outcome='failure_observed' AND reason='renderer_terminal_failed')
 OR (outcome='superseded' AND reason='output_revision_changed')
 OR (outcome='needs_review' AND reason IN ('canonical_artifact_conflict','encoded_receipt_conflict','preview_bytes_conflict',
 'preview_verification_unavailable','preview_over_budget','terminal_receipt_conflict','output_state_changed'))
 ) THEN RETURN jsonb_build_object('accepted',false,'reason','qa_outcome_invalid'); END IF;
 IF outcome='technical_verified' AND (
 c.terminal_proof->>'status' IS DISTINCT FROM 'completed'
 OR marker->>'claim_id' IS DISTINCT FROM p_claim_id::text OR marker->>'state' IS DISTINCT FROM 'settled'
 OR o.remotion_job_id IS DISTINCT FROM c.job_id OR o.render_status IS DISTINCT FROM 'Rendered'
 OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
 OR p_receipt->>'sha256' IS DISTINCT FROM artifact->>'sha256'
 OR p_receipt->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR p_receipt->>'preview_key' IS DISTINCT FROM bag->>'Studio_Preview_R2_Key'
 OR p_receipt->'preview_bytes_verified' IS DISTINCT FROM 'true'::jsonb
 ) THEN RETURN jsonb_build_object('accepted',false,'reason','qa_positive_proof_invalid'); END IF;
 IF outcome='failure_observed' AND (c.terminal_proof->>'status' IS DISTINCT FROM 'failed'
 OR marker->>'claim_id' IS DISTINCT FROM p_claim_id::text OR o.remotion_job_id IS DISTINCT FROM c.job_id
 OR o.render_status IS DISTINCT FROM 'Failed') THEN RETURN jsonb_build_object('accepted',false,'reason','qa_failure_proof_invalid'); END IF;
 IF outcome='superseded' AND marker->>'claim_id'=p_claim_id::text AND o.remotion_job_id=c.job_id
 THEN RETURN jsonb_build_object('accepted',false,'reason','qa_superseded_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET qa_checked_at=clock_timestamp(),qa_receipt=p_receipt WHERE claim_id=p_claim_id;
 RETURN jsonb_build_object('accepted',true,'receipt',p_receipt);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4403_record_render_qa(uuid,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_record_render_qa(uuid,jsonb,jsonb,jsonb) TO service_role;
COMMIT;

 THEN RAISE EXCEPTION '4403 durable claim marker cannot be removed or malformed' USING ERRCODE='23514'; END IF;
 IF old_marker IS NOT NULL AND old_marker NOT IN ('null'::jsonb,'""'::jsonb)
 AND old_marker->>'state' IS DISTINCT FROM 'settled'
 AND old_marker->>'claim_id' IS DISTINCT FROM new_marker->>'claim_id'
 THEN RAISE EXCEPTION '4403 durable claim cannot be replaced' USING ERRCODE='23514'; END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403
 WHERE claim_id=(new_marker->>'claim_id')::uuid AND output_id=OLD.id;
 IF NOT FOUND OR NEW.id IS DISTINCT FROM OLD.id OR new_marker->>'state' IS DISTINCT FROM c.state
 THEN RAISE EXCEPTION '4403 durable ledger binding unverified' USING ERRCODE='23514'; END IF;
 IF c.state IN ('claimed','attached') THEN
   IF before_bag->'Studio_Selected_Photo_Render_Claim' IS DISTINCT FROM after_bag->'Studio_Selected_Photo_Render_Claim'
   OR before_bag->'Studio_Scoped_Mix_4324' IS DISTINCT FROM after_bag->'Studio_Scoped_Mix_4324'
   OR NEW.final_file_url IS DISTINCT FROM OLD.final_file_url
   OR NEW.studio_preview_url IS DISTINCT FROM OLD.studio_preview_url
   OR before_bag->'Final_File_ID' IS DISTINCT FROM after_bag->'Final_File_ID'
   OR before_bag->'Studio_Preview_R2_Key' IS DISTINCT FROM after_bag->'Studio_Preview_R2_Key'
   THEN RAISE EXCEPTION '4403 competing launch or artifact mutation fenced' USING ERRCODE='23514'; END IF;
 END IF;
 IF c.state='claimed' THEN
   IF coalesce(NEW.remotion_job_id,'')<>'' OR coalesce(after_bag->>'Remotion_Status_URL','')<>''
   OR NEW.remotion_props IS DISTINCT FROM OLD.remotion_props
   THEN RAISE EXCEPTION '4403 unconfirmed provider binding fenced' USING ERRCODE='23514'; END IF;
 ELSE
   IF NEW.remotion_job_id IS DISTINCT FROM c.job_id OR new_marker->>'job_id' IS DISTINCT FROM c.job_id
   OR new_marker->>'status_url' IS DISTINCT FROM c.status_url
   OR after_bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url
   OR after_bag->>'Render_Server_URL' IS DISTINCT FROM c.render_url
   OR NEW.remotion_props IS DISTINCT FROM c.payload
   THEN RAISE EXCEPTION '4403 exact provider binding fenced' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION public.studio_4403_guard_output_claim() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER studio_4403_guard_output_claim BEFORE UPDATE ON public.platform_outputs
 FOR EACH ROW EXECUTE FUNCTION public.studio_4403_guard_output_claim();

-- Stable, narrow render source identity. Compatibility bag can change for
-- unrelated metadata; source-relevant fields must not change across launch.
CREATE FUNCTION public.studio_4403_render_source(p_row jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $fn$
 SELECT jsonb_build_object('typed', coalesce((
   SELECT jsonb_object_agg(k,p_row->k)
   FROM unnest(ARRAY['id','content_item_id','content_profile_id','platform','studio_output_type',
    'platform_output_type','aspect_ratio','output_filename','render_clip_list',
    'render_clip_list_text','creative_render_manifest','creative_render_manifest_text',
    'render_total_frames','selected_assets','voiceover_url','music_url',
    'voiceover_render_volume','music_volume','music_ducked_volume','music_ducking_enabled',
    'music_duck_fade_frames','video_duration_seconds_override','studio_effective_voiceover_mode',
    'studio_effective_background_music_mode','asset_set_revision','thumbnail_url']) k
 ),'{}'::jsonb),'bag',coalesce((
   SELECT jsonb_object_agg(k,p_row->'error_messages'->k)
   FROM unnest(ARRAY['Composition_ID','Studio_Story_Voiceover_Receipt_JSON',
    'Studio_Scoped_Mix_4324','Studio_Creative_Revision','Studio_Render_Package_Revision',
    'Render_Clip_List_JSON','Creative_Render_Manifest_JSON','Render_Total_Frames',
    'Voiceover_URL','Music_URL','Voiceover_Render_Volume','Music_Volume',
    'Music_Ducked_Volume','Music_Ducking_Enabled','Music_Duck_Fade_Frames',
    'Studio_Effective_Voiceover_Mode','Studio_Effective_Background_Music_Mode',
    'Studio_Selected_Photo_Render_Claim','Studio_Render_Review_Hold_ID','Studio_Creative_Settings_JSON',
    'Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner',
    'Studio_Render_Review_Session_ID','Studio_Render_Review_Hold_Active','Timing_Timeline_JSON',
    'Voiceover_Volume','Video_Duration_Seconds_Override','Output_Notes','Studio_Output_Directives_JSON',
    'Studio_Story_Voiceover_Receipt_JSON','Studio_Visual_Integrity_Receipt_JSON']) k
 ),'{}'::jsonb));
$fn$;
REVOKE ALL ON FUNCTION public.studio_4403_render_source(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_render_source(jsonb) TO service_role;

-- All mutations lock the exact output first, then its immutable claim.
-- A timed-out POST may have committed; a different token can never replace it.
-- Expiry alone is never evidence that the renderer subprocess exited.
CREATE FUNCTION public.studio_4403_render_claim(
 p_output_id uuid,p_claim_id uuid,p_expected_output jsonb,p_group_key text,
 p_payload jsonb,p_phase text,p_job_id text DEFAULT NULL,
 p_status_url text DEFAULT NULL,p_render_url text DEFAULT NULL,p_terminal_proof jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 bag jsonb; proof_state text; source jsonb; k text;
BEGIN
 IF p_output_id IS NULL OR p_claim_id IS NULL
 OR p_phase IS NULL OR p_phase NOT IN ('claim','attach','settle')
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
 OR octet_length(p_payload::text)>1048576
 OR (p_group_key IS NOT NULL AND (char_length(p_group_key)<1 OR char_length(p_group_key)>256))
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_claim_input'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output THEN
   RETURN jsonb_build_object('accepted',false,'reason','output_changed'); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF jsonb_typeof(bag) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_output_bag'); END IF;
 source:=public.studio_4403_render_source(to_jsonb(o));
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id FOR UPDATE;
 IF FOUND AND (c.output_id IS DISTINCT FROM p_output_id OR c.group_key IS DISTINCT FROM p_group_key
   OR c.payload IS DISTINCT FROM p_payload) THEN
   RETURN jsonb_build_object('accepted',false,'reason','claim_identity_conflict'); END IF;

 IF p_phase='claim' THEN
   IF coalesce(o.remotion_job_id,'')<>'' OR coalesce(bag->>'Remotion_Status_URL','')<>''
   OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(bag->>'Final_File_ID','')<>''
   OR o.render_status IS NULL OR o.render_status NOT IN ('Ready for Render','Waiting in Render Queue')
   OR o.output_status IS DISTINCT FROM 'In Production'
   OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
   OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
   OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
   OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
   OR coalesce(o.publish_hold_reason,'')<>'' OR o.do_not_publish IS TRUE
   OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
   OR coalesce(bag->>'Studio_Review_Hold_ID','')<>'' OR coalesce(bag->>'Studio_Review_Hold_Owner','')<>''
   OR coalesce(bag->>'Studio_Render_Review_Hold_Owner','')<>'' OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
   OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
   OR coalesce(bag->>'Studio_Selected_Photo_Render_Claim','') NOT IN ('','null')
   OR coalesce(bag->>'Studio_Scoped_Mix_4324','') NOT IN ('','null')
   OR coalesce(bag->>'Studio_Render_Review_Hold_ID','')<>''
   OR coalesce(p_payload->>'filename','')='' OR p_payload->>'filename' IS DISTINCT FROM o.output_filename
   THEN RETURN jsonb_build_object('accepted',false,'reason','output_not_eligible'); END IF;
   FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
    'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID'] LOOP
     IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
     IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   -- Callers use the established shared-render grouping. Bind every supplied
   -- group to its canonical content parent; a claim must not fence another parent.
   IF p_group_key IS NOT NULL AND (o.content_item_id IS NULL OR p_group_key NOT LIKE o.content_item_id::text||'|%') THEN
     RETURN jsonb_build_object('accepted',false,'reason','group_identity_conflict'); END IF;
   IF c.claim_id IS NOT NULL THEN
     IF c.state='claimed' AND c.source_snapshot=source
       AND bag->'Studio_R4_Render_Claim_4403'->>'claim_id'=p_claim_id::text
       AND bag->'Studio_R4_Render_Claim_4403'->>'state'='claimed' THEN
       RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true);
     END IF;
     RETURN jsonb_build_object('accepted',false,'reason','claim_not_launchable');
   END IF;
   INSERT INTO public.studio_render_claims_4403(claim_id,output_id,group_key,source_snapshot,payload)
   VALUES(p_claim_id,p_output_id,p_group_key,source,p_payload) ON CONFLICT DO NOTHING RETURNING * INTO c;
   IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_contended'); END IF;
   UPDATE public.platform_outputs SET updated_at=clock_timestamp(),
     error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
       'claim_id',p_claim_id,'state','claimed')) WHERE id=p_output_id;
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
 END IF;
 IF c.claim_id IS NULL THEN RETURN jsonb_build_object('accepted',false,'reason','claim_missing'); END IF;
 IF p_phase='attach' THEN
   IF coalesce(p_job_id,'') !~ '^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$'
   OR p_status_url IS DISTINCT FROM 'http://127.0.0.1:3333/status/'||p_job_id
   OR coalesce(p_render_url,'') !~ ('^http://127[.]0[.]0[.]1:3333/out/managed-v1-'||p_job_id||'-[a-f0-9]{32}[.]mp4$')
   THEN RETURN jsonb_build_object('accepted',false,'reason','provider_receipt_invalid'); END IF;
   IF c.state='attached' AND c.job_id=p_job_id AND c.status_url=p_status_url AND c.render_url=p_render_url
    AND o.remotion_job_id=p_job_id AND bag->>'Remotion_Status_URL'=p_status_url
    AND bag->'Studio_R4_Render_Claim_4403'->>'claim_id'=p_claim_id::text AND o.remotion_props=p_payload THEN
      RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true);
   END IF;
   IF c.state<>'claimed' OR c.source_snapshot IS DISTINCT FROM source
   OR bag->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM p_claim_id::text
   OR bag->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'claimed'
   OR coalesce(o.remotion_job_id,'')<>'' OR coalesce(bag->>'Remotion_Status_URL','')<>''
   OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
   OR o.render_status IS NULL OR o.render_status NOT IN ('Ready for Render','Waiting in Render Queue')
   OR o.output_status IS DISTINCT FROM 'In Production'
   OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
   OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
   OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
   OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
   OR coalesce(o.publish_hold_reason,'')<>'' OR o.do_not_publish IS TRUE
   OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
   OR coalesce(bag->>'Studio_Review_Hold_ID','')<>'' OR coalesce(bag->>'Studio_Review_Hold_Owner','')<>''
   OR coalesce(bag->>'Studio_Render_Review_Hold_Owner','')<>'' OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
   OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
   THEN RETURN jsonb_build_object('accepted',false,'reason','claim_source_changed'); END IF;
   FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
    'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID'] LOOP
     IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
     IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
   END LOOP;
   UPDATE public.studio_render_claims_4403 SET state='attached',job_id=p_job_id,status_url=p_status_url,
    render_url=p_render_url,attached_at=clock_timestamp() WHERE claim_id=p_claim_id RETURNING * INTO c;
   UPDATE public.platform_outputs SET remotion_job_id=p_job_id,render_status='Rendering',
    remotion_props=p_payload,updated_at=clock_timestamp(),
    error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
     'claim_id',p_claim_id,'state','attached','job_id',p_job_id,'status_url',p_status_url),
     'Remotion_Status_URL',p_status_url,'Render_Server_URL',p_render_url,'Remotion_Error_Message','','Final_File_Error_Message','',
     'Studio_Media_Contract_Receipt_JSON','','Render_Status','','Remotion_Job_ID','')
    WHERE id=p_output_id;
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
 END IF;

 -- Settle only with the exact keyed provider terminal proof and canonical
 -- terminal writeback. Caller must have authenticated the journal before RPC.
 -- Do not turn a missing process or elapsed time into a terminal proof.
 proof_state:=p_terminal_proof->>'status';
 IF jsonb_typeof(p_terminal_proof) IS DISTINCT FROM 'object'
 OR p_terminal_proof->'ok' IS DISTINCT FROM 'true'::jsonb
 OR p_terminal_proof->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
 OR p_terminal_proof->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR p_terminal_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_job_id IS DISTINCT FROM c.job_id OR p_status_url IS DISTINCT FROM c.status_url
 OR p_render_url IS DISTINCT FROM c.render_url
 OR proof_state IS NULL OR proof_state NOT IN ('completed','failed')
 OR p_terminal_proof->>'filename' IS DISTINCT FROM split_part(c.render_url,'/',5)
 OR (proof_state='failed' AND p_terminal_proof->'artifact' IS DISTINCT FROM 'null'::jsonb)
 THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_proof_invalid'); END IF;
 IF c.state='settled' AND c.terminal_proof=p_terminal_proof THEN
   RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',true); END IF;
 IF c.state<>'attached' OR o.remotion_job_id IS DISTINCT FROM c.job_id
 OR bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url
 OR (proof_state='completed' AND (o.render_status IS DISTINCT FROM 'Rendered'
    OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
    OR coalesce(p_terminal_proof->'artifact'->>'sha256','') !~ '^[a-f0-9]{64}$'
    OR CASE WHEN jsonb_typeof(p_terminal_proof->'artifact'->'size_bytes')='number'
        THEN (p_terminal_proof->'artifact'->>'size_bytes')::numeric NOT BETWEEN 1001 AND 1073741824
          OR (p_terminal_proof->'artifact'->>'size_bytes')::numeric <> trunc((p_terminal_proof->'artifact'->>'size_bytes')::numeric)
        ELSE true END))
 OR (proof_state='failed' AND o.render_status IS DISTINCT FROM 'Failed')
 THEN RETURN jsonb_build_object('accepted',false,'reason','canonical_terminal_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=clock_timestamp(),terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET updated_at=clock_timestamp(),
 error_messages=bag||jsonb_build_object('Studio_R4_Render_Claim_4403',jsonb_build_object(
  'claim_id',p_claim_id,'state','settled','job_id',p_job_id,'status_url',p_status_url)) WHERE id=p_output_id;
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'replayed',false);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4403_render_claim(uuid,uuid,jsonb,text,jsonb,text,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_render_claim(uuid,uuid,jsonb,text,jsonb,text,text,text,text,jsonb) TO service_role;
-- Atomic ordinary R5 reserve/finalize/fail. This reuses the exact claim,
-- prevents duplicate Drive creation, and never advances to publishing.
CREATE FUNCTION public.studio_4403_render_harvest(
 p_output_id uuid,p_claim_id uuid,p_expected_output jsonb,p_phase text,
 p_terminal_proof jsonb DEFAULT NULL,p_reservation jsonb DEFAULT NULL,
 p_media_proof jsonb DEFAULT NULL,p_preview_key text DEFAULT NULL,p_preview_url text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 bag jsonb; artifact jsonb; k text; file_id text; drive_url text; completed_at timestamptz;
BEGIN
 IF p_output_id IS NULL OR p_claim_id IS NULL OR p_phase IS NULL
 OR p_phase NOT IN ('verify','reserve','finalize','fail')
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_harvest_input'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output THEN
 RETURN jsonb_build_object('accepted',false,'reason','output_changed'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id AND output_id=p_output_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_missing'); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 IF c.state IS DISTINCT FROM 'attached' OR o.remotion_job_id IS DISTINCT FROM c.job_id
 OR o.remotion_props IS DISTINCT FROM c.payload
 OR bag->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url
 OR bag->>'Render_Server_URL' IS DISTINCT FROM c.render_url
 OR bag->'Studio_R4_Render_Claim_4403'->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR bag->'Studio_R4_Render_Claim_4403'->>'state' IS DISTINCT FROM 'attached'
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(o))
 OR o.render_status IS DISTINCT FROM 'Rendering' OR o.output_status IS DISTINCT FROM 'In Production'
 OR lower(coalesce(o.review_status,'')) IN ('approved','final approved')
 OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
 OR o.studio_scheduled_at IS NOT NULL OR o.auto_publish_enabled IS TRUE
 OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
 OR coalesce(o.publish_hold_reason,'')<>'' OR o.do_not_publish IS TRUE
 OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
 OR coalesce(bag->>'Studio_Render_Review_Hold_Active','false')='true'
 OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending','Ready to Publish')
 OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>'' OR coalesce(bag->>'Final_File_ID','')<>''
 THEN RETURN jsonb_build_object('accepted',false,'reason','canonical_harvest_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At',
 'Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Render_Review_Hold_Owner','Studio_Review_Hold_Owner'] LOOP
 IF coalesce(bag->>k,'')<>'' THEN RETURN jsonb_build_object('accepted',false,'reason','provider_or_hold_fence'); END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count'] LOOP
 IF coalesce(bag->>k,'0') NOT IN ('','0') THEN RETURN jsonb_build_object('accepted',false,'reason','provider_activity'); END IF;
 END LOOP;
 IF p_phase='verify' THEN RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o)); END IF;
 IF jsonb_typeof(p_terminal_proof) IS DISTINCT FROM 'object'
 OR p_terminal_proof->'ok' IS DISTINCT FROM 'true'::jsonb
 OR p_terminal_proof->>'schema' IS DISTINCT FROM 'studio.selected-photo-terminal.1'
 OR p_terminal_proof->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR p_terminal_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_terminal_proof->>'filename' IS DISTINCT FROM split_part(c.render_url,'/',5)
 THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_proof_invalid'); END IF;
 completed_at:=clock_timestamp();
 IF p_phase='fail' THEN
 IF p_terminal_proof->>'status' IS DISTINCT FROM 'failed'
 OR p_terminal_proof->'artifact' IS DISTINCT FROM 'null'::jsonb
 OR c.artifact_reservation IS NOT NULL THEN RETURN jsonb_build_object('accepted',false,'reason','terminal_failure_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=completed_at,terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET render_status='Failed',updated_at=completed_at,
 error_messages=bag||jsonb_build_object('Render_Status','','Remotion_Error_Message','Keyed renderer reported a verified terminal failure',
 'Final_File_Error_Message','Render failed before artifact upload',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',p_claim_id,'state','settled','job_id',c.job_id,'status_url',c.status_url))
 WHERE id=p_output_id RETURNING * INTO o;
 ELSE
 artifact:=p_terminal_proof->'artifact';
 IF p_terminal_proof->>'status' IS DISTINCT FROM 'completed' OR jsonb_typeof(artifact) IS DISTINCT FROM 'object'
 OR coalesce(artifact->>'sha256','') !~ '^[a-f0-9]{64}$'
 OR (CASE WHEN jsonb_typeof(artifact->'size_bytes')='number'
   THEN (artifact->>'size_bytes')::numeric NOT BETWEEN 1001 AND 1073741824
      OR (artifact->>'size_bytes')::numeric<>trunc((artifact->>'size_bytes')::numeric)
   ELSE true END)
 OR jsonb_typeof(p_reservation) IS DISTINCT FROM 'object'
 OR p_reservation->>'sha256' IS DISTINCT FROM artifact->>'sha256'
 OR p_reservation->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR p_reservation->>'filename' IS DISTINCT FROM o.output_filename
 OR coalesce(p_reservation->>'folder_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
 OR coalesce(p_reservation->>'drive_id','') !~ '^[A-Za-z0-9_-]{10,200}$'
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_reservation_invalid'); END IF;
 IF c.artifact_reservation IS NOT NULL AND c.artifact_reservation IS DISTINCT FROM p_reservation
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_reservation_conflict'); END IF;
 IF p_phase='reserve' THEN
 UPDATE public.studio_render_claims_4403 SET artifact_reservation=p_reservation WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET final_file_storage_status='Uploading',updated_at=completed_at,
 error_messages=bag||jsonb_build_object('Final_File_Storage_Status','Uploading')
 WHERE id=p_output_id RETURNING * INTO o;
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o)); END IF;
 file_id:=p_reservation->>'drive_id';
 IF c.artifact_reservation IS DISTINCT FROM p_reservation OR o.final_file_storage_status IS DISTINCT FROM 'Uploading'
 OR jsonb_typeof(p_media_proof) IS DISTINCT FROM 'object' OR octet_length(p_media_proof::text)>65536
 OR p_media_proof->>'version' IS DISTINCT FROM '1' OR p_media_proof->>'job_id' IS DISTINCT FROM c.job_id
 OR p_media_proof->>'drive_file_id' IS DISTINCT FROM file_id OR p_media_proof->>'preview_url' IS DISTINCT FROM p_preview_url
 OR p_media_proof->>'sha256' IS DISTINCT FROM artifact->>'sha256' OR p_media_proof->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR jsonb_typeof(p_media_proof->'contract') IS DISTINCT FROM 'object' OR jsonb_typeof(p_media_proof->'encoded') IS DISTINCT FROM 'object'
 OR p_media_proof->'renderer_terminal_proof' IS DISTINCT FROM p_terminal_proof
 OR p_media_proof->'r2_preview_proof'->>'schema' IS DISTINCT FROM 'studio.r2-render-preview.1'
 OR p_media_proof->'r2_preview_proof'->>'key' IS DISTINCT FROM p_preview_key
 OR p_media_proof->'r2_preview_proof'->>'sha256' IS DISTINCT FROM artifact->>'sha256'
 OR p_media_proof->'r2_preview_proof'->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR coalesce(p_preview_key,'') !~ '^studio/previews/rec[A-Za-z0-9]{14}/jobs/job-[A-Za-z0-9-]+[.]mp4$'
 OR p_preview_key IS DISTINCT FROM 'studio/previews/'||(to_jsonb(o)->>'airtable_record_id')||'/jobs/'||c.job_id||'.mp4'
 OR coalesce(p_preview_url,'') !~ '^https://'
 OR right(p_preview_url,char_length(p_preview_key)+1) IS DISTINCT FROM '/'||p_preview_key
 THEN RETURN jsonb_build_object('accepted',false,'reason','artifact_finalization_unverified'); END IF;
 drive_url:='https://drive.google.com/file/d/'||file_id||'/view';
 UPDATE public.studio_render_claims_4403 SET state='settled',settled_at=completed_at,terminal_proof=p_terminal_proof
 WHERE claim_id=p_claim_id RETURNING * INTO c;
 UPDATE public.platform_outputs SET final_file_url=drive_url,studio_preview_url=p_preview_url,
 final_file_storage_status='Uploaded',render_status='Rendered',output_status='Ready for Review',
 review_status=CASE WHEN lower(coalesce(o.review_status,''))='changes requested' THEN 'Review Sent' ELSE o.review_status END,
 updated_at=completed_at,error_messages=bag||jsonb_build_object(
 'Final_File_Error_Message','','Remotion_Error_Message','','Final_File_ID',file_id,
 'Output_URL',drive_url,'Studio_Preview_R2_Key',p_preview_key,'Studio_Preview_Updated_At',completed_at,
 'Studio_Media_Contract_Receipt_JSON',p_media_proof::text,'Final_File_URL','','Studio_Preview_URL','',
 'Render_Status','','Output_Status','','Review_Status','','Final_File_Storage_Status','Uploaded',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',p_claim_id,'state','settled','job_id',c.job_id,'status_url',c.status_url))
 WHERE id=p_output_id RETURNING * INTO o;
 END IF;
 
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(c),'output',to_jsonb(o));
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4403_render_harvest(uuid,uuid,jsonb,text,jsonb,jsonb,jsonb,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_render_harvest(uuid,uuid,jsonb,text,jsonb,jsonb,jsonb,text,text) TO service_role;
-- Independent technical inspection receipt only. Never changes the output,
-- approval, hold, schedule, provider state or physical render claim ownership.
CREATE FUNCTION public.studio_4403_record_render_qa(
 p_claim_id uuid,p_expected_output jsonb,p_expected_terminal jsonb,p_receipt jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 oid uuid; outcome text; reason text; bag jsonb; artifact jsonb; marker jsonb;
BEGIN
 IF p_claim_id IS NULL OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_terminal) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR octet_length(p_receipt::text)>4096
 OR p_receipt->>'schema' IS DISTINCT FROM 'studio.render-qa.1'
 OR p_receipt->>'claim_id' IS DISTINCT FROM p_claim_id::text
 OR p_receipt->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 OR p_receipt->'creative_approval' IS DISTINCT FROM 'false'::jsonb
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_qa_receipt'); END IF;
 SELECT output_id INTO oid FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','claim_missing'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output THEN
 RETURN jsonb_build_object('accepted',false,'reason','qa_output_changed'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_claim_id AND output_id=oid FOR UPDATE;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.terminal_proof IS DISTINCT FROM p_expected_terminal
 OR p_receipt->>'job_id' IS DISTINCT FROM c.job_id
 OR p_receipt->>'output_id' IS DISTINCT FROM oid::text
 THEN RETURN jsonb_build_object('accepted',false,'reason','qa_claim_changed'); END IF;
 IF c.qa_checked_at IS NOT NULL THEN
 RETURN jsonb_build_object('accepted',c.qa_receipt=p_receipt,'reason','qa_already_recorded','receipt',c.qa_receipt); END IF;
 bag:=coalesce(o.error_messages,'{}'::jsonb);
 marker:=bag->'Studio_R4_Render_Claim_4403'; artifact:=c.terminal_proof->'artifact';
 outcome:=p_receipt->>'status'; reason:=p_receipt->>'reason';
 IF outcome IS NULL OR reason IS NULL OR NOT (
 (outcome='technical_verified' AND reason='independent_preview_sha256_match')
 OR (outcome='failure_observed' AND reason='renderer_terminal_failed')
 OR (outcome='superseded' AND reason='output_revision_changed')
 OR (outcome='needs_review' AND reason IN ('canonical_artifact_conflict','encoded_receipt_conflict','preview_bytes_conflict',
 'preview_verification_unavailable','preview_over_budget','terminal_receipt_conflict','output_state_changed'))
 ) THEN RETURN jsonb_build_object('accepted',false,'reason','qa_outcome_invalid'); END IF;
 IF outcome='technical_verified' AND (
 c.terminal_proof->>'status' IS DISTINCT FROM 'completed'
 OR marker->>'claim_id' IS DISTINCT FROM p_claim_id::text OR marker->>'state' IS DISTINCT FROM 'settled'
 OR o.remotion_job_id IS DISTINCT FROM c.job_id OR o.render_status IS DISTINCT FROM 'Rendered'
 OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''
 OR p_receipt->>'sha256' IS DISTINCT FROM artifact->>'sha256'
 OR p_receipt->'size_bytes' IS DISTINCT FROM artifact->'size_bytes'
 OR p_receipt->>'preview_key' IS DISTINCT FROM bag->>'Studio_Preview_R2_Key'
 OR p_receipt->'preview_bytes_verified' IS DISTINCT FROM 'true'::jsonb
 ) THEN RETURN jsonb_build_object('accepted',false,'reason','qa_positive_proof_invalid'); END IF;
 IF outcome='failure_observed' AND (c.terminal_proof->>'status' IS DISTINCT FROM 'failed'
 OR marker->>'claim_id' IS DISTINCT FROM p_claim_id::text OR o.remotion_job_id IS DISTINCT FROM c.job_id
 OR o.render_status IS DISTINCT FROM 'Failed') THEN RETURN jsonb_build_object('accepted',false,'reason','qa_failure_proof_invalid'); END IF;
 IF outcome='superseded' AND marker->>'claim_id'=p_claim_id::text AND o.remotion_job_id=c.job_id
 THEN RETURN jsonb_build_object('accepted',false,'reason','qa_superseded_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET qa_checked_at=clock_timestamp(),qa_receipt=p_receipt WHERE claim_id=p_claim_id;
 RETURN jsonb_build_object('accepted',true,'receipt',p_receipt);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4403_record_render_qa(uuid,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_record_render_qa(uuid,jsonb,jsonb,jsonb) TO service_role;
COMMIT;
