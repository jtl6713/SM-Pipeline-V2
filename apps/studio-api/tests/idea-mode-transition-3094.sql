\set ON_ERROR_STOP on
-- Disposable CI database only. No production connection or secrets.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE TABLE public.content_profiles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), airtable_record_id text UNIQUE NOT NULL);
CREATE TABLE public.idea_candidates(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), airtable_record_id text UNIQUE NOT NULL,
 content_profile_id uuid REFERENCES public.content_profiles(id), status text, idea_summary text,
 payload jsonb, updated_at timestamptz NOT NULL, production_mode text, production_source text
);
CREATE TABLE public.production_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), idea_candidate_id uuid REFERENCES public.idea_candidates(id));
GRANT SELECT ON public.content_profiles,public.production_requests TO service_role;
GRANT SELECT,UPDATE ON public.idea_candidates TO service_role;
\ir ../migrations/20261130_idea_mode_transition_3094.sql
INSERT INTO public.content_profiles(airtable_record_id) VALUES ('recPPPPPPPPPPPPPP'),('recQQQQQQQQQQQQQQ');
INSERT INTO public.idea_candidates(airtable_record_id,content_profile_id,status,payload,updated_at)
SELECT k,p.id,st,jsonb_build_object('Candidate_Status',st,'Content_Profile',jsonb_build_array(p.airtable_record_id),
 'Production_Content_Type','Carousel','Asset_Readiness',readiness,'Studio_Candidate_Photo_Watch',jsonb_build_object('enabled',false),
 'Production_Config_Notes',notes),'2026-11-29T00:00:00Z'
FROM public.content_profiles p CROSS JOIN (VALUES
 ('recAAAAAAAAAAAAAA','Generated','Ready','ordinary'),
 ('recBBBBBBBBBBBBBB','On Hold','Needs new media','Shining Beyond Downtown'),
 ('recCCCCCCCCCCCCCC','Generated','Ready','[story-first-production.1]'),
 ('recDDDDDDDDDDDDDD','Generated','Ready','ordinary')) t(k,st,readiness,notes)
WHERE p.airtable_record_id='recPPPPPPPPPPPPPP';
INSERT INTO public.production_requests(idea_candidate_id) SELECT id FROM public.idea_candidates WHERE airtable_record_id='recDDDDDDDDDDDDDD';
DO $$ BEGIN
 IF has_function_privilege('anon','public.studio_transition_idea_mode_3094(text,text,text,text,timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_transition_idea_mode_3094(text,text,text,text,timestamptz)','EXECUTE')
 OR has_table_privilege('service_role','public.studio_idea_mode_audit','UPDATE')
 OR has_table_privilege('service_role','public.studio_idea_mode_audit','DELETE')
 OR has_table_privilege('authenticated','public.studio_idea_mode_audit','SELECT')
 THEN RAISE EXCEPTION 'Unexpected mode transition grants'; END IF;
END $$;
SET ROLE service_role;
DO $test$
DECLARE receipt jsonb; rev timestamptz:='2026-11-29T00:00:00Z'; newrev timestamptz;
 before_payload jsonb; before_hold jsonb; n integer; c record; denied boolean;
BEGIN
 SELECT payload INTO before_payload FROM public.idea_candidates WHERE airtable_record_id='recAAAAAAAAAAAAAA';
 SELECT payload INTO before_hold FROM public.idea_candidates WHERE airtable_record_id='recBBBBBBBBBBBBBB';
 FOR c IN SELECT * FROM (VALUES
 ('recAAAAAAAAAAAAAA','recQQQQQQQQQQQQQQ','manual',rev),
 ('recAAAAAAAAAAAAAA','recPPPPPPPPPPPPPP','manual',rev-interval '1 second'),
 ('recBBBBBBBBBBBBBB','recPPPPPPPPPPPPPP','automatic',rev),
 ('recCCCCCCCCCCCCCC','recPPPPPPPPPPPPPP','manual',rev),
 ('recDDDDDDDDDDDDDD','recPPPPPPPPPPPPPP','manual',rev)
 ) t(idea,profile,mode,revision)
 LOOP
  denied:=false;
  BEGIN
   PERFORM public.studio_transition_idea_mode_3094(c.idea,c.profile,'recRRRRRRRRRRRRRR',c.mode,c.revision);
  EXCEPTION WHEN no_data_found OR raise_exception THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Unsafe transition admitted for %',c.idea; END IF;
 END LOOP;
 SELECT count(*) INTO n FROM public.studio_idea_mode_audit;
 IF n<>0 THEN RAISE EXCEPTION 'Denied transition left audit'; END IF;
 receipt:=public.studio_transition_idea_mode_3094('recAAAAAAAAAAAAAA','recPPPPPPPPPPPPPP','recRRRRRRRRRRRRRR','manual',rev);
 newrev:=(receipt->>'revision')::timestamptz;
 IF receipt->>'production_mode'<>'manual' OR newrev<=rev OR receipt->>'audit_id' IS NULL THEN RAISE EXCEPTION 'Invalid manual receipt'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.studio_transition_idea_mode_3094('recAAAAAAAAAAAAAA','recPPPPPPPPPPPPPP','recRRRRRRRRRRRRRR','automatic',rev);
 EXCEPTION WHEN raise_exception THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Stale revision accepted'; END IF;
 receipt:=public.studio_transition_idea_mode_3094('recAAAAAAAAAAAAAA','recPPPPPPPPPPPPPP','recRRRRRRRRRRRRRR','automatic',newrev);
 IF receipt->>'production_mode'<>'automatic' THEN RAISE EXCEPTION 'Invalid automatic receipt'; END IF;
 receipt:=public.studio_transition_idea_mode_3094('recBBBBBBBBBBBBBB','recPPPPPPPPPPPPPP','recRRRRRRRRRRRRRR','manual',rev);
 IF NOT EXISTS(SELECT 1 FROM public.idea_candidates WHERE airtable_record_id='recBBBBBBBBBBBBBB' AND status='On Hold' AND payload=before_hold AND production_mode='manual')
 OR NOT EXISTS(SELECT 1 FROM public.idea_candidates WHERE airtable_record_id='recAAAAAAAAAAAAAA' AND status='Generated' AND payload=before_payload AND production_mode='automatic')
 THEN RAISE EXCEPTION 'Lifecycle or photo preference changed'; END IF;
 SELECT count(*) INTO n FROM public.studio_idea_mode_audit;
 IF n<>3 OR NOT EXISTS(SELECT 1 FROM public.studio_idea_mode_audit WHERE previous_mode='manual' AND next_mode='automatic' AND previous_revision=newrev)
 THEN RAISE EXCEPTION 'Incorrect audit history'; END IF;
END $test$;
RESET ROLE;
-- Prove the mode write rolls back if the audit insertion fails.
ALTER TABLE public.studio_idea_mode_audit ADD CONSTRAINT fixture_reject_actor CHECK(actor_record_id <> 'recZZZZZZZZZZZZZZ');
SET ROLE service_role;
DO $test$
DECLARE rev timestamptz; denied boolean:=false;
BEGIN
 SELECT updated_at INTO rev FROM public.idea_candidates WHERE airtable_record_id='recAAAAAAAAAAAAAA';
 BEGIN
  PERFORM public.studio_transition_idea_mode_3094('recAAAAAAAAAAAAAA','recPPPPPPPPPPPPPP','recZZZZZZZZZZZZZZ','manual',rev);
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied OR NOT EXISTS(SELECT 1 FROM public.idea_candidates WHERE airtable_record_id='recAAAAAAAAAAAAAA' AND updated_at=rev AND production_mode='automatic')
 THEN RAISE EXCEPTION 'Audit failure did not roll back mode write'; END IF;
END $test$;
RESET ROLE;
SELECT 'Idea mode CAS, lifecycle preservation, audit atomicity and grants passed' AS result;

-- #4615: exercise the actual forward migration after the original contract.
\ir ../migrations/20261216_idea_mode_media_preference_4615.sql
INSERT INTO public.idea_candidates(airtable_record_id,content_profile_id,status,payload,updated_at)
SELECT 'recEEEEEEEEEEEEEE',id,'Generated',
 jsonb_build_object('Candidate_Status','Generated','Content_Profile',jsonb_build_array(airtable_record_id),
 'Production_Content_Type','Feed Post','Asset_Readiness','Needs new media',
 'Studio_Candidate_Photo_Watch',jsonb_build_object('enabled',true),
 'Production_Config_Notes','ordinary'),'2026-11-29T00:00:00Z'
FROM public.content_profiles WHERE airtable_record_id='recPPPPPPPPPPPPPP';
DO $$ BEGIN
 IF has_function_privilege('anon','public.studio_transition_idea_mode_3094(text,text,text,text,timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_transition_idea_mode_3094(text,text,text,text,timestamptz)','EXECUTE')
 THEN RAISE EXCEPTION 'Forward migration widened RPC grants'; END IF;
END $$;
SET ROLE service_role;
DO $test$
DECLARE receipt jsonb; before_payload jsonb; rev timestamptz; denied boolean:=false;
BEGIN
 SELECT payload,updated_at INTO before_payload,rev FROM public.idea_candidates WHERE airtable_record_id='recEEEEEEEEEEEEEE';
 receipt:=public.studio_transition_idea_mode_3094('recEEEEEEEEEEEEEE','recPPPPPPPPPPPPPP','recRRRRRRRRRRRRRR','automatic',rev);
 IF receipt->>'production_mode'<>'automatic' OR receipt->>'audit_id' IS NULL
 OR NOT EXISTS(SELECT 1 FROM public.idea_candidates WHERE airtable_record_id='recEEEEEEEEEEEEEE' AND status='Generated' AND payload=before_payload AND production_mode='automatic')
 THEN RAISE EXCEPTION 'Historical acquisition preference or lifecycle was changed'; END IF;
 SELECT updated_at INTO rev FROM public.idea_candidates WHERE airtable_record_id='recBBBBBBBBBBBBBB';
 BEGIN
  PERFORM public.studio_transition_idea_mode_3094('recBBBBBBBBBBBBBB','recPPPPPPPPPPPPPP','recRRRRRRRRRRRRRR','automatic',rev);
 EXCEPTION WHEN raise_exception THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Forward migration released a lifecycle hold'; END IF;
END $test$;
RESET ROLE;
SELECT 'Forward #4615 RPC migration: preference independent of historical readiness, hold and grants preserved' AS result;
