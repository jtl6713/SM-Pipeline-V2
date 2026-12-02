\set ON_ERROR_STOP on
\ir historical-mae-body-cas-3096.sql
CREATE TABLE public.carousel_slides(airtable_record_id text,current_order integer,deleted_from_carousel boolean,fields jsonb);
GRANT SELECT,UPDATE ON public.carousel_slides TO service_role;
\ir ../migrations/20261202_native_prep_10711_mae.sql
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

-- Exact reviewed #10711 uses a separate fresh proof and only one replacement archive.
DELETE FROM public.carousel_slides;
UPDATE public.content_profiles SET id='aa4b857d-e588-46aa-97ba-77cdd3c25dff',airtable_record_id='recF7UAn0LkMZZrWZ';
UPDATE public.platform_outputs SET id='e9186c79-688a-435e-9a6f-cc2df624c4f1',airtable_record_id='rec2ckV8CFnyqu0l6',content_profile_id='aa4b857d-e588-46aa-97ba-77cdd3c25dff',content_item_airtable_id='recSl4S8ibLZQlJvd',output_number=10711,
 platform='Instagram',platform_output_type='Instagram Carousel',review_status='Approved',output_status='Approved for Publishing',publish_status='Ready to Schedule',render_status='Native Photo Route',publish_method='Automated',do_not_publish=false,auto_publish_enabled=true,publish_retry_eligible=false,
 scheduled_post_date='2026-11-24T23:20:00.000Z',studio_scheduled_at=NULL,youtube_scheduled_publish_at=NULL,aspect_ratio='4:5',selected_clip_count=8,image_count=8,output_caption='original caption',
 selected_assets=jsonb_build_object('aspect_ratio','4:5','selected_clips',(SELECT jsonb_agg(jsonb_build_object('url',v) ORDER BY ord) FROM jsonb_array_elements_text($urls$["https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/3.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec2ckV8CFnyqu0l6/slide-5-80a34fff33af978ae54b8acf2f53ca325b7f33aa22e3bc0a89ce58122302691a.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/5.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/6.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/7.jpg"]$urls$::jsonb) WITH ORDINALITY t(v,ord))),
 render_clip_list=(SELECT jsonb_agg(jsonb_build_object('url',v) ORDER BY ord) FROM jsonb_array_elements_text($urls$["https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/3.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec2ckV8CFnyqu0l6/slide-5-80a34fff33af978ae54b8acf2f53ca325b7f33aa22e3bc0a89ce58122302691a.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/5.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/6.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/7.jpg"]$urls$::jsonb) WITH ORDINALITY t(v,ord)),
 error_messages=jsonb_build_object('Studio_3096_10711_Owner_Reviewed_Slide_v1',jsonb_build_object('approval_comment','7336803267','review_provenance','owner_chat_acceptance_not_authenticated_factory_submission','order',5,'slide_record_id','recadfed6fd61e94d','sha256','80a34fff33af978ae54b8acf2f53ca325b7f33aa22e3bc0a89ce58122302691a','archive_drive_id','1JpGM6pW-zFcMYRcsesDPEO_P1uVoqBsW','candidate_url','https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec2ckV8CFnyqu0l6/slide-5-80a34fff33af978ae54b8acf2f53ca325b7f33aa22e3bc0a89ce58122302691a.jpg'),
 'Review_Decision_At','2026-11-17T05:51:36.243Z','Studio_Publish_Dispatch_Note','overdue-rescue: target=AP0C | webhook=ok','Publish_Attempt_Count','1','Studio_Publish_Dispatch_Count','2','IG_Carousel_Parent_Status','Not Created','IG_Carousel_Last_Completed_Stage','None');
INSERT INTO public.carousel_slides SELECT 'fixture'||g,g,false,jsonb_build_object('PO_Output_ID',jsonb_build_array(10711)) FROM generate_series(1,8) g;
DO $test$
DECLARE def text; old public.platform_outputs; n integer; checked text:=to_char(now()-interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'); receipt jsonb; v public.platform_outputs; tech jsonb;
BEGIN
 SELECT * INTO STRICT old FROM public.platform_outputs;
 tech:=jsonb_build_object('sha256',$hashes$["1b08b57f4841da091b866e9fb4ae8a065decc747f60c2ccaa71b9e38a9bfb7d4","0bd25c176ff7a1e87f327d5503ffdea8bdf77e2c163e4bf3e993eef89c6567ba","f91168f3bfe0dd8a2eb310baae2c37531e0c7b1ea66e57bc66bf62c6b876e7c9","a2c7d52dadf506d5d49873a916efd0fd046b69a01b18354fdde31ae466923885","80a34fff33af978ae54b8acf2f53ca325b7f33aa22e3bc0a89ce58122302691a","d78325b523e101bed119c4b6741e7e425d0d2c01477802b89304660d9b46a1b2","7b36877cf0dc1f3a35bb7ac471d86a99053bf6986405f7e8bc06f3553ce6cae4","f51f9f258dac5694ecfdf5ea1ae145746bfe6fe6c755e55bed6f1654d9d12c76"]$hashes$::jsonb,'owner_reviewed_repair',old.error_messages->'Studio_3096_10711_Owner_Reviewed_Slide_v1');
 IF NOT public.studio_3096_owner_reviewed_media_valid(to_jsonb(old),jsonb_build_object('original_approval_at','2026-11-17T05:51:36.243Z','original_scheduled_at','2026-11-24T23:20:00.000Z','checked_at','2026-12-02T07:21:58.444931+00:00','technical',tech)) THEN RAISE EXCEPTION 'reviewed proof rejected'; END IF;
 IF public.studio_3096_owner_reviewed_media_valid(to_jsonb(old),jsonb_build_object('original_approval_at','2026-11-17T05:51:36.243Z','original_scheduled_at','2026-11-24T23:20:00.000Z','checked_at','2026-12-02T07:21:58.444931+00:00','technical',jsonb_set(tech,'{sha256,4}','"wrong"'))) THEN RAISE EXCEPTION 'changed slide accepted'; END IF;
 def:=pg_get_functiondef('public.studio_3096_owner_reviewed_media_valid(jsonb,jsonb)'::regprocedure);
 EXECUTE replace(def,'2026-12-02T07:21:58.444931+00:00',checked);
 def:=pg_get_functiondef('public.studio_3096_native_prep_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure);
 def:=replace(def,'4ac0fbf8472c881b12c4ad68fcb87a2e',md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','updated_at'])::text));
 def:=replace(def,'7d3d2cd45686326ccae54a74878a8485',md5(old.error_messages::text));
 def:=replace(def,'0eb820e8fe472986a13e0ce7b246f71e',(SELECT md5(jsonb_agg(to_jsonb(s) order by s.current_order,s.airtable_record_id)::text) FROM public.carousel_slides s));
 EXECUTE replace(def,'2026-12-02T07:21:58.444931+00:00',checked);
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050','output_record_id','rec2ckV8CFnyqu0l6','profile_record_id','recF7UAn0LkMZZrWZ','platform','Instagram','output_type','Instagram Carousel','qualification_run','46831665211','qualification_commit','f1fcb7cafc22b45554408be19e2429a10e536b18','historical_nonpublication_proved',false,'original_approval_at','2026-11-17T05:51:36.243Z','original_scheduled_at','2026-11-24T23:20:00.000Z','planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone','America/Los_Angeles','owner_operation_id','native-prep-mae-3096:rec2ckV8CFnyqu0l6:1b08b57f4841da091b866e9fb4ae8a065decc747f60c2ccaa71b9e38a9bfb7d4','reservation_id','rec2ckV8CFnyqu0l6::native-prep-mae-3096:rec2ckV8CFnyqu0l6:1b08b57f4841da091b866e9fb4ae8a065decc747f60c2ccaa71b9e38a9bfb7d4','fencing_generation',7);
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',jsonb_set(receipt,'{qualification_run}','"wrong"'));
 IF n<>0 THEN RAISE EXCEPTION 'wrong run accepted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>1 THEN RAISE EXCEPTION '10711 reserve failed'; END IF;
 SELECT * INTO STRICT v FROM public.platform_outputs;
 IF v.publish_retry_eligible THEN RAISE EXCEPTION '10711 prematurely rearmed'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_native_prep_mae_cas(v.id,v.updated_at,v.error_messages,'finalize',jsonb_set(receipt,'{state}','"committed"'));
 IF n<>1 THEN RAISE EXCEPTION '10711 finalize failed'; END IF;
 SELECT * INTO STRICT v FROM public.platform_outputs;
 IF v.publish_retry_eligible IS DISTINCT FROM true OR v.error_messages->'Studio_3096_Historical_Qualification'->'technical'->>'original_approved_revision' IS DISTINCT FROM 'false' OR NOT public.studio_3096_owner_reviewed_media_valid(to_jsonb(v),v.error_messages->'Studio_3096_Historical_Qualification') OR v.error_messages->'Studio_3096_Historical_Qualification'->'original_history' IS DISTINCT FROM old.error_messages THEN RAISE EXCEPTION '10711 proof/history mismatch'; END IF;
END $test$;
SELECT '10711 reviewed slide native prep reservation test passed' AS result;
