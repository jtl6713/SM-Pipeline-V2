-- Disposable PostgreSQL only; never execute against Studio production.
\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.content_items(id uuid PRIMARY KEY,content_profile_id uuid);
CREATE TABLE public.platform_outputs(
 id uuid PRIMARY KEY,airtable_record_id text UNIQUE,output_number int UNIQUE,content_item_id uuid,content_profile_id uuid,
 platform text,format text,output_title text,output_status text,review_status text,render_status text,publish_status text,
 do_not_publish boolean,auto_publish_enabled boolean,publish_retry_eligible boolean,studio_effective_voiceover_mode text,test_run_id text,
 publish_hold_reason text,publish_hold_source text,scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,
 published_at timestamptz,platform_post_url text,publish_next_retry_at timestamptz,youtube_stage text,tiktok_draft_status text,
 fb_publish_status text,ig_carousel_status text,platform_publish_response jsonb,output_caption text,output_hashtags text,
 final_file_url text,studio_preview_url text,publish_asset_url text,thumbnail_url text,remotion_job_id text,remotion_props jsonb,
 selected_assets jsonb,render_clip_list jsonb,creative_render_manifest jsonb,asset_set_revision text,error_messages jsonb,updated_at timestamptz
);
CREATE TABLE public.studio_render_claims_4403(output_id uuid,state text);
CREATE TABLE public.factory_scoped_mix_4324(output_id uuid,state text);
CREATE TABLE public.tiktok_handoff_claims(output_record_id text);
GRANT SELECT,UPDATE ON public.platform_outputs TO service_role;
GRANT SELECT ON public.content_items,public.studio_render_claims_4403,public.factory_scoped_mix_4324,public.tiktok_handoff_claims TO service_role;
\ir ../../../repair/sql/issue4891-review-narration-admission-candidate.sql
\ir ../../../repair/sql/issue4891-production-hold-provenance-candidate.sql
\ir ../../../repair/sql/issue4891-automated-rework-state-candidate.sql
-- Production parity for false-to-true hold acquisition (source/reason).
-- Mimic stamp_platform_output_publish_hold: an unchanged previous typed reason
-- is not considered newly supplied; the canonical error-bag provenance wins.
CREATE FUNCTION public.fixture_stamp_platform_output_publish_hold() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE supplied_reason text;
BEGIN
 IF NEW.do_not_publish IS TRUE AND OLD.do_not_publish IS DISTINCT FROM TRUE THEN
  supplied_reason:=nullif(btrim(NEW.publish_hold_reason),'');
  IF supplied_reason IS NOT DISTINCT FROM nullif(btrim(OLD.publish_hold_reason),'') THEN supplied_reason:=NULL; END IF;
  NEW.publish_hold_reason:=coalesce(supplied_reason,nullif(btrim(NEW.error_messages->>'Publish_Hold_Reason'),''),
    nullif(btrim(NEW.error_messages->>'Studio_Hold_Reason'),''),
    'System hold: creator did not provide a detailed reason');
  NEW.publish_hold_source:=coalesce(CASE WHEN NEW.publish_hold_source IS DISTINCT FROM OLD.publish_hold_source
    THEN nullif(btrim(NEW.publish_hold_source),'') END,nullif(btrim(NEW.error_messages->>'Publish_Hold_Source'),''),'pipeline');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER stamp_platform_output_publish_hold BEFORE UPDATE OF do_not_publish ON public.platform_outputs
 FOR EACH ROW EXECUTE FUNCTION public.fixture_stamp_platform_output_publish_hold();
-- Production #2563 parity: Meta Changes Requested without actual human
-- decision is rewritten to held In Production (do not fabricate a receipt).
CREATE FUNCTION public.fixture_meta_rework_provenance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.platform IN ('Instagram','Facebook')
   AND (NEW.output_status='Changes Requested' OR NEW.review_status='Changes Requested')
   AND NOT coalesce(NEW.error_messages?'SM_Factory_Held_Review_Receipt',false) THEN
  IF NEW.output_status='Changes Requested' THEN NEW.output_status:='In Production'; END IF;
  IF NEW.review_status='Changes Requested' THEN NEW.review_status:=NULL; END IF;
  NEW.do_not_publish:=true; NEW.auto_publish_enabled:=false; NEW.publish_retry_eligible:=false;
  NEW.error_messages:=coalesce(NEW.error_messages,'{}')||'{"SM_False_Changes_Requested_Recurrence_2563":{"publishing_authorized":false}}';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER zz_fixture_meta_rework_provenance BEFORE UPDATE ON public.platform_outputs
 FOR EACH ROW EXECUTE FUNCTION public.fixture_meta_rework_provenance();
INSERT INTO public.content_items VALUES('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
INSERT INTO public.platform_outputs(id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,format,output_title,
 output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,
 studio_effective_voiceover_mode,publish_hold_reason,publish_hold_source,scheduled_post_date,published_at,platform_post_url,platform_publish_response,
 output_caption,output_hashtags,final_file_url,studio_preview_url,publish_asset_url,thumbnail_url,remotion_job_id,
 remotion_props,selected_assets,render_clip_list,creative_render_manifest,asset_set_revision,error_messages,updated_at)
SELECT ('30000000-0000-4000-8000-00000000000'||n)::uuid,'rec'||repeat(n::text,14),13187+n,
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 CASE WHEN n=5 THEN 'TikTok' ELSE 'Instagram' END,'Story','K-Town Neon Night',
 CASE WHEN n=2 THEN 'Published' WHEN n=3 THEN 'In Production' ELSE 'Ready for Review' END,
 CASE WHEN n=2 THEN 'Approved' ELSE 'Review Sent' END,CASE WHEN n=3 THEN 'Blocked' ELSE 'Rendered' END,
 CASE WHEN n=2 THEN 'Published' ELSE 'Not Ready' END,n=3,false,false,'Yes',
 'Recovery fanout requires separate safety verification before publishing.','recovery_fanout',
 CASE WHEN n=4 THEN '2027-01-01T12:00:00Z'::timestamptz ELSE null END,
 CASE WHEN n=2 THEN now() ELSE null END,CASE WHEN n=2 THEN 'https://example.test/already-posted' ELSE null END,
 '{}'::jsonb,'K-Town in Chicago','#Chicago','https://example.test/final-'||n,'https://example.test/preview-'||n,
 'https://example.test/asset-'||n,'https://example.test/cover-'||n,'old-job-'||n,
 '{"old":true}','{"old":true}','[{"old":true}]','{"old":true}','r1','{"unrelated":"preserved"}','2026-12-17T23:52:19.525123Z'
FROM generate_series(1,7) n;
INSERT INTO public.tiktok_handoff_claims VALUES('rec55555555555555');
INSERT INTO public.studio_render_claims_4403 VALUES('30000000-0000-4000-8000-000000000006','attached');
UPDATE public.platform_outputs SET error_messages='{"Studio_Publish_Dispatch_Count":1}' WHERE output_number=13194;
DO $test$
DECLARE intent jsonb:='{"caption":"K-Town in Los Angeles","hashtags":"#LosAngeles","narration":"Explore Koreatown after dark."}';
 evidence jsonb; res jsonb; before_siblings jsonb; after_siblings jsonb; prior jsonb; before_parent jsonb; r record; n int;
 rev uuid:='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 profile uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; content uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 stamp timestamptz:='2026-12-17T23:52:19.525123Z';
BEGIN
 IF has_function_privilege('anon','public.studio_4891_stage_review_narration(uuid,text,int,uuid,uuid,timestamptz,text,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4891_review_narration_receipt(uuid)','EXECUTE')
 OR has_table_privilege('authenticated','public.factory_narration_correction_4891','SELECT')
 THEN RAISE EXCEPTION 'unsafe privileges'; END IF;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) INTO before_siblings FROM public.platform_outputs p WHERE output_number<>13188;
 SELECT jsonb_agg(to_jsonb(c)) INTO before_parent FROM public.content_items c;
 SELECT to_jsonb(p) INTO prior FROM public.platform_outputs p WHERE output_number=13188;
 -- Published, blocked, scheduled, TikTok already admitted, active renderer,
 -- and prior dispatch: all reject without a receipt.
 FOR n IN 2..7 LOOP
  evidence:=jsonb_build_object('outcome','confirmed_no_external_post','source','canonical_never_dispatched',
      'output_record_id','rec'||repeat(n::text,14),'observed_updated_at',stamp);
  res:=public.studio_4891_stage_review_narration(rev,'rec'||repeat(n::text,14),13187+n,profile,content,stamp,'operator',intent,evidence);
  IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'protected row % accepted',n; END IF;
 END LOOP;
 evidence:=jsonb_build_object('outcome','confirmed_no_external_post','source','canonical_never_dispatched',
    'output_record_id','rec11111111111111','observed_updated_at',stamp);
 res:=public.studio_4891_stage_review_narration(rev,'rec11111111111111',13188,profile,content,stamp,'operator',intent,
   evidence||'{"outcome":"unknown"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'ambiguous evidence accepted'; END IF;
 res:=public.studio_4891_stage_review_narration(rev,'rec11111111111111',13188,profile,content,stamp+interval '1 microsecond',
   'operator',intent,evidence||jsonb_build_object('observed_updated_at',stamp+interval '1 microsecond'));
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale expected stamp accepted'; END IF;
 -- A contradictory bag must not be silently overwritten on hold acquisition.
 UPDATE public.platform_outputs SET error_messages='{"unrelated":"preserved","Publish_Hold_Source":"conflict"}' WHERE output_number=13188;
 res:=public.studio_4891_stage_review_narration(rev,'rec11111111111111',13188,profile,content,stamp,'operator',intent,evidence);
 IF res->>'reason' IS DISTINCT FROM 'hold_provenance_unverified' THEN RAISE EXCEPTION 'conflicting provenance accepted'; END IF;
 UPDATE public.platform_outputs SET error_messages='{"unrelated":"preserved"}' WHERE output_number=13188;
 SET LOCAL ROLE service_role;
 res:=public.studio_4891_stage_review_narration(rev,'rec11111111111111',13188,profile,content,stamp,'operator',intent,evidence);
 IF res->>'accepted' IS DISTINCT FROM 'true' OR res->>'state' IS DISTINCT FROM 'held_pending_narration'
 THEN RAISE EXCEPTION 'eligible row refused: %',res; END IF;
 res:=public.studio_4891_review_narration_receipt(rev);
 IF res->>'verified' IS DISTINCT FROM 'true' OR res->>'publishing_authorized' IS DISTINCT FROM 'false'
 OR res ? 'intent' OR res->'intent_sha256'->>'narration' IS DISTINCT FROM encode(sha256(convert_to(intent->>'narration','UTF8')),'hex')
 THEN RAISE EXCEPTION 'readback refused: %',res; END IF;
 res:=public.studio_4891_stage_review_narration(rev,'rec11111111111111',13188,profile,content,stamp,'operator',intent,evidence);
 IF res->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'lost ack not idempotent'; END IF;
 res:=public.studio_4891_stage_review_narration(rev,'rec11111111111111',13188,profile,content,stamp,'operator',
   intent||'{"narration":"changed"}',evidence);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'changed replay accepted'; END IF;
 RESET ROLE;
 IF (SELECT count(*) FROM public.factory_narration_correction_4891)<>1 THEN RAISE EXCEPTION 'duplicate receipt'; END IF;
 SELECT * INTO r FROM public.platform_outputs WHERE output_number=13188;
 IF r.output_caption IS DISTINCT FROM prior->>'output_caption' OR r.output_hashtags IS DISTINCT FROM prior->>'output_hashtags'
 OR r.final_file_url IS DISTINCT FROM prior->>'final_file_url' OR r.remotion_job_id IS DISTINCT FROM prior->>'remotion_job_id'
 OR r.publish_hold_reason IS DISTINCT FROM prior->>'publish_hold_reason' OR r.publish_hold_source IS DISTINCT FROM prior->>'publish_hold_source'
 OR r.error_messages->>'unrelated' IS DISTINCT FROM 'preserved' OR NOT r.do_not_publish
 OR r.output_status IS DISTINCT FROM 'In Production' OR r.review_status IS NOT NULL
 OR r.error_messages?'SM_False_Changes_Requested_Recurrence_2563' OR r.error_messages?'SM_Factory_Held_Review_Receipt'
 THEN RAISE EXCEPTION 'old artifact, copy, or hold not retained'; END IF;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) INTO after_siblings FROM public.platform_outputs p WHERE output_number<>13188;
 IF before_siblings IS DISTINCT FROM after_siblings OR before_parent IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(c)) FROM public.content_items c)
 THEN RAISE EXCEPTION 'published or blocked sibling or parent mutated'; END IF;
 BEGIN
  UPDATE public.platform_outputs SET output_status='Ready for Review' WHERE output_number=13188;
  RAISE EXCEPTION 'ordinary Factory return succeeded without independent review';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.platform_outputs SET do_not_publish=false WHERE output_number=13188;
  RAISE EXCEPTION 'generic hold release succeeded';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.platform_outputs SET output_caption='pretend fixed' WHERE output_number=13188;
  RAISE EXCEPTION 'generic caption substitution succeeded';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.platform_outputs SET error_messages='{}' WHERE output_number=13188;
  RAISE EXCEPTION 'durable marker removal succeeded';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF public.studio_4891_review_narration_receipt(rev)->>'verified' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'fence lost'; END IF;
END $test$;
