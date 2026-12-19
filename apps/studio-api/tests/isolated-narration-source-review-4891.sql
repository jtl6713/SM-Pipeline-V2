-- Disposable PostgreSQL only. Source-review installer owner ACL and stale evidence.
\set ON_ERROR_STOP on
ALTER TABLE public.content_profiles ADD COLUMN airtable_record_id text;
CREATE TABLE public.media_assets(airtable_record_id text PRIMARY KEY,google_drive_file_id text,asset_role text,asset_status text,active boolean,do_not_use boolean,metadata jsonb);
CREATE INDEX media_fixture_drive_idx ON public.media_assets(google_drive_file_id);
\ir ../../../repair/sql/issue4891-protected-source-review-candidate.sql
DO $test$
DECLARE profile uuid:='aa4b857d-e588-46aa-97ba-77cdd3c25dff'; content uuid:='a1198948-b07c-48a3-b561-85a4427dbc26'; target uuid:='7556cc27-5b35-4d5a-a3b9-b10b6a41387d';
 o public.platform_outputs%ROWTYPE; proof jsonb; manifest jsonb; result jsonb; before_row jsonb;
BEGIN
 IF has_function_privilege('service_role','public.studio_4891_install_reviewed_sources(jsonb,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4891_source_review_preflight(uuid[])','EXECUTE')
 THEN RAISE EXCEPTION 'unsafe protected source ACL'; END IF;
 INSERT INTO public.content_profiles(id,market_name,platform_setup,airtable_record_id) VALUES(profile,'Los Angeles','{"Default_Narration_Voice_ID":"fixture_voice"}','recF7UAn0LkMZZrWZ');
 INSERT INTO public.content_items(id,content_profile_id,extras) VALUES(content,profile,'{}');
 INSERT INTO public.media_assets VALUES('recpgB26bPhEiv26Y','fixture_photo_drive_1','Raw Photo','Available',true,false,'{"rights_status":"Owned","content_profile_airtable_id":"recF7UAn0LkMZZrWZ","location":"Little Tokyo, Los Angeles"}'),
 ('recTnq3abS2rcsTzK','1WQyd5W1__HkaEkWyC38IMErW8702Rd4u','Watermark','Available',true,false,'{"rights_status":"Owned","content_profile_airtable_id":"recT2rbKX3MF7cVFU"}'),
 ('recM1234567890123','fixture_music_drive_1','Music','Available',true,false,'{"rights_status":"Licensed","content_profile_airtable_id":"recF7UAn0LkMZZrWZ"}');
 SELECT * INTO o FROM public.platform_outputs WHERE output_number=13188;
 o.id:=target;o.output_number:=12977;o.airtable_record_id:='recnRiEibzoPjGorD';o.content_profile_id:=profile;o.content_item_id:=content;
 o.output_status:='Ready for Review';o.review_status:='Review Sent';o.do_not_publish:=false;o.error_messages:='{}';o.studio_output_type:='Reel';
 o.studio_effective_background_music_mode:='Yes';o.render_total_frames:=300;
 o.render_clip_list:='[{"mediaAssetRecordId":"recpgB26bPhEiv26Y","mediaKind":"photo","durationFrames":300}]';
 o.remotion_props:=jsonb_build_object('clips',o.render_clip_list,'durationInFrames',300,'fps',30,'coverUrl','https://example.test/cover',
 'watermarkUrl','https://drive.google.com/uc?export=download&id=1WQyd5W1__HkaEkWyC38IMErW8702Rd4u','watermarkRequired',true,
 'music',jsonb_build_object('url','https://drive.google.com/uc?export=download&id=fixture_music_drive_1'));
 INSERT INTO public.platform_outputs SELECT (o).*;
 SELECT to_jsonb(p) INTO before_row FROM public.platform_outputs p WHERE id=target;
 SET LOCAL ROLE service_role;
 proof:=public.studio_4891_source_review_preflight(ARRAY[target])->0;
 IF proof->>'record_id' IS DISTINCT FROM o.airtable_record_id OR proof->'ordered_asset_ids' IS DISTINCT FROM '["recpgB26bPhEiv26Y"]'::jsonb
 OR proof ? 'remotion_props' OR public.studio_4891_source_review_preflight(ARRAY[target,target]) IS NOT NULL
 THEN RAISE EXCEPTION 'compact exact preflight invalid %',proof; END IF;
 RESET ROLE;
 manifest:=jsonb_build_array((proof-'ordered_asset_ids')||jsonb_build_object('review_receipt_id','fixture_source_review_1',
 'intent',jsonb_build_object('caption','Little Tokyo, Los Angeles','hashtags','#LosAngeles','narration','Little Tokyo in LA.'),
 'cover_sha256',repeat('a',64),'watermark_sha256','2199893b2668e976e350631e5386e33aece14d0b96a77907538ab67bbf50b344',
 'ordered_photos',jsonb_build_array(jsonb_build_object('asset','recpgB26bPhEiv26Y','sha',repeat('b',64)))));
 BEGIN
  result:=public.studio_4891_install_reviewed_sources(jsonb_set(manifest,'{0,render_props_sha256}',to_jsonb(repeat('f',64))),'https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/123',repeat('e',64));
  RAISE EXCEPTION 'stale props accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM='stale props accepted' THEN RAISE; END IF; END;
 UPDATE public.media_assets SET metadata=metadata||'{"location":"Chicago"}' WHERE airtable_record_id='recpgB26bPhEiv26Y';
 BEGIN
  result:=public.studio_4891_install_reviewed_sources(manifest,'https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/123',repeat('e',64));
  RAISE EXCEPTION 'wrong location accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM='wrong location accepted' THEN RAISE; END IF; END;
 UPDATE public.media_assets SET metadata=metadata||'{"location":"Little Tokyo, Los Angeles"}' WHERE airtable_record_id='recpgB26bPhEiv26Y';
 result:=public.studio_4891_install_reviewed_sources(manifest,'https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/123',repeat('e',64));
 IF result->>'accepted' IS DISTINCT FROM 'true' OR result->>'reviewed_count' IS DISTINCT FROM '1'
 THEN RAISE EXCEPTION 'reviewed source install rejected %',result; END IF;
 result:=public.studio_4891_install_reviewed_sources(manifest,'https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/123',repeat('e',64));
 IF (SELECT count(*) FROM public.factory_narration_source_review_4891 WHERE output_id=target)<>1
 OR before_row IS DISTINCT FROM (SELECT to_jsonb(p) FROM public.platform_outputs p WHERE id=target)
 THEN RAISE EXCEPTION 'source install replay mutated output or receipt'; END IF;
END $test$;
