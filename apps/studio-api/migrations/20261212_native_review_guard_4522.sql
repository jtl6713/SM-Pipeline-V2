-- #4522: last-line canonical invariant for ordinary Studio native photo review.
-- Deploy only after compatible Runner and Worker are verified. Does not change
-- existing rows, grant approval, release holds, reserve schedules or call providers.
create or replace function public.sm_native_review_manifest_valid_4522(
  selected jsonb, rendered jsonb, expected integer, ratio text, maximum integer
) returns boolean
language plpgsql immutable set search_path = pg_catalog as $$
declare a jsonb; b jsonb; ids text[] := '{}'; drives text[] := '{}'; urls text[] := '{}';
  aid text; did text; uri text; i integer;
begin
  if expected is null or expected < 1 or expected > maximum
    or jsonb_typeof(selected->'selected_clips') is distinct from 'array'
    or jsonb_typeof(rendered) is distinct from 'array'
    or selected->>'aspect_ratio' is distinct from ratio then return false; end if;
  if jsonb_array_length(selected->'selected_clips') <> expected
    or jsonb_array_length(rendered) <> expected then return false; end if;
  for i in 0..expected-1 loop
    a := selected->'selected_clips'->i; b := rendered->i;
    aid := coalesce(nullif(a->>'media_asset_record_id',''),a->>'mediaAssetRecordId');
    did := coalesce(nullif(a->>'google_drive_file_id',''),a->>'googleDriveFileId');
    uri := coalesce(nullif(a->>'url',''),a->>'src');
    if a->>'order' is distinct from (i+1)::text or b->>'order' is distinct from (i+1)::text
      or aid is null or aid !~ '^rec[A-Za-z0-9]{14}$'
      or did is null or did !~ '^[A-Za-z0-9_-]{15,}$'
      or uri is null or uri !~* '^https://media[.]chicagoshining[.]com/studio/previews/[A-Za-z0-9_./-]+[.]jpe?g$'
      or position('..' in uri)>0
      or aid is distinct from coalesce(nullif(b->>'media_asset_record_id',''),b->>'mediaAssetRecordId')
      or did is distinct from coalesce(nullif(b->>'google_drive_file_id',''),b->>'googleDriveFileId')
      or uri is distinct from coalesce(nullif(b->>'url',''),b->>'src')
      or aid=any(ids) or did=any(drives) or uri=any(urls) then return false; end if;
    ids:=array_append(ids,aid); drives:=array_append(drives,did); urls:=array_append(urls,uri);
  end loop;
  return true;
end $$;

create or replace function public.sm_guard_native_review_4522() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
declare authority text; meta boolean; tt boolean; marker jsonb; s record; c jsonb; n integer; seen integer:=0;
begin
  -- Scope the invariant to ordinary, non-test Studio outputs at the review
  -- boundary. Independent held/creative/provider recovery lanes remain held.
  if new.output_status is distinct from 'Ready for Review' or new.test_run_id is not null
     or new.do_not_publish is true then return new; end if;
  authority := coalesce(new.selected_assets->>'authority','');
  if authority <> 'studio_owner_uploaded_exact_source' and not
      (authority='' and (coalesce(new.production_request_output_text,'') not in ('','[]','null')
       or new.error_messages ? 'Production_Request_Output')) then return new; end if;
  meta := (new.platform='Instagram' and new.platform_output_type='Instagram Carousel')
       or (new.platform='Facebook' and new.platform_output_type='Facebook Photo Set');
  tt := new.platform='TikTok' and new.platform_output_type='TikTok Slideshow';
  if not coalesce(meta or tt,false) then return new; end if;
  if tg_op='UPDATE' then
    -- Do not brick unrelated updates to historical rows. New review transitions
    -- and any changed package, hold, or publication readiness are checked.
    if old.output_status is not distinct from new.output_status
      and old.render_status is not distinct from new.render_status
      and old.selected_assets is not distinct from new.selected_assets
      and old.render_clip_list is not distinct from new.render_clip_list
      and old.selected_clip_count is not distinct from new.selected_clip_count
      and old.do_not_publish is not distinct from new.do_not_publish
      and old.auto_publish_enabled is not distinct from new.auto_publish_enabled
      and old.publish_retry_eligible is not distinct from new.publish_retry_eligible
      and old.image_count is not distinct from new.image_count
      and old.image_output_selected is not distinct from new.image_output_selected
      and old.asset_aspect_family is not distinct from new.asset_aspect_family
      and old.tiktok_draft_type is not distinct from new.tiktok_draft_type
      and old.platform is not distinct from new.platform
      and old.platform_output_type is not distinct from new.platform_output_type
      and old.production_request_output_text is not distinct from new.production_request_output_text
      and old.error_messages->'SM_Studio_Native_Gallery_2873' is not distinct from new.error_messages->'SM_Studio_Native_Gallery_2873'
      and old.error_messages->'Image_Publish_Mode' is not distinct from new.error_messages->'Image_Publish_Mode'
      and old.publish_status is not distinct from new.publish_status
      and old.studio_preview_url is not distinct from new.studio_preview_url
      and old.thumbnail_url is not distinct from new.thumbnail_url then return new; end if;
  end if;
  n:=new.selected_clip_count;
  if new.render_status is distinct from 'Native Photo Route'
    or new.auto_publish_enabled is distinct from false or new.publish_retry_eligible is true
    or new.publish_status is distinct from 'Not Ready'
    or not public.sm_native_review_manifest_valid_4522(new.selected_assets,new.render_clip_list,n,
       case when tt then '9:16' else '4:5' end,case when tt then 34 else 10 end)
    or new.image_output_selected is distinct from true or new.image_count is distinct from n
    or new.asset_aspect_family is distinct from (case when tt then '9:16' else '4:5' end)
    then raise exception using errcode='23514',message='4522 native review rejected: incomplete ordered manifest or unapproved technical state'; end if;
  if tt then
    if new.tiktok_draft_type is distinct from (case when n=1 then 'Single Photo' else 'Photo Carousel' end)
      or new.error_messages->>'Image_Publish_Mode' is distinct from 'TikTok Draft'
      then raise exception using errcode='23514',message='4522 native review rejected: TikTok draft fields incomplete'; end if;
    return new;
  end if;
  marker:=new.selected_assets->'SM_Studio_Native_Gallery_2873';
  if n<2 or marker is null or marker->>'complete' is distinct from 'true'
    or marker->>'human_approval_required' is distinct from 'true'
    or marker->>'provider_writes' is distinct from '0'
    or marker->>'slide_count' is distinct from n::text
    or coalesce(marker->>'package_sha256','') !~ '^[a-f0-9]{64}$'
    or marker is distinct from new.error_messages->'SM_Studio_Native_Gallery_2873'
    or new.thumbnail_url is distinct from new.selected_assets->'selected_clips'->0->>'url'
    or new.studio_preview_url is distinct from new.selected_assets->'selected_clips'->0->>'url'
    then raise exception using errcode='23514',message='4522 native review rejected: verified gallery marker or cover missing'; end if;
  for s in select current_order,fields from public.carousel_slides
    where deleted_from_carousel=false and fields->'PO_Output_ID' @> jsonb_build_array(new.output_number)
    order by current_order loop
    seen:=seen+1; c:=new.selected_assets->'selected_clips'->(seen-1);
    if seen>n or s.current_order is distinct from seen or s.fields->>'Slide Number' is distinct from seen::text
      or s.fields->'Platform Output' is distinct from jsonb_build_array(new.airtable_record_id)
      or s.fields->'PO_Output_ID' is distinct from jsonb_build_array(new.output_number)
      or s.fields->>'Final Image URL' is distinct from c->>'url'
      or s.fields->>'Asset_4x5_Public_URL' is distinct from c->>'url'
      or s.fields->>'Asset_4x5_Public_Status' is distinct from 'Ready'
      or s.fields->>'Asset_Family_Key' is distinct from c->>'media_asset_record_id'
      or s.fields->>'Google Drive File ID' is distinct from c->>'google_drive_file_id'
      or s.fields->>'Is Cover' is distinct from (seen=1)::text
      or s.fields->'SM_Studio_Native_Gallery_2873'->>'package_sha256' is distinct from marker->>'package_sha256'
      or s.fields->'SM_Studio_Native_Gallery_2873'->>'sha256' is distinct from c->>'sha256'
      or s.fields->'SM_Studio_Native_Gallery_2873'->>'owned_media_verified' is distinct from 'true'
      then raise exception using errcode='23514',message='4522 native review rejected: exact linked gallery evidence incomplete'; end if;
  end loop;
  if seen<>n then raise exception using errcode='23514',message='4522 native review rejected: missing linked gallery slides'; end if;
  return new;
end $$;

-- AFTER observes the final canonical values after all BEFORE writers.
drop trigger if exists zz_guard_native_review_4522 on public.platform_outputs;
create trigger zz_guard_native_review_4522 after insert or update on public.platform_outputs
for each row execute function public.sm_guard_native_review_4522();
