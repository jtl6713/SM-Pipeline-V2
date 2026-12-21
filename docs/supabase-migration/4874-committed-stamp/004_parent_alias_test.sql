begin;
create temp table family as select r.id,r.idea_candidate_id,r.promoted_content_item_id,r.airtable_record_id,r.request_status,jsonb_set(r.production_job,'{step}','"stamp"') production_job,r.output_plan,r.publish_status-'Promoted_Content_Item' publish_status,t.n from public.production_requests r cross join generate_series(1,4) t(n) where r.airtable_record_id='recI6K8qaiHA7e6VU';
create trigger test_alias before update of request_status on family for each row when (new.request_status='Promoted' and new.promoted_content_item_id is not null) execute function public.studio_promoted_parent_alias_4874();
update family set publish_status=publish_status||'{"Promoted_Content_Item":["conflict"]}'::jsonb where n=2;
update family set promoted_content_item_id=gen_random_uuid() where n=3;
update family set request_status=case when n=4 then 'Submitted' else 'Promoted' end;
do $$begin
 if (select array_agg(publish_status#>>'{Promoted_Content_Item,0}' order by n) from family) is distinct from array['recHp4pnepm1X2kfm','conflict',null,null]::text[] then raise exception 'alias regression';end if;
end $$;
select n,publish_status->'Promoted_Content_Item' as parent from family order by 1;
rollback;
