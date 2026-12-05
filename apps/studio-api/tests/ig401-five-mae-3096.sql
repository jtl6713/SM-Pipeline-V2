\set ON_ERROR_STOP on
\ir historical-mae-body-cas-3096.sql
CREATE TABLE public.carousel_slides(airtable_record_id text,current_order integer,deleted_from_carousel boolean,fields jsonb);
GRANT SELECT,UPDATE ON public.carousel_slides TO service_role;
\ir ../migrations/20261201_ig401_five_mae_3096.sql
SET timezone='UTC';
UPDATE public.content_profiles SET id='63c2e81b-0cd1-423d-a033-11366e69bdee',airtable_record_id='recgtK8Z7eNADNtVy';
UPDATE public.platform_outputs SET id='0c0bbaca-19f5-4bfa-a1d0-f9d0a443d69a',airtable_record_id='recH0tGEBIomT77Ew',content_profile_id='63c2e81b-0cd1-423d-a033-11366e69bdee',content_item_airtable_id='rec9TJt9vHt69Tlbf',output_number=9868,
 platform='Instagram',platform_output_type='Instagram Carousel',review_status='Approved',output_status='Approved for Publishing',publish_status='Ready to Publish',ig_carousel_status='Assets Ready',render_status='Native Photo Route',publish_method='Automated',do_not_publish=false,auto_publish_enabled=false,publish_retry_eligible=false,
 scheduled_post_date='2026-11-19T10:30:00.000Z',studio_scheduled_at=NULL,youtube_scheduled_publish_at=NULL,aspect_ratio='4:5',selected_assets='{"aspect_ratio":"4:5"}',selected_clip_count=4,image_count=4,output_caption='original caption',
 error_messages=jsonb_build_object('Studio_3096_Legacy_Approved_Gallery_Provenance_v1',jsonb_build_object('audit_run','46659079159','publication_authorized',false,'original_approval_at','2026-11-06T12:42:27.270Z','slide_count',4), 'Studio_Overdue_Provider_Readonly_Reconciled_20261121',jsonb_build_object('exact_owner_audit_run',44884608568,'saved_publication_receipt',false),'Publish_Locked_At','2026-11-18T10:30:52Z','IG_Carousel_Error_Stage','AP1C Child Creation','IG_Carousel_Error_Message','HTTP 401',
 'Review_Decision_At','2026-11-06T12:42:27.270Z','Studio_Publish_Dispatch_Note','overdue-rescue: target=AP1C | webhook=ok','Publish_Attempt_Count','2','Studio_Publish_Dispatch_Count','2');
INSERT INTO public.carousel_slides SELECT 'fixture'||g,g,false,jsonb_build_object('PO_Output_ID',jsonb_build_array(9868)) FROM generate_series(1,4) g;
DO $test$
DECLARE def text; old public.platform_outputs; n integer;
BEGIN
 IF has_function_privilege('anon','public.studio_3096_ig401_five_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.studio_3096_ig401_five_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.studio_3096_ig401_five_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'unexpected grants'; END IF;
 SELECT * INTO STRICT old FROM public.platform_outputs;
 SELECT count(*) INTO n FROM public.studio_3096_ig401_five_mae_cas(old.id,old.updated_at,old.error_messages,'reserve','{}');
 IF n<>0 THEN RAISE EXCEPTION 'unbound fixture admitted'; END IF;
 def:=pg_get_functiondef('public.studio_3096_ig401_five_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure);
 def:=replace(def,'d0677e5048807246c60df3da974db226',md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','updated_at'])::text));
 def:=replace(def,'c95016bd26ef3b6e459be363f5c690d0',md5(old.error_messages::text));
 def:=replace(def,'fb6c0fc624fb0becef6b1051ac8bf42c',(SELECT md5(jsonb_agg(to_jsonb(s) order by s.current_order,s.airtable_record_id)::text) FROM public.carousel_slides s));
 def:=replace(def,'2026-12-01T14:05:55.252546Z',to_char(now()-interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 EXECUTE def;
END $test$;
SET ROLE service_role;
DO $test$
DECLARE old public.platform_outputs; pending public.platform_outputs; v public.platform_outputs; receipt jsonb; n integer;
 op constant text:='ig401-five-mae-3096:recH0tGEBIomT77Ew:67e13205e9cb0bf6c83bf076bd4029dd425868dfc85db3a6da227e2dc6a88ee0';
 k constant text:='Studio_3096_IG401_Five_MAE_Pending_v1';
BEGIN
 SELECT * INTO STRICT old FROM public.platform_outputs;
 receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050','output_record_id','recH0tGEBIomT77Ew','profile_record_id','recgtK8Z7eNADNtVy','platform','Instagram','output_type','Instagram Carousel','qualification_run','46659079159','qualification_commit','49d1676b335fe80b48390ed8c73414a0094fc084','historical_nonpublication_proved',false,'original_approval_at','2026-11-06T12:42:27.270Z','original_scheduled_at','2026-11-19T10:30:00.000Z','planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone','America/New_York','owner_operation_id',op,'reservation_id','recH0tGEBIomT77Ew::'||op,'fencing_generation',7);
 SELECT count(*) INTO n FROM public.studio_3096_ig401_five_mae_cas(old.id,old.updated_at,old.error_messages,'finalize',jsonb_set(receipt,'{state}','"committed"'));
 IF n<>0 THEN RAISE EXCEPTION 'unreserved finalize admitted'; END IF;
 UPDATE public.carousel_slides SET fields=fields||'{"FB_Photo_ID":"known"}' WHERE current_order=1;
 SELECT count(*) INTO n FROM public.studio_3096_ig401_five_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>0 THEN RAISE EXCEPTION 'changed slide admitted'; END IF;
 UPDATE public.carousel_slides SET fields=fields-'FB_Photo_ID';
 SELECT count(*) INTO n FROM public.studio_3096_ig401_five_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'reserve failed'; END IF;
 SELECT * INTO STRICT pending FROM public.platform_outputs;
 IF pending.publish_retry_eligible OR pending.auto_publish_enabled OR pending.error_messages-k IS DISTINCT FROM old.error_messages THEN RAISE EXCEPTION 'premature rearm'; END IF;
 receipt:=jsonb_set(receipt,'{state}','"committed"');
 SELECT count(*) INTO n FROM public.studio_3096_ig401_five_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',jsonb_set(receipt,'{fencing_generation}','8'));
 IF n<>0 THEN RAISE EXCEPTION 'generation change admitted'; END IF;
 SELECT count(*) INTO n FROM public.studio_3096_ig401_five_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',receipt);
 IF n<>1 THEN RAISE EXCEPTION 'finalize failed'; END IF;
 SELECT * INTO STRICT v FROM public.platform_outputs;
 IF v.publish_retry_eligible IS DISTINCT FROM true OR v.auto_publish_enabled IS DISTINCT FROM true OR v.error_messages->'Studio_3096_Historical_MAE_Receipt' IS DISTINCT FROM receipt OR v.error_messages->'Studio_3096_IG401_Archived_Attempt_v1'->'original_bag' IS DISTINCT FROM old.error_messages OR v.error_messages ? 'Publish_Locked_At' OR v.error_messages->'Studio_3096_Historical_Qualification'->'original_history' IS DISTINCT FROM (v.error_messages-ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt']) OR v.error_messages ? k OR v.published_at IS NOT NULL THEN RAISE EXCEPTION 'history mismatch'; END IF;
END $test$;
RESET ROLE;
SELECT 'native prep exact reserve/finalize/negative/privilege contracts passed' AS result;
