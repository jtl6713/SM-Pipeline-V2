-- #3094: record only actual hold reasons; source-selection notes are informational.
-- Keep the hold, actor/source, timestamps and append-only audit unchanged.
create or replace function public.stamp_platform_output_publish_hold()
returns trigger language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  was_held boolean := false;
  previous_reason text;
  previous_source text;
  previous_actor text;
  supplied_reason text;
begin
  if tg_op = 'UPDATE' then
    was_held := old.do_not_publish is true;
    previous_reason := old.publish_hold_reason;
    previous_source := old.publish_hold_source;
    previous_actor := old.publish_hold_actor;
  end if;
  if new.do_not_publish is true and not was_held then
    supplied_reason := nullif(btrim(new.publish_hold_reason),'');
    if supplied_reason is not distinct from nullif(btrim(previous_reason),'') then
      supplied_reason := null;
    end if;
    new.publish_hold_reason := coalesce(
      supplied_reason,
      nullif(btrim(new.error_messages->>'Publish_Hold_Reason'),''),
      nullif(btrim(new.error_messages->>'Studio_Hold_Reason'),''),
      case
        when lower(coalesce(new.error_messages->>'Studio_Render_Review_Hold_Active','')) in ('true','1')
          or coalesce(new.error_messages->>'Studio_Render_Review_Hold_ID','') <> ''
          then 'Creative review-owned publishing hold'
        when coalesce(new.error_messages->>'Factory_Review_Handoff_Safety_Hold_At','') <> ''
          then 'Factory review handoff safety hold'
        when lower(coalesce(new.render_status,'')) in ('blocked','failed')
          then 'Media or rendering blocked: ' || new.render_status
        when lower(coalesce(new.output_status,'')) in ('cancelled','skipped')
          then 'Output was cancelled or skipped'
        else 'System hold: creator did not provide a detailed reason'
      end
    );
    new.publish_hold_source := coalesce(
       case when new.publish_hold_source is distinct from previous_source
         then nullif(btrim(new.publish_hold_source),'') end,
       nullif(btrim(new.error_messages->>'Publish_Hold_Source'),''),'pipeline');
    new.publish_hold_actor := coalesce(
       case when new.publish_hold_actor is distinct from previous_actor
         then nullif(btrim(new.publish_hold_actor),'') end,'system');
    new.publish_hold_set_at := clock_timestamp();
    new.publish_hold_released_at := null;
    new.publish_hold_release_note := null;
    new.publish_hold_release_actor := null;
  elsif tg_op = 'UPDATE' and was_held and new.do_not_publish is distinct from true then
    new.publish_hold_released_at := clock_timestamp();
    new.publish_hold_release_note := coalesce(nullif(btrim(new.publish_hold_release_note),''),
       'Legacy/system release: no explicit note recorded');
    new.publish_hold_release_actor := coalesce(nullif(btrim(new.publish_hold_release_actor),''),'system');
  end if;
  return new;
end $$;

