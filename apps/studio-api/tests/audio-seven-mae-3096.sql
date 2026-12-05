\set ON_ERROR_STOP on
\ir historical-mae-body-cas-3096.sql
ALTER TABLE public.platform_outputs ADD COLUMN render_total_frames integer;
ALTER TABLE public.platform_outputs ADD COLUMN publish_hold_source text;
ALTER TABLE public.platform_outputs ADD COLUMN publish_hold_actor text;
CREATE TABLE public.media_assets(airtable_record_id text PRIMARY KEY,active boolean,do_not_use boolean,asset_role text,media_class text,asset_status text,google_drive_file_id text,file_size_bytes bigint,metadata jsonb);
CREATE TABLE public.platform_output_hold_events(output_uuid uuid,operation text,occurred_at timestamptz);
GRANT SELECT,UPDATE ON public.media_assets TO service_role;
GRANT SELECT ON public.platform_output_hold_events TO service_role;
\ir ../migrations/20261201_audio_seven_mae_3096.sql
SET timezone='UTC';
-- Existing rows are synthetic test fixtures only.
DELETE FROM public.platform_outputs;
DELETE FROM public.content_profiles;
DO $setup$
DECLARE scope jsonb:=(substring(pg_get_functiondef('public.studio_3096_audio_seven_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure) from '\$scope\$(.*?)\$scope\$'))::jsonb;
 t jsonb; v jsonb; o public.platform_outputs; def text; clips jsonb; bag jsonb; fields jsonb; idx integer;
BEGIN
 IF jsonb_array_length(scope)<>7 THEN RAISE EXCEPTION 'scope not seven'; END IF;
 IF has_function_privilege('anon','public.studio_3096_audio_seven_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.studio_3096_audio_seven_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.studio_3096_audio_seven_mae_cas(uuid,timestamptz,jsonb,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'unexpected grants'; END IF;
 def:=pg_get_functiondef('public.studio_3096_audio_seven_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure);
 FOR t IN SELECT value FROM jsonb_array_elements(scope) LOOP
  INSERT INTO public.content_profiles VALUES ((t->>'uuid')::uuid,t->>'profile') ON CONFLICT DO NOTHING;
  bag:=jsonb_build_object('Review_Decision_At',t->>'approval','Selected_Music_Media_Asset_ID',t->>'asset','Voiceover_URL',t->>'voice','Music_URL',t->>'music','Studio_Media_Contract_Receipt_JSON',jsonb_build_object('sha256',t->'hashes'->>0)::text,'SM_Factory_Supabase_Approval_Receipt',jsonb_build_object('request_id',t->>'approval_request','approved_at',t->>'approval','output_record_id',t->>'rid','authority','supabase','actor_provenance','authenticated_factory_submission'));
  INSERT INTO public.media_assets VALUES (t->>'asset',true,false,'Music','Audio','Available',t->>'drive',(t->>'bytes')::bigint,jsonb_build_object('rights_status','Owned','music_duration_probe_v1',jsonb_build_object('sha256',t->>'music_sha','drive_file_id',t->>'drive','method','ffprobe','duration_seconds',(t->>'source_seconds')::numeric))) ON CONFLICT DO NOTHING;
  INSERT INTO public.platform_output_hold_events VALUES ((t->>'id')::uuid,'held',(t->>'held')::timestamptz),((t->>'id')::uuid,'released',(t->>'released')::timestamptz);
  INSERT INTO public.platform_outputs(id,airtable_record_id,content_profile_id,content_item_id,content_item_airtable_id,output_number,platform,platform_output_type,review_status,output_status,publish_status,render_status,publish_method,do_not_publish,auto_publish_enabled,publish_retry_eligible,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,aspect_ratio,render_total_frames,final_file_url,studio_preview_url,output_caption,error_messages,updated_at,publish_hold_reason,publish_hold_source,publish_hold_actor,publish_hold_set_at,publish_hold_released_at)
  VALUES ((t->>'id')::uuid,t->>'rid',(t->>'uuid')::uuid,'11111111-1111-4111-8111-111111111111',t->>'item',(t->>'n')::int,t->>'platform',t->>'type','Approved','Approved for Publishing','Ready to Schedule','Rendered','Automated',false,(t->>'auto')::boolean,(t->>'retry')::boolean,(t->>'slot')::timestamptz,(t->>'secondary')::timestamptz,(t->>'yt')::timestamptz,'9:16',(t->>'frames')::int,t->>'final',t->>'preview','original caption',bag,now(),t->>'hold','pipeline','system',(t->>'held')::timestamptz,(t->>'released')::timestamptz);
  SELECT * INTO STRICT o FROM public.platform_outputs p WHERE p.id=(t->>'id')::uuid;
  def:=replace(def,t->>'stable',md5((to_jsonb(o)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at','auto_publish_enabled','publish_retry_eligible'])::text));
  def:=replace(def,t->>'bag',md5(o.error_messages::text));
 END LOOP;
 def:=replace(def,'2026-12-01T19:10:52Z',to_char(now()-interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 EXECUTE def;
END $setup$;
SET ROLE service_role;
DO $test$
DECLARE scope jsonb:=(substring(pg_get_functiondef('public.studio_3096_audio_seven_mae_cas(uuid,timestamptz,jsonb,text,jsonb)'::regprocedure) from '\$scope\$(.*?)\$scope\$'))::jsonb;
 t jsonb; old public.platform_outputs; pending public.platform_outputs; result public.platform_outputs; receipt jsonb; n integer; op text; k constant text:='Studio_3096_Audio_Seven_MAE_Pending_v1';
BEGIN
 FOR t IN SELECT value FROM jsonb_array_elements(scope) LOOP
  SELECT * INTO STRICT old FROM public.platform_outputs p WHERE p.id=(t->>'id')::uuid;
  op:='audio-seven-mae-3096:'||(t->>'rid')||':'||(t->'hashes'->>0);
  receipt:=jsonb_build_object('version','3096-historical-mae-v1','state','pending_commit','authorization_comment','7264651050','output_record_id',t->>'rid','profile_record_id',t->>'profile','platform',t->>'platform','output_type',t->>'type','qualification_run','46723047257','qualification_commit','84f1c761c2a48c5159d5f65cb2b32e7acb7e4ca7','historical_nonpublication_proved',false,'original_approval_at',t->>'approval','original_scheduled_at',t->>'slot','planned_at',now(),'scheduled_for',now()+interval '2 hours','time_zone',t->>'tz','owner_operation_id',op,'reservation_id',(t->>'rid')||'::'||op,'fencing_generation',7);
  SELECT count(*) INTO n FROM public.studio_3096_audio_seven_mae_cas(old.id,old.updated_at,old.error_messages,'finalize',jsonb_set(receipt,'{state}','"committed"'));
  IF n<>0 THEN RAISE EXCEPTION 'unreserved finalize admitted'; END IF;
  UPDATE public.media_assets SET do_not_use=true WHERE airtable_record_id=t->>'asset';
  SELECT count(*) INTO n FROM public.studio_3096_audio_seven_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
  IF n<>0 THEN RAISE EXCEPTION 'excluded music admitted'; END IF;
  UPDATE public.media_assets SET do_not_use=false WHERE airtable_record_id=t->>'asset';
  SELECT count(*) INTO n FROM public.studio_3096_audio_seven_mae_cas(old.id,old.updated_at,old.error_messages,'reserve',receipt);
  IF n<>1 THEN RAISE EXCEPTION 'reserve failed %',old.output_number; END IF;
  SELECT * INTO STRICT pending FROM public.platform_outputs p WHERE p.id=old.id;
  IF pending.publish_retry_eligible IS DISTINCT FROM false OR pending.auto_publish_enabled IS DISTINCT FROM false OR pending.error_messages-k IS DISTINCT FROM old.error_messages OR pending.publish_hold_reason IS DISTINCT FROM old.publish_hold_reason THEN RAISE EXCEPTION 'premature rearm'; END IF;
  receipt:=jsonb_set(receipt,'{state}','"committed"');
  SELECT count(*) INTO n FROM public.studio_3096_audio_seven_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',jsonb_set(receipt,'{fencing_generation}','8'));
  IF n<>0 THEN RAISE EXCEPTION 'generation change admitted'; END IF;
  SELECT count(*) INTO n FROM public.studio_3096_audio_seven_mae_cas(pending.id,pending.updated_at,pending.error_messages,'finalize',receipt);
  IF n<>1 THEN RAISE EXCEPTION 'finalize failed %',old.output_number; END IF;
  SELECT * INTO STRICT result FROM public.platform_outputs p WHERE p.id=old.id;
  IF result.publish_retry_eligible IS DISTINCT FROM true OR result.auto_publish_enabled IS DISTINCT FROM true OR result.error_messages->'Studio_3096_Historical_MAE_Receipt' IS DISTINCT FROM receipt OR result.error_messages->'Studio_3096_Audio_Seven_Archived_v1'->'original_bag' IS DISTINCT FROM old.error_messages OR result.error_messages ? k OR result.published_at IS NOT NULL OR result.publish_hold_reason IS NOT NULL OR result.final_file_url IS DISTINCT FROM old.final_file_url OR result.studio_preview_url IS DISTINCT FROM old.studio_preview_url THEN RAISE EXCEPTION 'history mismatch'; END IF;
  IF result.platform='YouTube' AND result.youtube_scheduled_publish_at IS DISTINCT FROM result.scheduled_post_date THEN RAISE EXCEPTION 'YouTube clocks mismatch'; END IF;
  SELECT count(*) INTO n FROM public.studio_3096_audio_seven_mae_cas(result.id,result.updated_at,result.error_messages,'finalize',receipt);
  IF n<>0 THEN RAISE EXCEPTION 'committed replay admitted'; END IF;
 END LOOP;
END $test$;
RESET ROLE;
SELECT 'seven original galleries reserve/finalize/negative/privilege contracts passed' AS result;
