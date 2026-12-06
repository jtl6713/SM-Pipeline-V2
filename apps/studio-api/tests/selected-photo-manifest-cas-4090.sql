\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.content_profiles(id uuid PRIMARY KEY,airtable_record_id text);
CREATE TABLE public.idea_candidates(id uuid PRIMARY KEY,airtable_record_id text,content_profile_id uuid,status text,production_mode text,production_source text,payload jsonb,updated_at timestamptz DEFAULT now());
CREATE TABLE public.production_requests(id uuid PRIMARY KEY,airtable_record_id text,idea_candidate_id uuid REFERENCES public.idea_candidates(id),production_notes text,request_status text,production_job jsonb DEFAULT '{}',promoted_content_item_id uuid,master_assets jsonb DEFAULT '[]',master_asset_status text,publish_status jsonb DEFAULT '{}',output_plan_status text,output_plan jsonb DEFAULT '{}',variant_status text,variant_manifest jsonb DEFAULT '{}',updated_at timestamptz DEFAULT now());
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT,UPDATE ON public.idea_candidates,public.production_requests,public.content_profiles TO service_role;
\ir ../migrations/20261206_selected_photo_manifest_cas_4090.sql
INSERT INTO public.content_profiles VALUES ('10000000-0000-4000-8000-000000000002','rec00000000000005');
INSERT INTO public.idea_candidates(id,airtable_record_id,content_profile_id,status,production_source,payload) VALUES ('10000000-0000-4000-8000-000000000001','rec00000000000004','10000000-0000-4000-8000-000000000002','Generated','idea',
 '{"Studio_Selected_VO_Pending":{"schema":"studio.selected-vo.pending.1","status":"queued","idea_id":"rec00000000000004","profile_id":"rec00000000000005","actor_id":"rec00000000000006","id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","selection_revision":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","selected_ids":["rec00000000000002","rec00000000000003"],"preparation":{"schema":"studio.selected-vo.preparation.1","revision":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","request_id":"rec00000000000001","assets":[{"id":"a","order":1,"media_asset_record_id":"rec00000000000002","google_drive_file_id":"drive-a","media_kind":"photo","authoritative_storage":"google_drive"},{"id":"b","order":2,"media_asset_record_id":"rec00000000000003","google_drive_file_id":"drive-b","media_kind":"photo","authoritative_storage":"google_drive"}]}}}');
INSERT INTO public.production_requests(id,airtable_record_id,idea_candidate_id,production_notes,request_status,publish_status) VALUES ('10000000-0000-4000-8000-000000000003','rec00000000000001','10000000-0000-4000-8000-000000000001',E'[selected-vo-intake.1] rec00000000000002,rec00000000000003\n[selected-vo-revision.1] aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Draft','{"preserve":"original"}');
DO $test$
BEGIN
 IF has_function_privilege('anon','public.studio_4090_selected_photo_manifest_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_manifest_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_manifest_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE r public.production_requests; i public.idea_candidates; p jsonb; a jsonb; n integer;
BEGIN
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 p:=i.payload->'Studio_Selected_VO_Pending'; a:=p->'preparation'->'assets';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_manifest_cas(r.id,to_jsonb(r),i.id,i.updated_at,p,jsonb_build_array(a->0));
 IF n<>0 THEN RAISE EXCEPTION 'partial manifest admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_manifest_cas(r.id,to_jsonb(r),i.id,i.updated_at,p,jsonb_build_array(a->1,a->0));
 IF n<>0 THEN RAISE EXCEPTION 'reordered manifest admitted'; END IF;
 UPDATE public.idea_candidates SET payload=payload||'{"Studio_Hold_At":"2026-12-06T00:00:00Z"}';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_manifest_cas(r.id,to_jsonb(r),i.id,i.updated_at,p,a);
 IF n<>0 THEN RAISE EXCEPTION 'held Idea admitted'; END IF;
 UPDATE public.idea_candidates SET payload=payload-'Studio_Hold_At';
 UPDATE public.production_requests SET publish_status=publish_status||'{"newer_edit":true}';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_manifest_cas(r.id,to_jsonb(r),i.id,i.updated_at,p,a);
 IF n<>0 THEN RAISE EXCEPTION 'stale request admitted'; END IF;
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_manifest_cas(r.id,to_jsonb(r),i.id,i.updated_at,p,a);
 IF n<>1 THEN RAISE EXCEPTION 'exact complete manifest rejected'; END IF;
 IF EXISTS(SELECT 1 FROM public.production_requests WHERE request_status<>'Draft' OR master_assets IS DISTINCT FROM a OR publish_status->>'preserve'<>'original')
 OR EXISTS(SELECT 1 FROM public.idea_candidates WHERE payload IS DISTINCT FROM i.payload OR status<>'Generated')
 THEN RAISE EXCEPTION 'unexpected acceptance or loss of fields'; END IF;
END $test$;
