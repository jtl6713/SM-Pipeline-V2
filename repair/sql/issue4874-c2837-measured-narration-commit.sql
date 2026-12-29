-- Exact C2837 measured narration commit after protected staging; no schema changes.
-- A failing assertion rolls back all six writes (request + parent + four videos).
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $commit$
declare
  c public.content_items%rowtype;
  r public.production_requests%rowtype;
  i public.idea_candidates%rowtype;
  o public.platform_outputs%rowtype;
  d public.production_request_outputs%rowtype;
  s jsonb;
  f jsonb;
  receipt jsonb;
  row_proof jsonb;
  destination_proof jsonb;
  slot_expected timestamptz;
  elapsed numeric;
  total numeric;
  n integer;
  affected integer;
  k constant text := 'studio_c2837_measured_narration_recovery_v1';
  stamp timestamptz := clock_timestamp();
  parent_id constant uuid := '75070cfd-4eb8-4744-bfa0-4dc8e817b531';
  request_id constant uuid := '86c477d7-02d1-40f0-afbe-b6db389b997e';
  idea_id constant uuid := '70869994-66d2-4075-a0fd-13f5942f32f9';
  profile_id constant uuid := '3d0d5221-9e53-4513-972c-67b70963a97d';
  expected_ids constant uuid[] := array['76a7a303-1a54-435d-963e-53636041de9b','bc500ea1-543d-4f95-92e3-39f0e1d17b50','7098782b-fdf9-4802-98df-a8a15689df56','3b787651-b8f3-4a16-8b54-e7182a23c4aa','609f8fee-b68f-4585-8aa6-45cd61c93411','6eb4a066-99fc-437d-a70d-d8c436567f72']::uuid[];
  expected_slots constant jsonb := '{"76a7a303-1a54-435d-963e-53636041de9b":null,"bc500ea1-543d-4f95-92e3-39f0e1d17b50":"2027-01-26T16:00:00Z","7098782b-fdf9-4802-98df-a8a15689df56":"2027-01-04T14:30:00Z","3b787651-b8f3-4a16-8b54-e7182a23c4aa":"2027-01-09T14:30:00Z","609f8fee-b68f-4585-8aa6-45cd61c93411":"2027-01-26T16:10:00Z","6eb4a066-99fc-437d-a70d-d8c436567f72":"2027-01-26T16:10:00Z"}';
begin
  select * into strict r from public.production_requests p where p.id=request_id for update;
  select * into strict c from public.content_items p where p.id=parent_id for update;
  select * into strict i from public.idea_candidates p where p.id=idea_id for share;
  s:=c.extras->k;
  if (s->>'state'='committed') is true then
    raise exception 'already committed: verify existing receipt, do not replay';
  end if;
  if (c.content_number=2837 and c.airtable_record_id='recRiGMF7I5W48ofR' and c.production_request_id=request_id and c.content_profile_id=profile_id
      and c.voiceover_status='Ready' and coalesce(c.extras->>'Voiceover_URL','')='' and coalesce(c.extras->>'Voiceover_Google_Drive_File_ID','')=''
      and coalesce(c.extras->>'Test_Run_ID','')='' and coalesce(c.extras->>'Studio_Hold_At','')=''
      and coalesce(c.extras->>'Do_Not_Publish','') in ('','false','False','0') and c.extras->>'Voice_ID'='xVQH621DS3eyBYrseRt5'
      and r.airtable_record_id='recDjBvHsjWvnDhkx' and r.promoted_content_item_id=parent_id and r.idea_candidate_id=idea_id
      and r.request_status='Promoted' and r.master_asset_status='Ready' and r.output_plan_status='Ready' and r.variant_status='Ready'
      and r.production_job->>'job_id'='spj-cf939221b517' and r.production_job->>'step'='escalated'
      and r.production_job->>'error'='voiceover_claim_or_attempt_reconciliation_required'
      and jsonb_array_length(r.output_plan->'items')=6
      and i.airtable_record_id='receXw9ANdvNpEuDa' and i.status='Promoted' and i.content_profile_id=profile_id
      and coalesce(i.payload->>'Studio_Hold_At','')=''
      and jsonb_typeof(s)='object' and s->>'schema'='1' and s->>'state'='staged'
      and s->>'parent_id'=parent_id::text and s->>'request_id'=request_id::text and s->>'idea_id'=idea_id::text and s->>'profile_id'=profile_id::text
      and s->>'producer_job'='spj-cf939221b517' and r.updated_at=(s->>'request_revision')::timestamptz and i.updated_at=(s->>'idea_revision')::timestamptz
      and c.updated_at=(s->>'stage_revision')::timestamptz
      and c.extras->>'Voiceover_Normalization_Details'=s->>'original_lease'
      and encode(sha256(convert_to(s->>'original_lease','UTF8')),'hex')='359edc99a99339801f542c9a999b83208c47e21b5d017ace6364ef4b19f5d93f'
      and encode(sha256(convert_to(c.extras->>'Voiceover_Script','UTF8')),'hex')='552070c93e58be256750b9be40ed115bb4747b6e9ae5ae7e607a480fd9e9b688'
      and s->>'source_script_sha256'='552070c93e58be256750b9be40ed115bb4747b6e9ae5ae7e607a480fd9e9b688'
      and encode(sha256(convert_to(r.production_notes,'UTF8')),'hex')=s->>'original_notes_sha256'
      and encode(sha256(convert_to(s->>'new_notes','UTF8')),'hex')=s->>'new_notes_sha256'
      and s->>'new_notes_sha256'<>s->>'original_notes_sha256'
      and s->>'scene_count'='10' and jsonb_array_length(s->'scene_durations')=10
      and jsonb_array_length(s->'original_provider_receipts')=10
      and jsonb_array_length(s->'output_revisions')=6 and jsonb_array_length(s->'destination_revisions')=6) is distinct from true
  then raise exception 'canonical source/staging fence rejected'; end if;

  f:=s->'final_parent_fields';
  elapsed:=(s->>'duration_seconds')::numeric;
  total:=(s->>'timeline_seconds')::numeric;
  receipt:=split_part(f->>'Voiceover_Normalization_Details',E'\n[runner-narration-v1] ',2)::jsonb;
  if (jsonb_typeof(f)='object' and (select count(*) from jsonb_object_keys(f))=9
      and f ?& array['Voiceover_URL','Voiceover_Google_Drive_File_ID','Voiceover_Normalization_Details','Voiceover_Normalized_At','Voiceover_Render_Volume','Voiceover_Normalization_Status','Voiceover_Duration_Seconds','Voiceover_Status','Content_Duration']
      and f->>'Voiceover_Status'='Generated' and f->>'Voiceover_Normalization_Status'='Normalized' and f->>'Voiceover_Render_Volume'='1'
      and (f->>'Voiceover_Duration_Seconds')::numeric=elapsed and (f->>'Content_Duration')::numeric=total
      and abs(elapsed-24.241)<=2 and abs(total-elapsed)<0.15 and abs((select sum(value::numeric) from jsonb_array_elements_text(s->'scene_durations'))-elapsed)<0.15
      and (select min(value::numeric) from jsonb_array_elements_text(s->'scene_durations'))>0
      and receipt->>'version'='1' and receipt->>'provider'='elevenlabs'
      and receipt->>'content_id'='recRiGMF7I5W48ofR' and receipt->>'profile_id'=profile_id::text and receipt->>'voice_id'='xVQH621DS3eyBYrseRt5'
      and receipt->>'script_sha256'=s->>'source_script_sha256' and receipt->>'timeline_sha256'=s->>'new_timeline_sha256'
      and receipt->>'audio_sha256'=s->>'audio_sha256' and s->>'audio_sha256' ~ '^[a-f0-9]{64}$'
      and receipt->>'attempt'=s->>'original_lease' and receipt->'provider_receipts'=s->'original_provider_receipts'
      and receipt->>'file_id'=f->>'Voiceover_Google_Drive_File_ID' and coalesce(receipt->>'file_id','')<>''
      and receipt->>'url'=f->>'Voiceover_URL' and coalesce(receipt->>'url','')<>'') is distinct from true
  then raise exception 'normalized narration receipt/timing invalid'; end if;

  -- Exactly six existing outputs, not their retry attempts. Lock existing
  -- siblings and verify the immutable output/destination revisions.
  n:=0;
  for o in select x.* from public.platform_outputs x where x.content_item_id=parent_id order by x.id for update loop
    n:=n+1;
    select value into strict row_proof from jsonb_array_elements(s->'output_revisions') where value->>'id'=o.id::text;
    if (o.id=any(expected_ids) and o.updated_at=(row_proof->>'updated_at')::timestamptz and o.output_number=(row_proof->>'num')::integer
        and o.output_number between 14889 and 14894 and o.platform=row_proof->>'platform' and o.studio_output_type=row_proof->>'route'
        and o.content_profile_id=profile_id and o.output_status='In Production' and o.render_status is null
        and o.review_status='Pending Review' and not o.do_not_publish and not o.auto_publish_enabled
        and o.test_run_id is null and o.remotion_job_id is null
        and o.scheduled_post_date is null and o.studio_scheduled_at is null and o.youtube_scheduled_publish_at is null
        and o.published_at is null and o.platform_post_url is null and o.production_approved_at is null
        and o.final_file_url is null and o.studio_preview_url is null
        and (o.publish_hold_set_at is null or o.publish_hold_released_at>=o.publish_hold_set_at)) is distinct from true
      then raise exception 'output changed: %',o.output_number; end if;
  end loop;
  if n<>6 or (select count(distinct (x.platform,x.studio_output_type)) from public.platform_outputs x where x.content_item_id=parent_id)<>6
    then raise exception 'output family/route parity failed'; end if;
  if exists(select 1 from public.studio_render_claims_4403 x where x.output_id=any(expected_ids) and x.state in ('claimed','attached'))
    then raise exception 'render ownership changed'; end if;
  n:=0;
  for d in select x.* from public.production_request_outputs x where x.production_request_id=request_id and x.enabled order by x.id for update loop
    n:=n+1;
    select value into strict destination_proof from jsonb_array_elements(s->'destination_revisions') where value->>'id'=d.id::text;
    slot_expected:=(expected_slots->>d.platform_output_id::text)::timestamptz;
    if (d.content_item_id=parent_id and d.platform_output_id=any(expected_ids)
        and d.platform_output_id::text=destination_proof->>'output_id' and d.updated_at=(destination_proof->>'updated_at')::timestamptz
        and d.scheduled_at is not distinct from slot_expected and d.scheduled_at is not distinct from (destination_proof->>'scheduled_at')::timestamptz and (slot_expected is null or d.scheduled_at>stamp)) is distinct from true
      then raise exception 'posting plan changed'; end if;
  end loop;
  if n<>6 or (select count(distinct x.platform_output_id) from public.production_request_outputs x where x.production_request_id=request_id and x.enabled)<>6
    then raise exception 'destination parity failed'; end if;

  update public.production_requests p set production_notes=s->>'new_notes',updated_at=stamp where p.id=request_id;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'request update failed'; end if;
  update public.content_items p
    set extras=(p.extras-k)||f||jsonb_build_object(k,(s-'new_notes'-'final_parent_fields')||jsonb_build_object('state','committed','committed_at',stamp)),
        voiceover_status='Generated',updated_at=stamp where p.id=parent_id;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'parent update failed'; end if;
  update public.platform_outputs p
    set error_messages=coalesce(p.error_messages,'{}'::jsonb)||jsonb_build_object(
        'Studio_Effective_Video_Duration_Seconds',total,'Target_Final_Length',total,
        'Voiceover_Duration_Seconds',elapsed,'Studio_Effective_Voiceover_Duration_Seconds',elapsed,'Studio_Effective_Voiceover_Tail_Seconds',0),
        updated_at=stamp
    where p.id=any(expected_ids) and lower(p.studio_output_type)<>'story';
  get diagnostics affected=row_count;
  if affected<>4 then raise exception 'non-Story count changed'; end if;
end
$commit$;
commit;
select c.content_number,c.voiceover_status,c.extras#>>'{studio_c2837_measured_narration_recovery_v1,state}' as timing_commit_state,
       c.extras#>>'{studio_c2837_measured_narration_recovery_v1,audio_sha256}' as verified_audio_hash,
       c.extras->>'Voiceover_Duration_Seconds' as narration_seconds,
       (select count(*) from public.platform_outputs o where o.content_item_id=c.id) as outputs
from public.content_items c where c.id='75070cfd-4eb8-4744-bfa0-4dc8e817b531';
