-- New Studio (#6221): real profiles are opened one at a time. A profile can be
-- changed only when it is the inactive practice profile, or an active profile
-- with platform_setup.Studio_Next_Open = true. Removing that setting closes it.
-- The home summary is still one aggregated read.
create or replace function public.studio_next_home(p_organization text)
returns jsonb language sql stable set search_path = '' as $$
with org as (
  select o.id from public.organizations o where o.airtable_record_id = p_organization
), prof as (
  select p.id, p.airtable_record_id as rid, coalesce(nullif(p.brand_name, ''), p.profile_name) as name,
    not p.active as practice,
    (not p.active or p.platform_setup->'Studio_Next_Open' = 'true'::jsonb) as can_edit,
    (p.platform_setup->'Studio_Next_Auto_Approve' is not distinct from 'true'::jsonb) as auto_approve,
    case when p.platform_setup->>'Studio_Next_Target' ~ '^[0-9]{2,4}$' then (p.platform_setup->>'Studio_Next_Target')::int else 400 end as target
  from public.content_profiles p join org on org.id = p.organization_id
  where p.active or p.platform_setup->'Studio_Next_Practice' = 'true'::jsonb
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
  union all
  -- Ticked ideas on their way into production.
  select i.content_profile_id, i.id, 1
  from public.idea_candidates i join prof on prof.id = i.content_profile_id
  where i.status = 'Generated' and i.production_mode = 'automatic' and i.production_source = 'idea'
    and coalesce(i.payload->>'Promoted_Content_Record_ID', '') = '' and coalesce(i.payload->>'Studio_Hold_At', '') = ''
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
    left(coalesce(i.idea_summary, ''), case when prof.can_edit then 2000 else 400 end) as summary,
    i.updated_at as revision, (i.status = 'On Hold') as held, i.created_at,
    case when i.production_source = 'script_a_short' then 'script'
         when coalesce(i.idea_summary, '') ~* 'await owner-(supplied|selected)' then 'new'
         when i.payload->>'Asset_Sourcing_Mode' = 'explore' then 'new'
         -- Studio's own event calendar and automatic finds are not the user's ideas.
         when i.payload ? 'Studio_Key_Date' or i.payload->>'Production_Config_Notes' ~ '^origin=autonomous' then
           case when i.payload->>'Asset_Sourcing_Mode' = 'existing' then 'refresh' else 'new' end
         when i.payload->>'Asset_Sourcing_Mode' in ('existing', 'balanced') then 'refresh'
         else 'own' end as type
  from public.idea_candidates i join prof on prof.id = i.content_profile_id
  where i.status in ('Generated', 'Needs Review', 'On Hold')
    and coalesce(i.payload->>'Promoted_Content_Record_ID', '') = ''
    and not (i.status = 'Generated' and i.production_mode is not distinct from 'automatic'
      and i.production_source is not distinct from 'idea' and coalesce(i.payload->>'Studio_Hold_At', '') = '')
    and coalesce(i.payload->>'Deleted_At', '') = '' and coalesce(i.payload->>'Rejected_At', '') = ''
)
select jsonb_build_object(
  'generated_at', now(),
  'profiles', coalesce((select jsonb_agg(jsonb_build_object(
      'id', prof.rid, 'name', prof.name, 'total', coalesce(counts.total, 0),
      'producing', coalesce(counts.producing, 0), 'approval', coalesce(counts.approval, 0),
      'scheduled', coalesce(counts.scheduled, 0), 'posts', coalesce(pace.posts, 0),
      'next14', coalesce(pace.next14, 0), 'target', prof.target, 'practice', prof.practice,
      'can_edit', coalesce(prof.can_edit, false), 'auto_approve', prof.auto_approve) order by prof.practice, prof.name)
    from prof left join counts on counts.pid = prof.id left join pace on pace.pid = prof.id), '[]'::jsonb),
  'ideas_total', (select count(*) from ideas),
  'ideas', coalesce((select jsonb_agg(to_jsonb(x) - 'created_at' order by x.created_at desc)
    from (select * from ideas order by created_at desc limit 300) x), '[]'::jsonb))
$$;
revoke all on function public.studio_next_home(text) from public, anon, authenticated;
grant execute on function public.studio_next_home(text) to service_role;

-- Saves one of two settings on one open profile. Nothing else can be written.
create or replace function public.studio_next_set_option(p_organization text, p_profile text, p_option text, p_value jsonb)
returns jsonb language sql set search_path = '' as $$
  update public.content_profiles p
  set platform_setup = jsonb_set(p.platform_setup, array[case p_option when 'target' then 'Studio_Next_Target' else 'Studio_Next_Auto_Approve' end], p_value),
    updated_at = now()
  from public.organizations o
  where p.airtable_record_id = p_profile and o.id = p.organization_id and o.airtable_record_id = p_organization
    and case when p.active then p.platform_setup->'Studio_Next_Open' = 'true'::jsonb
      else p.platform_setup->'Studio_Next_Practice' = 'true'::jsonb end
    and case when p_option = 'target' and jsonb_typeof(p_value) = 'number'
        then p_value::text ~ '^[0-9]{2,4}$' and p_value::text::int between 50 and 1000 and p_value::text::int % 50 = 0
      when p_option = 'auto_approve' then jsonb_typeof(p_value) = 'boolean'
      else false end
  returning p_value;
$$;
revoke all on function public.studio_next_set_option(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.studio_next_set_option(text, text, text, jsonb) to service_role;
