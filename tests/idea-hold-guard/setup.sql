\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
create schema extensions;
create extension pgcrypto with schema extensions;
create type extensions.http_response as (status integer, content_type varchar, headers jsonb, content varchar);
create table extensions.fixture_keys(keys jsonb);
create function extensions.http_reset_curlopt() returns boolean language sql as 'select true';
create function extensions.http_set_curlopt(varchar,varchar) returns boolean language sql as 'select true';
create function extensions.http_get(varchar) returns extensions.http_response language sql as $$
  select (200,'application/json',null,keys::text)::extensions.http_response from extensions.fixture_keys
$$;
create table public.studio_users(airtable_record_id text,email text,active boolean);
insert into public.studio_users values('recaKAksAFrEv21RO','owner@example.invalid',true);
create table public.content_profiles(id uuid primary key,airtable_record_id text);
insert into public.content_profiles values('10000000-0000-0000-0000-000000000001','recFixtureProfile');
create table public.idea_candidates(id uuid primary key,airtable_record_id text unique,content_profile_id uuid,
 candidate_title text,idea_summary text,status text,payload jsonb,created_at timestamptz default now(),
 updated_at timestamptz default now(),production_mode text,production_source text);
insert into public.idea_candidates(id,airtable_record_id,content_profile_id,status,payload,production_mode,production_source,updated_at)
values('20000000-0000-0000-0000-000000000001','recFixtureHeld','10000000-0000-0000-0000-000000000001','On Hold',
 '{"Candidate_Status":"On Hold","Studio_Hold_At":"2027-01-01T00:00:00Z","Studio_Hold_By":"owner@example.invalid","Studio_PreHold_Status":"Generated","Studio_Production_Mode":"automatic","Studio_Production_Source":"idea"}','automatic','idea','2027-01-01T00:01:00Z'),
 ('20000000-0000-0000-0000-000000000002','recFixtureUnheld','10000000-0000-0000-0000-000000000001','Generated','{"Candidate_Status":"Generated"}','manual','idea','2027-01-01T00:01:00Z');
grant select,insert,update,delete,truncate on public.idea_candidates to service_role;
