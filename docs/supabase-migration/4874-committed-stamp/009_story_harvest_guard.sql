set local lock_timeout='2s';
create function public.guard_4874_story_harvest() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.publish_status is distinct from 'Not Ready' or new.auto_publish_enabled is distinct from false or new.publish_retry_eligible is true or new.youtube_stage is not null or new.scheduled_post_date is not null or new.studio_scheduled_at is not null or new.youtube_scheduled_publish_at is not null or new.published_at is not null or new.platform_post_url is not null or new.review_status is not null or new.platform_publish_response is not null or new.error_messages ?| array['YouTube_Upload_Job_ID','Studio_Publish_Dispatch_At','Publish_Started_At'] then
 raise exception '4874 pending Story review: publication blocked';
 end if;
 if new.output_status is distinct from 'In Production' or new.render_status is distinct from 'Rendering' then
 new.do_not_publish:=true;
 new.publish_hold_reason:='Require human review before publishing following premature YouTube staging.';
 new.publish_hold_source:='pipeline';
 new.publish_hold_actor:='production-reconciliation-4874';
 end if;
 return new;
end $$;
revoke all on function public.guard_4874_story_harvest() from public,anon,authenticated;
create trigger guard_4874_story_harvest before update on public.platform_outputs for each row when (old.output_number=13619 and old.airtable_record_id='rec89d171e6eb714e' and old.output_status='In Production') execute function public.guard_4874_story_harvest();
