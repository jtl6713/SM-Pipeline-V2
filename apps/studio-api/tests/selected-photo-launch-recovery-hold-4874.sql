\set ON_ERROR_STOP on
-- Existing launch contract first, then the exact live definition and this change.
\ir selected-photo-r4-launch-cas-4090.sql
RESET ROLE;
ALTER TABLE public.platform_outputs ADD COLUMN publish_hold_source text;
ALTER TABLE public.production_requests ADD COLUMN publish_status jsonb, ADD COLUMN production_notes text;
CREATE FUNCTION public.pipeline_production_approved_stamp(text) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS 'SELECT NULL::timestamptz';
\ir live-selected-photo-r4-launch-before-4874.sql
CREATE FUNCTION public.try_launch(p_phase text) RETURNS integer LANGUAGE plpgsql AS $f$
DECLARE o public.platform_outputs; r public.production_requests; i public.idea_candidates; ident jsonb; props jsonb; n integer;
 c uuid:='10000000-0000-4000-8000-000000000021';
BEGIN
 SELECT * INTO STRICT o FROM public.platform_outputs; SELECT * INTO STRICT r FROM public.production_requests; SELECT * INTO STRICT i FROM public.idea_candidates;
 ident:=o.selected_assets->'selected_photo_render_identity'; props:=jsonb_build_object('selected_photo_render_identity',ident,'durationInFrames',300);
 IF p_phase='claim' THEN SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,c,'claim',props,NULL,NULL,NULL);
 ELSE SELECT count(*) INTO n FROM public.studio_4090_selected_photo_r4_launch(o.id,to_jsonb(o),to_jsonb(r),i.payload,ident,c,'attach',props,'render-c','https://renderer.test/status','https://renderer.test/render'); END IF;
 RETURN n;
END $f$;
CREATE FUNCTION public.reset_output() RETURNS void LANGUAGE sql AS $f$
 UPDATE public.platform_outputs SET remotion_job_id=NULL,remotion_props=NULL,render_status='Ready for Render',output_status='In Production',review_status=NULL,
 publish_status='Not Ready',auto_publish_enabled=false,do_not_publish=true,publish_hold_source='pipeline',scheduled_post_date=NULL,published_at=NULL,test_run_id=NULL,
 final_file_url=NULL,publish_hold_reason='Recovery fanout requires separate safety verification before publishing.',error_messages='{"preserve":"original"}' $f$;
GRANT EXECUTE ON FUNCTION public.try_launch(text),public.reset_output() TO service_role;
SET ROLE service_role;
DO $t$ BEGIN PERFORM public.reset_output();
 IF public.try_launch('claim')<>0 THEN RAISE EXCEPTION 'defect not reproduced on the live definition'; END IF; END $t$;
RESET ROLE;
\ir ../migrations/20261227_selected_photo_launch_recovery_hold_4874.sql
SET ROLE service_role;
DO $t$
DECLARE s text; o public.platform_outputs;
BEGIN
 -- Held recovery output renders, and stays held and unpublished throughout.
 PERFORM public.reset_output();
 IF public.try_launch('claim')<>1 THEN RAISE EXCEPTION 'recovery-held claim refused'; END IF;
 IF public.try_launch('claim')<>0 THEN RAISE EXCEPTION 'second claim admitted'; END IF;
 IF public.try_launch('attach')<>1 THEN RAISE EXCEPTION 'recovery-held attach refused'; END IF;
 SELECT * INTO STRICT o FROM public.platform_outputs;
 IF o.render_status<>'Rendering' OR o.do_not_publish IS NOT TRUE OR o.auto_publish_enabled IS NOT FALSE OR o.publish_status<>'Not Ready'
 OR o.publish_hold_source<>'pipeline' OR o.publish_hold_reason<>'Recovery fanout requires separate safety verification before publishing.'
 OR o.published_at IS NOT NULL OR o.scheduled_post_date IS NOT NULL OR o.review_status IS NOT NULL OR o.error_messages->>'preserve'<>'original'
 THEN RAISE EXCEPTION 'hold or publication state changed'; END IF;
 -- An output with no hold still renders.
 PERFORM public.reset_output(); UPDATE public.platform_outputs SET do_not_publish=false,publish_hold_reason=NULL,publish_hold_source=NULL;
 IF public.try_launch('claim')<>1 THEN RAISE EXCEPTION 'unheld claim refused'; END IF;
 -- Everything else still refuses, in both phases.
 FOREACH s IN ARRAY ARRAY[
  'publish_hold_reason=''Music duration not verified; repair before rendering.''','publish_hold_reason=NULL',
  'publish_hold_reason=publish_hold_reason||'' ''','publish_hold_source=''operator''','publish_hold_source=NULL',
  'do_not_publish=false','do_not_publish=NULL','auto_publish_enabled=true','auto_publish_enabled=NULL','review_status=''Approved''',
  'published_at=now()','scheduled_post_date=now()','test_run_id=''t''','final_file_url=''https://x''',
  'output_status=''Skipped''','error_messages=error_messages||''{"Studio_Publish_Dispatch_Count":1}''',
  'error_messages=error_messages||''{"SM_Factory_Supabase_Approval_Receipt":{"a":1}}'''] LOOP
  PERFORM public.reset_output(); EXECUTE 'UPDATE public.platform_outputs SET '||s;
  IF public.try_launch('claim')<>0 THEN RAISE EXCEPTION 'unsafe claim admitted: %',s; END IF;
  PERFORM public.reset_output(); IF public.try_launch('claim')<>1 THEN RAISE EXCEPTION 'setup claim refused'; END IF;
  EXECUTE 'UPDATE public.platform_outputs SET '||s;
  IF public.try_launch('attach')<>0 THEN RAISE EXCEPTION 'unsafe attach admitted: %',s; END IF;
 END LOOP;
END $t$;
RESET ROLE;
SELECT 'RECOVERY_HOLD_LAUNCH_4874=PASS';
