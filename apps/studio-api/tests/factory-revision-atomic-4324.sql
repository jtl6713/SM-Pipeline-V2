-- Hermetic PostgreSQL test. Run ONLY against the empty disposable CI service.
\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.content_items(id uuid PRIMARY KEY);
CREATE TABLE public.production_requests(
 id uuid PRIMARY KEY,airtable_record_id text UNIQUE NOT NULL,promoted_content_item_id uuid REFERENCES public.content_items,
 request_status text,production_notes text,production_job jsonb,publish_status jsonb,
 master_assets jsonb,master_asset_status text,variant_status text,variant_manifest jsonb,updated_at timestamptz
);
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY,airtable_record_id text UNIQUE NOT NULL,content_item_id uuid REFERENCES public.content_items,
 test_run_id text,output_status text,review_status text,render_status text,publish_status text,
 published_at timestamptz,platform_post_url text,do_not_publish boolean,auto_publish_enabled boolean,
 remotion_job_id text,error_messages jsonb,updated_at timestamptz
);
\ir ../migrations/20261207_factory_revision_atomic_4324.sql
INSERT INTO public.content_items VALUES('10000000-0000-0000-0000-000000000000');
INSERT INTO public.production_requests VALUES(
 '20000000-0000-0000-0000-000000000000','recRRRRRRRRRRRRRR','10000000-0000-0000-0000-000000000000',
 'Promoted','original','{"step":"done","job_id":"old"}','{"unrelated":"preserve"}','[]','Ready','Ready','{}',now()
);
INSERT INTO public.platform_outputs SELECT
 ('30000000-0000-0000-0000-00000000000'||n)::uuid,
 'rec'||repeat(n::text,14),'10000000-0000-0000-0000-000000000000',NULL,
 'Ready for Review','Review Sent','Rendered','Not Ready',NULL,NULL,false,false,'old-render',
 '{"unrelated":"preserve"}',now() FROM generate_series(1,2) n;
CREATE FUNCTION public.synthetic_fail_second_output() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.airtable_record_id='rec22222222222222' AND NEW.output_status='Changes Requested'
 AND current_setting('studio_test.fail_second',true)='on'
 THEN RAISE EXCEPTION 'synthetic second output failure'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER synthetic_fail_second BEFORE UPDATE ON public.platform_outputs
 FOR EACH ROW EXECUTE FUNCTION public.synthetic_fail_second_output();
DO $test$
DECLARE
 req jsonb; outs jsonb; parent_patch jsonb; ident jsonb; result jsonb;
 notes jsonb:='{"rec11111111111111":"first","rec22222222222222":"second"}';
 nonce text:='fpr-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
BEGIN
 IF has_function_privilege('anon','public.studio_4324_accept_factory_revision(jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4324_accept_factory_revision(jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4324_accept_factory_revision(jsonb,jsonb,jsonb,jsonb,jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','public.factory_revision_receipts_4324','SELECT')
 THEN RAISE EXCEPTION 'receipt permissions unsafe'; END IF;
 SELECT to_jsonb(p) INTO req FROM public.production_requests p;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) INTO outs FROM public.platform_outputs o;
 ident:=jsonb_build_object('request_record_id','recRRRRRRRRRRRRRR','revision_id',nonce,'actor','operator@example.test',
  'feedback_sha256',repeat('a',64),'requested_output_ids',jsonb_build_array('rec11111111111111'));
 parent_patch:=jsonb_build_object('production_notes','original'||E'\n'||'[factory-producer-revision id='||nonce||' state=pending]',
  'production_job',jsonb_build_object('schema_version','studio.production-job.1','job_id',nonce,'step','themes','attempt',1,
   'previous_outputs',jsonb_build_array(jsonb_build_object('id','rec11111111111111'),jsonb_build_object('id','rec22222222222222'))),
  'publish_status_patch',jsonb_build_object('Requested_Caption','new caption'));
 -- A stale output snapshot is rejected with no write.
 UPDATE public.platform_outputs SET error_messages='{"changed":true}' WHERE airtable_record_id='rec22222222222222';
 result:=public.studio_4324_accept_factory_revision(req,outs,parent_patch,notes,ident);
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale snapshot accepted'; END IF;
 UPDATE public.platform_outputs SET error_messages='{"unrelated":"preserve"}' WHERE airtable_record_id='rec22222222222222';
 -- Exact current snapshot with an approved sibling must still reject.
 UPDATE public.platform_outputs SET review_status='Approved',output_status='Approved for Publishing',publish_status='Ready to Publish'
 WHERE airtable_record_id='rec22222222222222';
 SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) INTO outs FROM public.platform_outputs o;
 result:=public.studio_4324_accept_factory_revision(req,outs,parent_patch,notes,ident);
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'approved sibling reset'; END IF;
 UPDATE public.platform_outputs SET review_status='Review Sent',output_status='Ready for Review',publish_status='Not Ready',render_status='Rendering'
 WHERE airtable_record_id='rec22222222222222';
 SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) INTO outs FROM public.platform_outputs o;
 result:=public.studio_4324_accept_factory_revision(req,outs,parent_patch,notes,ident);
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'active render reset'; END IF;
 UPDATE public.platform_outputs SET render_status='Rendered' WHERE airtable_record_id='rec22222222222222';
 SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) INTO outs FROM public.platform_outputs o;
 -- Inject failure after parent and first child update; PostgreSQL must roll all back.
 PERFORM set_config('studio_test.fail_second','on',true);
 BEGIN
  PERFORM public.studio_4324_accept_factory_revision(req,outs,parent_patch,notes,ident);
  RAISE EXCEPTION 'expected injected error';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM IS DISTINCT FROM 'synthetic second output failure' THEN RAISE; END IF;
 END;
 IF (SELECT to_jsonb(p) FROM public.production_requests p) IS DISTINCT FROM req
 OR (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) FROM public.platform_outputs o) IS DISTINCT FROM outs
 OR EXISTS(SELECT 1 FROM public.factory_revision_receipts_4324)
 THEN RAISE EXCEPTION 'partial transaction survived rollback'; END IF;
 PERFORM set_config('studio_test.fail_second','off',true);
 result:=public.studio_4324_accept_factory_revision(req,outs,parent_patch,notes,ident);
 IF result->>'accepted' IS DISTINCT FROM 'true' OR result->>'revision_id' IS DISTINCT FROM nonce
 OR (SELECT count(*) FROM public.factory_revision_receipts_4324)<>1
 OR (SELECT count(*) FROM public.platform_outputs WHERE output_status='Changes Requested' AND do_not_publish AND NOT auto_publish_enabled)<>2
 OR (SELECT request_status FROM public.production_requests)<>'Draft'
 OR (SELECT publish_status->>'unrelated' FROM public.production_requests)<>'preserve'
 OR EXISTS(SELECT 1 FROM public.platform_outputs WHERE error_messages->>'unrelated'<>'preserve')
 THEN RAISE EXCEPTION 'atomic acceptance not verified: %',result; END IF;
 -- Lost response: replay with old snapshot after the job advanced, no new writes.
 UPDATE public.production_requests SET production_job=production_job||'{"step":"render"}';
 result:=public.studio_4324_accept_factory_revision(req,outs,parent_patch,notes,ident);
 IF result->>'already_accepted' IS DISTINCT FROM 'true'
 OR (SELECT production_job->>'step' FROM public.production_requests)<>'render'
 OR (SELECT count(*) FROM public.factory_revision_receipts_4324)<>1
 THEN RAISE EXCEPTION 'duplicate mutated accepted job'; END IF;
 result:=public.studio_4324_accept_factory_revision(req,outs,parent_patch,notes,ident||'{"actor":"different"}');
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'different actor replay accepted'; END IF;
 result:=public.studio_4324_accept_factory_revision(req,outs,parent_patch,notes,ident||'{"requested_output_ids":["rec22222222222222"]}');
 IF result->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'different targets replay accepted'; END IF;
 RAISE NOTICE '4324 atomic rollback, protected siblings, exact receipt, stale snapshot and replay passed';
END $test$;
