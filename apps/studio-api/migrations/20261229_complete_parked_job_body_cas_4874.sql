-- #4874: exact completion-only compare-and-swap in a JSON request body.
-- Large original jobs cannot fit in a PostgREST equality filter on the URL.
-- Invoker restricted to the canonical service role; no new table privileges.
create or replace function public.studio_4874_complete_parked_job_cas(
  p_request_id uuid, p_expected_updated_at timestamptz,
  p_expected_job jsonb, p_next_job jsonb
) returns table(request_id uuid, receipt jsonb)
language plpgsql security invoker set search_path = ''
as $$
declare
  r public.production_requests%rowtype;
  c public.content_items%rowtype;
  idea_payload jsonb;
  expected_ids jsonb;
  proof_ids jsonb;
  plan_count integer;
  output_count integer;
  valid_count integer;
  route_count integer;
  external_count integer;
  mutable_keys text[] := array['schema_version','step','attempt','updated_at','error','detail','percent','completed_parked_4874'];
begin
  if current_user <> 'service_role' then raise exception 'service_role_required'; end if;
  if jsonb_typeof(p_expected_job) is distinct from 'object'
     or jsonb_typeof(p_next_job) is distinct from 'object'
     or coalesce(p_expected_job->>'job_id','') !~ '^(spj-[a-f0-9]{12}|fpr-[a-f0-9]{32})$'
     or p_expected_job->>'step' is distinct from 'render'
     or p_expected_job ? 'completed_parked_4874'
     or coalesce(p_expected_job->>'paused','false')<>'false'
     or nullif(p_expected_job->>'error','') is not null
     or p_next_job->>'step' is distinct from 'done'
     or p_next_job->>'job_id' is distinct from p_expected_job->>'job_id'
     or (p_expected_job - mutable_keys) is distinct from (p_next_job - mutable_keys)
     or p_next_job->>'attempt' is distinct from '1'
     or nullif(p_next_job->>'error','') is not null
     or p_expected_job->>'updated_at' is null
     or (p_expected_job->>'updated_at')::timestamptz > clock_timestamp()-interval '3 minutes'
     or p_next_job->>'updated_at' is null
     or (p_next_job->>'updated_at')::timestamptz < (p_expected_job->>'updated_at')::timestamptz
     or (p_next_job->>'updated_at')::timestamptz > clock_timestamp()+interval '2 minutes'
  then return; end if;
  -- Exact same row and full prior JSON are locked in the transaction. No
  -- shorter timestamp-only match; a concurrently modified job cannot win.
  select * into r from public.production_requests
    where id=p_request_id and request_status='Promoted'
      and updated_at=p_expected_updated_at and production_job=p_expected_job for update;
  if not found or r.promoted_content_item_id is null then return; end if;
  if coalesce(r.production_notes,'') like '%[selected-vo-revision.1]%'
    or p_expected_job ? 'selected_photo_identity' then return; end if;
  if r.idea_candidate_id is not null then
    select i.payload into idea_payload from public.idea_candidates i where i.id=r.idea_candidate_id for share;
    if not found or nullif(idea_payload->>'Studio_Hold_At','') is not null then return; end if;
  end if;
  select * into c from public.content_items where id=r.promoted_content_item_id
    and production_request_id=r.id and content_profile_id is not null for update;
  if not found or nullif(c.extras->>'Studio_Hold_At','') is not null then return; end if;
  if coalesce(p_next_job->'completed_parked_4874'->>'schema','')<>'1'
    or p_next_job->'completed_parked_4874'->>'request_id' is distinct from r.airtable_record_id
    or p_next_job->'completed_parked_4874'->>'job_id' is distinct from p_expected_job->>'job_id'
    or p_next_job->'completed_parked_4874'->>'prior_job_at' is distinct from p_expected_job->>'updated_at'
    or p_next_job->'completed_parked_4874'->>'verified_at' is distinct from p_next_job->>'updated_at'
    or jsonb_typeof(p_next_job->'completed_parked_4874'->'output_ids') is distinct from 'array'
    then return; end if;
  expected_ids:=p_next_job->'completed_parked_4874'->'output_ids';
  if jsonb_array_length(expected_ids) not between 1 and 12 then return; end if;
  -- Bounded per-request plan and per-parent output, both indexed FKs.
  -- Lock the parent and existing linked rows to avoid passing a changed
  -- output or concurrent new FK insert. No scan across other families.
  with plans as materialized (
    select p.content_item_id,p.platform_output_id,p.platform,p.output_type
    from public.production_request_outputs p
    where p.production_request_id=r.id and p.enabled is true limit 13 for share
  ), outputs as materialized (
    select o.id,o.airtable_record_id,o.content_item_id,o.content_profile_id,o.platform,o.studio_output_type,
      o.test_run_id,o.do_not_publish,o.render_status,o.review_status,o.output_status,
      o.final_file_url,o.studio_preview_url,o.error_messages->>'Studio_Render_Review_Hold_Active' as review_hold
    from public.platform_outputs o where o.content_item_id=c.id limit 13 for share
  )
  select (select count(*) from plans),(select count(*) from outputs),
    count(*) filter(where p.content_item_id=c.id and o.id is not null
      and nullif(o.airtable_record_id,'') is not null and o.content_profile_id=c.content_profile_id and o.platform=p.platform and o.studio_output_type=p.output_type
      and o.test_run_id is null and o.do_not_publish is false and coalesce(o.review_hold,'false')='false'
      and o.render_status='Rendered' and o.review_status='Approved'
      and o.output_status in ('Approved for Publishing','Published')
      and nullif(btrim(o.final_file_url),'') is not null and nullif(btrim(o.studio_preview_url),'') is not null),
    count(distinct (p.platform,p.output_type)),count(distinct o.airtable_record_id),jsonb_agg(to_jsonb(o.id::text) order by o.id::text)
  into plan_count,output_count,valid_count,route_count,external_count,proof_ids
  from plans p left join outputs o on o.id=p.platform_output_id;
  if plan_count not between 1 and 12 or output_count<>plan_count or valid_count<>plan_count
     or route_count<>plan_count or external_count<>plan_count or proof_ids is distinct from expected_ids
     or (select count(distinct value) from jsonb_array_elements_text(proof_ids) as x(value))<>plan_count
  then return; end if;
  return query update public.production_requests pr set production_job=p_next_job
    where pr.id=r.id and pr.production_job=p_expected_job and pr.updated_at=p_expected_updated_at and pr.request_status='Promoted'
    returning pr.id,pr.production_job->'completed_parked_4874';
end;
$$;
revoke all on function public.studio_4874_complete_parked_job_cas(uuid,timestamptz,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.studio_4874_complete_parked_job_cas(uuid,timestamptz,jsonb,jsonb) to service_role;
notify pgrst, 'reload schema';
