\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create table public.content_profiles(id uuid primary key,airtable_record_id text);
create table public.content_items(id uuid primary key,airtable_record_id text,content_number integer,content_title text);
create table public.platform_outputs(
  id uuid primary key,
  airtable_record_id text unique not null,
  output_number integer,
  content_item_id uuid,
  content_profile_id uuid,
  platform text,
  format text,
  platform_output_type text,
  studio_output_type text,
  aspect_ratio text,
  output_status text,
  render_status text,
  review_status text,
  publish_status text,
  publish_method text,
  do_not_publish boolean,
  test_run_id text,
  output_title text,
  output_caption text,
  thumbnail_url text,
  final_file_url text,
  publish_asset_url text,
  studio_preview_url text,
  platform_post_url text,
  scheduled_post_date timestamptz,
  studio_scheduled_at timestamptz,
  youtube_scheduled_publish_at timestamptz,
  published_at timestamptz,
  remotion_job_id text,
  selected_clip_count integer,
  publish_next_retry_at timestamptz,
  youtube_stage text,
  tiktok_draft_status text,
  auto_publish_enabled boolean,
  tiktok_draft_type text,
  asset_aspect_family text,
  image_count integer,
  image_output_selected boolean,
  fb_publish_status text,
  fb_image_publish_mode text,
  studio_effective_voiceover_mode text,
  studio_effective_background_music_mode text,
  publish_retry_eligible boolean,
  ig_carousel_status text,
  ig_carousel_next_retry_at timestamptz,
  ig_carousel_child_count integer,
  ig_carousel_children_ready_count integer,
  assets_ready_count integer,
  asset_set_revision integer,
  fb_resolved_publish_mode text,
  tiktok_9x16_ready_count integer,
  error_messages jsonb,
  created_at timestamptz,
  updated_at timestamptz,
  home_failure_candidate boolean
);
\ir ../migrations/20261129_exception_observation_boundary_3096.sql
\ir ../migrations/20261229_compact_exception_observation_5787.sql
\ir ../migrations/20261229_narrow_exception_observation_identity_sort_5787.sql
insert into public.content_profiles values('10000000-0000-0000-0000-000000000001','rec00000000009001');
insert into public.content_items values('20000000-0000-0000-0000-000000000001','rec00000000009002',9002,'fixture');
-- Exact original real-world scale, no production content. Every record retains
-- an identity and revision; only the narrow closed receipt subset may compact.
insert into public.platform_outputs(id,airtable_record_id,output_number,content_profile_id,content_item_id,platform,
output_status,publish_status,review_status,render_status,do_not_publish,home_failure_candidate,published_at,platform_post_url,scheduled_post_date,updated_at,error_messages)
select md5('fixture-'||n)::uuid,'rec'||lpad(n::text,14,'0'),n,
'10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Instagram',
case when n=7 then 'Approved for Publishing' else 'Published' end,
case when n=7 then 'Ready to Schedule' else 'Published' end,'Approved','Rendered',n=2,n=3,
case when n in (4,7) then null else '2026-12-28T00:00:00Z'::timestamptz end,
case when n in (5,7) then null else 'https://example.invalid/p/'||n end,
'2026-12-27T00:00:00Z','2026-12-29T00:00:00Z',
jsonb_build_object('fixture_large_bag',repeat('xyz',2000),'Publish_Error_Message','fixture')
from generate_series(1,13108) n;
update public.platform_outputs set content_item_id=null where output_number=6;
-- All rows except explicitly new non-production fixture must be captured.
insert into public.platform_outputs(id,airtable_record_id,output_number,test_run_id) values(md5('test-only')::uuid,'rec00000000020000',20000,'nonproduction');
do $$
declare
  obs uuid:='30000000-0000-0000-0000-000000000001';
  receipt jsonb;
  actual jsonb;
begin
  receipt:=public.studio_capture_exception_observation(obs);
  if (receipt->>'row_count')::int<>13108 then raise exception 'exact count over old ceiling failed: %',receipt; end if;
  if (select count(*) from public.studio_exception_observation_rows where observation_id=obs)<>13108
      or (select count(distinct output_record_id) from public.studio_exception_observation_rows where observation_id=obs)<>13108
      or exists(select 1 from public.studio_exception_observation_rows where observation_id=obs and
        (ordinal<>(payload->>'output_number')::int or output_record_id<>payload->>'airtable_record_id' or payload->>'updated_at' is null))
      then raise exception 'coverage or source revision lost'; end if;
  if exists(select 1 from public.studio_exception_observation_rows where observation_id=obs and ordinal in (2,3,4,5,6,7)
      and not (payload->'error_messages' ? 'fixture_large_bag')) then raise exception 'unsafe compaction'; end if;
  if exists(select 1 from public.studio_exception_observation_rows where observation_id=obs and ordinal not in (2,3,4,5,6,7)
      and (payload->'error_messages'<>'{}'::jsonb or home_open or qa_failed_candidate or
      payload->>'published_at' is null or payload->>'platform_post_url' is null)) then raise exception 'settled receipt proof lost'; end if;
  select jsonb_build_object('failed',count(*) filter(where qa_failed_candidate),'due',count(*) filter(where qa_due_candidate),
    'home',(select coalesce(jsonb_object_agg(profile_record_id,n),'{}'::jsonb) from
      (select profile_record_id,count(*) n from public.studio_exception_observation_rows where observation_id=obs and home_open and profile_record_id is not null group by profile_record_id) h)) into actual
  from public.studio_exception_observation_rows where observation_id=obs;
  if actual<>receipt->'scope_counts' then raise exception 'scope counts differ'; end if;
  if public.studio_capture_exception_observation(obs)<>receipt then raise exception 'same observation not immutable'; end if;
  if has_function_privilege('anon','public.studio_capture_exception_observation(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.studio_capture_exception_observation(uuid)','EXECUTE')
    or not has_function_privilege('service_role','public.studio_capture_exception_observation(uuid)','EXECUTE')
    then raise exception 'RPC grants weakened'; end if;
end $$;
-- Confirm the narrow ordinal join covers the exact authoritative physical rows,
-- including null output numbers with stable secondary identity sorting. One
-- observation remains immutable while the source changes; compare the second.
update public.platform_outputs set output_number=null
where airtable_record_id in ('rec00000000000008','rec00000000000009');
do $$
declare obs uuid:='30000000-0000-0000-0000-000000000003'; receipt jsonb;
begin
  receipt:=public.studio_capture_exception_observation(obs);
  if (receipt->>'row_count')::int<>13108 then raise exception 'narrow ordinal capture incomplete'; end if;
  if exists(
    select 1 from
      (select airtable_record_id,row_number() over(order by output_number asc nulls last,airtable_record_id asc)::int as ordinal
       from public.platform_outputs where test_run_id is null) a
    full join
      (select output_record_id,ordinal from public.studio_exception_observation_rows where observation_id=obs) b
    using(ordinal)
    where a.airtable_record_id is distinct from b.output_record_id
  ) then raise exception 'narrow identity ordered coverage differs'; end if;
  if (select payload->>'output_number' from public.studio_exception_observation_rows
      where observation_id='30000000-0000-0000-0000-000000000001' and output_record_id='rec00000000000008') is distinct from '8'
      then raise exception 'existing observation changed after source change'; end if;
  delete from public.studio_exception_observations where id=obs;
end $$;
update public.platform_outputs set output_number=case airtable_record_id when 'rec00000000000008' then 8 else 9 end
where airtable_record_id in ('rec00000000000008','rec00000000000009');
-- Deliberate overflow: before attempting a second materialization the count-only
-- guard must reject and leave no observation, despite plenty of source rows.
insert into public.platform_outputs(id,airtable_record_id,output_number)
select md5('overflow-'||n)::uuid,'rec'||lpad((n+30000)::text,14,'0'),n+30000 from generate_series(1,7000) n;
do $$
declare rejected boolean:=false;
begin
  begin
    perform public.studio_capture_exception_observation('30000000-0000-0000-0000-000000000002');
  exception when others then
    if SQLERRM <> 'exception_observation_incomplete_or_over_limit' then raise; end if;
    rejected:=true;
  end;
  if not rejected or exists(select 1 from public.studio_exception_observations where id='30000000-0000-0000-0000-000000000002')
    then raise exception 'over-cap observation falsely accepted'; end if;
  if (select count(*) from public.platform_outputs)<>20109 then raise exception 'business output records mutated'; end if;
end $$;
rollback;
