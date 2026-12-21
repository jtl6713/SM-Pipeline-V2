-- Fence lean receipt writes with the already-scanned eligibility row.
-- The prior 6-argument writer checked only published_at and changed receipt
-- keys. This replacement also requires the scanned typed values, original
-- path predicates, and provider receipt evidence. A mismatch returns null.
-- The write still merges only changed receipt keys and returns the record id.
DROP FUNCTION IF EXISTS public.studio_lean_receipt_write(text, jsonb, jsonb, text[], jsonb, text[]);

CREATE OR REPLACE FUNCTION public.studio_lean_receipt_typed_matches(
  stored public.platform_outputs,
  expected jsonb
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  expected_key text;
  expected_value jsonb;
  value_type text;
  required_key text;
BEGIN
  IF expected IS NULL OR pg_catalog.jsonb_typeof(expected) <> 'object' THEN
    RAISE EXCEPTION 'lean receipt write requires expected typed values';
  END IF;

  FOREACH required_key IN ARRAY ARRAY[
    'airtable_record_id',
    'published_at',
    'platform_post_url',
    'do_not_publish',
    'publish_hold_reason',
    'review_status',
    'output_status',
    'publish_status',
    'auto_publish_enabled',
    'scheduled_post_date'
  ]
  LOOP
    IF NOT (expected ? required_key) THEN
      RAISE EXCEPTION 'lean receipt write missing expected %', required_key;
    END IF;
  END LOOP;

  FOR expected_key, expected_value IN
    SELECT key, value FROM pg_catalog.jsonb_each(expected)
  LOOP
    value_type := pg_catalog.jsonb_typeof(expected_value);
    IF expected_key IN (
      'do_not_publish',
      'auto_publish_enabled',
      'publish_retry_eligible'
    ) THEN
      IF value_type NOT IN ('boolean', 'null') THEN
        RAISE EXCEPTION 'lean receipt write expected % must be boolean or null', expected_key;
      END IF;
    ELSIF expected_key IN (
      'published_at',
      'scheduled_post_date',
      'publish_hold_set_at',
      'publish_hold_released_at'
    ) THEN
      IF value_type NOT IN ('string', 'null') THEN
        RAISE EXCEPTION 'lean receipt write expected % must be a timestamp or null', expected_key;
      END IF;
    ELSIF expected_key IN (
      'airtable_record_id',
      'platform_post_url',
      'publish_hold_reason',
      'review_status',
      'output_status',
      'publish_status',
      'test_run_id',
      'platform',
      'platform_output_type',
      'render_status',
      'ig_carousel_status',
      'youtube_stage',
      'final_file_url',
      'publish_asset_url',
      'tiktok_draft_status',
      'studio_preview_url'
    ) THEN
      IF value_type NOT IN ('string', 'null') THEN
        RAISE EXCEPTION 'lean receipt write expected % must be text or null', expected_key;
      END IF;
    ELSE
      RAISE EXCEPTION 'lean receipt write rejected expected field %', expected_key;
    END IF;

    IF expected_key = 'airtable_record_id' AND stored.airtable_record_id IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'published_at' AND stored.published_at IS DISTINCT FROM (CASE WHEN value_type = 'null' THEN NULL ELSE (expected_value #>> '{}')::timestamptz END) THEN
      RETURN false;
    ELSIF expected_key = 'platform_post_url' AND stored.platform_post_url IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'do_not_publish' AND stored.do_not_publish IS DISTINCT FROM (CASE WHEN value_type = 'null' THEN NULL ELSE (expected_value #>> '{}')::boolean END) THEN
      RETURN false;
    ELSIF expected_key = 'publish_hold_reason' AND stored.publish_hold_reason IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'review_status' AND stored.review_status IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'output_status' AND stored.output_status IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'publish_status' AND stored.publish_status IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'auto_publish_enabled' AND stored.auto_publish_enabled IS DISTINCT FROM (CASE WHEN value_type = 'null' THEN NULL ELSE (expected_value #>> '{}')::boolean END) THEN
      RETURN false;
    ELSIF expected_key = 'scheduled_post_date' AND stored.scheduled_post_date IS DISTINCT FROM (CASE WHEN value_type = 'null' THEN NULL ELSE (expected_value #>> '{}')::timestamptz END) THEN
      RETURN false;
    ELSIF expected_key = 'test_run_id' AND stored.test_run_id IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'platform' AND stored.platform IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'platform_output_type' AND stored.platform_output_type IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'render_status' AND stored.render_status IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'ig_carousel_status' AND stored.ig_carousel_status IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'youtube_stage' AND stored.youtube_stage IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'final_file_url' AND stored.final_file_url IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'publish_asset_url' AND stored.publish_asset_url IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'tiktok_draft_status' AND stored.tiktok_draft_status IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'studio_preview_url' AND stored.studio_preview_url IS DISTINCT FROM expected_value #>> '{}' THEN
      RETURN false;
    ELSIF expected_key = 'publish_retry_eligible' AND stored.publish_retry_eligible IS DISTINCT FROM (CASE WHEN value_type = 'null' THEN NULL ELSE (expected_value #>> '{}')::boolean END) THEN
      RETURN false;
    ELSIF expected_key = 'publish_hold_set_at' AND stored.publish_hold_set_at IS DISTINCT FROM (CASE WHEN value_type = 'null' THEN NULL ELSE (expected_value #>> '{}')::timestamptz END) THEN
      RETURN false;
    ELSIF expected_key = 'publish_hold_released_at' AND stored.publish_hold_released_at IS DISTINCT FROM (CASE WHEN value_type = 'null' THEN NULL ELSE (expected_value #>> '{}')::timestamptz END) THEN
      RETURN false;
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_lean_receipt_write(
  p_record_id text,
  p_columns jsonb,
  p_error_set jsonb,
  p_error_remove text[],
  p_expected_present jsonb,
  p_expected_absent text[],
  p_expected_typed jsonb
) RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  unknown_column text;
  written_id text;
BEGIN
  IF p_record_id IS NULL OR btrim(p_record_id) = '' THEN
    RAISE EXCEPTION 'lean receipt write requires a record id';
  END IF;
  IF p_columns IS NULL OR pg_catalog.jsonb_typeof(p_columns) <> 'object' THEN
    RAISE EXCEPTION 'lean receipt write requires a column object';
  END IF;
  IF p_error_set IS NOT NULL AND pg_catalog.jsonb_typeof(p_error_set) <> 'object' THEN
    RAISE EXCEPTION 'lean receipt write error set must be an object';
  END IF;
  IF p_expected_present IS NOT NULL AND pg_catalog.jsonb_typeof(p_expected_present) <> 'object' THEN
    RAISE EXCEPTION 'lean receipt write expected keys must be an object';
  END IF;
  IF p_expected_typed IS NULL OR pg_catalog.jsonb_typeof(p_expected_typed) <> 'object' THEN
    RAISE EXCEPTION 'lean receipt write requires expected typed values';
  END IF;
  IF (p_expected_typed->>'airtable_record_id') IS DISTINCT FROM p_record_id THEN
    RAISE EXCEPTION 'lean receipt write expected record id does not match';
  END IF;

  SELECT pg_catalog.string_agg(column_key, ', ' ORDER BY column_key)
    INTO unknown_column
  FROM pg_catalog.jsonb_object_keys(p_columns) AS column_key
  WHERE column_key NOT IN (
    'auto_publish_enabled',
    'do_not_publish',
    'ig_carousel_status',
    'publish_asset_url',
    'publish_hold_reason',
    'publish_hold_released_at',
    'publish_hold_set_at',
    'publish_retry_eligible',
    'publish_status',
    'tiktok_draft_status',
    'updated_at',
    'youtube_stage'
  );
  IF unknown_column IS NOT NULL THEN
    RAISE EXCEPTION 'lean receipt write rejected column %', unknown_column;
  END IF;

  SELECT pg_catalog.string_agg(column_key, ', ' ORDER BY column_key)
    INTO unknown_column
  FROM pg_catalog.jsonb_object_keys(p_columns) AS column_key
  WHERE column_key <> 'updated_at'
    AND NOT (p_expected_typed ? column_key);
  IF unknown_column IS NOT NULL THEN
    RAISE EXCEPTION 'lean receipt write missing expected %', unknown_column;
  END IF;

  UPDATE public.platform_outputs AS stored
  SET
    auto_publish_enabled = CASE
      WHEN p_columns ? 'auto_publish_enabled' THEN (p_columns->>'auto_publish_enabled')::boolean
      ELSE stored.auto_publish_enabled END,
    do_not_publish = CASE
      WHEN p_columns ? 'do_not_publish' THEN (p_columns->>'do_not_publish')::boolean
      ELSE stored.do_not_publish END,
    ig_carousel_status = CASE
      WHEN p_columns ? 'ig_carousel_status' THEN p_columns->>'ig_carousel_status'
      ELSE stored.ig_carousel_status END,
    publish_asset_url = CASE
      WHEN p_columns ? 'publish_asset_url' THEN p_columns->>'publish_asset_url'
      ELSE stored.publish_asset_url END,
    publish_hold_reason = CASE
      WHEN p_columns ? 'publish_hold_reason' THEN p_columns->>'publish_hold_reason'
      ELSE stored.publish_hold_reason END,
    publish_hold_released_at = CASE
      WHEN p_columns ? 'publish_hold_released_at' THEN (p_columns->>'publish_hold_released_at')::timestamptz
      ELSE stored.publish_hold_released_at END,
    publish_hold_set_at = CASE
      WHEN p_columns ? 'publish_hold_set_at' THEN (p_columns->>'publish_hold_set_at')::timestamptz
      ELSE stored.publish_hold_set_at END,
    publish_retry_eligible = CASE
      WHEN p_columns ? 'publish_retry_eligible' THEN (p_columns->>'publish_retry_eligible')::boolean
      ELSE stored.publish_retry_eligible END,
    publish_status = CASE
      WHEN p_columns ? 'publish_status' THEN p_columns->>'publish_status'
      ELSE stored.publish_status END,
    tiktok_draft_status = CASE
      WHEN p_columns ? 'tiktok_draft_status' THEN p_columns->>'tiktok_draft_status'
      ELSE stored.tiktok_draft_status END,
    youtube_stage = CASE
      WHEN p_columns ? 'youtube_stage' THEN p_columns->>'youtube_stage'
      ELSE stored.youtube_stage END,
    error_messages = (
      COALESCE(stored.error_messages, '{}'::jsonb)
      - COALESCE(p_error_remove, ARRAY[]::text[])
    ) || COALESCE(p_error_set, '{}'::jsonb),
    updated_at = pg_catalog.now()
  WHERE stored.airtable_record_id = p_record_id
    AND stored.published_at IS NULL
    AND public.studio_lean_receipt_typed_matches(stored, p_expected_typed)
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.jsonb_each(COALESCE(p_expected_present, '{}'::jsonb)) AS expected(key, value)
      WHERE stored.error_messages -> expected.key IS DISTINCT FROM expected.value
    )
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.unnest(COALESCE(p_expected_absent, ARRAY[]::text[])) AS absent(key)
      WHERE COALESCE(stored.error_messages, '{}'::jsonb) ? absent.key
    )
  RETURNING stored.airtable_record_id INTO written_id;

  RETURN written_id;
END;
$$;

REVOKE ALL ON FUNCTION public.studio_lean_receipt_typed_matches(public.platform_outputs, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.studio_lean_receipt_write(text, jsonb, jsonb, text[], jsonb, text[], jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_lean_receipt_typed_matches(public.platform_outputs, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.studio_lean_receipt_write(text, jsonb, jsonb, text[], jsonb, text[], jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
