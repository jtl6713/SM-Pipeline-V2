-- Production canonical compatibility: three text mirrors are generated, never assign them.
BEGIN;
SET LOCAL lock_timeout='100ms'; SET LOCAL statement_timeout='3s';
DO $verify$
BEGIN
 IF (SELECT count(*) FROM pg_attribute WHERE attrelid='public.platform_outputs'::regclass AND attname IN ('selected_assets_text','render_clip_list_text','remotion_props_text') AND attgenerated='s')<>3 THEN RAISE EXCEPTION '6091 generated mirror catalog drift'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_shadow.retire4_remap_receipt) THEN RAISE EXCEPTION '6091 previous remap unexpectedly committed'; END IF;
END $verify$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.reconcile_four_sources() RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a record; q record; old_ad text:='15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3'; new_ad text:='1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG'; old_tr text:='1q92eTd9b9_eiickEJgsArjmiPE98cUYn';new_tr text:='1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo';
BEGIN
 PERFORM set_config('lock_timeout','100ms',true);
 IF EXISTS(SELECT 1 FROM efficiency_6091_shadow.retire4_remap_receipt) THEN RAISE EXCEPTION '6091 four-source remap already recorded'; END IF;
 SELECT id,output_status,render_status,review_status,publish_status,publish_hold_reason,selected_assets,selected_assets_text,render_clip_list,render_clip_list_text,remotion_props,remotion_props_text INTO a FROM public.platform_outputs WHERE id='3b07ec0b-aa11-4a24-9882-68d0959ac903'::uuid FOR UPDATE NOWAIT;
 IF NOT FOUND OR a.output_status IS DISTINCT FROM 'Published' OR a.render_status IS DISTINCT FROM 'Rendered' OR a.review_status IS DISTINCT FROM 'Approved' OR a.publish_status IS DISTINCT FROM 'Published' OR a.publish_hold_reason IS NOT NULL
 OR encode(sha256(convert_to(a.selected_assets::text,'UTF8')),'hex') IS DISTINCT FROM 'eecb4cf881f123d2b11261f8aca3b548a14d7e1d44ff82d15d51f5f4ab7f4418'
 OR encode(sha256(convert_to(a.render_clip_list::text,'UTF8')),'hex') IS DISTINCT FROM 'abcb4e8a77cb34545080a30e32aed59af0278ec1082f31b125785723b6d38921'
 OR encode(sha256(convert_to(a.remotion_props::text,'UTF8')),'hex') IS DISTINCT FROM 'c32e4d66f83f09aa2af2657019489cd799a080057e8ed47b36d87720cfc6b5e9'
 OR a.selected_assets_text IS DISTINCT FROM a.selected_assets::text OR a.render_clip_list_text IS DISTINCT FROM a.render_clip_list::text OR a.remotion_props_text IS DISTINCT FROM a.remotion_props::text THEN RAISE EXCEPTION '6091 published Adler manifest changed'; END IF;
 SELECT t.id,t.status,t.payload,t.source_media_asset_id,t.generated_media_asset_id,to_jsonb(t)->>'attempt_count' AS attempt_count,to_jsonb(t)->>'last_attempt_at' AS last_attempt INTO q FROM public.studio_media_transfer_queue t WHERE id='0a2c874a-8e5f-47f3-83e8-6c486d6df8f5'::uuid FOR UPDATE NOWAIT;
 IF NOT FOUND OR q.status IS DISTINCT FROM 'Ready' OR q.source_media_asset_id IS NOT NULL OR q.generated_media_asset_id IS NOT NULL OR q.attempt_count IS DISTINCT FROM '11' OR q.last_attempt IS DISTINCT FROM '2026-10-31T14:52:29.397+00:00' OR encode(sha256(convert_to(q.payload::text,'UTF8')),'hex') IS DISTINCT FROM '20e3e38aa04cb28403339ec5c4be25549e261aaa2f9df0b9a113476cf9e12dca'
 OR q.payload->>'source_drive_file_id' IS DISTINCT FROM old_tr OR position(old_tr IN (q.payload-'source_drive_file_id')::text)>0 THEN RAISE EXCEPTION '6091 transfer source changed'; END IF;
 INSERT INTO efficiency_6091_shadow.retire4_remap_receipt VALUES('platform_outputs',a.id,old_ad,new_ad,'8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936',jsonb_build_object('selected_assets',a.selected_assets,'selected_assets_text',a.selected_assets_text,'render_clip_list',a.render_clip_list,'render_clip_list_text',a.render_clip_list_text,'remotion_props',a.remotion_props,'remotion_props_text',a.remotion_props_text),clock_timestamp());
 INSERT INTO efficiency_6091_shadow.retire4_remap_receipt VALUES('studio_media_transfer_queue',q.id,old_tr,new_tr,'92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7',jsonb_build_object('payload',q.payload),clock_timestamp());
 UPDATE public.platform_outputs SET selected_assets=replace(a.selected_assets::text,old_ad,new_ad)::jsonb,render_clip_list=replace(a.render_clip_list::text,old_ad,new_ad)::jsonb,remotion_props=replace(a.remotion_props::text,old_ad,new_ad)::jsonb WHERE id=a.id;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.platform_outputs t WHERE id=a.id AND t.selected_assets_text=t.selected_assets::text AND t.render_clip_list_text=t.render_clip_list::text AND t.remotion_props_text=t.remotion_props::text AND position(old_ad IN concat_ws(' ',t.selected_assets::text,t.render_clip_list::text,t.remotion_props::text))=0 AND t.output_status='Published' AND t.publish_status='Published') THEN RAISE EXCEPTION '6091 published remap or generated mirror readback failed'; END IF;
 UPDATE public.studio_media_transfer_queue SET payload=jsonb_set(q.payload,ARRAY['source_drive_file_id'],to_jsonb(new_tr),false) WHERE id=q.id AND status='Ready' AND payload=q.payload;
 IF NOT FOUND THEN RAISE EXCEPTION '6091 transfer remap failed'; END IF;
 RETURN jsonb_build_object('published_source_records',1,'transfer_source_records',1,'source_occurrences_reconciled',365,'prior_manifest_receipts',2);
END $fn$;

COMMIT;
