-- Hermetic CI only. Never run against production.
CREATE TABLE public.production_requests (
  airtable_record_id text PRIMARY KEY,
  request_status text NOT NULL,
  production_notes text,
  master_asset_status text,
  master_assets jsonb NOT NULL DEFAULT '[]',
  publish_status jsonb NOT NULL DEFAULT '{}'
);
