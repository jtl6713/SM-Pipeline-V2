\set ON_ERROR_STOP on
\ir issue3498_historical_preview_reference_fence_test.sql
drop table public.fixture_3498;
do $$ declare t text; begin foreach t in array array['factory_held_caption_4891','factory_held_caption_review_4891','factory_narration_audio_4891','factory_narration_audio_member_4891','factory_narration_correction_4891','factory_narration_render_4891','factory_narration_source_review_4891','factory_revision_receipts_4324','factory_scoped_mix_4324','studio_3094_qa_retry_history','studio_3159_predue_heartbeat','studio_3159_predue_qualification_archive','studio_3159_predue_run_fence','studio_4632_bridgehouse_audio_reuse_audit','studio_4632_getty_editorial_audit','studio_4632_getty_story_reuse_audit','studio_4632_griffith_original_harvest_audit','studio_4632_king_tides_retry_audit','studio_4632_pinecrest_recovery_audit','studio_4632_pinecrest_scene8_replacement','studio_4632_pinecrest_scene_recovery','studio_4874_bryant_media_admissions','studio_r5_final_artifact_reservations','studio_render_claims_4403','studio_runner_database_probe','studio_shared_render_qa_4403'] loop execute format('create table public.%I(id integer primary key,payload jsonb)',t); end loop; end $$;
insert into public.factory_held_caption_4891 values(1,'{"url":"studio/previews/recFixture/jobs/not-a-retired-key.mp4"}');
\ir efficiency-6124-extend-historical-preview-fence.sql
do $$ begin
  if (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and t.tgname='historical_preview_3498' and t.tgenabled='A')<>64 then raise exception 'scope not fully protected'; end if;
  if (select count(*) from public.factory_held_caption_4891)<>1 then raise exception 'application row mutation'; end if;
end $$;
select '64/64 exact public fence and prior row preserved';

\ir efficiency-6124-large-r2-fence.sql
do $$
declare a text:=encode(sha256(convert_to('studio/previews/recFixture/jobs/old.mp4','UTF8')),'hex'); b text:=encode(sha256(convert_to('studio/previews/recFixture/jobs/second.mp4','UTF8')),'hex'); v text;
begin
 foreach v in array array['studio/previews/recFixture/jobs/old.mp4','https://media.chicagoshining.com/studio/previews/recFixture/jobs/second.mp4?v=1','studio%2Fpreviews%2FrecFixture%2Fjobs%2Fold%2Emp4','studio%252Fpreviews%252FrecFixture%252Fjobs%252Fsecond%252Emp4','studio'||chr(92)||'u002fpreviews/recFixture/jobs/old.mp4'] loop
   if not sm_asset_lifecycle.r2_preview_key_hit_6124(jsonb_build_object('nested',jsonb_build_array(v)),array[a,b]) then raise exception 'missing exact reference'; end if;
 end loop;
 if sm_asset_lifecycle.r2_preview_key_hit_6124('{"url":"studio/previews/recFixture/jobs/old.mp4.new"}',array[a,b]) then raise exception 'false positive'; end if;
 if strpos(pg_get_functiondef('sm_asset_lifecycle.guard_historical_preview_3498()'::regprocedure),'27f8b20651d5b60f9ccbe7a7d8873eb20266b2e62c97efd7bdd753f61f0b3235')=0 then raise exception 'large fence missing';end if;
end $$;
select 'exact two-key reference probe passed';
