\set ON_ERROR_STOP on
-- Executed only in a disposable Postgres CI service.
\i /tmp/idea-hold-fixtures.sql
insert into extensions.fixture_keys values(:'keys'::jsonb);
-- Positive and negative signature fixtures using real RSA signatures.
select studio_idea_hold_guard.verify_assertion(:'valid',:'keys'::jsonb,'owner@example.invalid',extract(epoch from now())) as signature_valid \gset
select 1/(case when  :'signature_valid'::boolean then 1 else 0 end);
select not bool_or(studio_idea_hold_guard.verify_assertion(t,:'keys'::jsonb,'owner@example.invalid',extract(epoch from now()))) as denied
from unnest(array[:'tamper',:'wrongOwner',:'wrongAudience',:'wrongIssuer',:'expired',:'service',:'unsigned']) t \gset
select 1/(case when :'denied'::boolean then 1 else 0 end);
create function public.fixture_expect_denial(statement text) returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'Unexpectedly accepted: %',statement;
exception when insufficient_privilege then null;
end $$;
set role service_role;
select public.fixture_expect_denial('update public.idea_candidates set status=''Generated'' where airtable_record_id=''recFixtureHeld''');
select public.fixture_expect_denial('update public.idea_candidates set payload=payload-''Studio_Hold_At'' where airtable_record_id=''recFixtureHeld''');
select public.fixture_expect_denial('update public.idea_candidates set payload=payload||''{"Candidate_Status":"Generated"}'' where airtable_record_id=''recFixtureHeld''');
select public.fixture_expect_denial('delete from public.idea_candidates where airtable_record_id=''recFixtureHeld''');
select public.fixture_expect_denial('truncate table public.idea_candidates');
select public.fixture_expect_denial('select * from studio_idea_hold_guard.release_permits');
select public.fixture_expect_denial('select public.studio_release_idea_lifecycle_hold(''recFixtureHeld'',''2027-01-01T00:01:00Z'',''2027-01-01T00:00:00Z'',''not-authenticated'',null)');
select public.fixture_expect_denial(format('select public.studio_release_idea_lifecycle_hold(''recFixtureHeld'',''2027-01-01T00:01:00Z'',''2027-01-01T00:00:00Z'',%L,null)',:'wrongOwner'));
update public.idea_candidates set payload=payload||'{"Studio_Matched_Media_Assets":["recNewImage"]}' where airtable_record_id='recFixtureHeld';
update public.idea_candidates set status='Tune Requested' where airtable_record_id='recFixtureUnheld';
select (public.studio_release_idea_lifecycle_hold('recFixtureHeld','2027-01-01T00:01:00Z','2027-01-01T00:00:00Z',:'valid',null)->>'status'='Generated') as released \gset
select 1/(case when :'released'::boolean then 1 else 0 end);
reset role;
do $$ begin
  if (select count(*) from studio_idea_hold_guard.release_audit)<>1 or exists(select 1 from studio_idea_hold_guard.release_permits)
     or not exists(select 1 from public.idea_candidates where airtable_record_id='recFixtureHeld' and status='Generated'
        and production_mode='automatic' and payload->>'Studio_Hold_At' is null and payload->'Studio_Matched_Media_Assets'='["recNewImage"]'::jsonb)
  then raise exception 'Release audit/selection verification failed'; end if;
end $$;
