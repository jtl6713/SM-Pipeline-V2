-- PROPOSED bounded catalog preflight only. Do not execute before scope/safety review.
-- No operational rows, counts, stats, logs, provider usage or source scans.
BEGIN READ ONLY;
SET LOCAL statement_timeout='2s';
SET LOCAL lock_timeout='250ms';
WITH targets(name) AS (VALUES ('platform_outputs'),('idea_candidates'),('content_profiles'),('content_items'),('production_requests'),('carousel_slides'),('exception_recovery_messages')), rels AS (
 SELECT name,to_regclass('public.'||name) oid FROM targets
), required(rel,col,typ) AS (VALUES
 ('platform_outputs','content_profile_id','uuid'),('idea_candidates','content_profile_id','uuid'),
 ('content_profiles','id','uuid'),('content_profiles','airtable_record_id','text'),
 ('content_items','id','uuid'),('content_items','airtable_record_id','text'),('content_items','content_number','integer'),('content_items','content_title','text'),('content_items','content_profile_id','uuid'),('content_items','production_request_id','uuid'),
 ('production_requests','id','uuid'),('production_requests','idea_candidate_id','uuid'),('production_requests','request_status','text'),('production_requests','master_asset_status','text'),('production_requests','output_plan_status','text'),('production_requests','variant_status','text'),('production_requests','production_job','jsonb'),
 ('exception_recovery_messages','exception_signature','text')
), shape AS (
 SELECT r.rel,count(*) n,count(*) FILTER(WHERE a.attnum IS NOT NULL AND format_type(a.atttypid,NULL)=r.typ) valid,
 array_agg(r.col||':'||r.typ ORDER BY r.col) FILTER(WHERE a.attnum IS NULL OR format_type(a.atttypid,NULL)<>r.typ) invalid
 FROM required r JOIN rels l ON l.name=r.rel LEFT JOIN pg_attribute a ON a.attrelid=l.oid AND a.attname=r.col AND NOT a.attisdropped
 GROUP BY r.rel
)
SELECT r.name,c.relkind,c.relispartition,EXISTS(SELECT 1 FROM pg_inherits i WHERE i.inhparent=r.oid OR i.inhrelid=r.oid) AS inherited,EXISTS(SELECT 1 FROM pg_subscription_rel s WHERE s.srrelid=r.oid) AS incoming_logical_subscription,
 s.n AS required_columns,s.valid AS verified_columns,s.invalid,
 EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=r.oid AND t.tgname IN ('home5098_i','home5098_u','home5098_d','home5098_t')) AS name_conflict
FROM rels r LEFT JOIN pg_class c ON c.oid=r.oid LEFT JOIN shape s ON s.rel=r.name ORDER BY r.name;
-- Two exact computed column definitions, no data or function execution.
SELECT p.proname,p.provolatile,p.prosecdef,pg_get_function_identity_arguments(p.oid) AS args,pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN ('studio_home_overview_error_messages','studio_row_version')
 AND p.pronargs=1 AND p.proargtypes[0] IN ('public.platform_outputs'::regtype,'public.production_requests'::regtype);
SELECT EXISTS(SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attname='airtable_record_id' AND a.attnum=i.indkey[0]
 WHERE i.indrelid='public.content_profiles'::regclass AND i.indisvalid AND i.indisunique AND i.indnkeyatts=1 AND i.indpred IS NULL) AS indexed_profile_identity,
 to_regnamespace('studio_home_revision_5098') IS NULL AS candidate_schema_absent,
 to_regprocedure('public.studio_home_scoped_revision_5098(text[])') IS NULL AS candidate_rpc_absent;
ROLLBACK;
