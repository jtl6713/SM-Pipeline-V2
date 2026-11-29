-- #3088: non-expiring one-attempt claims for Story narration. Additive only.
-- Never use a lease timeout as evidence that ElevenLabs was not charged.
create table if not exists public.studio_story_narration_claims (
  content_record_id text not null check (content_record_id ~ '^rec[A-Za-z0-9]{14}$'),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  claim_token uuid not null unique,
  output_record_id text not null check (output_record_id ~ '^rec[A-Za-z0-9]{14}$'),
  profile_id uuid not null references public.content_profiles(id),
  voice_id text not null check (length(voice_id) between 1 and 128),
  script_sha256 text not null check (script_sha256 ~ '^[a-f0-9]{64}$'),
  timeline_frames integer not null check (timeline_frames between 120 and 450),
  state text not null check (state in ('claimed','provider_returned','prepared','verified','failed')),
  provider_receipt jsonb,
  normalized_sha256 text check (normalized_sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (content_record_id,fingerprint)
);
alter table public.studio_story_narration_claims enable row level security;
revoke all on public.studio_story_narration_claims from public,anon,authenticated,service_role;
grant select,insert on public.studio_story_narration_claims to service_role;
grant update (state,provider_receipt,normalized_sha256,updated_at) on public.studio_story_narration_claims to service_role;
comment on table public.studio_story_narration_claims is 'Immutable generation identity; no automatic expiry, delete or retry. Only exact owner-token state transitions.';
