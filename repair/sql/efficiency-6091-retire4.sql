-- Exact four previously referenced candidates, preserve immutable audit fields.
BEGIN;
SET LOCAL lock_timeout='100ms'; SET LOCAL statement_timeout='3s';
CREATE TABLE efficiency_6091_shadow.retire4_reviewed_refs (file_id text NOT NULL,scope text NOT NULL,consumer_key text NOT NULL, PRIMARY KEY(file_id,scope,consumer_key));
INSERT INTO efficiency_6091_shadow.retire4_reviewed_refs VALUES
('15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','carousel_slides','{"id": "0d2e7e16-4f52-4edd-85d5-d4c641fc753f"}'),
('15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','carousel_slides','{"id": "878ddfa3-7c52-43fc-bd11-08624170112e"}'),
('15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','carousel_slides','{"id": "c6369028-da46-47f5-a7a6-821861d8902d"}'),
('15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','carousel_slides','{"id": "e77c1cab-58bf-4985-903d-6dbbceb2c0cd"}'),
('15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','platform_outputs','{"id": "3b07ec0b-aa11-4a24-9882-68d0959ac903"}'),
('15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','platform_outputs','{"id": "b0679c65-c6c7-4740-8847-f4f0a58caeeb"}'),
('19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','platform_outputs','{"id": "0dd83d54-0bf2-4051-a32f-3a7ec580abc2"}'),
('19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','platform_outputs','{"id": "15451889-5f11-4772-8779-9b8607dcf6c2"}'),
('19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','platform_outputs','{"id": "2c0d7862-49ce-4d16-a114-1cb063469a61"}'),
('19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','platform_outputs','{"id": "5ef6031b-9ad6-43c9-bff8-b31d4bae9180"}'),
('19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','platform_outputs','{"id": "7483353e-ffec-4ff1-a114-85fd6af84df4"}'),
('19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','platform_outputs','{"id": "88c49b51-fb58-43f2-9638-5b1932abfedb"}'),
('1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','platform_outputs','{"id": "14c49a4d-2a22-48a7-8e58-7fdf71b4d59a"}'),
('1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','platform_outputs','{"id": "6191e82c-d3c3-48e5-8701-8a2205c5d1bf"}'),
('1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','platform_outputs','{"id": "86a261e9-a29c-4e0a-a62e-0a5bbc09455f"}'),
('1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','platform_outputs','{"id": "a29d479d-524d-47c1-b641-4344a7d53532"}'),
('1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','platform_outputs','{"id": "a504ae5d-49f6-40bb-b0ca-91129558625d"}'),
('1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','platform_outputs','{"id": "dbcba849-35fa-4eee-a2ae-906679732d79"}'),
('1q92eTd9b9_eiickEJgsArjmiPE98cUYn','studio_media_transfer_queue','{"id": "0a2c874a-8e5f-47f3-83e8-6c486d6df8f5"}');
ALTER TABLE efficiency_6091_shadow.retire4_reviewed_refs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_shadow.retire4_reviewed_refs FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE efficiency_6091_shadow.retire4_remap_receipt (scope text NOT NULL,consumer_id uuid NOT NULL,old_file_id text NOT NULL,new_file_id text NOT NULL,sha256 text NOT NULL,prior_fields jsonb NOT NULL,recorded_at timestamptz NOT NULL DEFAULT statement_timestamp(),PRIMARY KEY(scope,consumer_id));
ALTER TABLE efficiency_6091_shadow.retire4_remap_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_shadow.retire4_remap_receipt FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION efficiency_6091_shadow.reconcile_four_sources() RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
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
 UPDATE public.platform_outputs SET selected_assets=replace(a.selected_assets::text,old_ad,new_ad)::jsonb,selected_assets_text=replace(a.selected_assets_text,old_ad,new_ad),render_clip_list=replace(a.render_clip_list::text,old_ad,new_ad)::jsonb,render_clip_list_text=replace(a.render_clip_list_text,old_ad,new_ad),remotion_props=replace(a.remotion_props::text,old_ad,new_ad)::jsonb,remotion_props_text=replace(a.remotion_props_text,old_ad,new_ad) WHERE id=a.id;
 IF NOT FOUND THEN RAISE EXCEPTION '6091 published remap failed'; END IF;
 UPDATE public.studio_media_transfer_queue SET payload=jsonb_set(q.payload,ARRAY['source_drive_file_id'],to_jsonb(new_tr),false) WHERE id=q.id AND status='Ready' AND payload=q.payload;
 IF NOT FOUND THEN RAISE EXCEPTION '6091 transfer remap failed'; END IF;
 RETURN jsonb_build_object('published_source_records',1,'transfer_source_records',1,'source_occurrences_reconciled',365,'prior_manifest_receipts',2);
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.reconcile_four_sources() FROM PUBLIC,anon,authenticated,service_role;
-- Reuse 25-file canonical claim ledger; four become claimable only after exact reconciliation/proof.
INSERT INTO efficiency_6091_shadow.retire25(file_id,survivor_id,size_bytes,sha256) VALUES
('1q92eTd9b9_eiickEJgsArjmiPE98cUYn','1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo',764149732,'92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7'),
('19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9',612436827,'6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b'),
('15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG',423745093,'8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936'),
('1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9','1RrhOIhzpmvPOz7aGX9Hse-APyNIBUNqJ',712335425,'cbe997690366756c1e40aeb681a366f308122cc3f750a0f192b05e4ad3768c89');
CREATE FUNCTION efficiency_6091_shadow.retire4_guard(p_projection text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE c record;
BEGIN
 IF p_projection IS NULL OR p_projection !~ '1q92eTd9b9_eiickEJgsArjmiPE98cUYn|19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE|15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3|1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9' THEN RETURN; END IF;
 FOR c IN SELECT file_id FROM efficiency_6091_shadow.retire25 WHERE file_id IN ('1q92eTd9b9_eiickEJgsArjmiPE98cUYn','19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9') AND position(file_id IN p_projection)>0 ORDER BY file_id LOOP
  IF NOT pg_try_advisory_xact_lock_shared(hashtextextended(c.file_id,6091)) OR (SELECT state FROM efficiency_6091_shadow.retire25 WHERE file_id=c.file_id) NOT IN ('ready','restored') THEN RAISE EXCEPTION '6091 retired duplicate source; use retained survivor' USING ERRCODE='23514'; END IF;
 END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.retire4_guard(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION efficiency_6091_shadow.retire4_guard(text) TO service_role;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_carousel_slides() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."ig_child_container_id" IS NOT DISTINCT FROM OLD."ig_child_container_id" AND NEW."voiceover" IS NOT DISTINCT FROM OLD."voiceover" AND NEW."creative_directives" IS NOT DISTINCT FROM OLD."creative_directives" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."ig_child_container_id",NEW."voiceover",NEW."creative_directives",NEW."fields"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."ig_child_container_id",NEW."voiceover",NEW."creative_directives",NEW."fields")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_content_items() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id" AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id" AND NEW."preferred_music_asset_id" IS NOT DISTINCT FROM OLD."preferred_music_asset_id" AND NEW."content_title" IS NOT DISTINCT FROM OLD."content_title" AND NEW."content_status" IS NOT DISTINCT FROM OLD."content_status" AND NEW."primary_location" IS NOT DISTINCT FROM OLD."primary_location" AND NEW."voiceover_status" IS NOT DISTINCT FROM OLD."voiceover_status" AND NEW."thumbnail_url" IS NOT DISTINCT FROM OLD."thumbnail_url" AND NEW."extras" IS NOT DISTINCT FROM OLD."extras" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_profile_id",NEW."production_request_id",NEW."preferred_music_asset_id",NEW."content_title",NEW."content_status",NEW."primary_location",NEW."voiceover_status",NEW."thumbnail_url",NEW."extras"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_profile_id",NEW."production_request_id",NEW."preferred_music_asset_id",NEW."content_title",NEW."content_status",NEW."primary_location",NEW."voiceover_status",NEW."thumbnail_url",NEW."extras")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_factory_narration_render_4891() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."revision_id" IS NOT DISTINCT FROM OLD."revision_id" AND NEW."audio_claim_id" IS NOT DISTINCT FROM OLD."audio_claim_id" AND NEW."source_sha256" IS NOT DISTINCT FROM OLD."source_sha256" AND NEW."render_props_sha256" IS NOT DISTINCT FROM OLD."render_props_sha256" AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" AND NEW."media_contract" IS NOT DISTINCT FROM OLD."media_contract" AND NEW."state" IS NOT DISTINCT FROM OLD."state" AND NEW."binding" IS NOT DISTINCT FROM OLD."binding" AND NEW."reservation" IS NOT DISTINCT FROM OLD."reservation" AND NEW."artifact" IS NOT DISTINCT FROM OLD."artifact" AND NEW."technical_qa" IS NOT DISTINCT FROM OLD."technical_qa" AND NEW."creative_qa" IS NOT DISTINCT FROM OLD."creative_qa" AND NEW."job_id" IS NOT DISTINCT FROM OLD."job_id" AND NEW."drive_id" IS NOT DISTINCT FROM OLD."drive_id" AND NEW."preview_key" IS NOT DISTINCT FROM OLD."preview_key" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."revision_id",NEW."audio_claim_id",NEW."source_sha256",NEW."render_props_sha256",NEW."payload",NEW."media_contract",NEW."state",NEW."binding",NEW."reservation",NEW."artifact",NEW."technical_qa",NEW."creative_qa",NEW."job_id",NEW."drive_id",NEW."preview_key"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."revision_id",NEW."audio_claim_id",NEW."source_sha256",NEW."render_props_sha256",NEW."payload",NEW."media_contract",NEW."state",NEW."binding",NEW."reservation",NEW."artifact",NEW."technical_qa",NEW."creative_qa",NEW."job_id",NEW."drive_id",NEW."preview_key")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_idea_batches() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."batch_id" IS NOT DISTINCT FROM OLD."batch_id" AND NEW."status" IS NOT DISTINCT FROM OLD."status" AND NEW."quality" IS NOT DISTINCT FROM OLD."quality" AND NEW."content_profile_airtable_id" IS NOT DISTINCT FROM OLD."content_profile_airtable_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."batch_id",NEW."status",NEW."quality",NEW."content_profile_airtable_id",NEW."fields"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."batch_id",NEW."status",NEW."quality",NEW."content_profile_airtable_id",NEW."fields")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_idea_candidates() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id" AND NEW."candidate_title" IS NOT DISTINCT FROM OLD."candidate_title" AND NEW."idea_summary" IS NOT DISTINCT FROM OLD."idea_summary" AND NEW."status" IS NOT DISTINCT FROM OLD."status" AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" AND NEW."production_mode" IS NOT DISTINCT FROM OLD."production_mode" AND NEW."production_source" IS NOT DISTINCT FROM OLD."production_source" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_profile_id",NEW."candidate_title",NEW."idea_summary",NEW."status",NEW."payload",NEW."production_mode",NEW."production_source"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_profile_id",NEW."candidate_title",NEW."idea_summary",NEW."status",NEW."payload",NEW."production_mode",NEW."production_source")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_media_assets() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."asset_name" IS NOT DISTINCT FROM OLD."asset_name" AND NEW."media_class" IS NOT DISTINCT FROM OLD."media_class" AND NEW."asset_role" IS NOT DISTINCT FROM OLD."asset_role" AND NEW."asset_status" IS NOT DISTINCT FROM OLD."asset_status" AND NEW."google_drive_file_id" IS NOT DISTINCT FROM OLD."google_drive_file_id" AND NEW."google_drive_url" IS NOT DISTINCT FROM OLD."google_drive_url" AND NEW."mime_type" IS NOT DISTINCT FROM OLD."mime_type" AND NEW."file_extension" IS NOT DISTINCT FROM OLD."file_extension" AND NEW."metadata" IS NOT DISTINCT FROM OLD."metadata" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."asset_name",NEW."media_class",NEW."asset_role",NEW."asset_status",NEW."google_drive_file_id",NEW."google_drive_url",NEW."mime_type",NEW."file_extension",NEW."metadata"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."asset_name",NEW."media_class",NEW."asset_role",NEW."asset_status",NEW."google_drive_file_id",NEW."google_drive_url",NEW."mime_type",NEW."file_extension",NEW."metadata")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_platform_output_hold_events() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."output_uuid" IS NOT DISTINCT FROM OLD."output_uuid" AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id" AND NEW."operation" IS NOT DISTINCT FROM OLD."operation" AND NEW."reason" IS NOT DISTINCT FROM OLD."reason" AND NEW."source" IS NOT DISTINCT FROM OLD."source" AND NEW."actor" IS NOT DISTINCT FROM OLD."actor" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."output_uuid",NEW."output_record_id",NEW."operation",NEW."reason",NEW."source",NEW."actor"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."output_uuid",NEW."output_record_id",NEW."operation",NEW."reason",NEW."source",NEW."actor")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_platform_outputs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."content_item_id" IS NOT DISTINCT FROM OLD."content_item_id" AND NEW."content_profile_id" IS NOT DISTINCT FROM OLD."content_profile_id" AND NEW."platform" IS NOT DISTINCT FROM OLD."platform" AND NEW."format" IS NOT DISTINCT FROM OLD."format" AND NEW."platform_output_type" IS NOT DISTINCT FROM OLD."platform_output_type" AND NEW."studio_output_type" IS NOT DISTINCT FROM OLD."studio_output_type" AND NEW."aspect_ratio" IS NOT DISTINCT FROM OLD."aspect_ratio" AND NEW."output_status" IS NOT DISTINCT FROM OLD."output_status" AND NEW."render_status" IS NOT DISTINCT FROM OLD."render_status" AND NEW."review_status" IS NOT DISTINCT FROM OLD."review_status" AND NEW."publish_status" IS NOT DISTINCT FROM OLD."publish_status" AND NEW."publish_method" IS NOT DISTINCT FROM OLD."publish_method" AND NEW."test_run_id" IS NOT DISTINCT FROM OLD."test_run_id" AND NEW."output_title" IS NOT DISTINCT FROM OLD."output_title" AND NEW."output_caption" IS NOT DISTINCT FROM OLD."output_caption" AND NEW."output_hashtags" IS NOT DISTINCT FROM OLD."output_hashtags" AND NEW."thumbnail_url" IS NOT DISTINCT FROM OLD."thumbnail_url" AND NEW."final_file_url" IS NOT DISTINCT FROM OLD."final_file_url" AND NEW."publish_asset_url" IS NOT DISTINCT FROM OLD."publish_asset_url" AND NEW."studio_preview_url" IS NOT DISTINCT FROM OLD."studio_preview_url" AND NEW."platform_post_url" IS NOT DISTINCT FROM OLD."platform_post_url" AND NEW."remotion_job_id" IS NOT DISTINCT FROM OLD."remotion_job_id" AND NEW."selected_assets" IS NOT DISTINCT FROM OLD."selected_assets" AND NEW."remotion_props" IS NOT DISTINCT FROM OLD."remotion_props" AND NEW."render_clip_list" IS NOT DISTINCT FROM OLD."render_clip_list" AND NEW."creative_render_manifest" IS NOT DISTINCT FROM OLD."creative_render_manifest" AND NEW."platform_publish_response" IS NOT DISTINCT FROM OLD."platform_publish_response" AND NEW."insights_metrics" IS NOT DISTINCT FROM OLD."insights_metrics" AND NEW."error_messages" IS NOT DISTINCT FROM OLD."error_messages" AND NEW."output_filename" IS NOT DISTINCT FROM OLD."output_filename" AND NEW."final_file_storage_status" IS NOT DISTINCT FROM OLD."final_file_storage_status" AND NEW."render_heal_fields" IS NOT DISTINCT FROM OLD."render_heal_fields" AND NEW."youtube_stage" IS NOT DISTINCT FROM OLD."youtube_stage" AND NEW."tiktok_draft_status" IS NOT DISTINCT FROM OLD."tiktok_draft_status" AND NEW."tiktok_draft_type" IS NOT DISTINCT FROM OLD."tiktok_draft_type" AND NEW."asset_aspect_family" IS NOT DISTINCT FROM OLD."asset_aspect_family" AND NEW."fb_publish_status" IS NOT DISTINCT FROM OLD."fb_publish_status" AND NEW."fb_image_publish_mode" IS NOT DISTINCT FROM OLD."fb_image_publish_mode" AND NEW."studio_effective_voiceover_mode" IS NOT DISTINCT FROM OLD."studio_effective_voiceover_mode" AND NEW."studio_effective_background_music_mode" IS NOT DISTINCT FROM OLD."studio_effective_background_music_mode" AND NEW."ig_carousel_status" IS NOT DISTINCT FROM OLD."ig_carousel_status" AND NEW."asset_set_revision" IS NOT DISTINCT FROM OLD."asset_set_revision" AND NEW."fb_resolved_publish_mode" IS NOT DISTINCT FROM OLD."fb_resolved_publish_mode" AND NEW."content_item_airtable_id" IS NOT DISTINCT FROM OLD."content_item_airtable_id" AND NEW."selected_assets_text" IS NOT DISTINCT FROM OLD."selected_assets_text" AND NEW."creative_render_manifest_text" IS NOT DISTINCT FROM OLD."creative_render_manifest_text" AND NEW."render_clip_list_text" IS NOT DISTINCT FROM OLD."render_clip_list_text" AND NEW."remotion_props_text" IS NOT DISTINCT FROM OLD."remotion_props_text" AND NEW."platform_publish_response_text" IS NOT DISTINCT FROM OLD."platform_publish_response_text" AND NEW."insights_metrics_text" IS NOT DISTINCT FROM OLD."insights_metrics_text" AND NEW."production_request_output_text" IS NOT DISTINCT FROM OLD."production_request_output_text" AND NEW."publish_hold_reason" IS NOT DISTINCT FROM OLD."publish_hold_reason" AND NEW."publish_hold_source" IS NOT DISTINCT FROM OLD."publish_hold_source" AND NEW."publish_hold_actor" IS NOT DISTINCT FROM OLD."publish_hold_actor" AND NEW."publish_hold_release_note" IS NOT DISTINCT FROM OLD."publish_hold_release_note" AND NEW."publish_hold_release_actor" IS NOT DISTINCT FROM OLD."publish_hold_release_actor" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_item_id",NEW."content_profile_id",NEW."platform",NEW."format",NEW."platform_output_type",NEW."studio_output_type",NEW."aspect_ratio",NEW."output_status",NEW."render_status",NEW."review_status",NEW."publish_status",NEW."publish_method",NEW."test_run_id",NEW."output_title",NEW."output_caption",NEW."output_hashtags",NEW."thumbnail_url",NEW."final_file_url",NEW."publish_asset_url",NEW."studio_preview_url",NEW."platform_post_url",NEW."remotion_job_id",NEW."selected_assets",NEW."remotion_props",NEW."render_clip_list",NEW."creative_render_manifest",NEW."platform_publish_response",NEW."insights_metrics",NEW."error_messages",NEW."output_filename",NEW."final_file_storage_status",NEW."render_heal_fields",NEW."youtube_stage",NEW."tiktok_draft_status",NEW."tiktok_draft_type",NEW."asset_aspect_family",NEW."fb_publish_status",NEW."fb_image_publish_mode",NEW."studio_effective_voiceover_mode",NEW."studio_effective_background_music_mode",NEW."ig_carousel_status",NEW."asset_set_revision",NEW."fb_resolved_publish_mode",NEW."content_item_airtable_id",NEW."selected_assets_text",NEW."creative_render_manifest_text",NEW."render_clip_list_text",NEW."remotion_props_text",NEW."platform_publish_response_text",NEW."insights_metrics_text",NEW."production_request_output_text",NEW."publish_hold_reason",NEW."publish_hold_source",NEW."publish_hold_actor",NEW."publish_hold_release_note",NEW."publish_hold_release_actor"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."content_item_id",NEW."content_profile_id",NEW."platform",NEW."format",NEW."platform_output_type",NEW."studio_output_type",NEW."aspect_ratio",NEW."output_status",NEW."render_status",NEW."review_status",NEW."publish_status",NEW."publish_method",NEW."test_run_id",NEW."output_title",NEW."output_caption",NEW."output_hashtags",NEW."thumbnail_url",NEW."final_file_url",NEW."publish_asset_url",NEW."studio_preview_url",NEW."platform_post_url",NEW."remotion_job_id",NEW."selected_assets",NEW."remotion_props",NEW."render_clip_list",NEW."creative_render_manifest",NEW."platform_publish_response",NEW."insights_metrics",NEW."output_filename",NEW."final_file_storage_status",NEW."render_heal_fields",NEW."youtube_stage",NEW."tiktok_draft_status",NEW."tiktok_draft_type",NEW."asset_aspect_family",NEW."fb_publish_status",NEW."fb_image_publish_mode",NEW."studio_effective_voiceover_mode",NEW."studio_effective_background_music_mode",NEW."ig_carousel_status",NEW."asset_set_revision",NEW."fb_resolved_publish_mode",NEW."content_item_airtable_id",NEW."selected_assets_text",NEW."creative_render_manifest_text",NEW."render_clip_list_text",NEW."remotion_props_text",NEW."platform_publish_response_text",NEW."insights_metrics_text",NEW."production_request_output_text",NEW."publish_hold_reason",NEW."publish_hold_source",NEW."publish_hold_actor",NEW."publish_hold_release_note",NEW."publish_hold_release_actor")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_production_request_outputs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id" AND NEW."platform_output_id" IS NOT DISTINCT FROM OLD."platform_output_id" AND NEW."content_item_id" IS NOT DISTINCT FROM OLD."content_item_id" AND NEW."organization_id" IS NOT DISTINCT FROM OLD."organization_id" AND NEW."brand_id" IS NOT DISTINCT FROM OLD."brand_id" AND NEW."platform" IS NOT DISTINCT FROM OLD."platform" AND NEW."output_type" IS NOT DISTINCT FROM OLD."output_type" AND NEW."aspect_ratio" IS NOT DISTINCT FROM OLD."aspect_ratio" AND NEW."effective_resolution" IS NOT DISTINCT FROM OLD."effective_resolution" AND NEW."notes" IS NOT DISTINCT FROM OLD."notes" AND NEW."brand_airtable_id" IS NOT DISTINCT FROM OLD."brand_airtable_id" AND NEW."brand_airtable_ids" IS NOT DISTINCT FROM OLD."brand_airtable_ids" AND NEW."production_request_airtable_id" IS NOT DISTINCT FROM OLD."production_request_airtable_id" AND NEW."production_request_airtable_ids" IS NOT DISTINCT FROM OLD."production_request_airtable_ids" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."production_request_id",NEW."platform_output_id",NEW."content_item_id",NEW."organization_id",NEW."brand_id",NEW."platform",NEW."output_type",NEW."aspect_ratio",NEW."effective_resolution",NEW."notes",NEW."brand_airtable_id",NEW."brand_airtable_ids",NEW."production_request_airtable_id",NEW."production_request_airtable_ids"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."production_request_id",NEW."platform_output_id",NEW."content_item_id",NEW."organization_id",NEW."brand_id",NEW."platform",NEW."output_type",NEW."aspect_ratio",NEW."effective_resolution",NEW."notes",NEW."brand_airtable_id",NEW."brand_airtable_ids",NEW."production_request_airtable_id",NEW."production_request_airtable_ids")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_production_requests() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."production_request_id" IS NOT DISTINCT FROM OLD."production_request_id" AND NEW."organization_id" IS NOT DISTINCT FROM OLD."organization_id" AND NEW."brand_id" IS NOT DISTINCT FROM OLD."brand_id" AND NEW."idea_candidate_id" IS NOT DISTINCT FROM OLD."idea_candidate_id" AND NEW."created_by_user_id" IS NOT DISTINCT FROM OLD."created_by_user_id" AND NEW."selected_music_asset_id" IS NOT DISTINCT FROM OLD."selected_music_asset_id" AND NEW."request_status" IS NOT DISTINCT FROM OLD."request_status" AND NEW."requested_title" IS NOT DISTINCT FROM OLD."requested_title" AND NEW."production_notes" IS NOT DISTINCT FROM OLD."production_notes" AND NEW."master_asset_status" IS NOT DISTINCT FROM OLD."master_asset_status" AND NEW."output_plan_status" IS NOT DISTINCT FROM OLD."output_plan_status" AND NEW."variant_status" IS NOT DISTINCT FROM OLD."variant_status" AND NEW."master_assets" IS NOT DISTINCT FROM OLD."master_assets" AND NEW."output_plan" IS NOT DISTINCT FROM OLD."output_plan" AND NEW."variant_manifest" IS NOT DISTINCT FROM OLD."variant_manifest" AND NEW."production_job" IS NOT DISTINCT FROM OLD."production_job" AND NEW."publish_status" IS NOT DISTINCT FROM OLD."publish_status" AND NEW."origin" IS NOT DISTINCT FROM OLD."origin" AND NEW."promoted_content_item_id" IS NOT DISTINCT FROM OLD."promoted_content_item_id" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."production_request_id",NEW."organization_id",NEW."brand_id",NEW."idea_candidate_id",NEW."created_by_user_id",NEW."selected_music_asset_id",NEW."request_status",NEW."requested_title",NEW."production_notes",NEW."master_asset_status",NEW."output_plan_status",NEW."variant_status",NEW."master_assets",NEW."output_plan",NEW."variant_manifest",NEW."production_job",NEW."publish_status",NEW."origin",NEW."promoted_content_item_id"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."production_request_id",NEW."organization_id",NEW."brand_id",NEW."idea_candidate_id",NEW."created_by_user_id",NEW."selected_music_asset_id",NEW."request_status",NEW."requested_title",NEW."production_notes",NEW."master_asset_status",NEW."output_plan_status",NEW."variant_status",NEW."master_assets",NEW."output_plan",NEW."variant_manifest",NEW."production_job",NEW."publish_status",NEW."origin",NEW."promoted_content_item_id")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_rendering_review_attempts() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_rendering_review_jobs() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_rendering_review_messages() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_rendering_review_plans() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_rendering_review_requirements() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_rendering_review_sessions() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."fields" IS NOT DISTINCT FROM OLD."fields" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."airtable_record_id",NEW."fields")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_studio_4874_bryant_media_admissions() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."phase" IS NOT DISTINCT FROM OLD."phase" AND NEW."transfer_id" IS NOT DISTINCT FROM OLD."transfer_id" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."phase",NEW."transfer_id"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."phase",NEW."transfer_id")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_studio_idea_mode_audit() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."idea_id" IS NOT DISTINCT FROM OLD."idea_id" AND NEW."idea_record_id" IS NOT DISTINCT FROM OLD."idea_record_id" AND NEW."profile_id" IS NOT DISTINCT FROM OLD."profile_id" AND NEW."actor_record_id" IS NOT DISTINCT FROM OLD."actor_record_id" AND NEW."previous_mode" IS NOT DISTINCT FROM OLD."previous_mode" AND NEW."next_mode" IS NOT DISTINCT FROM OLD."next_mode" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."idea_id",NEW."idea_record_id",NEW."profile_id",NEW."actor_record_id",NEW."previous_mode",NEW."next_mode"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."idea_id",NEW."idea_record_id",NEW."profile_id",NEW."actor_record_id",NEW."previous_mode",NEW."next_mode")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_queue() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."id" IS NOT DISTINCT FROM OLD."id" AND NEW."airtable_record_id" IS NOT DISTINCT FROM OLD."airtable_record_id" AND NEW."source_media_asset_id" IS NOT DISTINCT FROM OLD."source_media_asset_id" AND NEW."generated_media_asset_id" IS NOT DISTINCT FROM OLD."generated_media_asset_id" AND NEW."status" IS NOT DISTINCT FROM OLD."status" AND NEW."error_message" IS NOT DISTINCT FROM OLD."error_message" AND NEW."preview_error" IS NOT DISTINCT FROM OLD."preview_error" AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."source_media_asset_id",NEW."generated_media_asset_id",NEW."status",NEW."error_message",NEW."preview_error",NEW."payload"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."id",NEW."airtable_record_id",NEW."source_media_asset_id",NEW."generated_media_asset_id",NEW."status",NEW."error_message",NEW."preview_error",NEW."payload")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_studio_media_transfer_targets() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."transfer_id" IS NOT DISTINCT FROM OLD."transfer_id" AND NEW."production_request_output_id" IS NOT DISTINCT FROM OLD."production_request_output_id" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."transfer_id",NEW."production_request_output_id"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."transfer_id",NEW."production_request_output_id")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_studio_render_claims_4403() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."claim_id" IS NOT DISTINCT FROM OLD."claim_id" AND NEW."retry_of" IS NOT DISTINCT FROM OLD."retry_of" AND NEW."output_id" IS NOT DISTINCT FROM OLD."output_id" AND NEW."group_key" IS NOT DISTINCT FROM OLD."group_key" AND NEW."source_snapshot" IS NOT DISTINCT FROM OLD."source_snapshot" AND NEW."payload" IS NOT DISTINCT FROM OLD."payload" AND NEW."state" IS NOT DISTINCT FROM OLD."state" AND NEW."job_id" IS NOT DISTINCT FROM OLD."job_id" AND NEW."status_url" IS NOT DISTINCT FROM OLD."status_url" AND NEW."render_url" IS NOT DISTINCT FROM OLD."render_url" AND NEW."terminal_proof" IS NOT DISTINCT FROM OLD."terminal_proof" AND NEW."artifact_reservation" IS NOT DISTINCT FROM OLD."artifact_reservation" AND NEW."qa_receipt" IS NOT DISTINCT FROM OLD."qa_receipt" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."claim_id",NEW."retry_of",NEW."output_id",NEW."group_key",NEW."source_snapshot",NEW."payload",NEW."state",NEW."job_id",NEW."status_url",NEW."render_url",NEW."terminal_proof",NEW."artifact_reservation",NEW."qa_receipt"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."claim_id",NEW."retry_of",NEW."output_id",NEW."group_key",NEW."source_snapshot",NEW."payload",NEW."state",NEW."job_id",NEW."status_url",NEW."render_url",NEW."terminal_proof",NEW."artifact_reservation",NEW."qa_receipt")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_studio_shared_render_qa_4403() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."target_id" IS NOT DISTINCT FROM OLD."target_id" AND NEW."source_claim_id" IS NOT DISTINCT FROM OLD."source_claim_id" AND NEW."source_id" IS NOT DISTINCT FROM OLD."source_id" AND NEW."target_snapshot" IS NOT DISTINCT FROM OLD."target_snapshot" AND NEW."qa_receipt" IS NOT DISTINCT FROM OLD."qa_receipt" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."target_id",NEW."source_claim_id",NEW."source_id",NEW."target_snapshot",NEW."qa_receipt"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."target_id",NEW."source_claim_id",NEW."source_id",NEW."target_snapshot",NEW."qa_receipt")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_studio_story_narration_claims() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."content_record_id" IS NOT DISTINCT FROM OLD."content_record_id" AND NEW."fingerprint" IS NOT DISTINCT FROM OLD."fingerprint" AND NEW."claim_token" IS NOT DISTINCT FROM OLD."claim_token" AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id" AND NEW."profile_id" IS NOT DISTINCT FROM OLD."profile_id" AND NEW."voice_id" IS NOT DISTINCT FROM OLD."voice_id" AND NEW."script_sha256" IS NOT DISTINCT FROM OLD."script_sha256" AND NEW."state" IS NOT DISTINCT FROM OLD."state" AND NEW."provider_receipt" IS NOT DISTINCT FROM OLD."provider_receipt" AND NEW."normalized_sha256" IS NOT DISTINCT FROM OLD."normalized_sha256" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."content_record_id",NEW."fingerprint",NEW."claim_token",NEW."output_record_id",NEW."profile_id",NEW."voice_id",NEW."script_sha256",NEW."state",NEW."provider_receipt",NEW."normalized_sha256"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."content_record_id",NEW."fingerprint",NEW."claim_token",NEW."output_record_id",NEW."profile_id",NEW."voice_id",NEW."script_sha256",NEW."state",NEW."provider_receipt",NEW."normalized_sha256")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_tiktok_handoff_claims() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND NEW."claim_key" IS NOT DISTINCT FROM OLD."claim_key" AND NEW."output_record_id" IS NOT DISTINCT FROM OLD."output_record_id" AND NEW."publish_id" IS NOT DISTINCT FROM OLD."publish_id" THEN RETURN NEW; END IF;
 PERFORM efficiency_6091_shadow.retire25_guard(concat_ws(' ',NEW."claim_key",NEW."output_record_id",NEW."publish_id"));
 PERFORM efficiency_6091_shadow.retire4_guard(concat_ws(' ',NEW."claim_key",NEW."output_record_id",NEW."publish_id")); RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION efficiency_6091_shadow.retire25_assert_clear(p_id text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE is_four boolean:=p_id IN('1q92eTd9b9_eiickEJgsArjmiPE98cUYn','19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE','15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9');
BEGIN
 IF (SELECT state FROM efficiency_6091_shadow.bootstrap_run WHERE singleton) IS DISTINCT FROM 'lexical_complete'
 OR (SELECT count(*) FROM efficiency_6091_shadow.bootstrap_scope WHERE exhausted)<>24
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.capture_gap) OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_capture_gap)
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_gap g WHERE NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_gap_resolution z WHERE z.scope=g.scope AND z.consumer_key=g.consumer_key))
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.observed_reference WHERE file_id=p_id)
 OR EXISTS(SELECT 1 FROM public.media_assets WHERE google_drive_file_id=p_id)
 THEN RAISE EXCEPTION '6091 exact eligibility changed'; END IF;
 IF NOT is_four THEN
  IF EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_positive WHERE file_id=p_id) OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_observed_reference WHERE file_id=p_id) THEN RAISE EXCEPTION '6091 exact eligibility changed'; END IF;
  RETURN;
 END IF;
 -- Historic evidence must be fully accounted for; never delete audit receipts.
 IF (SELECT count(*) FROM efficiency_6091_shadow.retire4_remap_receipt)<>2
 OR (SELECT count(*) FROM efficiency_6091_shadow.adler_source_remap)<>4
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_positive b WHERE file_id=p_id AND NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.retire4_reviewed_refs r WHERE r.file_id=b.file_id AND r.scope=b.scope AND r.consumer_key=b.consumer_key))
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.writer_observed_reference b WHERE file_id=p_id AND NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.retire4_reviewed_refs r WHERE r.file_id=b.file_id AND r.scope=b.scope AND r.consumer_key::jsonb->>'id'=b.consumer_key::jsonb->>0))
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.retire4_reviewed_refs r JOIN public.platform_outputs t ON t.id=(r.consumer_key::jsonb->>'id')::uuid WHERE r.file_id=p_id AND r.scope='platform_outputs' AND position(p_id IN concat_ws(' ',t."id",t."airtable_record_id",t."content_item_id",t."content_profile_id",t."platform",t."format",t."platform_output_type",t."studio_output_type",t."aspect_ratio",t."output_status",t."render_status",t."review_status",t."publish_status",t."publish_method",t."test_run_id",t."output_title",t."output_caption",t."output_hashtags",t."thumbnail_url",t."final_file_url",t."publish_asset_url",t."studio_preview_url",t."platform_post_url",t."remotion_job_id",t."selected_assets",t."remotion_props",t."render_clip_list",t."creative_render_manifest",t."platform_publish_response",t."insights_metrics",t."output_filename",t."final_file_storage_status",t."render_heal_fields",t."youtube_stage",t."tiktok_draft_status",t."tiktok_draft_type",t."asset_aspect_family",t."fb_publish_status",t."fb_image_publish_mode",t."studio_effective_voiceover_mode",t."studio_effective_background_music_mode",t."ig_carousel_status",t."asset_set_revision",t."fb_resolved_publish_mode",t."content_item_airtable_id",t."selected_assets_text",t."creative_render_manifest_text",t."render_clip_list_text",t."remotion_props_text",t."platform_publish_response_text",t."insights_metrics_text",t."production_request_output_text",t."publish_hold_reason",t."publish_hold_source",t."publish_hold_actor",t."publish_hold_release_note",t."publish_hold_release_actor"))>0)
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.retire4_reviewed_refs r JOIN public.carousel_slides t ON t.id=(r.consumer_key::jsonb->>'id')::uuid WHERE r.file_id=p_id AND r.scope='carousel_slides' AND position(p_id IN concat_ws(' ',t."id",t."airtable_record_id",t."ig_child_container_id",t."voiceover",t."creative_directives",t."fields"))>0)
 OR EXISTS(SELECT 1 FROM efficiency_6091_shadow.retire4_reviewed_refs r JOIN public.studio_media_transfer_queue t ON t.id=(r.consumer_key::jsonb->>'id')::uuid WHERE r.file_id=p_id AND r.scope='studio_media_transfer_queue' AND position(p_id IN concat_ws(' ',t."id",t."airtable_record_id",t."source_media_asset_id",t."generated_media_asset_id",t."status",t."error_message",t."preview_error",t."payload"))>0)
 THEN RAISE EXCEPTION '6091 referenced-source reconciliation incomplete'; END IF;
END $fn$;
COMMIT;
