-- #4874 Do not let an initial YouTube retry overwrite an untouched
-- pre-review production seed. Preserve genuine remote attempts, approvals,
-- held work, upload receipts, scheduling, and unrelated updates.
create or replace function public.studio_prevent_premature_yt1_4874()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.output_status='In Production' and new.output_status='In Production'
 and new.review_status='Pending Review' and old.review_status='Pending Review'
 and old.publish_status='Not Ready' and new.publish_status='Ready to Publish'
 and new.youtube_stage='YT1' and new.publish_retry_eligible is true
 and old.youtube_stage is null and old.publish_retry_eligible is not true
 and new.error_messages->>'YouTube_Upload_Status'='Not Started'
 and new.error_messages->>'YouTube_Package_Status'='Ready'
 and old.do_not_publish is false and new.do_not_publish is false
 and new.auto_publish_enabled is false and new.production_approved_at is not null
 and coalesce(new.render_status,'') in ('','Ready for Render','Waiting in Render Queue')
 and new.remotion_job_id is null and new.final_file_url is null and new.publish_asset_url is null
 and new.studio_preview_url is null and new.published_at is null and new.platform_post_url is null
 and new.platform_publish_response is null and new.publish_next_retry_at is null
 and new.scheduled_post_date is null and new.studio_scheduled_at is null and new.youtube_scheduled_publish_at is null
 and not old.error_messages ?| array['YouTube_Package_Status','YouTube_Upload_Status','YouTube_Upload_Job_ID','Publish_Started_At','Platform_Post_ID','Studio_Publish_Dispatch_At']
 and not new.error_messages ?| array['YouTube_Upload_Job_ID','Publish_Started_At','Platform_Post_ID','Studio_Publish_Dispatch_At']
 then
   new.publish_status:=old.publish_status;
   new.publish_retry_eligible:=old.publish_retry_eligible;
   new.youtube_stage:=old.youtube_stage;
   new.error_messages:=new.error_messages-'YouTube_Upload_Status'-'YouTube_Package_Status';
 end if;
 return new;
end $$;
revoke all on function public.studio_prevent_premature_yt1_4874() from public,anon,authenticated;
create trigger studio_prevent_premature_yt1_4874 before update of publish_status,youtube_stage on public.platform_outputs
for each row when (new.youtube_stage='YT1' and new.output_status='In Production' and new.publish_status='Ready to Publish')
execute function public.studio_prevent_premature_yt1_4874();
