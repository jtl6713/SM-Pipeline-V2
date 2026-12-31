-- #5787: Joseph explicitly authorized restoration of automatic routing ONLY for this temporary manual batch.
-- No hold or prepared work is released automatically; no provider/publishing operations.
create or replace function public.studio_temporary_manual_batch_candidates_5787()
returns table(idea_id text,profile_id text,request_id text,idea_revision timestamptz,request_revision timestamptz,mode text)
language sql stable set search_path=public,pg_temp as $$
  select i.airtable_record_id,c.airtable_record_id,p.airtable_record_id,i.updated_at,p.updated_at,i.production_mode
  from (values
    ('reciDQbcYlZUFAxxm','recT2rbKX3MF7cVFU'),
    ('recLjsC6kLq8Jk77t','recT2rbKX3MF7cVFU'),
    ('rec5xQQCzJiaePX15','recF7UAn0LkMZZrWZ'),
    ('recuVOaDbFeibcz1I','recF7UAn0LkMZZrWZ'),
    ('recOGGfluW7wh6pF5','recF7UAn0LkMZZrWZ'),
    ('recJ4e8q7t0l7bJKs','recF7UAn0LkMZZrWZ'),
    ('recBV8ezC0K5hCcAF','recF7UAn0LkMZZrWZ'),
    ('recCOwBNiXmFdy51O','recpNlNn6U6eq0M9r'),
    ('rec1UUeiVtvo2Dqyw','recpNlNn6U6eq0M9r'),
    ('reczBZ019HBQnMSJ4','recpNlNn6U6eq0M9r'),
    ('rec71iRzHjnDEAUTI','recpNlNn6U6eq0M9r'),
    ('rec0oNtLMVWQekipI','recpNlNn6U6eq0M9r'),
    ('recCoAkZJ334F6UyB','recpNlNn6U6eq0M9r'),
    ('rec2etogmznwk5tDE','recpNlNn6U6eq0M9r'),
    ('recB3lH4RwAB8hk1z','recpNlNn6U6eq0M9r'),
    ('recLuYEO7FHCNcwBD','recpNlNn6U6eq0M9r'),
    ('recYRp7TuGnCwTEuU','recpNlNn6U6eq0M9r'),
    ('recCr0fG5ZGD4AE4i','recT2rbKX3MF7cVFU'),
    ('recZrcWVNLFGNMN9u','recT2rbKX3MF7cVFU'),
    ('recwJzg336ctz42H8','recT2rbKX3MF7cVFU'),
    ('recGA0fzm6iUGKQA5','recT2rbKX3MF7cVFU'),
    ('recEBSV140rQNUyzd','recF7UAn0LkMZZrWZ'),
    ('recCncnJlfNUWE7rt','recF7UAn0LkMZZrWZ'),
    ('rec00cxaE7FHpUZPh','recF7UAn0LkMZZrWZ'),
    ('recOGleTdSZ9qNlWI','recF7UAn0LkMZZrWZ'),
    ('recwaUXTzNEntxXin','recF7UAn0LkMZZrWZ'),
    ('rec8mweTa6sCIjS69','recgtK8Z7eNADNtVy'),
    ('recFnoeJAj8f0Xv5g','recgtK8Z7eNADNtVy'),
    ('recLnEYs1WghbZdlH','recgtK8Z7eNADNtVy'),
    ('recCmd9q9k5f1D3NG','recgtK8Z7eNADNtVy'),
    ('recJMEOsaeyaqdQ2x','recgtK8Z7eNADNtVy')
  ) as roster(idea_record,profile_record)
  join public.idea_candidates i on i.airtable_record_id=roster.idea_record
  join public.content_profiles c on c.id=i.content_profile_id and c.airtable_record_id=roster.profile_record
  join public.production_requests p on p.idea_candidate_id=i.id
  where c.active and c.platform_setup->>'Autonomous_Produce_Enabled'='true'
    and i.production_source='idea' and i.status in ('Generated','Approved')
    and coalesce(i.payload->>'Studio_Hold_At','')='' and coalesce(i.payload->>'Test_Run_ID','')=''
    and coalesce(i.payload->>'Promoted_Content_Record_ID','')=''
    and p.request_status='Draft' and p.master_asset_status='Ready'
    and p.output_plan_status='Needs Plan' and p.promoted_content_item_id is null
    and p.publish_status->>'Active'='true' and coalesce(p.publish_status->>'Test_Run_ID','')=''
    and ((i.production_mode='manual' and i.status='Generated'
          and not exists (select 1 from public.studio_idea_mode_audit a where a.idea_id=i.id and a.next_mode='manual' and a.created_at > '2026-12-31T19:06:00Z'))
      or (i.production_mode='automatic' and i.payload->'Studio_Temporary_Manual_Release_5787'->>'request_id'=p.airtable_record_id))
  order by i.updated_at asc limit 4;
$$;
revoke all on function public.studio_temporary_manual_batch_candidates_5787() from public,anon,authenticated;
grant execute on function public.studio_temporary_manual_batch_candidates_5787() to service_role;

create or replace function public.studio_release_temporary_manual_draft_5787(
  p_idea text,p_request text,p_idea_revision timestamptz,p_request_revision timestamptz,p_actor text
) returns jsonb language plpgsql set search_path=public,pg_temp as $$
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
  if n<2 or n>10 or masters is distinct from ids or p.publish_status->'Studio_Master_Media_Assets' is distinct from ids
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
$$;
revoke all on function public.studio_release_temporary_manual_draft_5787(text,text,timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.studio_release_temporary_manual_draft_5787(text,text,timestamptz,timestamptz,text) to service_role;
