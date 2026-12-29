\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create table public.content_profiles(id uuid primary key,airtable_record_id text not null);
create table public.content_items(id uuid primary key,airtable_record_id text not null,content_profile_id uuid not null);
create table public.platform_outputs(
 id uuid primary key,
 airtable_record_id text,
 output_number integer,
 content_item_id uuid,
 content_profile_id uuid,
 content_item_airtable_id text,
 platform text,
 platform_output_type text,
 output_status text,
 publish_status text,
 review_status text,
 render_status text,
 publish_method text,
 auto_publish_enabled boolean,
 publish_retry_eligible boolean,
 do_not_publish boolean,
 test_run_id text,
 publish_hold_reason text,
 publish_hold_set_at timestamptz,
 publish_hold_released_at timestamptz,
 fb_publish_status text,
 scheduled_post_date timestamptz,
 studio_scheduled_at timestamptz,
 youtube_scheduled_publish_at timestamptz,
 published_at timestamptz,
 platform_post_url text,
 publish_next_retry_at timestamptz,
 updated_at timestamptz,
 error_messages jsonb,
 platform_publish_response jsonb,
 asset_set_revision text,
 final_file_url text,
 publish_asset_url text,
 studio_preview_url text,
 platform_publish_response_text text,
 publish_hold_source text,
 publish_hold_release_actor text
);
grant select,update on public.platform_outputs,public.content_items,public.content_profiles to service_role;
\ir ../migrations/20261229_fbs4_terminal_receipt_body_cas_4874.sql
insert into public.content_profiles values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','recABCDEFGHIJKLMN');
insert into public.content_items values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','rec123456789ABCDE','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.platform_outputs(id,airtable_record_id,output_number,content_item_id,content_profile_id,content_item_airtable_id,
 platform,platform_output_type,output_status,publish_status,review_status,render_status,publish_method,auto_publish_enabled,publish_retry_eligible,
 do_not_publish,fb_publish_status,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,publish_next_retry_at,updated_at,error_messages)
values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','rec12345678901234',12886,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','rec123456789ABCDE',
 'Facebook','Facebook Reel','Published','Failed','Approved','Rendered','Automated',true,true,false,'Retry Pending',
 now()-interval '2 hours',now()-interval '2 hours',now()-interval '2 hours'+interval '59 seconds','https://www.facebook.com/reel/12345678901234/',
 now()-interval '1 hour',now()-interval '1 hour',
 jsonb_build_object('FB_Slideshow_Status','Retry Pending','Publish_Error_Stage','FBS3_FINISH','FB_Slideshow_Meta_Video_ID','12345678901234','Platform_Post_ID','12345678901234','Publish_Attempt_Count',0,'Studio_Publish_Dispatch_Count',1,'Review_Decision_At',(now()-interval '3 hours')::text,'large_history',repeat('history ',4000)));
do $$
begin
 if has_function_privilege('anon','public.studio_4874_fbs4_terminal_receipt_cas(jsonb,jsonb)','execute')
 or has_function_privilege('authenticated','public.studio_4874_fbs4_terminal_receipt_cas(jsonb,jsonb)','execute') then raise exception 'public execution leaked'; end if;
end $$;
set local role service_role;
do $$
declare e jsonb; p jsonb; n integer; v public.platform_outputs%rowtype; c timestamptz:=clock_timestamp();
begin
 select to_jsonb(o) into e from public.platform_outputs o;
 p:=jsonb_build_object('version','3096-fbs4-public-receipt-v1','record_id','rec12345678901234','profile_id','recABCDEFGHIJKLMN','platform','Facebook','remote_id','12345678901234','account_id','98765432101234',
 'verified_public',true,'verified_delivery',true,'ownership_verified',true,'provider_writes',0,'evidence','owned_page_exact_reel_complete_phase_provider_permalink_time',
 'provider_published_at',e->>'published_at','provider_permalink',e->>'platform_post_url','checked_at',c,'recorded_at',c);
 select count(*) into n from public.studio_4874_fbs4_terminal_receipt_cas(e-'publish_hold_reason',p); if n<>0 then raise exception 'incomplete projection'; end if;
 select count(*) into n from public.studio_4874_fbs4_terminal_receipt_cas(e,p||'{"remote_id":"99999999999999"}'); if n<>0 then raise exception 'remote mismatch'; end if;
 select count(*) into n from public.studio_4874_fbs4_terminal_receipt_cas(e,p||jsonb_build_object('checked_at',c-interval '61 seconds')); if n<>0 then raise exception 'stale receipt'; end if;
 update public.platform_outputs set error_messages=error_messages||'{"concurrent_evidence":"preserve"}';
 select count(*) into n from public.studio_4874_fbs4_terminal_receipt_cas(e,p); if n<>0 then raise exception 'lost concurrent bag update'; end if;
 select to_jsonb(o) into e from public.platform_outputs o;
 update public.platform_outputs set do_not_publish=true;
 select count(*) into n from public.studio_4874_fbs4_terminal_receipt_cas(e,p); if n<>0 then raise exception 'hold bypass'; end if;
 update public.platform_outputs set do_not_publish=false;
 select count(*) into n from public.studio_4874_fbs4_terminal_receipt_cas(e,p); if n<>1 then raise exception 'expected exact success, got %', n; end if;
 select * into v from public.platform_outputs;
 if v.output_status<>'Published' or v.publish_status<>'Published' or v.fb_publish_status<>'Published' or v.publish_retry_eligible
  or v.do_not_publish or v.published_at<>(e->>'published_at')::timestamptz or v.scheduled_post_date<>(e->>'scheduled_post_date')::timestamptz
  or v.error_messages->>'concurrent_evidence'<>'preserve' or v.error_messages->>'large_history'<>e->'error_messages'->>'large_history'
  or v.error_messages->'SM_3159_Verified_Public_Receipt'<>p then raise exception 'readback mismatch'; end if;
 select count(*) into n from public.studio_4874_fbs4_terminal_receipt_cas(e,p); if n<>0 then raise exception 'second mutation'; end if;
end $$;
rollback;
