-- Exact two original FB0 candidates; provider audit 46591546431, fence 46592730444. No immediate publishing.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_fb0_disabled_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":10638,"rid":"recWvmgW3HdfyKEK5","id":"2dbdb431-3d78-45c7-b087-087a2621cbe8","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","profile":"recpNlNn6U6eq0M9r","item":"recTfiVrDOQwv7eab","platform":"Facebook","type":"Facebook Photo Set","slot":"2026-11-22T10:30:00.000Z","secondary":null,"approval":"2026-11-21T03:22:50.427Z","hashes":["7a481a809602f954221118b798262a256007a6e6c63d5e622f9b69213bc7e367","f983351e0eb4b7ef50688f6c669e6a0adc1311a308462695ecefbdafccd2c14b","006de62b010daa4dc66661ac0d1964e1c7d1d11bf0a70230fca6dad61ce6e03b","9140f10909c3d55108a564470826e8e0363de6db3d731f957bfb8704000d9736"],"stable":"90acddd4cb60aec41655d6294e7b81ff","bag":"97959f1131f9762aee59001ab31bad70","count":4,"note":"overdue-rescue: target=FB0 | webhook=ok","attempts":"3","dispatch_count":"2","slide_hash":"44385c0d2c6f16aeb9199b0fc69f2068","tz":"America/New_York"},{"n":10671,"rid":"recNvok6XMN6zOSHa","id":"c194b23d-3f32-455a-be31-4bae0217edac","uuid":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","profile":"recpNlNn6U6eq0M9r","item":"recZFUBM3WStLa4Aw","platform":"Facebook","type":"Facebook Photo Set","slot":"2026-11-21T21:30:00.000Z","secondary":null,"approval":"2026-11-21T03:22:45.919Z","hashes":["c5f3cc8c8170291b29be81080ccf428f3e7847979c633e318c360a4ff4922f2e","848e20ee6568622791419b924ea3ac4715a29a8b5d16306773e469c66e91e5ad","62be3919a99c133b3776fe6114bb6ccadf24e27c1b57b63f8891880469d81604","e979a5d40aed9f977017dbcbe3d87730fe73fbed519d4db40d68703a24335806","ac55df4141be0976b3a9d03257ee8391987583c773826db4298865061173a85e","ace505b4ed87b29142330589ac677850311063612d65656c06a1b0ec16917865","c2b75a7da57f779d4b57fc2fcd0c1dfdad0ff62875efe828e6f2cc0aa288dc64","712d8b7ae180f48b4d7974d836855221ca6d17c65e6ec5ce6391998b008a0b8d"],"stable":"7f32fdaea42ffd9e1699a6c257ead28a","bag":"b37c26fdba0c19ccfb99051a1428b533","count":8,"note":"overdue-rescue: target=FB0 | webhook=ok","attempts":"3","dispatch_count":"2","slide_hash":"54344c103ccdca38bf7c0bba07de832e","tz":"America/New_York"}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; slide_digest text; slide_count integer;
 pending_key constant text:='Studio_3096_FB0_Disabled_MAE_Pending_v1';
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
 OR old.publish_retry_eligible IS DISTINCT FROM false OR old.auto_publish_enabled IS DISTINCT FROM false OR old.do_not_publish IS DISTINCT FROM false
 OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR old.publish_method IS DISTINCT FROM 'Automated' OR old.publish_status IS DISTINCT FROM 'Ready to Schedule'
 OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
 OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
 OR old.error_messages ?| ARRAY[proof_key,receipt_key,'Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles cp WHERE cp.id=old.content_profile_id AND cp.airtable_record_id=s->>'profile')
 THEN RETURN; END IF;
 mark:=old.error_messages->'Studio_3096_FB0_Original_Ratio_Proof_v1';prior:=old.error_messages->pending_key;
 IF mark->>'media_run' IS DISTINCT FROM '46589053211'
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
 OR p_receipt->>'qualification_run' IS DISTINCT FROM '46589053211' OR p_receipt->>'qualification_commit' IS DISTINCT FROM '88cfe497c9e60ac58ccc55bd8ec85f0ecffe6c88'
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('fb0-disabled-mae-3096:'||(s->>'rid')||':'||(s->'hashes'->>0))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz<'2026-12-01T06:44:28.6363622Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-01T06:44:28.6363622Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  bag:=old.error_messages-pending_key;
  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-01T06:44:28.6363622Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit','88cfe497c9e60ac58ccc55bd8ec85f0ecffe6c88','workflow_run','46589053211',
    'historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
    'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',s->'hashes'),
    'media',(SELECT jsonb_object_agg(k,to_jsonb(old)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k),
    'original_history',bag);
  RETURN QUERY UPDATE public.platform_outputs o SET publish_retry_eligible=true,auto_publish_enabled=true,
   updated_at=clock_timestamp(),error_messages=bag||jsonb_build_object(proof_key,proof,receipt_key,p_receipt)
   WHERE o.id=old.id RETURNING o.id;
 ELSE RETURN; END IF;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_fb0_disabled_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_fb0_disabled_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
