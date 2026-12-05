\set ON_ERROR_STOP on
\ir historical-mae-body-cas-3096.sql
CREATE TABLE public.carousel_slides(airtable_record_id text,current_order integer,deleted_from_carousel boolean,fields jsonb);
GRANT SELECT,UPDATE ON public.carousel_slides TO service_role;
\ir ../migrations/20261201_fb0_10748_mae_3096.sql
SET timezone='UTC';
UPDATE public.content_profiles SET id='aa4b857d-e588-46aa-97ba-77cdd3c25dff',airtable_record_id='recF7UAn0LkMZZrWZ';
UPDATE public.platform_outputs SET id='703a8f84-0da6-40b3-b359-61a894b90d6e',airtable_record_id='recCgsnJm9ozFWe5m',content_profile_id='aa4b857d-e588-46aa-97ba-77cdd3c25dff',content_item_airtable_id='recB0nskqLspgq0zi',output_number=10748,
 platform='Facebook',platform_output_type='Facebook Photo Set',review_status='Approved',output_status='Approved for Publishing',publish_status='Ready to Schedule',render_status='Native Photo Route',publish_method='Automated',do_not_publish=false,auto_publish_enabled=true,publish_retry_eligible=false,
 scheduled_post_date='2026-12-01T06:25:00.000Z',studio_scheduled_at='2026-12-01T06:25:00.000Z',youtube_scheduled_publish_at=NULL,aspect_ratio='4:5',selected_assets='{"aspect_ratio":"4:5"}',selected_clip_count=4,image_count=4,output_caption='original caption',
 error_messages=jsonb_build_object('Studio_3096_FB0_10748_Original_Ratio_Proof_v1',jsonb_build_object('media_run','46592742603','renewed_media_run','46592742603','owner_run','46597286317','record_id','recCgsnJm9ozFWe5m','sha256','["60bbe4d1582a7b658988d30e371f84cfe83694abe18f09d586b1f453f53b3366","2ebd13b98e83f0a2dbe1adddbac477c0eac7dda40966d335fabde818c1ae8d09","f92014069fc398e8bf9bcfa8e857ce8b107e1be6a2c12c44d0334fc6321b774b","659523d9c5196c84388ad21a55044292de285b73340c160d5dec6b5c0f32e729"]'::jsonb,'historical_nonpublication_proved',false,'retry_authorized',false),
 'Review_Decision_At','2026-11-17T05:51:08.986Z','Studio_Publish_Dispatch_Note','facebook-native-reel: failed=Heavy and mutating runner operations are temporarily paused','Publish_Attempt_Count','0','Studio_Publish_Dispatch_Count','12');
INSERT INTO public.carousel_slides SELECT 'fixture'||g,g,false,jsonb_build_object('PO_Output_ID',jsonb_build_array(10748)) FROM generate_series(1,4) g;
DO $test$
DECLARE def text; old public.platform_outputs; n integer;
BEGIN
 IF has_function_privilege('anon','public.studio_3096_fb0_10748_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.studio_3096_fb0_10748_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.studio_3096_fb0_10748_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'unexpected grants'; END IF;
 SELECT * INTO STRICT old FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_3096_fb0_10748_mae_cas(old.id,old.updated_at,old.error_messages,'reserve','{}');
 IF n<>0 THEN RAISE EXCEPTION 'unbound fixture admitted'; END IF;
 def:=pg_get_functiondef('public.studio_3096_fb0_10748_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure);
 def:=replace(def,'31b676dd4a2dbcedeb5158901e0b10b8',md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','updated_at'])::text));
 def:=replace(def,'0d7366efdeb5d5ddde435b0f4d327cdb',md5(old.error_messages::text));
 def:=replace(def,'1f43272e8d57dad434800ee8c278e03d',(SELECT md5(jsonb_agg(to_jsonb(s) order by s.current_order,s.airtable_record_id)::text) FROM public.carousel_slides s));
 def:=replace(def,'2026-12-01T12:10:22.0431645Z',to_char(now()-interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 EXECUTE def;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE old public.platform_outputs; pending public.platform_outputs; v public.platform_outputs; receipt jsonb; n integer;
 op constant text:='fb0-10748-mae-3096:recCgsnJm9ozFWe5m:60bbe4d1582a7b658988d30e371f84cfe83694abe18f09d586b1f453f53b3366';
 k constant text:='Studio_3096_FB0_10748_MAE_Pending_v1';
BEGIN
 SELECT * INTO STRICT old FROM public.platform_outputs;
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050','output_record_id','recCgsnJm9ozFWe5m','profile_record_id','recF7UAn0LkMZZrWZ','platform','Facebook','output_type','Facebook Photo Set','qualification_run','46592742603','qualification_commit','7de7c1464781bc432b370bf7a774468b18b4fd33','historical_nonpublication_proved',false,'original_approval_at','2026-11-17T05:51:08.986Z','original_scheduled_at','2026-12-01T06:25:00.000Z','planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone','America/Los_Angeles','owner_operation_id',op,'reservation_id','recCgsnJm9ozFWe5m::'||op,'fencing_generation',7);
 SELECT count(*) INTO n FROM public.studio_3096_fb0_10748_mae_cas(old.id,old.updated_at,old.error_messages,'finalize',jsonb_set(receipt,'{state}','"committed"'));
 IF n<>0 THEN RAISE EXCEPTION 'unreserved finalize admitted'; END IF;
 UPDATE public.carousel_slides SET fields=fields||'{"FB_Photo_ID":"known"}' WHERE current_order=1;
 SELECT count(*) INTO n FROM public.studio_3096_fb0_10748_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>0 THEN RAISE EXCEPTION 'changed slide admitted'; END IF;
 UPDATE public.carousel_slides SET fields=fields-'FB_Photo_ID';
 SELECT count(*) INTO n FROM public.studio_3096_fb0_10748_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'reserve failed'; END IF;
 SELECT * INTO STRICT pending FROM public.platform_outputs;
 IF pending.publish_retry_eligible OR pending.auto_publish_enabled IS DISTINCT FROM true OR pending.error_messages-k IS DISTINCT FROM old.error_messages THEN RAISE EXCEPTION 'premature rearm'; END IF;
 receipt:=jsonb_set(receipt,'{state}','"committed"');
 SELECT count(*) INTO n FROM public.studio_3096_fb0_10748_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',jsonb_set(receipt,'{fencing_generation}','8'));
 IF n<>0 THEN RAISE EXCEPTION 'generation change admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_fb0_10748_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'finalize failed'; END IF;
 SELECT * INTO STRICT v FROM public.platform_outputs;
 IF v.publish_retry_eligible IS DISTINCT FROM true OR v.auto_publish_enabled IS DISTINCT FROM true OR v.error_messages->'Studio_3096_Historical_MAE_Receipt' IS DISTINCT FROM receipt OR v.error_messages->'Studio_3096_Historical_Qualification'->'original_history' IS DISTINCT FROM old.error_messages OR v.error_messages ? k OR v.published_at IS NOT NULL THEN RAISE EXCEPTION 'history mismatch'; END IF;
END $test$;
RESET ROLE;
SELECT 'native prep exact reserve/finalize/negative/privilege contracts passed' AS result;
