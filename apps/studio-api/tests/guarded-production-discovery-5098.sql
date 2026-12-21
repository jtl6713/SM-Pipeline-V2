-- Disposable PostgreSQL only. No production credentials or rows.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.idea_candidates(id uuid PRIMARY KEY,airtable_record_id text UNIQUE NOT NULL,status text,payload jsonb);
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text UNIQUE NOT NULL,request_status text,production_notes text,production_job jsonb,publish_status jsonb,created_at timestamptz,updated_at timestamptz,idea_candidate_id uuid REFERENCES public.idea_candidates(id));
\ir ../migrations/20261218_guarded_production_discovery.sql
\ir ../migrations/20261220_native_selected_guarded_discovery.sql
\ir ../migrations/20261220_guarded_committed_parent_discovery.sql
INSERT INTO public.idea_candidates VALUES
 ('00000000-0000-0000-0000-000000000001','rec00000000000001','Promoted','{"Promoted_Content_Record_ID":"rec00000000000002","Content Items":["rec00000000000002"]}'),
 ('00000000-0000-0000-0000-000000000002','rec00000000000003','Approved','{}'),
 ('00000000-0000-0000-0000-000000000003','rec00000000000004','Promoted','{"Promoted_Content_Record_ID":"rec00000000000005","Content Items":["rec00000000000006"]}');
-- A selected-heavy population with overlapping library rows; the ordinary
-- and library lanes must still receive their own independent eight slots.
INSERT INTO public.production_requests
SELECT ('10000000-0000-0000-0000-'||lpad(g::text,12,'0'))::uuid,'rec'||lpad(g::text,14,'0'),'Submitted',
 CASE WHEN g<=4 OR g BETWEEN 101 AND 110 THEN 'origin=autonomous cited_trend=library fixture'
      WHEN g BETWEEN 201 AND 210 THEN 'origin=autonomous' ELSE 'selected-only' END,
 jsonb_build_object('step','stamp','route','uploaded:photo_sequence') ||
 CASE WHEN g<=10 THEN '{"selected_photo_identity":{"v":1}}'::jsonb ELSE '{}'::jsonb END,
 jsonb_build_object('Active',true,'Studio_Approval_Recovery_Last_Attempt_At',lpad(g::text,4,'0')),
 now(),now(),'00000000-0000-0000-0000-000000000001'
FROM generate_series(1,210) g WHERE g<=10 OR g BETWEEN 101 AND 110 OR g BETWEEN 201 AND 210;
-- An earlier-ranked test row is ineligible.
INSERT INTO public.production_requests VALUES('10000000-0000-0000-0000-000000000999','rec00000000000999','Submitted','origin=autonomous',
 '{"step":"stamp","route":"uploaded:photo_sequence","selected_photo_identity":true}','{"Active":true,"Test_Run_ID":"test"}',now(),now(),NULL);
UPDATE public.production_requests SET publish_status=publish_status||jsonb_build_object('UnrelatedReceipt',repeat('x',16000),'Submitted_At','2026-12-18T00:00Z','idea_candidate_airtable_id','rec00000000000001'), production_job=production_job||jsonb_build_object('UnrelatedManifest',repeat('y',16000),'job_id','spj','schema_version','studio.production-job.1','heal',jsonb_build_object('recovery_class','review_required','unrelated',repeat('z',16000)));
DO $$
DECLARE result jsonb; ids text[]; expected text[];
BEGIN
 IF has_function_privilege('anon','public.studio_guarded_production_discovery()','EXECUTE') OR
    has_function_privilege('authenticated','public.studio_guarded_production_discovery()','EXECUTE') OR
    NOT has_function_privilege('service_role','public.studio_guarded_production_discovery()','EXECUTE') THEN
  RAISE EXCEPTION 'bad execute grants';
 END IF;
 result:=public.studio_guarded_production_discovery();
 SELECT array_agg(v->>'airtable_record_id' ORDER BY ord) INTO ids FROM jsonb_array_elements(result) WITH ORDINALITY AS a(v,ord);
 SELECT array_agg('rec'||lpad(g::text,14,'0') ORDER BY g) INTO expected
 FROM (SELECT generate_series(1,8) g UNION ALL SELECT generate_series(101,104) UNION ALL SELECT generate_series(201,208)) a;
 IF ids IS DISTINCT FROM expected THEN RAISE EXCEPTION 'lane fairness or dedup mismatch: %',ids; END IF;
 IF result->0->'idea_candidates'->>'airtable_record_id'<>'rec00000000000001'
   OR result->5->'idea_candidates' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'embed precedence changed'; END IF;
 IF result->0->'publish_status' ? 'UnrelatedReceipt' OR result->0->'production_job' ? 'UnrelatedManifest'
    OR result->0->'production_job'->'heal' ? 'unrelated' THEN RAISE EXCEPTION 'wide receipt transferred'; END IF;
 IF result->0->'publish_status'->>'Submitted_At'<>'2026-12-18T00:00Z'
    OR result->0->'production_job'->>'job_id'<>'spj'
    OR result->0->'production_job'->'heal'->>'recovery_class'<>'review_required' THEN RAISE EXCEPTION 'ownership proof missing'; END IF;
 IF octet_length(result::text)>32768 THEN RAISE EXCEPTION 'fixture byte budget exceeded'; END IF;
 IF jsonb_array_length(result)<>20 THEN RAISE EXCEPTION 'unexpected count'; END IF;
END $$;
TRUNCATE public.production_requests;
DO $$ BEGIN IF public.studio_guarded_production_discovery() <> '[]'::jsonb THEN RAISE EXCEPTION 'empty discovery mismatch'; END IF; END $$;

INSERT INTO public.production_requests VALUES('10000000-0000-0000-0000-000000000777','rec00000000000777','Submitted',E'origin=prepare-to-review\n\nowner direction','{"step":"stamp","route":"uploaded:photo_sequence","detail":"Waiting for complete committed platform destination handoff"}','{"Active":true}',now(),now(),'00000000-0000-0000-0000-000000000001');
DO $$ BEGIN IF jsonb_array_length(public.studio_guarded_production_discovery())<>1 THEN RAISE EXCEPTION 'native selected recovery undiscoverable'; END IF; END $$;

UPDATE public.production_requests SET publish_status=publish_status||jsonb_build_object('Studio_Approval_Recovery_Last_Attempt_At',to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
DO $$ BEGIN IF public.studio_guarded_production_discovery()<>'[]'::jsonb THEN RAISE EXCEPTION 'native selected cooldown ignored'; END IF; END $$;

-- No-parent stamp waits must never consume fanout discovery slots; oldest
-- eligible never-attempted request is picked ahead of continuously arriving newer ones.
TRUNCATE public.production_requests;
INSERT INTO public.production_requests
SELECT ('10000000-0000-0000-0000-'||lpad(g::text,12,'0'))::uuid,'rec'||lpad(g::text,14,'0'),'Submitted',
 'origin=autonomous','{"step":"stamp","route":"uploaded:photo_sequence"}','{"Active":true}',
 now() + g*interval '1 minute', now() + g*interval '1 minute',
 CASE WHEN g<=10 THEN '00000000-0000-0000-0000-000000000002'::uuid WHEN g=11 THEN '00000000-0000-0000-0000-000000000003'::uuid ELSE '00000000-0000-0000-0000-000000000001'::uuid END
FROM generate_series(1,22) g;
DO $$
DECLARE result jsonb;
BEGIN
 result:=public.studio_guarded_production_discovery();
 IF jsonb_array_length(result)<>8 OR result->0->>'airtable_record_id'<>'rec00000000000012' OR result->7->>'airtable_record_id'<>'rec00000000000019'
 THEN RAISE EXCEPTION 'parent-evidenced oldest-first lane mismatch: %', result; END IF;
END $$;
