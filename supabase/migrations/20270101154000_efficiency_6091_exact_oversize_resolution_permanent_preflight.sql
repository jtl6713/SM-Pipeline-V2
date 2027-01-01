-- Exact gap reconciliation, no application writes or fence relaxation.
create table if not exists efficiency_6091_shadow.writer_capture_gap_resolution (
 scope text not null, consumer_key text not null, first_observed_at timestamptz not null,
 reason text not null, resolved_at timestamptz not null default clock_timestamp(),
 projection_bytes bigint not null, projection_sha256 text not null,
 candidate_count integer not null check(candidate_count=29),
 primary key(scope,consumer_key,first_observed_at)
);
alter table efficiency_6091_shadow.writer_capture_gap_resolution enable row level security;
revoke all on efficiency_6091_shadow.writer_capture_gap_resolution from public, anon, authenticated, service_role;
create or replace function efficiency_6091_shadow.resolve_platform_oversize(p_id uuid)
returns integer language plpgsql set search_path='' as $$
declare g efficiency_6091_shadow.writer_capture_gap%rowtype; p text; k text:=jsonb_build_array(p_id)::text;
begin
 perform set_config('lock_timeout','100ms',true);
 select to_jsonb(t)::text into p from public.platform_outputs t where t.id=p_id for update nowait;
 if not found or p is null or octet_length(p)>1048576 then raise exception '6091 bounded exact row unavailable'; end if;
 select * into g from efficiency_6091_shadow.writer_capture_gap where scope='platform_outputs' and consumer_key=k for update nowait;
 if not found or g.reason<>'oversize_projection' then raise exception '6091 exact gap unavailable'; end if;
 if (select count(*) from efficiency_6091_shadow.candidate_only)<>29 or
 exists(select 1 from efficiency_6091_shadow.candidate_only where position(file_id in p)>0)
 then raise exception '6091 candidate reference or changed cohort'; end if;
 if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.platform_outputs'::regclass and tgname='efficiency_6091_retire25_fence' and tgenabled in ('O','A'))
 then raise exception '6091 fence unavailable'; end if;
 insert into efficiency_6091_shadow.writer_capture_gap_resolution(scope,consumer_key,first_observed_at,reason,projection_bytes,projection_sha256,candidate_count)
 values(g.scope,g.consumer_key,g.first_observed_at,g.reason,octet_length(p),encode(sha256(convert_to(p,'UTF8')),'hex'),29);
 delete from efficiency_6091_shadow.writer_capture_gap where scope=g.scope and consumer_key=g.consumer_key and first_observed_at=g.first_observed_at;
 return 1;
end $$;
revoke all on function efficiency_6091_shadow.resolve_platform_oversize(uuid) from public, anon, authenticated, service_role;

create or replace function public.efficiency_6091_permanent_preflight()
returns jsonb language plpgsql security definer set search_path='' as $$
declare c record; n integer:=0; b bigint:=0;
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' then raise exception '6091 service role required'; end if;
 perform set_config('lock_timeout','100ms',true);
 if (select count(*) from efficiency_6091_shadow.retire25)<>29 then raise exception '6091 cohort changed'; end if;
 for c in select file_id,state,size_bytes from efficiency_6091_shadow.retire25 order by file_id loop
  if c.state<>'trashed' then raise exception '6091 tombstone changed'; end if;
  perform efficiency_6091_shadow.retire25_assert_clear(c.file_id);
  n:=n+1; b:=b+c.size_bytes;
 end loop;
 if n<>29 or b<>12682944716 then raise exception '6091 cohort total changed'; end if;
 return jsonb_build_object('count',n,'bytes',b,'clear',true);
end $$;
revoke all on function public.efficiency_6091_permanent_preflight() from public,anon,authenticated;
grant execute on function public.efficiency_6091_permanent_preflight() to service_role;
