\set ON_ERROR_STOP on
\ir historical-mae-body-cas-3096.sql
CREATE TABLE public.carousel_slides(airtable_record_id text,current_order integer,deleted_from_carousel boolean,fields jsonb);
GRANT SELECT,UPDATE ON public.carousel_slides TO service_role;
\ir ../migrations/20261201_native_prep_mae_3096.sql
SET timezone='UTC';
UPDATE public.content_profiles SET id='65e9071a-d2fd-4898-88a4-111bf8a3bfb5',airtable_record_id='recpNlNn6U6eq0M9r';
UPDATE public.platform_outputs SET id='d3e4b85c-b8fe-440f-affe-d9d751b85582',airtable_record_id='recxz5zGmFMWetpjr',content_profile_id='65e9071a-d2fd-4898-88a4-111bf8a3bfb5',content_item_airtable_id='recAOq4JSNdKIqKH6',output_number=10639,
 platform='Facebook',platform_output_type='Facebook Photo Set',review_status='Approved',output_status='Approved for Publishing',publish_status='Ready to Schedule',render_status='Native Photo Route',publish_method='Automated',do_not_publish=false,auto_publish_enabled=true,publish_retry_eligible=false,
 scheduled_post_date='2026-11-26T16:40:00.000Z',studio_scheduled_at=NULL,youtube_scheduled_publish_at=NULL,aspect_ratio='4:5',selected_assets='{"aspect_ratio":"4:5"}',selected_clip_count=4,image_count=4,output_caption='original caption',
 error_messages=jsonb_build_object('Studio_3096_Native_Original_Ratio_Proof_v1',jsonb_build_object('media_run','46574455620','renewed_media_run','46577399068','owner_run','46574455639','record_id','recxz5zGmFMWetpjr','sha256','["c833980106ba42fb8272d73e3706ceda98214a3d476dc062f3bb7ad6096ad139","cb1be0a63fca633aaaaaef28a57bd24a337d92e37db364dab1eec846e00a8e0d","1e4047753a476daa5aca42fae63740e0169d02e9661228ff913c3593bdd27b08","ff41d8b3802e316c957e0cc739ebca5d51bae48173fdfce40f98aafae0376d92"]'::jsonb,'historical_nonpublication_proved',false,'retry_authorized',false),
 'Review_Decision_At','2026-11-17T18:40:42.208Z','Studio_Publish_Dispatch_Note','overdue-rescue: target=FB0 | webhook=ok','Publish_Attempt_Count','0','Studio_Publish_Dispatch_Count','0');
INSERT INTO public.carousel_slides SELECT 'fixture'||g,g,false,jsonb_build_object('PO_Output_ID',jsonb_build_array(10639)) FROM generate_series(1,4) g;
DO $test$
DECLARE def text; old public.platform_outputs; n integer;
BEGIN
 IF has_function_privilege('anon','public.studio_3096_native_prep_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.studio_3096_native_prep_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.studio_3096_native_prep_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'unexpected grants'; END IF;
 SELECT * INTO STRICT old FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(old.id,old.updated_at,old.error_messages,'reserve','{}');
 IF n<>0 THEN RAISE EXCEPTION 'unbound fixture admitted'; END IF;
 def:=pg_get_functiondef('public.studio_3096_native_prep_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure);
 def:=replace(def,'d3d91c737258915c1ed493cd790f2385',md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','updated_at'])::text));
 def:=replace(def,'6563ea66ca9cd8c9023130809b2f742d',md5(old.error_messages::text));
 def:=replace(def,'b49cff5ee462d0113d2631c482359389',(SELECT md5(jsonb_agg(to_jsonb(s) order by s.current_order,s.airtable_record_id)::text) FROM public.carousel_slides s));
 def:=replace(def,'2026-12-01T04:42:01.0002965Z',to_char(now()-interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 EXECUTE def;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE old public.platform_outputs; pending public.platform_outputs; v public.platform_outputs; receipt jsonb; n integer;
 op constant text:='native-prep-mae-3096:recxz5zGmFMWetpjr:c833980106ba42fb8272d73e3706ceda98214a3d476dc062f3bb7ad6096ad139';
 k constant text:='Studio_3096_Native_Prep_MAE_Pending_v1';
BEGIN
 SELECT * INTO STRICT old FROM public.platform_outputs;
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050','output_record_id','recxz5zGmFMWetpjr','profile_record_id','recpNlNn6U6eq0M9r','platform','Facebook','output_type','Facebook Photo Set','qualification_run','46577399068','qualification_commit','b45986a158172918bd28d5f81b52b988c4d1ab35','historical_nonpublication_proved',false,'original_approval_at','2026-11-17T18:40:42.208Z','original_scheduled_at','2026-11-26T16:40:00.000Z','planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone','America/New_York','owner_operation_id',op,'reservation_id','recxz5zGmFMWetpjr::'||op,'fencing_generation',7);
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(old.id,old.updated_at,old.error_messages,'finalize',jsonb_set(receipt,'{state}','"committed"'));
 IF n<>0 THEN RAISE EXCEPTION 'unreserved finalize admitted'; END IF;
 UPDATE public.carousel_slides SET fields=fields||'{"FB_Photo_ID":"known"}' WHERE current_order=1;
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>0 THEN RAISE EXCEPTION 'changed slide admitted'; END IF;
 UPDATE public.carousel_slides SET fields=fields-'FB_Photo_ID';
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'reserve failed'; END IF;
 SELECT * INTO STRICT pending FROM public.platform_outputs;
 IF pending.publish_retry_eligible OR pending.error_messages-k IS DISTINCT FROM old.error_messages THEN RAISE EXCEPTION 'premature rearm'; END IF;
 receipt:=jsonb_set(receipt,'{state}','"committed"');
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',jsonb_set(receipt,'{fencing_generation}','8'));
 IF n<>0 THEN RAISE EXCEPTION 'generation change admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'finalize failed'; END IF;
 SELECT * INTO STRICT v FROM public.platform_outputs;
 IF v.publish_retry_eligible IS DISTINCT FROM true OR v.error_messages->'Studio_3096_Historical_MAE_Receipt' IS DISTINCT FROM receipt OR v.error_messages->'Studio_3096_Historical_Qualification'->'original_history' IS DISTINCT FROM old.error_messages OR v.error_messages ? k OR v.published_at IS NOT NULL THEN RAISE EXCEPTION 'history mismatch'; END IF;
END $test$;
RESET ROLE;
SELECT 'native prep exact reserve/finalize/negative/privilege contracts passed' AS result;
