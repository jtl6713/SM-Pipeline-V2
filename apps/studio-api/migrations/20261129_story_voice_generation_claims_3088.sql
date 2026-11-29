-- #3088: permanent cross-host fence for paid companion Story narration.
-- Apply and verify service-role-only access BEFORE runner rollout.
-- No business-output mutations. Never expire, delete, or auto-reclaim attempts.
begin;
create table if not exists public.studio_story_voice_generation_claims (
    fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
    parent_record_id text not null check (parent_record_id ~ '^rec[A-Za-z0-9]{14}$'),
    output_record_id text not null check (output_record_id ~ '^rec[A-Za-z0-9]{14}$'),
    attempt_id uuid not null unique,
    voice_id text not null check (length(voice_id) > 0),
    script_sha256 text not null check (script_sha256 ~ '^[0-9a-f]{64}$'),
    target_seconds numeric not null check (target_seconds between 4 and 15),
    claimed_at timestamptz not null default clock_timestamp(),
    provider_receipt jsonb check (provider_receipt is null or jsonb_typeof(provider_receipt) = 'object')
);
alter table public.studio_story_voice_generation_claims enable row level security;
revoke all on public.studio_story_voice_generation_claims from public, anon, authenticated, service_role;
grant select, insert on public.studio_story_voice_generation_claims to service_role;
grant update (provider_receipt) on public.studio_story_voice_generation_claims to service_role;
commit;
notify pgrst, 'reload schema';
