-- #4630 / #5938 / #5939. One transaction, exact held revisions only.
-- Evidence source: actions/runs/52457136218/job/162277044810.
-- No credentials, raw archive data, schedule mutation or publisher permission.
set local lock_timeout = '2s';
set local statement_timeout = '15s';
set local timezone = 'UTC';

create function ig_evidence_4630.export_blockers(
  account jsonb, history jsonb, attempts integer, dispatches integer
) returns text[] language sql immutable set search_path = pg_catalog as $$
 select array_remove(array[
   case when not coalesce(account @> '{"owner_verified":true,"complete":true,"unattributed":0,"export_review":{"unresolved":0,"retry_authorized":false}}',false)
        then 'provider_inventory_incomplete' end,
   case when jsonb_typeof(account->'missing') is distinct from 'array'
          or account->'missing' <> '[]'::jsonb
          or jsonb_typeof(account#>'{export_review,missing}') is distinct from 'array'
          or (account->>'visible')::integer is distinct from
             (account#>>'{export_review,matched}')::integer + jsonb_array_length(account#>'{export_review,missing}')
          or exists (select from jsonb_array_elements_text(account#>'{export_review,missing}') d(n)
                     where account->'gap_lookup'->d.n is distinct from 'true'::jsonb)
        then 'missing_publication_evidence' end,
   case when history ? 'P1_2340_Ambiguous_Child_Retry_Hold'
        then 'original_child_receipts_missing' end,
   -- The account inventory proves visibility only. Every prior attempt still
   -- requires independent, exact provider evidence before any retry.
   case when attempts is distinct from 0 or dispatches is distinct from 0
        then 'prior_dispatch_receipts_unresolved' end
 ],null)
$$;
revoke all on function ig_evidence_4630.export_blockers(jsonb,jsonb,integer,integer)
 from public,anon,authenticated,service_role;

do $apply$
declare
 x record; o public.platform_outputs%rowtype; a jsonb; archive text;
 digest text; qty integer; blocks text[]; evidence jsonb; done integer:=0;
 marker constant text:='SM_4630_Historical_Held_Review_v1';
begin
 for x in select * from (values
  (8277,'64532f36-13d4-4df7-a835-e894153672b6','65e9071a-d2fd-4898-88a4-111bf8a3bfb5','2026-12-29 03:58:50.230493+00','37979295a8e67e698589b1ad387a3d6128e38aae7a3efbe6f5251d28ef6e6864','cdf4bd32722e2c0e8394176a5712924ca42ad1e99c82302b23836c1cbb172df5'),
  (9037,'24769b1f-3b69-4b7b-add3-bb47f3f2f329','63c2e81b-0cd1-423d-a033-11366e69bdee','2026-12-29 03:58:50.243381+00','da4ef546943ee3cb79d2857467f7331abb9110caf91896a2dcb7c82ecbbef87d','8c87ea1617f20e6e544c0877276b88e1f399a59905e06625aa5773dd733e46ad'),
  (9051,'529d99c8-9cd1-4878-b869-acb1cc261ed0','63c2e81b-0cd1-423d-a033-11366e69bdee','2026-12-29 03:58:50.248075+00','2caee63bd778d43096d80abf3610ea16b29eb2dea001e635505909bc1c13bc2c','a1c9332bb0e9fe6c20bb5f68166bf2c31e2c58aa9a5cb802fbf1a989177a0217'),
  (9171,'87de61e3-f7cd-4226-966f-e8156b2fd4de','63c2e81b-0cd1-423d-a033-11366e69bdee','2026-12-29 03:58:50.252226+00','9f408c9b000f5884a00c72e6fbd2a4d843391f76f79fceca810f9c338567d7e2','aea405b7f3ea7ad50e6a980523065f74c9af58a8a95dbe8867c9f8e06c5651fd'),
  (9318,'138f5fdf-2710-456c-817b-e1c81cbec418','63c2e81b-0cd1-423d-a033-11366e69bdee','2026-12-29 04:06:30.213293+00','255253c16f4f01ddfb186d90d59973fb9d66d1437b546355402cc3d22bd82023','0b1ca8cfd8c29be89b3a13fe1c9f5854a82ff333198aa168e52b7715c86383e6'),
  (9875,'be0ff358-5884-4b1f-8344-8270b5c0e5df','63c2e81b-0cd1-423d-a033-11366e69bdee','2026-12-29 03:58:50.25671+00','fe969697905be33b53f203cbbe7c89bcd85c4db4428e84505fe5609911615ce8','26b7a85083a5fbdcf0ef6b0c48334bde79ed8d4a49b2a74747e11d706ce831ba'),
  (9908,'d472f083-1883-4568-8e07-539f920eccb8','63c2e81b-0cd1-423d-a033-11366e69bdee','2026-12-29 04:10:02.226883+00','5dea761ec62279767784f84c83fa1431c80446d36d66bc24cae9bbcc6d0ffb57','7331342c113777a63bf8084573a5a86681dd6227ce7f1aa261faacdae9fdad03'),
  (9919,'814cb1d2-ae81-432f-85df-b4909c29f862','63c2e81b-0cd1-423d-a033-11366e69bdee','2026-12-29 04:10:02.226883+00','105653bd2d65db8de579b0e611733cf0da45141ee9dbd2700ebf73bab9fee9b7','6c8fdc4c31fad1768816395ae047259c33d2b114023d672d4c72f79938921240'),
  (9934,'97e63617-0b38-41bc-a01c-479192c1520d','63c2e81b-0cd1-423d-a033-11366e69bdee','2026-12-29 03:58:50.260832+00','24fd040a86a8e272dc6fcede87792e06723fa40e300c1c38ed521949dbdafaea','119f46842e2d1b4a554e00e0ba21ca8f535fb97c0d12c2d29f04cd853eb78674'),
  (10216,'a52b4a9d-954a-4e6f-a404-66ca3dfb51f3','aa4b857d-e588-46aa-97ba-77cdd3c25dff','2026-12-29 04:10:02.226883+00','d22a8252503f0a89c904d65907ac790237dc0e70e608452a42a6d9d833deb9dc','dab50424633069b16514f86c980ccfd6766ff1798f6f94001ec31f068d35b315')
 ) v(n,id,profile,revision,body_hash,slides_hash) order by n loop
   select * into strict o from public.platform_outputs where id=x.id::uuid for update;
   if (o.output_number=x.n and o.content_profile_id=x.profile::uuid
     and o.updated_at=x.revision::timestamptz and o.platform='Instagram'
     and o.platform_output_type='Instagram Carousel' and o.do_not_publish
     and not o.auto_publish_enabled and o.output_status='Ready for Review'
     and o.review_status='Review Sent' and o.publish_status='Not Ready'
     and o.published_at is null and o.platform_post_url is null and o.studio_scheduled_at is null
     and o.error_messages->marker @> '{"historical_nonpublication_proved":false,"provider_reconciliation_required":true,"publishing_authorized":false}'
     and encode(sha256(convert_to(jsonb_build_array(o.output_caption,o.error_messages,o.selected_assets,o.render_clip_list)::text,'utf8')),'hex')=x.body_hash)
     is not true then raise exception 'Factory revision changed %',x.n; end if;
   select count(*),encode(sha256(convert_to(jsonb_agg(jsonb_build_array(s.id,s.current_order,s.fields,s.ig_child_container_id)
     order by s.current_order,s.id)::text,'utf8')),'hex') into qty,digest
   from (select id,current_order,fields,ig_child_container_id from public.carousel_slides
         where deleted_from_carousel=false and fields->'PO_Output_ID' @> jsonb_build_array(x.n)
         order by id limit 11 for share) s;
   if digest is distinct from x.slides_hash or qty not between 2 and 10 then
     raise exception 'Slide inventory changed %',x.n; end if;
   select v.sha,v.proof into strict archive,a from (values
('65e9071a-d2fd-4898-88a4-111bf8a3bfb5','a763f401193cfa4808335f588d5684fcf9e3f6b2ebaa5fa7f36d62f07b6c430e','{"city":"MIAMI_","owner_verified":true,"complete":true,"visible":21,"missing":[],"unattributed":0,"gap_lookup":{},"export_review":{"matched":21,"unresolved":0,"missing":[],"inventory_balanced":true,"retry_authorized":false}}'::jsonb),
('63c2e81b-0cd1-423d-a033-11366e69bdee','a25b8a788943b486f3f750f1081ccf8c050c17a0c92e2320e2020dd3cc50d371','{"city":"NYC_","owner_verified":true,"complete":true,"visible":33,"missing":[8726,8760],"unattributed":0,"gap_lookup":{"8726":false,"8760":false},"export_review":{"matched":33,"unresolved":0,"missing":[8726,8760],"inventory_balanced":false,"retry_authorized":false}}'::jsonb),
('aa4b857d-e588-46aa-97ba-77cdd3c25dff','2efc784dba1d3e1153e704850731273283b45d5970d9f56d976c4f15144dea74','{"city":"LA_","owner_verified":true,"complete":true,"visible":10,"missing":[],"unattributed":0,"gap_lookup":{"8861":true},"export_review":{"matched":9,"unresolved":0,"missing":[8861],"inventory_balanced":false,"retry_authorized":false}}'::jsonb)
   ) v(profile,sha,proof) where v.profile=x.profile;
   blocks:=ig_evidence_4630.export_blockers(a,o.error_messages,
     (o.error_messages->>'Publish_Attempt_Count')::int,
     (o.error_messages->>'Studio_Publish_Dispatch_Count')::int);
   if not ('prior_dispatch_receipts_unresolved'=any(blocks)) or 'provider_inventory_incomplete'=any(blocks) or ('missing_publication_evidence'=any(blocks)) is distinct from (a->>'city'='NYC_') or ('original_child_receipts_missing'=any(blocks)) is distinct from (x.n=9318) then
     raise exception 'Unexpected dispatch evidence %',x.n; end if;
   evidence:=jsonb_build_object('job',162277044810,'window_utc','2026-11','archive_sha256',archive,
     'account',a,'slides_sha256',digest,'revision_sha256',x.body_hash,
     'blockers',blocks,'retry_authorized',false,'checked_at','2026-12-29T05:32:25Z');
   update public.platform_outputs set
     error_messages=jsonb_set(error_messages,array[marker,'export_reconciliation'],evidence),
     updated_at=clock_timestamp()
     where id=o.id and updated_at=o.updated_at;
   if not found then raise exception 'Stale approval revision %',x.n; end if;
   done:=done+1;
 end loop;
 if done<>10 then raise exception 'Incomplete scope'; end if;
end
$apply$;
-- After the migration, check the exact ten review decisions without changing outputs.
do $test$
declare a jsonb; b text[]; held integer; gaps integer; child integer;
begin
 a:='{"owner_verified":true,"complete":true,"visible":2,"unattributed":0,"missing":[],"export_review":{"matched":1,"missing":[42],"unresolved":0,"retry_authorized":false}}';
 b:=ig_evidence_4630.export_blockers(a,'{}',1,2);
 if b is distinct from array['missing_publication_evidence','prior_dispatch_receipts_unresolved'] then raise exception 'Missing evidence'; end if;
 a:=a||'{"gap_lookup":{"42":true}}';
 b:=ig_evidence_4630.export_blockers(a,'{}',1,2);
 if b is distinct from array['prior_dispatch_receipts_unresolved'] then raise exception 'Direct lookup cannot erase attempts'; end if;
 b:=ig_evidence_4630.export_blockers(null,'{}',null,null);
 if not ('provider_inventory_incomplete'=any(b) and 'prior_dispatch_receipts_unresolved'=any(b)) then raise exception 'Missing proof'; end if;
 select count(*),count(*) filter(where proof->'blockers' ? 'missing_publication_evidence'),
 count(*) filter(where proof->'blockers' ? 'original_child_receipts_missing')
 into held,gaps,child from (
 select error_messages#>'{SM_4630_Historical_Held_Review_v1,export_reconciliation}' proof
 from public.platform_outputs where output_number in(8277,9037,9051,9171,9318,9875,9908,9919,9934,10216)
 and do_not_publish and not auto_publish_enabled and studio_scheduled_at is null
 and output_status='Ready for Review' and publish_status='Not Ready' and review_status='Review Sent'
 ) r where proof @> '{"job":162277044810,"retry_authorized":false,"blockers":["prior_dispatch_receipts_unresolved"]}';
 if (held,gaps,child) is distinct from (10,8,1) then raise exception 'Unexpected review state'; end if;
end
$test$;
