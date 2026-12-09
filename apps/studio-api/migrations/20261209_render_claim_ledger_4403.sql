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
ALTER TABLE public.studio_render_claims_4403 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.studio_render_claims_4403 FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.studio_render_claims_4403 TO service_role;
CREATE POLICY studio_4403_service_role_only ON public.studio_render_claims_4403 TO service_role USING (true) WITH CHECK (true);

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
    'Voiceover_Volume','Video_Duration_Seconds_Override','Output_Notes']) k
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
COMMIT;
