-- #5787: narrowly scoped owner-authorized 12-photo restoration.
-- Existing function signature, security-invoker status, grants, and all other guards remain unchanged.
DO $guard$
BEGIN
 IF md5(pg_get_functiondef('public.studio_release_temporary_manual_draft_5787(text,text,timestamptz,timestamptz,text)'::regprocedure)) <> '8a6952973937fdb0c6e34121ebb70ed2' THEN
  RAISE EXCEPTION 'Restoration function changed; inspect the deployed definition before applying';
 END IF;
END;
$guard$;
-- #5787: Joe explicitly authorized all 12 Museum originals on 2026-12-31.
-- Preserve every other cohort cap, identity, rights, revision, and hold gate.
CREATE OR REPLACE FUNCTION public.studio_release_temporary_manual_draft_5787(p_idea text, p_request text, p_idea_revision timestamp with time zone, p_request_revision timestamp with time zone, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  i public.idea_candidates%rowtype; p public.production_requests%rowtype;
  c public.content_profiles%rowtype; ids jsonb; masters jsonb; n integer; matched integer;
  distinct_sources integer; stamp timestamptz; audit_id uuid; receipt jsonb;
begin
  -- The existing worker's Idea lease is required by the only caller. This
  -- transaction additionally locks both canonical rows and rechecks revisions.
  if p_actor is distinct from 'recaKAksAFrEv21RO' or not exists(select 1 from public.studio_users u where u.airtable_record_id=p_actor and u.active and u.user_status='Active' and lower(u.email)='joseph.t.logan@gmail.com') then
    raise exception 'Owner authorization not verified';
  end if;
  select * into strict i from public.idea_candidates where airtable_record_id=p_idea for update;
  select * into strict p from public.production_requests where airtable_record_id=p_request and idea_candidate_id=i.id for update;
  select * into strict c from public.content_profiles where id=i.content_profile_id;
  if not exists(select 1 from public.studio_temporary_manual_batch_candidates_5787() x where x.idea_id=p_idea and x.request_id=p_request and x.mode='manual')
    or i.updated_at is distinct from p_idea_revision or p.updated_at is distinct from p_request_revision
    or i.production_mode is distinct from 'manual' or i.production_source is distinct from 'idea' or i.status is distinct from 'Generated'
    or i.payload->>'Candidate_Status' is distinct from 'Generated' or coalesce(i.payload->>'Studio_Hold_At','')<>''
    or coalesce(i.payload->>'Test_Run_ID','')<>'' or coalesce(i.payload->>'Promoted_Content_Record_ID','')<>''
    or coalesce(i.payload->'Content Items','[]'::jsonb) not in ('[]'::jsonb,'null'::jsonb)
    or i.payload->'Production Requests' is distinct from jsonb_build_array(p_request)
    or i.payload->'Content_Profile' is distinct from jsonb_build_array(c.airtable_record_id)
    or i.payload->>'Studio_Photo_Wait_Status' is distinct from 'Not Needed'
    or i.payload->>'Production_Content_Type' is distinct from 'Vertical Short Video'
    or coalesce(i.payload->'Studio_Selected_VO_Pending','null'::jsonb)<>'null'::jsonb or coalesce(i.payload->'Studio_Selected_VO_Receipt','null'::jsonb)<>'null'::jsonb
    or p.request_status is distinct from 'Draft' or p.master_asset_status is distinct from 'Ready' or p.output_plan_status is distinct from 'Needs Plan'
    or coalesce(p.variant_status,'None')<>'None' or p.promoted_content_item_id is not null
    or p.production_job is distinct from '{}'::jsonb or coalesce(p.output_plan,'{}'::jsonb) not in ('{}'::jsonb,'[]'::jsonb)
    or coalesce(p.variant_manifest,'{}'::jsonb) not in ('{}'::jsonb,'[]'::jsonb)
    or p.publish_status->>'Active' is distinct from 'true' or coalesce(p.publish_status->>'Test_Run_ID','')<>''
    or coalesce(p.publish_status->>'Submitted_At','')<>''
    or p.publish_status->'Idea_Candidate' is distinct from jsonb_build_array(p_idea)
    or p.publish_status->>'Master_Content_Type' is distinct from 'Vertical Short Video'
    or p.publish_status->'Target_Platforms' is distinct from i.payload->'Production_Target_Platforms'
    or p.publish_status->'Target_Platforms' is distinct from '["Instagram","Facebook","TikTok","YouTube"]'::jsonb
    or p.publish_status->>'Voiceover_Mode' is distinct from 'Yes'
    or coalesce(p.production_notes,'') !~ '(^|\n)ez-photo-wait=off(\n|$)'
    or coalesce(p.production_notes,'') ~* 'origin=|\[factory-revision|\[selected-vo|\[automatic-ez-|\[story-first|\[vibe-cut'
    or exists(select 1 from public.production_requests s where s.idea_candidate_id=i.id and s.id<>p.id)
    or exists(select 1 from public.content_items t where t.production_request_id=p.id)
    or exists(select 1 from public.production_request_outputs t where t.production_request_id=p.id)
  then raise exception 'Draft, owner, hold, destination, or revision gate changed'; end if;
  ids:=i.payload->'Studio_Matched_Media_Assets';
  if jsonb_typeof(ids) is distinct from 'array' or jsonb_typeof(p.master_assets) is distinct from 'array' then raise exception 'Media identity missing';end if;
  n:=jsonb_array_length(ids);
  select jsonb_agg(x->>'media_asset_record_id' order by ord) into masters from jsonb_array_elements(p.master_assets) with ordinality a(x,ord);
  if n<2 or n>(case when p_idea='recCr0fG5ZGD4AE4i' and p_request='recDncb4VYJJAvuEr' and i.payload->>'Production_Carousel_Slide_Count_Max'='12' then 12 else 10 end) or masters is distinct from ids or p.publish_status->'Studio_Master_Media_Assets' is distinct from ids
    or p.publish_status->>'Studio_Master_Asset_Count' is distinct from n::text
    or i.payload->>'Production_Carousel_Slide_Count_Mode' is distinct from 'Target range'
    or n<coalesce(nullif(i.payload->>'Production_Carousel_Slide_Count_Min','')::integer,999)
    or n>coalesce(nullif(i.payload->>'Production_Carousel_Slide_Count_Max','')::integer,0)
  then raise exception 'Exact selected media or count changed'; end if;
  select count(*),count(distinct m.google_drive_file_id) into matched,distinct_sources
  from jsonb_array_elements(p.master_assets) a(x)
  join public.media_assets m on m.airtable_record_id=x->>'media_asset_record_id'
  where m.active and not m.do_not_use and m.asset_status='Available' and m.media_class='Image'
    and m.asset_role='Raw Photo' and m.metadata->>'content_profile_airtable_id'=c.airtable_record_id
    and lower(m.metadata->>'rights_status') in ('owned','licensed','public domain','cleared')
    and m.metadata->>'classification_status'='Classified' and m.metadata->>'raw_source_eligibility'='Eligible'
    and m.metadata->>'drive_access_status'='Public' and x->>'authoritative_storage'='google_drive'
    and x->>'google_drive_file_id'=m.google_drive_file_id and coalesce(m.google_drive_file_id,'')<>'';
  if matched<>n or distinct_sources<>n then raise exception 'Exact original ownership or source qualification failed';end if;
  stamp:=greatest(clock_timestamp(),i.updated_at+interval '1 microsecond');
  insert into public.studio_idea_mode_audit(idea_id,idea_record_id,profile_id,actor_record_id,previous_mode,next_mode,previous_revision,new_revision)
    values(i.id,p_idea,c.id,p_actor,'manual','automatic',i.updated_at,stamp) returning id into audit_id;
  receipt:=jsonb_build_object('schema','studio.temporary-manual-release.1','idea_id',p_idea,'profile_id',c.airtable_record_id,'request_id',p_request,'owner_record_id',p_actor,'audit_id',audit_id,'selected_ids',ids,'released_at',stamp,'authorization','owner_confirmed_temporary_batch_20261231');
  update public.production_requests set production_notes=concat_ws(E'\n',production_notes,'origin=prepare-to-review'),
    updated_at=greatest(clock_timestamp(),p.updated_at+interval '1 microsecond') where id=p.id and updated_at=p_request_revision;
  if not found then raise exception 'Request changed';end if;
  -- This is idea-level authorization for automated Production, NOT Factory approval.
  update public.idea_candidates set production_mode='automatic',status='Approved',
    payload=payload||jsonb_build_object('Candidate_Status','Approved','Approved_At',stamp,'Studio_Temporary_Manual_Release_5787',receipt),
    updated_at=stamp where id=i.id and updated_at=p_idea_revision;
  if not found then raise exception 'Idea changed';end if;
  return receipt;
end;
$function$
;
