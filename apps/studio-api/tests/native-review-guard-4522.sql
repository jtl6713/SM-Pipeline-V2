-- Run against a disposable DB after applying 20261212_native_review_guard_4522.sql.
begin;
do $test$
declare clips jsonb := jsonb_build_array(
  jsonb_build_object('order',1,'media_asset_record_id','rec00000000000001','google_drive_file_id','drive_file_00000001','url','https://media.chicagoshining.com/studio/previews/one.jpg'),
  jsonb_build_object('order',2,'media_asset_record_id','rec00000000000002','google_drive_file_id','drive_file_00000002','url','https://media.chicagoshining.com/studio/previews/two.jpg'));
  sel jsonb;
begin
  sel:=jsonb_build_object('aspect_ratio','4:5','selected_clips',clips);
  if not public.sm_native_review_manifest_valid_4522(sel,clips,2,'4:5',10) then raise exception 'valid exact manifest rejected'; end if;
  if public.sm_native_review_manifest_valid_4522(null,clips,2,'4:5',10)
    or public.sm_native_review_manifest_valid_4522(sel,null,2,'4:5',10)
    or public.sm_native_review_manifest_valid_4522(sel,clips,3,'4:5',10)
    or public.sm_native_review_manifest_valid_4522(sel,clips,2,'9:16',34)
    or public.sm_native_review_manifest_valid_4522(sel,jsonb_build_array(clips->1,clips->0),2,'4:5',10)
    or public.sm_native_review_manifest_valid_4522(sel,jsonb_build_array(clips->0,clips->0),2,'4:5',10)
    then raise exception 'invalid exact manifest accepted'; end if;
end $test$;

-- Exercise the same trigger function against an isolated table with no live rows.
create temporary table native_review_4522_fixture (like public.platform_outputs including defaults);
create trigger fixture_guard after insert or update on native_review_4522_fixture
for each row execute function public.sm_guard_native_review_4522();
do $test$
begin
  begin
    insert into native_review_4522_fixture (platform,platform_output_type,output_status,render_status,production_request_output_text,selected_clip_count,auto_publish_enabled,publish_status,do_not_publish)
      values ('Instagram','Instagram Carousel','Ready for Review','Native Photo Route','["rec00000000000099"]',4,false,'Not Ready',false);
    raise exception 'missing manifest was accepted';
  exception when check_violation then
    if sqlerrm not like '4522 native review rejected:%' then raise; end if;
  end;
  -- Staging an incomplete candidate is legal and does not grant approval.
  insert into native_review_4522_fixture (platform,platform_output_type,output_status,render_status,production_request_output_text,selected_clip_count,auto_publish_enabled,publish_status,do_not_publish)
    values ('Instagram','Instagram Carousel','In Production','Native Photo Route','["rec00000000000099"]',4,false,'Not Ready',false);
end $test$;
-- Valid TikTok technical preparation succeeds without publishing, while sparse
-- follow-up writes and inconsistent native metadata are refused transactionally.
do $test$
declare clips jsonb:=jsonb_build_array(jsonb_build_object('order',1,'media_asset_record_id','rec00000000000001','google_drive_file_id','drive_file_00000001','url','https://media.chicagoshining.com/studio/previews/one.jpg'));
  oid uuid;
begin
  insert into native_review_4522_fixture (airtable_record_id,output_number,platform,platform_output_type,output_status,render_status,review_status,production_request_output_text,selected_assets,render_clip_list,selected_clip_count,image_count,image_output_selected,asset_aspect_family,tiktok_draft_type,auto_publish_enabled,publish_status,error_messages)
    values ('rec00000000000001',1,'TikTok','TikTok Slideshow','Ready for Review','Native Photo Route','Review Sent','["rec00000000000099"]',
      jsonb_build_object('authority','studio_owner_uploaded_exact_source','aspect_ratio','9:16','selected_clips',clips),
      clips,1,1,true,'9:16','Single Photo',false,'Not Ready','{"Image_Publish_Mode":"TikTok Draft"}')
    returning id into oid;
  begin
    update native_review_4522_fixture set selected_assets=null where id=oid;
    raise exception 'sparse manifest loss accepted';
  exception when check_violation then
    if sqlerrm not like '4522 native review rejected:%' then raise; end if;
  end;
  if not exists (select 1 from native_review_4522_fixture where id=oid and selected_assets is not null and auto_publish_enabled=false) then
    raise exception 'failed write did not roll back'; end if;
end $test$;

-- Canonical Meta transition requires exact matching final linked slide evidence.
do $test$
declare clips jsonb; sel jsonb; marker jsonb; oid uuid; c jsonb; idx integer;
begin
  clips:=jsonb_build_array(
    jsonb_build_object('order',1,'media_asset_record_id','rec00000000000001','google_drive_file_id','drive_file_00000001','url','https://media.chicagoshining.com/studio/previews/one.jpg','sha256',repeat('1',64)),
    jsonb_build_object('order',2,'media_asset_record_id','rec00000000000002','google_drive_file_id','drive_file_00000002','url','https://media.chicagoshining.com/studio/previews/two.jpg','sha256',repeat('2',64)));
  marker:=jsonb_build_object('complete',true,'human_approval_required',true,'provider_writes',0,'slide_count',2,'package_sha256',repeat('a',64));
  sel:=jsonb_build_object('authority','studio_owner_uploaded_exact_source','aspect_ratio','4:5','selected_clips',clips,'SM_Studio_Native_Gallery_2873',marker);
  insert into native_review_4522_fixture (airtable_record_id,output_number,platform,platform_output_type,output_status,render_status,review_status,selected_assets,render_clip_list,selected_clip_count,image_count,image_output_selected,asset_aspect_family,auto_publish_enabled,publish_status,thumbnail_url,studio_preview_url,error_messages)
    values ('rec00000000000008',8,'Facebook','Facebook Photo Set','In Production','Native Photo Route','Pending Review',sel,clips,2,2,true,'4:5',false,'Not Ready',clips->0->>'url',clips->0->>'url',jsonb_build_object('SM_Studio_Native_Gallery_2873',marker)) returning id into oid;
  begin
    update native_review_4522_fixture set output_status='Ready for Review',review_status='Review Sent' where id=oid;
    raise exception 'missing linked gallery was accepted';
  exception when check_violation then
    if sqlerrm not like '4522 native review rejected:%' then raise; end if;
  end;
  for idx in 1..2 loop
    c:=clips->(idx-1);
    insert into public.carousel_slides (current_order,fields) values (idx,jsonb_build_object(
      'Platform Output',jsonb_build_array('rec00000000000008'),'PO_Output_ID',jsonb_build_array(8),
      'Slide Number',idx,'Final Image URL',c->>'url','Asset_4x5_Public_URL',c->>'url','Asset_4x5_Public_Status','Ready',
      'Asset_Family_Key',c->>'media_asset_record_id','Google Drive File ID',c->>'google_drive_file_id','Is Cover',idx=1,
      'SM_Studio_Native_Gallery_2873',jsonb_build_object('package_sha256',repeat('a',64),'sha256',c->>'sha256','owned_media_verified',true),
      'Approved For Final',false,'Shared_Asset_Approved',false,'Review Status','Review Sent'));
  end loop;
  update native_review_4522_fixture set output_status='Ready for Review',review_status='Review Sent' where id=oid;
  if not exists (select 1 from native_review_4522_fixture where id=oid and output_status='Ready for Review' and auto_publish_enabled=false) then
    raise exception 'verified package did not reach review'; end if;
  begin
    update native_review_4522_fixture set render_clip_list=jsonb_build_array(clips->1,clips->0) where id=oid;
    raise exception 'reordered render accepted';
  exception when check_violation then
    if sqlerrm not like '4522 native review rejected:%' then raise; end if;
  end;
end $test$;
rollback;
