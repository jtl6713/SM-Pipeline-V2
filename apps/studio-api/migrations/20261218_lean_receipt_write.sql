-- Lean recovery writes must not download or return the full receipt bag.
-- updated_at is not advanced by every platform_outputs writer, so freshness is
-- fenced on the scanned receipt keys. The update merges only changed keys and
-- returns the record id.
CREATE OR REPLACE FUNCTION public.studio_lean_receipt_write(
  p_record_id text,
  p_columns jsonb,
  p_error_set jsonb,
  p_error_remove text[],
  p_expected_present jsonb,
  p_expected_absent text[]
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

REVOKE ALL ON FUNCTION public.studio_lean_receipt_write(text, jsonb, jsonb, text[], jsonb, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_lean_receipt_write(text, jsonb, jsonb, text[], jsonb, text[]) TO service_role;
NOTIFY pgrst, 'reload schema';
