-- #5098 egress: Home dashboard-only error_messages projection.
-- studio_home_overview_error_messages (shared by ~17 desk heal / Factory lanes)
-- strips only 3 keys, so each Home row still carried ~7.7 KB of receipts.
-- This function additionally removes 10 large receipts that no Home read path,
-- mapOutput or the Studio UI reads (verified by source search), cutting ~40%
-- of the Home output scan (projection 312ecf44). The shared function is
-- unchanged; only home-dashboard-source.mjs selects this one.
create or replace function public.studio_home_dashboard_error_messages(p public.platform_outputs)
returns jsonb
language sql
stable
set search_path to ''
as $function$
  select case when pg_catalog.jsonb_typeof(p.error_messages) = 'object'
    then p.error_messages - array[
      'SM_Scheduling_Approval_Preflight_v1',
      'Studio_3466_Owner_Creative_Copy_Repair_v1',
      'Studio_3466_Grand_Central_Rights_Responsibility_v1',
      'Studio_Media_Contract_Receipt_JSON',
      'Studio_Output_Directives_JSON',
      'Timing_Timeline_JSON',
      'Timing_Analysis_JSON',
      'SM_Factory_Supabase_Approval_Receipt',
      'Studio_Story_Voiceover_Receipt_JSON',
      'Studio_Selected_Photo_R5_Artifact_Reservation',
      'Studio_Effective_Requested_Script',
      'Studio_Selected_Photo_Render_Claim',
      'Studio_R4_Render_Claim_4403'
    ]::text[]
    else p.error_messages end
$function$;

revoke all on function public.studio_home_dashboard_error_messages(public.platform_outputs) from public, anon, authenticated;
grant execute on function public.studio_home_dashboard_error_messages(public.platform_outputs) to service_role;
