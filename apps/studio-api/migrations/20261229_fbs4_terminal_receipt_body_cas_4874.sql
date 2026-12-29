-- #4874: oversized terminal Facebook Reel receipt reconciliation.
-- Exact full-bag/state CAS in the body, with only status/receipt allowed to change.
-- No provider operation, new schedule, approval or hold mutation.
create or replace function public.studio_4874_fbs4_terminal_receipt_cas(
 p_expected jsonb, p_receipt jsonb
) returns table(id uuid)
language plpgsql security invoker set search_path = ''
as $$
declare
 r public.platform_outputs%rowtype;
 e public.platform_outputs%rowtype;
 profile_id text;
 video text;
 checked timestamptz;
 recorded timestamptz;
 provider_at timestamptz;
 observed_at timestamptz := clock_timestamp();
begin
 if current_user <> 'service_role' then raise exception 'service_role_required'; end if;
 if jsonb_typeof(p_expected) is distinct from 'object' or jsonb_typeof(p_receipt) is distinct from 'object'
    or octet_length(p_expected::text)+octet_length(p_receipt::text)>262144
    or not (p_expected ?& array['id','airtable_record_id','output_number','content_item_id','content_profile_id','content_item_airtable_id','platform','platform_output_type','output_status','publish_status','review_status','render_status','publish_method','auto_publish_enabled','publish_retry_eligible','do_not_publish','test_run_id','publish_hold_reason','publish_hold_set_at','publish_hold_released_at','fb_publish_status','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','publish_next_retry_at','updated_at','error_messages','platform_publish_response','asset_set_revision','final_file_url','publish_asset_url','studio_preview_url','platform_publish_response_text','publish_hold_source','publish_hold_release_actor'])
    or jsonb_typeof(p_expected->'error_messages') is distinct from 'object'
 then return; end if;
 e:=jsonb_populate_record(null::public.platform_outputs,p_expected);
 if e.id is null or e.content_item_id is null or e.content_profile_id is null
    or coalesce(e.airtable_record_id,'') !~ '^rec[A-Za-z0-9]{14}$'
    or e.output_number is null or e.updated_at is null
 then return; end if;
 -- Locks the actual row before comparing all expected fields. No xmin
 -- computed-field predicate, URL truncation, timestamp-only CAS or replay.
 select * into r from public.platform_outputs o where o.id=e.id and o.airtable_record_id=e.airtable_record_id for update;
 if not found then return; end if;
 if row(r.output_number,r.content_item_id,r.content_profile_id,r.content_item_airtable_id,r.platform,r.platform_output_type,r.output_status,r.publish_status,r.review_status,r.render_status,r.publish_method,r.auto_publish_enabled,r.publish_retry_eligible,r.do_not_publish,r.test_run_id,r.publish_hold_reason,r.publish_hold_set_at,r.publish_hold_released_at,r.fb_publish_status,r.scheduled_post_date,r.studio_scheduled_at,r.youtube_scheduled_publish_at,r.published_at,r.platform_post_url,r.publish_next_retry_at,r.updated_at,r.error_messages,r.platform_publish_response,r.asset_set_revision,r.final_file_url,r.publish_asset_url,r.studio_preview_url,r.platform_publish_response_text,r.publish_hold_source,r.publish_hold_release_actor)
 is distinct from row(e.output_number,e.content_item_id,e.content_profile_id,e.content_item_airtable_id,e.platform,e.platform_output_type,e.output_status,e.publish_status,e.review_status,e.render_status,e.publish_method,e.auto_publish_enabled,e.publish_retry_eligible,e.do_not_publish,e.test_run_id,e.publish_hold_reason,e.publish_hold_set_at,e.publish_hold_released_at,e.fb_publish_status,e.scheduled_post_date,e.studio_scheduled_at,e.youtube_scheduled_publish_at,e.published_at,e.platform_post_url,e.publish_next_retry_at,e.updated_at,e.error_messages,e.platform_publish_response,e.asset_set_revision,e.final_file_url,e.publish_asset_url,e.studio_preview_url,e.platform_publish_response_text,e.publish_hold_source,e.publish_hold_release_actor)
 then return; end if;
 if r.platform is distinct from 'Facebook' or r.platform_output_type is distinct from 'Facebook Reel'
    or r.output_status is distinct from 'Published' or r.publish_status is distinct from 'Failed'
    or r.review_status is distinct from 'Approved' or r.render_status is distinct from 'Rendered'
    or r.publish_method is distinct from 'Automated' or r.auto_publish_enabled is distinct from true
    or r.publish_retry_eligible is distinct from true or r.do_not_publish is distinct from false
    or r.test_run_id is not null or nullif(r.publish_hold_reason,'') is not null
    or r.fb_publish_status is distinct from 'Retry Pending'
    or r.scheduled_post_date is null or r.studio_scheduled_at is distinct from r.scheduled_post_date
    or r.scheduled_post_date>=observed_at or r.published_at is null or r.published_at>observed_at
    or r.published_at<r.scheduled_post_date-interval '24 hours'
    or (r.publish_next_retry_at is not null and r.publish_next_retry_at>observed_at)
    or r.error_messages->>'FB_Slideshow_Status' is distinct from 'Retry Pending'
    or r.error_messages->>'Publish_Error_Stage' is distinct from 'FBS3_FINISH'
    or coalesce(r.error_messages->>'Publish_Attempt_Count','') not in ('0','1')
    or r.error_messages->>'Studio_Publish_Dispatch_Count' is distinct from '1'
    or r.error_messages->>'Review_Decision_At' is null
    or (r.error_messages->>'Review_Decision_At')::timestamptz>r.scheduled_post_date
    or r.error_messages ? 'SM_3159_Verified_Public_Receipt'
    or r.error_messages->'SM_2618_Creative_QA_Hold'->>'publishing_permitted'='false'
 then return; end if;
 video:=r.error_messages->>'FB_Slideshow_Meta_Video_ID';
 if coalesce(video,'') !~ '^[0-9]{6,35}$'
    or r.error_messages->>'Platform_Post_ID' is distinct from video
    or coalesce(nullif(r.error_messages->>'Platform_Media_ID',''),video)<>video
    or coalesce(r.platform_post_url,'') !~ ('^https://(www[.]|m[.])?facebook[.]com/reel/'||video||'/?$')
    or exists(select 1 from jsonb_each(r.error_messages) x where x.key in
      ('Manual_Published_URL','Manual_Fallback_Required','Publish_Locked_By','Publish_Locked_At','Publish_Started_At','Studio_Render_Review_Hold_Active','Replace_Transaction_ID','Replace_Fingerprint')
      and x.value not in ('null'::jsonb,'false'::jsonb,'""'::jsonb,'{}'::jsonb,'[]'::jsonb))
 then return; end if;
 -- Bind the receipt to the independent canonical content/profile chain.
 select cp.airtable_record_id into profile_id from public.content_items c
 join public.content_profiles cp on cp.id=c.content_profile_id
 where c.id=r.content_item_id and c.airtable_record_id=r.content_item_airtable_id
 and cp.id=r.content_profile_id for share of c,cp;
 if not found or profile_id is null or not (p_receipt @> '{"version":"3096-fbs4-public-receipt-v1","platform":"Facebook","verified_public":true,"verified_delivery":true,"ownership_verified":true,"provider_writes":0,"evidence":"owned_page_exact_reel_complete_phase_provider_permalink_time"}'::jsonb)
    or p_receipt->>'record_id' is distinct from r.airtable_record_id
    or p_receipt->>'profile_id' is distinct from profile_id
    or p_receipt->>'remote_id' is distinct from video
    or coalesce(p_receipt->>'account_id','') !~ '^[0-9]{6,35}$'
    or coalesce(p_receipt->>'provider_permalink','') !~ ('^https://(www[.]|m[.])?facebook[.]com/reel/'||video||'/?$')
 then return; end if;
 observed_at:=clock_timestamp();
 checked:=(p_receipt->>'checked_at')::timestamptz;
 recorded:=(p_receipt->>'recorded_at')::timestamptz;
 provider_at:=(p_receipt->>'provider_published_at')::timestamptz;
 if checked is null or recorded is null or provider_at is null
    or checked<observed_at-interval '60 seconds' or checked>observed_at+interval '1 second'
    or recorded<checked or recorded<r.updated_at or recorded>observed_at+interval '1 second'
    or provider_at>observed_at or provider_at<r.scheduled_post_date-interval '24 hours'
    or abs(extract(epoch from (provider_at-r.published_at)))>86400
 then return; end if;
 return query update public.platform_outputs o
 set publish_status='Published', fb_publish_status='Published', publish_retry_eligible=false, updated_at=recorded,
 error_messages=r.error_messages||jsonb_build_object(
 'Published_At',p_expected->>'published_at','Platform_Post_URL',r.platform_post_url,
 'Output_Status','Published','Publish_Status','Published','Publish_Retry_Eligible',false,
 'FB_Publish_Status','Published','FB_Slideshow_Status','Published','Platform_Post_ID',video,'SM_3159_Verified_Public_Receipt',p_receipt)
 where o.id=r.id returning o.id;
end;
$$;
revoke all on function public.studio_4874_fbs4_terminal_receipt_cas(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.studio_4874_fbs4_terminal_receipt_cas(jsonb,jsonb) to service_role;
notify pgrst, 'reload schema';
