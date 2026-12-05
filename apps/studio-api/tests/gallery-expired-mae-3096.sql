\set ON_ERROR_STOP on
\ir historical-mae-body-cas-3096.sql
ALTER TABLE public.platform_outputs ADD COLUMN fb_image_publish_mode text;
ALTER TABLE public.platform_outputs ADD COLUMN fb_resolved_publish_mode text;
ALTER TABLE public.platform_outputs ADD COLUMN ig_carousel_child_count integer;
ALTER TABLE public.platform_outputs ADD COLUMN ig_carousel_children_ready_count integer;
ALTER TABLE public.platform_outputs ADD COLUMN selected_assets_text text GENERATED ALWAYS AS (selected_assets::text) STORED;
ALTER TABLE public.platform_outputs ADD COLUMN render_clip_list_text text GENERATED ALWAYS AS (render_clip_list::text) STORED;
CREATE TABLE public.carousel_slides(airtable_record_id text PRIMARY KEY,current_order integer,deleted_from_carousel boolean,fields jsonb,ig_child_container_id text,updated_at timestamptz);
CREATE TABLE public.media_assets(airtable_record_id text PRIMARY KEY,active boolean,do_not_use boolean,asset_status text,google_drive_file_id text,metadata jsonb);
GRANT SELECT,UPDATE ON public.carousel_slides TO service_role;
-- Match independently verified production service_role permissions for SELECT FOR SHARE.
GRANT SELECT,UPDATE ON public.media_assets TO service_role;
\ir ../migrations/20261202_gallery_expired_mae_3096.sql
\ir ../migrations/20261202_gallery_expired_no_prior_3096.sql
\ir ../migrations/20261203_gallery_expired_evidence_renewal_3096.sql
\ir ../migrations/20261205_gallery_expired_six_renewal_3096.sql
SET timezone='UTC';
-- Existing rows are synthetic test fixtures only.
DELETE FROM public.platform_outputs;
DELETE FROM public.content_profiles;
DO $setup$
DECLARE scope jsonb:=(substring(pg_get_functiondef('public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure) from '\$scope\$(.*?)\$scope\$'))::jsonb;
 t jsonb; v jsonb; o public.platform_outputs; def text; clips jsonb; bag jsonb; fields jsonb; idx integer;
BEGIN
 IF jsonb_array_length(scope)<>6 THEN RAISE EXCEPTION 'scope not six'; END IF;
 IF has_function_privilege('anon','public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'unexpected grants'; END IF;
 def:=pg_get_functiondef('public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure);
 FOR t IN SELECT value FROM jsonb_array_elements(scope) LOOP
  INSERT INTO public.content_profiles VALUES ((t->>'uuid')::uuid,t->>'profile') ON CONFLICT DO NOTHING;
  clips:='[]'::jsonb;idx:=0;
  FOR v IN SELECT value FROM jsonb_array_elements(t->'slides') LOOP
   idx:=idx+1;
   clips:=clips||jsonb_build_array(jsonb_build_object('order',idx,'url',v->>'url','googleDriveFileId',v->>'drive','mediaAssetRecordId',v->>'family','aspect_ratio','4:5','source','legacy_approved_slide_reconstruction'));
   fields:=jsonb_build_object('PO_Output_ID',jsonb_build_array((t->>'n')::int),'Platform Output',jsonb_build_array(t->>'rid'),'Slide Number',idx,'Final Image URL',clips->(idx-1)->>'url','Asset_4x5_Public_URL',clips->(idx-1)->>'url','Review Status','Final Approved','Shared_Asset_Approved',true,'Asset_4x5_Public_Status','Ready','Asset_4x5_File_URL','https://drive.google.com/file/d/'||(v->>'drive')||'/view');
   IF NOT (t->>'reconstruct')::boolean THEN fields:=fields||jsonb_build_object('Google Drive File ID',v->>'drive','Asset_Family_Key',v->>'family','IG_Child_Container_ID',v->>'child','IG_Child_Container_Status','FINISHED'); END IF;
   INSERT INTO public.carousel_slides VALUES (v->>'id',idx,false,fields,v->>'child',now());
   INSERT INTO public.media_assets VALUES (v->>'family',true,false,'Available',v->>'drive',jsonb_build_object('rights_status','Owned','content_profile_airtable_id',t->>'profile')) ON CONFLICT DO NOTHING;
  END LOOP;
  bag:=jsonb_strip_nulls(jsonb_build_object('Review_Decision_At',t->>'approval','Studio_Publish_Dispatch_Note',t->>'note','Publish_Attempt_Count',t->>'attempts','Studio_Publish_Dispatch_Count',t->>'dispatch_count','IG_Carousel_Parent_Container_ID',t->>'parent'));
  IF (t->>'old_historical')::boolean THEN bag:=bag||jsonb_build_object('Studio_3096_Historical_Qualification',jsonb_build_object('old',true),'Studio_3096_Historical_MAE_Receipt',jsonb_build_object('state','committed','reservation_id',(t->>'rid')||'::old','fencing_generation',1)); END IF;
  INSERT INTO public.platform_outputs(id,airtable_record_id,content_profile_id,content_item_id,content_item_airtable_id,output_number,platform,platform_output_type,studio_output_type,fb_image_publish_mode,fb_resolved_publish_mode,review_status,output_status,publish_status,ig_carousel_status,fb_publish_status,render_status,publish_method,do_not_publish,auto_publish_enabled,publish_retry_eligible,scheduled_post_date,studio_scheduled_at,aspect_ratio,selected_assets,render_clip_list,selected_clip_count,image_count,output_caption,error_messages,updated_at)
  VALUES ((t->>'id')::uuid,t->>'rid',(t->>'uuid')::uuid,'11111111-1111-4111-8111-111111111111',t->>'item',(t->>'n')::int,t->>'platform',t->>'type',t->>'studio_type',t->>'fb_mode',t->>'fb_resolved','Approved','Approved for Publishing',t->>'publish_status',t->>'stage',t->>'fb_stage','Native Photo Route','Automated',false,(t->>'auto')::boolean,(t->>'retry')::boolean,(t->>'slot')::timestamptz,(t->>'secondary')::timestamptz,'4:5',CASE WHEN (t->>'reconstruct')::boolean THEN NULL ELSE jsonb_build_object('aspect_ratio','4:5','selected_clips',clips) END,CASE WHEN (t->>'reconstruct')::boolean THEN NULL ELSE clips END,idx,idx,'original caption',bag,now());
  SELECT * INTO STRICT o FROM public.platform_outputs p WHERE p.id=(t->>'id')::uuid;
  def:=replace(def,t->>'stable',md5((to_jsonb(o)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','updated_at','auto_publish_enabled','publish_retry_eligible'])::text));
  def:=replace(def,t->>'bag',md5(o.error_messages::text));
  def:=replace(def,t->>'slide_hash',(SELECT md5(jsonb_agg(to_jsonb(s) ORDER BY s.current_order,s.airtable_record_id)::text) FROM public.carousel_slides s WHERE s.fields->'PO_Output_ID' @> jsonb_build_array(o.output_number)));
 END LOOP;
 def:=replace(def,'2026-12-05T03:50:22.009Z',to_char(now()-interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 EXECUTE def;
END $setup$;
SET ROLE service_role;
DO $test$
DECLARE scope jsonb:=(substring(pg_get_functiondef('public.studio_3096_gallery_expired_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure) from '\$scope\$(.*?)\$scope\$'))::jsonb;
 t jsonb; old public.platform_outputs; pending public.platform_outputs; result public.platform_outputs; receipt jsonb; n integer; op text; k constant text:='Studio_3096_Gallery_Expired_MAE_Pending_v1';
BEGIN
 FOR t IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.id=(t->>'id')::uuid;
  op:='expired-gallery-mae-3096:'||(t->>'rid')||':'||(t->'hashes'->>0);
  receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050','output_record_id',t->>'rid','profile_record_id',t->>'profile','platform',t->>'platform','output_type',t->>'type','qualification_run',t->>'run','qualification_commit',t->>'commit','prior_reservation',jsonb_build_object('reservation_id',(t->>'rid')||'::old','fencing_generation',1,'scheduled_iso',t->>'slot','committed_timestamp',now()-interval '2 hours','prior_output_type',t->>'prior_type'),'historical_nonpublication_proved',false,'original_approval_at',t->>'approval','original_scheduled_at',t->>'slot','planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone',t->>'tz','owner_operation_id',op,'reservation_id',(t->>'rid')||'::'||op,'fencing_generation',7);
  IF (t->>'old_historical')::boolean OR t->>'prior_type' IS NOT NULL THEN
   SELECT count(*) INTO n FROM public.studio_3096_gallery_expired_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',jsonb_set(receipt,'{prior_reservation}','null'));
   IF n<>0 THEN RAISE EXCEPTION 'known prior receipt cannot disappear'; END IF;
   IF t->>'prior_type' IS NOT NULL THEN
    SELECT count(*) INTO n FROM public.studio_3096_gallery_expired_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',jsonb_set(receipt,'{prior_reservation,prior_output_type}','"wrong"'));
    IF n<>0 THEN RAISE EXCEPTION 'wrong prior alias admitted'; END IF;
   END IF;
  ELSE
   receipt:=jsonb_set(receipt,'{prior_reservation}','null');
  END IF;
  SELECT count(*) INTO n FROM public.studio_3096_gallery_expired_mae_cas(old.id,old.updated_at,old.error_messages,'finalize',jsonb_set(receipt,'{state}','"committed"'));
  IF n<>0 THEN RAISE EXCEPTION 'unreserved finalize admitted'; END IF;
  UPDATE public.carousel_slides SET fields=fields||'{"FB_Photo_ID":"known"}' WHERE fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND current_order=1;
  SELECT count(*) INTO n FROM public.studio_3096_gallery_expired_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
  IF n<>0 THEN RAISE EXCEPTION 'changed slide admitted'; END IF;
  UPDATE public.carousel_slides SET fields=fields-'FB_Photo_ID' WHERE fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND current_order=1;
  SELECT count(*) INTO n FROM public.studio_3096_gallery_expired_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
  IF n<>1 THEN RAISE EXCEPTION 'reserve failed %',old.output_number; END IF;
  SELECT * INTO STRICT pending FROM public.platform_outputs p WHERE p.id=old.id;
  IF pending.publish_retry_eligible IS DISTINCT FROM false OR pending.auto_publish_enabled IS DISTINCT FROM false OR pending.error_messages-k IS DISTINCT FROM old.error_messages OR pending.selected_assets IS DISTINCT FROM old.selected_assets THEN RAISE EXCEPTION 'premature rearm'; END IF;
  receipt:=jsonb_set(receipt,'{state}','"committed"');
  SELECT count(*) INTO n FROM public.studio_3096_gallery_expired_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',jsonb_set(receipt,'{fencing_generation}','8'));
  IF n<>0 THEN RAISE EXCEPTION 'generation change admitted'; END IF;
  SELECT count(*) INTO n FROM public.studio_3096_gallery_expired_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',receipt);
  IF n<>1 THEN RAISE EXCEPTION 'finalize failed %',old.output_number; END IF;
  SELECT * INTO STRICT result FROM public.platform_outputs p WHERE p.id=old.id;
  IF result.publish_retry_eligible IS DISTINCT FROM true OR result.auto_publish_enabled IS DISTINCT FROM true OR result.error_messages->'Studio_3096_Historical_MAE_Receipt' IS DISTINCT FROM receipt OR result.error_messages->'Studio_3096_Gallery_Expired_Archived_v1'->'original_bag' IS DISTINCT FROM old.error_messages OR result.error_messages ? k OR result.published_at IS NOT NULL OR result.selected_assets_text IS DISTINCT FROM result.selected_assets::text OR result.render_clip_list_text IS DISTINCT FROM result.render_clip_list::text THEN RAISE EXCEPTION 'history mismatch'; END IF;
  IF jsonb_array_length(result.selected_assets->'selected_clips') IS DISTINCT FROM (t->>'count')::int OR EXISTS(SELECT 1 FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND (cs.ig_child_container_id IS NOT NULL OR cs.fields->>'IG_Child_Container_ID' IS NOT NULL OR cs.fields->>'Google Drive File ID' IS NULL OR cs.fields->>'Asset_Family_Key' IS NULL)) THEN RAISE EXCEPTION 'package not recovered'; END IF;
  SELECT count(*) INTO n FROM public.studio_3096_gallery_expired_mae_cas(result.id,result.updated_at,result.error_messages,'finalize',receipt);
  IF n<>0 THEN RAISE EXCEPTION 'committed replay admitted'; END IF;
 END LOOP;
END $test$;
RESET ROLE;
SELECT 'six original galleries reserve/finalize/negative/privilege contracts passed' AS result;
