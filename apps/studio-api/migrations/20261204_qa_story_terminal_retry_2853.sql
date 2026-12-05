-- #2853 One bounded same-creative Story retry after the governed Runner
-- has independently proved exact terminal renderer failure and cached media.
-- No provider, schedule, approval, hold, creative or sibling mutations.
CREATE OR REPLACE FUNCTION public.studio_qa_story_terminal_retry_v1(
  p_expected jsonb, p_receipt jsonb
) RETURNS TABLE(id uuid)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
  r public.platform_outputs%ROWTYPE;
  expected public.platform_outputs%ROWTYPE;
  proof jsonb;
  raw text;
  k constant text := 'Studio_QA_Terminal_Render_Retry_v1';
BEGIN
  IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
     OR octet_length(p_expected::text)>524288
     OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object'
     OR octet_length(p_receipt::text)>4096
  THEN RETURN; END IF;
  expected:=jsonb_populate_record(NULL::public.platform_outputs,p_expected);
  SELECT o.* INTO r FROM public.platform_outputs o WHERE o.id=expected.id FOR UPDATE;
  IF NOT FOUND OR to_jsonb(r) IS DISTINCT FROM to_jsonb(expected)
     OR r.airtable_record_id !~ '^rec[A-Za-z0-9]{14}$'
     OR r.platform NOT IN ('Instagram','Facebook')
     OR lower(coalesce(r.studio_output_type,r.format,'')) IS DISTINCT FROM 'story'
     OR r.output_status IS DISTINCT FROM 'In Production'
     OR r.render_status IS DISTINCT FROM 'Failed'
     OR coalesce(r.review_status,'') NOT IN ('','Pending Review','Review Sent')
     OR r.publish_status IS DISTINCT FROM 'Not Ready'
     OR r.do_not_publish IS DISTINCT FROM false OR r.auto_publish_enabled IS TRUE
     OR r.test_run_id IS NOT NULL OR r.publish_hold_reason IS NOT NULL
     OR r.studio_scheduled_at IS NOT NULL OR r.youtube_scheduled_publish_at IS NOT NULL
     OR (r.scheduled_post_date IS NOT NULL AND r.scheduled_post_date<=clock_timestamp())
     OR r.published_at IS NOT NULL OR nullif(r.platform_post_url,'') IS NOT NULL
     OR r.platform_publish_response IS NOT NULL
     OR r.final_file_url IS NOT NULL OR r.studio_preview_url IS NOT NULL OR r.publish_asset_url IS NOT NULL
     OR coalesce(r.remotion_job_id,'') !~ '^job-[A-Za-z0-9-]{8,150}$'
     OR jsonb_typeof(r.remotion_props) IS DISTINCT FROM 'object'
     OR jsonb_typeof(r.selected_assets) IS DISTINCT FROM 'object'
     OR jsonb_typeof(r.render_clip_list) IS DISTINCT FROM 'array'
     OR jsonb_typeof(r.error_messages) IS DISTINCT FROM 'object'
     OR r.error_messages ? k
     OR r.error_messages ? 'SM_Factory_Supabase_Approval_Receipt'
     OR r.error_messages ? 'Studio_Media_Contract_Receipt_JSON'
     OR r.error_messages ? 'SM_2618_Creative_QA_Hold'
     OR lower(coalesce(r.error_messages->>'Studio_Render_Review_Hold_Active','')) IN ('true','1')
     OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Publish_Locked_At','Publish_Started_At',
       'Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Platform_Post_ID','Platform_Media_ID',
       'Manual_Published_URL','IG_Story_Container_ID','IG_Story_Post_ID','Studio_Approval_Claim_JSON',
       'Studio_Review_Hold_ID','Studio_Render_Review_Hold_ID','Studio_Production_Hold_Reason']) x(name)
       WHERE nullif(btrim(r.error_messages->>x.name),'') IS NOT NULL)
     OR coalesce(r.error_messages->>'Publish_Attempt_Count','0') NOT IN ('','0')
     OR coalesce(r.error_messages->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0')
     OR p_receipt->>'signature' IS DISTINCT FROM 'QA-RENDER-TERMINAL-RETRY-v1'
     OR p_receipt->>'paid_synthesis_authorized' IS DISTINCT FROM 'false'
     OR p_receipt->>'output_record_id' IS DISTINCT FROM r.airtable_record_id
     OR p_receipt->>'failed_job_id' IS DISTINCT FROM r.remotion_job_id
     OR coalesce(p_receipt->>'failure_kind','') NOT IN ('connection_reset','delay_render_timeout','browser_timeout')
     OR p_receipt->>'previous_error' IS DISTINCT FROM r.error_messages->>'Remotion_Error_Message'
     OR coalesce(p_receipt->>'source_revision_sha256','') !~ '^[a-f0-9]{64}$'
     OR p_receipt->>'checked_at' IS NULL
     OR (p_receipt->>'checked_at')::timestamptz NOT BETWEEN clock_timestamp()-interval '3 minutes' AND clock_timestamp()+interval '5 seconds'
     OR NOT EXISTS(SELECT 1 FROM public.content_items c
       JOIN public.production_requests pr ON pr.id=c.production_request_id
       JOIN public.production_request_outputs d ON d.production_request_id=pr.id
       WHERE c.id=r.content_item_id AND c.content_profile_id=r.content_profile_id
         AND pr.airtable_record_id=p_receipt->>'request_record_id'
         AND pr.production_job->>'job_id'=p_receipt->>'producer_job_id'
         AND pr.production_job->>'step'='render'
         AND d.platform_output_id=r.id AND d.enabled IS TRUE
         AND d.content_item_id=c.id AND d.platform=r.platform AND d.output_type='Story')
  THEN RETURN; END IF;
  raw:=r.error_messages->>'Studio_Story_Voiceover_Receipt_JSON';
  BEGIN
    proof:=raw::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    proof:=replace(raw,chr(92)||chr(34),chr(34))::jsonb;
  END;
  IF jsonb_typeof(proof) IS DISTINCT FROM 'object'
     OR proof->>'state' IS DISTINCT FROM 'verified'
     OR proof->>'provenance_version' IS DISTINCT FROM '1'
     OR coalesce(proof->>'sha256','') !~ '^[a-f0-9]{64}$'
     OR proof->>'sha256' IS DISTINCT FROM p_receipt->>'narration_sha256'
     OR proof->>'fingerprint' IS DISTINCT FROM p_receipt->>'fingerprint'
     OR proof->>'claim_token' IS DISTINCT FROM p_receipt->>'claim_token'
     OR NOT EXISTS(SELECT 1 FROM public.studio_story_narration_claims c
       JOIN public.content_items parent ON parent.airtable_record_id=c.content_record_id
       WHERE c.claim_token=(proof->>'claim_token')::uuid AND c.state='verified'
         AND c.output_record_id=r.airtable_record_id AND parent.id=r.content_item_id
         AND c.profile_id=r.content_profile_id AND c.fingerprint=proof->>'fingerprint'
         AND c.normalized_sha256=proof->>'sha256' AND c.provider_receipt=proof->'provider_receipt')
  THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET
    render_status='Waiting in Render Queue',remotion_job_id=NULL,remotion_props=NULL,
    error_messages=(r.error_messages-'Remotion_Status_URL'-'Remotion_Error_Message'-'Final_File_Error_Message'
      -'Remotion_Props_JSON'-'Render_Server_URL')||jsonb_build_object(k,p_receipt),
    updated_at=clock_timestamp()
  WHERE o.id=r.id RETURNING o.id;
EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN RETURN;
END;
$fn$;
REVOKE ALL ON FUNCTION public.studio_qa_story_terminal_retry_v1(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_qa_story_terminal_retry_v1(jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
