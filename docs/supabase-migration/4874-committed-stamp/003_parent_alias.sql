-- Populate the absent Runner link from the verified, reciprocal typed
-- parent. Never change the owning parent or overwrite conflicting links.
set local lock_timeout='2s';
create or replace function public.studio_promoted_parent_alias_4874()
returns trigger language plpgsql security invoker set search_path='' as $$
declare parent_record text;
begin
 if new.production_job->>'step'='stamp'
    and new.production_job->>'route'='uploaded:photo_sequence'
    and new.output_plan->>'schema_version'='item4.output-plan.1'
    and new.production_job#>>'{selected_photo_identity,production_request_id}'=new.airtable_record_id
    and new.publish_status->>'Active'='true'
    and coalesce(new.publish_status->>'Test_Run_ID','')=''
    and not new.publish_status ?| array['Promoted_Content_Item','Content Items'] then
   select c.airtable_record_id into parent_record
   from public.content_items c join public.idea_candidates i on i.id=new.idea_candidate_id
   where c.id=new.promoted_content_item_id and c.production_request_id=new.id
     and c.content_profile_id=i.content_profile_id and i.production_mode='automatic'
     and i.payload->>'Promoted_Content_Record_ID'=c.airtable_record_id
     and i.payload->'Production Requests'=jsonb_build_array(new.airtable_record_id)
     and c.airtable_record_id ~ '^rec[A-Za-z0-9]{14}$';
   if parent_record is not null and public.studio_quality_committed_fanout_20261213(new.id,new.promoted_content_item_id,new.output_plan) then
     new.publish_status:=jsonb_set(new.publish_status,'{Promoted_Content_Item}',jsonb_build_array(parent_record));
   end if;
 end if;
 return new;
end $$;
revoke all on function public.studio_promoted_parent_alias_4874() from public,anon,authenticated;
create trigger studio_promoted_parent_alias_4874 before update of request_status,promoted_content_item_id on public.production_requests
for each row when (new.request_status='Promoted' and new.promoted_content_item_id is not null)
execute function public.studio_promoted_parent_alias_4874();
