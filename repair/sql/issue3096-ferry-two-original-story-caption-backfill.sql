-- Exact restoration of inherited blank caption fields only. Never publish, approve, reschedule, or change media.
-- Existing canonical implementation: studioEnsureOutputCaption in apps/studio-api/worker-functions-03.mjs,
-- item4P3SingleParentEnrichmentRecord, and original output seed in worker-functions-02.mjs.
-- The parent predates both original approvals; approved YouTube sibling independently matches.
DO $repair$
DECLARE
  parent public.content_items;
  sibling public.platform_outputs;
  main_row public.platform_outputs;
  old public.platform_outputs;
  after_row public.platform_outputs;
  item jsonb;
  original_proof jsonb;
  caption text;
  hashtags text;
  scope constant jsonb := '[{"n":5727,"rid":"recZgLcR5l5kRyfCQ","hash":"5632f7504765e1a4e8cadf132116cf1c","platform":"Instagram","approval":"2026-10-31T03:20:05.679Z","sha":"c8501df5c9d1654bce05d7986ee8dc0e51b3ac0e09bb0edf76ce65a483b7889e","main":"recNq5PSnwtUw4JPU"},{"n":5730,"rid":"recbqWwoSW5uJx2BK","hash":"b3dad47f8d0841cc9c8b57a1a67b9e97","platform":"Facebook","approval":"2026-10-31T03:19:45.014Z","sha":"26f39e08d33804090cf9e5693f9d646bbce5991e1f06ebed85e9e2b54a1c15d9","main":"recwtxxtozS2m7Fhe"}]'::jsonb;
  q constant text := 'Studio_3096_Historical_Qualification';
  receipt constant text := 'Studio_3096_Inherited_Caption_Backfill_v1';
BEGIN
  IF (SELECT array_agg((v->>'n')::int ORDER BY (v->>'n')::int) FROM jsonb_array_elements(scope) v) IS DISTINCT FROM ARRAY[5727,5730] THEN RAISE EXCEPTION 'wrong_scope'; END IF;
  SELECT * INTO STRICT parent FROM public.content_items WHERE id='3ae7bab9-38f2-40f0-b6c6-030d9057466e'::uuid AND airtable_record_id='recOn3KJSaUJ9EsJH' FOR SHARE;
  IF md5(to_jsonb(parent)::text) IS DISTINCT FROM '071bc2014fd83cccdbcff7490a2518a9'
    OR parent.content_profile_id IS DISTINCT FROM '63c2e81b-0cd1-423d-a033-11366e69bdee'::uuid
    OR parent.updated_at IS DISTINCT FROM '2026-10-18 05:09:16.40312+00'::timestamptz
    OR parent.extras->>'Requested_Caption_Mode' IS DISTINCT FROM 'AI decides'
  THEN RAISE EXCEPTION 'parent_revision_changed'; END IF;
  caption:=parent.extras->>'Caption'; hashtags:=parent.extras->>'Hashtags';
  IF nullif(btrim(caption),'') IS NULL OR nullif(btrim(hashtags),'') IS NULL THEN RAISE EXCEPTION 'parent_caption_missing'; END IF;
  SELECT * INTO STRICT sibling FROM public.platform_outputs WHERE output_number=9384 AND airtable_record_id='rec9Irl7l3TSgNsrI' FOR SHARE;
  IF md5(to_jsonb(sibling)::text) IS DISTINCT FROM '7efce80d783bc816c6c7a09398932410'
    OR sibling.content_item_id IS DISTINCT FROM parent.id OR sibling.content_profile_id IS DISTINCT FROM parent.content_profile_id
    OR sibling.review_status IS DISTINCT FROM 'Approved' OR sibling.platform_output_type IS DISTINCT FROM 'YouTube Short'
    OR sibling.output_caption IS DISTINCT FROM caption OR sibling.output_hashtags IS DISTINCT FROM hashtags
  THEN RAISE EXCEPTION 'independent_original_caption_mismatch'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(scope) LOOP
    SELECT * INTO STRICT old FROM public.platform_outputs WHERE output_number=(item->>'n')::int AND airtable_record_id=item->>'rid' FOR UPDATE;
    IF md5(to_jsonb(old)::text) IS DISTINCT FROM item->>'hash'
      OR old.content_item_id IS DISTINCT FROM parent.id OR old.content_profile_id IS DISTINCT FROM parent.content_profile_id
      OR old.platform IS DISTINCT FROM item->>'platform' OR old.platform_output_type IS DISTINCT FROM (item->>'platform')||' Story'
      OR old.output_caption IS NOT NULL OR old.output_hashtags IS NOT NULL
      OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
      OR old.publish_status IS DISTINCT FROM 'Ready to Schedule' OR old.publish_method IS DISTINCT FROM 'Automated'
      OR old.render_status IS DISTINCT FROM 'Rendered' OR old.do_not_publish IS DISTINCT FROM false OR old.auto_publish_enabled IS DISTINCT FROM true
      OR old.publish_retry_eligible IS FALSE OR old.publish_hold_reason IS NOT NULL OR old.test_run_id IS NOT NULL
      OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
      OR old.scheduled_post_date>=now() OR old.studio_scheduled_at IS NOT NULL
      OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM item->>'approval'
      OR parent.updated_at>=(item->>'approval')::timestamptz
      OR old.error_messages ?| ARRAY[receipt,'Studio_3096_Historical_MAE_Receipt','SM_3159_Outage_MAE_Receipt','Studio_Overdue_MAE_Recovery_Receipt']
      OR EXISTS(SELECT 1 FROM jsonb_each(old.error_messages) e(k,v) WHERE k ~* 'requested_caption|caption_mode|output_caption|output_hashtags' AND v NOT IN ('null'::jsonb,'""'::jsonb))
      OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','Instagram_Reel_Container_ID','FB_Post_ID','FB_Video_ID','Manual_Published_URL','Studio_Render_Review_Hold_Active']) k WHERE nullif(btrim(old.error_messages->>k),'') IS NOT NULL)
    THEN RAISE EXCEPTION 'original_output_revision_changed: %',old.output_number; END IF;
    SELECT * INTO STRICT main_row FROM public.platform_outputs WHERE airtable_record_id=item->>'main' FOR SHARE;
    IF main_row.content_item_id IS DISTINCT FROM parent.id OR main_row.content_profile_id IS DISTINCT FROM parent.content_profile_id
       OR main_row.platform IS DISTINCT FROM item->>'platform' OR main_row.platform_output_type IS DISTINCT FROM (item->>'platform')||' Reel'
       OR main_row.review_status IS DISTINCT FROM 'Approved' OR main_row.output_status IS DISTINCT FROM 'Approved for Publishing'
       OR main_row.scheduled_post_date<=now() OR main_row.studio_scheduled_at IS DISTINCT FROM main_row.scheduled_post_date
       OR main_row.error_messages->'Studio_3096_Historical_MAE_Receipt'->>'state' IS DISTINCT FROM 'committed'
       OR main_row.output_caption IS DISTINCT FROM caption OR main_row.output_hashtags IS DISTINCT FROM hashtags
       OR old.error_messages->>'Output_Notes' NOT LIKE '%After the matching '||(item->>'platform')||' main post is live, attach that post URL as the Story link.%'
    THEN RAISE EXCEPTION 'companion_main_authority_changed: %',old.output_number; END IF;
    original_proof:=old.error_messages->q;
    IF original_proof->>'version' IS DISTINCT FROM '3096-historical-qualification-v1'
      OR original_proof->>'workflow_run' IS DISTINCT FROM '47469070147'
      OR original_proof->>'output_record_id' IS DISTINCT FROM old.airtable_record_id
      OR original_proof->>'profile_record_id' IS DISTINCT FROM 'recgtK8Z7eNADNtVy'
      OR original_proof->>'original_approval_at' IS DISTINCT FROM item->>'approval'
      OR (original_proof->>'original_scheduled_at')::timestamptz IS DISTINCT FROM old.scheduled_post_date
      OR original_proof->'media'->'output_caption' IS DISTINCT FROM 'null'::jsonb
      OR original_proof->'technical'->'sha256' IS DISTINCT FROM jsonb_build_array(item->>'sha')
      OR original_proof->'technical'->>'original_approved_revision' IS DISTINCT FROM 'true'
      OR original_proof->'technical'->>'full_decode' IS DISTINCT FROM 'true'
      OR original_proof->'original_history' IS DISTINCT FROM old.error_messages-q
    THEN RAISE EXCEPTION 'unused_original_qualification_changed: %',old.output_number; END IF;
    UPDATE public.platform_outputs SET output_caption=caption,output_hashtags=hashtags,
      error_messages=(old.error_messages-q)||jsonb_build_object(receipt,jsonb_build_object(
        'version','3096-original-inherited-caption-backfill-v1','original_caption',old.output_caption,'original_hashtags',old.output_hashtags,
        'parent_record_id',parent.airtable_record_id,'parent_updated_at',parent.updated_at,'parent_hash',md5(to_jsonb(parent)::text),
        'independent_sibling_output',9384,'source_rule','studioEnsureOutputCaption canonical parent fallback',
        'archived_unused_qualification',original_proof,'original_approval_at',item->>'approval','caption_source_changed',false,
        'original_media_changed',false,'companion_main_record_id',main_row.airtable_record_id,'main_post_link_required',true,'requires_fresh_qualification',true,'provider_writes',0,'schedule_writes',0)),
      updated_at=clock_timestamp() WHERE id=old.id;
    SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
    IF after_row.output_caption IS DISTINCT FROM caption OR after_row.output_hashtags IS DISTINCT FROM hashtags
      OR (to_jsonb(after_row)-ARRAY['output_caption','output_hashtags','error_messages','updated_at']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['output_caption','output_hashtags','error_messages','updated_at'])
      OR after_row.error_messages-receipt IS DISTINCT FROM old.error_messages-q
      OR after_row.error_messages->receipt->'archived_unused_qualification' IS DISTINCT FROM original_proof
    THEN RAISE EXCEPTION 'unexpected_canonical_change: %',old.output_number; END IF;
  END LOOP;
END $repair$;
SELECT output_number,output_caption,output_hashtags,review_status,scheduled_post_date,publish_status,error_messages->'Studio_3096_Inherited_Caption_Backfill_v1'->>'requires_fresh_qualification' AS requires_fresh_qualification
FROM public.platform_outputs WHERE output_number IN (5727,5730) ORDER BY output_number;
