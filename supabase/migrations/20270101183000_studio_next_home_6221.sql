-- New Studio home (#6221): one aggregated, read-only page load.
-- No writes, no new index, no polling. Uses platform_outputs_pipeline_open_idx.
create or replace function public.studio_next_home(p_organization text)
returns jsonb language sql stable set search_path = '' as $$
with org as (
  select o.id from public.organizations o where o.airtable_record_id = p_organization
), prof as (
  select p.id, p.airtable_record_id as rid, coalesce(nullif(p.brand_name, ''), p.profile_name) as name
  from public.content_profiles p join org on org.id = p.organization_id
  where p.active
), live as (
  select o.content_profile_id as pid, coalesce(o.content_item_id, o.id) as item,
    case when o.output_status = 'Approved for Publishing' then 3
         when o.output_status = 'Ready for Review' then 2 else 1 end as stage,
    coalesce(o.studio_scheduled_at, o.scheduled_post_date) as at
  from public.platform_outputs o join prof on prof.id = o.content_profile_id
  where o.do_not_publish = false and (o.test_run_id is null or o.test_run_id = '')
    and o.output_status is distinct from 'Published' and o.output_status is distinct from 'Cancelled'
    and o.output_status is distinct from 'Skipped' and o.publish_status is distinct from 'Published'
    and o.published_at is null
), items as (
  select pid, item, min(stage) as stage from live group by pid, item
  union all
  -- Entered production, nothing materialized yet. Older empty shells are not work in progress.
  select c.content_profile_id, c.id, 1
  from public.content_items c join prof on prof.id = c.content_profile_id
  where c.created_at > now() - interval '14 days' and c.content_status is distinct from 'Archived'
    and not exists (select 1 from public.platform_outputs o where o.content_item_id = c.id)
), counts as (
  select pid, count(*) as total, count(*) filter (where stage = 1) as producing,
    count(*) filter (where stage = 2) as approval, count(*) filter (where stage = 3) as scheduled
  from items group by pid
), pace as (
  select pid, count(*) as posts,
    count(*) filter (where at >= now() and at < now() + interval '14 days') as next14
  from live group by pid
), ideas as (
  select i.airtable_record_id as id, prof.rid as profile_id, i.candidate_title as title,
    left(coalesce(i.idea_summary, ''), 400) as summary, (i.status = 'On Hold') as held, i.created_at,
    case when i.production_source = 'script_a_short' then 'script'
         when coalesce(i.idea_summary, '') ~* 'await owner-(supplied|selected)' then 'new'
         when i.payload->>'Asset_Sourcing_Mode' = 'explore' then 'new'
         when i.payload->>'Asset_Sourcing_Mode' in ('existing', 'balanced') then 'refresh'
         else 'own' end as type
  from public.idea_candidates i join prof on prof.id = i.content_profile_id
  where i.status in ('Generated', 'Needs Review', 'On Hold')
    and coalesce(i.payload->>'Promoted_Content_Record_ID', '') = ''
    and coalesce(i.payload->>'Deleted_At', '') = '' and coalesce(i.payload->>'Rejected_At', '') = ''
)
select jsonb_build_object(
  'generated_at', now(),
  'profiles', coalesce((select jsonb_agg(jsonb_build_object(
      'id', prof.rid, 'name', prof.name, 'total', coalesce(counts.total, 0),
      'producing', coalesce(counts.producing, 0), 'approval', coalesce(counts.approval, 0),
      'scheduled', coalesce(counts.scheduled, 0), 'posts', coalesce(pace.posts, 0),
      'next14', coalesce(pace.next14, 0)) order by prof.name)
    from prof left join counts on counts.pid = prof.id left join pace on pace.pid = prof.id), '[]'::jsonb),
  'ideas_total', (select count(*) from ideas),
  'ideas', coalesce((select jsonb_agg(to_jsonb(x) - 'created_at' order by x.created_at desc)
    from (select * from ideas order by created_at desc limit 300) x), '[]'::jsonb))
$$;
revoke all on function public.studio_next_home(text) from public, anon, authenticated;
grant execute on function public.studio_next_home(text) to service_role;
