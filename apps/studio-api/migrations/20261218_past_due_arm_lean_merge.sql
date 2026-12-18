-- Past Due proactive arm scan OOMs when it downloads full error_messages.
-- Due approved rows currently carry about 194 MB of receipt JSON; Home already
-- reads studio_home_overview_error_messages (about 723 kB for the same rows).
-- This write merges only the keys the arm changed onto the stored bag so a lean
-- scan cannot wipe historical receipts, including the three keys the Home
-- projection strips.
CREATE OR REPLACE FUNCTION public.studio_past_due_arm_write(
  p_record_id text,
  p_columns jsonb,
  p_error_set jsonb,
  p_error_remove text[]
) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  unknown_column text;
BEGIN
  IF p_record_id IS NULL OR btrim(p_record_id) = '' THEN
    RAISE EXCEPTION 'past due arm write requires a record id';
  END IF;
  IF p_columns IS NULL OR pg_catalog.jsonb_typeof(p_columns) <> 'object' THEN
    RAISE EXCEPTION 'past due arm write requires a column object';
  END IF;
  IF p_error_set IS NOT NULL AND pg_catalog.jsonb_typeof(p_error_set) <> 'object' THEN
    RAISE EXCEPTION 'past due arm write error set must be an object';
  END IF;

  SELECT pg_catalog.string_agg(column_key, ', ' ORDER BY column_key)
    INTO unknown_column
  FROM pg_catalog.jsonb_object_keys(p_columns) AS column_key
  WHERE column_key NOT IN (
    'auto_publish_enabled',
    'fb_publish_status',
    'ig_carousel_children_ready_count',
    'ig_carousel_next_retry_at',
    'ig_carousel_status',
    'image_output_selected',
    'platform_post_url',
    'publish_asset_url',
    'publish_hold_reason',
    'publish_hold_source',
    'publish_next_retry_at',
    'publish_retry_eligible',
    'publish_status',
    'published_at',
    'render_clip_list',
    'scheduled_post_date',
    'studio_scheduled_at',
    'tiktok_draft_status',
    'tiktok_draft_type',
    'updated_at',
    'youtube_stage'
  );
  IF unknown_column IS NOT NULL THEN
    RAISE EXCEPTION 'past due arm write rejected column %', unknown_column;
  END IF;

  UPDATE public.platform_outputs
  SET
    auto_publish_enabled = CASE
      WHEN p_columns ? 'auto_publish_enabled' THEN (p_columns->>'auto_publish_enabled')::boolean
      ELSE auto_publish_enabled END,
    fb_publish_status = CASE
      WHEN p_columns ? 'fb_publish_status' THEN p_columns->>'fb_publish_status'
      ELSE fb_publish_status END,
    ig_carousel_children_ready_count = CASE
      WHEN p_columns ? 'ig_carousel_children_ready_count' THEN (p_columns->>'ig_carousel_children_ready_count')::integer
      ELSE ig_carousel_children_ready_count END,
    ig_carousel_next_retry_at = CASE
      WHEN p_columns ? 'ig_carousel_next_retry_at' THEN (p_columns->>'ig_carousel_next_retry_at')::timestamptz
      ELSE ig_carousel_next_retry_at END,
    ig_carousel_status = CASE
      WHEN p_columns ? 'ig_carousel_status' THEN p_columns->>'ig_carousel_status'
      ELSE ig_carousel_status END,
    image_output_selected = CASE
      WHEN p_columns ? 'image_output_selected' THEN (p_columns->>'image_output_selected')::boolean
      ELSE image_output_selected END,
    platform_post_url = CASE
      WHEN p_columns ? 'platform_post_url' THEN p_columns->>'platform_post_url'
      ELSE platform_post_url END,
    publish_asset_url = CASE
      WHEN p_columns ? 'publish_asset_url' THEN p_columns->>'publish_asset_url'
      ELSE publish_asset_url END,
    publish_hold_reason = CASE
      WHEN p_columns ? 'publish_hold_reason' THEN p_columns->>'publish_hold_reason'
      ELSE publish_hold_reason END,
    publish_hold_source = CASE
      WHEN p_columns ? 'publish_hold_source' THEN p_columns->>'publish_hold_source'
      ELSE publish_hold_source END,
    publish_next_retry_at = CASE
      WHEN p_columns ? 'publish_next_retry_at' THEN (p_columns->>'publish_next_retry_at')::timestamptz
      ELSE publish_next_retry_at END,
    publish_retry_eligible = CASE
      WHEN p_columns ? 'publish_retry_eligible' THEN (p_columns->>'publish_retry_eligible')::boolean
      ELSE publish_retry_eligible END,
    publish_status = CASE
      WHEN p_columns ? 'publish_status' THEN p_columns->>'publish_status'
      ELSE publish_status END,
    published_at = CASE
      WHEN p_columns ? 'published_at' THEN (p_columns->>'published_at')::timestamptz
      ELSE published_at END,
    render_clip_list = CASE
      WHEN p_columns ? 'render_clip_list' THEN p_columns->'render_clip_list'
      ELSE render_clip_list END,
    scheduled_post_date = CASE
      WHEN p_columns ? 'scheduled_post_date' THEN (p_columns->>'scheduled_post_date')::timestamptz
      ELSE scheduled_post_date END,
    studio_scheduled_at = CASE
      WHEN p_columns ? 'studio_scheduled_at' THEN (p_columns->>'studio_scheduled_at')::timestamptz
      ELSE studio_scheduled_at END,
    tiktok_draft_status = CASE
      WHEN p_columns ? 'tiktok_draft_status' THEN p_columns->>'tiktok_draft_status'
      ELSE tiktok_draft_status END,
    tiktok_draft_type = CASE
      WHEN p_columns ? 'tiktok_draft_type' THEN p_columns->>'tiktok_draft_type'
      ELSE tiktok_draft_type END,
    youtube_stage = CASE
      WHEN p_columns ? 'youtube_stage' THEN p_columns->>'youtube_stage'
      ELSE youtube_stage END,
    error_messages = (
      COALESCE(error_messages, '{}'::jsonb)
      - COALESCE(p_error_remove, ARRAY[]::text[])
    ) || COALESCE(p_error_set, '{}'::jsonb),
    updated_at = CASE
      WHEN p_columns ? 'updated_at' THEN (p_columns->>'updated_at')::timestamptz
      ELSE pg_catalog.now() END
  WHERE airtable_record_id = p_record_id
    AND published_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'past due arm write matched no unpublished row';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.studio_past_due_arm_write(text, jsonb, jsonb, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_past_due_arm_write(text, jsonb, jsonb, text[]) TO service_role;
NOTIFY pgrst, 'reload schema';
