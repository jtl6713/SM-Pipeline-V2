-- Staged only. Do not apply/enable until all producer and editor claim paths are fenced.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
create table if not exists public.studio_idea_mode_audit (
  id uuid primary key default gen_random_uuid(),
  -- Preserve audit history without preventing the existing authorized Idea delete.
  idea_id uuid not null,
  idea_record_id text not null,
  profile_id uuid not null,
  actor_record_id text not null check(actor_record_id ~ '^rec[A-Za-z0-9]{14}$'),
  previous_mode text,
  next_mode text not null check(next_mode in ('manual','automatic')),
  previous_revision timestamptz not null,
  new_revision timestamptz not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.studio_idea_mode_audit enable row level security;
revoke all on public.studio_idea_mode_audit from public, anon, authenticated, service_role;
grant select, insert on public.studio_idea_mode_audit to service_role;

create or replace function public.studio_transition_idea_mode_3094(
  p_idea text, p_profile text, p_actor text, p_mode text, p_revision timestamptz
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  v public.idea_candidates%rowtype;
  v_profile uuid;
  v_audit uuid;
  v_next timestamptz;
  v_notes text;
begin
  if p_idea is null or p_idea !~ '^rec[A-Za-z0-9]{14}$'
    or p_profile is null or p_profile !~ '^rec[A-Za-z0-9]{14}$'
    or p_actor is null or p_actor !~ '^rec[A-Za-z0-9]{14}$'
    or p_mode is null or p_mode not in ('manual','automatic') or p_revision is null then
    raise exception 'Invalid exact mode transition identity';
  end if;
  select id into strict v_profile from public.content_profiles where airtable_record_id=p_profile;
  select * into strict v from public.idea_candidates where airtable_record_id=p_idea and content_profile_id=v_profile for update;
  if v.updated_at is distinct from p_revision or v.payload is null
    or jsonb_typeof(v.payload) <> 'object'
    or v.status is null or v.status not in ('Generated','Sent for Review','Tune Requested','On Hold')
    or (v.production_source is not null and v.production_source <> 'idea')
    or (v.production_mode is null) <> (v.production_source is null)
    or coalesce(v.payload->>'Candidate_Status',v.status) <> v.status
    or coalesce(v.payload->>'Test_Run_ID','') <> ''
    or coalesce(v.payload->>'Promoted_Content_Record_ID','') <> ''
    or coalesce(v.payload->'Content Items','[]'::jsonb) not in ('[]'::jsonb,'null'::jsonb)
    or coalesce(v.payload->'Production Requests','[]'::jsonb) not in ('[]'::jsonb,'null'::jsonb)
    or coalesce(v.payload->'Production_Request','[]'::jsonb) not in ('[]'::jsonb,'null'::jsonb)
    or coalesce(v.payload->'Content_Profile','null'::jsonb) <> jsonb_build_array(p_profile)
    or exists (select 1 from public.production_requests where idea_candidate_id=v.id)
  then raise exception 'Idea changed, ownership unresolved or production already linked'; end if;
  v_notes := concat_ws(E'\n',v.idea_summary,v.payload->>'Idea_Summary',v.payload->>'Production_Config_Notes',v.payload->>'Production_Notes');
  if v_notes ~* '\\[story-first|\\[vibe-cut\\]|\\[automatic-ez-|(?:origin|ez-input)[[:space:]]*=[[:space:]]*(az-finished-video|finished-video|scripted-short|story-first|vibe-cut)'
    or (coalesce(v.payload->>'Production_Content_Type','') not in ('Carousel','Photo Set','Feed Post','Vertical Short Video','Longform Video')
      and not (p_mode='manual' and v.status='On Hold' and coalesce(v.payload->>'Asset_Readiness','')='Needs new media'))
    or (p_mode='automatic' and (v.status='On Hold' or coalesce(v.payload->>'Studio_Hold_At','') <> ''
      or v.payload->>'Asset_Readiness'='Needs new media' or v_notes ~* 'new (original|authentic) (photos|images) only|shining beyond downtown'))
  then raise exception 'Mode choice is not eligible; lifecycle restrictions preserved'; end if;
  v_next := greatest(clock_timestamp(),v.updated_at + interval '1 microsecond');
  update public.idea_candidates set production_mode=p_mode,production_source='idea',updated_at=v_next
    where id=v.id and updated_at=p_revision;
  if not found then raise exception 'Mode revision changed'; end if;
  insert into public.studio_idea_mode_audit(idea_id,idea_record_id,profile_id,actor_record_id,previous_mode,next_mode,previous_revision,new_revision)
    values(v.id,p_idea,v_profile,p_actor,v.production_mode,p_mode,p_revision,v_next) returning id into v_audit;
  return jsonb_build_object('idea_id',p_idea,'profile_id',p_profile,'production_mode',p_mode,'revision',v_next,'audit_id',v_audit);
end;
$$;
revoke all on function public.studio_transition_idea_mode_3094(text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.studio_transition_idea_mode_3094(text,text,text,text,timestamptz) to service_role;
commit;
