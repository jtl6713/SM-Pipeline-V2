-- #3096 full-body CAS. Service-role only; no approval, hold, history or media rewrites.
CREATE OR REPLACE FUNCTION public.studio_3096_historical_qualify(p_expected jsonb,p_evidence jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $fn$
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
 OR locked_row.publish_retry_eligible IS FALSE OR locked_row.publish_method IS DISTINCT FROM 'Automated'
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
 IF NOT(proof ?& ARRAY['version','authorization_comment','output_record_id','profile_record_id','checked_at','original_scheduled_at',
 'original_approval_at','source_commit','workflow_run','historical_nonpublication_proved','provider_disposition','technical','media','original_history'])
 OR proof->>'original_approval_at' IS DISTINCT FROM coalesce(
 locked_row.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at',locked_row.error_messages->>'Review_Decision_At')
 OR proof->>'version' IS DISTINCT FROM '3096-historical-qualification-v1'
 OR proof->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR proof->>'output_record_id' IS DISTINCT FROM locked_row.airtable_record_id
 OR proof->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR proof->>'provider_disposition' IS DISTINCT FROM 'no_known_success_or_active_operation'
 OR proof->>'source_commit' !~ '^[a-f0-9]{40}$' OR proof->>'workflow_run' !~ '^[0-9]+$'
 OR (proof->>'checked_at')::timestamptz>now() OR (proof->>'checked_at')::timestamptz<now()-interval '24 hours'
 OR (proof->>'original_scheduled_at')::timestamptz>='2026-11-29T23:00:00Z'::timestamptz
 OR (proof->>'original_approval_at')::timestamptz>(proof->>'original_scheduled_at')::timestamptz
 OR proof->'technical'->>'original_approved_revision' IS DISTINCT FROM 'true'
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
 OR locked_row.scheduled_post_date>=now() THEN RETURN; END IF;
 RETURN QUERY UPDATE public.platform_outputs o SET
 error_messages=locked_row.error_messages||jsonb_build_object('Studio_3096_Historical_Qualification',proof),updated_at=now()
 WHERE o.id=locked_row.id RETURNING o.id;
END;$fn$;

CREATE OR REPLACE FUNCTION public.studio_3096_historical_mae_body_cas(p_expected jsonb,p_patch jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' AS $fn$
DECLARE expected_keys constant text[]:=ARRAY['id','airtable_record_id','content_profile_id','content_item_id','platform','platform_output_type','updated_at','output_status','review_status','publish_status','publish_method','do_not_publish','auto_publish_enabled','test_run_id','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','publish_next_retry_at','asset_set_revision','error_messages','render_status','final_file_url','publish_asset_url','publish_hold_reason','publish_hold_released_at','publish_hold_set_at','output_number','content_item_airtable_id','studio_output_type','aspect_ratio','output_title','output_caption','studio_preview_url','selected_assets','render_clip_list','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode','platform_publish_response_text','publish_retry_eligible','ig_carousel_status','fb_publish_status','tiktok_draft_status','youtube_stage','assets_ready_count'];
 patch_keys constant text[]:=ARRAY['scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at','error_messages'];
 observed public.platform_outputs%ROWTYPE; locked_row public.platform_outputs%ROWTYPE; proposed public.platform_outputs%ROWTYPE;
 proof jsonb; receipt jsonb; prior jsonb; receipt_key constant text:='Studio_3096_Historical_MAE_Receipt';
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
 OR locked_row.publish_retry_eligible IS FALSE OR locked_row.publish_method IS DISTINCT FROM 'Automated'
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
 IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR NOT(p_patch ?& patch_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) x WHERE NOT(x=ANY(patch_keys)))
 OR octet_length(p_expected::text)+octet_length(p_patch::text)>262144 THEN RETURN; END IF;
 proposed:=jsonb_populate_record(NULL::public.platform_outputs,p_patch);
 proof:=locked_row.error_messages->'Studio_3096_Historical_Qualification';
 IF NOT(proof ?& ARRAY['version','authorization_comment','output_record_id','profile_record_id','checked_at','original_scheduled_at',
 'original_approval_at','source_commit','workflow_run','historical_nonpublication_proved','provider_disposition','technical','media','original_history'])
 OR proof->>'original_approval_at' IS DISTINCT FROM coalesce(
 locked_row.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at',locked_row.error_messages->>'Review_Decision_At')
 OR proof->>'version' IS DISTINCT FROM '3096-historical-qualification-v1'
 OR proof->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR proof->>'output_record_id' IS DISTINCT FROM locked_row.airtable_record_id
 OR proof->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR proof->>'provider_disposition' IS DISTINCT FROM 'no_known_success_or_active_operation'
 OR proof->>'source_commit' !~ '^[a-f0-9]{40}$' OR proof->>'workflow_run' !~ '^[0-9]+$'
 OR (proof->>'checked_at')::timestamptz>now() OR ((proof->>'checked_at')::timestamptz<now()-interval '24 hours' AND p_patch->'error_messages'->'Studio_3096_Historical_MAE_Receipt'->>'state' IS DISTINCT FROM 'committed')
 OR (proof->>'original_scheduled_at')::timestamptz>='2026-11-29T23:00:00Z'::timestamptz
 OR (proof->>'original_approval_at')::timestamptz>(proof->>'original_scheduled_at')::timestamptz
 OR proof->'technical'->>'original_approved_revision' IS DISTINCT FROM 'true'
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
 receipt:=proposed.error_messages->receipt_key;prior:=locked_row.error_messages->receipt_key;
 IF (locked_row.error_messages-'Studio_3096_Historical_Qualification'-receipt_key) IS DISTINCT FROM proof->'original_history'
 OR (proposed.error_messages-receipt_key) IS DISTINCT FROM (locked_row.error_messages-receipt_key)
 OR receipt->>'version' IS DISTINCT FROM '3096-historical-mae-v1'
 OR receipt->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR receipt->>'output_record_id' IS DISTINCT FROM locked_row.airtable_record_id
 OR receipt->>'profile_record_id' IS DISTINCT FROM proof->>'profile_record_id'
 OR receipt->>'platform' IS DISTINCT FROM locked_row.platform OR receipt->>'output_type' IS DISTINCT FROM locked_row.platform_output_type
 OR receipt->>'qualification_run' IS DISTINCT FROM proof->>'workflow_run'
 OR receipt->>'qualification_commit' IS DISTINCT FROM proof->>'source_commit'
 OR receipt->>'original_scheduled_at' IS DISTINCT FROM proof->>'original_scheduled_at'
 OR receipt->>'original_approval_at' IS DISTINCT FROM proof->>'original_approval_at'
 OR nullif(receipt->>'reservation_id','') IS NULL OR nullif(receipt->>'owner_operation_id','') IS NULL
 OR coalesce(receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR proposed.scheduled_post_date IS NULL OR proposed.studio_scheduled_at IS DISTINCT FROM proposed.scheduled_post_date
 OR (receipt->>'scheduled_for')::timestamptz IS DISTINCT FROM proposed.scheduled_post_date
 OR proposed.youtube_scheduled_publish_at IS DISTINCT FROM (CASE WHEN locked_row.platform='YouTube' THEN proposed.scheduled_post_date ELSE NULL END)
 OR proposed.updated_at IS NULL OR proposed.updated_at<locked_row.updated_at THEN RETURN; END IF;
 IF receipt->>'state'='pending_commit' THEN
   IF prior IS NOT NULL OR locked_row.error_messages ? 'Studio_Overdue_MAE_Recovery_Receipt'
   OR locked_row.error_messages ? 'SM_3159_Outage_MAE_Receipt'
   OR locked_row.scheduled_post_date IS DISTINCT FROM (proof->>'original_scheduled_at')::timestamptz
   OR locked_row.scheduled_post_date>=now() OR proposed.scheduled_post_date<=now()+interval '30 minutes'
   OR (receipt->>'planned_at')::timestamptz< (proof->>'checked_at')::timestamptz
   OR (receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 ELSIF receipt->>'state'='committed' THEN
   IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR (prior-'state') IS DISTINCT FROM (receipt-'state')
   OR proposed.scheduled_post_date IS DISTINCT FROM locked_row.scheduled_post_date
   OR proposed.studio_scheduled_at IS DISTINCT FROM locked_row.studio_scheduled_at
   OR proposed.youtube_scheduled_publish_at IS DISTINCT FROM locked_row.youtube_scheduled_publish_at THEN RETURN; END IF;
 ELSE RETURN; END IF;
 RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=proposed.scheduled_post_date,
 studio_scheduled_at=proposed.studio_scheduled_at,youtube_scheduled_publish_at=proposed.youtube_scheduled_publish_at,
 error_messages=proposed.error_messages,updated_at=proposed.updated_at WHERE o.id=locked_row.id RETURNING o.id;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_historical_qualify(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.studio_3096_historical_mae_body_cas(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_historical_qualify(jsonb,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.studio_3096_historical_mae_body_cas(jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
