-- #3096: bounded, service-only immutable audit observation. No business row writes.
begin;
create table if not exists public.studio_exception_observations (
 id uuid primary key default gen_random_uuid(),
 observed_at timestamptz not null,
 expires_at timestamptz not null,
 source_count integer not null default 0,
 home_count integer not null default 0,
 failure_count integer not null default 0,
 due_count integer not null default 0
);
create table if not exists public.studio_exception_observation_rows (
 observation_id uuid not null references public.studio_exception_observations(id) on delete cascade,
 record_id text not null,
 home_candidate boolean not null,
 failure_candidate boolean not null,
 due_candidate boolean not null,
 row_data jsonb not null,
 primary key(observation_id,record_id)
);
alter table public.studio_exception_observations enable row level security;
alter table public.studio_exception_observation_rows enable row level security;
revoke all on public.studio_exception_observations,public.studio_exception_observation_rows from public,anon,authenticated;
grant select,insert,update,delete on public.studio_exception_observations,public.studio_exception_observation_rows to service_role;
create or replace function public.capture_studio_exception_observation()
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  obs public.studio_exception_observations%rowtype;
  at_time timestamptz;
begin
  -- Serialize only audit captures, never the publisher or output writers.
  if not pg_try_advisory_xact_lock(30963348) then
    raise exception 'exception observation capture busy';
  end if;
  delete from public.studio_exception_observations where expires_at <= clock_timestamp();
  if exists(select 1 from public.studio_exception_observations) then
    raise exception 'exception observation already active';
  end if;
  at_time := clock_timestamp();
  insert into public.studio_exception_observations(observed_at,expires_at)
    values(at_time,at_time + interval '10 minutes') returning * into obs;
  -- One INSERT SELECT has one MVCC snapshot for all source and candidate rows.
  -- Explicit projection mirrors Worker OUTPUT_SELECT. Limit + 1 fails closed.
  insert into public.studio_exception_observation_rows
    (observation_id,record_id,home_candidate,failure_candidate,due_candidate,row_data)
  select obs.id, p.airtable_record_id,
    coalesce((p.do_not_publish=false or p.publish_status='Failed' or p.output_status='Failed' or p.render_status='Failed')
      and (p.output_status is null or p.output_status not in ('Published','Cancelled'))
      and (p.publish_status is null or p.publish_status<>'Published'),false),
    coalesce(p.home_failure_candidate,false),
    coalesce(p.review_status='Approved' and p.do_not_publish=false and p.scheduled_post_date<=at_time,false),
    to_jsonb(projected)
  from public.platform_outputs p
  left join public.content_profiles cp on cp.id=p.content_profile_id
  left join public.content_items ci on ci.id=p.content_item_id
  cross join lateral (select p.id,
    p.airtable_record_id,
    p.output_number,
    p.content_item_id,
    p.content_profile_id,
    p.platform,
    p.format,
    p.platform_output_type,
    p.studio_output_type,
    p.aspect_ratio,
    p.output_status,
    p.render_status,
    p.review_status,
    p.publish_status,
    p.publish_method,
    p.do_not_publish,
    p.test_run_id,
    p.output_title,
    p.output_caption,
    p.output_hashtags,
    p.thumbnail_url,
    p.final_file_url,
    p.publish_asset_url,
    p.studio_preview_url,
    p.platform_post_url,
    p.scheduled_post_date,
    p.studio_scheduled_at,
    p.youtube_scheduled_publish_at,
    p.published_at,
    p.remotion_job_id,
    p.selected_clip_count,
    p.publish_next_retry_at,
    p.youtube_stage,
    p.tiktok_draft_status,
    p.auto_publish_enabled,
    p.tiktok_draft_type,
    p.asset_aspect_family,
    p.image_count,
    p.image_output_selected,
    p.fb_publish_status,
    p.fb_image_publish_mode,
    p.studio_effective_voiceover_mode,
    p.studio_effective_background_music_mode,
    p.publish_retry_eligible,
    p.ig_carousel_status,
    p.ig_carousel_next_retry_at,
    p.ig_carousel_child_count,
    p.ig_carousel_children_ready_count,
    p.assets_ready_count,
    p.asset_set_revision,
    p.tiktok_9x16_ready_count,
    p.fb_resolved_publish_mode,
    p.error_messages,
    p.created_at,
    p.updated_at,
    jsonb_build_object('airtable_record_id',cp.airtable_record_id) as content_profiles,
    jsonb_build_object('airtable_record_id',ci.airtable_record_id,'content_number',ci.content_number,'content_title',ci.content_title) as content_items
  ) projected
  where p.test_run_id is null
  order by p.airtable_record_id
  limit 12001;
  update public.studio_exception_observations o set
    source_count=counts.n,home_count=counts.h,failure_count=counts.f,due_count=counts.d
  from (select count(*)::integer n,count(*) filter(where home_candidate)::integer h,
    count(*) filter(where failure_candidate)::integer f,count(*) filter(where due_candidate)::integer d
    from public.studio_exception_observation_rows where observation_id=obs.id) counts
  where o.id=obs.id returning o.* into obs;
  if obs.source_count=0 or obs.source_count>12000 then
    raise exception 'exception observation incomplete or exceeds safe bound';
  end if;
  return to_jsonb(obs);
end $$;
revoke all on function public.capture_studio_exception_observation() from public,anon,authenticated;
grant execute on function public.capture_studio_exception_observation() to service_role;
commit;
