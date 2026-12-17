-- Hermetic test: run only against the disposable PostgreSQL CI service.
\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.production_requests (
  id uuid PRIMARY KEY, airtable_record_id text, promoted_content_item_id uuid,
  request_status text, production_job jsonb
);
CREATE TABLE public.content_items (
  id uuid PRIMARY KEY, airtable_record_id text, production_request_id uuid,
  content_profile_id uuid, content_title text, extras jsonb, updated_at timestamptz
);
CREATE TABLE public.studio_4632_pinecrest_recovery_audit (parent_id uuid PRIMARY KEY,state text);
CREATE TABLE public.platform_outputs (
  id uuid PRIMARY KEY, output_number integer UNIQUE, airtable_record_id text UNIQUE,
  content_item_id uuid, content_profile_id uuid, platform text, studio_output_type text,
  output_status text, render_status text, review_status text, publish_status text,
  do_not_publish boolean, auto_publish_enabled boolean, production_approved_at timestamptz,
  scheduled_post_date timestamptz, studio_scheduled_at timestamptz, youtube_scheduled_publish_at timestamptz,
  published_at timestamptz, platform_post_url text, publish_hold_reason text, publish_hold_source text,
  test_run_id text, platform_publish_response jsonb, platform_publish_response_text text,
  output_caption text, final_file_url text, studio_preview_url text, thumbnail_url text,
  final_file_storage_status text, selected_clip_count integer, error_messages jsonb, updated_at timestamptz
);
\ir ../migrations/20261217_pinecrest_caption_4632.sql
INSERT INTO public.production_requests VALUES
 ('ea7acfc7-938d-44df-8068-72a76aedb64d','recAPc7latcrSRAI6','aa0ed831-ac8b-4324-8637-ac84e958e942',
  'Promoted','{"job_id":"spj-9a15d468284b","step":"done"}');
INSERT INTO public.content_items VALUES
 ('aa0ed831-ac8b-4324-8637-ac84e958e942','recVuxNADc4DJ6Zjb','ea7acfc7-938d-44df-8068-72a76aedb64d',
  '65e9071a-d2fd-4898-88a4-111bf8a3bfb5','Pinecrest: Miami''s Tropical Paradise',
  '{"Caption":"Showcase a lush botanical escape.","preserve":"yes"}',now());
INSERT INTO public.studio_4632_pinecrest_recovery_audit VALUES ('aa0ed831-ac8b-4324-8637-ac84e958e942','committed');
INSERT INTO public.platform_outputs
 (id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,studio_output_type,
  output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,
  output_caption,final_file_url,studio_preview_url,thumbnail_url,final_file_storage_status,selected_clip_count,error_messages,updated_at)
SELECT gen_random_uuid(),n,rid,'aa0ed831-ac8b-4324-8637-ac84e958e942','65e9071a-d2fd-4898-88a4-111bf8a3bfb5',platform,kind,
 'Ready for Review','Rendered','Review Sent','Not Ready',false,false,'Showcase a lush botanical escape.',
 'https://drive.google.com/file/d/example/view','https://media.chicagoshining.com/studio/previews/example.mp4',
 'https://media.chicagoshining.com/cover.jpg','Uploaded',clips,
 jsonb_build_object('Studio_Media_Contract_Receipt_JSON',jsonb_build_object(
  'proof','render_input_source_identity_plus_encoded_mix_probe','sha256',repeat('a',64),
  'preview_url','https://media.chicagoshining.com/studio/previews/example.mp4','drive_file_id','example',
  'r2_preview_proof',jsonb_build_object('sha256',repeat('a',64))),'other','preserve'),now()
FROM (VALUES
 (13224,'recJyehHEPGiJBE7Y','Facebook','Reel',8),
 (13225,'recl7NKC80xsAt2pn','TikTok','Video Draft',8),
 (13226,'recE47u9pDxfOUAnd','YouTube','Short',8),
 (13227,'recV3ERJX3Lhe1YnC','Instagram','Reel',8),
 (13228,'recAo98Ugi8Vi8oju','Instagram','Story',1),
 (13229,'rece5DXyHOWzJamru','Facebook','Story',1)
) AS s(n,rid,platform,kind,clips);
CREATE FUNCTION public.synthetic_caption_corruption() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_setting('studio_test.corrupt',true)='on' AND NEW.output_number=13227
 AND NEW.output_caption IS DISTINCT FROM OLD.output_caption THEN NEW.output_caption:='unexpected'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER synthetic_caption_corruption BEFORE UPDATE ON public.platform_outputs
FOR EACH ROW EXECUTE FUNCTION public.synthetic_caption_corruption();
CREATE FUNCTION public.test_pinecrest_caption_repair() RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.studio_4632_pinecrest_caption_repair('recAPc7latcrSRAI6','recVuxNADc4DJ6Zjb','spj-9a15d468284b',
 '[
   {"number":13224,"record_id":"recJyehHEPGiJBE7Y","platform":"Facebook","kind":"Reel","clips":8},
   {"number":13225,"record_id":"recl7NKC80xsAt2pn","platform":"TikTok","kind":"Video Draft","clips":8},
   {"number":13226,"record_id":"recE47u9pDxfOUAnd","platform":"YouTube","kind":"Short","clips":8},
   {"number":13227,"record_id":"recV3ERJX3Lhe1YnC","platform":"Instagram","kind":"Reel","clips":8},
   {"number":13228,"record_id":"recAo98Ugi8Vi8oju","platform":"Instagram","kind":"Story","clips":1},
   {"number":13229,"record_id":"rece5DXyHOWzJamru","platform":"Facebook","kind":"Story","clips":1}
 ]'::jsonb)
$$;
DO $test$
DECLARE r jsonb; before_rows jsonb; before_parent jsonb;
BEGIN
 IF has_function_privilege('anon','public.studio_4632_pinecrest_caption_repair(text,text,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4632_pinecrest_caption_repair(text,text,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4632_pinecrest_caption_repair(text,text,text,jsonb)','EXECUTE')
 OR has_table_privilege('service_role','public.studio_4632_pinecrest_caption_audit','UPDATE')
 THEN RAISE EXCEPTION 'caption repair privileges unsafe'; END IF;
 UPDATE public.production_requests SET production_job=production_job||'{"step":"render"}';
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'blocked' THEN RAISE EXCEPTION 'active producer accepted'; END IF;
 UPDATE public.production_requests SET production_job=production_job||'{"step":"done"}';
 UPDATE public.platform_outputs SET airtable_record_id='recOtherIdentity00' WHERE output_number=13224;
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'blocked' THEN RAISE EXCEPTION 'different family identity accepted'; END IF;
 UPDATE public.platform_outputs SET airtable_record_id='recJyehHEPGiJBE7Y' WHERE output_number=13224;
 UPDATE public.platform_outputs SET do_not_publish=true WHERE output_number=13227;
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'blocked' OR EXISTS(SELECT 1 FROM public.studio_4632_pinecrest_caption_audit)
 THEN RAISE EXCEPTION 'held output accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=false WHERE output_number=13227;
 UPDATE public.platform_outputs SET scheduled_post_date=now() WHERE output_number=13229;
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'blocked' THEN RAISE EXCEPTION 'scheduled output accepted'; END IF;
 UPDATE public.platform_outputs SET scheduled_post_date=NULL WHERE output_number=13229;
 UPDATE public.platform_outputs SET output_caption='Owner changed it' WHERE output_number=13228;
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'blocked' THEN RAISE EXCEPTION 'different user caption accepted'; END IF;
 UPDATE public.platform_outputs SET output_caption='Showcase a lush botanical escape.' WHERE output_number=13228;
 UPDATE public.platform_outputs SET production_approved_at=now() WHERE output_number=13225;
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'blocked' THEN RAISE EXCEPTION 'approved output accepted'; END IF;
 UPDATE public.platform_outputs SET production_approved_at=NULL WHERE output_number=13225;
 UPDATE public.platform_outputs SET platform_publish_response='{"status":"unknown"}' WHERE output_number=13225;
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'blocked' THEN RAISE EXCEPTION 'unreconciled provider attempt accepted'; END IF;
 UPDATE public.platform_outputs SET platform_publish_response=NULL WHERE output_number=13225;
 UPDATE public.platform_outputs SET error_messages='{}' WHERE output_number=13226;
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'blocked' THEN RAISE EXCEPTION 'missing media receipt accepted'; END IF;
 UPDATE public.platform_outputs SET error_messages=(SELECT error_messages FROM public.platform_outputs WHERE output_number=13224)
 WHERE output_number=13226;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY output_number) INTO before_rows FROM public.platform_outputs o;
 SELECT to_jsonb(c) INTO before_parent FROM public.content_items c;
 PERFORM set_config('studio_test.corrupt','on',true);
 BEGIN
  PERFORM public.test_pinecrest_caption_repair();
  RAISE EXCEPTION 'expected readback failure';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM IS DISTINCT FROM 'pinecrest_caption_readback_mismatch' THEN RAISE; END IF;
 END;
 IF (SELECT jsonb_agg(to_jsonb(o) ORDER BY output_number) FROM public.platform_outputs o) IS DISTINCT FROM before_rows
 OR (SELECT to_jsonb(c) FROM public.content_items c) IS DISTINCT FROM before_parent
 OR EXISTS(SELECT 1 FROM public.studio_4632_pinecrest_caption_audit)
 THEN RAISE EXCEPTION 'failed correction did not roll back'; END IF;
 PERFORM set_config('studio_test.corrupt','off',true);
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'corrected' OR r->>'outputs'<>'6'
 OR (SELECT count(*) FROM public.studio_4632_pinecrest_caption_audit)<>1
 OR EXISTS(SELECT 1 FROM public.platform_outputs WHERE output_status<>'Ready for Review' OR review_status<>'Review Sent'
    OR render_status<>'Rendered' OR publish_status<>'Not Ready' OR do_not_publish OR auto_publish_enabled
    OR output_caption NOT LIKE 'Pinecrest:%' OR error_messages->>'other'<>'preserve')
 THEN RAISE EXCEPTION 'caption correction not verified: %',r; END IF;
 UPDATE public.platform_outputs SET output_caption='Owner subsequently edited' WHERE output_number=13224;
 r:=public.test_pinecrest_caption_repair();
 IF r->>'result'<>'already_recorded' OR (SELECT output_caption FROM public.platform_outputs WHERE output_number=13224)<>'Owner subsequently edited'
 THEN RAISE EXCEPTION 'replay overwrote user edit'; END IF;
 BEGIN
  DELETE FROM public.studio_4632_pinecrest_caption_audit;
  RAISE EXCEPTION 'expected immutable audit failure';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM IS DISTINCT FROM 'pinecrest_caption_audit_is_immutable' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'exact scope, approval/hold/media fences, rollback, replay, immutable audit passed';
END $test$;
