-- Exact five original NYC AP1C HTTP401 carousel candidates; owner inventory 44884608568, current owner GET 46659952097, media 46659079159; live fence required. No immediate publishing.
BEGIN;
CREATE OR REPLACE FUNCTION public.studio_3096_ig401_five_mae_cas(
 p_id uuid,p_expected_updated_at timestamptz,p_expected_bag jsonb,p_phase text,p_receipt jsonb)
RETURNS TABLE(id uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' SET lock_timeout='2s' AS $fn$
DECLARE scope constant jsonb:=$scope$[{"n":9868,"id":"0c0bbaca-19f5-4bfa-a1d0-f9d0a443d69a","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"rec9TJt9vHt69Tlbf","rid":"recH0tGEBIomT77Ew","profile":"recgtK8Z7eNADNtVy","platform":"Instagram","type":"Instagram Carousel","approval":"2026-11-06T12:42:27.270Z","slot":"2026-11-19T10:30:00.000Z","secondary":null,"lock_at":"2026-11-18T10:30:52Z","note":"overdue-rescue: target=AP1C | webhook=ok","attempts":"2","dispatch_count":"2","count":4,"stable":"d0677e5048807246c60df3da974db226","bag":"c95016bd26ef3b6e459be363f5c690d0","slide_hash":"fb6c0fc624fb0becef6b1051ac8bf42c","tz":"America/New_York","hashes":["67e13205e9cb0bf6c83bf076bd4029dd425868dfc85db3a6da227e2dc6a88ee0","0bd5cb78c56b29c83d97ce81326e0d9418b63e7c5c4b9cd5dee5fcc9c3c0d092","b699d8354335665f3eb804ef5dbc885bff157f56ca6afd18ab7b4bace7f50aec","b017aaf52781d9c86353e53b7bf81153759d5185b76e22654af21f4d7534d62c"],"slides":[{"id":"recHwwCP8tK3ASREx","family":"recWnmi9iNPddo7bK","drive":"1KgBMQ66aYqXLjpLkIP79vKssXddUk3cQ","sha256":"67e13205e9cb0bf6c83bf076bd4029dd425868dfc85db3a6da227e2dc6a88ee0"},{"id":"recAIHmCG0aoOe4Er","family":"rec9rI1LUIICoyW7c","drive":"1qHwxwvgQENbWtozE8dfDpeBaYJbZTSQg","sha256":"0bd5cb78c56b29c83d97ce81326e0d9418b63e7c5c4b9cd5dee5fcc9c3c0d092"},{"id":"recCKec83NkKJACP4","family":"recsCRMaeWGadLsHb","drive":"1iU5OpdprSEs6UjSa1pcCPUSq2lcQOQfp","sha256":"b699d8354335665f3eb804ef5dbc885bff157f56ca6afd18ab7b4bace7f50aec"},{"id":"recUiydUAWJegrRh5","family":"receI0FeU0OEg3Sxm","drive":"1IFaPAm99hF_mnjLdiYzl0eaXRSenbXQ9","sha256":"b017aaf52781d9c86353e53b7bf81153759d5185b76e22654af21f4d7534d62c"}]},{"n":9882,"id":"e25af3bc-4a50-4607-ab3e-ccb0d0b46334","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"recUmhzfZUm2sQiVl","rid":"rec77qGRwv3DadiFm","profile":"recgtK8Z7eNADNtVy","platform":"Instagram","type":"Instagram Carousel","approval":"2026-11-06T12:42:58.082Z","slot":"2026-11-18T16:30:00.000Z","secondary":null,"lock_at":"2026-11-18T16:31:42Z","note":"overdue-rescue: target=AP1C | webhook=ok","attempts":"2","dispatch_count":"2","count":4,"stable":"5013c0b75690772bfde6795d5c87ab4e","bag":"0c14e7d24e07e3fd810251e246ce35ed","slide_hash":"cba8b70aa1772c59672b9677dc912450","tz":"America/New_York","hashes":["76e67b09f611a644dfd49cbaf1722c2e780b93bc8a143e7ee79afcf65ba91fdb","0dc62ee1d35428ccd2bcf4e97423fdf74e740cbcbc8515190d184ba4b97e3027","9966a0feedaa98cb0c9243ec8dc03895bf0647c664cd79cbb2b864b729faf8fb","75ae2281c46eb6abc644851f56eed34f844edfeb95c6e721dd67b7951277c7c4"],"slides":[{"id":"recxaLAYqjUGJJN7r","family":"recnknC4v9IB01yQh","drive":"16lKMg7BW5HAf54aJJ83FxwaXQoFQ6obr","sha256":"76e67b09f611a644dfd49cbaf1722c2e780b93bc8a143e7ee79afcf65ba91fdb"},{"id":"recPMLNNr9eMWBw6H","family":"recpJ8va56tQIyD6b","drive":"14e99XcKCuojjKUVBCk2HEZBLER0FSkCf","sha256":"0dc62ee1d35428ccd2bcf4e97423fdf74e740cbcbc8515190d184ba4b97e3027"},{"id":"recTDtNBJI4zZZ4Wi","family":"recGyssTtX5Rh1EZX","drive":"1_2stQ7_2tZ79rDz0XCL14HhL-dRhG0xr","sha256":"9966a0feedaa98cb0c9243ec8dc03895bf0647c664cd79cbb2b864b729faf8fb"},{"id":"recCzKe21CKk8ZQgB","family":"recQeIweQlLA3mVSl","drive":"1iYImrK6g-fichhGsKliz1kDWhnOwtjDp","sha256":"75ae2281c46eb6abc644851f56eed34f844edfeb95c6e721dd67b7951277c7c4"}]},{"n":9893,"id":"dcaa7ae6-386d-4e10-bc97-3fdef0d8f802","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"rec4sXXgTC9QIXBN7","rid":"recVcUDfgKDruzgQW","profile":"recgtK8Z7eNADNtVy","platform":"Instagram","type":"Instagram Carousel","approval":"2026-11-06T12:47:22.838Z","slot":"2026-11-19T21:30:00.000Z","secondary":null,"lock_at":"2026-11-19T21:31:00Z","note":"overdue-rescue: target=AP1C | webhook=ok","attempts":"2","dispatch_count":"2","count":4,"stable":"6f9e44fb5303cc143ac74038aeac1b64","bag":"3225dfd935f90494dd4673343b484b42","slide_hash":"35a6f13f5b6ff81148344c1f864139c5","tz":"America/New_York","hashes":["2df6972a72262a866d5e0aeafa8e2e2430c04b72a1462e54290c2b07ef6441d1","8c52cb369f4aa9ede4703d6018badc50e97f9b11c918248fc78f533bc2648213","74b761b41cca2bb2e8de69ae2e2101056bf522bb32b56a78f35d45b6bca5ac06","eed4f45dab61ace05e9f9e4666d24fa3916ffa20dc2c9cbfd9214fac6719f90f"],"slides":[{"id":"rec540q7tKUilGkwG","family":"rec0vHXxGv6qLl4lb","drive":"10gqqDtCOxHGlBuPY7lg8Af7EhF7aUu4V","sha256":"2df6972a72262a866d5e0aeafa8e2e2430c04b72a1462e54290c2b07ef6441d1"},{"id":"rece5yxwXzEPBiy20","family":"recscqYHEK5vnGDI2","drive":"1P-uQIt7sqtAiz9fV1Hk7ThZtH3GKNxWh","sha256":"8c52cb369f4aa9ede4703d6018badc50e97f9b11c918248fc78f533bc2648213"},{"id":"recPNYyV7FBeGNkRx","family":"rec39pepiyJnpDKnF","drive":"1iq8vUK0kTUnTNs04B1Lt46wzGMPJPkr5","sha256":"74b761b41cca2bb2e8de69ae2e2101056bf522bb32b56a78f35d45b6bca5ac06"},{"id":"recnDnEv6uAGchroV","family":"recgqLN7XqpobkuzV","drive":"1dyFPd069geLihAJBZHxnLDQYISnK00sM","sha256":"eed4f45dab61ace05e9f9e4666d24fa3916ffa20dc2c9cbfd9214fac6719f90f"}]},{"n":9895,"id":"fcbedd02-7ba9-4901-b60d-156c50a75380","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"recY6Te4aSJltdKao","rid":"rec8QOcSMJOUIrI6O","profile":"recgtK8Z7eNADNtVy","platform":"Instagram","type":"Instagram Carousel","approval":"2026-11-06T12:43:39.093Z","slot":"2026-11-18T21:30:00.000Z","secondary":null,"lock_at":"2026-11-18T21:32:01Z","note":"overdue-rescue: target=AP1C | webhook=ok","attempts":"2","dispatch_count":"2","count":4,"stable":"d54990271fa88763b5c5edc28e408192","bag":"c154f0428e5cbc7922df46aaf9aafd80","slide_hash":"453ee447ac932b00e3dcbed36c7a4d3c","tz":"America/New_York","hashes":["362441c49a82a4c84a3aceac238ce556cedb989e3a86a3a28ab2e2de9f892633","f8f5cb5becc5bcc29c68a52c6254f71be6583c462e8d44b7a842cbd1b987800c","140db9974935e9bc0b142230c9ef5efe32995c889151091200241efabde462a5","57ba6026162a2e9607692c5ca184e7a09f25ee0971f79fe7be6e09004c66e43c"],"slides":[{"id":"recAKqJ9ZkXRHOpgy","family":"reclepb7rRed7a8LY","drive":"1COyBiCWARo-fsRAcQjyvuwMFPaVf8dv-","sha256":"362441c49a82a4c84a3aceac238ce556cedb989e3a86a3a28ab2e2de9f892633"},{"id":"recgvqfEvCOXvGD0e","family":"rec1u2Xyxk7NSA7bt","drive":"1uXt9IX_CVf0Y4HhcXYTVdDwTxmoF9uQi","sha256":"f8f5cb5becc5bcc29c68a52c6254f71be6583c462e8d44b7a842cbd1b987800c"},{"id":"reczCBa32Xn7qDIgh","family":"reci8WnwSIUpu8bhH","drive":"1IPF0M-p3iyjN9rMZ75dGPSDaV2_O0bZg","sha256":"140db9974935e9bc0b142230c9ef5efe32995c889151091200241efabde462a5"},{"id":"recwJ7Ew3BZNuvt4M","family":"reciybjictmkoi09G","drive":"1GublxRVLAQ4qNEbPL2iey1jB6AQW1dvS","sha256":"57ba6026162a2e9607692c5ca184e7a09f25ee0971f79fe7be6e09004c66e43c"}]},{"n":9905,"id":"7f53a709-3c5c-4f76-b98d-f5c8f8949175","uuid":"63c2e81b-0cd1-423d-a033-11366e69bdee","item":"rec4OdNRzc6KbaSfy","rid":"reczkEsPLQ7r2DKrt","profile":"recgtK8Z7eNADNtVy","platform":"Instagram","type":"Instagram Carousel","approval":"2026-11-06T12:44:12.488Z","slot":"2026-11-19T10:30:00.000Z","secondary":null,"lock_at":"2026-11-19T10:30:33Z","note":"overdue-rescue: target=AP1C | webhook=ok","attempts":"2","dispatch_count":"2","count":4,"stable":"85c5da7131867e5e710a0629fef7fbd9","bag":"a65035300b015013d9fd3ff5c77ea6f2","slide_hash":"a1d6ec2cfbf31a9bf23e525febb4b31f","tz":"America/New_York","hashes":["62d8b5d0a02217ab090ef7802bcf14bc287925db071a668d4e8ff60028a233b3","0767ae73694c5c529995e3032901ac12a5dc26338a6c8a7413eddbd61ab90142","69d99eedcca203a290e8cac5357d0d54a20d38b33d321747e6db5a291da03e3e","f38e994cf8e6de1748cb621c2f8ea72c0b6563f938b4d2b47fdbf13c285e9911"],"slides":[{"id":"rec7JbyQiH8kSWdDu","family":"recLpLwufotJpXFkn","drive":"1qzc6FKKItwOczBINSJTf0bgBDp7_w_EN","sha256":"62d8b5d0a02217ab090ef7802bcf14bc287925db071a668d4e8ff60028a233b3"},{"id":"rec5TDPnNdC3t3T7M","family":"recXetH1xZwImI6t8","drive":"1UinJvhwYe3QkptDOhuer6O227CexHE2L","sha256":"0767ae73694c5c529995e3032901ac12a5dc26338a6c8a7413eddbd61ab90142"},{"id":"rec2d5LPopziGJt92","family":"recLymtL1MCMhs3FP","drive":"1kZhb8NMPniu8ZbVsWZzLqCL2p-JBNPIJ","sha256":"69d99eedcca203a290e8cac5357d0d54a20d38b33d321747e6db5a291da03e3e"},{"id":"recp3CP4bmza63gqB","family":"recCH7xTrFG2FiIin","drive":"1_RjAU_oZFoKnNVCz7WBo6zWjmSRqaM2T","sha256":"f38e994cf8e6de1748cb621c2f8ea72c0b6563f938b4d2b47fdbf13c285e9911"}]}]$scope$::jsonb;
 s jsonb; old public.platform_outputs; mark jsonb; prior jsonb; bag jsonb; proof jsonb; clock_at timestamptz; slide_digest text; slide_count integer; archive_slides jsonb;
 pending_key constant text:='Studio_3096_IG401_Five_MAE_Pending_v1';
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
 OR old.publish_method IS DISTINCT FROM 'Automated' OR old.publish_status IS DISTINCT FROM 'Ready to Publish'
 OR old.render_status IS DISTINCT FROM 'Native Photo Route' OR old.test_run_id IS NOT NULL OR old.publish_hold_reason IS NOT NULL
 OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL OR old.platform_publish_response IS NOT NULL OR old.platform_publish_response_text IS NOT NULL
 OR old.error_messages ?| ARRAY[proof_key,receipt_key,'Studio_Overdue_MAE_Recovery_Receipt','SM_3159_Outage_MAE_Receipt']
 OR NOT EXISTS(SELECT 1 FROM public.content_profiles cp WHERE cp.id=old.content_profile_id AND cp.airtable_record_id=s->>'profile')
 THEN RETURN; END IF;
 mark:=old.error_messages->'Studio_3096_Legacy_Approved_Gallery_Provenance_v1';prior:=old.error_messages->pending_key;
 IF mark->>'audit_run' IS DISTINCT FROM '46659079159'
 OR mark->>'publication_authorized' IS DISTINCT FROM 'false' OR mark->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR old.error_messages->'Studio_Overdue_Provider_Readonly_Reconciled_20261121'->>'exact_owner_audit_run' IS DISTINCT FROM '44884608568'
 OR old.error_messages->'Studio_Overdue_Provider_Readonly_Reconciled_20261121'->>'saved_publication_receipt' IS DISTINCT FROM 'false'
 OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM s->>'approval'
 OR old.error_messages->>'Studio_Publish_Dispatch_Note' IS DISTINCT FROM s->>'note'
 OR old.error_messages->>'Publish_Attempt_Count' IS DISTINCT FROM s->>'attempts'
 OR old.error_messages->>'Studio_Publish_Dispatch_Count' IS DISTINCT FROM s->>'dispatch_count'
 OR old.ig_carousel_status IS DISTINCT FROM 'Assets Ready'
 OR old.error_messages->>'IG_Carousel_Error_Stage' IS DISTINCT FROM 'AP1C Child Creation'
 OR old.error_messages->>'IG_Carousel_Error_Message' NOT LIKE '%HTTP 401%'
 OR old.error_messages->>'Publish_Locked_At' IS DISTINCT FROM s->>'lock_at'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['Publish_Locked_By','Platform_Post_ID','Platform_Media_ID','Manual_Published_URL','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','FB_Photo_ID','FB_Post_ID','Replace_Transaction_ID','Replace_Fingerprint']) k WHERE nullif(btrim(old.error_messages->>k),'') IS NOT NULL)
 THEN RETURN; END IF;
 -- Lock and recheck the exact previously observed linked final-approved inventory.
 SELECT count(*),md5(jsonb_agg(to_jsonb(sl) order by sl.current_order,sl.airtable_record_id)::text) INTO slide_count,slide_digest
 FROM (SELECT * FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND cs.deleted_from_carousel=false FOR SHARE) sl;
 IF slide_count IS DISTINCT FROM (s->>'count')::integer OR slide_digest IS DISTINCT FROM s->>'slide_hash' THEN RETURN; END IF;
 IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'version' IS DISTINCT FROM '3096-historical-mae-v1'
 OR p_receipt->>'authorization_comment' IS DISTINCT FROM '7264651050'
 OR p_receipt->>'output_record_id' IS DISTINCT FROM s->>'rid' OR p_receipt->>'profile_record_id' IS DISTINCT FROM s->>'profile'
 OR p_receipt->>'platform' IS DISTINCT FROM s->>'platform' OR p_receipt->>'output_type' IS DISTINCT FROM s->>'type'
 OR p_receipt->>'qualification_run' IS DISTINCT FROM '46659079159' OR p_receipt->>'qualification_commit' IS DISTINCT FROM '49d1676b335fe80b48390ed8c73414a0094fc084'
 OR p_receipt->>'historical_nonpublication_proved' IS DISTINCT FROM 'false'
 OR p_receipt->>'original_approval_at' IS DISTINCT FROM s->>'approval'
 OR (p_receipt->>'original_scheduled_at')::timestamptz IS DISTINCT FROM (s->>'slot')::timestamptz
 OR p_receipt->>'time_zone' IS DISTINCT FROM s->>'tz'
 OR p_receipt->>'owner_operation_id' IS DISTINCT FROM ('ig401-five-mae-3096:'||(s->>'rid')||':'||(s->'hashes'->>0))
 OR p_receipt->>'reservation_id' IS DISTINCT FROM ((s->>'rid')||'::'||(p_receipt->>'owner_operation_id'))
 OR coalesce(p_receipt->>'fencing_generation','') !~ '^[1-9][0-9]*$'
 OR nullif(p_receipt->>'planned_at','') IS NULL OR (p_receipt->>'planned_at')::timestamptz<'2026-12-01T14:05:55.252546Z'::timestamptz
 OR (p_receipt->>'planned_at')::timestamptz>now() THEN RETURN; END IF;
 clock_at:=(p_receipt->>'scheduled_for')::timestamptz;
 IF clock_at IS NULL OR clock_at<=now()+interval '30 minutes' THEN RETURN; END IF;
 IF p_phase='reserve' THEN
  IF prior IS NOT NULL OR p_receipt->>'state' IS DISTINCT FROM 'pending_commit'
   OR old.scheduled_post_date IS DISTINCT FROM (s->>'slot')::timestamptz OR old.scheduled_post_date>=now()
   OR old.studio_scheduled_at IS DISTINCT FROM (s->>'secondary')::timestamptz
   OR (p_receipt->>'planned_at')::timestamptz<now()-interval '5 minutes'
   OR now()>'2026-12-01T14:05:55.252546Z'::timestamptz+interval '24 hours' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.platform_outputs o SET scheduled_post_date=clock_at,studio_scheduled_at=clock_at,
    updated_at=clock_timestamp(),error_messages=old.error_messages||jsonb_build_object(pending_key,p_receipt)
    WHERE o.id=old.id RETURNING o.id;
 ELSIF p_phase='finalize' THEN
  IF prior->>'state' IS DISTINCT FROM 'pending_commit' OR p_receipt->>'state' IS DISTINCT FROM 'committed'
   OR (prior-'state') IS DISTINCT FROM (p_receipt-'state')
   OR old.scheduled_post_date IS DISTINCT FROM clock_at OR old.studio_scheduled_at IS DISTINCT FROM clock_at THEN RETURN; END IF;
  SELECT jsonb_agg(jsonb_build_object('slide_id',cs.airtable_record_id,'order',cs.current_order,'original_provider_fields',(SELECT coalesce(jsonb_object_agg(k,v),'{}'::jsonb) FROM jsonb_each(cs.fields) e(k,v) WHERE k ~ '^IG_Child_Container_' OR k='IG_Carousel_Item_Ready')) ORDER BY cs.current_order) INTO archive_slides FROM public.carousel_slides cs WHERE cs.fields->'PO_Output_ID' @> jsonb_build_array(old.output_number) AND cs.deleted_from_carousel=false;
  bag:=(old.error_messages-ARRAY[pending_key,'Publish_Locked_At','IG_Carousel_Error_Stage','IG_Carousel_Error_Message'])||jsonb_build_object('Studio_3096_IG401_Archived_Attempt_v1',jsonb_build_object('original_bag',old.error_messages-pending_key,'original_child_attempts',archive_slides,'owner_history_run','44884608568','current_owner_get_run','46659952097','media_run','46659079159','historical_nonpublication_proved',false));

  proof:=jsonb_build_object('version','3096-historical-qualification-v1','authorization_comment','7264651050',
    'output_record_id',old.airtable_record_id,'profile_record_id',s->>'profile','checked_at','2026-12-01T14:05:55.252546Z',
    'original_scheduled_at',s->>'slot','original_approval_at',s->>'approval','source_commit','49d1676b335fe80b48390ed8c73414a0094fc084','workflow_run','46659079159',
    'historical_nonpublication_proved',false,'provider_disposition','no_known_success_or_active_operation',
    'technical',jsonb_build_object('original_approved_revision',true,'full_decode',true,'geometry_duration_audio',true,'source_ownership',true,'sha256',s->'hashes'),
    'media',(SELECT jsonb_object_agg(k,to_jsonb(old)->k) FROM unnest(ARRAY['id','airtable_record_id','output_number','content_profile_id','content_item_id','content_item_airtable_id','platform','platform_output_type','studio_output_type','aspect_ratio','output_title','output_caption','render_status','final_file_url','publish_asset_url','studio_preview_url','selected_assets','render_clip_list','asset_set_revision','selected_clip_count','image_count','image_output_selected','studio_effective_voiceover_mode','studio_effective_background_music_mode']) k),
    'original_history',bag);
  RETURN QUERY UPDATE public.platform_outputs o SET publish_retry_eligible=true,auto_publish_enabled=true,
   updated_at=clock_timestamp(),error_messages=bag||jsonb_build_object(proof_key,proof,receipt_key,p_receipt)
   WHERE o.id=old.id RETURNING o.id;
 ELSE RETURN; END IF;
END;$fn$;
REVOKE ALL ON FUNCTION public.studio_3096_ig401_five_mae_cas(uuid,timestamptz,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_3096_ig401_five_mae_cas(uuid,timestamptz,jsonb,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
