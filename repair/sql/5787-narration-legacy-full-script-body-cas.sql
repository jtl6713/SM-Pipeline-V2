-- #5787: body-based CAS of provider-verified legacy full-script narration.
-- Requires positive original full-script receipt, denied alignment, and exact missing scene history;
-- normal native P2 may generate only the separate missing scenes.
-- No data is changed by installation. The sole mutation is two voiceover
-- metadata keys and updated_at under the existing safeguarded native caller.
create function public.studio_reconcile_legacy_full_script_voiceover_5787(
  p_parent uuid, p_request uuid, p_profile uuid, p_idea uuid,
  p_expected_updated_at timestamptz, p_expected_extras jsonb,
  p_expected_job jsonb, p_output_revisions jsonb, p_destination_revisions jsonb,
  p_receipt jsonb
) returns boolean
language plpgsql security invoker set search_path = ''
set lock_timeout = '3s'
as $function$
declare
  r public.production_requests%rowtype;
  c public.content_items%rowtype;
  i public.idea_candidates%rowtype;
  old_lease text;
  history_id text;
  script_sha text;
  lease_seconds bigint;
  changed integer;
  at timestamptz := clock_timestamp();
begin
  if p_parent is null or p_request is null or p_profile is null or p_idea is null
     or p_expected_updated_at is null
     or jsonb_typeof(p_expected_extras) is distinct from 'object'
     or jsonb_typeof(p_expected_job) is distinct from 'object'
     or jsonb_typeof(p_receipt) is distinct from 'object'
     or octet_length(p_receipt::text)>8192
     or jsonb_typeof(p_output_revisions) is distinct from 'array'
     or jsonb_typeof(p_destination_revisions) is distinct from 'array'
     or jsonb_array_length(p_output_revisions)<>6
     or jsonb_array_length(p_destination_revisions)<>6 then return false; end if;
  old_lease := p_expected_extras->>'Voiceover_Normalization_Details';
  history_id := p_receipt->>'old_provider_history_id';
  script_sha := encode(sha256(convert_to(coalesce(p_expected_extras->>'Voiceover_Script',''),'UTF8')),'hex');
  if coalesce(old_lease,'') !~ '^tts-lease:[0-9]{13}:[a-f0-9]{12}:[a-f0-9]{16}$'
     or coalesce(history_id,'') !~ '^[A-Za-z0-9_-]{8,128}$'
     or coalesce(p_receipt->>'old_provider_request_id','') !~ '^[A-Za-z0-9_-]{8,128}$'
     or coalesce(p_receipt->>'old_provider_script_sha256','') !~ '^[a-f0-9]{64}$'
     or coalesce(p_receipt->>'old_provider_audio_sha256','') !~ '^[a-f0-9]{64}$'
     or p_receipt->>'old_provider_script_sha256' is distinct from script_sha
     or p_receipt->>'alignment_status' is distinct from 'unauthorized_401'
     or p_receipt->>'scene_history_absent' is distinct from 'true'
     or coalesce(p_receipt->>'alignment_audit_job','') !~ '^[a-f0-9-]{36}
     or coalesce(p_expected_extras->>'Voiceover_Script','')=''
     or p_receipt->>'state' is distinct from 'legacy_full_script_reconciled'
     or p_receipt->>'original_lease' is distinct from old_lease
     or p_receipt->>'canonical_script_sha256' is distinct from script_sha
     or p_receipt->>'parent_id' is distinct from p_parent::text
     or p_receipt->>'request_id' is distinct from p_request::text
     or p_receipt->>'profile_id' is distinct from p_profile::text
     or p_receipt->>'idea_id' is distinct from p_idea::text
     or p_receipt->>'source_job' is distinct from p_expected_job->>'job_id'
     or coalesce(p_expected_job->>'job_id','') !~ '^spj-[a-f0-9]{12}$'
     or p_receipt->'overage_extension' is distinct from '0'::jsonb
     or coalesce(p_receipt->>'old_provider_timestamp','') !~ '^[0-9]{10}$'
     or coalesce(p_receipt->>'credit_reset','') !~ '^[0-9]{10}$'
     or coalesce(p_receipt->>'included_credit_headroom_at_check','') !~ '^[0-9]{1,9}$'
     or coalesce(p_receipt->>'scene_count','') !~ '^[0-9]{1,2}$'
     or p_receipt->>'committed_at' is null then return false; end if;
  lease_seconds := split_part(old_lease,':',2)::bigint/1000;
  if (p_receipt->>'old_provider_timestamp')::bigint not between lease_seconds and lease_seconds+1200
     or extract(epoch from at)<=lease_seconds+1200
     or (p_receipt->>'credit_reset')::bigint<=extract(epoch from at)+3600
     or (p_receipt->>'included_credit_headroom_at_check')::integer<20000
     or (p_receipt->>'scene_count')::integer not between 2 and 20
     or (p_receipt->>'committed_at')::timestamptz not between at-interval '5 minutes' and at+interval '30 seconds'
     or p_expected_extras ? 'studio_narration_legacy_full_script_recovery_5787' then return false; end if;
  select * into r from public.production_requests where id=p_request for update;
  if not found or r.promoted_content_item_id is distinct from p_parent or r.idea_candidate_id is distinct from p_idea
     or r.request_status is distinct from 'Promoted' or r.production_job is distinct from p_expected_job
     or coalesce(r.production_job->>'step','') not in ('blocked','escalated')
     or r.production_job->>'error' is distinct from 'voiceover_claim_or_attempt_reconciliation_required'
     or coalesce(r.production_job->>'paused','false')='true'
     or coalesce(r.production_job->'heal'->>'recovery_class','')='owner_hold'
     or coalesce(r.publish_status->>'Active','true')='false'
     or coalesce(r.publish_status->>'Test_Run_ID','')<>''
     or p_receipt->>'canonical_notes_sha256' is distinct from encode(sha256(convert_to(coalesce(r.production_notes,''),'UTF8')),'hex')
     then return false; end if;
  select * into i from public.idea_candidates where id=p_idea for update;
  if not found or i.status is distinct from 'Promoted' or i.content_profile_id is distinct from p_profile
     or coalesce(i.payload->>'Studio_Hold_At','')<>'' or coalesce(i.payload->>'Test_Run_ID','')<>'' then return false; end if;
  select * into c from public.content_items where id=p_parent for update;
  if not found or c.production_request_id is distinct from p_request or c.content_profile_id is distinct from p_profile
     or c.updated_at is distinct from p_expected_updated_at or c.extras is distinct from p_expected_extras
     or c.voiceover_status is distinct from 'Ready' or c.content_status is distinct from 'Ready for Voiceover'
     or coalesce(c.extras->>'Voiceover_URL','')<>'' or coalesce(c.extras->>'Voiceover_Google_Drive_File_ID','')<>''
     or coalesce(c.extras->>'Test_Run_ID','')<>'' then return false; end if;

  -- Lock the exact current family and require equality of the six output
  -- revisions and six planned destination revisions; no schedule edits.
  perform 1 from public.platform_outputs o where o.content_item_id=p_parent order by o.id for update;
  if (select count(*) from public.platform_outputs o where o.content_item_id=p_parent)<>6
     or (select count(distinct e.id) from jsonb_to_recordset(p_output_revisions) e(id uuid,updated_at timestamptz))<>6
     or (select count(*) from public.platform_outputs o
         join jsonb_to_recordset(p_output_revisions) e(id uuid,updated_at timestamptz)
           on o.id=e.id and o.updated_at=e.updated_at
         where o.content_item_id=p_parent and o.output_status='In Production'
           and coalesce(o.review_status,'Pending Review')='Pending Review'
           and coalesce(o.publish_status,'Not Ready') in ('Not Ready','')
           and coalesce(o.render_status,'Ready for Render')='Ready for Render'
           and not coalesce(o.do_not_publish,false) and coalesce(o.test_run_id,'')=''
           and o.production_approved_at is null and o.published_at is null
           and o.studio_scheduled_at is null and o.youtube_scheduled_publish_at is null and o.scheduled_post_date is null
           and (o.publish_hold_set_at is null or o.publish_hold_released_at>=o.publish_hold_set_at)
           and coalesce(o.remotion_job_id,'')='' and coalesce(o.final_file_url,'')='' and coalesce(o.studio_preview_url,'')=''
           and coalesce(o.platform_post_url,'')='' and coalesce(o.youtube_stage,'')=''
           and coalesce(o.error_messages->>'YouTube_Video_ID','')=''
           and coalesce(o.error_messages->>'YouTube_Upload_Job_ID','')=''
           and coalesce(o.error_messages->>'Platform_Post_ID','')=''
           and coalesce(o.error_messages->>'Platform_Publish_Response','')='')<>6 then return false; end if;
  perform 1 from public.production_request_outputs d where d.production_request_id=p_request and d.enabled order by d.id for update;
  if (select count(*) from public.production_request_outputs d where d.production_request_id=p_request and d.enabled)<>6
     or (select count(distinct e.id) from jsonb_to_recordset(p_destination_revisions) e(id uuid,platform_output_id uuid,updated_at timestamptz,scheduled_at timestamptz))<>6
     or (select count(*) from public.production_request_outputs d
         join jsonb_to_recordset(p_destination_revisions) e(id uuid,platform_output_id uuid,updated_at timestamptz,scheduled_at timestamptz)
           on d.id=e.id and d.platform_output_id=e.platform_output_id and d.updated_at=e.updated_at
             and d.scheduled_at is not distinct from e.scheduled_at
         join public.platform_outputs o on o.id=d.platform_output_id and o.content_item_id=p_parent
         where d.production_request_id=p_request and d.enabled)<>6
     or exists(select 1 from public.studio_render_claims_4403 a join public.platform_outputs o on a.output_id=o.id
         where o.content_item_id=p_parent and a.state in ('claimed','attached')) then return false; end if;
  update public.content_items
     set extras = extras || jsonb_build_object('studio_narration_legacy_full_script_recovery_5787',p_receipt,
                              'Voiceover_Normalization_Details','reconciled_legacy_full_script:'||history_id),
         updated_at = clock_timestamp()
   where id=p_parent and updated_at=p_expected_updated_at and extras=p_expected_extras;
  get diagnostics changed=row_count;
  return changed=1;
end
$function$;
revoke all on function public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;
do $verify$
begin
  if not has_function_privilege('service_role','public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb)','execute')
    or has_function_privilege('anon','public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb)','execute')
    or has_function_privilege('authenticated','public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb)','execute')
    or public.studio_reconcile_legacy_full_script_voiceover_5787(null,null,null,null,null,null,null,null,null,null) then
    raise exception 'unexpected narration revision function permission or null-input acceptance';
  end if;
end
$verify$;

     or coalesce(p_expected_extras->>'Voiceover_Script','')=''
     or p_receipt->>'state' is distinct from 'legacy_full_script_reconciled'
     or p_receipt->>'original_lease' is distinct from old_lease
     or p_receipt->>'canonical_script_sha256' is distinct from script_sha
     or p_receipt->>'parent_id' is distinct from p_parent::text
     or p_receipt->>'request_id' is distinct from p_request::text
     or p_receipt->>'profile_id' is distinct from p_profile::text
     or p_receipt->>'idea_id' is distinct from p_idea::text
     or p_receipt->>'source_job' is distinct from p_expected_job->>'job_id'
     or coalesce(p_expected_job->>'job_id','') !~ '^spj-[a-f0-9]{12}$'
     or p_receipt->'overage_extension' is distinct from '0'::jsonb
     or coalesce(p_receipt->>'old_provider_timestamp','') !~ '^[0-9]{10}$'
     or coalesce(p_receipt->>'credit_reset','') !~ '^[0-9]{10}$'
     or coalesce(p_receipt->>'included_credit_headroom_at_check','') !~ '^[0-9]{1,9}$'
     or coalesce(p_receipt->>'scene_count','') !~ '^[0-9]{1,2}$'
     or p_receipt->>'committed_at' is null then return false; end if;
  lease_seconds := split_part(old_lease,':',2)::bigint/1000;
  if (p_receipt->>'old_provider_timestamp')::bigint not between lease_seconds and lease_seconds+1200
     or extract(epoch from at)<=lease_seconds+1200
     or (p_receipt->>'credit_reset')::bigint<=extract(epoch from at)+3600
     or (p_receipt->>'included_credit_headroom_at_check')::integer<20000
     or (p_receipt->>'scene_count')::integer not between 1 and 20
     or (p_receipt->>'committed_at')::timestamptz not between at-interval '5 minutes' and at+interval '30 seconds'
     or p_expected_extras ? 'studio_narration_legacy_full_script_recovery_5787' then return false; end if;
  select * into r from public.production_requests where id=p_request for update;
  if not found or r.promoted_content_item_id is distinct from p_parent or r.idea_candidate_id is distinct from p_idea
     or r.request_status is distinct from 'Promoted' or r.production_job is distinct from p_expected_job
     or coalesce(r.production_job->>'step','') not in ('blocked','escalated')
     or r.production_job->>'error' is distinct from 'voiceover_claim_or_attempt_reconciliation_required'
     or coalesce(r.production_job->>'paused','false')='true'
     or coalesce(r.production_job->'heal'->>'recovery_class','')='owner_hold'
     or coalesce(r.publish_status->>'Active','true')='false'
     or coalesce(r.publish_status->>'Test_Run_ID','')<>''
     or p_receipt->>'canonical_notes_sha256' is distinct from encode(sha256(convert_to(coalesce(r.production_notes,''),'UTF8')),'hex')
     then return false; end if;
  select * into i from public.idea_candidates where id=p_idea for update;
  if not found or i.status is distinct from 'Promoted' or i.content_profile_id is distinct from p_profile
     or coalesce(i.payload->>'Studio_Hold_At','')<>'' or coalesce(i.payload->>'Test_Run_ID','')<>'' then return false; end if;
  select * into c from public.content_items where id=p_parent for update;
  if not found or c.production_request_id is distinct from p_request or c.content_profile_id is distinct from p_profile
     or c.updated_at is distinct from p_expected_updated_at or c.extras is distinct from p_expected_extras
     or c.voiceover_status is distinct from 'Ready' or c.content_status is distinct from 'Ready for Voiceover'
     or coalesce(c.extras->>'Voiceover_URL','')<>'' or coalesce(c.extras->>'Voiceover_Google_Drive_File_ID','')<>''
     or coalesce(c.extras->>'Test_Run_ID','')<>'' then return false; end if;

  -- Lock the exact current family and require equality of the six output
  -- revisions and six planned destination revisions; no schedule edits.
  perform 1 from public.platform_outputs o where o.content_item_id=p_parent order by o.id for update;
  if (select count(*) from public.platform_outputs o where o.content_item_id=p_parent)<>6
     or (select count(distinct e.id) from jsonb_to_recordset(p_output_revisions) e(id uuid,updated_at timestamptz))<>6
     or (select count(*) from public.platform_outputs o
         join jsonb_to_recordset(p_output_revisions) e(id uuid,updated_at timestamptz)
           on o.id=e.id and o.updated_at=e.updated_at
         where o.content_item_id=p_parent and o.output_status='In Production'
           and coalesce(o.review_status,'Pending Review')='Pending Review'
           and coalesce(o.publish_status,'Not Ready') in ('Not Ready','')
           and coalesce(o.render_status,'Ready for Render')='Ready for Render'
           and not coalesce(o.do_not_publish,false) and coalesce(o.test_run_id,'')=''
           and o.production_approved_at is null and o.published_at is null
           and o.studio_scheduled_at is null and o.youtube_scheduled_publish_at is null and o.scheduled_post_date is null
           and (o.publish_hold_set_at is null or o.publish_hold_released_at>=o.publish_hold_set_at)
           and coalesce(o.remotion_job_id,'')='' and coalesce(o.final_file_url,'')='' and coalesce(o.studio_preview_url,'')=''
           and coalesce(o.platform_post_url,'')='' and coalesce(o.youtube_stage,'')=''
           and coalesce(o.error_messages->>'YouTube_Video_ID','')=''
           and coalesce(o.error_messages->>'YouTube_Upload_Job_ID','')=''
           and coalesce(o.error_messages->>'Platform_Post_ID','')=''
           and coalesce(o.error_messages->>'Platform_Publish_Response','')='')<>6 then return false; end if;
  perform 1 from public.production_request_outputs d where d.production_request_id=p_request and d.enabled order by d.id for update;
  if (select count(*) from public.production_request_outputs d where d.production_request_id=p_request and d.enabled)<>6
     or (select count(distinct e.id) from jsonb_to_recordset(p_destination_revisions) e(id uuid,platform_output_id uuid,updated_at timestamptz,scheduled_at timestamptz))<>6
     or (select count(*) from public.production_request_outputs d
         join jsonb_to_recordset(p_destination_revisions) e(id uuid,platform_output_id uuid,updated_at timestamptz,scheduled_at timestamptz)
           on d.id=e.id and d.platform_output_id=e.platform_output_id and d.updated_at=e.updated_at
             and d.scheduled_at is not distinct from e.scheduled_at
         join public.platform_outputs o on o.id=d.platform_output_id and o.content_item_id=p_parent
         where d.production_request_id=p_request and d.enabled)<>6
     or exists(select 1 from public.studio_render_claims_4403 a join public.platform_outputs o on a.output_id=o.id
         where o.content_item_id=p_parent and a.state in ('claimed','attached')) then return false; end if;
  update public.content_items
     set extras = extras || jsonb_build_object('studio_narration_legacy_full_script_recovery_5787',p_receipt,
                              'Voiceover_Normalization_Details','reconciled_legacy_full_script:'||history_id),
         updated_at = clock_timestamp()
   where id=p_parent and updated_at=p_expected_updated_at and extras=p_expected_extras;
  get diagnostics changed=row_count;
  return changed=1;
end
$function$;
revoke all on function public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;
do $verify$
begin
  if not has_function_privilege('service_role','public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb)','execute')
    or has_function_privilege('anon','public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb)','execute')
    or has_function_privilege('authenticated','public.studio_reconcile_legacy_full_script_voiceover_5787(uuid,uuid,uuid,uuid,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb)','execute')
    or public.studio_reconcile_legacy_full_script_voiceover_5787(null,null,null,null,null,null,null,null,null,null) then
    raise exception 'unexpected narration revision function permission or null-input acceptance';
  end if;
end
$verify$;
