-- Exact C2633 measured narration commit after protected staging; no schema changes.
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
  parent_id constant uuid := 'f53f909a-d8b9-4d4c-a33d-5bada9bc12c7';
  request_id constant uuid := '8922c57b-44c7-4d7a-a580-44f673a45d62';
  idea_id constant uuid := 'c5576d44-2c19-47b5-ac19-59110d983316';
  profile_id constant uuid := 'aa4b857d-e588-46aa-97ba-77cdd3c25dff';
  expected_ids constant uuid[] := array['df51d5d5-ca54-4122-9bf1-5db02e3b0c10','64163d7c-a360-4842-89f4-bb8b050ca12e','41b72751-c5c6-4ab1-8fa0-c115a89ee6c5','dd5bcc14-d300-47fc-9604-245482c0348c','cbb08eea-5e57-49a4-8fbc-a8304ba23420','2a585af4-0e68-4c77-b404-6bdd4bb4da8c']::uuid[];
  expected_slots constant jsonb := '{"df51d5d5-ca54-4122-9bf1-5db02e3b0c10":"2027-01-20 15:00:00+00","64163d7c-a360-4842-89f4-bb8b050ca12e":"2027-01-20 03:23:00+00","41b72751-c5c6-4ab1-8fa0-c115a89ee6c5":"2027-01-18 06:01:00+00","dd5bcc14-d300-47fc-9604-245482c0348c":"2027-01-16 06:01:00+00","cbb08eea-5e57-49a4-8fbc-a8304ba23420":"2027-01-20 15:10:00+00","2a585af4-0e68-4c77-b404-6bdd4bb4da8c":"2027-01-20 03:33:00+00"}';
  expected_outputs constant jsonb := '{"df51d5d5-ca54-4122-9bf1-5db02e3b0c10":{"number":13663,"platform":"Instagram","kind":"Reel","render":null,"publish":"Not Ready","dest":"14b66211-c1fc-4b35-bb7d-bdf42b5cd8bc","slot":"2027-01-20 15:00:00+00"},"64163d7c-a360-4842-89f4-bb8b050ca12e":{"number":13664,"platform":"Facebook","kind":"Reel","render":null,"publish":"Not Ready","dest":"ea2b61fe-b9bd-4631-b2b2-f5379f1b0fff","slot":"2027-01-20 03:23:00+00"},"41b72751-c5c6-4ab1-8fa0-c115a89ee6c5":{"number":13665,"platform":"YouTube","kind":"Short","render":null,"publish":"Ready to Publish","dest":"b21092b9-6025-4a10-9af2-ef094be1200b","slot":"2027-01-18 06:01:00+00"},"dd5bcc14-d300-47fc-9604-245482c0348c":{"number":13666,"platform":"TikTok","kind":"Video Draft","render":null,"publish":"Ready to Publish","dest":"a375b04d-6e18-4ce7-8556-6d9f3bb7be4b","slot":"2027-01-16 06:01:00+00"},"cbb08eea-5e57-49a4-8fbc-a8304ba23420":{"number":13667,"platform":"Instagram","kind":"Story","render":"Ready for Render","publish":"Not Ready","dest":"9d42bb05-9d5e-4d65-bca9-c17a1c332785","slot":"2027-01-20 15:10:00+00"},"2a585af4-0e68-4c77-b404-6bdd4bb4da8c":{"number":13668,"platform":"Facebook","kind":"Story","render":"Ready for Render","publish":"Not Ready","dest":"1808f886-23fa-49a6-8585-65c1ca3b11f1","slot":"2027-01-20 03:33:00+00"}}';
  expected_paid constant integer[] := array[7,8,9];
  expected_original constant jsonb := '[{"scene":1,"history_item_id":"np4C1XK1GV5Pj8MXeyTg","request_id":"FHm6ypv7lbJUD7ZEaE00","date_unix":1797958878,"text_sha256":"387e39e389988da036609ac2cb61df39aee734763705276eff4ad32f5209c029"},{"scene":2,"history_item_id":"iHkerFIr83reHHIQQn2N","request_id":"mPSqejB3sNEilRgknJzC","date_unix":1797958882,"text_sha256":"14a6e31d52bd75b7747c7d334967aeee7dd542c5f0decfccdbee2d4cd202b9cc"},{"scene":4,"history_item_id":"wy4ngFK11v3fuRTwCuzU","request_id":"cbXeFvFXN0NOcgqmY6xw","date_unix":1797958893,"text_sha256":"8b277fd0bd11fd0f927be750dcb8873d4561a74c65ca785c7d28a9f7545f27f4"},{"scene":5,"history_item_id":"IJcdYQaOmJWj0CbvBeEy","request_id":"5lgc0yu4Mb2iKU1bdY2N","date_unix":1797958896,"text_sha256":"71e26ac508836f14cec9ffdec96e14f8475c0a56625f5d9a1a8b119ffbf64d4a"},{"scene":6,"history_item_id":"Q3BHWxvyHXrhdH5SWNQ7","request_id":"Vi3Wm37l8PUOrniY5X1V","date_unix":1797958900,"text_sha256":"f7f307279e8ee5764dd9706ea4323f298f8074751699f9002abb18436011b01c"}]';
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
  if (c.content_number=2633 and c.airtable_record_id='recy8qdJcYmhcDrXk' and c.production_request_id=request_id and c.content_profile_id=profile_id
      and c.voiceover_status='Ready' and coalesce(c.extras->>'Voiceover_URL','')='' and coalesce(c.extras->>'Voiceover_Google_Drive_File_ID','')=''
      and coalesce(c.extras->>'Test_Run_ID','')='' and coalesce(c.extras->>'Studio_Hold_At','')=''
      and coalesce(c.extras->>'Do_Not_Publish','') in ('','false','False','0') and c.extras->>'Voice_ID'='hv8WzBOrsvuSUeIQGOCM'
      and r.airtable_record_id='recdBT2kI0QudkkrP' and r.promoted_content_item_id=parent_id and r.idea_candidate_id=idea_id
      and r.request_status='Promoted' and r.master_asset_status='Ready' and r.output_plan_status='Ready' and r.variant_status='Ready'
      and r.production_job->>'job_id'='spj-248d07d9e27f' and r.production_job->>'step'='escalated'
      and r.production_job->>'error'='voiceover_claim_or_attempt_reconciliation_required'
      and coalesce(r.production_job->>'lease_token','')='' and coalesce(r.production_job->>'paused','false')='false'
      and jsonb_array_length(r.output_plan->'items')=6
      and i.airtable_record_id='rec3VYrdi1VKYr1AQ' and i.status='Promoted' and i.content_profile_id=profile_id
      and coalesce(i.payload->>'Studio_Hold_At','')=''
      and jsonb_typeof(s)='object' and s->>'schema'='1' and s->>'state'='staged'
      and s->>'parent_id'=parent_id::text and s->>'request_id'=request_id::text and s->>'idea_id'=idea_id::text and s->>'profile_id'=profile_id::text
      and s->>'producer_job'='spj-248d07d9e27f' and r.updated_at=(s->>'request_revision')::timestamptz and i.updated_at=(s->>'idea_revision')::timestamptz
      and c.updated_at=(s->>'stage_revision')::timestamptz
      and c.extras->>'Voiceover_Normalization_Details'=s->>'original_lease'
      and s->>'original_lease'='tts-lease:1797958873091:014be78ddca0:ac261cf4760592e3'
      and encode(sha256(convert_to(c.extras->>'Voiceover_Script','UTF8')),'hex')='6c10b7080f77a9ad38c08503cdf7d25c665643a6fdbcce2a6effb269b3dbc5b5'
      and s->>'source_script_sha256'='6c10b7080f77a9ad38c08503cdf7d25c665643a6fdbcce2a6effb269b3dbc5b5'
      and md5(r.production_notes)='cca95f6e6ab34905d8aaafbf2ff4591e' and encode(sha256(convert_to(r.production_notes,'UTF8')),'hex')=s->>'original_notes_sha256'
      and encode(sha256(convert_to(s->>'new_notes','UTF8')),'hex')=s->>'new_notes_sha256'
      and s->>'new_notes_sha256'<>s->>'original_notes_sha256'
      and s->>'scene_count'='9' and jsonb_array_length(s->'scene_durations')=9
      and jsonb_array_length(s->'original_provider_receipts')=9
      and jsonb_array_length(s->'history_readback')=9
      and jsonb_typeof(ledger)='object' and ledger=s->'authorized_scene_ledger'
      and ledger->>'authorization'='owner_authorized_14_confirmed_missing_scenes'
      and ledger->>'parent'=parent_id::text and ledger->>'request'=request_id::text and ledger->>'job'='spj-248d07d9e27f'
      and ledger->>'voice'='hv8WzBOrsvuSUeIQGOCM' and ledger->>'original_lease'=s->>'original_lease'
      and ledger->>'script_sha256'=s->>'source_script_sha256' and ledger->'authorized_scenes'=to_jsonb(expected_paid)
      and jsonb_typeof(ledger->'scenes')='object' and (select count(*) from jsonb_object_keys(ledger->'scenes'))=3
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
      and (select count(distinct x->>'history_item_id') from jsonb_array_elements(s->'original_provider_receipts') x)=9
      and (select count(distinct x->>'request_id') from jsonb_array_elements(s->'original_provider_receipts') x)=9
      and not exists (select 1 from jsonb_array_elements(s->'history_readback') x where
        ((x->>'scene')::integer between 1 and 9
         and x->>'history_item_id'=s->'original_provider_receipts'->((x->>'scene')::integer-1)->>'history_item_id'
         and x->>'request_id'=s->'original_provider_receipts'->((x->>'scene')::integer-1)->>'request_id'
         and x->>'history_audio_sha256' ~ '^[a-f0-9]{64}$') is distinct from true)
      and (select count(distinct x->>'scene') from jsonb_array_elements(s->'history_readback') x)=9
      and s->'original_provider_receipts'->2->>'history_item_id'='I8OxlbivCrJT0NDFnhmZ'
      and s->'original_provider_receipts'->2->>'request_id'='LLxvArbQD8JnMzQBywcA'
      and s->'rejected_quiet_retry'->>'history_item_id'='NIvCl1fB2d1yviEOXfn3'
      and s->'rejected_quiet_retry'->>'reason'='original_p2_quiet_retry_below_minus18'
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
      and receipt->>'content_id'='recy8qdJcYmhcDrXk' and receipt->>'profile_id'=profile_id::text and receipt->>'voice_id'='hv8WzBOrsvuSUeIQGOCM'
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
select c.content_number,c.voiceover_status,c.extras#>>'{studio_4874_authorized_measured_narration_v1,state}' as timing_commit_state,
       c.extras#>>'{studio_4874_authorized_measured_narration_v1,audio_sha256}' as verified_audio_hash,
       c.extras->>'Voiceover_Duration_Seconds' as narration_seconds,
       (select count(*) from public.platform_outputs o where o.content_item_id=c.id) as outputs
from public.content_items c where c.id='f53f909a-d8b9-4d4c-a33d-5bada9bc12c7';
