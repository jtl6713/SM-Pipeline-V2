-- Exact owner-approved slide 5 binding, #3096 comment 7336803267.
-- Protected archive 46823435124/job143262576925; original eight-slide proof.
-- Execute only after reviewed PR; no scheduling, retry, or provider changes.
DO $bind$
DECLARE
 o public.platform_outputs;
 s public.carousel_slides;
 old_url text := 'https://media.chicagoshining.com/studio/previews/lettered/rec2ckV8CFnyqu0l6/4.jpg';
 new_url text := 'https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec2ckV8CFnyqu0l6/slide-5-80a34fff33af978ae54b8acf2f53ca325b7f33aa22e3bc0a89ce58122302691a.jpg';
 proof jsonb;
 current_hashes text[];
 changed integer;
BEGIN
 SELECT * INTO STRICT o FROM public.platform_outputs WHERE output_number=10711 AND airtable_record_id='rec2ckV8CFnyqu0l6' FOR UPDATE;
 IF md5(to_jsonb(o)::text) IS DISTINCT FROM '2d4f684f7b0b8d6a7524fa8ed350168e'
 OR o.review_status IS DISTINCT FROM 'Approved' OR o.output_status IS DISTINCT FROM 'Approved for Publishing'
 OR o.publish_status IS DISTINCT FROM 'Ready to Schedule' OR o.platform_output_type IS DISTINCT FROM 'Instagram Carousel'
 OR o.publish_retry_eligible IS DISTINCT FROM false OR o.auto_publish_enabled IS DISTINCT FROM true
 OR o.do_not_publish IS DISTINCT FROM false OR o.published_at IS NOT NULL OR o.platform_post_url IS NOT NULL
 OR o.selected_clip_count IS DISTINCT FROM 8 OR o.image_count IS DISTINCT FROM 8
 OR o.selected_assets->'selected_clips'->4->>'url' IS DISTINCT FROM old_url
 OR o.render_clip_list->4->>'url' IS DISTINCT FROM old_url
 THEN RAISE EXCEPTION '10711 original revision or safety state changed'; END IF;
 PERFORM 1 FROM public.carousel_slides WHERE fields->'PO_Output_ID' @> '[10711]'::jsonb OR fields->'Platform Output' @> '["rec2ckV8CFnyqu0l6"]'::jsonb ORDER BY current_order,airtable_record_id FOR UPDATE;
 SELECT array_agg(md5(to_jsonb(c)::text) ORDER BY current_order,airtable_record_id) INTO current_hashes
 FROM public.carousel_slides c WHERE fields->'PO_Output_ID' @> '[10711]'::jsonb OR fields->'Platform Output' @> '["rec2ckV8CFnyqu0l6"]'::jsonb;
 IF current_hashes IS DISTINCT FROM ARRAY['13637580643024a97a5487bab1b347ff','a802533e3a52a04316837c413e20a32c','c8679216942cccd730d9c30b72a3a6f8','8ffe2ec320a1783b1c4d66872fb67bef','4baa78a58de2243c62d78bf341400926','822518ba25324cba5253f62b2da9168c','f0eb6e7a456b573a388d9fa887c49a66','ee7835e444fc1e2f8a251357896ac7a5']::text[]
 THEN RAISE EXCEPTION '10711 linked slide inventory changed'; END IF;
 SELECT * INTO STRICT s FROM public.carousel_slides WHERE airtable_record_id='recadfed6fd61e94d' AND current_order=5 AND deleted_from_carousel=false;
 IF s.fields->>'Final Image URL' IS DISTINCT FROM old_url THEN RAISE EXCEPTION 'slide 5 identity changed'; END IF;
 proof:=jsonb_build_object('approval_comment','7336803267','review_provenance','owner_chat_acceptance_not_authenticated_factory_submission','archive_run','46823435124','archive_verified_at','2026-12-02T06:17:43.775712Z','order',5,'slide_record_id',s.airtable_record_id,'original_sha256','6683b3a596a32d8378643d647abc25113dd087d6782c77c273e3740028a6dc62','sha256','80a34fff33af978ae54b8acf2f53ca325b7f33aa22e3bc0a89ce58122302691a','archive_drive_id','1JpGM6pW-zFcMYRcsesDPEO_P1uVoqBsW','candidate_url',new_url,'original_source_drive_id','1jzRB5Y1EJgyG2LdUnederbeXkXLTF0mU','original_selected_clip',o.selected_assets->'selected_clips'->4,'original_render_clip',o.render_clip_list->4,'original_slide_fields',s.fields,'original_aspect_ratio',o.aspect_ratio,'original_asset_set_revision',o.asset_set_revision,'original_slide_row_hashes',to_jsonb(current_hashes));
 UPDATE public.carousel_slides SET fields=fields||jsonb_build_object('Final Image URL',new_url,'Current Image URL',new_url,'Asset_4x5_Public_URL',new_url,'Watermarked Image URL',new_url,'Final Image Drive File ID','1JpGM6pW-zFcMYRcsesDPEO_P1uVoqBsW','Final Image Drive URL','https://drive.google.com/file/d/1JpGM6pW-zFcMYRcsesDPEO_P1uVoqBsW/view','Studio_3096_Owner_Review',proof-'original_slide_fields'-'original_selected_clip'-'original_render_clip')
 WHERE airtable_record_id=s.airtable_record_id AND current_order=5;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>1 THEN RAISE EXCEPTION 'slide binding count changed'; END IF;
 UPDATE public.platform_outputs SET
 aspect_ratio='4:5',
 selected_assets=jsonb_set(jsonb_set(o.selected_assets,'{selected_clips,4,url}',to_jsonb(new_url),false),'{selected_clips,4,src}',to_jsonb(new_url),false),
 render_clip_list=jsonb_set(jsonb_set(o.render_clip_list,'{4,url}',to_jsonb(new_url),false),'{4,src}',to_jsonb(new_url),false),
 asset_set_revision='owner-review-3096-7336803267',
 error_messages=o.error_messages||jsonb_build_object('Studio_3096_10711_Owner_Reviewed_Slide_v1',proof),
 updated_at=clock_timestamp()
 WHERE id=o.id;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>1 THEN RAISE EXCEPTION 'output binding count changed'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_outputs p WHERE p.id=o.id AND (p.publish_retry_eligible IS DISTINCT FROM false OR p.scheduled_post_date IS DISTINCT FROM o.scheduled_post_date OR p.studio_scheduled_at IS DISTINCT FROM o.studio_scheduled_at OR p.review_status IS DISTINCT FROM o.review_status OR p.publish_status IS DISTINCT FROM o.publish_status OR p.selected_assets->'selected_clips'->4->>'url' IS DISTINCT FROM new_url OR p.render_clip_list->4->>'url' IS DISTINCT FROM new_url))
 THEN RAISE EXCEPTION 'post-bind invariants failed'; END IF;
END $bind$;
SELECT output_number,aspect_ratio,publish_retry_eligible,scheduled_post_date,studio_scheduled_at,error_messages->'Studio_3096_10711_Owner_Reviewed_Slide_v1'->>'approval_comment' AS approval_comment FROM public.platform_outputs WHERE output_number=10711;
