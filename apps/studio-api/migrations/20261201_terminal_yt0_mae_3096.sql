-- #3096 exact five terminal YT0 precondition failures; only normal atomic MAE
-- can reserve and finalize. Original proof runs 46571148037,46569871748,46568579161.
-- Keep disabled through pending; archive the exact terminal error and stale lock
-- only on verified future durable commit. Attempt counters and approval untouched.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_terminal_yt0_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":10569,"rid":"recHN7ouEz8n2OTGJ","id":"ed8fffaf-1642-458f-ad2e-7891ba3b660b","profile":"recgtK8Z7eNADNtVy","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"rec0pVwH7WyH7C09F","slot":"2026-11-20T21:30:00Z","secondary":null,"stable":"79ba480cc4d2c0a50e1cdde59ddbe1d6","bag":"b1929d26cac3e327fa174582ffda51d3","sha":"2d48e9567a6195d27df4662e51b0037c8843b0d718f089c58748d4e3aaf1ea0e","approval":"2026-11-20T07:08:07.140Z","tz":"America/New_York"},{"n":10570,"rid":"recJrdtjZNWnvj0Em","id":"e5b1351f-0a34-41ec-a4e0-21abdd3e8fe8","profile":"recgtK8Z7eNADNtVy","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"recN4prE1hkOw8GJl","slot":"2026-11-20T16:30:00Z","secondary":null,"stable":"d22c4f72d6b6d490bce1596ce0518aa2","bag":"8d871bfd8cf7a369c02b4582e3ddc515","sha":"4ddfc48b9971d78d7e0bc997617ad2fc77661341b01a9c8d4073f38f4bfae0c3","approval":"2026-11-20T07:08:09.328Z","tz":"America/New_York"},{"n":10596,"rid":"recnk75ykuTlc1SmO","id":"a0cb02f2-a347-424d-ac73-bf181a7757d2","profile":"recgtK8Z7eNADNtVy","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"recwWUngUeiQC2p30","slot":"2026-11-20T10:30:00Z","secondary":null,"stable":"9e99d89e278dd1871c42ab44c23f9fe5","bag":"99c8980b4334894eb6468e0e964d7b27","sha":"791efb403c8286c04d94d4bad6bde75d1a243902e23cb5f0a29eb9623a68e7af","approval":"2026-11-20T07:08:11.654Z","tz":"America/New_York"},{"n":10697,"rid":"recOGaGRhBKZ9cclA","id":"e8de4d31-9854-4581-ba2c-c1e438cf60da","profile":"recpNlNn6U6eq0M9r","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","item":"recZFUBM3WStLa4Aw","slot":"2026-11-21T10:30:00Z","secondary":null,"stable":"0185cdc60910a4c0d403f6cd3cb8c2d1","bag":"040d72bec54c75845f259f5bf9f06935","sha":"54f0034a53fbb4d1e7ee6ad1983d5a1374a642bfd158be168df733d6d9c8d5dd","approval":"2026-11-21T03:22:47.949Z","tz":"America/New_York"},{"n":10737,"rid":"recGTC0HAh430jyob","id":"f958a014-77d9-4b58-846f-1ab5ee1b4b50","profile":"recF7UAn0LkMZZrWZ","uuid":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","item":"recAlLMNO5gkfpwOr","slot":"2026-11-29T06:00:00Z","secondary":"2026-11-29T06:00:00Z","stable":"7aacd854e2140c0c824a3996be93ffc6","bag":"d332e3b472a6c99711f6e48e670b2654","sha":"e2f3a0bef60644415991154741043bc7d4d979b3c538d72eca81644494156c5f","approval":"2026-11-18T20:28:02.028Z","tz":"America/Los_Angeles"}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; result_row public.platform_outputs;
 pending_key constant text:='Studio_3096_Terminal_YT0_MAE_Pending_v1';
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
 OR old.publish_retry_eligible IS DISTINCT FROM false OR old.auto_publish_enabled IS DISTINCT FROM false OR old.do_not_publish IS DISTINCT FROM false
 OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR old.publish_method IS DISTINCT FROM 'Automated' OR old.publish_status IS DISTINCT FROM 'Ready to Schedule'
 OR old.render_status IS DISTINCT FROM 'Rendered' OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
 OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
 OR old.error_messages ?| ARRAY[proof_key,receipt_key,'Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles cp WHERE cp.id=old.content_profile_id AND cp.airtable_record_id=s->>'profile')
 THEN RETURN; END IF;
 mark:=old.error_messages->'Studio_3096_YT0_Original_Ratio_Proof_v1';prior:=old.error_messages->pending_key;
 IF mark->>'verified' IS DISTINCT FROM 'true' OR mark->>'media_run' IS DISTINCT FROM '46571148037' OR mark->>'owner_run' IS DISTINCT FROM '46569871748'
 OR mark->>'fence_run' IS DISTINCT FROM '46568579161' OR mark->'media'->>'sha256' IS DISTINCT FROM s->>'sha'
 OR mark->>'historical_nonpublication_proved' IS DISTINCT FROM 'false' OR mark->>'record_id' IS DISTINCT FROM s->>'rid'
 OR old.error_messages->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at' IS DISTINCT FROM s->>'approval'
 OR old.error_messages->>'Publish_Error_Stage' IS DISTINCT FROM 'YT0'
 OR old.error_messages->>'YouTube_Error_Message' IS DISTINCT FROM 'YT0 requires Output_Title and a completed Final_File_URL or Public_Publish_Asset_URL.'
 OR old.error_messages->>'YouTube_Package_Status' IS DISTINCT FROM 'Failed' OR old.error_messages->>'YouTube_Upload_Status' IS DISTINCT FROM 'Failed'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','YouTube_Upload_Job_ID','YouTube_Video_ID','YouTube_Idempotency_Key','YouTube_Response_JSON','Platform_Post_ID','Platform_Media_ID','Manual_Published_URL','Replace_Transaction_ID','Replace_Fingerprint']) k WHERE nullif(btrim(old.error_messages->>k),'') IS NOT NULL)
 THEN RETURN; END IF;
 IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'version' IS DISTINCT FROM '3096-historical-mae-v1'
 OR p_receipt->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR p_receipt->>'output_record_id' IS DISTINCT FROM s->>'rid' OR p_receipt->>'profile_record_id' IS DISTINCT FROM s->>'profile'
 OR p_receipt->>'platform' IS DISTINCT FROM 'YouTube' OR p_receipt->>'output_type' IS DISTINCT FROM 'YouTube Short'
 OR p_receipt->>'qualification_run' IS DISTINCT FROM '46571148037' OR p_receipt->>'qualification_commit' IS DISTINCT FROM 'e0a2de35bb572ea6054afa29dfcb2d869a3ceb60'
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('terminal-yt0-mae-3096:'||(s->>'rid')||':'||(s->>'sha'))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz< '2026-12-01T03:49:58.1966317Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now()
 THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz OR old.youtube_scheduled_publish_at IS DISTINCT FROM old.scheduled_post_date
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-01T03:49:58.1966317Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,youtube_scheduled_publish_at=clock_at,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at OR old.youtube_scheduled_publish_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  bag:=(old.error_messages-pending_key-archived_keys)||jsonb_build_object('Studio_3096_Terminal_YT0_Archive_v1',
    jsonb_build_object('version','3096-terminal-yt0-v1','original_youtube_stage',old.youtube_stage,'original_auto_publish_enabled',old.auto_publish_enabled,
    'original_retry_eligible',old.publish_retry_eligible,'original_terminal_fields',(SELECT jsonb_object_agg(k,old.error_messages->k) FROM unnest(archived_keys) k WHERE old.error_messages ? k),
    'prior_bag_md5',s->>'bag','owner_run','46569871748','media_run','46571148037','historical_nonpublication_proved',false));
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-01T03:49:58.1966317Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit','e0a2de35bb572ea6054afa29dfcb2d869a3ceb60','workflow_run','46571148037',
    'historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
    'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',jsonb_build_array(s->>'sha')),
    'media',(SELECT jsonb_object_agg(k,to_jsonb(old)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k),
    'original_history',bag);
  RETURN QUERY UPDATE public.platform_outputs o SET youtube_stage='YT0',auto_publish_enabled=true,publish_retry_eligible=true,
   updated_at=clock_timestamp(),error_messages=bag||jsonb_build_object(proof_key,proof,receipt_key,p_receipt)
   WHERE o.id=old.id RETURNING o.id;
 ELSE RETURN; END IF;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_terminal_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_terminal_yt0_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
