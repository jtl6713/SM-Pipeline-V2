-- #4874 exact two-output native gallery transaction. Service-only, no arbitrary write-set.
-- App migration convention (apps/studio-api/migrations); no production invocation from CI.
BEGIN;
-- Immutable phase admission ledger; unlike a transfer payload it cannot be overwritten
-- by ordinary transfer settlement. No external role can read or write this table.
CREATE TABLE IF NOT EXISTS public.studio_4874_bryant_media_admissions (
 phase text PRIMARY KEY CHECK (phase IN ('admit_crop','admit_preview')),
 claim_at timestamptz NOT NULL,
 transfer_id uuid NOT NULL CHECK (transfer_id='a7d4874b-7a7c-4ce0-bbbb-487400000001'::uuid)
);
ALTER TABLE public.studio_4874_bryant_media_admissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_4874_bryant_media_admissions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.studio_4874_bryant_media_admissions TO service_role;
CREATE POLICY bryant_admission_service_read ON public.studio_4874_bryant_media_admissions FOR SELECT TO service_role USING (true);
CREATE POLICY bryant_admission_service_insert ON public.studio_4874_bryant_media_admissions FOR INSERT TO service_role WITH CHECK (true);
CREATE OR REPLACE FUNCTION public.studio_4874_bryant_replacement(p_phase text,p_proof jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s' SET statement_timeout='15s' AS $fn$
DECLARE
 req constant uuid:='659e74fd-13d8-497b-bde0-6fb080e9bab5';
 oldid constant uuid:='7caed520-3628-4c06-9f6f-5c9e52e02cf0';
 newid constant uuid:='a7d4874b-7a7c-4ce0-bbbb-487400000001';
 newalias constant text:='rec4874Bryant0001';
 srcid constant uuid:='85f7554e-7341-4cc0-a04a-4360bf79d01f';
 oldmid constant uuid:='20dd8cd5-e63e-4f66-ae53-b7117fcf2d5d';
 source_drive constant text:='17fPK4X0lpHLGsA3C8IhczJbOVGBl39-x';
 old_drive constant text:='1Kuq_1p37KtUJ8dBwZOoS7LMCZhM7tywt';
 source_alias constant text:='rec0SOY3KQ7hDzdAH';
 source_asset constant text:='394d44116a4f4e16a3';
 request_alias constant text:='recaiCRhEnpQKD04a';
 old_sha constant text:='a51f719f7e4a7041d544269ae66fc1934a3d15fe96fe01cdf0cd9f9379518b0f';
 old_key constant text:='ITEM4-VARIANT-fill-crop-v2-recaiCRhEnpQKD04a-394d44116a4f4e16a3-4x5';
 revision constant text:='r4874-bryant-geometry-v1';
 newkey constant text:='ITEM4-VARIANT-fill-crop-v2-recaiCRhEnpQKD04a-394d44116a4f4e16a3-4x5-r4874-bryant-geometry-v1';
 filename constant text:='Bryant-Park-5__4x5__fill-crop-v2-r4874-bryant-geometry-v1.jpg';
 ids constant uuid[]:=ARRAY['06c449ec-c9e2-4054-a3ca-6d15f2aa81ae'::uuid,'5b44564f-ff7e-4532-b607-3e8f18f0c391'::uuid];
 dests constant uuid[]:=ARRAY['86fb865d-c502-4a23-a576-6147ac98930a'::uuid,'fe2883b5-6941-41f6-83e4-be728440a5a9'::uuid];
 aliases constant text[]:=ARRAY['rec6yJYpOxCqUoFHc','recu3hgd1h51auhBi'];
 r record; q record; n record; a record; d record; o record; p jsonb; m jsonb; v jsonb; s jsonb; clips jsonb; selected_slot jsonb; render_slot jsonb;
 old_url text; new_url text; new_drive text; new_media text; new_sha text; k text; i integer; j integer; checked integer:=0; parent record; reserved boolean:=false; ready boolean:=false; old_count integer:=0; new_count integer:=0; phase_state text;
BEGIN
 IF current_user <> 'service_role' OR p_phase IS NULL OR p_phase NOT IN ('inspect','reserve','rebind','admit_crop','admit_preview') THEN RAISE EXCEPTION 'bryant scope denied'; END IF;
 -- All mutation preconditions and both output writes share one transaction.
 SELECT request_status,airtable_record_id,production_job,master_assets,variant_manifest,variant_status,publish_status,promoted_content_item_id INTO STRICT r FROM public.production_requests WHERE id=req FOR UPDATE;
 IF r.airtable_record_id IS DISTINCT FROM request_alias OR r.request_status IS DISTINCT FROM 'Promoted' OR r.production_job->>'job_id' IS DISTINCT FROM 'spj-db09a844d8f1' OR r.production_job->>'step' IS DISTINCT FROM 'escalated' OR r.production_job#>>'{heal,resume_count}' IS DISTINCT FROM '5' OR r.production_job->>'error' IS DISTINCT FROM 'Native gallery source rec5nYxqqCXFSXbDp: Native gallery source geometry invalid: JPEG 720x900' THEN RAISE EXCEPTION 'bryant job changed'; END IF;
 -- Canonical compatibility bags used by the ordinary producer. Missing link or malformed hold is not authorization.
 IF r.promoted_content_item_id IS NULL OR jsonb_typeof(r.publish_status) IS DISTINCT FROM 'object' OR coalesce(r.publish_status->'Do_Not_Produce','false'::jsonb) IS DISTINCT FROM 'false'::jsonb THEN RAISE EXCEPTION 'bryant request production hold or authority unavailable'; END IF;
 SELECT production_request_id,extras INTO STRICT parent FROM public.content_items WHERE id=r.promoted_content_item_id FOR SHARE;
 IF parent.production_request_id IS DISTINCT FROM req OR jsonb_typeof(parent.extras) IS DISTINCT FROM 'object' OR coalesce(parent.extras->'Do_Not_Produce','false'::jsonb) IS DISTINCT FROM 'false'::jsonb THEN RAISE EXCEPTION 'bryant parent production hold or authority unavailable'; END IF;
 SELECT airtable_record_id,status,attempt_count,source_media_asset_id,generated_media_asset_id,payload INTO STRICT q FROM public.studio_media_transfer_queue WHERE id=oldid FOR UPDATE;
 p:=q.payload; old_url:=p->>'preview_url';
 IF q.airtable_record_id IS DISTINCT FROM 'rec8su5GEAChQsN6g' OR q.status IS DISTINCT FROM 'Ready' OR q.attempt_count IS DISTINCT FROM 1 OR q.source_media_asset_id IS NOT NULL OR q.generated_media_asset_id IS NOT NULL OR (p @> jsonb_build_object('transfer_id',old_key,'production_request_record_id',request_alias,'source_asset_id',source_asset,'source_order',7,'asset_kind','Platform Variant','aspect_ratio','4:5','variant_style','center','source_drive_file_id',source_drive,'source_media_asset_id',source_alias,'drive_file_id',old_drive,'generated_media_asset_id','rec5nYxqqCXFSXbDp','media_asset_record_id','rec5nYxqqCXFSXbDp','preview_status','Ready')) IS DISTINCT FROM true OR p#>>'{preview_artifact_lifecycle_v1,output_sha256}' IS DISTINCT FROM old_sha OR coalesce(old_url,'')='' OR coalesce(p->>'target_drive_folder_id','')='' OR (p->'target_production_request_output_ids' @> to_jsonb(aliases) AND jsonb_array_length(p->'target_production_request_output_ids')=2) IS DISTINCT FROM true THEN RAISE EXCEPTION 'bryant old transfer changed'; END IF;
 FOR a IN SELECT id,airtable_record_id,asset_status,active,do_not_use,google_drive_file_id,mime_type,metadata FROM public.media_assets WHERE id IN (srcid,oldmid) ORDER BY id FOR SHARE LOOP
  IF a.asset_status IS DISTINCT FROM 'Available' OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false OR a.mime_type IS DISTINCT FROM 'image/jpeg' OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned' OR (a.id=srcid AND (a.airtable_record_id IS DISTINCT FROM source_alias OR a.google_drive_file_id IS DISTINCT FROM source_drive)) OR (a.id=oldmid AND (a.airtable_record_id IS DISTINCT FROM 'rec5nYxqqCXFSXbDp' OR a.google_drive_file_id IS DISTINCT FROM old_drive OR a.metadata#>>'{artifact_lifecycle_v1,source_sha256}' IS DISTINCT FROM old_sha OR a.metadata#>>'{artifact_lifecycle_v1,output_sha256}' IS DISTINCT FROM old_sha)) THEN RAISE EXCEPTION 'bryant media changed'; END IF;
  checked:=checked+1;
 END LOOP;
 IF checked<>2 THEN RAISE EXCEPTION 'bryant media missing'; END IF;
 PERFORM transfer_id FROM public.studio_media_transfer_targets WHERE transfer_id=oldid FOR SHARE;
 IF (SELECT count(*) FROM public.studio_media_transfer_targets WHERE transfer_id=oldid)<>2 OR (SELECT count(*) FROM public.studio_media_transfer_targets WHERE transfer_id=oldid AND production_request_output_id=ANY(dests))<>2 THEN RAISE EXCEPTION 'bryant old targets changed'; END IF;
 IF jsonb_array_length(r.master_assets) IS DISTINCT FROM 10 OR jsonb_array_length(r.variant_manifest->'assets') IS DISTINCT FROM 10 THEN RAISE EXCEPTION 'bryant master cardinality'; END IF;
 IF (SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(r.master_assets))<>10 THEN RAISE EXCEPTION 'bryant duplicate source'; END IF;
 m:=r.master_assets->6;v:=r.variant_manifest#>'{assets,6}';
 IF (m @> jsonb_build_object('id',source_asset,'order',7,'media_asset_record_id',source_alias,'google_drive_file_id',source_drive)) IS DISTINCT FROM true OR coalesce(m->>'source_google_drive_file_id','')<>'' OR (v @> jsonb_build_object('id',source_asset,'order',7,'media_asset_record_id',source_alias,'google_drive_file_id',source_drive)) IS DISTINCT FROM true THEN RAISE EXCEPTION 'bryant source slot changed'; END IF;
 SELECT airtable_record_id,status,source_media_asset_id,generated_media_asset_id,payload INTO n FROM public.studio_media_transfer_queue WHERE id=newid FOR UPDATE;
 reserved:=FOUND;
 IF EXISTS(SELECT 1 FROM public.studio_media_transfer_queue WHERE airtable_record_id=newalias AND id<>newid) OR (reserved AND n.airtable_record_id IS DISTINCT FROM newalias) THEN RAISE EXCEPTION 'bryant reservation collision'; END IF;
 IF reserved THEN
  IF n.source_media_asset_id IS DISTINCT FROM srcid OR (n.payload @> jsonb_build_object('transfer_id',newkey,'production_request_record_id',request_alias,'source_asset_id',source_asset,'source_order',7,'aspect_ratio','4:5','source_drive_file_id',source_drive,'target_file_name',filename)) IS DISTINCT FROM true OR m->>'gallery_repair_revision' IS DISTINCT FROM revision THEN RAISE EXCEPTION 'bryant replacement identity'; END IF;
  PERFORM transfer_id FROM public.studio_media_transfer_targets WHERE transfer_id=newid FOR SHARE;
  IF (SELECT count(*) FROM public.studio_media_transfer_targets WHERE transfer_id=newid)<>2 OR (SELECT count(*) FROM public.studio_media_transfer_targets WHERE transfer_id=newid AND production_request_output_id=ANY(dests))<>2 THEN RAISE EXCEPTION 'bryant replacement targets changed'; END IF;
  ready:=(n.status='Ready' AND n.payload->>'preview_status'='Ready') IS TRUE;
  IF p_phase='inspect' AND ((n.status='Pending' AND EXISTS(SELECT 1 FROM public.studio_4874_bryant_media_admissions WHERE phase='admit_crop')) OR (n.status='Ready' AND n.payload->>'preview_status'='Pending' AND EXISTS(SELECT 1 FROM public.studio_4874_bryant_media_admissions WHERE phase='admit_preview'))) THEN RAISE EXCEPTION 'bryant admitted phase unresolved; no replay'; END IF;
 END IF;
 IF p_phase='reserve' OR (p_phase='inspect' AND NOT reserved) THEN
  IF m->'gallery_repair_revision' IS NOT NULL OR r.variant_status IS DISTINCT FROM 'Ready' OR (r.variant_manifest @> '{"complete":true,"plan_complete":true,"target_count":20,"ready_count":20,"plan_target_count":20,"plan_ready_count":20}'::jsonb) IS DISTINCT FROM true OR (v#>'{variants,4:5}' @> jsonb_build_object('google_drive_file_id',old_drive,'media_asset_record_id',source_alias,'preview_url',old_url)) IS DISTINCT FROM true OR (p_phase='reserve' AND (p_proof @> jsonb_build_object('source_drive_id',source_drive,'old_drive_id',old_drive,'source_sha256',old_sha,'old_sha256',old_sha,'full_decode',true,'format','JPEG','width',720,'height',900)) IS DISTINCT FROM true) THEN RAISE EXCEPTION 'bryant reservation proof changed'; END IF;
  IF reserved THEN RAISE EXCEPTION 'bryant already reserved'; END IF;
 ELSIF p_phase='rebind' OR (p_phase='inspect' AND ready) THEN
  IF NOT reserved OR NOT ready OR m->>'gallery_repair_revision' IS DISTINCT FROM revision OR r.variant_status IS DISTINCT FROM 'Ready' OR r.variant_manifest->>'plan_complete' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'bryant replacement manifest not ready'; END IF;
  SELECT airtable_record_id,status,source_media_asset_id,generated_media_asset_id,payload INTO STRICT n FROM public.studio_media_transfer_queue WHERE id=newid FOR UPDATE;
  new_drive:=n.payload->>'drive_file_id';new_url:=n.payload->>'preview_url';new_media:=n.payload->>'generated_media_asset_id';new_sha:=n.payload#>>'{preview_artifact_lifecycle_v1,output_sha256}';
  IF n.airtable_record_id IS DISTINCT FROM newalias OR n.status IS DISTINCT FROM 'Ready' OR n.source_media_asset_id IS DISTINCT FROM srcid OR n.generated_media_asset_id IS NULL OR n.generated_media_asset_id IN (srcid,oldmid) OR (n.payload @> jsonb_build_object('transfer_id',newkey,'production_request_record_id',request_alias,'source_asset_id',source_asset,'source_order',7,'aspect_ratio','4:5','source_drive_file_id',source_drive,'target_file_name',filename,'preview_status','Ready','media_asset_record_id',new_media)) IS DISTINCT FROM true OR coalesce(new_drive,'')='' OR new_drive IN (old_drive,source_drive) OR coalesce(new_media,'')='' OR new_media IN (source_alias,'rec5nYxqqCXFSXbDp') OR coalesce(new_url,'')='' OR new_url=old_url OR position(new_drive in new_url)=0 OR coalesce(new_sha,'') !~ '^[0-9a-f]{64}$' OR new_sha=old_sha OR (p_phase='rebind' AND ((p_proof @> jsonb_build_object('source_sha256',old_sha,'drive_id',new_drive,'preview_url',new_url,'full_decode',true,'format','JPEG','output_sha256',new_sha,'preview_sha256',new_sha)) IS DISTINCT FROM true OR coalesce((p_proof->>'width')::int,0)<1080 OR coalesce((p_proof->>'height')::int,0)<1350 OR (p_proof->>'width')::bigint*5 IS DISTINCT FROM (p_proof->>'height')::bigint*4)) THEN RAISE EXCEPTION 'bryant new receipt invalid'; END IF;
  SELECT id,airtable_record_id,asset_status,active,do_not_use,google_drive_file_id,mime_type,metadata INTO STRICT a FROM public.media_assets WHERE id=n.generated_media_asset_id FOR SHARE;
  IF a.airtable_record_id IS DISTINCT FROM new_media OR a.google_drive_file_id IS DISTINCT FROM new_drive OR a.asset_status IS DISTINCT FROM 'Available' OR a.active IS DISTINCT FROM true OR a.do_not_use IS DISTINCT FROM false OR a.mime_type IS DISTINCT FROM 'image/jpeg' OR a.metadata->>'rights_status' IS DISTINCT FROM 'Owned' OR a.metadata#>>'{artifact_lifecycle_v1,source_sha256}' IS DISTINCT FROM old_sha OR a.metadata#>>'{artifact_lifecycle_v1,output_sha256}' IS DISTINCT FROM new_sha OR (v#>'{variants,4:5}' @> jsonb_build_object('google_drive_file_id',new_drive,'media_asset_record_id',new_media,'preview_url',new_url)) IS DISTINCT FROM true THEN RAISE EXCEPTION 'bryant new lineage invalid'; END IF;
  PERFORM transfer_id FROM public.studio_media_transfer_targets WHERE transfer_id=newid FOR SHARE;
  IF (SELECT count(*) FROM public.studio_media_transfer_targets WHERE transfer_id=newid)<>2 OR (SELECT count(*) FROM public.studio_media_transfer_targets WHERE transfer_id=newid AND production_request_output_id=ANY(dests))<>2 THEN RAISE EXCEPTION 'bryant new targets changed'; END IF;
 ELSE
  IF p_phase NOT IN ('inspect','admit_crop','admit_preview') OR NOT reserved OR ((n.status,n.payload->>'preview_status') IN (('Pending','Pending'),('Ready','Pending'))) IS DISTINCT FROM true OR (r.variant_status IN ('Preparing','Ready')) IS DISTINCT FROM true THEN RAISE EXCEPTION 'bryant unexpected replacement phase'; END IF;
 END IF;
 FOR i IN 1..2 LOOP
  SELECT airtable_record_id,production_request_id,platform_output_id,enabled,aspect_ratio INTO STRICT d FROM public.production_request_outputs WHERE id=dests[i] FOR UPDATE;
  IF d.airtable_record_id IS DISTINCT FROM aliases[i] OR d.production_request_id IS DISTINCT FROM req OR d.platform_output_id IS DISTINCT FROM ids[i] OR d.enabled IS DISTINCT FROM true OR d.aspect_ratio IS DISTINCT FROM '4:5' THEN RAISE EXCEPTION 'bryant destination changed'; END IF;
  SELECT airtable_record_id,output_number,platform,studio_output_type,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,production_approved_at,publish_hold_reason,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,studio_preview_url,final_file_url,publish_asset_url,remotion_job_id,asset_set_revision,selected_assets,selected_assets_text,render_clip_list,render_clip_list_text,error_messages INTO STRICT o FROM public.platform_outputs WHERE id=ids[i] FOR UPDATE;
  IF o.airtable_record_id IS DISTINCT FROM (ARRAY['recKyJz0H4DKvp01y','rec8NDFb3nXiGiopS'])[i] OR o.output_number IS DISTINCT FROM (ARRAY[13249,13265])[i] OR o.platform IS DISTINCT FROM (ARRAY['Instagram','Facebook'])[i] OR o.studio_output_type IS DISTINCT FROM (ARRAY['Carousel','Multi-Image Post'])[i] OR o.output_status IS DISTINCT FROM 'In Production' OR o.render_status IS DISTINCT FROM 'Native Photo Route' OR o.review_status IS DISTINCT FROM 'Pending Review' OR o.publish_status IS DISTINCT FROM 'Not Ready' OR o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS DISTINCT FROM false OR o.production_approved_at IS NOT NULL OR o.publish_hold_reason IS NOT NULL OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL OR o.published_at IS NOT NULL OR o.platform_post_url IS NOT NULL OR o.platform_publish_response IS NOT NULL OR o.studio_preview_url IS NOT NULL OR o.final_file_url IS NOT NULL OR o.publish_asset_url IS NOT NULL OR o.remotion_job_id IS NOT NULL OR o.asset_set_revision IS NOT NULL THEN RAISE EXCEPTION 'bryant output changed'; END IF;
  FOREACH k IN ARRAY ARRAY['Platform_Post_ID','Platform_Media_ID','Publish_Started_At','Last_Publish_Attempt_At','Studio_Publish_Dispatch_At','Publish_Locked_At','Studio_Review_Hold_ID','Studio_Render_Review_Hold_ID','SM_Factory_Supabase_Approval_Receipt','Factory_Review_Handoff_Safety_Hold_At','Studio_Selected_Photo_Render_Claim','IG_Carousel_Parent_Container_ID'] LOOP
   IF coalesce(o.error_messages->>k,'')<>'' THEN RAISE EXCEPTION 'bryant output fenced'; END IF;
  END LOOP;
  IF coalesce(o.error_messages->>'Publish_Attempt_Count','0') NOT IN ('','0') OR coalesce(o.error_messages->>'Studio_Publish_Dispatch_Count','0') NOT IN ('','0') OR coalesce(o.error_messages->>'Studio_Render_Review_Hold_Active','false') NOT IN ('','false') THEN RAISE EXCEPTION 'bryant prior attempt or hold'; END IF;
  s:=o.selected_assets;clips:=o.render_clip_list;
  IF (s @> jsonb_build_object('production_request_record_id',request_alias,'platform',o.platform,'output_type',o.studio_output_type,'aspect_ratio','4:5','selection_status','Selected','authority','studio_owner_uploaded_exact_source')) IS DISTINCT FROM true OR o.selected_assets_text::jsonb IS DISTINCT FROM s OR o.render_clip_list_text::jsonb IS DISTINCT FROM clips OR (s#>>'{render_prep,render_clip_list_json}')::jsonb IS DISTINCT FROM clips OR jsonb_array_length(s->'selected_clips') IS DISTINCT FROM 10 OR jsonb_array_length(clips) IS DISTINCT FROM 10 THEN RAISE EXCEPTION 'bryant output manifest parity'; END IF;
  FOR j IN 0..9 LOOP
   IF (s->'selected_clips'->j->>'order')::int IS DISTINCT FROM j+1 OR s->'selected_clips'->j->>'source_asset_id' IS DISTINCT FROM r.master_assets->j->>'id' OR (clips->j->>'order')::int IS DISTINCT FROM j+1 THEN RAISE EXCEPTION 'bryant clip order'; END IF;
  END LOOP;
  selected_slot:=s#>'{selected_clips,6}';render_slot:=clips->6;
  IF (selected_slot @> jsonb_build_object('source_asset_id',source_asset,'url',old_url,'src',old_url,'google_drive_file_id',old_drive,'media_asset_record_id',source_alias)) IS TRUE AND (render_slot @> jsonb_build_object('url',old_url,'src',old_url,'googleDriveFileId',old_drive,'mediaAssetRecordId',source_alias)) IS TRUE THEN
   old_count:=old_count+1;
  ELSIF p_phase='inspect' AND ready AND (selected_slot @> jsonb_build_object('source_asset_id',source_asset,'url',new_url,'src',new_url,'google_drive_file_id',new_drive,'media_asset_record_id',new_media,'asset_name',filename)) IS TRUE AND (render_slot @> jsonb_build_object('url',new_url,'src',new_url,'googleDriveFileId',new_drive,'mediaAssetRecordId',new_media,'assetName',filename)) IS TRUE THEN
   new_count:=new_count+1;
  ELSE RAISE EXCEPTION 'bryant output identity conflict'; END IF;
  IF p_phase='rebind' THEN
   s:=jsonb_set(s,'{selected_clips,6}',selected_slot||jsonb_build_object('src',new_url,'url',new_url,'google_drive_file_id',new_drive,'google_drive_url',n.payload->>'drive_url','media_asset_record_id',new_media,'asset_name',filename));
   clips:=jsonb_set(clips,'{6}',render_slot||jsonb_build_object('src',new_url,'url',new_url,'googleDriveFileId',new_drive,'mediaAssetRecordId',new_media,'assetName',filename));
   s:=jsonb_set(s,'{render_prep,render_clip_list_json}',to_jsonb(clips::text));
   -- Generated text columns are intentionally not assigned.
   UPDATE public.platform_outputs SET selected_assets=s,render_clip_list=clips WHERE id=ids[i];
  END IF;
 END LOOP;
 IF p_phase='inspect' THEN
  IF new_count=2 AND ready THEN phase_state:='committed';
  ELSIF old_count=2 THEN
   IF NOT reserved THEN phase_state:='unreserved';
   ELSIF ready THEN phase_state:='ready_uncommitted';
   ELSE phase_state:='reserved_pending'; END IF;
  ELSE RAISE EXCEPTION 'bryant mixed output identity'; END IF;
  RETURN jsonb_build_object('phase',phase_state,'revision',revision,'transfer_id',newkey,'alias',newalias,'outputs',to_jsonb(ids),'eligible',phase_state<>'committed') ||
   CASE WHEN reserved THEN jsonb_build_object('status',n.status,'drive_id',n.payload->>'drive_file_id','preview_status',n.payload->>'preview_status','preview_url',n.payload->>'preview_url','preview_key',n.payload->>'preview_r2_key','generated_media_id',n.generated_media_asset_id) ELSE '{}'::jsonb END;
 END IF;
 IF p_phase IN ('admit_crop','admit_preview') THEN
  -- Durable linearization point under same request, parent, output and transfer locks.
  -- An admitted phase may settle its in-flight work; a later hold denies every new phase.
  IF old_count<>2 OR (p_proof->>'claim_at') IS NULL OR
     (p_proof->>'claim_at')::timestamptz NOT BETWEEN clock_timestamp()-interval '30 seconds' AND clock_timestamp()+interval '5 seconds'
     OR EXISTS(SELECT 1 FROM public.studio_4874_bryant_media_admissions WHERE phase=p_phase)
     OR (p_phase='admit_crop' AND (n.status,n.payload->>'preview_status') IS DISTINCT FROM ('Pending','Pending'))
     OR (p_phase='admit_preview' AND ((n.status,n.payload->>'preview_status') IS DISTINCT FROM ('Ready','Pending') OR
       n.payload->>'drive_file_id' IS DISTINCT FROM p_proof->>'drive_id' OR coalesce(n.payload->>'drive_file_id','')=''))
  THEN RAISE EXCEPTION 'bryant admission drift or prior admitted phase'; END IF;
  INSERT INTO public.studio_4874_bryant_media_admissions(phase,claim_at,transfer_id) VALUES(p_phase,(p_proof->>'claim_at')::timestamptz,newid);
  IF p_phase='admit_crop' THEN
   UPDATE public.studio_media_transfer_queue SET status='Processing',attempt_count=coalesce(attempt_count,0)+1,error_message=NULL,
      last_attempt_at=(p_proof->>'claim_at')::timestamptz,payload=payload||jsonb_build_object('bryant_admit_crop',p_proof->>'claim_at') WHERE id=newid;
  ELSE
   UPDATE public.studio_media_transfer_queue SET payload=payload||jsonb_build_object('bryant_admit_preview',p_proof->>'claim_at') WHERE id=newid;
  END IF;
  RETURN jsonb_build_object('phase',p_phase,'revision',revision,'transfer_id',newkey,'alias',newalias,'outputs',to_jsonb(ids),'applied',true,'claim_at',p_proof->>'claim_at');
 END IF;
 IF p_phase='reserve' THEN
  INSERT INTO public.studio_media_transfer_queue(id,airtable_record_id,status,attempt_count,source_media_asset_id,generated_media_asset_id,payload)
  VALUES(newid,newalias,'Pending',0,srcid,NULL,(SELECT jsonb_object_agg(key,value) FROM jsonb_each(p) WHERE key=ANY(ARRAY['asset_kind','aspect_ratio','source_asset_id','source_order','source_name','source_mime_type','source_extension','source_size_bytes','source_drive_file_id','source_media_asset_id','production_request_record_id','target_drive_folder_id','target_production_request_output_ids','variant_style','width','height']))||jsonb_build_object('transfer_id',newkey,'target_file_name',filename,'preview_status','Pending'));
  INSERT INTO public.studio_media_transfer_targets(transfer_id,production_request_output_id) VALUES(newid,dests[1]),(newid,dests[2]);
  UPDATE public.production_requests SET master_assets=jsonb_set(r.master_assets,'{6,gallery_repair_revision}',to_jsonb(revision)),variant_manifest=(r.variant_manifest#-'{assets,6,variants,4:5}')||'{"complete":false,"plan_complete":false,"ready_count":19,"plan_ready_count":19}'::jsonb,variant_status='Preparing' WHERE id=req;
 END IF;
 RETURN jsonb_build_object('phase',p_phase,'revision',revision,'transfer_id',newkey,'alias',newalias,'outputs',to_jsonb(ids),'applied',true);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4874_bryant_replacement(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4874_bryant_replacement(text,jsonb) TO service_role;
COMMIT;

