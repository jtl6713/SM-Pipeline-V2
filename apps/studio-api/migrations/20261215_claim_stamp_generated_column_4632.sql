-- #4632: stored generated values are undefined in NEW during BEFORE UPDATE.
-- The production render_clip_list_text is GENERATED ALWAYS AS (render_clip_list::text) STORED.
-- Comparing the underlying JSONB protects the derived text as well. No claim,
-- output, hold, permission, or publishing state changes.
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $schema$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM pg_catalog.pg_attribute a
   JOIN pg_catalog.pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
   WHERE a.attrelid='public.platform_outputs'::regclass
     AND a.attname='render_clip_list_text' AND a.attgenerated='s'
     AND pg_catalog.pg_get_expr(d.adbin,d.adrelid)='(render_clip_list)::text'
 ) THEN RAISE EXCEPTION '4632 generated clip text schema unverified'; END IF;
END $schema$;
CREATE OR REPLACE FUNCTION public.studio_4632_guard_claim_stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE old_marker jsonb := OLD.error_messages->'Studio_R4_Render_Claim_4403';
 new_marker jsonb := NEW.error_messages->'Studio_R4_Render_Claim_4403';
BEGIN
 IF old_marker->>'state' IN ('claimed','attached') THEN
   IF OLD.selected_assets IS DISTINCT FROM NEW.selected_assets
      OR OLD.render_clip_list IS DISTINCT FROM NEW.render_clip_list
   THEN RAISE EXCEPTION '4632 active render source package is immutable' USING ERRCODE='23514'; END IF;
   IF old_marker->>'state' = 'attached' AND new_marker->>'state' = 'attached'
      AND OLD.render_status = 'Rendering'
      AND NEW.render_status IN ('Ready for Render','Waiting in Render Queue')
   THEN RAISE EXCEPTION '4632 attached render cannot regress to launch queue' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_guard_claim_stamp() FROM PUBLIC,anon,authenticated;
COMMIT;
