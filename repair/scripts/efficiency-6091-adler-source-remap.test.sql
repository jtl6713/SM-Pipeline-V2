\set ON_ERROR_STOP on
\ir ../sql/efficiency-6091-adler-source-remap.sql
BEGIN;
INSERT INTO public.platform_outputs(id,airtable_record_id,output_status,render_status,review_status,publish_status) VALUES('23911fd4-a898-45a9-b465-6f745bd152e8','recL2zjZc7XGRJyRt','Changes Requested','Ready for Render','Changes Requested','Not Ready');
INSERT INTO public.carousel_slides(id,fields) SELECT x,jsonb_build_object('Final Image URL','https://drive.google.com/uc?export=download&id=15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','Current Image URL','https://drive.google.com/uc?export=download&id=15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3','Platform Output','["recL2zjZc7XGRJyRt"]'::jsonb,'PO_Output_ID','[5441]'::jsonb,'Review Status','Pending Review','other','preserve') FROM unnest(ARRAY['0d2e7e16-4f52-4edd-85d5-d4c641fc753f'::uuid,'878ddfa3-7c52-43fc-bd11-08624170112e'::uuid,'c6369028-da46-47f5-a7a6-821861d8902d'::uuid,'e77c1cab-58bf-4985-903d-6dbbceb2c0cd'::uuid]) x;
INSERT INTO efficiency_6091_shadow.bootstrap_positive(scope,file_id,consumer_key) SELECT 'carousel_slides','15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3',jsonb_build_object('id',x)::text FROM unnest(ARRAY['0d2e7e16-4f52-4edd-85d5-d4c641fc753f'::uuid,'878ddfa3-7c52-43fc-bd11-08624170112e'::uuid,'c6369028-da46-47f5-a7a6-821861d8902d'::uuid,'e77c1cab-58bf-4985-903d-6dbbceb2c0cd'::uuid]) x;
DO $verify$
DECLARE r jsonb;
BEGIN
 UPDATE public.platform_outputs SET render_status='Rendering' WHERE id='23911fd4-a898-45a9-b465-6f745bd152e8';
 BEGIN
  PERFORM efficiency_6091_shadow.remap_adler_source();
  RAISE EXCEPTION 'active parent accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'6091 parent state changed' THEN RAISE; END IF; END;
 UPDATE public.platform_outputs SET render_status='Ready for Render' WHERE id='23911fd4-a898-45a9-b465-6f745bd152e8';
 r:=efficiency_6091_shadow.remap_adler_source();
 IF r->>'slides_reconciled'<>'4' OR r->>'source_urls_reconciled'<>'8' OR (SELECT count(*) FROM public.carousel_slides WHERE fields->>'other'='preserve' AND fields->>'Final Image URL'='https://drive.google.com/uc?export=download&id=1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG')<>4 OR (SELECT count(*) FROM efficiency_6091_shadow.adler_source_remap)<>4 THEN RAISE EXCEPTION 'remap fixture failed %',r; END IF;
 BEGIN
  PERFORM efficiency_6091_shadow.remap_adler_source();
  RAISE EXCEPTION 'replay accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'6091 remap already recorded' THEN RAISE; END IF; END;
 RAISE NOTICE 'EFFICIENCY_6091_ADLER_REMAP_FIXTURE_PASS %',r;
END $verify$;
ROLLBACK;
