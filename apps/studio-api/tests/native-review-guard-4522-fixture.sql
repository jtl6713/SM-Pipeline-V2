-- Minimal isolated fixture for the exact public columns used by #4522.
-- Never point this at production; the CI PostgreSQL service is disposable.
create table public.platform_outputs (
  id uuid primary key default gen_random_uuid(), airtable_record_id text, output_number integer,
  platform text not null, platform_output_type text, output_status text, render_status text,
  review_status text, publish_status text, do_not_publish boolean not null default false,
  auto_publish_enabled boolean, publish_retry_eligible boolean, test_run_id text,
  production_request_output_text text, selected_assets jsonb, render_clip_list jsonb,
  selected_clip_count integer, image_count integer, image_output_selected boolean,
  asset_aspect_family text, tiktok_draft_type text, thumbnail_url text, studio_preview_url text,
  scheduled_post_date timestamptz, studio_scheduled_at timestamptz, youtube_scheduled_publish_at timestamptz,
  published_at timestamptz, platform_post_url text,
  error_messages jsonb not null default '{}'::jsonb
);
create table public.carousel_slides (
  id uuid primary key default gen_random_uuid(), current_order integer,
  deleted_from_carousel boolean not null default false, fields jsonb not null default '{}'::jsonb
);
