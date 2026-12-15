-- #4632: atomically protect the exact ordinary R4 source package from stamp replay.
-- Additive guard; no production row changes, no claim reset, no approval changes.
-- Deliberately narrow to the three proven overwritten source fields. A safety
-- hold or unrelated metadata write remains possible even on an old drifted row.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE OR REPLACE FUNCTION public.studio_4632_guard_claim_stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE old_marker jsonb := OLD.error_messages->'Studio_R4_Render_Claim_4403';
 new_marker jsonb := NEW.error_messages->'Studio_R4_Render_Claim_4403';
 old_source jsonb; new_source jsonb;
BEGIN
 IF old_marker->>'state' IN ('claimed','attached') THEN
   old_source := public.studio_4403_render_source(to_jsonb(OLD))->'typed';
   new_source := public.studio_4403_render_source(to_jsonb(NEW))->'typed';
   IF old_source->'selected_assets' IS DISTINCT FROM new_source->'selected_assets'
      OR old_source->'render_clip_list' IS DISTINCT FROM new_source->'render_clip_list'
      OR old_source->'render_clip_list_text' IS DISTINCT FROM new_source->'render_clip_list_text'
   THEN RAISE EXCEPTION '4632 active render source package is immutable' USING ERRCODE='23514'; END IF;
   -- Preserve an already attached render's R5 eligibility. The existing claim
   -- trigger independently validates all marker transitions and provider IDs.
   -- Terminal settlement and safety holds are not prohibited here.
   IF old_marker->>'state' = 'attached' AND new_marker->>'state' = 'attached'
      AND OLD.render_status = 'Rendering'
      AND NEW.render_status IN ('Ready for Render','Waiting in Render Queue')
   THEN RAISE EXCEPTION '4632 attached render cannot regress to launch queue' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.studio_4632_guard_claim_stamp() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER studio_4632_guard_claim_stamp BEFORE UPDATE ON public.platform_outputs
 FOR EACH ROW EXECUTE FUNCTION public.studio_4632_guard_claim_stamp();
COMMIT;
