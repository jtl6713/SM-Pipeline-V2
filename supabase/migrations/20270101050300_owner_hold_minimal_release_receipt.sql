-- Preserve equivalent compatibility normalization and project only the release receipt.
create or replace function studio_idea_hold_guard.enforce() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if tg_op='TRUNCATE' then
    if exists(select 1 from public.idea_candidates i where studio_idea_hold_guard.is_held(i.status,i.payload)) then
      raise exception using errcode='42501',message='Lifecycle holds require explicit authenticated owner release';
    end if;
    return null;
  end if;
  if not studio_idea_hold_guard.is_held(old.status,old.payload) then
    if tg_op='DELETE' then return old; end if; return new;
  end if;
  if tg_op='DELETE' then
    raise exception using errcode='42501',message='Held Ideas cannot be deleted; explicit owner release required';
  end if;
  if old.id is distinct from new.id or old.airtable_record_id is distinct from new.airtable_record_id
     or old.content_profile_id is distinct from new.content_profile_id
     or old.production_mode is distinct from new.production_mode
     or old.production_source is distinct from new.production_source
     or coalesce(old.payload->>'Studio_Production_Mode',old.production_mode) is distinct from coalesce(new.payload->>'Studio_Production_Mode',new.production_mode)
     or coalesce(old.payload->>'Studio_Production_Source',old.production_source) is distinct from coalesce(new.payload->>'Studio_Production_Source',new.production_source)
     or nullif(old.payload->>'Promoted_Content_Record_ID','') is distinct from nullif(new.payload->>'Promoted_Content_Record_ID','')
     or coalesce(nullif(old.payload->'Content Items','null'::jsonb),'[]'::jsonb) is distinct from coalesce(nullif(new.payload->'Content Items','null'::jsonb),'[]'::jsonb)
     then raise exception using errcode='42501',message='Held Idea identity, mode and promotion are protected'; end if;
  if old.status is distinct from new.status
     or old.payload->'Candidate_Status' is distinct from new.payload->'Candidate_Status'
     or old.payload->'Studio_Hold_At' is distinct from new.payload->'Studio_Hold_At'
     or old.payload->'Studio_Hold_By' is distinct from new.payload->'Studio_Hold_By'
     or old.payload->'Studio_PreHold_Status' is distinct from new.payload->'Studio_PreHold_Status' then
    delete from studio_idea_hold_guard.release_permits p where p.idea_id=old.id and p.tx=txid_current()
       and p.before_revision=old.updated_at and p.before_hold=old.payload->'Studio_Hold_At'
       and p.after_status=new.status and p.after_payload=new.payload;
    if not found then raise exception using errcode='42501',message='Lifecycle holds require explicit authenticated owner release'; end if;
  end if;
  return new;
end $$;

-- Only this RPC can mint a single-use permit. Its signed personal assertion
-- is checked in the DB, not by a Worker boolean or the shared service role.
create or replace function public.studio_release_idea_lifecycle_hold(p_idea_id text,p_expected_revision timestamptz,
  p_expected_hold_at text,p_access_assertion text,p_arming jsonb default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare i public.idea_candidates%rowtype; restored text; replacement jsonb; profile_rec text; owner_email text;
  keys jsonb; marker jsonb; saved_ids jsonb; result jsonb;
begin
  select email into owner_email from studio_idea_hold_guard.owner_identity where singleton;
  if p_access_assertion is null or length(p_access_assertion)>16384 or p_access_assertion !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then
    raise exception using errcode='42501',message='Authenticated Studio owner required';
  end if;
  keys:=studio_idea_hold_guard.issuer_keys();
  if not studio_idea_hold_guard.verify_assertion(p_access_assertion,keys,owner_email,extract(epoch from clock_timestamp())) then
    raise exception using errcode='42501',message='Authenticated Studio owner required';
  end if;
  select * into i from public.idea_candidates where airtable_record_id=p_idea_id for update;
  if not found or i.status is distinct from 'On Hold' or i.updated_at is distinct from p_expected_revision
     or p_expected_hold_at is null or p_expected_hold_at='' or i.payload->>'Studio_Hold_At' is distinct from p_expected_hold_at
     or nullif(i.payload->>'Promoted_Content_Record_ID','') is not null
     or coalesce(i.payload->'Content Items','[]'::jsonb) not in ('[]'::jsonb,'null'::jsonb) then
    raise exception using errcode='PT409',message='Hold or Idea revision changed; reopen Manage';
  end if;
  restored:=case when i.payload->>'Studio_PreHold_Status' in ('Generated','Tune Requested','Rejected')
    then i.payload->>'Studio_PreHold_Status' else 'Generated' end;
  replacement:=i.payload||jsonb_build_object('Candidate_Status',restored,'Studio_PreHold_Status',null,'Studio_Hold_At',null,'Studio_Hold_By',null);
  select airtable_record_id into profile_rec from public.content_profiles where id=i.content_profile_id;
  if p_arming is not null and p_arming<>'null'::jsonb then
    marker:=case jsonb_typeof(i.payload->'Studio_Photo_Match_JSON') when 'string'
      then (i.payload->>'Studio_Photo_Match_JSON')::jsonb else i.payload->'Studio_Photo_Match_JSON' end;
    saved_ids:=i.payload->'Studio_Matched_Media_Assets';
    if restored<>'Generated' or i.production_mode<>'automatic' or i.production_source<>'idea'
       or i.payload->>'Studio_Photo_Wait_Status' is distinct from 'Ready'
       or i.payload->'Studio_Candidate_Manual_Selection' is distinct from 'true'::jsonb
       or marker->>'source' is distinct from 'held_operator_selection' or marker->>'action' is distinct from 'ready'
       or marker->>'hold_at' is distinct from p_expected_hold_at
       or p_arming->>'schema' is distinct from 'studio.idea-arming.1' or p_arming->>'source' is distinct from 'photo_wait_ready'
       or p_arming->>'idea_id' is distinct from p_idea_id or p_arming->>'profile_id' is distinct from profile_rec
       or p_arming->>'request_id' is distinct from marker->>'request_id'
       or p_arming->'selected_ids' is distinct from saved_ids
       or coalesce(p_arming->>'selection_revision','') !~ '^[0-9a-f-]{36}$'
       then raise exception using errcode='PT409',message='Saved image selection changed; reopen Manage'; end if;
    replacement:=replacement||jsonb_build_object('Studio_Idea_Arming_Receipt',p_arming);
  end if;
  insert into studio_idea_hold_guard.release_permits values(i.id,txid_current(),i.updated_at,i.payload->'Studio_Hold_At',restored,replacement);
  update public.idea_candidates set status=restored,payload=replacement,updated_at=clock_timestamp() where id=i.id
    returning jsonb_build_object('airtable_record_id',airtable_record_id,'updated_at',updated_at,
      'status',status,'production_mode',production_mode,'production_source',production_source,
      'hold_at',payload->'Studio_Hold_At','hold_by',payload->'Studio_Hold_By',
      'pre_hold_status',payload->'Studio_PreHold_Status','arming_receipt',case when p_arming is not null then payload->'Studio_Idea_Arming_Receipt' else null end) into result;
  if exists(select 1 from studio_idea_hold_guard.release_permits where idea_id=i.id) then
    raise exception 'Lifecycle release permit not consumed';
  end if;
  insert into studio_idea_hold_guard.release_audit values(i.id,p_expected_hold_at,clock_timestamp(),'recaKAksAFrEv21RO',i.updated_at,restored);
  return result;
end $$;
