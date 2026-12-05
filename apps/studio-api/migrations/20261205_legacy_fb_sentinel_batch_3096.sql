-- #3096 exact ten legacy pre-init missing-slideshow-URL skips. Provider
-- cohort run 47464898922 found no positive receipt; nonpublication NOT proved.
-- Keep original evidence and 2099 fence until existing atomic MAE commits.
-- This migration installs a bounded contract; it does not mutate any output.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_legacy_fb_sentinel_valid(p_row public.platform_outputs,p_evidence jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT coalesce(
 EXISTS(SELECT 1 FROM (VALUES
 (3694,'rec7ZzKmKkikllcKY','recT2rbKX3MF7cVFU'),
 (4012,'recG89hWRUOc5aPAL','recT2rbKX3MF7cVFU'),
 (4144,'rec2VPxcum4SHsiZK','recT2rbKX3MF7cVFU'),
 (4742,'recWnOCxpMir77Nvc','recgtK8Z7eNADNtVy'),
 (4957,'recO9EfwXTIHcgjY8','recpNlNn6U6eq0M9r'),
 (5307,'recbmmosIe4MmcugT','recpNlNn6U6eq0M9r'),
 (5313,'recjp4TC0oUU7gUMj','recpNlNn6U6eq0M9r'),
 (5379,'reclCIZTWxKRtRKeR','recF7UAn0LkMZZrWZ'),
 (5570,'recPISIIpQO1KkoUS','recpNlNn6U6eq0M9r'),
 (5595,'recQSo502EBsWpKfw','recpNlNn6U6eq0M9r')
 ) s(n,rid,profile) JOIN public.content_profiles cp ON cp.id=p_row.content_profile_id AND cp.airtable_record_id=s.profile
 WHERE s.n=p_row.output_number AND s.rid=p_row.airtable_record_id AND p_evidence->>'profile_record_id'=s.profile)
 AND p_evidence->'legacy_fb_sentinel'='{"provider_audit_run":"47464898922","original_retry_at":"2099-01-01T00:00:00Z","provider_scan_nonpublication_proved":false}'::jsonb
 AND p_row.publish_next_retry_at='2099-01-01T00:00:00Z'::timestamptz
 AND p_row.platform='Facebook' AND p_row.platform_output_type='Facebook Reel' AND p_row.publish_status='Ready to Publish'
 AND p_row.render_status='Rendered' AND p_row.aspect_ratio='9:16'
 AND p_row.error_messages->>'Backlog_Prep_20261120_Prior_Retry_At'=''
 AND p_row.error_messages->>'Studio_Publish_Dispatch_Note'='overdue-rescue: skipped: missing_slideshow_public_url'
 AND p_row.error_messages->>'FB_Slideshow_Status'='Video Ready'
 AND nullif(p_row.publish_asset_url,'') IS NOT NULL AND p_row.error_messages->>'FB_Slideshow_Public_URL'=p_row.publish_asset_url
 AND nullif(p_row.error_messages->>'Publish_Error_Stage','') IS NULL AND nullif(p_row.error_messages->>'Publish_Error_Message','') IS NULL
 AND p_row.error_messages->'Studio_Overdue_Provider_Lane_V2_20261120' @> '{"lane":"prior_dispatch_no_exact_remote_id","new_upload_authorized":false,"provider_visibility_proven":false}'::jsonb
 AND p_row.error_messages->'Studio_Overdue_Evidence_Audit_20261120' @> '{"category":"prior_dispatch_without_confirmed_remote_publication","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false}'::jsonb,false)
$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_legacy_fb_sentinel_valid(public.platform_outputs,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_legacy_fb_sentinel_valid(public.platform_outputs,jsonb) TO service_role;
DO $patch$
DECLARE target regprocedure; def text; changed text;
 old_guard constant text:='OR locked_row.publish_next_retry_at>now()';
 qualify_guard constant text:='OR (locked_row.publish_next_retry_at>now() AND NOT public.studio_3096_legacy_fb_sentinel_valid(locked_row,p_evidence))';
 mae_guard constant text:=$s$OR (locked_row.publish_next_retry_at>now() AND NOT public.studio_3096_legacy_fb_sentinel_valid(locked_row,locked_row.error_messages->'Studio_3096_Historical_Qualification'))$s$;
 write_anchor constant text:='RETURN QUERY UPDATE public.platform_outputs o SET ';
 finalize_guard constant text:=$s$IF receipt->>'state'='committed' AND public.studio_3096_legacy_fb_sentinel_valid(locked_row,proof) AND proposed.scheduled_post_date<=now()+interval '30 minutes' THEN RETURN; END IF;
 RETURN QUERY UPDATE public.platform_outputs o SET publish_next_retry_at=CASE WHEN receipt->>'state'='committed' AND public.studio_3096_legacy_fb_sentinel_valid(locked_row,proof) THEN NULL ELSE locked_row.publish_next_retry_at END, $s$;
BEGIN
 target:='public.studio_3096_historical_qualify(jsonb,jsonb)'::regprocedure;
 def:=pg_get_functiondef(target::oid);
 IF strpos(def,qualify_guard)=0 THEN
   IF (length(def)-length(replace(def,old_guard,'')))<>length(old_guard) THEN RAISE EXCEPTION 'exact qualification cooldown predicate required'; END IF;
   changed:=replace(def,old_guard,qualify_guard); EXECUTE changed;
 END IF;
 target:='public.studio_3096_historical_mae_body_cas(jsonb,jsonb)'::regprocedure;
 def:=pg_get_functiondef(target::oid);
 IF strpos(def,mae_guard)=0 THEN
   IF (length(def)-length(replace(def,old_guard,'')))<>length(old_guard) OR (length(def)-length(replace(def,write_anchor,'')))<>length(write_anchor) THEN RAISE EXCEPTION 'exact historical MAE predicates required'; END IF;
   changed:=replace(replace(def,old_guard,mae_guard),write_anchor,finalize_guard); EXECUTE changed;
 ELSIF strpos(def,finalize_guard)=0 THEN RAISE EXCEPTION 'partial sentinel contract'; END IF;
END $patch$;
NOTIFY pgrst,'reload schema';
COMMIT;
