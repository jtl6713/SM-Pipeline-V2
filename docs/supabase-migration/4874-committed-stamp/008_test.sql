begin;
create temp table sample as select * from public.platform_outputs where false;
create trigger guard before update of publish_status,youtube_stage on sample for each row when (new.youtube_stage='YT1' and new.output_status in ('In Production','Ready for Review') and new.publish_status='Ready to Publish') execute function public.studio_prevent_premature_yt1_4874();
insert into sample (output_number,content_number,platform,output_status,review_status,do_not_publish,auto_publish_enabled,publish_status,error_messages,production_approved_at)
select n,2612,case when n=5 then 'YouTube' else 'Instagram' end,case when n>=5 then 'Ready for Review' else 'In Production' end,case when n=4 then null when n=3 then 'Approved' else 'Pending Review' end,false,false,'Not Ready',case when n=2 then '{"YouTube_Upload_Job_ID":"existing"}'::jsonb else '{}'::jsonb end,now() from generate_series(1,6)n;
update sample set final_file_url='fixture',render_status='Rendered' where output_number>=5;
update sample set publish_status='Ready to Publish',publish_retry_eligible=true,youtube_stage='YT1',error_messages=error_messages||'{"YouTube_Package_Status":"Ready","YouTube_Upload_Status":"Not Started"}'::jsonb where output_number in(1,2,3,4,5,6) and content_number=2612 and publish_status='Not Ready';
do $$begin
if (select array_agg(publish_status order by output_number) from sample) is distinct from array['Not Ready','Ready to Publish','Ready to Publish','Not Ready','Not Ready','Not Ready']::text[] then raise exception 'guard regression';end if;
end $$;
select output_number,publish_status from sample order by 1;
rollback;
