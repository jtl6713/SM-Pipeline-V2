\set ON_ERROR_STOP on
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END
$roles$;

CREATE TABLE public.platform_outputs (
  airtable_record_id text PRIMARY KEY,
  published_at timestamptz,
  platform_post_url text,
  do_not_publish boolean,
  publish_hold_reason text,
  review_status text,
  output_status text,
  publish_status text,
  auto_publish_enabled boolean,
  scheduled_post_date timestamptz,
  test_run_id text,
  platform text,
  platform_output_type text,
  render_status text,
  ig_carousel_status text,
  youtube_stage text,
  final_file_url text,
  publish_asset_url text,
  tiktok_draft_status text,
  studio_preview_url text,
  publish_retry_eligible boolean,
  publish_hold_set_at timestamptz,
  publish_hold_released_at timestamptz,
  error_messages jsonb,
  updated_at timestamptz
);

GRANT SELECT, UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261218_lean_receipt_eligibility_fence.sql

INSERT INTO public.platform_outputs (
  airtable_record_id, published_at, platform_post_url, do_not_publish, publish_hold_reason,
  review_status, output_status, publish_status, auto_publish_enabled, scheduled_post_date,
  render_status, ig_carousel_status, youtube_stage, final_file_url, error_messages, updated_at
) VALUES
(
  'rec12345678901234', NULL, NULL, false, 'owner hold',
  'Approved', 'Approved for Publishing', 'Ready to Schedule', true, '2026-12-18 22:30:00+00',
  'Rendered', 'Assets Ready', 'YT2', 'https://media.example/final.mp4',
  '{"Publish_Error_Stage":"old","Studio_3466_Owner_Creative_Copy_Repair_v1":{"audit":"keep"},"Unrelated":"scan","FB_Slideshow_Status":"Ready to Render"}'::jsonb,
  '2026-12-18 20:00:00+00'
),
(
  'rec22345678901234', NULL, NULL, false, NULL,
  'Approved', 'Approved for Publishing', 'Ready to Schedule', true, '2026-12-18 22:30:00+00',
  'Rendered', 'Assets Ready', 'YT2', 'https://media.example/final.mp4',
  '{"Publish_Error_Stage":"old"}'::jsonb,
  '2026-12-18 20:00:00+00'
);

CREATE FUNCTION pg_temp.expected_typed(hold text DEFAULT 'owner hold') RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'airtable_record_id', 'rec12345678901234',
    'published_at', NULL,
    'platform_post_url', NULL,
    'do_not_publish', false,
    'publish_hold_reason', hold,
    'review_status', 'Approved',
    'output_status', 'Approved for Publishing',
    'publish_status', 'Ready to Schedule',
    'auto_publish_enabled', true,
    'scheduled_post_date', '2026-12-18T22:30:00.000Z',
    'render_status', 'Rendered',
    'ig_carousel_status', 'Assets Ready',
    'youtube_stage', 'YT2'
  );
$$;
GRANT EXECUTE ON FUNCTION pg_temp.expected_typed(text) TO anon, service_role;

SET ROLE anon;
DO $deny$
BEGIN
  PERFORM public.studio_lean_receipt_write(
    'rec12345678901234', '{}'::jsonb, '{}'::jsonb, ARRAY[]::text[], '{}'::jsonb, ARRAY[]::text[], pg_temp.expected_typed()
  );
  RAISE EXCEPTION 'anon executed lean receipt write';
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END
$deny$;
RESET ROLE;

SET ROLE service_role;

DO $test$
DECLARE
  written text;
  bag jsonb;
  hold text;
  stage text;
BEGIN
  -- Unchanged unrelated receipt key and omitted historical document stay stored.
  written := public.studio_lean_receipt_write(
    'rec12345678901234',
    '{"publish_status":"Ready to Publish"}'::jsonb,
    '{"Publish_Error_Stage":""}'::jsonb,
    ARRAY[]::text[],
    '{"Publish_Error_Stage":"old","FB_Slideshow_Status":"Ready to Render"}'::jsonb,
    ARRAY[]::text[],
    pg_temp.expected_typed()
  );
  IF written IS DISTINCT FROM 'rec12345678901234' THEN
    RAISE EXCEPTION 'eligible write did not return the record id';
  END IF;
  SELECT error_messages, publish_hold_reason, publish_status
    INTO bag, hold, stage
  FROM public.platform_outputs WHERE airtable_record_id = 'rec12345678901234';
  IF bag->>'Publish_Error_Stage' IS DISTINCT FROM '' THEN RAISE EXCEPTION 'changed key was not merged'; END IF;
  IF bag->'Studio_3466_Owner_Creative_Copy_Repair_v1'->>'audit' IS DISTINCT FROM 'keep' THEN
    RAISE EXCEPTION 'omitted historical document was lost';
  END IF;
  IF bag->>'Unrelated' IS DISTINCT FROM 'scan' THEN RAISE EXCEPTION 'unrelated key changed'; END IF;
  IF hold IS DISTINCT FROM 'owner hold' THEN RAISE EXCEPTION 'hold changed on eligible write'; END IF;
  IF stage IS DISTINCT FROM 'Ready to Publish' THEN RAISE EXCEPTION 'typed column was not written'; END IF;

  -- Restore the receipt key for the conflict cases. The hold stays in place.
  UPDATE public.platform_outputs
     SET error_messages = error_messages || '{"Publish_Error_Stage":"old"}'::jsonb,
         publish_status = 'Ready to Schedule'
   WHERE airtable_record_id = 'rec12345678901234';

  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{}'::jsonb, '{"Publish_Error_Stage":""}'::jsonb, ARRAY[]::text[],
    '{"Publish_Error_Stage":"stale"}'::jsonb, ARRAY[]::text[], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'same-key conflict returned a row'; END IF;

  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{}'::jsonb, '{"Heal":true}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY['Heal'], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN
    -- Heal is absent, so this call succeeds. Seed the absent conflict next.
    NULL;
  END IF;
  UPDATE public.platform_outputs
     SET error_messages = (error_messages - 'Heal') || '{"Publish_Error_Stage":"old"}'::jsonb
   WHERE airtable_record_id = 'rec12345678901234';
  UPDATE public.platform_outputs
     SET error_messages = error_messages || '{"Heal":"concurrent"}'::jsonb
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{}'::jsonb, '{"Heal":true}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY['Heal'], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'absent-key conflict returned a row'; END IF;
  UPDATE public.platform_outputs
     SET error_messages = error_messages - 'Heal'
   WHERE airtable_record_id = 'rec12345678901234';

  UPDATE public.platform_outputs SET publish_hold_reason = 'new owner hold'
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{"publish_hold_reason":null}'::jsonb, '{}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY[]::text[], pg_temp.expected_typed('owner hold')
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'concurrent hold change returned a row'; END IF;
  SELECT publish_hold_reason INTO hold FROM public.platform_outputs WHERE airtable_record_id = 'rec12345678901234';
  IF hold IS DISTINCT FROM 'new owner hold' THEN RAISE EXCEPTION 'stale heal cleared a newer hold'; END IF;
  UPDATE public.platform_outputs SET publish_hold_reason = 'owner hold'
   WHERE airtable_record_id = 'rec12345678901234';

  UPDATE public.platform_outputs SET review_status = 'Needs Revision'
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{}'::jsonb, '{"Publish_Error_Stage":""}'::jsonb, ARRAY[]::text[],
    '{"Publish_Error_Stage":"old"}'::jsonb, ARRAY[]::text[], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'concurrent status change returned a row'; END IF;
  UPDATE public.platform_outputs SET review_status = 'Approved'
   WHERE airtable_record_id = 'rec12345678901234';

  UPDATE public.platform_outputs
     SET error_messages = error_messages || '{"FB_Slideshow_Status":"Video Ready"}'::jsonb
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{}'::jsonb, '{"Publish_Error_Stage":""}'::jsonb, ARRAY[]::text[],
    '{"Publish_Error_Stage":"old","FB_Slideshow_Status":"Ready to Render"}'::jsonb, ARRAY[]::text[],
    pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'concurrent provider receipt returned a row'; END IF;
  UPDATE public.platform_outputs
     SET error_messages = error_messages || '{"FB_Slideshow_Status":"Ready to Render","Publish_Error_Stage":"old"}'::jsonb
   WHERE airtable_record_id = 'rec12345678901234';

  UPDATE public.platform_outputs SET ig_carousel_status = 'Children Ready'
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{}'::jsonb, '{}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY[]::text[], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'carousel predicate mismatch returned a row'; END IF;
  UPDATE public.platform_outputs SET ig_carousel_status = 'Assets Ready'
   WHERE airtable_record_id = 'rec12345678901234';

  UPDATE public.platform_outputs SET render_status = 'Ready for Render'
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{"publish_hold_reason":null}'::jsonb, '{}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY[]::text[], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'render predicate mismatch returned a row'; END IF;
  SELECT publish_hold_reason INTO hold FROM public.platform_outputs WHERE airtable_record_id = 'rec12345678901234';
  IF hold IS DISTINCT FROM 'owner hold' THEN RAISE EXCEPTION 'render mismatch cleared the hold'; END IF;
  UPDATE public.platform_outputs SET render_status = 'Rendered'
   WHERE airtable_record_id = 'rec12345678901234';

  UPDATE public.platform_outputs SET youtube_stage = 'YT0'
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{"youtube_stage":null}'::jsonb, '{}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY[]::text[], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'youtube predicate mismatch returned a row'; END IF;
  UPDATE public.platform_outputs SET youtube_stage = 'YT2'
   WHERE airtable_record_id = 'rec12345678901234';

  -- Scan saw no dispatch or attempt key. A competing dispatcher that creates
  -- either key must not let the stale YT2 heal clear the stage.
  UPDATE public.platform_outputs
     SET error_messages = error_messages || '{"Studio_Publish_Dispatch_Count":1}'::jsonb,
         youtube_stage = 'YT2'
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{"youtube_stage":null}'::jsonb, '{"YouTube_Stage":""}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY['Studio_Publish_Dispatch_Count','Publish_Attempt_Count'], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'newly added dispatch key returned a row'; END IF;
  SELECT youtube_stage INTO stage FROM public.platform_outputs WHERE airtable_record_id = 'rec12345678901234';
  IF stage IS DISTINCT FROM 'YT2' THEN RAISE EXCEPTION 'stale YT2 heal cleared a dispatched row'; END IF;
  UPDATE public.platform_outputs
     SET error_messages = (error_messages - 'Studio_Publish_Dispatch_Count') || '{"Publish_Attempt_Count":1}'::jsonb
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{"youtube_stage":null}'::jsonb, '{"YouTube_Stage":""}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY['Studio_Publish_Dispatch_Count','Publish_Attempt_Count'], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'newly added attempt key returned a row'; END IF;
  SELECT youtube_stage INTO stage FROM public.platform_outputs WHERE airtable_record_id = 'rec12345678901234';
  IF stage IS DISTINCT FROM 'YT2' THEN RAISE EXCEPTION 'stale YT2 heal cleared an attempted row'; END IF;
  UPDATE public.platform_outputs
     SET error_messages = error_messages - 'Publish_Attempt_Count'
   WHERE airtable_record_id = 'rec12345678901234';

  UPDATE public.platform_outputs SET published_at = now()
   WHERE airtable_record_id = 'rec12345678901234';
  written := public.studio_lean_receipt_write(
    'rec12345678901234', '{}'::jsonb, '{}'::jsonb, ARRAY[]::text[],
    '{}'::jsonb, ARRAY[]::text[], pg_temp.expected_typed()
  );
  IF written IS NOT NULL THEN RAISE EXCEPTION 'published row returned an id'; END IF;

  BEGIN
    PERFORM public.studio_lean_receipt_write(
      'rec22345678901234', '{}'::jsonb, '{}'::jsonb, ARRAY[]::text[],
      '{}'::jsonb, ARRAY[]::text[], '{"airtable_record_id":"rec22345678901234"}'::jsonb
    );
    RAISE EXCEPTION 'missing expected values were accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'lean receipt write missing expected %' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.studio_lean_receipt_write(
      'rec22345678901234', '{}'::jsonb, '{}'::jsonb, ARRAY[]::text[],
      '{}'::jsonb, ARRAY[]::text[],
      pg_temp.expected_typed() || '{"airtable_record_id":"rec22345678901234","publish_hold_reason":null,"not_a_column":"x"}'::jsonb
    );
    RAISE EXCEPTION 'unknown expected field was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'lean receipt write rejected expected field %' THEN RAISE; END IF;
  END;
END
$test$;

RESET ROLE;
