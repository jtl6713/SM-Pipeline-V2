\set ON_ERROR_STOP on
-- Isolated disposable PostgreSQL only. Never run against production.
do $$
declare t text;
begin
  foreach t in array array['brands','carousel_slides','content_items','content_profiles','engagement_actions','engagement_settings','engagement_targets','exception_recovery_messages','idea_batches','idea_candidates','make_admin_queue','media_assets','native_gallery_jobs','organizations','platform_output_hold_events','platform_outputs','production_request_outputs','production_requests','quality_agent_recovery_events','rendering_review_attempts','rendering_review_jobs','rendering_review_messages','rendering_review_plans','rendering_review_requirements','rendering_review_sessions','studio_exception_observation_rows','studio_exception_observations','studio_global_workload_leases','studio_global_workload_scopes','studio_idea_mode_audit','studio_media_transfer_queue','studio_media_transfer_targets','studio_memberships','studio_qa_events','studio_qa_runs','studio_story_narration_claims','studio_users','tiktok_handoff_claims'] loop
    execute format('create table public.%I(id integer primary key, payload jsonb, status text)',t);
  end loop;
end;
$$;
\ir ../../apps/studio-api/migrations/20261201_historical_preview_reference_fence_3498.sql
do $$
begin
  if (select count(*) from pg_trigger where tgname='historical_preview_3498' and tgenabled='A')<>38 then
    raise exception 'incomplete fence';
  end if;
end;
$$;
-- Bind the same trigger to a synthetic table and hash, never use actual keys.
create table public.fixture_3498(id integer primary key,payload jsonb,status text);
select encode(sha256(convert_to('studio/previews/recFixture/jobs/old.mp4','UTF8')),'hex') as fixture_hash \gset
create trigger fixture_guard after insert or update on public.fixture_3498 for each row execute function sm_asset_lifecycle.guard_historical_preview_3498(:'fixture_hash',:'fixture_hash',:'fixture_hash');
create role fixture_writer nologin;
grant insert,update,select on public.fixture_3498 to fixture_writer;
set role fixture_writer;
insert into public.fixture_3498 values(1,'{"url":"https://media.chicagoshining.com/studio/previews/recFixture/jobs/new.mp4"}','ok');
do $$
declare v text;
begin
  foreach v in array array[
    'studio/previews/recFixture/jobs/old.mp4',
    'https://media.chicagoshining.com/studio/previews/recFixture/jobs/old.mp4?v=1',
    'studio%2Fpreviews%2FrecFixture%2Fjobs%2Fold%2Emp4',
    'studio%252Fpreviews%252FrecFixture%252Fjobs%252Fold.mp4',
    'studio/previews/recFixture/jobs/%6Fld.mp4',
    'studio'||chr(92)||'u002fpreviews/recFixture/jobs/old.mp4'
  ] loop
    begin
      insert into public.fixture_3498 values(2,jsonb_build_object('nested',jsonb_build_array(v)),'test');
      raise exception 'fenced insert accepted';
    exception when check_violation then null;
    end;
    begin
      update public.fixture_3498 set payload=jsonb_build_object('url',v) where id=1;
      raise exception 'fenced update accepted';
    exception when check_violation then null;
    end;
  end loop;
end;
$$;
update public.fixture_3498 set status='normal write' where id=1;
insert into public.fixture_3498 values(3,'{"url":"studio/previews/recFixture/jobs/old.mp4.new"}','unrelated');
reset role;
select 'synthetic acquisition fence fixtures passed';
