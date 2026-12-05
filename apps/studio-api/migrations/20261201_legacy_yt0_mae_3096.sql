-- #3096 exact five terminal YT0 precondition failures; only normal atomic MAE
-- can reserve and finalize. Original proof runs 46588787325,46591546431,46592730444.
-- Keep disabled through pending; archive the exact terminal error and stale lock
-- only on verified future durable commit. Attempt counters and approval untouched.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_legacy_yt0_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":10557,"rid":"recom0qJxPDzuEBHa","id":"a0272957-c450-4b2e-a839-111e522397eb","uuid":"3d0d5221-9e53-4513-972c-67b70963a97d","profile":"recT2rbKX3MF7cVFU","item":"recD20p1xMFgGAetk","slot":"2026-11-30T09:31:00.000Z","secondary":"2026-11-30T09:31:00.000Z","approval":"2026-11-17T03:20:10.145Z","sha":"eeef09b391364d41040720f53df840ecea3c842205c00946720de889ee70dfff","stable":"f47d8e7daea9aa74c085e45a9c38a611","bag":"bc2e78269d16d1a566628d3f1afbb0ab","locked":"2026-11-17T11:32:01Z","attempts":"2","dispatch_count":"2","tz":"America/Chicago"}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; result_row public.platform_outputs;
 pending_key constant text:='Studio_3096_Legacy_YT0_MAE_Pending_v1';
 receipt_key constant text:='Studio_3096_Historical_MAE_Receipt';
 proof_key constant text:='Studio_3096_Historical_Qualification';
 archived_keys constant text[]:=ARRAY['Publish_Locked_At','Publish_Locked_By','Publish_Error_Stage','Publish_Error_Message','YouTube_Error_Message','YouTube_Package_Status','YouTube_Upload_Status'];
BEGIN
 SELECT value INTO s FROM jsonb_array_elements(scope) WHERE value->>'id'=p_id::text;
 IF s IS NULL OR p_expected_updated_at IS NULL OR jsonb_typeof(p_expected_bag) IS DISTINCT FROM 'object' OR octet_length(p_expected_bag::text)>65536 THEN RETURN; END IF;
 SELECT o.* INTO old FROM public.platform_outputs o WHERE o.id=p_id FOR UPDATE;
 IF NOT FOUND OR old.updated_at IS DISTINCT FROM p_expected_updated_at OR old.error_messages IS DISTINCT FROM p_expected_bag
 OR md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at'])::text) IS DISTINCT FROM s->>'stable'
 OR md5((old.error_messages-pending_key)::text) IS DISTINCT FROM s->>'bag'
 OR old.output_number IS DISTINCT FROM (s->>'n')::integer OR old.airtable_record_id IS DISTINCT FROM s->>'rid'
 OR old.content_item_airtable_id IS DISTINCT FROM s->>'item' OR old.content_profile_id IS DISTINCT FROM (s->>'uuid')::uuid
 OR old.platform IS DISTINCT FROM 'YouTube' OR old.platform_output_type IS DISTINCT FROM 'YouTube Short'
 OR old.youtube_stage IS DISTINCT FROM 'Terminal Error' OR old.aspect_ratio IS DISTINCT FROM '9:16' OR old.selected_assets->>'aspect_ratio' IS DISTINCT FROM '9:16'
 OR old.publish_retry_eligible IS DISTINCT FROM false OR old.auto_publish_enabled IS DISTINCT FROM true OR old.do_not_publish IS DISTINCT FROM false
 OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR old.publish_method IS DISTINCT FROM 'Automated' OR old.publish_status IS DISTINCT FROM 'Ready to Publish'
 OR old.render_status IS DISTINCT FROM 'Rendered' OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
 OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
 OR old.error_messages ?| ARRAY[proof_key,receipt_key,'Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles cp WHERE cp.id=old.content_profile_id AND cp.airtable_record_id=s->>'profile')
 THEN RETURN; END IF;
 mark:=old.error_messages->'Studio_3096_YT0_10557_Original_Ratio_Proof_v1';prior:=old.error_messages->pending_key;
 IF mark->>'media_run' IS DISTINCT FROM '46588787325' OR mark->>'sha256' IS DISTINCT FROM s->>'sha' OR mark->>'source_request' IS DISTINCT FROM 'recuV9OoDo5YxZF2q' OR mark->>'original_approval' IS DISTINCT FROM s->>'approval'
 OR mark->>'historical_nonpublication_proved' IS DISTINCT FROM 'false' OR mark->>'retry_authorized' IS DISTINCT FROM 'false'
 OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM s->>'approval' OR old.error_messages ? 'SM_Factory_Supabase_Approval_Receipt' OR old.error_messages->>'Publish_Locked_At' IS DISTINCT FROM s->>'locked' OR old.error_messages->>'Publish_Attempt_Count' IS DISTINCT FROM s->>'attempts' OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS DISTINCT FROM s->>'dispatch_count'
 OR old.error_messages->>'Publish_Error_Stage' IS DISTINCT FROM 'YT0'
 OR old.error_messages->>'YouTube_Error_Message' IS DISTINCT FROM 'YT0 requires Output_Title and a completed Final_File_URL or Public_Publish_Asset_URL.'
 OR old.error_messages->>'YouTube_Package_Status' IS DISTINCT FROM 'Failed' OR old.error_messages->>'YouTube_Upload_Status' IS DISTINCT FROM 'Failed'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','YouTube_Upload_Job_ID','YouTube_Video_ID','YouTube_Idempotency_Key','YouTube_Response_JSON','Platform_Post_ID','Platform_Media_ID','Manual_Published_URL','Replace_Transaction_ID','Replace_Fingerprint']) k WHERE nullif(btrim(old.error_messages->>k),'') IS NOT NULL)
 THEN RETURN; END IF;
 IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'version' IS DISTINCT FROM '3096-historical-mae-v1'
 OR p_receipt->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR p_receipt->>'output_record_id' IS DISTINCT FROM s->>'rid' OR p_receipt->>'profile_record_id' IS DISTINCT FROM s->>'profile'
 OR p_receipt->>'platform' IS DISTINCT FROM 'YouTube' OR p_receipt->>'output_type' IS DISTINCT FROM 'YouTube Short'
 OR p_receipt->>'qualification_run' IS DISTINCT FROM '46588787325' OR p_receipt->>'qualification_commit' IS DISTINCT FROM '761d3755619a865cde2d09a409651cc2e0b43aa8'
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('legacy-yt0-mae-3096:'||(s->>'rid')||':'||(s->>'sha'))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz< '2026-12-01T06:44:28.6363622Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now()
 THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz OR old.youtube_scheduled_publish_at IS DISTINCT FROM old.scheduled_post_date
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-01T06:44:28.6363622Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,youtube_scheduled_publish_at=clock_at,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at OR old.youtube_scheduled_publish_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  bag:=(old.error_messages-pending_key-archived_keys)||jsonb_build_object('Studio_3096_Legacy_YT0_Archive_v1',
    jsonb_build_object('version','3096-legacy-yt0-v1','original_youtube_stage',old.youtube_stage,'original_auto_publish_enabled',old.auto_publish_enabled,
    'original_retry_eligible',old.publish_retry_eligible,'original_terminal_fields',(SELECT jsonb_object_agg(k,old.error_messages->k) FROM unnest(archived_keys) k WHERE old.error_messages ? k),
    'prior_bag_md5',s->>'bag','owner_run','46591546431','media_run','46588787325','historical_nonpublication_proved',false));
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-01T06:44:28.6363622Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit','761d3755619a865cde2d09a409651cc2e0b43aa8','workflow_run','46588787325',
    'historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
    'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(s->>'sha')),
    'media',(SELECT jsonb_object_agg(k,to_jsonb(old)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k),
    'original_history',bag);
  RETURN QUERY UPDATE public.platform_outputs o SET youtube_stage='YT0',auto_publish_enabled=true,publish_retry_eligible=true,
   updated_at=clock_timestamp(),error_messages=bag||jsonb_build_object(proof_key,proof,receipt_key,p_receipt)
   WHERE o.id=old.id RETURNING o.id;
 ELSE RETURN; END IF;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_legacy_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_legacy_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
