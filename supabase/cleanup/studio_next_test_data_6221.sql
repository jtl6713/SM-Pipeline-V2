-- Permanently deletes ALL new Studio test data (#6221). Nothing is set to inactive.
-- Run once, when building is done. As saved it only REHEARSES: it deletes, counts
-- what is left, then undoes everything. To delete for real, set really_delete to
-- true. It still undoes everything if any test row is left or a real row changed.
--
-- Rule while building: all test data belongs to the one practice profile below.
-- Anything new that testing creates elsewhere must be added here in the same PR.
-- Stored files are not in the database: see the end of this file.
do $$
declare
  really_delete constant boolean := false;
  p uuid; b uuid; ideas uuid[]; recs text[]; reqs uuid[]; items uuid[]; keys text[];
  real_before jsonb; real_after jsonb; left_over integer;
begin
  select id, brand_id into strict p, b from public.content_profiles
  where airtable_record_id = 'recTestProfile001' and not active and platform_setup->'Studio_Next_Practice' = 'true'::jsonb;
  if exists (select 1 from public.content_profiles where brand_id = b and id <> p) then raise exception 'Test brand is shared; stopping'; end if;

  ideas := array(select id from public.idea_candidates where content_profile_id = p);
  recs := array(select airtable_record_id from public.idea_candidates where content_profile_id = p);
  items := array(select id from public.content_items where content_profile_id = p);
  reqs := array(select id from public.production_requests where idea_candidate_id = any(ideas) or brand_id = b);
  keys := array(select jsonb_build_array(x)::text from unnest(ideas || items || reqs || array[p, b]) x);
  real_before := jsonb_build_array(
    (select count(*) from public.content_profiles where id <> p), (select count(*) from public.brands where id <> b),
    (select count(*) from public.idea_candidates where content_profile_id is distinct from p),
    (select count(*) from public.content_items where content_profile_id is distinct from p),
    (select count(*) from public.production_requests where id <> all(reqs)),
    (select count(*) from public.platform_outputs where content_profile_id is distinct from p),
    (select count(*) from public.media_assets where not coalesce(metadata->>'content_profile_airtable_id' = 'recTestProfile001', false)));

  delete from public.platform_outputs where content_profile_id = p;
  delete from public.production_request_outputs where production_request_id = any(reqs) or brand_id = b;
  update public.production_requests set promoted_content_item_id = null where id = any(reqs) and promoted_content_item_id is not null;
  delete from public.content_items where id = any(items);
  delete from public.production_requests where id = any(reqs);
  delete from public.studio_idea_mode_audit where profile_id = p;
  delete from public.idea_candidates where content_profile_id = p;
  delete from public.idea_batches where content_profile_airtable_id = 'recTestProfile001';
  delete from public.studio_exception_observation_rows where profile_record_id = 'recTestProfile001';
  delete from public.media_assets where metadata->>'content_profile_airtable_id' = 'recTestProfile001';
  delete from efficiency_6091_shadow.writer_observed_reference where consumer_key = any(keys);
  delete from efficiency_6091_shadow.writer_capture_gap where consumer_key = any(keys);
  delete from public.content_profiles where id = p;
  delete from public.brands where id = b;

  real_after := jsonb_build_array(
    (select count(*) from public.content_profiles), (select count(*) from public.brands), (select count(*) from public.idea_candidates),
    (select count(*) from public.content_items), (select count(*) from public.production_requests),
    (select count(*) from public.platform_outputs), (select count(*) from public.media_assets));
  left_over := (select count(*) from public.content_profiles where airtable_record_id = 'recTestProfile001' or profile_name ilike 'test brand')
    + (select count(*) from public.brands where name ilike 'test brand')
    + (select count(*) from public.idea_candidates where airtable_record_id = any(recs) or payload->>'content_profile_airtable_id' = 'recTestProfile001')
    + (select count(*) from public.studio_idea_mode_audit where idea_record_id = any(recs))
    + (select count(*) from public.idea_batches where content_profile_airtable_id = 'recTestProfile001');
  if left_over <> 0 or real_before <> real_after then
    raise exception 'STOPPED, nothing deleted: left=% real before=% after=%', left_over, real_before, real_after;
  end if;
  if not really_delete then
    raise exception 'REHEARSAL OK, nothing deleted: % test ideas would go, left=0, real rows unchanged %', cardinality(ideas), real_after;
  end if;
end $$;

-- After this succeeds, also:
-- 1. Before running, note the idea, request and content record IDs. Then list and delete stored files
--    whose name contains one of those IDs or recTestProfile001 (previews, master assets, state).
-- 2. Call the home PC's POST /jobs/i1-durable/forget-deleted-profile with {"profile_record_id":"recTestProfile001"}.
--    It erases that machine's own log of test idea searches, and refuses until the profile above is gone.
-- 3. Remove the practice code: the Test brand tab, Studio_Next_Practice, the practice
--    branches in openScope, studio_next_home and studio_next_set_option, the unused function
--    studio_next_set_target, and this file.
-- 4. Confirm /next/ and the current Studio show only real profiles.
