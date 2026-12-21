-- #5098: read-only row version for the changes-only Home dashboard scan.
--
-- PostgREST computed field: `select=...,studio_row_version` on platform_outputs.
-- Returns the xmin of the row's currently visible tuple, which changes on every
-- UPDATE (HOT or not) and needs no column, trigger, backfill or writer change.
-- One primary-key probe per returned row. Wraparound collisions are covered by
-- the Worker's hourly full rescan. Additive and reversible:
--   drop function public.studio_row_version(public.platform_outputs);
create or replace function public.studio_row_version(public.platform_outputs)
returns bigint
language sql
stable
set search_path = ''
as $$
  select (o.xmin::text)::bigint from public.platform_outputs o where o.id = $1.id
$$;

revoke all on function public.studio_row_version(public.platform_outputs) from public, anon, authenticated;
grant execute on function public.studio_row_version(public.platform_outputs) to service_role;

comment on function public.studio_row_version(public.platform_outputs) is
  '#5098 read-only change marker for the Home dashboard delta scan; not a business field.';
