-- #3096 exact future qualification for NYC Ambiguous Dispatch MAE finals with owner-reviewed archives.
CREATE OR REPLACE FUNCTION public.studio_3096_exact_reviewed_future_miami(proof jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT coalesce(proof->>'output_record_id'='recdWF4TeFQjPui5U'
 AND proof->>'profile_record_id'='recpNlNn6U6eq0M9r'
 AND proof->'media'->>'output_number'='10676'
 AND proof->'media'->>'content_item_airtable_id'='recKaL0AZjd9ykK1r'
 AND proof->'media'->>'platform'='Instagram'
 AND proof->'media'->>'platform_output_type'='Instagram Reel'
 AND proof->'original_studio_scheduled_at'='null'::jsonb
 AND (proof->>'original_scheduled_at')::timestamptz='2027-01-07T10:30:00Z'::timestamptz
 AND proof->>'original_approval_at'='2026-11-17T18:38:06.249Z'
 AND proof->'original_history'->'Studio_3096_Owner_Reviewed_Media_v1'->>'approval_comment'='7438902101'
 AND proof->'original_history'->'Studio_3096_Owner_Reviewed_Media_v1'->>'source_archive_run'='47526305801'
 AND proof->'original_history'->'Studio_3096_Owner_Reviewed_Media_v1'->>'candidate_run'='47525622028'
 AND proof->'original_history'->>'Studio_Publish_Dispatch_Note'='held until 2027-01-07T10:30:00.000Z'
 AND proof->'original_history'->>'Studio_Publish_Dispatch_Count'='1'
 AND proof->'original_history'->>'Studio_Publish_Dispatch_At'='2026-11-17T18:38:09.489Z'
 AND proof->'technical'->>'original_approved_revision'='false'
 AND public.studio_3096_owner_reviewed_media_valid(proof->'media'||jsonb_build_object('error_messages',proof->'original_history'),proof),false);
$$;
REVOKE ALL ON FUNCTION public.studio_3096_exact_reviewed_future_miami(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_exact_reviewed_future_miami(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.studio_3096_exact_reviewed_future_nyc_mae(proof jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT coalesce(
  proof->>'profile_record_id'='recgtK8Z7eNADNtVy'
  AND proof->'technical'->>'original_approved_revision'='false'
  AND proof->'original_history'->'Studio_3096_Owner_Reviewed_Media_v1'->>'approval_comment'='7439302205'
  AND proof->'original_history'->'Studio_3096_Owner_Reviewed_Media_v1'->>'source_archive_run'='47529387389'
  AND proof->'original_history'->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'state'='committed'
  AND proof->'original_history'->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'version'='nyc-ambiguous-dispatch-mae-v1'
  AND proof->'original_history'->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'output_record_id'=proof->>'output_record_id'
  AND (proof->'original_history'->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'scheduled_for')::timestamptz
      =(proof->>'original_scheduled_at')::timestamptz
  AND (proof->>'original_studio_scheduled_at')::timestamptz
      =(proof->>'original_scheduled_at')::timestamptz
  AND proof->'original_history'->'Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1'->>'final_file_url'
      =proof->'media'->>'final_file_url'
  AND (
    (proof->>'output_record_id'='recZ4N4wlmbX4AIOa' AND proof->'media'->>'output_number'='7841'
      AND proof->'media'->>'platform'='Instagram' AND proof->'media'->>'platform_output_type'='Instagram Reel'
      AND proof->'media'->>'content_item_airtable_id'='recERUh2cykIOpXrY'
      AND (proof->>'original_scheduled_at')::timestamptz='2026-12-29T08:31:00Z'::timestamptz
      AND proof->>'original_approval_at'='2026-10-20T17:20:03.476Z'
      AND proof->'original_history'->'Studio_3096_Owner_Reviewed_Media_v1'->>'candidate_run'='46822540241')
    OR (proof->>'output_record_id'='recb8w8x9xnZSeSIp' AND proof->'media'->>'output_number'='7849'
      AND proof->'media'->>'platform'='Instagram' AND proof->'media'->>'platform_output_type'='Instagram Reel'
      AND proof->'media'->>'content_item_airtable_id'='rec9WOj2HBB0WSE5A'
      AND (proof->>'original_scheduled_at')::timestamptz='2026-12-27T08:31:00Z'::timestamptz
      AND proof->>'original_approval_at'='2026-10-20T17:17:14.073Z'
      AND proof->'original_history'->'Studio_3096_Owner_Reviewed_Media_v1'->>'candidate_run'='46897811686')
    OR (proof->>'output_record_id'='reckGYeM93u3vGchi' AND proof->'media'->>'output_number'='7869'
      AND proof->'media'->>'platform'='Facebook' AND proof->'media'->>'platform_output_type'='Facebook Reel'
      AND proof->'media'->>'content_item_airtable_id'='recBy944iD464It3Q'
      AND (proof->>'original_scheduled_at')::timestamptz='2027-01-04T03:25:00Z'::timestamptz
      AND proof->>'original_approval_at'='2026-10-20T17:21:00.938Z'
      AND proof->'original_history'->'Studio_3096_Owner_Reviewed_Media_v1'->>'candidate_run'='47478349669')
  )
  AND public.studio_3096_owner_reviewed_media_valid(proof->'media'||jsonb_build_object('error_messages',proof->'original_history'),proof)
 ,false);
$$;
REVOKE ALL ON FUNCTION public.studio_3096_exact_reviewed_future_nyc_mae(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_exact_reviewed_future_nyc_mae(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.studio_3159_predue_proof_valid(proof jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE bag jsonb:=proof->'original_history'; due timestamptz; checked timestamptz; approved timestamptz; dispatch timestamptz; exact_miami boolean; exact_nyc boolean;
BEGIN
 exact_miami:=public.studio_3096_exact_reviewed_future_miami(proof);
 exact_nyc:=public.studio_3096_exact_reviewed_future_nyc_mae(proof);
 IF proof->>'scope_source' IS DISTINCT FROM 'predue_canonical_future'
 OR proof->>'version' IS DISTINCT FROM '3159-predue-qualification-v1'
 OR proof->>'authorization_scope' IS DISTINCT FROM '3159-prevention-owner-directive'
 OR (NOT (proof ? 'original_studio_scheduled_at') OR jsonb_typeof(proof->'original_studio_scheduled_at') NOT IN ('null','string'))
 OR jsonb_typeof(bag) IS DISTINCT FROM 'object'
 OR (bag->'SM_Factory_Supabase_Approval_Receipt' IS NOT NULL AND bag->'SM_Factory_Supabase_Approval_Receipt'<>'null'::jsonb)
 OR bag ?| ARRAY['Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
 OR (NOT exact_miami AND NOT exact_nyc AND proof->'technical'->>'original_approved_revision' IS DISTINCT FROM 'true')
 OR (NOT exact_miami AND NOT exact_nyc AND coalesce(bag->>'Studio_Publish_Dispatch_Note','') ~* '^held until ')
 OR EXISTS (SELECT 1 FROM unnest(ARRAY['Publish_Started_At','Last_Publish_Attempt_At','IG_Story_Last_Attempt_At','Publish_Error_Stage','Publish_Error_Message','Manual_Completion_Status']) k WHERE nullif(bag->>k,'') IS NOT NULL)
 OR EXISTS (SELECT 1 FROM jsonb_each_text(bag) e WHERE e.key ~* 'attempt_count$' AND nullif(e.value,'') IS NOT NULL AND e.value !~ '^0+$')
 THEN RETURN false; END IF;
 due:=(proof->>'original_scheduled_at')::timestamptz;
 checked:=(proof->>'checked_at')::timestamptz;
 approved:=(proof->>'original_approval_at')::timestamptz;
 dispatch:=nullif(bag->>'Studio_Publish_Dispatch_At','')::timestamptz;
 RETURN coalesce(approved<=checked AND due>checked+interval '30 minutes' AND (exact_miami OR exact_nyc OR due<=checked+interval '48 hours')
   AND (dispatch IS NULL OR dispatch<=checked-interval '1 hour')
   AND (proof->'original_studio_scheduled_at'='null'::jsonb
        OR ((proof->>'original_studio_scheduled_at')::timestamptz=due AND (dispatch IS NOT NULL OR exact_nyc))),false);
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_text_representation THEN RETURN false;
END;$function$;
CREATE OR REPLACE FUNCTION public.studio_3159_predue_qualify(p_expected jsonb, p_evidence jsonb)
 RETURNS TABLE(id uuid)
 LANGUAGE plpgsql
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
DECLARE expected_keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 observed public.platform_outputs%ROWTYPE; locked_row public.platform_outputs%ROWTYPE; proof jsonb:=p_evidence;
BEGIN
 IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object' OR NOT(p_expected ?& expected_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_expected) k WHERE NOT(k=ANY(expected_keys)))
 OR octet_length(p_expected::text)>262144 THEN RETURN; END IF;
 observed:=jsonb_populate_record(NULL::public.platform_outputs,p_expected);
 IF observed.id IS NULL THEN RETURN; END IF;
 SELECT o.* INTO locked_row FROM public.platform_outputs o WHERE o.id=observed.id FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM unnest(expected_keys) k
   WHERE to_jsonb(locked_row)->k IS DISTINCT FROM to_jsonb(observed)->k) THEN RETURN; END IF;
 IF locked_row.review_status IS DISTINCT FROM 'Approved' OR locked_row.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR locked_row.do_not_publish IS DISTINCT FROM false OR locked_row.auto_publish_enabled IS DISTINCT FROM true
 OR (locked_row.publish_retry_eligible IS FALSE AND NOT public.studio_3096_released_story_retry_valid(locked_row)) OR locked_row.publish_method IS DISTINCT FROM 'Automated'
 OR locked_row.publish_status NOT IN ('Ready to Schedule','Ready to Publish')
 OR locked_row.test_run_id IS NOT NULL OR locked_row.published_at IS NOT NULL
 OR nullif(locked_row.platform_post_url,'') IS NOT NULL OR nullif(locked_row.publish_hold_reason,'') IS NOT NULL
 OR locked_row.publish_next_retry_at>now()
 OR coalesce(locked_row.platform_publish_response,'{}'::jsonb) NOT IN ('{}'::jsonb,'null'::jsonb)
 OR coalesce(locked_row.platform_publish_response_text,'') NOT IN ('','null','{}','[]')
 OR locked_row.error_messages->'SM_2618_Creative_QA_Hold'->>'publishing_permitted'='false'
 OR lower(coalesce(locked_row.error_messages->>'Studio_Render_Review_Hold_Active','')) IN ('true','1')
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Publish_Locked_At','IG_Story_Locked_By','IG_Story_Locked_At',
 'Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID','YouTube_Upload_Job_ID','IG_Story_Container_ID','IG_Story_Post_ID',
 'Instagram_Reel_Container_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Post_ID','FB_Photo_ID',
 'FB_Video_ID','FB_Slideshow_Meta_Video_ID','TikTok_Draft_Publish_ID','Manual_Published_URL',
 'Studio_Render_Review_Hold_ID','Studio_Review_Hold_ID','Studio_Render_Review_Hold_Owner','Studio_Render_Review_Session_ID',
 'Studio_Review_Hold_Owner']) k WHERE nullif(btrim(locked_row.error_messages->>k),'') IS NOT NULL)
 THEN RETURN; END IF;
 IF NOT(proof ?& ARRAY['version','authorization_scope','output_record_id','profile_record_id','checked_at','original_scheduled_at',
 'original_approval_at','source_commit','workflow_run','historical_nonpublication_proved','provider_disposition','technical','media','original_history'])
 OR proof->>'original_approval_at' IS DISTINCT FROM coalesce(
 locked_row.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at',locked_row.error_messages->>'Review_Decision_At')
 OR proof->>'version' IS DISTINCT FROM '3159-predue-qualification-v1'
 OR proof->>'authorization_scope' IS DISTINCT FROM '3159-prevention-owner-directive'
 OR proof->>'output_record_id' IS DISTINCT FROM locked_row.airtable_record_id
 OR proof->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR proof->>'provider_disposition' IS DISTINCT FROM 'no_known_success_or_active_operation'
 OR proof->>'source_commit' !~ '^[a-f0-9]{40}$' OR proof->>'workflow_run' !~ '^[0-9]+$'
 OR (proof->>'checked_at')::timestamptz>now() OR (proof->>'checked_at')::timestamptz<now()-interval '24 hours'
 OR NOT public.studio_3159_predue_proof_valid(proof)
 OR nullif(proof->>'checked_at','') IS NULL OR nullif(proof->>'original_scheduled_at','') IS NULL
 OR (proof->>'original_approval_at')::timestamptz>(proof->>'original_scheduled_at')::timestamptz
 OR NOT (coalesce(proof->'technical'->>'original_approved_revision'='true',false) OR public.studio_3096_owner_reviewed_media_valid(to_jsonb(locked_row),proof))
 OR proof->'technical'->>'full_decode' IS DISTINCT FROM 'true'
 OR proof->'technical'->>'geometry_duration_audio' IS DISTINCT FROM 'true'
 OR proof->'technical'->>'source_ownership' IS DISTINCT FROM 'true'
 OR jsonb_typeof(proof->'technical'->'sha256') IS DISTINCT FROM 'array'
 OR jsonb_array_length(proof->'technical'->'sha256')<1
 OR proof->'media' IS DISTINCT FROM (SELECT jsonb_object_agg(k,to_jsonb(locked_row)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k)
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles p WHERE p.id=locked_row.content_profile_id
 AND p.airtable_record_id=proof->>'profile_record_id'
 AND p.airtable_record_id IN ('recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recgtK8Z7eNADNtVy','recpNlNn6U6eq0M9r'))
 THEN RETURN; END IF;
 IF locked_row.error_messages ? 'Studio_3096_Historical_Qualification'
 OR locked_row.error_messages ? 'Studio_3096_Historical_MAE_Receipt'
 OR proof->'original_history' IS DISTINCT FROM locked_row.error_messages
 OR (proof->>'original_scheduled_at')::timestamptz IS DISTINCT FROM locked_row.scheduled_post_date
 OR (locked_row.studio_scheduled_at IS DISTINCT FROM (proof->>'original_studio_scheduled_at')::timestamptz OR locked_row.publish_hold_set_at IS NOT NULL OR locked_row.publish_hold_released_at IS NOT NULL
     OR locked_row.publish_retry_eligible IS FALSE OR locked_row.scheduled_post_date<=now()+interval '30 minutes'
     OR (NOT public.studio_3096_exact_reviewed_future_miami(proof) AND NOT public.studio_3096_exact_reviewed_future_nyc_mae(proof) AND locked_row.scheduled_post_date>now()+interval '48 hours')) THEN RETURN; END IF;
 RETURN QUERY UPDATE public.platform_outputs o SET
 error_messages=locked_row.error_messages||jsonb_build_object('Studio_3096_Historical_Qualification',proof),updated_at=now()
 WHERE o.id=locked_row.id RETURNING o.id;
END;$function$;
REVOKE ALL ON FUNCTION public.studio_3159_predue_proof_valid(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_predue_proof_valid(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.studio_3159_predue_qualify(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3159_predue_qualify(jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
