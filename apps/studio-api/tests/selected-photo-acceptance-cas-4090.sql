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
\ir ../migrations/20261206_selected_photo_acceptance_cas_4090.sql
UPDATE public.production_requests SET master_asset_status='Ready',
 master_assets=(SELECT payload->'Studio_Selected_VO_Pending'->'preparation'->'assets' FROM public.idea_candidates),
 production_notes='[timed-script] {"duration_seconds":12,"segments":[{"asset_id":"rec00000000000002","voiceover_text":"First photo","suggested_visual":"first"},{"asset_id":"rec00000000000003","voiceover_text":"Second photo","suggested_visual":"second"}]}'||E'\n'||production_notes,
 publish_status=publish_status||'{"Requested_Script":"First photo Second photo"}';
DO $test$
BEGIN
 IF has_function_privilege('anon','public.studio_4090_selected_photo_acceptance_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4090_selected_photo_acceptance_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4090_selected_photo_acceptance_cas(uuid,jsonb,uuid,timestamptz,jsonb,jsonb,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected grants'; END IF;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE r public.production_requests; i public.idea_candidates; pending jsonb; notes text; n integer;
BEGIN
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT * INTO STRICT i FROM public.idea_candidates;
 pending:=i.payload->'Studio_Selected_VO_Pending';
 notes:='origin=prepare-to-review'||E'\n'||r.production_notes||E'\nez-photo-wait=off\nidea-vo-timeline=1';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_acceptance_cas(r.id,to_jsonb(r),i.id,i.updated_at,i.payload,pending,replace(notes,'First photo','Changed narration'),'config');
 IF n<>0 THEN RAISE EXCEPTION 'changed narration admitted'; END IF;
 UPDATE public.idea_candidates SET payload=payload||'{"Studio_Hold_At":"2026-12-06T00:00:00Z"}';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_acceptance_cas(r.id,to_jsonb(r),i.id,i.updated_at,i.payload,pending,notes,'config');
 IF n<>0 THEN RAISE EXCEPTION 'held Idea admitted'; END IF;
 UPDATE public.idea_candidates SET payload=payload-'Studio_Hold_At';
 UPDATE public.production_requests SET publish_status=publish_status||'{"changed":true}';
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_acceptance_cas(r.id,to_jsonb(r),i.id,i.updated_at,i.payload,pending,notes,'config');
 IF n<>0 THEN RAISE EXCEPTION 'stale draft admitted'; END IF;
 SELECT * INTO STRICT r FROM public.production_requests;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_acceptance_cas(r.id,to_jsonb(r),i.id,i.updated_at,i.payload,pending,notes,'config');
 IF n<>1 THEN RAISE EXCEPTION 'exact acceptance rejected'; END IF;
 IF EXISTS(SELECT 1 FROM public.production_requests WHERE request_status<>'Ready' OR production_notes IS DISTINCT FROM notes OR production_job<>'{}' OR publish_status->>'preserve'<>'original')
 OR EXISTS(SELECT 1 FROM public.idea_candidates WHERE status<>'Approved' OR payload->'Studio_Selected_VO_Pending'<>'null'::jsonb
 OR payload->'Studio_Selected_VO_Receipt'->>'selection_revision' IS DISTINCT FROM pending->>'selection_revision')
 THEN RAISE EXCEPTION 'atomic Ready/acceptance missing'; END IF;
 SELECT count(*) INTO n FROM public.studio_4090_selected_photo_acceptance_cas(r.id,to_jsonb(r),i.id,i.updated_at,i.payload,pending,notes,'config');
 IF n<>0 THEN RAISE EXCEPTION 'stale replay accepted'; END IF;
END $test$;
