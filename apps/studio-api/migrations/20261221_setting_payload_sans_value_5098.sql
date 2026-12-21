-- #5098 egress: Pipeline Settings writes read the existing row only for its id
-- and the payload keys they merge; Setting_Value is always replaced. One store
-- (STUDIO_INSIGHTS_OBSERVATIONS_V1) is ~2.7 MB and was read twice per save.
create or replace function public.studio_setting_payload_sans_value(s public.engagement_settings)
returns jsonb
language sql
stable
set search_path to ''
as $function$
  select case when pg_catalog.jsonb_typeof(s.payload) = 'object' then s.payload - 'Setting_Value' else s.payload end
$function$;

revoke all on function public.studio_setting_payload_sans_value(public.engagement_settings) from public, anon, authenticated;
grant execute on function public.studio_setting_payload_sans_value(public.engagement_settings) to service_role;

comment on function public.studio_setting_payload_sans_value(public.engagement_settings) is
  '#5098 read-only settings payload without Setting_Value for write lookups; not a business field.';
