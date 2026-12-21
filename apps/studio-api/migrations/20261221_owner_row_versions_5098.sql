-- #5098 egress: read-only change markers for the Home ownership chain.
-- The Home narrow delta scan re-read the whole content_items ->
-- production_requests -> idea_candidates embed (~0.6 KB/row) on every scan
-- because it can change without touching the output row. With xmin markers on
-- every link it reads three integers instead and refetches only changed rows.
-- production_requests already has one (20261220_request_row_version_5098).
create or replace function public.studio_row_version(public.content_items)
returns bigint
language sql
stable
set search_path = ''
as $$
  select (c.xmin::text)::bigint from public.content_items c where c.id = $1.id
$$;

create or replace function public.studio_row_version(public.idea_candidates)
returns bigint
language sql
stable
set search_path = ''
as $$
  select (i.xmin::text)::bigint from public.idea_candidates i where i.id = $1.id
$$;

revoke all on function public.studio_row_version(public.content_items) from public, anon, authenticated;
grant execute on function public.studio_row_version(public.content_items) to service_role;
revoke all on function public.studio_row_version(public.idea_candidates) from public, anon, authenticated;
grant execute on function public.studio_row_version(public.idea_candidates) to service_role;

comment on function public.studio_row_version(public.content_items) is
  '#5098 read-only change marker for the Home dashboard delta scan; not a business field.';
comment on function public.studio_row_version(public.idea_candidates) is
  '#5098 read-only change marker for the Home dashboard delta scan; not a business field.';
