-- #5098 Phase 1: optional, conservative read-only MVCC visibility witness.
-- Apply only via the reviewed canonical Supabase migration path.
-- No table scans, triggers, row changes, transaction IDs assigned, or grants
-- to browser-facing roles. A different witness never means a specific row changed.
begin;
create or replace function public.studio_home_visibility_fence_5098()
returns text
language sql
stable
security invoker
set search_path = pg_catalog
as $$
  select case when pg_is_in_recovery() then null
    else encode(sha256(convert_to(
      pg_postmaster_start_time()::text || ':' ||
      current_database() || ':' || pg_current_snapshot()::text,
      'UTF8')), 'hex') end
$$;
revoke all on function public.studio_home_visibility_fence_5098() from public, anon, authenticated;
grant execute on function public.studio_home_visibility_fence_5098() to service_role;
commit;
