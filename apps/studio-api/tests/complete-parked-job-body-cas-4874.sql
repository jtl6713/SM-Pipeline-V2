\set ON_ERROR_STOP on
begin;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.idea_candidates(id uuid primary key,payload jsonb);
create table public.production_requests(id uuid primary key,airtable_record_id text,request_status text,updated_at timestamptz,
  production_job jsonb,production_notes text,idea_candidate_id uuid references public.idea_candidates,
  promoted_content_item_id uuid);
create table public.content_items(id uuid primary key,production_request_id uuid references public.production_requests,content_profile_id uuid,extras jsonb);
create table public.platform_outputs(id uuid primary key,airtable_record_id text,content_item_id uuid references public.content_items,content_profile_id uuid,platform text,
  studio_output_type text,test_run_id text,do_not_publish boolean,render_status text,review_status text,output_status text,
  final_file_url text,studio_preview_url text,error_messages jsonb);
create table public.production_request_outputs(id uuid primary key,production_request_id uuid references public.production_requests,
  content_item_id uuid references public.content_items,platform_output_id uuid references public.platform_outputs,enabled boolean,platform text,output_type text);
grant usage on schema public to service_role;
grant select,update on all tables in schema public to service_role;
\ir ../migrations/20261229_complete_parked_job_body_cas_4874.sql
do $$ begin
  if has_function_privilege('anon','public.studio_4874_complete_parked_job_cas(uuid,timestamptz,jsonb,jsonb)','execute')
    or has_function_privilege('authenticated','public.studio_4874_complete_parked_job_cas(uuid,timestamptz,jsonb,jsonb)','execute')
    or not has_function_privilege('service_role','public.studio_4874_complete_parked_job_cas(uuid,timestamptz,jsonb,jsonb)','execute')
    then raise exception 'role contract'; end if;
end $$;
insert into public.idea_candidates values ('00000000-0000-0000-0000-000000000001','{}');
insert into public.production_requests values ('00000000-0000-0000-0000-000000000002','rec00000000000002','Promoted','2026-12-01T00:00:00Z',
  jsonb_build_object('job_id','fpr-0123456789abcdef0123456789abcdef','step','render','updated_at','2026-12-01T00:00:00Z','attempt',1,'large_original',repeat('x',26000)),
  '', '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003');
insert into public.content_items values ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000004','{}');
insert into public.platform_outputs values ('00000000-0000-0000-0000-000000000005','rec00000000000005','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','YouTube','Short',null,false,'Rendered','Approved','Published','owned','preview','{}');
insert into public.production_request_outputs values ('00000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000005',true,'YouTube','Short');
set local role service_role;
do $$
declare
  rid uuid:='00000000-0000-0000-0000-000000000002';
  oid uuid:='00000000-0000-0000-0000-000000000005';
  old jsonb;
  nxt jsonb;
  t timestamptz:='2026-12-01T00:00:00Z';
  stamp text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"');
  n int;
begin
  select production_job into old from public.production_requests where id=rid;
  nxt:=old||jsonb_build_object('step','done','updated_at',stamp,'completed_parked_4874',
    jsonb_build_object('schema',1,'job_id',old->>'job_id','request_id','rec00000000000002','prior_job_at',old->>'updated_at','verified_at',stamp,'output_ids',jsonb_build_array(oid::text)));
  select count(*) into n from public.studio_4874_complete_parked_job_cas(rid,t,old||'{"extra":true}'::jsonb,nxt);
  if n<>0 then raise exception 'changed expected job accepted'; end if;
  select count(*) into n from public.studio_4874_complete_parked_job_cas(rid,t,old,nxt||'{"large_original":"modified"}'::jsonb);
  if n<>0 then raise exception 'unrelated job content changed'; end if;
  update public.platform_outputs set do_not_publish=true where id=oid;
  select count(*) into n from public.studio_4874_complete_parked_job_cas(rid,t,old,nxt);
  if n<>0 then raise exception 'held output accepted'; end if;
  update public.platform_outputs set do_not_publish=false where id=oid;
  select count(*) into n from public.studio_4874_complete_parked_job_cas(rid,t,old,nxt);
  if n<>1 or (select production_job from public.production_requests where id=rid) is distinct from nxt then raise exception 'large exact job not completed'; end if;
  select count(*) into n from public.studio_4874_complete_parked_job_cas(rid,t,old,nxt);
  if n<>0 then raise exception 'replay accepted'; end if;
  if (select output_status from public.platform_outputs where id=oid)<>'Published' then raise exception 'output modified'; end if;
end $$;
reset role;
rollback;
