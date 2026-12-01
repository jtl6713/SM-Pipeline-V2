-- Exact nine original native prep candidates, no provider or new approval.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_native_prep_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":10639,"rid":"recxz5zGmFMWetpjr","id":"d3e4b85c-b8fe-440f-affe-d9d751b85582","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","profile":"recpNlNn6U6eq0M9r","item":"recAOq4JSNdKIqKH6","platform":"Facebook","type":"Facebook Photo Set","slot":"2026-11-26T16:40:00.000Z","secondary":null,"approval":"2026-11-17T18:40:42.208Z","hashes":["c833980106ba42fb8272d73e3706ceda98214a3d476dc062f3bb7ad6096ad139","cb1be0a63fca633aaaaaef28a57bd24a337d92e37db364dab1eec846e00a8e0d","1e4047753a476daa5aca42fae63740e0169d02e9661228ff913c3593bdd27b08","ff41d8b3802e316c957e0cc739ebca5d51bae48173fdfce40f98aafae0376d92"],"stable":"d3d91c737258915c1ed493cd790f2385","bag":"6563ea66ca9cd8c9023130809b2f742d","count":4,"note":"overdue-rescue: target=FB0 | webhook=ok","attempts":"0","dispatch_count":"0","slide_hash":"b49cff5ee462d0113d2631c482359389","tz":"America/New_York"},{"n":10647,"rid":"recNixDs4bjGSNZ0J","id":"5912f9bb-1464-4815-8505-f1e3acbc0f22","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","profile":"recpNlNn6U6eq0M9r","item":"rectSgRyun5wi9c0I","platform":"Instagram","type":"Instagram Carousel","slot":"2026-11-24T20:20:00.000Z","secondary":null,"approval":"2026-11-17T18:39:02.921Z","hashes":["4edb1ab82edceea22f6a6e64c00632b535dd24479755f5ec7268c7786f89f1cb","7078f88583bec930d2ef1f27954d302a31940bb133f9d0231aaba98173a5a513","ec5fc065f1053c018266b7f9cf7ec45506e1471d081fcc47e6148a220308705f","52f8ba4c269365b778f9d2cd9edcea70c7e52aed3a8be7a25cd8d25bb8ef8e29"],"stable":"469cc2d9a508a8c7d0c60b2278d304a8","bag":"4c5df88c3ebf91875a965e76d6f8903a","count":4,"note":"overdue-rescue: target=AP0C | webhook=ok","attempts":"1","dispatch_count":"2","slide_hash":"53ddc5ddde86fc29e43c81ed15036095","tz":"America/New_York"},{"n":10653,"rid":"recXMUftZGz6ezxEA","id":"68a14138-333b-4d40-942a-abd332e86389","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","profile":"recpNlNn6U6eq0M9r","item":"recWSjk9CdGhtJ0Ob","platform":"Instagram","type":"Instagram Carousel","slot":"2026-11-23T20:20:00.000Z","secondary":null,"approval":"2026-11-17T18:38:35.062Z","hashes":["8f8a677d900fef098f92287ffeaef07645d951380907fd8db2443fe75a12e2ad","29e5496e80a41bf1109c3dc2c62c38d1f3ca2b5880c118b9a24ec6fd3c71a002","e84c679604010a0b0415008f68af67de9f9e8b6f4e3535f0493bc7f6e96f07c2","fcd8bed013d91571eb58121ca3cec2362db3b33490a41c1f20d70244ae538b80"],"stable":"6148dc0ea45ac7fde4cadeaeeeebe2c9","bag":"74c48b0763616029edf0aa2b7adc8b06","count":4,"note":"overdue-rescue: target=AP0C | webhook=ok","attempts":"1","dispatch_count":"2","slide_hash":"e2ae2ffd9ba64d71de514a8cc2f78698","tz":"America/New_York"},{"n":10684,"rid":"rec88vr9c02XjmpGC","id":"b7516730-fe69-4943-a29d-59849d8f07b4","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","profile":"recpNlNn6U6eq0M9r","item":"recTfiVrDOQwv7eab","platform":"Instagram","type":"Instagram Carousel","slot":"2026-11-25T20:20:00.000Z","secondary":null,"approval":"2026-11-17T18:36:32.404Z","hashes":["7a481a809602f954221118b798262a256007a6e6c63d5e622f9b69213bc7e367","f983351e0eb4b7ef50688f6c669e6a0adc1311a308462695ecefbdafccd2c14b","006de62b010daa4dc66661ac0d1964e1c7d1d11bf0a70230fca6dad61ce6e03b","9140f10909c3d55108a564470826e8e0363de6db3d731f957bfb8704000d9736"],"stable":"e2eb32daf9f7eb04c585cbe5115ea82c","bag":"34e80d280890a1b9e0c73d681a72f2de","count":4,"note":"overdue-rescue: target=AP0C | webhook=ok","attempts":"1","dispatch_count":"2","slide_hash":"53d3790b99f15bfb629351ed791cfc8c","tz":"America/New_York"},{"n":10688,"rid":"recaaYHCmA1O4Ry8O","id":"828fd264-4787-45ad-a0c9-08c9f29ba543","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","profile":"recpNlNn6U6eq0M9r","item":"recmaNTTOq0LFSohq","platform":"Instagram","type":"Instagram Carousel","slot":"2026-11-30T13:35:00.000Z","secondary":"2026-11-30T13:35:00.000Z","approval":"2026-11-17T03:34:15.082Z","hashes":["bfd7100dc6eaa16b7d00b31ca9b9482923726153e6ad9868e77a32f9b0477d38","7059b19c40037b4eb544bf38d971f0b30ec8d57afef99b17a2d42c0c9dd9a50f","f019d62d3494082e1a3a402643d0e873d69e8479b40d4efd273b2fd4b4e837b6","f6a1de2b7c72928db373712730a85a46849adbbde4740798d44961f07c97e679","021812ba2638095a1a10ee6ce3a629064c9d88bf2c2be91ecdc029128ffd0086","4e3d048eacf2f93a8d6f90e51ebcba8132767a713e690259a71397115df2ab0b","706b0652fe5c1b4ae85a3535d650b3aec8dab368cdad53b9116530047cbc6c0c","960b06cc3657fc53ae6fb7ce1dc3f87700bfb76ac23df14cccb3bb961d8dc46b"],"stable":"fbe135d83024b39c7140c0524fce6c24","bag":"2582f7c3c3363c22abf1579add471fa0","count":8,"note":"overdue-rescue: target=AP0C | webhook=ok","attempts":"1","dispatch_count":"2","slide_hash":"f8b679dc0765b8b4d85e16fd0036ae95","tz":"America/New_York"},{"n":10689,"rid":"recfhnQV9erUEny3F","id":"8ee89f78-9b38-4712-b41d-26c073605f08","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","profile":"recpNlNn6U6eq0M9r","item":"recfq5B4WZtAKAE71","platform":"Instagram","type":"Instagram Carousel","slot":"2026-11-26T20:20:00.000Z","secondary":null,"approval":"2026-11-17T18:39:23.679Z","hashes":["fef703aafc8e31f61601f16f5a677dd1618cdc67fa85cd44dc3d235eecfbb183","d9a217b5844ec01e8826401386290b5eea133e5788f80e53153d9fb4b5d564c0","c5c7c514df82d8be8b638d9ab828e9d0b2cabb6e1dbec4e8d8af52eb2247f3d4","3012a14b4201e344c941a732bf07044be96047eb95412539d7eb33cb2d46a3e8","5d18bf438b12f481efc50bebcebbfa926e105595fb83951cdfb4324e7b684e82","fbabadd238197241ed6ef0e67ab31c0314f75a8b5cb5130a1f4d68ba6e2053a1","67c3ae054e80531fbaae7f0ca78b1e3ff2f3322d8f862b3010a72b5a7debe555","2d10d3d22be9d6ebfafb182b89fbf7a9e0c2e521f0cf424976bb519e5154f193"],"stable":"9fcc5594d0926623334a3ae963bd9f13","bag":"6eca731d34e2e57d52b5add6641a457f","count":8,"note":"overdue-rescue: target=AP0C | webhook=ok","attempts":"1","dispatch_count":"2","slide_hash":"3f7444a1a10c1ce8b98a1210b9921cef","tz":"America/New_York"},{"n":10751,"rid":"recME94AK5AVnJnMr","id":"d0ccfcda-459e-42bb-9821-c463eb0b1182","uuid":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","profile":"recF7UAn0LkMZZrWZ","item":"reccdTCDB1WcyRIja","platform":"Instagram","type":"Instagram Carousel","slot":"2026-11-25T23:20:00.000Z","secondary":null,"approval":"2026-11-17T05:51:47.691Z","hashes":["442ff62a3c60b1e5fb593d43bb5170458bdbaabcee3a82cdf1d12d3dfdd29bc4","be7875ef38c4406cfffc59f70e2e733920385bec6bf941367e94887c204015ba","b0bca43a8a7a8eb16ec768ac8c5ea2968847b95362415bb6f7234249646ac7f1","4f48015d661040b81e38767b7fa190ff167ea66cf6ca4abed51ba4e2d819ee26"],"stable":"ff35f8457132a1f98ff75cb6085a2c1d","bag":"b37f1afdcb3e3955b88249e4cf03f9fc","count":4,"note":"overdue-rescue: target=AP0C | webhook=ok","attempts":"1","dispatch_count":"2","slide_hash":"1a189a9b7d1db26f2f48aa7824f4d046","tz":"America/Los_Angeles"},{"n":10752,"rid":"recPiC0aQouhK6F7R","id":"f6011445-0cba-4534-b69c-a80b01854bf6","uuid":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","profile":"recF7UAn0LkMZZrWZ","item":"rec0iWDPz5Lxfhyro","platform":"Instagram","type":"Instagram Carousel","slot":"2026-11-26T23:20:00.000Z","secondary":null,"approval":"2026-11-17T05:51:50.235Z","hashes":["7466f1f98df534f314809f5b55a68e8179ac84a483fb64d28a923365d7f42c75","690d425e40c55825aa5dd1e33a6e02bebcc29e2fc60a518952cd4c1e495d72bc","07b0e88c464f8840cca335ef21caadcdd9b0d27c3a5461e7935ca4cdc31ed5cd","ab74e69d701ba2cf04aaf478fdfd75075ea9e0196854364fbb51e68787e5e4b6"],"stable":"99be6f161ab1216591c27fe93c565b52","bag":"0c30646199a9aa091344d685c6a79e24","count":4,"note":"overdue-rescue: target=AP0C | webhook=ok","attempts":"1","dispatch_count":"2","slide_hash":"14c07925a3a0ffdba1b54179f2dba4fe","tz":"America/Los_Angeles"},{"n":10823,"rid":"recGzq4VF8IeL1tC8","id":"4f030258-d737-4733-ae99-51d0a6c9f787","uuid":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","profile":"recF7UAn0LkMZZrWZ","item":"rec2uppC5d5Tlrt53","platform":"Instagram","type":"Instagram Carousel","slot":"2026-11-26T03:30:00.000Z","secondary":"2026-11-26T03:30:00.000Z","approval":"2026-11-21T14:30:46.569Z","hashes":["b9219f5abf0980929b49bcdb226c76a60dbd988c236cfd3027ec4592b13f83c4","46cf1214b50bd5f931ec2581765fc1fcaa8c593db5927a531c6743b68e9ae282","f430ff3d1d187aab31d6d00ea7df473a67882fc4b013cf5c2364215046f73dcb","0e99a6b68bbd4668f47705fd16397bb06e510aec17064d3038fec621f332d1ef"],"stable":"ea2c08a523fbe87f2af91bfa3f523f9b","bag":"7cc8b5d01429664ce0f9c8a4c9ffbbc5","count":4,"note":"overdue-rescue: target=AP0C | webhook=ok","attempts":"1","dispatch_count":"2","slide_hash":"8e8968e306cb83c7ed693e73f0e817ab","tz":"America/Los_Angeles"}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; slide_digest text; slide_count integer;
 pending_key constant text:='Studio_3096_Native_Prep_MAE_Pending_v1';
 receipt_key constant text:='Studio_3096_Historical_MAE_Receipt';
 proof_key constant text:='Studio_3096_Historical_Qualification';
BEGIN
 SELECT value INTO s FROM jsonb_array_elements(scope) WHERE value->>'id'=p_id::text;
 IF s IS NULL OR p_expected_updated_at IS NULL OR jsonb_typeof(p_expected_bag) IS DISTINCT FROM 'object' OR octet_length(p_expected_bag::text)>65536 THEN RETURN; END IF;
 SELECT o.* INTO old FROM public.platform_outputs o WHERE o.id=p_id FOR UPDATE;
 IF NOT FOUND OR old.updated_at IS DISTINCT FROM p_expected_updated_at OR old.error_messages IS DISTINCT FROM p_expected_bag
 OR md5((to_jsonb(old)-ARRAY['error_messages','scheduled_post_date','studio_scheduled_at','updated_at'])::text) IS DISTINCT FROM s->>'stable'
 OR md5((old.error_messages-pending_key)::text) IS DISTINCT FROM s->>'bag'
 OR old.output_number IS DISTINCT FROM (s->>'n')::integer OR old.airtable_record_id IS DISTINCT FROM s->>'rid'
 OR old.content_item_airtable_id IS DISTINCT FROM s->>'item' OR old.content_profile_id IS DISTINCT FROM (s->>'uuid')::uuid
 OR old.platform IS DISTINCT FROM s->>'platform' OR old.platform_output_type IS DISTINCT FROM s->>'type'
 OR old.aspect_ratio IS DISTINCT FROM '4:5' OR old.selected_assets->>'aspect_ratio' IS DISTINCT FROM '4:5'
 OR old.selected_clip_count IS DISTINCT FROM (s->>'count')::integer OR old.image_count IS DISTINCT FROM (s->>'count')::integer
 OR old.publish_retry_eligible IS DISTINCT FROM false OR old.auto_publish_enabled IS DISTINCT FROM true OR old.do_not_publish IS DISTINCT FROM false
 OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR old.publish_method IS DISTINCT FROM 'Automated' OR old.publish_status IS DISTINCT FROM 'Ready to Schedule'
 OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
 OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
 OR old.error_messages ?| ARRAY[proof_key,receipt_key,'Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles cp WHERE cp.id=old.content_profile_id AND cp.airtable_record_id=s->>'profile')
 THEN RETURN; END IF;
 mark:=old.error_messages->'Studio_3096_Native_Original_Ratio_Proof_v1';prior:=old.error_messages->pending_key;
 IF mark->>'media_run' IS DISTINCT FROM '46574455620' OR mark->>'renewed_media_run' IS DISTINCT FROM '46577399068' OR mark->>'owner_run' IS DISTINCT FROM '46574455639'
 OR mark->'sha256' IS DISTINCT FROM s->'hashes' OR mark->>'record_id' IS DISTINCT FROM s->>'rid'
 OR mark->>'historical_nonpublication_proved' IS DISTINCT FROM 'false' OR mark->>'retry_authorized' IS DISTINCT FROM 'false'
 OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM s->>'approval'
 OR old.error_messages->>'Studio_Publish_Dispatch_Note' IS DISTINCT FROM s->>'note'
 OR old.error_messages->>'Publish_Attempt_Count' IS DISTINCT FROM s->>'attempts'
 OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS DISTINCT FROM s->>'dispatch_count'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','Manual_Published_URL','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID','Replace_Transaction_ID','Replace_Fingerprint']) k WHERE nullif(btrim(old.error_messages->>k),'') IS NOT NULL)
 THEN RETURN; END IF;
 -- Lock and recheck the exact previously observed linked final-approved inventory.
 SELECT count(*),md5(jsonb_agg(to_jsonb(sl) order by sl.current_order,sl.airtable_record_id)::text) INTO slide_count,slide_digest
 FROM (SELECT * FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND cs.deleted_from_carousel=false FOR SHARE) sl;
 IF slide_count IS DISTINCT FROM (s->>'count')::integer OR slide_digest IS DISTINCT FROM s->>'slide_hash' THEN RETURN; END IF;
 IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'version' IS DISTINCT FROM '3096-historical-mae-v1'
 OR p_receipt->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR p_receipt->>'output_record_id' IS DISTINCT FROM s->>'rid' OR p_receipt->>'profile_record_id' IS DISTINCT FROM s->>'profile'
 OR p_receipt->>'platform' IS DISTINCT FROM s->>'platform' OR p_receipt->>'output_type' IS DISTINCT FROM s->>'type'
 OR p_receipt->>'qualification_run' IS DISTINCT FROM '46577399068' OR p_receipt->>'qualification_commit' IS DISTINCT FROM 'b45986a158172918bd28d5f81b52b988c4d1ab35'
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('native-prep-mae-3096:'||(s->>'rid')||':'||(s->'hashes'->>0))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz<'2026-12-01T04:42:01.0002965Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-01T04:42:01.0002965Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  bag:=old.error_messages-pending_key;
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-01T04:42:01.0002965Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit','b45986a158172918bd28d5f81b52b988c4d1ab35','workflow_run','46577399068',
    'historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
    'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',s->'hashes'),
    'media',(SELECT jsonb_object_agg(k,to_jsonb(old)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k),
    'original_history',bag);
  RETURN QUERY UPDATE public.platform_outputs o SET publish_retry_eligible=true,
   updated_at=clock_timestamp(),error_messages=bag||jsonb_build_object(proof_key,proof,receipt_key,p_receipt)
   WHERE o.id=old.id RETURNING o.id;
 ELSE RETURN; END IF;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_native_prep_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_native_prep_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
