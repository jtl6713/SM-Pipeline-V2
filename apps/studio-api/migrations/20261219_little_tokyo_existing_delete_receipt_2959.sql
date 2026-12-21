-- #2959: reconcile the already completed, user-authorized Little Tokyo Delete.
-- This does not perform a second retirement or modify output lifecycle/claims.
DO $receipt$
DECLARE o public.platform_outputs%ROWTYPE; b jsonb; marker jsonb; stamp timestamptz;
BEGIN
 SELECT * INTO STRICT o FROM public.platform_outputs WHERE id='7556cc27-5b35-4d5a-a3b9-b10b6a41387d'::uuid FOR UPDATE;
 b:=coalesce(o.error_messages,'{}'::jsonb);
 IF o.output_number IS DISTINCT FROM 12977 OR o.airtable_record_id IS DISTINCT FROM 'recnRiEibzoPjGorD'
 OR o.content_item_id IS DISTINCT FROM 'a1198948-b07c-48a3-b561-85a4427dbc26'::uuid
 OR o.content_profile_id IS DISTINCT FROM 'aa4b857d-e588-46aa-97ba-77cdd3c25dff'::uuid
 OR o.platform IS DISTINCT FROM 'Instagram'
 OR o.output_status IS DISTINCT FROM 'Skipped' OR o.review_status IS DISTINCT FROM 'Skipped'
 OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.do_not_publish IS DISTINCT FROM true
 OR o.auto_publish_enabled IS DISTINCT FROM false OR o.publish_retry_eligible IS DISTINCT FROM false
 OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
 OR o.published_at IS NOT NULL OR coalesce(o.platform_post_url,'')<>'' OR o.publish_next_retry_at IS NOT NULL
 OR jsonb_typeof(b) IS DISTINCT FROM 'object' OR coalesce(o.platform_publish_response,'{}'::jsonb)<>'{}'::jsonb
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID','YouTube_Upload_ID',
 'IG_Container_ID','IG_Media_ID','IG_Story_Container_ID','FB_Video_ID','FB_Photo_IDs_JSON','TikTok_Publish_ID']) k
 WHERE coalesce(b->>k,'') NOT IN ('','null'))
 OR EXISTS(SELECT 1 FROM public.factory_narration_correction_4891 q WHERE q.output_id=o.id)
 OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 q WHERE q.output_id=o.id AND q.state IN ('claimed','attached'))
 OR EXISTS(SELECT 1 FROM public.factory_scoped_mix_4324 q WHERE q.output_id=o.id AND q.state IN ('accepted','claimed','attached','needs_attention'))
 THEN RAISE EXCEPTION '12977 existing owner delete not verified'; END IF;
 IF b ? 'Studio_Factory_Exact_Retirement_2959' THEN
  IF b->'Studio_Factory_Exact_Retirement_2959'->>'output_id'=o.id::text
  AND b->'Studio_Factory_Exact_Retirement_2959'->>'schema'='studio.factory-exact-retirement.1'
  AND b->'Studio_Factory_Exact_Retirement_2959'->>'source'='verified_existing_owner_delete'
  THEN RETURN; ELSE RAISE EXCEPTION '12977 receipt conflict'; END IF;
 END IF;
 stamp:=clock_timestamp();
 marker:=jsonb_build_object('schema','studio.factory-exact-retirement.1','output_id',o.id,'output_number',o.output_number,
 'record_id',o.airtable_record_id,'content_item_id',o.content_item_id,'profile_id',o.content_profile_id,
 'reason','owner_discard_wrong_market_20261219','at',stamp,'publishing_authorized',false,
 'source','verified_existing_owner_delete','observed_status',o.output_status,'observed_updated_at',o.updated_at);
 UPDATE public.platform_outputs SET error_messages=b||jsonb_build_object('Studio_Factory_Exact_Retirement_2959',marker),updated_at=stamp
 WHERE id=o.id;
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=o.id
 AND p.error_messages=b||jsonb_build_object('Studio_Factory_Exact_Retirement_2959',marker)
 AND to_jsonb(p)-ARRAY['error_messages','updated_at']=to_jsonb(o)-ARRAY['error_messages','updated_at'])
 THEN RAISE EXCEPTION '12977 receipt readback mismatch'; END IF;
END $receipt$;
