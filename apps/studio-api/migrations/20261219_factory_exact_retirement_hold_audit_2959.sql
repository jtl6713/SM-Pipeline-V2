-- Follow-up: recognize the canonical hold-trigger audit stamp; no other guard changes.
-- #2959 / #4891: owner-authorized exact discard, not package-wide deletion.
-- Only reviewed immutable identities are eligible; extend the manifest through review.
-- No provider calls, schedule changes, media deletion, claim settlement or sibling writes.
CREATE OR REPLACE FUNCTION public.studio_factory_exact_retire_2959(p_apply boolean,p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' SET statement_timeout='10s'
AS $$
DECLARE t record; o public.platform_outputs%ROWTYPE; b jsonb; marker jsonb; result jsonb:='[]'::jsonb;
 reason text; stamp timestamptz; disposition text; expected_stamp text;
BEGIN
 IF p_apply IS NULL OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
 OR (SELECT count(*) FROM jsonb_object_keys(p_expected))>9
 OR (NOT p_apply AND p_expected<>'{}'::jsonb)
 THEN RAISE EXCEPTION 'invalid exact retirement request'; END IF;
 FOR t IN SELECT * FROM (VALUES
 ('7556cc27-5b35-4d5a-a3b9-b10b6a41387d'::uuid,12977,'recnRiEibzoPjGorD','a1198948-b07c-48a3-b561-85a4427dbc26'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'Instagram'),
 ('a052d926-9026-4c1e-b4f9-549f26b7898f'::uuid,13154,'reclzyAJvjBppnBeQ','a1198948-b07c-48a3-b561-85a4427dbc26'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'Facebook'),
 ('4f03fd77-5701-456d-a3d7-814dab097ec0'::uuid,13155,'recHsXbr3d6Hf9XBH','a1198948-b07c-48a3-b561-85a4427dbc26'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'TikTok'),
 ('9ce666d2-e474-4e1e-a669-1b00ec9add85'::uuid,13156,'recCVgxxVgphRfGED','a1198948-b07c-48a3-b561-85a4427dbc26'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'YouTube'),
 ('94820539-4423-43ec-aab7-f07f933b6c2d'::uuid,13188,'recd8QxtBZwt8BI6F','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'Facebook'),
 ('f3b214d4-7e0f-4b3c-bbe3-8a6eaecf23fc'::uuid,13189,'recyvYL3VEw8h7BIT','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'TikTok'),
 ('960e74ad-b15a-48de-ad62-73baa822a60e'::uuid,13190,'recAmnTDNQLWrGXIQ','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'Instagram'),
 ('77017fd9-f2e9-4313-9d8c-e42403761310'::uuid,13191,'recvrFCBp7mEiwP6k','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'Facebook'),
 ('bf63e10d-5db3-44c0-aa3a-4b85b3aa13c0'::uuid,13192,'recjgrQMUF6hq7vQU','cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2'::uuid,'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid,'Instagram')
 ) AS x(oid,num,rid,cid,pid,platform) ORDER BY oid LOOP
  IF p_apply AND NOT (p_expected ? t.rid) THEN CONTINUE; END IF;
  SELECT * INTO o FROM public.platform_outputs WHERE id=t.oid FOR UPDATE;
  reason:=NULL; disposition:='blocked'; b:=coalesce(o.error_messages,'{}'::jsonb);
  IF o.id IS DISTINCT FROM t.oid OR o.output_number IS DISTINCT FROM t.num
   OR o.airtable_record_id IS DISTINCT FROM t.rid OR o.content_item_id IS DISTINCT FROM t.cid
   OR o.content_profile_id IS DISTINCT FROM t.pid OR o.platform IS DISTINCT FROM t.platform
   OR NOT EXISTS(SELECT 1 FROM public.content_items c WHERE c.id=t.cid AND c.content_profile_id=t.pid)
   THEN reason:='identity_changed';
  ELSIF b->'Studio_Factory_Exact_Retirement_2959'->>'schema'='studio.factory-exact-retirement.1'
   AND b->'Studio_Factory_Exact_Retirement_2959'->>'output_id'=t.oid::text
   AND b->'Studio_Factory_Exact_Retirement_2959'->>'record_id'=t.rid
   AND b->'Studio_Factory_Exact_Retirement_2959'->>'output_number'=t.num::text
   AND o.output_status='Skipped' AND o.review_status='Skipped' AND o.publish_status='Not Ready'
   AND o.do_not_publish IS TRUE AND o.auto_publish_enabled IS FALSE AND o.publish_retry_eligible IS FALSE
   AND o.scheduled_post_date IS NULL AND o.studio_scheduled_at IS NULL AND o.youtube_scheduled_publish_at IS NULL
   AND o.published_at IS NULL AND coalesce(o.platform_post_url,'')=''
   THEN disposition:='already_retired';
  ELSIF b ? 'Studio_Factory_Exact_Retirement_2959' OR jsonb_typeof(b) IS DISTINCT FROM 'object'
   THEN reason:='receipt_conflict';
  ELSIF o.output_status NOT IN ('Ready for Review','Changes Requested','Failed')
   OR o.render_status NOT IN ('Rendered','Failed') OR o.output_status IS NULL OR o.render_status IS NULL
   OR coalesce(o.review_status,'') NOT IN ('','Pending Review','Review Sent','Ready for Review','Changes Requested')
   OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.auto_publish_enabled IS DISTINCT FROM false
   OR coalesce(o.test_run_id,'')<>'' OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>''
   OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
   OR o.publish_next_retry_at IS NOT NULL OR o.publish_retry_eligible IS TRUE
   OR coalesce(o.platform_publish_response,'{}'::jsonb)<>'{}'::jsonb
   OR coalesce(to_jsonb(o)->>'platform_publish_response_text','')<>''
   OR coalesce(o.youtube_stage,'') NOT IN ('','Not Started','Not Ready')
   OR coalesce(o.tiktok_draft_status,'') NOT IN ('','Not Started','Not Ready')
   OR coalesce(o.fb_publish_status,'') NOT IN ('','Not Started','Not Ready')
   OR coalesce(o.ig_carousel_status,'') NOT IN ('','Not Started','Not Ready')
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID','YouTube_Upload_ID',
   'IG_Container_ID','IG_Media_ID','IG_Story_Container_ID','FB_Video_ID','FB_Photo_IDs_JSON','TikTok_Publish_ID',
   'Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','Publish_Locked_By',
   'SM_Factory_Supabase_Approval_Receipt','SM_Factory_Held_Review_Receipt','Factory_Review_Handoff_Safety_Hold_At']) k
   WHERE coalesce(b->>k,'') NOT IN ('','null'))
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Attempt_Count','Studio_Publish_Dispatch_Count']) k
   WHERE coalesce(b->>k,'0') NOT IN ('','0'))
   THEN reason:='approval_schedule_or_provider_evidence';
  ELSIF lower(coalesce(b->>'Studio_Render_Review_Hold_Active','false')) NOT IN ('','false','0')
   OR coalesce(b->>'Studio_Render_Review_Hold_ID','')<>''
   OR b->'Studio_R4_Render_Claim_4403'->>'state' IN ('claimed','attached')
   OR b->'Studio_Selected_Photo_Render_Claim'->>'state' IN ('claimed','attached')
   OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 c WHERE c.output_id=o.id AND c.state IN ('claimed','attached'))
   OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 m WHERE m.output_id=o.id AND m.state IN ('accepted','claimed','attached','needs_attention'))
   OR EXISTS(SELECT 1 FROM public.factory_narration_correction_4891 c WHERE c.output_id=o.id)
   OR EXISTS(SELECT 1 FROM public.factory_held_caption_4891 c WHERE c.output_id=o.id)
   OR (o.platform='TikTok' AND EXISTS(SELECT 1 FROM public.tiktok_handoff_claims c WHERE c.output_record_id=t.rid))
   OR b ? 'Studio_Narration_Correction_4891'
   THEN reason:='active_or_protected_correction_claim';
  ELSIF o.updated_at IS NULL THEN reason:='version_unavailable';
  ELSIF NOT p_apply THEN disposition:='eligible';
  ELSE
   expected_stamp:=p_expected->>t.rid;
   IF expected_stamp IS NULL OR expected_stamp::timestamptz IS DISTINCT FROM o.updated_at THEN reason:='version_changed';
   ELSE
    stamp:=clock_timestamp();
    marker:=jsonb_build_object('schema','studio.factory-exact-retirement.1','output_id',t.oid,'output_number',t.num,
     'record_id',t.rid,'content_item_id',t.cid,'profile_id',t.pid,'reason','owner_discard_wrong_market_20261219',
     'previous_status',o.output_status,'previous_review_status',o.review_status,'previous_hold',o.do_not_publish,
     'previous_updated_at',o.updated_at,'at',stamp,'publishing_authorized',false);
    UPDATE public.platform_outputs SET output_status='Skipped',review_status='Skipped',do_not_publish=true,
     auto_publish_enabled=false,publish_retry_eligible=false,error_messages=b||jsonb_build_object('Studio_Factory_Exact_Retirement_2959',marker),updated_at=stamp
     WHERE id=t.oid;
    IF NOT EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=t.oid
     AND p.output_status='Skipped' AND p.review_status='Skipped' AND p.do_not_publish IS TRUE
     AND p.auto_publish_enabled IS FALSE AND p.publish_retry_eligible IS FALSE
     AND p.error_messages=b||jsonb_build_object('Studio_Factory_Exact_Retirement_2959',marker)
     -- The canonical hold trigger stamps audit metadata only when transitioning to a new hold.
     AND (o.do_not_publish IS TRUE OR (p.publish_hold_set_at>=stamp
       AND nullif(btrim(p.publish_hold_reason),'') IS NOT NULL
       AND nullif(btrim(p.publish_hold_source),'') IS NOT NULL
       AND nullif(btrim(p.publish_hold_actor),'') IS NOT NULL
       AND p.publish_hold_released_at IS NULL AND p.publish_hold_release_note IS NULL
       AND p.publish_hold_release_actor IS NULL))
     AND to_jsonb(p)-(ARRAY['output_status','review_status','do_not_publish','auto_publish_enabled','publish_retry_eligible','error_messages','updated_at']
        || CASE WHEN o.do_not_publish IS TRUE THEN ARRAY[]::text[] ELSE ARRAY['publish_hold_reason','publish_hold_source','publish_hold_actor','publish_hold_set_at','publish_hold_released_at','publish_hold_release_note','publish_hold_release_actor'] END)
       =to_jsonb(o)-(ARRAY['output_status','review_status','do_not_publish','auto_publish_enabled','publish_retry_eligible','error_messages','updated_at']
        || CASE WHEN o.do_not_publish IS TRUE THEN ARRAY[]::text[] ELSE ARRAY['publish_hold_reason','publish_hold_source','publish_hold_actor','publish_hold_set_at','publish_hold_released_at','publish_hold_release_note','publish_hold_release_actor'] END))
    THEN RAISE EXCEPTION 'exact retirement readback failed'; END IF;
    disposition:='retired';
   END IF;
  END IF;
  result:=result||jsonb_build_array(jsonb_build_object('output_number',t.num,'record_id',t.rid,'disposition',disposition,
   'reason',reason,'expected_updated_at',CASE WHEN disposition='eligible' THEN o.updated_at ELSE NULL END));
 END LOOP;
 IF p_apply AND jsonb_array_length(result)<>(SELECT count(*) FROM jsonb_object_keys(p_expected))
 THEN RAISE EXCEPTION 'retirement manifest contains unauthorized identity'; END IF;
 RETURN jsonb_build_object('schema','studio.factory-exact-retirement.1','apply',p_apply,'outputs',result);
END $$;
REVOKE ALL ON FUNCTION public.studio_factory_exact_retire_2959(boolean,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_factory_exact_retire_2959(boolean,jsonb) TO service_role;
