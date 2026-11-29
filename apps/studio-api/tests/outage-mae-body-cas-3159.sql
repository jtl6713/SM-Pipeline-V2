\set ON_ERROR_STOP on
-- Hermetic fixture database ONLY, not a production migration.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.content_profiles(id uuid PRIMARY KEY,airtable_record_id text NOT NULL);
CREATE TABLE public.platform_outputs(
  id uuid PRIMARY KEY,airtable_record_id text,content_profile_id uuid,content_item_id uuid,
  platform text,platform_output_type text,updated_at timestamptz,output_status text,review_status text,publish_status text,
  publish_method text,do_not_publish boolean,auto_publish_enabled boolean,test_run_id text,
  scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,
  published_at timestamptz,platform_post_url text,platform_publish_response jsonb,publish_next_retry_at timestamptz,
  asset_set_revision text,error_messages jsonb,render_status text,final_file_url text,publish_asset_url text,
  publish_hold_reason text,publish_hold_released_at timestamptz,publish_hold_set_at timestamptz,output_number integer
);
GRANT USAGE ON SCHEMA public TO service_role,anon,authenticated;
GRANT SELECT ON public.content_profiles TO service_role;
GRANT SELECT,UPDATE ON public.platform_outputs TO service_role;
\ir ../migrations/20261129_outage_mae_body_cas_3159.sql
DO $$
BEGIN
  IF has_function_privilege('anon','public.studio_3159_outage_mae_body_cas(jsonb,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.studio_3159_outage_mae_body_cas(jsonb,jsonb)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.studio_3159_outage_mae_body_cas(jsonb,jsonb)','EXECUTE')
  THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $$;
INSERT INTO public.content_profiles VALUES ('11111111-1111-4111-8111-111111111111','recBBBBBBBBBBBBBB');
INSERT INTO public.platform_outputs(id,airtable_record_id,content_profile_id,content_item_id,platform,platform_output_type,
  updated_at,output_status,review_status,publish_status,publish_method,do_not_publish,auto_publish_enabled,
  scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,asset_set_revision,error_messages,
  render_status,final_file_url,output_number)
VALUES('22222222-2222-4222-8222-222222222222','recAAAAAAAAAAAAAA','11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333','YouTube','YouTube Short',now()-interval '2 hours',
  'Approved for Publishing','Approved','Ready to Schedule','Automated',false,true,
  now()-interval '1 hour',now()-interval '1 hour',now()-interval '1 hour','revision-one',
  jsonb_build_object('Large_Metadata',repeat('x',20000),'SM_Factory_Supabase_Approval_Receipt',
    jsonb_build_object('authority','supabase','actor_provenance','authenticated_factory_submission','scheduled',true,
      'published',false,'output_record_id','recAAAAAAAAAAAAAA','profile_record_id','recBBBBBBBBBBBBBB',
      'output_number',9,'request_id','synthetic-request','approved_at',now()-interval '3 hours',
      'scheduled_for',now()-interval '1 hour','approval_actor_record_id','recCCCCCCCCCCCCCC')),
  'Rendered','https://example.invalid/video.mp4',9);
SET ROLE service_role;
DO $$
DECLARE
  expected jsonb; pending jsonb; patch jsonb; receipt jsonb; original_bag jsonb; target timestamptz:=now()+interval '2 hours';
  k constant text:='SM_3159_Outage_MAE_Receipt';
  changed integer;
BEGIN
  SELECT to_jsonb(o) INTO expected FROM public.platform_outputs o;
  original_bag:=expected->'error_messages';
  receipt:=jsonb_build_object('version','3159-outage-mae-v1','output_record_id',expected->>'airtable_record_id',
    'profile_record_id','recBBBBBBBBBBBBBB','platform','YouTube','output_type','YouTube Short',
    'original_approval_request_id','synthetic-request','original_approved_at',original_bag->'SM_Factory_Supabase_Approval_Receipt'->>'approved_at',
    'original_scheduled_at',expected->>'scheduled_post_date','planned_at',now(),'time_zone','America/Chicago',
    'scheduled_for',target,'state','pending_commit');
  patch:=jsonb_build_object('scheduled_post_date',target,'studio_scheduled_at',target,'youtube_scheduled_publish_at',target,
    'updated_at',now(),'error_messages',original_bag||jsonb_build_object(k,receipt));
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(expected-'error_messages',patch);
  IF changed<>0 THEN RAISE EXCEPTION 'incomplete expectation accepted'; END IF;
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(expected,patch||'{"do_not_publish":false}'::jsonb);
  IF changed<>0 THEN RAISE EXCEPTION 'extra patch accepted'; END IF;
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(expected,jsonb_set(patch,'{error_messages,Large_Metadata}','"changed"'));
  IF changed<>0 THEN RAISE EXCEPTION 'metadata rewrite accepted'; END IF;
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(expected,jsonb_set(patch,ARRAY['error_messages',k,'original_approval_request_id'],'"tampered"'));
  IF changed<>0 THEN RAISE EXCEPTION 'approval provenance rewrite accepted'; END IF;
  UPDATE public.platform_outputs SET error_messages=error_messages||'{"concurrent_provider_stamp":true}';
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(expected,patch);
  IF changed<>0 THEN RAISE EXCEPTION 'stale metadata CAS accepted'; END IF;
  UPDATE public.platform_outputs SET error_messages=original_bag,do_not_publish=true;
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(expected||'{"do_not_publish":true}',patch);
  IF changed<>0 THEN RAISE EXCEPTION 'hold bypassed'; END IF;
  UPDATE public.platform_outputs SET do_not_publish=false;
  IF (SELECT to_jsonb(o) FROM public.platform_outputs o) IS DISTINCT FROM expected THEN RAISE EXCEPTION 'negative tests mutated fixture'; END IF;
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(expected,patch);
  IF changed<>1 THEN RAISE EXCEPTION 'pending schedule CAS failed'; END IF;
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(expected,patch);
  IF changed<>0 THEN RAISE EXCEPTION 'stale replay accepted'; END IF;
  SELECT to_jsonb(o) INTO pending FROM public.platform_outputs o;
  patch:=jsonb_set(patch,ARRAY['error_messages',k,'state'],'"committed"');
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(pending,patch||jsonb_build_object('scheduled_post_date',target+interval '1 hour'));
  IF changed<>0 THEN RAISE EXCEPTION 'commit moved reservation'; END IF;
  SELECT count(*) INTO changed FROM public.studio_3159_outage_mae_body_cas(pending,patch);
  IF changed<>1 THEN RAISE EXCEPTION 'commit receipt CAS failed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.platform_outputs o WHERE o.scheduled_post_date=target
    AND o.error_messages->k->>'state'='committed' AND o.error_messages-k=original_bag
    AND o.review_status='Approved' AND NOT o.do_not_publish AND o.published_at IS NULL)
  THEN RAISE EXCEPTION 'final readback failed'; END IF;
END $$;
RESET ROLE;
SELECT 'outage MAE body CAS positive, negative and privilege tests passed' AS result;
