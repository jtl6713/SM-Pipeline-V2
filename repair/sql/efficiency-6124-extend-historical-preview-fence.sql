-- #6124: restore original exact three-key acquisition fence only.
-- 26 added relations; 1787 estimated rows, 2.04MB heap from metadata.
-- No application mutation or egress; stop if schema or budget changes.
begin;
set local lock_timeout='250ms';
set local statement_timeout='6s';
do $$
declare
  prior text[] := array['brands','carousel_slides','content_items','content_profiles','engagement_actions','engagement_settings','engagement_targets','exception_recovery_messages','idea_batches','idea_candidates','make_admin_queue','media_assets','native_gallery_jobs','organizations','platform_output_hold_events','platform_outputs','production_request_outputs','production_requests','quality_agent_recovery_events','rendering_review_attempts','rendering_review_jobs','rendering_review_messages','rendering_review_plans','rendering_review_requirements','rendering_review_sessions','studio_exception_observation_rows','studio_exception_observations','studio_global_workload_leases','studio_global_workload_scopes','studio_idea_mode_audit','studio_media_transfer_queue','studio_media_transfer_targets','studio_memberships','studio_qa_events','studio_qa_runs','studio_story_narration_claims','studio_users','tiktok_handoff_claims'];
  added text[] := array['factory_held_caption_4891','factory_held_caption_review_4891','factory_narration_audio_4891','factory_narration_audio_member_4891','factory_narration_correction_4891','factory_narration_render_4891','factory_narration_source_review_4891','factory_revision_receipts_4324','factory_scoped_mix_4324','studio_3094_qa_retry_history','studio_3159_predue_heartbeat','studio_3159_predue_qualification_archive','studio_3159_predue_run_fence','studio_4632_bridgehouse_audio_reuse_audit','studio_4632_getty_editorial_audit','studio_4632_getty_story_reuse_audit','studio_4632_griffith_original_harvest_audit','studio_4632_king_tides_retry_audit','studio_4632_pinecrest_recovery_audit','studio_4632_pinecrest_scene8_replacement','studio_4632_pinecrest_scene_recovery','studio_4874_bryant_media_admissions','studio_r5_final_artifact_reservations','studio_render_claims_4403','studio_runner_database_probe','studio_shared_render_qa_4403'];
  hashes text[] := array['05b7cc036881e25fdf5470a960bee0ea858f04b812371a8fa14cfd03b3995fe8','45818ff623865c9794aaf1f4de1b6291071537d1b01cee960f47aa13d27ba566','68a83e74b0ff26de166c8c569398bb1e6ae7a617fe4415b1d61e8dd2076190f5'];
  wanted text[]; actual text[]; fenced integer; tbl text; n integer; scanned integer:=0;
  allocated bigint;
begin
  select array_agg(x order by x) into wanted from unnest(prior||added) x;
  select array_agg(c.relname::text order by c.relname) into actual from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind in ('r','p');
  if cardinality(actual) is distinct from cardinality(wanted) or not (actual @> wanted and wanted @> actual) then raise exception 'historical preview scope changed'; end if;
  select count(*) into fenced from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relname=any(prior) and not t.tgisinternal and t.tgname='historical_preview_3498' and t.tgenabled='A' and t.tgtype=21 and t.tgfoid='sm_asset_lifecycle.guard_historical_preview_3498()'::regprocedure and encode(t.tgargs,'escape')=array_to_string(hashes,chr(92)||'000')||chr(92)||'000';
  if fenced<>38 then raise exception 'prior fence changed'; end if;
  select coalesce(sum(pg_total_relation_size(c.oid)),0) into allocated from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relname=any(added);
  if allocated>32*1024*1024 then raise exception 'new scope size exceeds budget'; end if;
  -- NOWAIT makes the transaction fail closed rather than queue behind a renderer/publisher.
  foreach tbl in array added loop execute format('lock table public.%I in share row exclusive mode nowait',tbl); end loop;
  create temp table r2_6124_fence_rows(payload jsonb) on commit drop;
  create trigger r2_6124_scan after insert on r2_6124_fence_rows for each row execute function sm_asset_lifecycle.guard_historical_preview_3498('05b7cc036881e25fdf5470a960bee0ea858f04b812371a8fa14cfd03b3995fe8','45818ff623865c9794aaf1f4de1b6291071537d1b01cee960f47aa13d27ba566','68a83e74b0ff26de166c8c569398bb1e6ae7a617fe4415b1d61e8dd2076190f5');
  foreach tbl in array added loop
    execute format('insert into pg_temp.r2_6124_fence_rows(payload) select to_jsonb(r) from public.%I r limit %s',tbl,2501-scanned);
    get diagnostics n=row_count; scanned:=scanned+n;
    if scanned>2500 then raise exception 'new scope row budget exceeded'; end if;
    execute format('create trigger historical_preview_3498 after insert or update on public.%I for each row execute function sm_asset_lifecycle.guard_historical_preview_3498(%L,%L,%L)',tbl,hashes[1],hashes[2],hashes[3]);
    execute format('alter table public.%I enable always trigger historical_preview_3498',tbl);
  end loop;
  raise notice 'R2_6124_PUBLIC_FENCE covered=64 newly_checked_rows=% allocated_bytes=%',scanned,allocated;
end;
$$;
commit;
