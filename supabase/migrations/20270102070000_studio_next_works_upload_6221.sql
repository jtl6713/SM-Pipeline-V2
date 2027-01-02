-- Adds the request a video belongs to, so the new Studio can send it there, and says
-- when that video has arrived. Otherwise the same function as 20270102060000.
-- New Studio (#6221): everything on its way from the tick to the owner's final
-- approval, and what is ready for that approval. Read only, one small answer.
-- "moved_at" is the last real step forward, never a background save, so a
-- video that has stopped moving can be told apart from one that is being touched.
create or replace function public.studio_next_works(p_organization text)
returns jsonb language sql stable set search_path = '' as $$
with org as (
  select o.id from public.organizations o where o.airtable_record_id = p_organization
), prof as (
  select p.id, p.airtable_record_id as rid
  from public.content_profiles p join org on org.id = p.organization_id
  where p.active or p.platform_setup->'Studio_Next_Practice' = 'true'::jsonb
), ticked as (
  -- Approved ideas that have no posts yet. No page showed these before.
  select i.id, i.airtable_record_id as rid, prof.rid as profile_id, i.candidate_title as title, i.production_source as source,
    i.payload->>'Studio_Photo_Wait_Status' as wait, i.payload->'Studio_Matched_Media_Assets'->>0 as photo,
    case when jsonb_typeof(i.payload->'Studio_Matched_Media_Assets') = 'array' then jsonb_array_length(i.payload->'Studio_Matched_Media_Assets') else 0 end as photos,
    coalesce((select max(a.created_at) from public.studio_idea_mode_audit a where a.idea_id = i.id and a.next_mode = 'automatic'), i.created_at) as started_at
  from public.idea_candidates i join prof on prof.id = i.content_profile_id
  where i.production_mode = 'automatic' and i.status in ('Generated', 'Approved')
    and coalesce(i.payload->>'Promoted_Content_Record_ID', '') = '' and coalesce(i.payload->>'Studio_Hold_At', '') = ''
    and coalesce(i.payload->>'Deleted_At', '') = '' and coalesce(i.payload->>'Rejected_At', '') = '' and coalesce(i.payload->>'Test_Run_ID', '') = ''
    -- A saved script waits for its tick as "Generated". An edited-video idea is in the works once it has a request.
    and (i.production_source = 'idea' or i.production_source = 'script_a_short' and i.status = 'Approved'
      or i.production_source is distinct from 'idea' and i.production_source is distinct from 'script_a_short'
        and exists (select 1 from public.production_requests r where r.idea_candidate_id = i.id))
), early as (
  select t.rid as id, t.profile_id, t.title, 0 as stage,
    -- The owner's own video: needed until it has arrived, then Studio gets it ready.
    case when t.source is distinct from 'idea' and t.source is distinct from 'script_a_short' then
        case when r.master_asset_status is distinct from 'Ready' and coalesce(r.master_assets->0->>'upload_status', '') <> 'complete' then 'video_needed' else 'video_setup' end
      when r.variant_status = 'Preparing' then 'cropping' when r.id is not null then 'setup' when t.wait = 'Needs new media' then 'photos_needed' else 'finding' end as doing,
    least(t.started_at, coalesce(r.created_at, t.started_at)) as started_at, greatest(t.started_at, r.created_at, case when r.master_assets->0->>'uploaded_at' ~ '^\d{4}-\d\d-\d\dT' then (r.master_assets->0->>'uploaded_at')::timestamptz end) as moved_at,
    coalesce(r.master_assets->0->>'media_asset_record_id', t.photo) as photo, t.photos, 0 as made, 0 as posts,
    (coalesce(r.production_job->>'step', '') in ('blocked', 'escalated') or coalesce(r.production_job->>'error', '') <> '') as failed, null::integer as number, r.airtable_record_id as request_id
  from ticked t left join lateral (select * from public.production_requests q where q.idea_candidate_id = t.id order by q.created_at desc limit 1) r on true
), live as (
  select o.content_item_id as item, count(*) as posts,
    count(*) filter (where o.output_status in ('Ready for Review', 'Approved for Publishing')) as made,
    bool_and(o.output_status in ('Ready for Review', 'Approved for Publishing')) as finished,
    bool_or(o.output_status = 'Ready for Review') as review,
    bool_or(o.render_status in ('Rendered', 'Native Photo Route')) as rendering,
    bool_or(o.render_status = 'Needs Changes' or o.review_status = 'Changes Requested') as changes,
    min(o.created_at) as posts_at
  from public.platform_outputs o join prof on prof.id = o.content_profile_id
  where o.content_item_id is not null and o.do_not_publish = false and (o.test_run_id is null or o.test_run_id = '')
    and o.output_status in ('In Production', 'Ready for Review', 'Approved for Publishing') and o.publish_status is distinct from 'Published' and o.published_at is null
  group by o.content_item_id
  having bool_or(o.output_status in ('In Production', 'Ready for Review'))
), items as (
  select c.airtable_record_id as id, prof.rid as profile_id, c.content_title as title, c.content_number as number,
    case when live.finished then 3 when live.rendering or c.voiceover_status in ('Generated', 'Not Needed') or c.content_status in ('Assets Matched', 'Thumbnail Ready') then 2 else 1 end as stage,
    case when live.changes and not live.finished then 'changes' end as doing,
    coalesce(t.started_at, r.created_at, c.created_at) as started_at,
    -- The item's own record changes only when a step finishes.
    greatest(live.posts_at, c.updated_at, case when r.production_job->>'updated_at' ~ '^\d{4}-\d\d-\d\dT' then (r.production_job->>'updated_at')::timestamptz end) as moved_at,
    r.master_assets->0->>'media_asset_record_id' as photo,
    case when jsonb_typeof(r.master_assets) = 'array' then jsonb_array_length(r.master_assets) else 0 end as photos, live.made, live.posts,
    (coalesce(r.production_job->>'step', '') in ('blocked', 'escalated') or coalesce(r.production_job->>'error', '') <> '') as failed
  from live join public.content_items c on c.id = live.item join prof on prof.id = c.content_profile_id
    left join public.production_requests r on r.id = c.production_request_id
    left join lateral (select max(a.created_at) as started_at from public.studio_idea_mode_audit a where a.idea_id = r.idea_candidate_id and a.next_mode = 'automatic') t on true
), works as (
  select id, profile_id, title, number, stage, doing, started_at, moved_at, photo, photos, made, posts, failed, request_id from early
  union all
  select id, profile_id, title, number, stage, doing, started_at, moved_at, photo, photos, made, posts, failed, null from items where stage < 3
), ready as (
  select id, profile_id, title, number, photo, posts, moved_at from items where stage = 3
)
select jsonb_build_object('generated_at', now(),
  'works_total', (select count(*) from works), 'ready_total', (select count(*) from ready),
  'works', coalesce((select jsonb_agg(to_jsonb(x) order by x.started_at desc) from (select * from works order by started_at desc limit 100) x), '[]'::jsonb),
  'ready', coalesce((select jsonb_agg(to_jsonb(x) order by x.moved_at desc) from (select * from ready order by moved_at desc limit 100) x), '[]'::jsonb))
$$;
revoke all on function public.studio_next_works(text) from public, anon, authenticated;
grant execute on function public.studio_next_works(text) to service_role;
