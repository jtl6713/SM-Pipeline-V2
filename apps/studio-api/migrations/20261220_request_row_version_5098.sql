-- #5098: read-only row version for the changes-only asset-ready draft discovery.
--
-- Same pattern as 20261220_home_delta_row_version_5098.sql, for
-- production_requests (which has no maintained updated_at trigger).
-- PostgREST computed field `studio_row_version`; returns the xmin of the row's
-- currently visible tuple, which changes on every UPDATE. One primary-key
-- probe per returned row; no column, trigger, backfill or writer change.
-- Wraparound collisions are covered by the Worker's hourly full rescan.
-- Additive and reversible:
--   drop function public.studio_row_version(public.production_requests);
create or replace function public.studio_row_version(public.production_requests)
returns bigint
language sql
stable
set search_path = ''
as $$
  select (r.xmin::text)::bigint from public.production_requests r where r.id = $1.id
$$;

revoke all on function public.studio_row_version(public.production_requests) from public, anon, authenticated;
grant execute on function public.studio_row_version(public.production_requests) to service_role;

comment on function public.studio_row_version(public.production_requests) is
  '#5098 read-only change marker for the asset-ready draft discovery delta scan; not a business field.';
