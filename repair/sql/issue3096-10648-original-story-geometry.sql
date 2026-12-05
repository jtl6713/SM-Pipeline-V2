-- #3096 original #10648 only. Protected run47482532822/job145556672999:
-- owned Drive and CDN SHA a3d71a477c82233be77e4f5afedcb96495c8f1e4cf36ff910a2e18cb4f6a0212,
-- full decode 1080x1920, 300 frames, 10 seconds, original music verified.
-- Restore typed metadata only. Never modify original media, approval, clocks, retries or Story link dependency.
DO $repair$
DECLARE old public.platform_outputs; after_row public.platform_outputs; pro public.production_request_outputs;
BEGIN
 SELECT * INTO STRICT old FROM public.platform_outputs WHERE id='c39c7d28-d0e5-43c6-ad5b-4a5a7daacc4c'::uuid AND output_number=10648 AND airtable_record_id='reczeI2XMGHwGUJ9l' FOR UPDATE;
 SELECT * INTO STRICT pro FROM public.production_request_outputs WHERE id='bf603eb1-7e83-4679-a3cb-853ef6482d87'::uuid AND airtable_record_id='rectf8hkoG5GKtCi3' FOR SHARE;
 IF md5(to_jsonb(old)::text) IS DISTINCT FROM 'a1eec28e70c1659919bf7a6142bcd349'
 OR md5(to_jsonb(pro)::text) IS DISTINCT FROM '0882dbdba0c8d752f5efe1fff1d7a431'
 OR pro.platform_output_id IS DISTINCT FROM old.id OR pro.content_item_id IS DISTINCT FROM old.content_item_id OR pro.aspect_ratio IS DISTINCT FROM '9:16'
 OR old.platform_output_type IS DISTINCT FROM 'Facebook Story' OR old.aspect_ratio IS NOT NULL OR old.render_total_frames IS NOT NULL
 OR old.error_messages->>'Render_Total_Frames' IS DISTINCT FROM '300'
 OR old.error_messages->>'Review_Decision_At' IS DISTINCT FROM '2026-11-17T18:46:27.979Z'
 OR old.review_status IS DISTINCT FROM 'Approved' OR old.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR old.publish_hold_reason IS NOT NULL OR old.published_at IS NOT NULL OR old.platform_post_url IS NOT NULL
 OR old.error_messages ?| ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt','SM_3159_Outage_MAE_Receipt','Studio_Overdue_MAE_Recovery_Receipt','Studio_3096_Original_Story_Geometry_v1']
 THEN RAISE EXCEPTION 'original Story or execution authority changed'; END IF;
 UPDATE public.platform_outputs SET aspect_ratio=pro.aspect_ratio,render_total_frames=300,
 error_messages=old.error_messages||jsonb_build_object('Studio_3096_Original_Story_Geometry_v1',jsonb_build_object('proof_run','47482532822','proof_job','145556672999','sha256','a3d71a477c82233be77e4f5afedcb96495c8f1e4cf36ff910a2e18cb4f6a0212','original_pro_record_id',pro.airtable_record_id,'previous_aspect_ratio',old.aspect_ratio,'previous_render_total_frames',old.render_total_frames,'width',1080,'height',1920,'frames',300,'duration_seconds',10,'original_media_changed',false,'schedule_writes',0,'provider_writes',0,'companion_main_output',10679,'main_post_link_required',true)),updated_at=clock_timestamp()
 WHERE id=old.id;
 SELECT * INTO STRICT after_row FROM public.platform_outputs WHERE id=old.id;
 IF after_row.aspect_ratio IS DISTINCT FROM '9:16' OR after_row.render_total_frames IS DISTINCT FROM 300
 OR (to_jsonb(after_row)-ARRAY['aspect_ratio','render_total_frames','error_messages','updated_at']) IS DISTINCT FROM (to_jsonb(old)-ARRAY['aspect_ratio','render_total_frames','error_messages','updated_at'])
 OR after_row.error_messages-'Studio_3096_Original_Story_Geometry_v1' IS DISTINCT FROM old.error_messages
 THEN RAISE EXCEPTION 'unexpected Story mutation'; END IF;
END $repair$;
SELECT output_number,aspect_ratio,render_total_frames,review_status,publish_status,scheduled_post_date,error_messages->'Studio_3096_Original_Story_Geometry_v1' proof FROM public.platform_outputs WHERE output_number=10648;
