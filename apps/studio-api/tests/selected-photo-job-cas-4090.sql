\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.idea_candidates(
 id uuid PRIMARY KEY, content_profile_id uuid NOT NULL,status text NOT NULL,
 production_mode text,production_source text,payload jsonb NOT NULL);
CREATE TABLE public.production_requests(
 id uuid PRIMARY KEY, idea_candidate_id uuid REFERENCES public.idea_candidates(id),
 airtable_record_id text, production_notes text, request_status text NOT NULL,
 production_job jsonb NOT NULL DEFAULT '{}',updated_at timestamptz NOT NULL DEFAULT now());
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT,UPDATE ON public.idea_candidates,public.production_requests TO service_role;
\ir ../migrations/20261206_selected_photo_job_cas_4090.sql
INSERT INTO public.idea_candidates VALUES ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','Promoted',NULL,'idea',
 '{"Studio_Selected_VO_Receipt":{"schema":"studio.selected-vo.1","request_id":"rec00000000000001","actor_id":"rec00000000000004","accepted_at":"2026-12-06T00:00:00Z","selection_revision":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","selected_ids":["rec00000000000002","rec00000000000003"]}}');
INSERT INTO public.production_requests(id,idea_candidate_id,airtable_record_id,production_notes,request_status)
 VALUES ('10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','rec00000000000001',
 E'[selected-vo-intake.1] rec00000000000002,rec00000000000003\n[selected-vo-revision.1] aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Promoted');
DO $test$
BEGIN
 IF has_function_privilege('anon','public.studio_4090_selected_photo_job_cas(uuid,text,jsonb,uuid,uuid,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_job_cas(uuid,text,jsonb,uuid,uuid,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_job_cas(uuid,text,jsonb,uuid,uuid,jsonb,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE r public.production_requests; i public.idea_candidates; receipt jsonb; first_job jsonb; next_job jsonb; n integer;
BEGIN
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 receipt:=i.payload->'Studio_Selected_VO_Receipt';
 first_job:='{"schema_version":"studio.production-job.1","job_id":"spj-aaaaaaaaaaaa","step":"themes","attempt":1,"updated_at":"2026-12-06T00:00:00Z","selected_photo_identity":{"selection_revision":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","production_request_id":"rec00000000000001","selected_ids":["rec00000000000002","rec00000000000003"]}}';
 next_job:=first_job||'{"step":"audio"}';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_job_cas(r.id,r.production_notes,r.production_job,i.id,i.content_profile_id,receipt,first_job);
 IF n<>1 THEN RAISE EXCEPTION 'initial job not committed'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_job_cas(r.id,r.production_notes,r.production_job,i.id,i.content_profile_id,receipt,next_job);
 IF n<>0 THEN RAISE EXCEPTION 'stale empty checkpoint won'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_job_cas(r.id,r.production_notes,first_job,i.id,i.content_profile_id,receipt,next_job||'{"job_id":"spj-bbbbbbbbbbbb"}');
 IF n<>0 THEN RAISE EXCEPTION 'replacement job id accepted'; END IF;
 UPDATE public.idea_candidates SET payload=payload||'{"Studio_Hold_At":"2026-12-06T00:02:00Z"}';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_job_cas(r.id,r.production_notes,first_job,i.id,i.content_profile_id,receipt,next_job);
 IF n<>0 THEN RAISE EXCEPTION 'held Idea admitted'; END IF;
 UPDATE public.idea_candidates SET payload=payload-'Studio_Hold_At';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_job_cas(r.id,r.production_notes,first_job,i.id,i.content_profile_id,receipt||'{"selection_revision":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}',next_job);
 IF n<>0 THEN RAISE EXCEPTION 'wrong receipt accepted'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_job_cas(r.id,r.production_notes,first_job,i.id,i.content_profile_id,receipt,next_job);
 IF n<>1 THEN RAISE EXCEPTION 'exact checkpoint not advanced'; END IF;
 IF (SELECT production_job FROM public.production_requests WHERE id=r.id) IS DISTINCT FROM next_job THEN RAISE EXCEPTION 'wrong persisted checkpoint'; END IF;
END $test$;
