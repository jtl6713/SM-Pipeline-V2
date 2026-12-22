\set ON_ERROR_STOP on
CREATE FUNCTION public.test_assert(condition boolean, label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF condition IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL %',label; END IF; RAISE NOTICE 'PASS %',label; END $$;
\set a '''{rec00000000000001}'''
\set b '''{rec00000000000002}'''
SELECT test_assert(studio_home_revision_5098.profile_slot('00000000-0000-4000-8000-000000000001')<>studio_home_revision_5098.profile_slot('00000000-0000-4000-8000-000000000002'),'fixture profiles distinct buckets');
SELECT public.studio_home_scoped_revision_5098(:a) AS a0,public.studio_home_scoped_revision_5098(:b) AS b0 \gset
SELECT test_assert(:'a0' ~ '^[0-9a-f]{64}$' AND :'b0' ~ '^[0-9a-f]{64}$' AND :'a0'<>:'b0','scope-bound scalar');
INSERT INTO public.unrelated(info) VALUES ('unrelated commit');
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)=:'a0','unrelated commit unchanged');
INSERT INTO public.platform_outputs(id,content_profile_id) VALUES (1001,'00000000-0000-4000-8000-000000000002');
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)=:'a0' AND public.studio_home_scoped_revision_5098(:b)<>:'b0','other-profile output commit');
SELECT public.studio_home_scoped_revision_5098(:b) AS b1 \gset
UPDATE public.platform_outputs SET content_profile_id='00000000-0000-4000-8000-000000000001' WHERE id=1001;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a0' AND public.studio_home_scoped_revision_5098(:b)<>:'b1','old/new owner reparent');
SELECT test_assert(left(public.studio_home_scoped_revision_5098(:a),32)=left(:'a0',32) AND left(:'a0',32)=left(:'b0',32),'epoch prefix stable across scope and relevant writes');
BEGIN;
UPDATE studio_home_revision_5098.stripes SET epoch=gen_random_uuid();
SELECT test_assert(public.studio_home_scoped_revision_5098(:a) IS NULL,'mixed metadata epoch fails closed');
ROLLBACK;
BEGIN;
WITH fresh AS MATERIALIZED (SELECT gen_random_uuid() id) UPDATE studio_home_revision_5098.stripes SET epoch=fresh.id FROM fresh;
SELECT test_assert(left(public.studio_home_scoped_revision_5098(:a),32)<>left(:'a0',32),'epoch reset invalidates cached row eligibility');
ROLLBACK;
SELECT public.studio_home_scoped_revision_5098(:a) AS a1 \gset
DELETE FROM public.platform_outputs WHERE id=1001;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a1','delete invalidates');
SELECT public.studio_home_scoped_revision_5098(:a) AS a2 \gset
BEGIN;
INSERT INTO public.idea_candidates(content_profile_id) VALUES ('00000000-0000-4000-8000-000000000001');
ROLLBACK;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)=:'a2','rolled back source change leaves revision unchanged');
UPDATE public.idea_candidates SET payload='{}' WHERE id=-1;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)=:'a2','zero-row statement unchanged');
INSERT INTO public.idea_candidates(content_profile_id) VALUES ('00000000-0000-4000-8000-000000000001');
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a2','same profile idea insert');
SELECT public.studio_home_scoped_revision_5098(:a) AS a3 \gset
INSERT INTO public.exception_recovery_messages(exception_signature) VALUES ('UNRELATED');
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)=:'a3','unrelated recovery event unchanged');
INSERT INTO public.exception_recovery_messages(exception_signature) VALUES ('ADMIN_ACTION_OUTCOME');
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a3','relevant recovery event invalidates');
SELECT public.studio_home_scoped_revision_5098(:a) AS a4 \gset
UPDATE public.exception_recovery_messages SET exception_signature='UNRELATED' WHERE exception_signature='ADMIN_ACTION_OUTCOME';
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a4','old relevant recovery signature invalidates');
INSERT INTO public.content_items(content_title,extras) VALUES ('title','{}');
SELECT public.studio_home_scoped_revision_5098(:a) AS a5 \gset
UPDATE public.content_items SET extras='{"unrelated":true}';
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)=:'a5','unprojected content update unchanged');
UPDATE public.content_items SET content_title='new title';
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a5','linked title change invalidates');
INSERT INTO public.production_requests(request_status,production_job,extra) VALUES ('Ready','{"step":"queued"}','old');
SELECT public.studio_home_scoped_revision_5098(:a) AS a6 \gset
UPDATE public.production_requests SET extra='unrelated update',production_job='{"step":"queued","unrelated":"more"}';
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)=:'a6','unprojected request update unchanged');
UPDATE public.production_requests SET production_job='{"step":"render"}';
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a6','request job change invalidates');
SELECT public.studio_home_scoped_revision_5098(:a) AS a7 \gset
INSERT INTO public.carousel_slides(fields) VALUES ('{"PO_Output_ID":[1]}');
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a7','gallery change invalidates');
SELECT public.studio_home_scoped_revision_5098(:a) AS a8 \gset
TRUNCATE public.carousel_slides;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a8','TRUNCATE invalidates');
SELECT public.studio_home_scoped_revision_5098(:a) AS a9 \gset
UPDATE public.content_profiles SET active=false WHERE airtable_record_id='rec00000000000002';
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a9','profile descriptor/authorization change invalidates');
SELECT test_assert(public.studio_home_scoped_revision_5098(ARRAY['rec00000000000001','rec00000000000001']) IS NULL AND public.studio_home_scoped_revision_5098(ARRAY['unknown']) IS NULL AND public.studio_home_scoped_revision_5098(ARRAY[]::text[]) IS NULL,'invalid scope fails closed');
SELECT test_assert(position('pg_subscription_rel' in pg_get_functiondef('public.studio_home_scoped_revision_5098(text[])'::regprocedure))>0,'logical subscription fail-closed guard present');
SELECT test_assert(NOT has_function_privilege('anon','public.studio_home_scoped_revision_5098(text[])','EXECUTE') AND NOT has_function_privilege('authenticated','public.studio_home_scoped_revision_5098(text[])','EXECUTE'),'browser roles denied');
SELECT test_assert(NOT has_schema_privilege('authenticated','studio_home_revision_5098','USAGE') AND NOT has_table_privilege('service_role','studio_home_revision_5098.stripes','UPDATE'),'private schema and no service write privilege');
SET ROLE service_role;
SELECT public.studio_home_scoped_revision_5098(:a) AS service_token \gset
RESET ROLE;
SELECT test_assert(:'service_token' ~ '^[0-9a-f]{64}$','service role invoker only');
SELECT public.studio_home_scoped_revision_5098(:a) AS a10 \gset
SET ROLE authenticated;
INSERT INTO public.platform_outputs(content_profile_id) VALUES ('00000000-0000-4000-8000-000000000001');
RESET ROLE;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a)<>:'a10','existing writer needs no metadata grant');
BEGIN;
ALTER TABLE public.platform_outputs DISABLE TRIGGER home5098_u;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a) IS NULL,'disabled trigger coverage fails closed');
ROLLBACK;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a) IS NOT NULL,'transactional DDL rollback restores coverage');
BEGIN;
DELETE FROM studio_home_revision_5098.stripes WHERE stripe=0;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a) IS NULL,'missing metadata fails closed');
ROLLBACK;
BEGIN;
DELETE FROM studio_home_revision_5098.stripes WHERE stripe=0 AND slot=studio_home_revision_5098.profile_slot('00000000-0000-4000-8000-000000000001');
SELECT test_assert(public.studio_home_scoped_revision_5098(:a) IS NULL AND public.studio_home_scoped_revision_5098(:b) IS NOT NULL,'missing selected cell fails closed without poisoning unrelated scope');
ROLLBACK;
-- Safe fallback tested inside rollback to preserve fixture for concurrency.
BEGIN ISOLATION LEVEL REPEATABLE READ;
INSERT INTO public.platform_outputs(content_profile_id) VALUES ('00000000-0000-4000-8000-000000000001');
SELECT test_assert(public.studio_home_scoped_revision_5098(:a) IS NULL,'unsupported isolation quarantines without rejecting business write');
ROLLBACK;
SELECT test_assert(public.studio_home_scoped_revision_5098(:a) IS NOT NULL,'quarantine rollback not committed');
-- Baseline query plan executed only in this disposable service, not production.
EXPLAIN (ANALYZE,BUFFERS,FORMAT TEXT) SELECT public.studio_home_scoped_revision_5098(:a);
