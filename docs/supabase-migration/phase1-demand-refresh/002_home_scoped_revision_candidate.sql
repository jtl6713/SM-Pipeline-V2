-- #5098 isolated candidate; NOT APPROVED FOR PRODUCTION. No application-row writes.
-- Keep both global and scoped witness flags OFF until separately accepted.
BEGIN;
SET LOCAL lock_timeout = '750ms';
SET LOCAL statement_timeout = '15s';

CREATE SCHEMA studio_home_revision_5098;
REVOKE ALL ON SCHEMA studio_home_revision_5098 FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA studio_home_revision_5098 TO service_role;

-- 128 writer stripes, one global dependency slot and 64 stable profile buckets.
-- Collisions only cause conservative invalidation; no false unchanged.
CREATE TABLE studio_home_revision_5098.stripes (
 stripe integer NOT NULL CHECK (stripe BETWEEN 0 AND 127),
 slot integer NOT NULL CHECK (slot BETWEEN 1 AND 65),
 epoch uuid NOT NULL,
 revision xid8 NOT NULL,
 PRIMARY KEY (slot,stripe)
) WITH (fillfactor=80);
WITH epoch AS MATERIALIZED (SELECT gen_random_uuid() AS id)
INSERT INTO studio_home_revision_5098.stripes
SELECT stripe, slot, epoch.id, '0'::xid8
FROM generate_series(0,127) stripe CROSS JOIN generate_series(1,65) slot CROSS JOIN epoch;
ALTER TABLE studio_home_revision_5098.stripes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON studio_home_revision_5098.stripes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON studio_home_revision_5098.stripes TO service_role;

-- Rare quarantine: if no safe stripe or unsupported isolation, commit a unique
-- transactional marker instead of blocking a business writer. Any marker makes
-- every receipt NULL until a separately reviewed epoch reset. No cron/cleanup.
CREATE TABLE studio_home_revision_5098.quarantine (
 tx xid8 PRIMARY KEY
);
ALTER TABLE studio_home_revision_5098.quarantine ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON studio_home_revision_5098.quarantine FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON studio_home_revision_5098.quarantine TO service_role;

CREATE FUNCTION studio_home_revision_5098.profile_slot(profile_id uuid)
RETURNS integer LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $$ SELECT 2 + get_byte(decode(md5(profile_id::text),'hex'),0) % 64 $$;
REVOKE ALL ON FUNCTION studio_home_revision_5098.profile_slot(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION studio_home_revision_5098.profile_slot(uuid) TO service_role;

CREATE FUNCTION studio_home_revision_5098.stamp(slots integer[])
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog
AS $$
DECLARE
 x xid8; preferred integer; chosen integer; candidate integer; cached text; k integer;
BEGIN
 IF slots IS NULL OR cardinality(slots)=0 THEN RETURN; END IF;
 x := pg_current_xact_id();
 -- Updating an already-committed stripe outside a repeatable/serializable
 -- writer's snapshot could cause a serialization error; don't create one.
 IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
   INSERT INTO studio_home_revision_5098.quarantine VALUES (x) ON CONFLICT DO NOTHING;
   RETURN;
 END IF;
 preferred := mod(x::text::numeric,128)::integer;
 cached := current_setting('studio_home_revision_5098.stripe',true);
 -- Never trust a custom GUC without acquiring the advisory lock. A transaction
 -- can reacquire its own xact lock, and no competing stamp waits on this lock.
 IF cached ~ '^[0-9]{1,3}$' THEN
   candidate := cached::integer;
   IF candidate BETWEEN 0 AND 127 THEN
     IF pg_try_advisory_xact_lock(50985098,candidate) THEN chosen:=candidate; END IF;
   END IF;
 END IF;
 IF chosen IS NULL THEN
   FOR k IN 0..127 LOOP
     candidate := (preferred+k)%128;
     IF pg_try_advisory_xact_lock(50985098,candidate) THEN chosen:=candidate; EXIT; END IF;
   END LOOP;
 END IF;
 IF chosen IS NULL THEN
   INSERT INTO studio_home_revision_5098.quarantine VALUES (x) ON CONFLICT DO NOTHING;
   RETURN;
 END IF;
 PERFORM set_config('studio_home_revision_5098.stripe',chosen::text,true);
 -- One indexed small-cell update per affected owner bucket, not a rewrite
 -- of 65 markers. The acquired stripe lock excludes other capture writers on
 -- these cells. Missing selected cells force NULL in the RPC, never certify.
 UPDATE studio_home_revision_5098.stripes r SET revision=x
 WHERE r.stripe=chosen AND r.slot=ANY(slots) AND r.revision IS DISTINCT FROM x;
END
$$;
REVOKE ALL ON FUNCTION studio_home_revision_5098.stamp(integer[]) FROM PUBLIC, anon, authenticated, service_role;

-- Internal trigger only: definer needed so existing writers do not acquire
-- metadata modification privileges. Private schema, fixed search_path, no RPC
-- permissions, allowlisted source tables and operations. No business-row reads.
CREATE FUNCTION studio_home_revision_5098.capture()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE slots integer[]; relevant boolean;
BEGIN
 IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME NOT IN
 ('platform_outputs','idea_candidates','content_profiles','content_items','production_requests','carousel_slides','exception_recovery_messages')
 OR TG_LEVEL <> 'STATEMENT' OR TG_WHEN <> 'AFTER' THEN
   RAISE EXCEPTION 'invalid Home revision trigger binding';
 END IF;
 IF TG_OP='TRUNCATE' THEN
   PERFORM studio_home_revision_5098.stamp(ARRAY[1]); RETURN NULL;
 END IF;
 IF TG_TABLE_NAME IN ('platform_outputs','idea_candidates') THEN
   -- Old and new owners cover deletes, moves and newly eligible rows. NULL owners
   -- are excluded from scoped Home's typed selectors and verified owner chain.
   IF TG_OP='INSERT' THEN
     SELECT array_agg(DISTINCT studio_home_revision_5098.profile_slot(content_profile_id)) FILTER (WHERE content_profile_id IS NOT NULL) INTO slots FROM new_rows;
   ELSIF TG_OP='DELETE' THEN
     SELECT array_agg(DISTINCT studio_home_revision_5098.profile_slot(content_profile_id)) FILTER (WHERE content_profile_id IS NOT NULL) INTO slots FROM old_rows;
   ELSE
     SELECT array_agg(DISTINCT studio_home_revision_5098.profile_slot(content_profile_id)) FILTER (WHERE content_profile_id IS NOT NULL) INTO slots
       FROM (SELECT content_profile_id FROM old_rows UNION SELECT content_profile_id FROM new_rows) owners;
   END IF;
 ELSIF TG_TABLE_NAME='exception_recovery_messages' THEN
   -- Only the exact v2 seven-day history signatures; conservatively include any
   -- date and both images. No lookup of output owners or payloads.
   IF TG_OP='INSERT' THEN SELECT EXISTS(SELECT 1 FROM new_rows WHERE exception_signature IN ('AUTONOMOUS-PUBLICATION-RECONCILIATION','FACTORY_BATCH_APPROVAL_FAILURE','ADMIN_APPROVED_ACTION','ADMIN_ACTION_OUTCOME')) INTO relevant;
   ELSIF TG_OP='DELETE' THEN SELECT EXISTS(SELECT 1 FROM old_rows WHERE exception_signature IN ('AUTONOMOUS-PUBLICATION-RECONCILIATION','FACTORY_BATCH_APPROVAL_FAILURE','ADMIN_APPROVED_ACTION','ADMIN_ACTION_OUTCOME')) INTO relevant;
   ELSE SELECT EXISTS(SELECT 1 FROM old_rows WHERE exception_signature IN ('AUTONOMOUS-PUBLICATION-RECONCILIATION','FACTORY_BATCH_APPROVAL_FAILURE','ADMIN_APPROVED_ACTION','ADMIN_ACTION_OUTCOME') UNION ALL SELECT 1 FROM new_rows WHERE exception_signature IN ('AUTONOMOUS-PUBLICATION-RECONCILIATION','FACTORY_BATCH_APPROVAL_FAILURE','ADMIN_APPROVED_ACTION','ADMIN_ACTION_OUTCOME')) INTO relevant;
   END IF;
   IF relevant THEN slots:=ARRAY[1]; END IF;
 ELSIF TG_TABLE_NAME='content_items' AND TG_OP='UPDATE' THEN
   -- Exact fields read by the v2 ownership/display embed. Ignore updates only
   -- to unrelated extras or creative state; mark inserts/deletes elsewhere.
   SELECT EXISTS(SELECT id,airtable_record_id,content_number,content_title,content_profile_id,production_request_id FROM old_rows
                 EXCEPT ALL
                 SELECT id,airtable_record_id,content_number,content_title,content_profile_id,production_request_id FROM new_rows) INTO relevant;
   IF relevant THEN slots:=ARRAY[1]; END IF;
 ELSIF TG_TABLE_NAME='production_requests' AND TG_OP='UPDATE' THEN
   -- Exact v2 nested request evidence; unrelated variant/payload writes need not
   -- invalidate unless their projected readiness/job fields actually change.
   SELECT EXISTS(SELECT id,idea_candidate_id,request_status,master_asset_status,output_plan_status,variant_status,production_job->>'step',production_job->>'percent',production_job->>'updated_at' FROM old_rows
                 EXCEPT ALL
                 SELECT id,idea_candidate_id,request_status,master_asset_status,output_plan_status,variant_status,production_job->>'step',production_job->>'percent',production_job->>'updated_at' FROM new_rows) INTO relevant;
   IF relevant THEN slots:=ARRAY[1]; END IF;
 ELSE
   -- Profile authorization/descriptor changes, linked content/request evidence,
   -- and JSON gallery parent links can cross profile boundaries. Conservatively
   -- invalidate all Home scopes; no extra owner join or source table scan.
   IF TG_OP='INSERT' THEN SELECT EXISTS(SELECT 1 FROM new_rows) INTO relevant;
   ELSIF TG_OP='DELETE' THEN SELECT EXISTS(SELECT 1 FROM old_rows) INTO relevant;
   ELSE SELECT EXISTS(SELECT 1 FROM old_rows UNION ALL SELECT 1 FROM new_rows) INTO relevant;
   END IF;
   IF relevant THEN slots:=ARRAY[1]; END IF;
 END IF;
 PERFORM studio_home_revision_5098.stamp(slots);
 RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION studio_home_revision_5098.capture() FROM PUBLIC, anon, authenticated, service_role;

-- Refuse partitioned/inherited/nonordinary tables: statement triggers on a
-- parent do not cover direct child writes. Logical apply fires no statement
-- triggers; source subscriptions are likewise unsupported. No migration if shape differs.
DO $$
DECLARE t text; rel oid;
BEGIN
 FOREACH t IN ARRAY ARRAY['platform_outputs','idea_candidates','content_profiles','content_items','production_requests','carousel_slides','exception_recovery_messages'] LOOP
   rel:=to_regclass(format('public.%I',t));
   IF rel IS NULL OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=rel AND relkind='r' AND NOT relispartition)
     OR EXISTS(SELECT 1 FROM pg_inherits WHERE inhparent=rel OR inhrelid=rel)
     OR EXISTS(SELECT 1 FROM pg_subscription_rel WHERE srrelid=rel) THEN
     RAISE EXCEPTION 'unsupported Home source relation: %',t;
   END IF;
   EXECUTE format('CREATE TRIGGER home5098_i AFTER INSERT ON public.%I REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION studio_home_revision_5098.capture()',t);
   EXECUTE format('CREATE TRIGGER home5098_u AFTER UPDATE ON public.%I REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION studio_home_revision_5098.capture()',t);
   EXECUTE format('CREATE TRIGGER home5098_d AFTER DELETE ON public.%I REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION studio_home_revision_5098.capture()',t);
   EXECUTE format('CREATE TRIGGER home5098_t AFTER TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION studio_home_revision_5098.capture()',t);
   EXECUTE format('ALTER TABLE public.%I ENABLE ALWAYS TRIGGER home5098_i, ENABLE ALWAYS TRIGGER home5098_u, ENABLE ALWAYS TRIGGER home5098_d, ENABLE ALWAYS TRIGGER home5098_t',t);
 END LOOP;
END $$;

-- Compact primary-only scalar. Catalog coverage check, exact bounded unique profile
-- lookup, and at most 128 x 21 fixed small metadata cells. No inventory/history read. No raw XIDs.
CREATE FUNCTION public.studio_home_scoped_revision_5098(profile_ids text[])
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
WITH requested AS MATERIALIZED (
 SELECT id FROM unnest(CASE WHEN cardinality(profile_ids) BETWEEN 1 AND 20 AND array_ndims(profile_ids)=1 THEN profile_ids ELSE ARRAY[]::text[] END) id
), valid AS (
 SELECT count(*) n, count(DISTINCT id) distinct_n, bool_and(id ~ '^rec[A-Za-z0-9]{14}$') valid_id FROM requested
), scope AS MATERIALIZED (
 SELECT p.id, p.airtable_record_id FROM requested q JOIN public.content_profiles p ON p.airtable_record_id=q.id
), scope_summary AS (
 SELECT count(*) n, count(DISTINCT id) distinct_n, string_agg(airtable_record_id||':'||id::text,',' ORDER BY airtable_record_id) identity FROM scope
), slots AS MATERIALIZED (
 SELECT 1 AS slot UNION SELECT studio_home_revision_5098.profile_slot(id) FROM scope
), sources AS (
 SELECT table_name, to_regclass('public.'||table_name) rel
 FROM unnest(ARRAY['platform_outputs','idea_candidates','content_profiles','content_items','production_requests','carousel_slides','exception_recovery_messages']) table_name
), expected AS (
 SELECT s.rel,e.name,e.kind,e.old_table,e.new_table
 FROM sources s CROSS JOIN (VALUES ('home5098_i',4,NULL::name,'new_rows'::name),('home5098_u',16,'old_rows'::name,'new_rows'::name),('home5098_d',8,'old_rows'::name,NULL::name),('home5098_t',32,NULL::name,NULL::name)) e(name,kind,old_table,new_table)
), coverage AS (
 SELECT count(*) n FROM expected e JOIN pg_class c ON c.oid=e.rel AND c.relkind='r' AND NOT c.relispartition
 JOIN pg_trigger t ON t.tgrelid=e.rel AND t.tgname=e.name AND t.tgtype=e.kind AND t.tgenabled='A'
  AND t.tgfoid='studio_home_revision_5098.capture()'::regprocedure AND NOT t.tgisinternal
  AND t.tgoldtable IS NOT DISTINCT FROM e.old_table AND t.tgnewtable IS NOT DISTINCT FROM e.new_table
 WHERE NOT EXISTS(SELECT 1 FROM pg_inherits i WHERE i.inhparent=e.rel OR i.inhrelid=e.rel)
   AND NOT EXISTS(SELECT 1 FROM pg_subscription_rel sr WHERE sr.srrelid=e.rel)
), stripe_values AS (
 SELECT r.stripe,r.epoch,count(*) AS cells,string_agg(r.slot::text||':'||r.revision::text,',' ORDER BY r.slot) AS signature
 FROM slots s JOIN studio_home_revision_5098.stripes r ON r.slot=s.slot GROUP BY r.stripe,r.epoch
), proof AS (
 SELECT count(*) n,count(DISTINCT epoch) epochs,min(epoch::text) epoch,min(cells) min_cells,max(cells) max_cells,string_agg(stripe::text||':'||signature,';' ORDER BY stripe) signature FROM stripe_values
)
SELECT CASE WHEN pg_is_in_recovery() OR v.n<1 OR v.n>20 OR v.distinct_n<>v.n OR v.valid_id IS NOT TRUE
 OR ss.n<>v.n OR ss.distinct_n<>ss.n OR c.n<>28 OR p.n<>128 OR p.epochs<>1 OR p.min_cells<>(SELECT count(*) FROM slots) OR p.max_cells<>(SELECT count(*) FROM slots)
 OR EXISTS(SELECT 1 FROM studio_home_revision_5098.quarantine LIMIT 1) THEN NULL
 -- Two independent 128-bit SHA256 digest prefixes inside one 64-hex
 -- scalar. The first is stable for this database incarnation and metadata
 -- epoch; bind existing R2 delta eligibility to it without a forced scan.
 ELSE substr(encode(sha256(convert_to('home-epoch-5098-v1:'||current_database()||':'||extract(epoch FROM pg_postmaster_start_time())::text||':'||p.epoch,'UTF8')),'hex'),1,32)
   ||substr(encode(sha256(convert_to('home-scope-5098-v1:'||p.epoch||':'||ss.identity||':'||p.signature,'UTF8')),'hex'),1,32) END
FROM valid v CROSS JOIN scope_summary ss CROSS JOIN coverage c CROSS JOIN proof p
$$;
REVOKE ALL ON FUNCTION public.studio_home_scoped_revision_5098(text[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.studio_home_scoped_revision_5098(text[]) TO service_role;
COMMIT;
