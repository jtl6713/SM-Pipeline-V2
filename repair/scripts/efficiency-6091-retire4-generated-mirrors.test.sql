\set ON_ERROR_STOP on
-- Fixture schema used plain mirror fields; reproduce the actual production generated catalog.
DROP TRIGGER efficiency_6091_writer_shadow ON public.platform_outputs;
DROP TRIGGER efficiency_6091_retire25_fence ON public.platform_outputs;
ALTER TABLE public.platform_outputs DROP COLUMN selected_assets_text,DROP COLUMN render_clip_list_text,DROP COLUMN remotion_props_text;
ALTER TABLE public.platform_outputs ADD COLUMN selected_assets_text text GENERATED ALWAYS AS (selected_assets::text) STORED,ADD COLUMN render_clip_list_text text GENERATED ALWAYS AS (render_clip_list::text) STORED,ADD COLUMN remotion_props_text text GENERATED ALWAYS AS (remotion_props::text) STORED;
\ir ../sql/efficiency-6091-retire4-generated-mirrors.sql
BEGIN;
INSERT INTO public.platform_outputs(id,selected_assets,render_clip_list,remotion_props) VALUES('55555555-5555-5555-5555-555555555559','{"old":"a"}','[]','{}');
UPDATE public.platform_outputs SET selected_assets='{"new":"b"}' WHERE id='55555555-5555-5555-5555-555555555559';
DO $test$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.platform_outputs WHERE id='55555555-5555-5555-5555-555555555559' AND selected_assets_text=selected_assets::text AND render_clip_list_text=render_clip_list::text AND remotion_props_text=remotion_props::text) THEN RAISE EXCEPTION 'generated mirror mismatch'; END IF;
 BEGIN
  PERFORM efficiency_6091_shadow.reconcile_four_sources(); RAISE EXCEPTION 'missing exact source accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'6091 published Adler manifest changed' THEN RAISE; END IF; END;
 RAISE NOTICE 'EFFICIENCY_6091_GENERATED_MIRROR_FIXTURE_PASS';
END $test$;
ROLLBACK;
