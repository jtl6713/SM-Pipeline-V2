-- #2959: exact owner discard of the remaining five K-Town revisions.
-- The reviewed, immutable host journal is required to settle the attached job;
-- the host runner must disable correction admission and verify no keyed admission
-- for the bound revision. Never call a provider or delete artifact/history.
ALTER TABLE public.factory_narration_correction_4891 DROP CONSTRAINT factory_narration_correction_4891_state_check,
 ADD CONSTRAINT factory_narration_correction_4891_state_check CHECK(state IN ('held_pending_narration','completed','owner_discarded'));
ALTER TABLE public.factory_narration_render_4891 DROP CONSTRAINT factory_narration_render_4891_state_check,
 ADD CONSTRAINT factory_narration_render_4891_state_check CHECK(state IN ('bound','attached','artifact_reserved','awaiting_qa','technical_verified','creative_verified','completed','owner_discarded'));
CREATE OR REPLACE FUNCTION public.studio_4891_guard_staged_narration()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE l public.factory_narration_render_4891%ROWTYPE; r public.factory_narration_correction_4891%ROWTYPE;
 allowed constant text[]:=ARRAY['output_status','review_status','output_caption','output_hashtags','final_file_url','studio_preview_url',
 'publish_asset_url','remotion_job_id','remotion_props','output_filename','error_messages','updated_at'];
BEGIN
 IF OLD.error_messages->'Studio_Narration_Correction_4891'->>'state' IS DISTINCT FROM 'held_pending_narration' THEN RETURN NEW; END IF;
 IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
 SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE output_id=OLD.id;
 SELECT * INTO l FROM public.factory_narration_render_4891 WHERE revision_id=r.revision_id;
 IF r.state='owner_discarded'
 AND r.revision_id::text=OLD.error_messages->'Studio_Narration_Correction_4891'->>'revision_id'
 AND (l.revision_id IS NULL OR l.state='owner_discarded')
 AND NEW.output_status='Skipped' AND NEW.review_status='Skipped'
 AND NEW.do_not_publish IS TRUE AND NEW.auto_publish_enabled IS FALSE AND NEW.publish_retry_eligible IS FALSE
 AND NEW.error_messages->'Studio_Narration_Correction_4891' =
   (OLD.error_messages->'Studio_Narration_Correction_4891')||'{"state":"owner_discarded"}'::jsonb
 AND NEW.error_messages->'Studio_Factory_Exact_Retirement_2959'->>'output_id'=OLD.id::text
 AND NEW.error_messages->'Studio_Factory_Exact_Retirement_2959'->>'revision_id'=r.revision_id::text
 AND to_jsonb(NEW)-ARRAY['output_status','review_status','publish_retry_eligible','error_messages','updated_at']
   =to_jsonb(OLD)-ARRAY['output_status','review_status','publish_retry_eligible','error_messages','updated_at']
 AND NEW.error_messages-ARRAY['Studio_Narration_Correction_4891','Studio_Factory_Exact_Retirement_2959']
   =OLD.error_messages-ARRAY['Studio_Narration_Correction_4891','Studio_Factory_Exact_Retirement_2959']
 THEN RETURN NEW; END IF;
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
END $function$;
CREATE OR REPLACE FUNCTION public.studio_2959_discard_ktown_revisions(p_evidence jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='2s' SET statement_timeout='10s'
AS $fn$
DECLARE t record; o public.platform_outputs%ROWTYPE; c public.factory_narration_correction_4891%ROWTYPE;
 l public.factory_narration_render_4891%ROWTYPE; b jsonb; marker jsonb; before_render jsonb; before_correction jsonb;
 stamp timestamptz; report jsonb:='[]'::jsonb; terminal constant jsonb:='{"schema":1,"claim":"1a6c7049-f695-40d8-97df-36986b9c53d0","jobId":"job-20261219042124-4aa06b7d-c433638d455d3b6b8462f7922c80d6e8","filename":"managed-v1-job-20261219042124-4aa06b7d-c433638d455d3b6b8462f7922c80d6e8-d3fda0bbe31c92f5b38f7e4b3ecc4168.mp4","admissionDigest":"6ed0cb0124451d858613420cf481fe35eea4bca5ba9617182d7e7f730fc0fc8c","status":"completed","createdAt":"2026-12-19T04:21:24.017Z","updatedAt":"2026-12-19T04:21:43.938Z","completedAt":"2026-12-19T04:21:43.938Z","artifact":{"bytes":5878176,"sha256":"45ff433303ede56aab5e0e4eb6ddf9eab837a14af1ad2c829eb3f9fe7584e6a5"}}'::jsonb;
BEGIN
 IF p_evidence IS DISTINCT FROM jsonb_build_object('schema','studio.ktown-discard-host.1','correction_disabled',true,'runner_idle',true,'bound_admission_absent',true,'terminal',terminal)
 THEN RAISE EXCEPTION 'host_evidence_unverified'; END IF;
 FOR t IN SELECT * FROM (VALUES
 ('94820539-4423-43ec-aab7-f07f933b6c2d'::uuid,13188,'recd8QxtBZwt8BI6F','Facebook','a7183320-e467-47a6-abbc-3c6bf3abea91'::uuid,'2026-12-19 04:36:51.53458+00'::timestamptz,NULL::text),
 ('f3b214d4-7e0f-4b3c-bbe3-8a6eaecf23fc'::uuid,13189,'recyvYL3VEw8h7BIT','TikTok','10a04259-7a85-4cc9-8068-d71ff623f342'::uuid,'2026-12-19 04:36:51.543064+00'::timestamptz,NULL),
 ('960e74ad-b15a-48de-ad62-73baa822a60e'::uuid,13190,'recAmnTDNQLWrGXIQ','Instagram','7dda49ad-4962-414b-aea1-325ddd4fc6e2'::uuid,'2026-12-19 04:36:51.493082+00'::timestamptz,NULL),
 ('77017fd9-f2e9-4313-9d8c-e42403761310'::uuid,13191,'recvrFCBp7mEiwP6k','Facebook','1a6c7049-f695-40d8-97df-36986b9c53d0'::uuid,'2026-12-19 04:19:55.103812+00'::timestamptz,'attached'),
 ('bf63e10d-5db3-44c0-aa3a-4b85b3aa13c0'::uuid,13192,'recjgrQMUF6hq7vQU','Instagram','4e53508c-a715-42c2-873b-53abd1e91370'::uuid,'2026-12-19 04:19:55.088871+00'::timestamptz,'bound')
 ) AS x(oid,num,rid,platform,revision,expected_stamp,render_state) ORDER BY revision LOOP
  SELECT * INTO o FROM public.platform_outputs WHERE id=t.oid FOR UPDATE;
  SELECT * INTO c FROM public.factory_narration_correction_4891 WHERE revision_id=t.revision FOR UPDATE;
  SELECT * INTO l FROM public.factory_narration_render_4891 WHERE revision_id=t.revision FOR UPDATE;
  b:=o.error_messages;
  IF o.id IS DISTINCT FROM t.oid OR o.output_number IS DISTINCT FROM t.num OR o.airtable_record_id IS DISTINCT FROM t.rid
   OR o.platform IS DISTINCT FROM t.platform OR o.content_item_id IS DISTINCT FROM 'cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2'::uuid
   OR o.content_profile_id IS DISTINCT FROM 'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid
   OR c.output_id IS DISTINCT FROM o.id OR c.output_record_id IS DISTINCT FROM t.rid OR c.output_number IS DISTINCT FROM t.num
   OR c.content_item_id IS DISTINCT FROM o.content_item_id OR c.profile_id IS DISTINCT FROM o.content_profile_id
   OR NOT EXISTS(SELECT 1 FROM public.content_items ci WHERE ci.id=o.content_item_id AND ci.content_profile_id=o.content_profile_id)
   THEN RAISE EXCEPTION 'identity_changed_%',t.num; END IF;
  IF c.state='owner_discarded' AND (l.state='owner_discarded' OR (t.render_state IS NULL AND l.revision_id IS NULL))
   AND o.output_status='Skipped' AND o.review_status='Skipped' AND o.do_not_publish IS TRUE AND o.auto_publish_enabled IS FALSE
   AND o.publish_retry_eligible IS FALSE AND o.publish_status='Not Ready'
   AND o.scheduled_post_date IS NULL AND o.studio_scheduled_at IS NULL AND o.youtube_scheduled_publish_at IS NULL
   AND o.published_at IS NULL AND coalesce(o.platform_post_url,'')=''
   AND b->'Studio_Factory_Exact_Retirement_2959'->>'revision_id'=t.revision::text THEN
   report:=report||jsonb_build_array(jsonb_build_object('output_number',t.num,'disposition','already_retired')); CONTINUE;
  END IF;
  IF o.updated_at IS DISTINCT FROM t.expected_stamp OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Rendered'
   OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Review Sent','Changes Requested')
   OR o.do_not_publish IS DISTINCT FROM true OR o.auto_publish_enabled IS DISTINCT FROM false OR o.publish_retry_eligible IS TRUE
   OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>''
   OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
   OR o.publish_next_retry_at IS NOT NULL OR coalesce(o.test_run_id,'')<>'' OR coalesce(o.platform_publish_response,'{}'::jsonb)<>'{}'::jsonb
   OR coalesce(to_jsonb(o)->>'platform_publish_response_text','')<>''
   OR coalesce(o.youtube_stage,'') NOT IN ('','Not Started','Not Ready','YT1')
   OR coalesce(o.tiktok_draft_status,'') NOT IN ('','Not Started','Not Ready')
   OR coalesce(o.fb_publish_status,'') NOT IN ('','Not Started','Not Ready')
   OR coalesce(o.ig_carousel_status,'') NOT IN ('','Not Started','Not Ready')
   OR c.state IS DISTINCT FROM 'held_pending_narration'
   OR b->'Studio_Narration_Correction_4891'->>'revision_id' IS DISTINCT FROM t.revision::text
   OR b->'Studio_Narration_Correction_4891'->>'state' IS DISTINCT FROM 'held_pending_narration'
   OR b ? 'Studio_Factory_Exact_Retirement_2959' OR jsonb_typeof(b) IS DISTINCT FROM 'object'
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID','YouTube_Upload_ID',
   'IG_Container_ID','IG_Media_ID','IG_Story_Container_ID','FB_Video_ID','FB_Photo_IDs_JSON','TikTok_Publish_ID','Publish_Started_At',
   'Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','Publish_Locked_By','SM_Factory_Supabase_Approval_Receipt',
   'SM_Factory_Held_Review_Receipt','Factory_Review_Handoff_Safety_Hold_At']) k WHERE coalesce(b->>k,'') NOT IN ('','null'))
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k WHERE coalesce(b->>k,'0') NOT IN ('','0'))
   OR lower(coalesce(b->>'Studio_Render_Review_Hold_Active','false')) NOT IN ('','false','0')
   OR coalesce(b->>'Studio_Render_Review_Hold_ID','')<>''
   OR b->'Studio_R4_Render_Claim_4403'->>'state' IN ('claimed','attached')
   OR b->'Studio_Selected_Photo_Render_Claim'->>'state' IN ('claimed','attached')
   OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 q WHERE q.output_id=o.id AND q.state IN ('claimed','attached'))
   OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 q WHERE q.output_id=o.id AND q.state IN ('accepted','claimed','attached','needs_attention'))
   OR EXISTS(SELECT 1 FROM public.factory_held_caption_4891 q WHERE q.output_id=o.id)
   OR EXISTS(SELECT 1 FROM public.tiktok_handoff_claims q WHERE q.output_record_id=t.rid)
   THEN RAISE EXCEPTION 'output_fenced_%',t.num; END IF;
  IF t.render_state IS NULL THEN
   IF l.revision_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.factory_narration_audio_member_4891 m WHERE m.revision_id=t.revision)
    THEN RAISE EXCEPTION 'unexpected_claim_%',t.num; END IF;
  ELSE
   IF l.state IS DISTINCT FROM t.render_state OR l.audio_claim_id IS DISTINCT FROM 'b695663a-58eb-462d-9c43-230052627ff5'::uuid
   OR NOT EXISTS(SELECT 1 FROM public.factory_narration_audio_member_4891 m JOIN public.factory_narration_audio_4891 a ON a.claim_id=m.claim_id
      WHERE m.revision_id=t.revision AND m.claim_id=l.audio_claim_id AND a.state='committed')
   OR l.reservation IS NOT NULL OR l.artifact IS NOT NULL OR l.drive_id IS NOT NULL OR l.technical_qa IS NOT NULL OR l.creative_qa IS NOT NULL
   THEN RAISE EXCEPTION 'render_claim_changed_%',t.num; END IF;
   IF t.render_state='attached' AND (l.job_id IS DISTINCT FROM terminal->>'jobId' OR l.binding->>'job_id' IS DISTINCT FROM terminal->>'jobId'
    OR l.binding->>'claim_id' IS DISTINCT FROM terminal->>'claim' OR l.binding->>'filename' IS DISTINCT FROM terminal->>'filename')
   THEN RAISE EXCEPTION 'terminal_identity_changed_%',t.num; END IF;
   IF t.render_state='bound' AND (l.binding IS NOT NULL OR l.job_id IS NOT NULL OR l.preview_key IS NOT NULL)
   THEN RAISE EXCEPTION 'bound_admission_changed_%',t.num; END IF;
  END IF;
  stamp:=clock_timestamp(); before_correction:=to_jsonb(c); before_render:=to_jsonb(l);
  marker:=jsonb_build_object('schema','studio.factory-exact-retirement.1','output_id',t.oid,'output_number',t.num,
   'record_id',t.rid,'content_item_id',o.content_item_id,'profile_id',o.content_profile_id,'revision_id',t.revision,
   'previous_status',o.output_status,'previous_review_status',o.review_status,'previous_hold',o.do_not_publish,
   'previous_updated_at',o.updated_at,'previous_render_claim_state',t.render_state,'at',stamp,
   'reason','owner_discard_wrong_market_20261219','publishing_authorized',false,
   'claim_disposition',CASE t.render_state WHEN 'attached' THEN 'completed_artifact_rejected' WHEN 'bound' THEN 'not_admitted' ELSE 'no_claim' END,
   'terminal_evidence',CASE WHEN t.render_state='attached' THEN terminal ELSE NULL END);
  IF l.revision_id IS NOT NULL THEN UPDATE public.factory_narration_render_4891 SET state='owner_discarded',updated_at=stamp WHERE revision_id=t.revision; END IF;
  UPDATE public.factory_narration_correction_4891 SET state='owner_discarded' WHERE revision_id=t.revision;
  UPDATE public.platform_outputs SET output_status='Skipped',review_status='Skipped',publish_retry_eligible=false,updated_at=stamp,
   error_messages=b||jsonb_build_object('Studio_Narration_Correction_4891',(b->'Studio_Narration_Correction_4891')||'{"state":"owner_discarded"}'::jsonb,
   'Studio_Factory_Exact_Retirement_2959',marker) WHERE id=t.oid;
  IF NOT EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=t.oid AND p.output_status='Skipped' AND p.review_status='Skipped'
   AND p.publish_retry_eligible IS FALSE AND p.error_messages->'Studio_Factory_Exact_Retirement_2959'=marker
   AND to_jsonb(p)-ARRAY['output_status','review_status','publish_retry_eligible','error_messages','updated_at']
    =to_jsonb(o)-ARRAY['output_status','review_status','publish_retry_eligible','error_messages','updated_at'])
  OR NOT EXISTS(SELECT 1 FROM public.factory_narration_correction_4891 q WHERE q.revision_id=t.revision AND q.state='owner_discarded'
   AND to_jsonb(q)-'state'=before_correction-'state')
  OR (l.revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.factory_narration_render_4891 q WHERE q.revision_id=t.revision
   AND q.state='owner_discarded' AND to_jsonb(q)-ARRAY['state','updated_at']=before_render-ARRAY['state','updated_at']))
  THEN RAISE EXCEPTION 'retirement_readback_failed_%',t.num; END IF;
  report:=report||jsonb_build_array(jsonb_build_object('output_number',t.num,'disposition','retired'));
 END LOOP;
 RETURN jsonb_build_object('schema','studio.ktown-discard.1','outputs',report);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_2959_discard_ktown_revisions(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2959_discard_ktown_revisions(jsonb) TO service_role;
