-- #4874 Aggregate only. No job writes, approval changes or media payloads.
create or replace function public.studio_repaired_stamp_4874()
returns setof jsonb language sql stable security invoker set search_path='' as $fn$
select to_jsonb(candidate) from (
select r.airtable_record_id as request_id, r.production_job->>'job_id' as job_id,
 cp.airtable_record_id as profile_id,r.created_at,
 r.production_job#>>'{selected_photo_identity,selection_revision}' as revision,
 array_agg(o.output_number order by o.output_number) as outputs
from public.production_requests r
join public.content_items c on c.id=r.promoted_content_item_id and c.production_request_id=r.id
join public.content_profiles cp on cp.id=c.content_profile_id
join public.idea_candidates i on i.id=r.idea_candidate_id and i.content_profile_id=c.content_profile_id
join public.platform_outputs o on o.content_item_id=c.id
where r.request_status='Promoted' and r.created_at >= timestamptz '2026-12-18 00:33:00+00'
 and r.production_job->>'step'='stamp'
 and r.production_job->>'detail'='Waiting for complete committed platform destination handoff'
 and r.production_job->>'route'='uploaded:photo_sequence'
 and r.production_job->>'error' is null
 and r.production_job->>'updated_at' < to_char(now() at time zone 'utc' - interval '15 minutes','YYYY-MM-DD"T"HH24:MI:SS"Z"')
 and r.production_job->>'updated_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'
 and r.production_job#>>'{selected_photo_identity,production_request_id}'=r.airtable_record_id
 and r.production_job#>'{selected_photo_identity,selected_ids}'=i.payload->'Verified_Library_Asset_IDs'
 and i.status='Promoted' and i.production_mode='automatic' and i.production_source='idea'
 and i.payload->'Production Requests'=jsonb_build_array(r.airtable_record_id)
 and i.payload->>'Promoted_Content_Record_ID'=c.airtable_record_id
 and coalesce(i.payload->>'Studio_Hold_At','')='' and coalesce(i.payload->>'Studio_Production_Mode','automatic')='automatic'
 and coalesce(r.publish_status->>'Do_Not_Produce','false')='false' and coalesce(c.extras->>'Do_Not_Produce','false')='false'
 and r.publish_status->>'Active'='true' and coalesce(r.publish_status->>'Test_Run_ID','')=''
 and r.variant_status='Ready' and r.output_plan_status='Ready' and r.master_asset_status='Ready'
 and public.studio_quality_committed_fanout_20261213(r.id,c.id,r.output_plan)
group by r.id,c.id,cp.id
having count(*)=6 and count(distinct o.output_number)=6
 and to_char(max(o.created_at) at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"') > (r.production_job->>'updated_at')
 and max(o.created_at)<now()-interval '5 minutes'
 and bool_and((o.output_status='In Production' and o.publish_status='Not Ready'
 and o.review_status='Pending Review' and o.auto_publish_enabled is false
 and o.do_not_publish is false and coalesce(o.publish_hold_reason,'')=''
 and coalesce(o.error_messages->>'Publish_Hold_Reason','')=''
 and o.production_approved_at=public.pipeline_production_approved_stamp(r.publish_status->>'Submitted_At')
 and o.render_status is not distinct from (case when o.studio_output_type='Story' then 'Ready for Render' end)
 and o.remotion_job_id is null and o.remotion_props is null and o.final_file_url is null
 and o.studio_preview_url is null and o.publish_asset_url is null and o.platform_post_url is null
 and o.published_at is null and o.scheduled_post_date is null and o.studio_scheduled_at is null
 and o.youtube_scheduled_publish_at is null and o.publish_retry_eligible is not true
 and coalesce(o.test_run_id,'')='' and not o.error_messages ?| array['Studio_Selected_Photo_Render_Claim','Studio_Hold_Reason','Publish_Started_At','Platform_Post_ID','Review_Decision_At','Studio_Publish_Dispatch_At']
 and o.selected_clip_count=jsonb_array_length(o.render_clip_list) and o.selected_clip_count>0
 and o.selected_assets->>'production_request_record_id'=r.airtable_record_id) is true)
order by r.created_at,r.id limit 4
) candidate
$fn$;
revoke all on function public.studio_repaired_stamp_4874() from public,anon,authenticated;
grant execute on function public.studio_repaired_stamp_4874() to service_role;
notify pgrst, 'reload schema';
