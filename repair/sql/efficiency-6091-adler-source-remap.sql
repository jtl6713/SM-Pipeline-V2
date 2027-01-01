-- #6091 exact byte-identical source URL reconciliation. Does not authorize Drive trash.
BEGIN;
SET LOCAL lock_timeout='100ms';
SET LOCAL statement_timeout='3s';
CREATE TABLE efficiency_6091_shadow.adler_source_remap (
 slide_id uuid PRIMARY KEY, parent_output_id uuid NOT NULL, old_url text NOT NULL,new_url text NOT NULL,
 sha256 text NOT NULL,size_bytes bigint NOT NULL, recorded_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
ALTER TABLE efficiency_6091_shadow.adler_source_remap ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_shadow.adler_source_remap FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION efficiency_6091_shadow.remap_adler_source() RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE p record; s record; n int:=0; ids uuid[]:=ARRAY['0d2e7e16-4f52-4edd-85d5-d4c641fc753f'::uuid,'878ddfa3-7c52-43fc-bd11-08624170112e'::uuid,'c6369028-da46-47f5-a7a6-821861d8902d'::uuid,'e77c1cab-58bf-4985-903d-6dbbceb2c0cd'::uuid]; old_id text:='15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3'; new_id text:='1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG'; old_url text:='https://drive.google.com/uc?export=download&id=15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3';new_url text:='https://drive.google.com/uc?export=download&id=1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG';
BEGIN
 PERFORM set_config('lock_timeout','100ms',true);
 IF EXISTS(SELECT 1 FROM efficiency_6091_shadow.adler_source_remap) THEN RAISE EXCEPTION '6091 remap already recorded'; END IF;
 SELECT id,airtable_record_id,output_status,render_status,review_status,publish_status,publish_hold_reason,remotion_job_id INTO p FROM public.platform_outputs WHERE id='23911fd4-a898-45a9-b465-6f745bd152e8'::uuid FOR UPDATE NOWAIT;
 IF NOT FOUND OR p.airtable_record_id IS DISTINCT FROM 'recL2zjZc7XGRJyRt' OR p.output_status IS DISTINCT FROM 'Changes Requested' OR p.render_status IS DISTINCT FROM 'Ready for Render' OR p.review_status IS DISTINCT FROM 'Changes Requested' OR p.publish_status IS DISTINCT FROM 'Not Ready' OR p.publish_hold_reason IS NOT NULL OR p.remotion_job_id IS NOT NULL THEN RAISE EXCEPTION '6091 parent state changed'; END IF;
 FOR s IN SELECT id,fields,airtable_record_id,ig_child_container_id,voiceover,creative_directives FROM public.carousel_slides WHERE id=ANY(ids) ORDER BY id FOR UPDATE NOWAIT LOOP
  IF s.fields->>'Final Image URL' IS DISTINCT FROM old_url OR s.fields->>'Current Image URL' IS DISTINCT FROM old_url OR s.fields->'Platform Output' IS DISTINCT FROM '["recL2zjZc7XGRJyRt"]'::jsonb OR s.fields->'PO_Output_ID' IS DISTINCT FROM '[5441]'::jsonb OR s.fields->>'Review Status' IS DISTINCT FROM 'Pending Review' OR position(old_id IN coalesce((s.fields-'Final Image URL'-'Current Image URL')::text,''))>0 OR position(old_id IN coalesce(s.voiceover::text,'')||coalesce(s.creative_directives::text,'')||coalesce(s.airtable_record_id,'')||coalesce(s.ig_child_container_id,''))>0
  OR NOT EXISTS(SELECT 1 FROM efficiency_6091_shadow.bootstrap_positive WHERE scope='carousel_slides' AND file_id=old_id AND consumer_key=jsonb_build_object('id',s.id)::text) THEN RAISE EXCEPTION '6091 exact source reference changed'; END IF;
  UPDATE public.carousel_slides SET fields=jsonb_set(jsonb_set(fields,ARRAY['Final Image URL'],to_jsonb(new_url),false),ARRAY['Current Image URL'],to_jsonb(new_url),false) WHERE id=s.id AND fields=s.fields;
  IF NOT FOUND THEN RAISE EXCEPTION '6091 exact source CAS failed'; END IF;
  INSERT INTO efficiency_6091_shadow.adler_source_remap(slide_id,parent_output_id,old_url,new_url,sha256,size_bytes) VALUES(s.id,p.id,old_url,new_url,'8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936',423745093);
  n:=n+1;
 END LOOP;
 IF n<>4 OR (SELECT count(*) FROM public.carousel_slides WHERE id=ANY(ids) AND fields->>'Final Image URL'=new_url AND fields->>'Current Image URL'=new_url)<>4 THEN RAISE EXCEPTION '6091 remap cardinality failed'; END IF;
 RETURN jsonb_build_object('slides_reconciled',n,'source_urls_reconciled',n*2,'parent_outputs',1,'drive_files_trashed',0);
END $fn$;
REVOKE ALL ON FUNCTION efficiency_6091_shadow.remap_adler_source() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
