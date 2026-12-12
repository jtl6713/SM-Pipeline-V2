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
rollback;
