-- #4324: one canonical transaction for a full-content revision and its receipt.
-- Deploy before the Worker which calls this RPC. No historical rows are repaired here.
BEGIN;
CREATE TABLE IF NOT EXISTS public.factory_revision_receipts_4324 (
  revision_id text PRIMARY KEY CHECK (revision_id ~ '^fpr-[a-f0-9]{32}$'),
  request_id uuid NOT NULL REFERENCES public.production_requests(id),
  request_record_id text NOT NULL,
  actor text NOT NULL CHECK (length(actor) BETWEEN 1 AND 300),
  feedback_sha256 text NOT NULL CHECK (feedback_sha256 ~ '^[a-f0-9]{64}$'),
  requested_output_ids text[] NOT NULL,
  output_ids text[] NOT NULL CHECK (cardinality(output_ids) BETWEEN 1 AND 20),
  producer_queued boolean NOT NULL,
  accepted_at timestamptz NOT NULL
);
ALTER TABLE public.factory_revision_receipts_4324 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.factory_revision_receipts_4324 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.factory_revision_receipts_4324 TO service_role;

CREATE OR REPLACE FUNCTION public.studio_4324_accept_factory_revision(
  p_expected_request jsonb,p_expected_outputs jsonb,p_parent_patch jsonb,
  p_output_review_notes jsonb,p_identity jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
 req public.production_requests%ROWTYPE;
 outrow public.platform_outputs%ROWTYPE;
 receipt public.factory_revision_receipts_4324%ROWTYPE;
 expected jsonb;
 next_job jsonb;
 next_notes text;
 next_bag jsonb;
 nonce text;
 request_record text;
 actor_id text;
 feedback_hash text;
 requested_ids text[];
 affected_ids text[] := ARRAY[]::text[];
 n integer := 0;
 stamp timestamptz := clock_timestamp();
 queued boolean;
BEGIN
 IF jsonb_typeof(p_expected_request) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_expected_outputs) IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_parent_patch) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_output_review_notes) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_identity) IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid atomic revision payload'); END IF;
 IF jsonb_array_length(p_expected_outputs) NOT BETWEEN 1 AND 20
 OR jsonb_typeof(p_identity->'requested_output_ids') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_parent_patch->'publish_status_patch') IS DISTINCT FROM 'object'
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid atomic revision scope'); END IF;
 nonce:=p_identity->>'revision_id';
 request_record:=p_identity->>'request_record_id';
 actor_id:=p_identity->>'actor';
 feedback_hash:=p_identity->>'feedback_sha256';
 IF coalesce(nonce,'') !~ '^fpr-[a-f0-9]{32}$'
 OR coalesce(request_record,'') !~ '^rec[A-Za-z0-9]{14}$'
 OR coalesce(length(actor_id),0) NOT BETWEEN 1 AND 300
 OR coalesce(feedback_hash,'') !~ '^[a-f0-9]{64}$'
 OR jsonb_array_length(p_identity->'requested_output_ids')>20
 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_identity->'requested_output_ids') a(v)
   WHERE v IS NULL OR v !~ '^rec[A-Za-z0-9]{14}$')
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid revision identity'); END IF;
 SELECT ARRAY(SELECT DISTINCT v FROM jsonb_array_elements_text(p_identity->'requested_output_ids') a(v) ORDER BY v)
 INTO requested_ids;
 -- A single parent lock serializes concurrent acceptance. Replays are checked
 -- before comparing the older snapshot, because accepted work may have advanced.
 SELECT p.* INTO req FROM public.production_requests p WHERE p.airtable_record_id=request_record FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','canonical request missing'); END IF;
 SELECT r.* INTO receipt FROM public.factory_revision_receipts_4324 r WHERE r.revision_id=nonce;
 IF FOUND THEN
  IF receipt.request_id IS DISTINCT FROM req.id OR receipt.actor IS DISTINCT FROM actor_id
  OR receipt.feedback_sha256 IS DISTINCT FROM feedback_hash
  OR receipt.requested_output_ids IS DISTINCT FROM requested_ids
  THEN RETURN jsonb_build_object('accepted',false,'reason','revision identity conflict'); END IF;
  RETURN jsonb_build_object('accepted',true,'revision_id',nonce,'request_record_id',request_record,
    'output_ids',receipt.output_ids,'producer_queued',receipt.producer_queued,'already_accepted',true);
 END IF;
 IF to_jsonb(req) IS DISTINCT FROM p_expected_request
 OR req.promoted_content_item_id IS NULL OR req.request_status IS DISTINCT FROM 'Promoted'
 OR coalesce(req.publish_status->>'Test_Run_ID','')<>''
 OR coalesce(req.production_job->>'step','') NOT IN ('','done','blocked','escalated')
 THEN RETURN jsonb_build_object('accepted',false,'reason','parent changed or production job is active'); END IF;
 -- Lock the content FK authority before locking all current outputs. A newly
 -- inserted output cannot silently extend this already verified package.
 PERFORM 1 FROM public.content_items c WHERE c.id=req.promoted_content_item_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('accepted',false,'reason','content missing'); END IF;
 FOR outrow IN SELECT o.* FROM public.platform_outputs o
   WHERE o.content_item_id=req.promoted_content_item_id
   AND coalesce(o.test_run_id,'')='' AND coalesce(o.output_status,'')<>'Skipped'
   ORDER BY o.id FOR UPDATE
 LOOP
  n:=n+1;
  IF n>20 OR coalesce(outrow.airtable_record_id,'') !~ '^rec[A-Za-z0-9]{14}$'
  OR outrow.airtable_record_id=ANY(affected_ids)
  THEN RETURN jsonb_build_object('accepted',false,'reason','output package identity changed'); END IF;
  SELECT a.v INTO expected FROM jsonb_array_elements(p_expected_outputs) a(v)
    WHERE a.v->>'id'=outrow.id::text;
  IF NOT FOUND OR to_jsonb(outrow) IS DISTINCT FROM expected
  THEN RETURN jsonb_build_object('accepted',false,'reason','output changed since review'); END IF;
  IF lower(coalesce(outrow.review_status,''))='approved'
  OR lower(coalesce(outrow.output_status,'')) IN ('approved for publishing','published','publishing','scheduled')
  OR lower(coalesce(outrow.publish_status,'')) IN ('ready to schedule','ready to publish','publishing','published','scheduled')
  OR outrow.published_at IS NOT NULL OR coalesce(outrow.platform_post_url,'')<>''
  OR coalesce(outrow.do_not_publish,false) OR coalesce(outrow.auto_publish_enabled,false)
  OR lower(coalesce(outrow.render_status,'')) IN ('rendering','waiting in render queue','queued')
  OR (coalesce(outrow.remotion_job_id,'')<>'' AND lower(coalesce(outrow.render_status,'')) NOT IN ('rendered','failed','error','needs changes'))
  THEN RETURN jsonb_build_object('accepted',false,'reason','protected or active output'); END IF;
  IF jsonb_typeof(p_output_review_notes->outrow.airtable_record_id) IS DISTINCT FROM 'string'
  THEN RETURN jsonb_build_object('accepted',false,'reason','review note missing'); END IF;
  affected_ids:=array_append(affected_ids,outrow.airtable_record_id);
 END LOOP;
 SELECT ARRAY(SELECT v FROM unnest(affected_ids) a(v) ORDER BY v) INTO affected_ids;
 IF n<>jsonb_array_length(p_expected_outputs) OR n<> (SELECT count(*) FROM jsonb_object_keys(p_output_review_notes))
 OR NOT (requested_ids <@ affected_ids)
 THEN RETURN jsonb_build_object('accepted',false,'reason','full-content output set changed'); END IF;
 -- Explicit creative-only whitelist; no generic row patch, schedule or provider fields.
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_parent_patch) a(k) WHERE k NOT IN
   ('production_notes','production_job','master_assets','master_asset_status','variant_status','variant_manifest','publish_status_patch'))
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_parent_patch->'publish_status_patch') a(k) WHERE k NOT IN
   ('Active','Submitted_At','Updated_At','Caption_Mode','Requested_Caption','Script_Mode','Requested_Script',
    'Video_Duration_Seconds','Voiceover_Mode','Studio_Master_Asset_Count','Studio_Master_Media_Assets',
    'Studio_Master_Asset_Status','Studio_Item4_State','Studio_Variant_Updated_At','Studio_Variant_Error'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','unsupported parent patch'); END IF;
 next_job:=p_parent_patch->'production_job';
 next_notes:=p_parent_patch->>'production_notes';
 next_bag:=p_parent_patch->'publish_status_patch';
 IF jsonb_typeof(next_job) IS DISTINCT FROM 'object' OR next_notes IS NULL OR length(next_notes)>100000
 OR (p_parent_patch ? 'master_assets' AND jsonb_typeof(p_parent_patch->'master_assets') IS DISTINCT FROM 'array')
 OR (p_parent_patch ? 'variant_manifest' AND jsonb_typeof(p_parent_patch->'variant_manifest') IS DISTINCT FROM 'object')
 THEN RETURN jsonb_build_object('accepted',false,'reason','invalid creative payload'); END IF;
 queued:=next_job<>'{}'::jsonb;
 IF queued AND (next_job->>'job_id' IS DISTINCT FROM nonce
 OR next_job->>'step' IS DISTINCT FROM 'themes' OR next_job->>'attempt' IS DISTINCT FROM '1'
 OR next_job->>'schema_version' IS DISTINCT FROM 'studio.production-job.1'
 OR jsonb_typeof(next_job->'previous_outputs') IS DISTINCT FROM 'array'
 OR NOT EXISTS(SELECT 1 FROM regexp_split_to_table(next_notes,E'\\r?\\n') a(line)
     WHERE line='[factory-producer-revision id='||nonce||' state=pending]'))
 THEN RETURN jsonb_build_object('accepted',false,'reason','producer job identity mismatch'); END IF;
 IF queued AND (SELECT ARRAY(SELECT a.v->>'id' FROM jsonb_array_elements(next_job->'previous_outputs') a(v) ORDER BY a.v->>'id'))
 IS DISTINCT FROM affected_ids
 THEN RETURN jsonb_build_object('accepted',false,'reason','producer job target mismatch'); END IF;
 -- No writes occur above this line. Every subsequent exception rolls back the
 -- parent, all child holds, trigger side effects and the receipt together.
 UPDATE public.production_requests p SET
  request_status='Draft',production_notes=next_notes,production_job=next_job,
  master_assets=CASE WHEN p_parent_patch ? 'master_assets' THEN p_parent_patch->'master_assets' ELSE p.master_assets END,
  master_asset_status=CASE WHEN p_parent_patch ? 'master_asset_status' THEN p_parent_patch->>'master_asset_status' ELSE p.master_asset_status END,
  variant_status=CASE WHEN p_parent_patch ? 'variant_status' THEN p_parent_patch->>'variant_status' ELSE p.variant_status END,
  variant_manifest=CASE WHEN p_parent_patch ? 'variant_manifest' THEN p_parent_patch->'variant_manifest' ELSE p.variant_manifest END,
  publish_status=coalesce(p.publish_status,'{}'::jsonb)||next_bag||
    jsonb_build_object('Active',true,'Submitted_At',NULL,'Updated_At',stamp),
  updated_at=stamp WHERE p.id=req.id RETURNING p.* INTO req;
 IF NOT FOUND OR req.request_status IS DISTINCT FROM 'Draft'
 OR req.production_notes IS DISTINCT FROM next_notes OR req.production_job IS DISTINCT FROM next_job
 THEN RAISE EXCEPTION 'Factory revision parent update not verified'; END IF;
 FOR outrow IN SELECT o.* FROM public.platform_outputs o
   WHERE o.content_item_id=req.promoted_content_item_id AND o.airtable_record_id=ANY(affected_ids)
   ORDER BY o.id
 LOOP
  UPDATE public.platform_outputs o SET
   output_status='Changes Requested',review_status='Changes Requested',
   render_status='Needs Changes',publish_status='Not Ready',do_not_publish=true,auto_publish_enabled=false,
   error_messages=coalesce(o.error_messages,'{}'::jsonb)||jsonb_build_object(
     'Review_Notes',p_output_review_notes->outrow.airtable_record_id,'Review_Decision_At',stamp),
   updated_at=stamp WHERE o.id=outrow.id RETURNING o.* INTO outrow;
  IF NOT FOUND OR outrow.output_status IS DISTINCT FROM 'Changes Requested'
  OR outrow.review_status IS DISTINCT FROM 'Changes Requested'
  OR outrow.render_status IS DISTINCT FROM 'Needs Changes'
  OR outrow.publish_status IS DISTINCT FROM 'Not Ready' OR outrow.do_not_publish IS DISTINCT FROM true
  OR outrow.auto_publish_enabled IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'Factory revision child update not verified'; END IF;
 END LOOP;
 INSERT INTO public.factory_revision_receipts_4324
  (revision_id,request_id,request_record_id,actor,feedback_sha256,requested_output_ids,output_ids,producer_queued,accepted_at)
 VALUES(nonce,req.id,request_record,actor_id,feedback_hash,requested_ids,affected_ids,queued,stamp);
 RETURN jsonb_build_object('accepted',true,'revision_id',nonce,'request_record_id',request_record,
  'output_ids',affected_ids,'producer_queued',queued,'already_accepted',false);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4324_accept_factory_revision(jsonb,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4324_accept_factory_revision(jsonb,jsonb,jsonb,jsonb,jsonb) TO service_role;
COMMIT;
