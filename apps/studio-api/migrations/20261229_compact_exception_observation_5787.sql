-- #5787: the 12,000-row ceiling was exceeded by 13,108 production outputs.
-- Preserve exact single-statement MVCC coverage; compact only verified terminal
-- typed receipt rows. No production output mutations or timeout increase.
-- Keep transient table constraints and client capacity synchronized.
set local lock_timeout = '3s';
alter table public.studio_exception_observations drop constraint studio_exception_observations_row_count_check;
alter table public.studio_exception_observations add constraint studio_exception_observations_row_count_check check (row_count between 1 and 20000);

create or replace function public.studio_capture_exception_observation(p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_clock timestamptz;
  v_count integer;
  v_scopes jsonb;
  v_preflight_count integer;
  v_existing public.studio_exception_observations%rowtype;
begin
  if p_id is null then raise exception 'observation_id_required'; end if;
  if not pg_try_advisory_xact_lock(3096,20261129) then
    raise exception 'exception_observation_capture_busy';
  end if;
  -- Only transient diagnostic rows are pruned; no output locks or writes.
  delete from public.studio_exception_observations where expires_at <= clock_timestamp();
  select * into v_existing from public.studio_exception_observations where id=p_id;
  if found then
    return jsonb_build_object('id',v_existing.id,'observed_at',v_existing.observed_at,
      'expires_at',v_existing.expires_at,'row_count',v_existing.row_count,'scope_counts',v_existing.scope_counts);
  end if;
  if (select count(*) from public.studio_exception_observations) >= 2 then
    raise exception 'exception_observation_capacity';
  end if;
  -- Count only narrow identities before writing any large snapshot. The
  -- materialization SELECT still enforces its own sentinel against concurrent inserts.
  select count(*) into v_preflight_count from
    (select 1 from public.platform_outputs where test_run_id is null limit 20001) bounded;
  if v_preflight_count < 1 or v_preflight_count > 20000 then
    raise exception 'exception_observation_incomplete_or_over_limit';
  end if;
  v_clock := clock_timestamp();
  insert into public.studio_exception_observations(id,observed_at,expires_at,row_count)
    values(p_id,v_clock,v_clock+interval '15 minutes',1);
  insert into public.studio_exception_observation_rows(
    observation_id,ordinal,output_record_id,profile_record_id,home_open,qa_failed_candidate,qa_due_candidate,payload)
  select p_id, row_number() over(order by p.output_number asc nulls last,p.airtable_record_id asc)::integer,
    p.airtable_record_id,cp.airtable_record_id,
    coalesce((not p.do_not_publish or p.publish_status='Failed' or p.output_status='Failed' or p.render_status='Failed')
      and (p.output_status is null or p.output_status not in ('Published','Cancelled'))
      and (p.publish_status is null or p.publish_status<>'Published'),false),
    coalesce(p.home_failure_candidate,false),
    coalesce(p.review_status='Approved' and not p.do_not_publish and p.scheduled_post_date<=v_clock,false),
    to_jsonb(projection) || jsonb_build_object(
      'content_profiles',case when cp.id is null then null else jsonb_build_object('airtable_record_id',cp.airtable_record_id) end,
      'content_items',case when ci.id is null then null else jsonb_build_object('airtable_record_id',ci.airtable_record_id,'content_number',ci.content_number,'content_title',ci.content_title) end)
  from (select * from public.platform_outputs where test_run_id is null
        order by output_number asc nulls last,airtable_record_id asc limit 20001) p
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
    p.fb_resolved_publish_mode,
    p.tiktok_9x16_ready_count,
    -- The independent all-row audit still receives every physical identity,
    -- source revision, typed status and publication receipt. Only completely
    -- settled, unheld, non-failure rows with both joined owners and a typed
    -- public receipt can omit the diagnostic compatibility bag. These rows
    -- cannot contribute to Home/open, approved overdue, failed, manual or
    -- unresolved remote categories. All ambiguous/held/open rows stay full.
    case when p.output_status='Published' and p.publish_status='Published'
      and p.do_not_publish is false and p.home_failure_candidate is false
      and p.published_at is not null and nullif(btrim(p.platform_post_url),'') is not null
      and cp.airtable_record_id ~ '^rec[A-Za-z0-9]{14}
      then '{}'::jsonb else p.error_messages end as error_messages,
    p.created_at,
    p.updated_at) projection;
  get diagnostics v_count = row_count;
  if v_count < 1 or v_count > 20000 then raise exception 'exception_observation_incomplete_or_over_limit'; end if;
  select jsonb_build_object(
    'failed', count(*) filter(where qa_failed_candidate),
    'due', count(*) filter(where qa_due_candidate),
    'home', (select coalesce(jsonb_object_agg(profile_record_id,n),'{}'::jsonb)
      from (select profile_record_id,count(*) n from public.studio_exception_observation_rows
        where observation_id=p_id and home_open and profile_record_id is not null
        group by profile_record_id) h)
  ) into v_scopes from public.studio_exception_observation_rows where observation_id=p_id;
  update public.studio_exception_observations set row_count=v_count,scope_counts=v_scopes where id=p_id;
  return jsonb_build_object('id',p_id,'observed_at',v_clock,'expires_at',v_clock+interval '15 minutes','row_count',v_count,'scope_counts',v_scopes);
end;
$$;
revoke all on function public.studio_capture_exception_observation(uuid) from public,anon,authenticated;
grant execute on function public.studio_capture_exception_observation(uuid) to service_role;

notify pgrst,'reload schema';

      and ci.airtable_record_id ~ '^rec[A-Za-z0-9]{14}
      then '{}'::jsonb else p.error_messages end as error_messages,
    p.created_at,
    p.updated_at) projection;
  get diagnostics v_count = row_count;
  if v_count < 1 or v_count > 20000 then raise exception 'exception_observation_incomplete_or_over_limit'; end if;
  select jsonb_build_object(
    'failed', count(*) filter(where qa_failed_candidate),
    'due', count(*) filter(where qa_due_candidate),
    'home', (select coalesce(jsonb_object_agg(profile_record_id,n),'{}'::jsonb)
      from (select profile_record_id,count(*) n from public.studio_exception_observation_rows
        where observation_id=p_id and home_open and profile_record_id is not null
        group by profile_record_id) h)
  ) into v_scopes from public.studio_exception_observation_rows where observation_id=p_id;
  update public.studio_exception_observations set row_count=v_count,scope_counts=v_scopes where id=p_id;
  return jsonb_build_object('id',p_id,'observed_at',v_clock,'expires_at',v_clock+interval '15 minutes','row_count',v_count,'scope_counts',v_scopes);
end;
$$;
revoke all on function public.studio_capture_exception_observation(uuid) from public,anon,authenticated;
grant execute on function public.studio_capture_exception_observation(uuid) to service_role;

notify pgrst,'reload schema';

      then '{}'::jsonb else p.error_messages end as error_messages,
    p.created_at,
    p.updated_at) projection;
  get diagnostics v_count = row_count;
  if v_count < 1 or v_count > 20000 then raise exception 'exception_observation_incomplete_or_over_limit'; end if;
  select jsonb_build_object(
    'failed', count(*) filter(where qa_failed_candidate),
    'due', count(*) filter(where qa_due_candidate),
    'home', (select coalesce(jsonb_object_agg(profile_record_id,n),'{}'::jsonb)
      from (select profile_record_id,count(*) n from public.studio_exception_observation_rows
        where observation_id=p_id and home_open and profile_record_id is not null
        group by profile_record_id) h)
  ) into v_scopes from public.studio_exception_observation_rows where observation_id=p_id;
  update public.studio_exception_observations set row_count=v_count,scope_counts=v_scopes where id=p_id;
  return jsonb_build_object('id',p_id,'observed_at',v_clock,'expires_at',v_clock+interval '15 minutes','row_count',v_count,'scope_counts',v_scopes);
end;
$$;
revoke all on function public.studio_capture_exception_observation(uuid) from public,anon,authenticated;
grant execute on function public.studio_capture_exception_observation(uuid) to service_role;

notify pgrst,'reload schema';
