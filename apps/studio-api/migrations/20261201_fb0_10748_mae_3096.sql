-- Exact #10748 original FB0 candidate; provider audit 46597286317, fence 46643406661. No immediate publishing.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_fb0_10748_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":10748,"rid":"recCgsnJm9ozFWe5m","id":"703a8f84-0da6-40b3-b359-61a894b90d6e","uuid":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","profile":"recF7UAn0LkMZZrWZ","item":"recB0nskqLspgq0zi","platform":"Facebook","type":"Facebook Photo Set","slot":"2026-12-01T06:25:00.000Z","secondary":"2026-12-01T06:25:00.000Z","approval":"2026-11-17T05:51:08.986Z","hashes":["60bbe4d1582a7b658988d30e371f84cfe83694abe18f09d586b1f453f53b3366","2ebd13b98e83f0a2dbe1adddbac477c0eac7dda40966d335fabde818c1ae8d09","f92014069fc398e8bf9bcfa8e857ce8b107e1be6a2c12c44d0334fc6321b774b","659523d9c5196c84388ad21a55044292de285b73340c160d5dec6b5c0f32e729"],"stable":"31b676dd4a2dbcedeb5158901e0b10b8","bag":"0d7366efdeb5d5ddde435b0f4d327cdb","count":4,"note":"facebook-native-reel: failed=Heavy and mutating runner operations are temporarily paused","attempts":"0","dispatch_count":"12","slide_hash":"1f43272e8d57dad434800ee8c278e03d","tz":"America/Los_Angeles"}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; slide_digest text; slide_count integer;
 pending_key constant text:='Studio_3096_FB0_10748_MAE_Pending_v1';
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
 mark:=old.error_messages->'Studio_3096_FB0_10748_Original_Ratio_Proof_v1';prior:=old.error_messages->pending_key;
 IF mark->>'media_run' IS DISTINCT FROM '46592742603'
 OR mark->'sha256' IS DISTINCT FROM s->'hashes' OR mark->>'record_id' IS DISTINCT FROM s->>'rid'
 OR mark->>'historical_nonpublication_proved' IS DISTINCT FROM 'false' OR mark->>'retry_authorized' IS DISTINCT FROM 'false'
 OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM s->>'approval'
 OR old.error_messages->>'Studio_Publish_Dispatch_Note' IS DISTINCT FROM s->>'note'
 OR old.error_messages->>'Publish_Attempt_Count' IS DISTINCT FROM s->>'attempts'
 OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS DISTINCT FROM s->>'dispatch_count'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Publish_Locked_At','Platform_Post_ID','Platform_Media_ID','Manual_Published_URL','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID','FB_Photo_IDs_JSON','Replace_Transaction_ID','Replace_Fingerprint']) k WHERE nullif(btrim(old.error_messages->>k),'') IS NOT NULL)
 THEN RETURN; END IF;
 -- Lock and recheck the exact previously observed linked final-approved inventory.
 SELECT count(*),md5(jsonb_agg(to_jsonb(sl) order by sl.current_order,sl.airtable_record_id)::text) INTO slide_count,slide_digest
 FROM (SELECT * FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND cs.deleted_from_carousel=false FOR SHARE) sl;
 IF slide_count IS DISTINCT FROM (s->>'count')::integer OR slide_digest IS DISTINCT FROM s->>'slide_hash' THEN RETURN; END IF;
 IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'version' IS DISTINCT FROM '3096-historical-mae-v1'
 OR p_receipt->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR p_receipt->>'output_record_id' IS DISTINCT FROM s->>'rid' OR p_receipt->>'profile_record_id' IS DISTINCT FROM s->>'profile'
 OR p_receipt->>'platform' IS DISTINCT FROM s->>'platform' OR p_receipt->>'output_type' IS DISTINCT FROM s->>'type'
 OR p_receipt->>'qualification_run' IS DISTINCT FROM '46592742603' OR p_receipt->>'qualification_commit' IS DISTINCT FROM '7de7c1464781bc432b370bf7a774468b18b4fd33'
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('fb0-10748-mae-3096:'||(s->>'rid')||':'||(s->'hashes'->>0))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz<'2026-12-01T12:10:22.0431645Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-01T12:10:22.0431645Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  bag:=old.error_messages-pending_key;
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-01T12:10:22.0431645Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit','7de7c1464781bc432b370bf7a774468b18b4fd33','workflow_run','46592742603',
    'historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
    'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',s->'hashes'),
    'media',(SELECT jsonb_object_agg(k,to_jsonb(old)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k),
    'original_history',bag);
  RETURN QUERY UPDATE public.platform_outputs o SET publish_retry_eligible=true,auto_publish_enabled=true,
   updated_at=clock_timestamp(),error_messages=bag||jsonb_build_object(proof_key,proof,receipt_key,p_receipt)
   WHERE o.id=old.id RETURNING o.id;
 ELSE RETURN; END IF;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_fb0_10748_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_fb0_10748_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
