-- Exact C2634 measured narration commit after protected staging; no schema changes.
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
  k constant text := 'studio_4874_authorized_measured_narration_v1';
  stamp timestamptz := clock_timestamp();
  parent_id constant uuid := '15159814-d6fb-46b7-b25e-c2f578fe406e';
  request_id constant uuid := '1d3fa27e-0f4c-4316-8881-40ed58a4b205';
  idea_id constant uuid := 'dc607a02-02bf-473e-b8e5-9655bf68729f';
  profile_id constant uuid := '3d0d5221-9e53-4513-972c-67b70963a97d';
  expected_ids constant uuid[] := array['033a92fa-8fee-4c2c-8fe8-ca2947bdf588','f3dde452-3331-40c9-b58b-8d7db6b1e083','4329db0c-3bfe-4846-964a-ca4a42371d14','a1f2c1c3-c50e-4c5b-83c1-592adf0c40a0','075bc253-5beb-415d-897e-e214a5a9c0ab','2bb6a39f-d32e-47d0-b163-d4892d11f750']::uuid[];
  expected_slots constant jsonb := '{"033a92fa-8fee-4c2c-8fe8-ca2947bdf588":"2026-12-31 04:01:00+00","f3dde452-3331-40c9-b58b-8d7db6b1e083":"2027-01-19 09:31:00+00","4329db0c-3bfe-4846-964a-ca4a42371d14":"2027-01-21 01:33:00+00","a1f2c1c3-c50e-4c5b-83c1-592adf0c40a0":"2026-12-23 14:35:00+00","075bc253-5beb-415d-897e-e214a5a9c0ab":"2027-01-21 01:43:00+00","2bb6a39f-d32e-47d0-b163-d4892d11f750":"2026-12-23 14:45:00+00"}';
  expected_outputs constant jsonb := '{"033a92fa-8fee-4c2c-8fe8-ca2947bdf588":{"number":13669,"platform":"TikTok","kind":"Video Draft","render":null,"publish":"Not Ready","dest":"016533f0-1e0f-4414-abf4-575dfdceea8a","slot":"2026-12-31 04:01:00+00"},"f3dde452-3331-40c9-b58b-8d7db6b1e083":{"number":13670,"platform":"YouTube","kind":"Short","render":null,"publish":"Not Ready","dest":"7ea1135c-c4ac-4139-bc71-232250ad18f9","slot":"2027-01-19 09:31:00+00"},"4329db0c-3bfe-4846-964a-ca4a42371d14":{"number":13672,"platform":"Instagram","kind":"Reel","render":null,"publish":"Not Ready","dest":"f9fea735-2b8c-4039-9d95-6645ad872b3f","slot":"2027-01-21 01:33:00+00"},"a1f2c1c3-c50e-4c5b-83c1-592adf0c40a0":{"number":13674,"platform":"Facebook","kind":"Reel","render":null,"publish":"Not Ready","dest":"215d42de-7719-4d4f-b2bf-eff6604c5759","slot":"2026-12-23 14:35:00+00"},"075bc253-5beb-415d-897e-e214a5a9c0ab":{"number":13676,"platform":"Instagram","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"b974beb2-3b82-4821-870e-2edcfec6cfbf","slot":"2027-01-21 01:43:00+00"},"2bb6a39f-d32e-47d0-b163-d4892d11f750":{"number":13678,"platform":"Facebook","kind":"Story","render":"Ready for Render","publish":"Not Ready","dest":"78ca7f6a-7511-4232-8905-206aba9518d0","slot":"2026-12-23 14:45:00+00"}}';
  expected_paid constant integer[] := array[3,4,5,6,7,8];
  expected_original constant jsonb := '[{"scene":1,"history_item_id":"Og33k4wnpFJyr8UaXhyP","request_id":"yJQhk6OprhtrlQTBO1oB","date_unix":1797958936,"text_sha256":"022a755c3d989190bea8ea6a1bf440d75ce42e4ae4d20f6d6286a5f2c6106320"},{"scene":2,"history_item_id":"rVv6m4Z5Z3b2LQaD7Usa","request_id":"4Ef1yM6U1LkMFhP8Sebx","date_unix":1797958949,"text_sha256":"6fcdb4c0b14af85822394c6f6b8002e64de2eab2ec8400299e633643daa66054"}]';
  ledger jsonb;
begin
  select * into strict r from public.production_requests p where p.id=request_id for update;
  select * into strict c from public.content_items p where p.id=parent_id for update;
  select * into strict i from public.idea_candidates p where p.id=idea_id for share;
  s:=c.extras->k;
  ledger:=c.extras->'SM_4874_Missing_Narration_Scenes_v1';
  if (s->>'state'='committed') is true then
    raise exception 'already committed: verify existing receipt, do not replay';
  end if;
  if (c.content_number=2634 and c.airtable_record_id='rec4dZ5RhKyKMtAzR' and c.production_request_id=request_id and c.content_profile_id=profile_id
      and c.voiceover_status='Ready' and coalesce(c.extras->>'Voiceover_URL','')='' and coalesce(c.extras->>'Voiceover_Google_Drive_File_ID','')=''
      and coalesce(c.extras->>'Test_Run_ID','')='' and coalesce(c.extras->>'Studio_Hold_At','')=''
      and coalesce(c.extras->>'Do_Not_Publish','') in ('','false','False','0') and c.extras->>'Voice_ID'='xVQH621DS3eyBYrseRt5'
      and r.airtable_record_id='recMOFlzp8wOeOSjj' and r.promoted_content_item_id=parent_id and r.idea_candidate_id=idea_id
      and r.request_status='Promoted' and r.master_asset_status='Ready' and r.output_plan_status='Ready' and r.variant_status='Ready'
      and r.production_job->>'job_id'='spj-8c0d46970cf1' and r.production_job->>'step'='escalated'
      and r.production_job->>'error'='voiceover_claim_or_attempt_reconciliation_required'
      and coalesce(r.production_job->>'lease_token','')='' and coalesce(r.production_job->>'paused','false')='false'
      and jsonb_array_length(r.output_plan->'items')=6
      and i.airtable_record_id='receEmECm82l3aeV7' and i.status='Promoted' and i.content_profile_id=profile_id
      and coalesce(i.payload->>'Studio_Hold_At','')=''
      and jsonb_typeof(s)='object' and s->>'schema'='1' and s->>'state'='staged'
      and s->>'parent_id'=parent_id::text and s->>'request_id'=request_id::text and s->>'idea_id'=idea_id::text and s->>'profile_id'=profile_id::text
      and s->>'producer_job'='spj-8c0d46970cf1' and r.updated_at=(s->>'request_revision')::timestamptz and i.updated_at=(s->>'idea_revision')::timestamptz
      and c.updated_at=(s->>'stage_revision')::timestamptz
      and c.extras->>'Voiceover_Normalization_Details'=s->>'original_lease'
      and s->>'original_lease'='tts-lease:1797958931202:6c1c4f7215b0:f4bbda6a669e36ed'
      and encode(sha256(convert_to(c.extras->>'Voiceover_Script','UTF8')),'hex')='c6be0c86c708dc693f576f1702c014b2366a16e0525989d5a3c55a0780709cbb'
      and s->>'source_script_sha256'='c6be0c86c708dc693f576f1702c014b2366a16e0525989d5a3c55a0780709cbb'
      and md5(r.production_notes)='712e38c5cfac7c2acab0716eb454a3a8' and encode(sha256(convert_to(r.production_notes,'UTF8')),'hex')=s->>'original_notes_sha256'
      and encode(sha256(convert_to(s->>'new_notes','UTF8')),'hex')=s->>'new_notes_sha256'
      and s->>'new_notes_sha256'<>s->>'original_notes_sha256'
      and s->>'scene_count'='8' and jsonb_array_length(s->'scene_durations')=8
      and jsonb_array_length(s->'original_provider_receipts')=8
      and jsonb_array_length(s->'history_readback')=8
      and jsonb_typeof(ledger)='object' and ledger=s->'authorized_scene_ledger'
      and ledger->>'authorization'='owner_authorized_14_confirmed_missing_scenes'
      and ledger->>'parent'=parent_id::text and ledger->>'request'=request_id::text and ledger->>'job'='spj-8c0d46970cf1'
      and ledger->>'voice'='xVQH621DS3eyBYrseRt5' and ledger->>'original_lease'=s->>'original_lease'
      and ledger->>'script_sha256'=s->>'source_script_sha256' and ledger->'authorized_scenes'=to_jsonb(expected_paid)
      and jsonb_typeof(ledger->'scenes')='object' and (select count(*) from jsonb_object_keys(ledger->'scenes'))=6
      and not exists (select 1 from unnest(expected_paid) as j(scene) where
        (ledger->'scenes'->j.scene::text->>'state'='received'
         and ledger->'scenes'->j.scene::text->'receipt'=s->'original_provider_receipts'->(j.scene-1)
         and ledger->'scenes'->j.scene::text->'receipt'->>'origin'='owner_authorized_14_confirmed_missing_scenes'
         and ledger->'scenes'->j.scene::text->'receipt'->>'requested_voice_id'=ledger->>'voice'
         and ledger->'scenes'->j.scene::text->'receipt'->>'audio_sha256' ~ '^[a-f0-9]{64}$') is distinct from true)
      and not exists (select 1 from jsonb_array_elements(expected_original) x where
        (s->'original_provider_receipts'->((x->>'scene')::int-1)->>'history_item_id'=x->>'history_item_id'
         and s->'original_provider_receipts'->((x->>'scene')::int-1)->>'request_id'=x->>'request_id'
         and s->'original_provider_receipts'->((x->>'scene')::int-1)->>'text_sha256'=x->>'text_sha256'
         and s->'original_provider_receipts'->((x->>'scene')::int-1)->>'date_unix'=x->>'date_unix'
         and s->'original_provider_receipts'->((x->>'scene')::int-1)->>'origin'='original_history') is distinct from true)
      and (select count(distinct x->>'history_item_id') from jsonb_array_elements(s->'original_provider_receipts') x)=8
      and (select count(distinct x->>'request_id') from jsonb_array_elements(s->'original_provider_receipts') x)=8
      and not exists (select 1 from jsonb_array_elements(s->'history_readback') x where
        ((x->>'scene')::integer between 1 and 8
         and x->>'history_item_id'=s->'original_provider_receipts'->((x->>'scene')::integer-1)->>'history_item_id'
         and x->>'request_id'=s->'original_provider_receipts'->((x->>'scene')::integer-1)->>'request_id'
         and x->>'history_audio_sha256' ~ '^[a-f0-9]{64}$') is distinct from true)
      and (select count(distinct x->>'scene') from jsonb_array_elements(s->'history_readback') x)=8
      and coalesce(s->'rejected_quiet_retry','null'::jsonb)='null'::jsonb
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
      and elapsed between 4 and 120 and abs(total-elapsed)<0.15 and abs((select sum(value::numeric) from jsonb_array_elements_text(s->'scene_durations'))-elapsed)<0.15
      and (select min(value::numeric) from jsonb_array_elements_text(s->'scene_durations'))>0
      and receipt->>'version'='1' and receipt->>'provider'='elevenlabs'
      and receipt->>'content_id'='rec4dZ5RhKyKMtAzR' and receipt->>'profile_id'=profile_id::text and receipt->>'voice_id'='xVQH621DS3eyBYrseRt5'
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
    if (o.id=any(expected_ids) and (o.updated_at=(row_proof->>'updated_at')::timestamptz or
        (o.id='075bc253-5beb-415d-897e-e214a5a9c0ab' and o.updated_at>(row_proof->>'updated_at')::timestamptz
         and md5((to_jsonb(o)-'updated_at')::text)='5b10ac244ad58badaa6e92315817538b')) and o.output_number=(row_proof->>'num')::integer
        and o.output_number=(expected_outputs->o.id::text->>'number')::integer and o.platform=row_proof->>'platform' and o.studio_output_type=row_proof->>'route'
        and o.platform=expected_outputs->o.id::text->>'platform' and o.studio_output_type=expected_outputs->o.id::text->>'kind'
        and o.content_profile_id=profile_id and o.output_status='In Production'
        and o.render_status is not distinct from (row_proof->>'render') and o.render_status is not distinct from (expected_outputs->o.id::text->>'render')
        and o.publish_status=row_proof->>'publish' and o.publish_status=expected_outputs->o.id::text->>'publish'
        and o.review_status='Pending Review' and not o.do_not_publish and not o.auto_publish_enabled
        and o.test_run_id is null and o.remotion_job_id is null
        and o.scheduled_post_date is null and o.studio_scheduled_at is null and o.youtube_scheduled_publish_at is null
        and o.published_at is null and o.platform_post_url is null and o.production_approved_at is null
        and o.final_file_url is null and o.studio_preview_url is null and o.platform_publish_response is null and o.publish_asset_url is null
        and coalesce(o.publish_hold_reason,'')='' and coalesce(o.publish_hold_source,'')=''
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
        and d.id::text=expected_outputs->d.platform_output_id::text->>'dest' and d.scheduled_at=slot_expected and d.scheduled_at=(destination_proof->>'scheduled_at')::timestamptz and d.scheduled_at>stamp) is distinct from true
      then raise exception 'posting plan changed'; end if;
  end loop;
  if n<>6 or (select count(distinct x.platform_output_id) from public.production_request_outputs x where x.production_request_id=request_id and x.enabled)<>6
    then raise exception 'destination parity failed'; end if;

  update public.production_requests p set production_notes=s->>'new_notes',updated_at=stamp where p.id=request_id;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'request update failed'; end if;
  update public.content_items p
    set extras=(p.extras-k)||f||jsonb_build_object(k,(s-'new_notes'-'final_parent_fields')||jsonb_build_object('state','committed','committed_at',stamp,'reconciled_story_revision',jsonb_build_object('output_number',13676,'non_timestamp_row_digest','5b10ac244ad58badaa6e92315817538b'))),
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
select c.content_number,c.voiceover_status,c.extras#>>'{studio_4874_authorized_measured_narration_v1,state}' as timing_commit_state,
       c.extras#>>'{studio_4874_authorized_measured_narration_v1,audio_sha256}' as verified_audio_hash,
       c.extras->>'Voiceover_Duration_Seconds' as narration_seconds,
       (select count(*) from public.platform_outputs o where o.content_item_id=c.id) as outputs
from public.content_items c where c.id='15159814-d6fb-46b7-b25e-c2f578fe406e';
