-- #4403 durable execution receipts; platform_outputs remains the queue.
-- This schema carries no queue ranking, scheduler or publishing authority.
BEGIN;
CREATE TABLE public.studio_render_claims_4403 (
 claim_id uuid PRIMARY KEY,
 retry_of uuid UNIQUE REFERENCES public.studio_render_claims_4403(claim_id),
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
 OR coalesce(new_marker->>'claim_id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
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

-- A single transaction-scoped group fence shared by ordinary and versioned
-- selected-photo admissions. No second scheduling queue or extra long lease.
-- Existing selected-photo RPC retains its own revision/hold authorization.
CREATE FUNCTION public.studio_4403_guard_shared_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $group$
DECLARE before_bag jsonb:=coalesce(OLD.error_messages,'{}'::jsonb);
 after_bag jsonb:=coalesce(NEW.error_messages,'{}'::jsonb);
 ordinary jsonb; selected jsonb; previous jsonb; g text; old_group text; owner_id uuid;
BEGIN
 ordinary:=after_bag->'Studio_R4_Render_Claim_4403';
 selected:=after_bag->'Studio_Selected_Photo_Render_Claim';
 previous:=before_bag->'Studio_Selected_Photo_Render_Claim';
 old_group:=OLD.remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key';
 -- Preserve the exact selected-photo group through claim/attach and harvest.
 -- A completed prior artifact may be independently revised by its existing
 -- versioned workflow. A mere status change is not a release receipt.
 IF old_group IS NOT NULL AND previous->>'state' IN ('claimed','attached')
 AND (OLD.render_status IS DISTINCT FROM 'Rendered' OR coalesce(OLD.final_file_url,'')=''
      OR coalesce(OLD.studio_preview_url,'')='') THEN
   IF selected->>'claim_id' IS DISTINCT FROM previous->>'claim_id'
   OR selected->>'state' NOT IN ('claimed','attached')
   OR selected->>'state' IS NULL
   OR NEW.content_item_id IS DISTINCT FROM OLD.content_item_id
   OR NEW.remotion_props->'studio_selected_photo_admission_v1' IS DISTINCT FROM OLD.remotion_props->'studio_selected_photo_admission_v1'
   OR (previous->>'state'='attached' AND selected IS DISTINCT FROM previous)
   THEN RAISE EXCEPTION '4403 unresolved selected-photo group identity cannot be replaced' USING ERRCODE='23514'; END IF;
 END IF;
 IF ordinary->>'state'='claimed' AND ordinary IS DISTINCT FROM before_bag->'Studio_R4_Render_Claim_4403' THEN
   SELECT group_key INTO g FROM public.studio_render_claims_4403
   WHERE output_id=NEW.id AND claim_id=(ordinary->>'claim_id')::uuid AND state='claimed';
 ELSIF selected->>'state'='claimed' AND selected IS DISTINCT FROM previous THEN
   g:=NEW.remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key';
   IF g IS NOT NULL AND NEW.remotion_props->'studio_selected_photo_admission_v1'->>'claim_id'
      IS DISTINCT FROM selected->>'claim_id'
   THEN RAISE EXCEPTION '4403 selected-photo group claim binding mismatch' USING ERRCODE='23514'; END IF;
 ELSE
   RETURN NEW;
 END IF;
 -- Independent Story/isolated/first-frame/reservation-only paths have no
 -- shared group. Legacy selected-photo claims created before trial rollout
 -- must be inventoried/drained by the protected activation gate.
 IF g IS NULL THEN RETURN NEW; END IF;
 IF NEW.content_item_id IS NULL OR g NOT LIKE NEW.content_item_id::text||'|%'
 OR char_length(g)>256
 THEN RAISE EXCEPTION '4403 shared group parent mismatch' USING ERRCODE='23514'; END IF;
 -- Do not wait on another transaction while holding the output row lock.
 -- Contention is a bounded defer; retry the original canonical queue later.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(g,4403))
 THEN RAISE EXCEPTION '4403 shared group transaction contended' USING ERRCODE='55P03'; END IF;
 SELECT output_id INTO owner_id FROM public.studio_render_claims_4403
 WHERE group_key=g AND state IN ('claimed','attached') AND output_id<>NEW.id LIMIT 1;
 IF FOUND THEN RAISE EXCEPTION '4403 shared group has ordinary owner' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs p
 WHERE p.content_item_id=NEW.content_item_id AND p.id<>NEW.id
 AND p.remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key'=g
 AND p.error_messages->'Studio_Selected_Photo_Render_Claim'->>'state' IN ('claimed','attached')
 AND (p.render_status IS DISTINCT FROM 'Rendered' OR coalesce(p.final_file_url,'')=''
   OR coalesce(p.studio_preview_url,'')=''))
 THEN RAISE EXCEPTION '4403 shared group has selected-photo owner' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $group$;
REVOKE ALL ON FUNCTION public.studio_4403_guard_shared_group() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER studio_4403_guard_shared_group BEFORE UPDATE ON public.platform_outputs
 FOR EACH ROW EXECUTE FUNCTION public.studio_4403_guard_shared_group();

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
 OR (outcome='failure_observed' AND reason='renderer_memory_exhausted' AND c.terminal_proof->>'recovery_class'='memory_exhausted')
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
 IF outcome='superseded' AND (coalesce(marker->>'claim_id','')='' OR coalesce(o.remotion_job_id,'')=''
 OR (marker->>'claim_id'=p_claim_id::text AND o.remotion_job_id=c.job_id))
 THEN RETURN jsonb_build_object('accepted',false,'reason','qa_superseded_unverified'); END IF;
 UPDATE public.studio_render_claims_4403 SET qa_checked_at=clock_timestamp(),qa_receipt=p_receipt WHERE claim_id=p_claim_id;
 RETURN jsonb_build_object('accepted',true,'receipt',p_receipt);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4403_record_render_qa(uuid,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_record_render_qa(uuid,jsonb,jsonb,jsonb) TO service_role;
-- One immutable evidence row per shared output and source attempt; not an
-- execution queue. The existing Quality tick consumes this alongside claims.
CREATE TABLE public.studio_shared_render_qa_4403 (
 target_id uuid NOT NULL REFERENCES public.platform_outputs(id),
 source_claim_id uuid NOT NULL REFERENCES public.studio_render_claims_4403(claim_id),
 source_id uuid NOT NULL REFERENCES public.platform_outputs(id),
 target_snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 qa_checked_at timestamptz, qa_receipt jsonb,
 PRIMARY KEY(target_id,source_claim_id),
 CHECK ((qa_checked_at IS NULL AND qa_receipt IS NULL) OR
        (qa_checked_at IS NOT NULL AND jsonb_typeof(qa_receipt)='object'))
);
CREATE INDEX studio_4403_shared_pending_qa ON public.studio_shared_render_qa_4403(created_at,target_id) WHERE qa_checked_at IS NULL;
ALTER TABLE public.studio_shared_render_qa_4403 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.studio_shared_render_qa_4403 FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.studio_shared_render_qa_4403 TO service_role;
CREATE POLICY studio_4403_shared_qa_service ON public.studio_shared_render_qa_4403 TO service_role USING (true) WITH CHECK (true);

-- Atomic reuse of a completed ordinary render; source and target are both
-- exact canonical snapshots. No client-supplied media URL or publish state.
CREATE FUNCTION public.studio_4403_share_render(
 p_source_id uuid,p_target_id uuid,p_expected_source jsonb,p_expected_target jsonb,p_group_key text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $share$
DECLARE src public.platform_outputs%ROWTYPE; dst public.platform_outputs%ROWTYPE;
 c public.studio_render_claims_4403%ROWTYPE; sb jsonb; db jsonb; marker jsonb; media jsonb; k text;
BEGIN
 IF p_source_id IS NULL OR p_target_id IS NULL OR p_source_id=p_target_id
 OR jsonb_typeof(p_expected_source) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_target) IS DISTINCT FROM 'object'
 OR coalesce(p_group_key,'')='' THEN RETURN jsonb_build_object('accepted',false,'reason','invalid_share_input'); END IF;
 -- Deterministic row order even when two Producers contend.
 PERFORM id FROM public.platform_outputs WHERE id IN (p_source_id,p_target_id) ORDER BY id FOR UPDATE;
 SELECT * INTO src FROM public.platform_outputs WHERE id=p_source_id;
 SELECT * INTO dst FROM public.platform_outputs WHERE id=p_target_id;
 IF src.id IS NULL OR dst.id IS NULL OR to_jsonb(src) IS DISTINCT FROM p_expected_source
 OR to_jsonb(dst) IS DISTINCT FROM p_expected_target THEN
 RETURN jsonb_build_object('accepted',false,'reason','share_snapshot_changed'); END IF;
 sb:=coalesce(src.error_messages,'{}'::jsonb); db:=coalesce(dst.error_messages,'{}'::jsonb);
 marker:=sb->'Studio_R4_Render_Claim_4403';
 IF marker->>'state' IS DISTINCT FROM 'settled' OR coalesce(marker->>'claim_id','')=''
 OR src.content_item_id IS NULL OR src.content_item_id IS DISTINCT FROM dst.content_item_id
 OR src.content_profile_id IS DISTINCT FROM dst.content_profile_id
 OR p_group_key NOT LIKE src.content_item_id::text||'|%'
 OR src.render_status IS DISTINCT FROM 'Rendered' OR src.final_file_storage_status IS DISTINCT FROM 'Uploaded'
 OR coalesce(src.final_file_url,'')='' OR coalesce(src.studio_preview_url,'')=''
 OR coalesce(sb->>'Final_File_ID','')='' OR coalesce(sb->>'Studio_Preview_R2_Key','')=''
 OR coalesce(sb->>'Composition_ID','')='' OR sb->>'Composition_ID' IS DISTINCT FROM db->>'Composition_ID'
 OR coalesce(to_jsonb(src)->>'aspect_ratio','') NOT IN ('9:16','9x16')
 OR coalesce(to_jsonb(dst)->>'aspect_ratio','') NOT IN ('9:16','9x16')
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_source_or_group_unverified'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE output_id=src.id
 AND claim_id=(marker->>'claim_id')::uuid FOR UPDATE;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.group_key IS DISTINCT FROM p_group_key
 OR c.job_id IS DISTINCT FROM src.remotion_job_id OR c.job_id IS DISTINCT FROM marker->>'job_id'
 OR c.status_url IS DISTINCT FROM sb->>'Remotion_Status_URL'
 OR c.render_url IS DISTINCT FROM sb->>'Render_Server_URL'
 OR c.payload IS DISTINCT FROM src.remotion_props
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(src))
 OR c.terminal_proof->>'status' IS DISTINCT FROM 'completed'
 OR c.artifact_reservation->>'drive_id' IS DISTINCT FROM sb->>'Final_File_ID'
 OR src.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||(sb->>'Final_File_ID')||'/view'
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_claim_unverified'); END IF;
 media:=(sb->>'Studio_Media_Contract_Receipt_JSON')::jsonb;
 IF media->>'job_id' IS DISTINCT FROM c.job_id
 OR media->'renderer_terminal_proof' IS DISTINCT FROM c.terminal_proof
 OR media->>'sha256' IS DISTINCT FROM c.terminal_proof->'artifact'->>'sha256'
 OR media->'size_bytes' IS DISTINCT FROM c.terminal_proof->'artifact'->'size_bytes'
 OR media->>'preview_url' IS DISTINCT FROM src.studio_preview_url
 OR media->'r2_preview_proof'->>'key' IS DISTINCT FROM sb->>'Studio_Preview_R2_Key'
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_media_unverified'); END IF;
 IF dst.output_status IS DISTINCT FROM 'In Production'
 OR coalesce(dst.render_status,'') NOT IN ('','Ready for Render','Waiting in Render Queue')
 OR coalesce(dst.review_status,'') NOT IN ('','Pending Review','Changes Requested')
 OR coalesce(dst.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR dst.production_approved_at IS NOT NULL OR dst.studio_scheduled_at IS NOT NULL OR dst.published_at IS NOT NULL
 OR dst.auto_publish_enabled IS TRUE OR dst.do_not_publish IS TRUE OR coalesce(dst.publish_hold_reason,'')<>''
 OR coalesce(dst.platform_post_url,'')<>'' OR coalesce(dst.test_run_id,'')<>''
 OR coalesce(to_jsonb(dst)->>'publish_asset_url','')<>''
 OR coalesce(dst.remotion_job_id,'')<>'' OR coalesce(dst.final_file_url,'')<>'' OR coalesce(dst.studio_preview_url,'')<>''
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE output_id=dst.id AND state IN ('claimed','attached'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_target_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['Studio_R4_Render_Claim_4403','Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner',
 'Remotion_Status_URL','Final_File_ID','Studio_Preview_R2_Key','Platform_Post_ID','Platform_Media_ID',
 'Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At',
 'YouTube_Video_ID','YouTube_Upload_ID','Scheduled_Post_Date','YouTube_Scheduled_Publish_At'] LOOP
 IF coalesce(db->>k,'') NOT IN ('','null') THEN RETURN jsonb_build_object('accepted',false,'reason','share_target_receipt_or_hold'); END IF;
 END LOOP;
 IF coalesce(db->>'Studio_Render_Review_Hold_Active','false')='true'
 OR coalesce(db->>'Publish_Attempt_Count','0') NOT IN ('','0')
 OR coalesce(db->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
 THEN RETURN jsonb_build_object('accepted',false,'reason','share_target_provider_activity'); END IF;
 -- The Runner has checked the complete shared-render equivalence plan on
 -- these exact snapshots. Preserve target approval/scheduling fields.
 UPDATE public.platform_outputs SET final_file_url=src.final_file_url,studio_preview_url=src.studio_preview_url,
 final_file_storage_status='Uploaded',render_status='Rendered',output_status='Ready for Review',
 review_status=CASE WHEN dst.review_status='Changes Requested' THEN 'Review Sent' ELSE dst.review_status END,
 render_clip_list=src.render_clip_list,render_total_frames=src.render_total_frames,
 remotion_props=NULL,updated_at=clock_timestamp(),error_messages=db||jsonb_build_object(
 'Final_File_ID',sb->'Final_File_ID','Output_URL',src.final_file_url,
 'Studio_Preview_R2_Key',sb->'Studio_Preview_R2_Key','Studio_Preview_Updated_At',sb->'Studio_Preview_Updated_At',
 'Studio_Media_Contract_Receipt_JSON',sb->'Studio_Media_Contract_Receipt_JSON',
 'Render_Clip_List_JSON',sb->'Render_Clip_List_JSON','Render_Total_Frames',src.render_total_frames,
 'Timing_Timeline_JSON',sb->'Timing_Timeline_JSON','Timing_Status',sb->'Timing_Status',
 'Final_File_Error_Message','','Remotion_Error_Message','','Remotion_Status_URL','','Remotion_Job_ID','',
 'Final_File_URL','','Studio_Preview_URL','','Render_Status','','Output_Status','','Review_Status','',
 'Final_File_Storage_Status','Uploaded',
 'Studio_Shared_Render_Receipt_4403',jsonb_build_object('schema','studio.shared-render.1',
 'source_output_id',src.id,'source_claim_id',c.claim_id,'source_job_id',c.job_id,
 'sha256',media->>'sha256','preview_key',sb->>'Studio_Preview_R2_Key','publishing_authorized',false))
 WHERE id=dst.id RETURNING * INTO dst;
 INSERT INTO public.studio_shared_render_qa_4403(target_id,source_claim_id,source_id,target_snapshot)
 VALUES(dst.id,c.claim_id,src.id,to_jsonb(dst));
 RETURN jsonb_build_object('accepted',true,'output',to_jsonb(dst));
END $share$;
REVOKE ALL ON FUNCTION public.studio_4403_share_render(uuid,uuid,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_share_render(uuid,uuid,jsonb,jsonb,text) TO service_role;
-- Independent per-recipient technical evidence. The original claim is not
-- overwritten and QA never mutates the platform output or its review status.
CREATE FUNCTION public.studio_4403_record_shared_qa(
 p_target_id uuid,p_source_claim_id uuid,p_expected_target jsonb,p_receipt jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $sharedqa$
DECLARE d public.platform_outputs%ROWTYPE; q public.studio_shared_render_qa_4403%ROWTYPE;
 c public.studio_render_claims_4403%ROWTYPE; m jsonb; outcome text; reason text;
BEGIN
 IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR octet_length(p_receipt::text)>4096
 OR p_receipt->>'schema' IS DISTINCT FROM 'studio.shared-render-qa.1'
 OR p_receipt->>'target_id' IS DISTINCT FROM p_target_id::text
 OR p_receipt->>'source_claim_id' IS DISTINCT FROM p_source_claim_id::text
 OR p_receipt->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 OR p_receipt->'creative_approval' IS DISTINCT FROM 'false'::jsonb
 THEN RETURN jsonb_build_object('accepted',false,'reason','shared_qa_invalid'); END IF;
 SELECT * INTO d FROM public.platform_outputs WHERE id=p_target_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(d) IS DISTINCT FROM p_expected_target THEN
 RETURN jsonb_build_object('accepted',false,'reason','shared_qa_target_changed'); END IF;
 SELECT * INTO q FROM public.studio_shared_render_qa_4403 WHERE target_id=p_target_id AND source_claim_id=p_source_claim_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','shared_qa_missing'); END IF;
 IF q.qa_checked_at IS NOT NULL THEN RETURN jsonb_build_object('accepted',q.qa_receipt=p_receipt,'receipt',q.qa_receipt); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=q.source_claim_id AND output_id=q.source_id;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.terminal_proof->>'status' IS DISTINCT FROM 'completed'
 OR p_receipt->>'source_output_id' IS DISTINCT FROM q.source_id::text
 OR p_receipt->>'source_job_id' IS DISTINCT FROM c.job_id
 THEN RETURN jsonb_build_object('accepted',false,'reason','shared_qa_source_unverified'); END IF;
 m:=d.error_messages->'Studio_Shared_Render_Receipt_4403';
 outcome:=p_receipt->>'status'; reason:=p_receipt->>'reason';
 IF outcome='technical_verified' AND reason='independent_shared_preview_sha256_match' THEN
 IF c.qa_checked_at IS NULL OR c.qa_receipt->>'status' IS DISTINCT FROM 'technical_verified'
 OR c.qa_receipt->'preview_bytes_verified' IS DISTINCT FROM 'true'::jsonb
 OR c.qa_receipt->>'sha256' IS DISTINCT FROM c.terminal_proof->'artifact'->>'sha256'
 OR c.qa_receipt->>'job_id' IS DISTINCT FROM c.job_id
 OR m IS DISTINCT FROM q.target_snapshot->'error_messages'->'Studio_Shared_Render_Receipt_4403'
 OR m->>'source_claim_id' IS DISTINCT FROM c.claim_id::text
 OR m->>'source_job_id' IS DISTINCT FROM c.job_id
 OR m->>'sha256' IS DISTINCT FROM c.terminal_proof->'artifact'->>'sha256'
 OR d.render_status IS DISTINCT FROM 'Rendered'
 OR d.final_file_url IS DISTINCT FROM q.target_snapshot->>'final_file_url'
 OR d.studio_preview_url IS DISTINCT FROM q.target_snapshot->>'studio_preview_url'
 OR public.studio_4403_render_source(to_jsonb(d)) IS DISTINCT FROM public.studio_4403_render_source(q.target_snapshot)
 OR d.error_messages->'Studio_Media_Contract_Receipt_JSON' IS DISTINCT FROM q.target_snapshot->'error_messages'->'Studio_Media_Contract_Receipt_JSON'
 OR d.error_messages->>'Studio_Preview_R2_Key' IS DISTINCT FROM m->>'preview_key'
 OR p_receipt->>'preview_key' IS DISTINCT FROM m->>'preview_key'
 OR p_receipt->>'sha256' IS DISTINCT FROM m->>'sha256'
 OR p_receipt->'size_bytes' IS DISTINCT FROM c.terminal_proof->'artifact'->'size_bytes'
 OR p_receipt->'preview_bytes_verified' IS DISTINCT FROM 'true'::jsonb
 THEN RETURN jsonb_build_object('accepted',false,'reason','shared_qa_positive_proof_invalid'); END IF;
 ELSIF outcome='needs_review' AND reason IN ('shared_target_changed','shared_source_unverified','shared_preview_unverified','shared_preview_bytes_conflict','shared_preview_over_budget') THEN
 IF p_receipt->'preview_bytes_verified' IS DISTINCT FROM 'false'::jsonb THEN
 RETURN jsonb_build_object('accepted',false,'reason','shared_qa_invalid'); END IF;
 ELSE RETURN jsonb_build_object('accepted',false,'reason','shared_qa_invalid'); END IF;
 UPDATE public.studio_shared_render_qa_4403 SET qa_checked_at=clock_timestamp(),qa_receipt=p_receipt
 WHERE target_id=p_target_id AND source_claim_id=p_source_claim_id;
 RETURN jsonb_build_object('accepted',true,'receipt',p_receipt);
END $sharedqa$;
REVOKE ALL ON FUNCTION public.studio_4403_record_shared_qa(uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_record_shared_qa(uuid,uuid,jsonb,jsonb) TO service_role;
-- Becky/Producer can reserve one bounded retry of the exact failed source,
-- but only after independently observed terminal failure and explicit
-- authenticated transient classification. No renderer POST occurs here.
CREATE FUNCTION public.studio_4403_rearm_failed_render(
 p_output_id uuid,p_old_claim_id uuid,p_new_claim_id uuid,p_expected_output jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $retry$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 n public.studio_render_claims_4403%ROWTYPE; b jsonb; m jsonb; k text;
BEGIN
 IF p_new_claim_id IS NULL OR p_old_claim_id IS NULL OR p_new_claim_id=p_old_claim_id
 OR jsonb_typeof(p_expected_output) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_input_invalid'); END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE id=p_output_id FOR UPDATE;
 IF NOT FOUND OR to_jsonb(o) IS DISTINCT FROM p_expected_output
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_output_changed'); END IF;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE claim_id=p_old_claim_id AND output_id=p_output_id FOR UPDATE;
 IF NOT FOUND OR c.state IS DISTINCT FROM 'settled' OR c.retry_of IS NOT NULL
 OR c.settled_at>clock_timestamp()-interval '10 minutes'
 OR c.terminal_proof->>'status' IS DISTINCT FROM 'failed'
 OR c.terminal_proof->'artifact' IS DISTINCT FROM 'null'::jsonb
 OR c.terminal_proof->>'recovery_class' IS DISTINCT FROM 'transient_child_exit_retry_exhausted'
 OR c.artifact_reservation IS NOT NULL OR c.qa_checked_at IS NULL
 OR c.qa_receipt->>'status' IS DISTINCT FROM 'failure_observed'
 OR c.qa_receipt->>'reason' IS DISTINCT FROM 'renderer_terminal_failed'
 OR c.qa_receipt->>'claim_id' IS DISTINCT FROM c.claim_id::text
 OR c.qa_receipt->>'job_id' IS DISTINCT FROM c.job_id
 OR c.qa_receipt->'publishing_authorized' IS DISTINCT FROM 'false'::jsonb
 OR c.qa_receipt->'creative_approval' IS DISTINCT FROM 'false'::jsonb
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 x WHERE x.output_id=p_output_id
    AND x.source_snapshot=c.source_snapshot AND x.retry_of IS NOT NULL)
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_evidence_or_budget_unverified'); END IF;
 b:=coalesce(o.error_messages,'{}'::jsonb); m:=b->'Studio_R4_Render_Claim_4403';
 IF m->>'claim_id' IS DISTINCT FROM c.claim_id::text OR m->>'state' IS DISTINCT FROM 'settled'
 OR m->>'job_id' IS DISTINCT FROM c.job_id OR m->>'status_url' IS DISTINCT FROM c.status_url
 OR o.remotion_job_id IS DISTINCT FROM c.job_id OR o.remotion_props IS DISTINCT FROM c.payload
 OR b->>'Remotion_Status_URL' IS DISTINCT FROM c.status_url OR b->>'Render_Server_URL' IS DISTINCT FROM c.render_url
 OR c.source_snapshot IS DISTINCT FROM public.studio_4403_render_source(to_jsonb(o))
 OR o.render_status IS DISTINCT FROM 'Failed' OR o.output_status IS DISTINCT FROM 'In Production'
 OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Changes Requested')
 OR coalesce(o.publish_status,'') NOT IN ('','Not Ready','Not Scheduled','Draft','Pending')
 OR o.production_approved_at IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.published_at IS NOT NULL
 OR o.auto_publish_enabled IS TRUE OR o.do_not_publish IS TRUE OR coalesce(o.publish_hold_reason,'')<>''
 OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.test_run_id,'')<>''
 OR coalesce(to_jsonb(o)->>'publish_asset_url','')<>''
 OR coalesce(o.final_file_url,'')<>'' OR coalesce(o.studio_preview_url,'')<>''
 OR coalesce(o.final_file_storage_status,'') NOT IN ('','Not Uploaded')
 OR coalesce(b->>'Studio_Render_Review_Hold_Active','false')='true'
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_output_fenced'); END IF;
 FOREACH k IN ARRAY ARRAY['Studio_Selected_Photo_Render_Claim','Studio_Scoped_Mix_4324',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Review_Hold_Owner','Studio_Render_Review_Hold_Owner',
 'Final_File_ID','Studio_Preview_R2_Key','Platform_Post_ID','Platform_Media_ID','Publish_Started_At',
 'Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','YouTube_Video_ID','YouTube_Upload_ID',
 'Scheduled_Post_Date','YouTube_Scheduled_Publish_At'] LOOP
 IF coalesce(b->>k,'') NOT IN ('','null') THEN RETURN jsonb_build_object('accepted',false,'reason','retry_provider_or_hold_fence'); END IF;
 END LOOP;
 IF coalesce(b->>'Publish_Attempt_Count','0') NOT IN ('','0')
 OR coalesce(b->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
 THEN RETURN jsonb_build_object('accepted',false,'reason','retry_provider_activity'); END IF;
 INSERT INTO public.studio_render_claims_4403(claim_id,retry_of,output_id,group_key,source_snapshot,payload)
 VALUES(p_new_claim_id,c.claim_id,o.id,c.group_key,c.source_snapshot,c.payload)
 ON CONFLICT DO NOTHING RETURNING * INTO n;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','retry_claim_contended'); END IF;
 UPDATE public.platform_outputs SET remotion_job_id=NULL,render_status='Ready for Render',updated_at=clock_timestamp(),
 error_messages=b||jsonb_build_object('Remotion_Status_URL','','Render_Server_URL','','Remotion_Job_ID','',
 'Remotion_Error_Message','','Final_File_Error_Message','','Render_Status','',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',n.claim_id,'state','claimed'))
 WHERE id=o.id RETURNING * INTO o;
 RETURN jsonb_build_object('accepted',true,'claim',to_jsonb(n),'output',to_jsonb(o));
END $retry$;
REVOKE ALL ON FUNCTION public.studio_4403_rearm_failed_render(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_rearm_failed_render(uuid,uuid,uuid,jsonb) TO service_role;
-- Protected rollout inventory, not a scheduler or authority to enable a cap.
-- A canonical count can only certify this part of preflight, not renderer
-- process liveness, Review outbox state, source media or host capacity.
CREATE FUNCTION public.studio_4403_pretrial_inventory()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET statement_timeout='8s'
AS $inventory$
 WITH active AS (
 SELECT o.id,o.render_status,o.remotion_job_id,o.remotion_props,
 coalesce(o.error_messages,'{}'::jsonb) AS b
 FROM public.platform_outputs o
 WHERE o.render_status='Rendering'
 OR coalesce(o.error_messages->>'Render_Status','')='Rendering'
 OR o.error_messages->'Studio_R4_Render_Claim_4403'->>'state' IN ('claimed','attached')
 OR (o.error_messages->'Studio_Selected_Photo_Render_Claim'->>'state' IN ('claimed','attached')
  AND (o.render_status IS DISTINCT FROM 'Rendered' OR coalesce(o.final_file_url,'')='' OR coalesce(o.studio_preview_url,'')=''))
 OR (coalesce(o.remotion_job_id,'')<>'' AND coalesce(o.final_file_url,'')=''
  AND coalesce(o.render_status,'') NOT IN ('Rendered','Failed'))
 OR (coalesce(o.error_messages->>'Remotion_Status_URL','')<>'' AND coalesce(o.remotion_job_id,'')=''
  AND coalesce(o.final_file_url,'')='')
 ), groups AS (
 SELECT a.*,
 b->'Studio_R4_Render_Claim_4403' AS ordinary,
 b->'Studio_Selected_Photo_Render_Claim' AS selected,
 remotion_props->'studio_selected_photo_admission_v1'->>'shared_group_key' AS selected_group
 FROM active a
 ), tally AS (
 SELECT count(*) AS active_outputs,
 count(*) FILTER (WHERE ordinary->>'state' IN ('claimed','attached')) AS ordinary_open_markers,
 count(*) FILTER (WHERE selected->>'state' IN ('claimed','attached') AND coalesce(selected_group,'')='') AS ungrouped_selected,
 count(*) FILTER (WHERE selected->>'state' IN ('claimed','attached') AND coalesce(selected_group,'')<>'') AS grouped_selected,
 count(*) FILTER (WHERE coalesce(ordinary->>'state','') NOT IN ('claimed','attached')
 AND coalesce(selected->>'state','') NOT IN ('claimed','attached')) AS other_unresolved,
 count(*) FILTER (WHERE ordinary->>'state' IN ('claimed','attached') AND NOT EXISTS (
 SELECT 1 FROM public.studio_render_claims_4403 c WHERE c.output_id=groups.id AND c.claim_id::text=ordinary->>'claim_id'
 AND c.state=ordinary->>'state' AND (c.state='claimed' OR c.job_id=groups.remotion_job_id))) AS orphan_markers
 FROM groups
 ), ledger AS (
 SELECT count(*) AS open_ledger,
 count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM groups g WHERE g.id=c.output_id
 AND g.ordinary->>'claim_id'=c.claim_id::text AND g.ordinary->>'state'=c.state)) AS orphan_ledger
 FROM public.studio_render_claims_4403 c WHERE c.state IN ('claimed','attached')
 )
 SELECT jsonb_build_object('schema','studio.render-pretrial-inventory.1','checked_at',statement_timestamp(),
 'read_only',true,'activation_authorized',false,
 'canonical_quiescent',t.active_outputs=0 AND l.open_ledger=0,
 'active_outputs',t.active_outputs,'ordinary_open_markers',t.ordinary_open_markers,
 'ungrouped_selected',t.ungrouped_selected,'grouped_selected',t.grouped_selected,
 'other_unresolved',t.other_unresolved,'orphan_markers',t.orphan_markers,
 'open_ledger',l.open_ledger,'orphan_ledger',l.orphan_ledger)
 FROM tally t CROSS JOIN ledger l;
$inventory$;
REVOKE ALL ON FUNCTION public.studio_4403_pretrial_inventory() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4403_pretrial_inventory() TO service_role;
COMMIT;
