-- Disposable PostgreSQL only; after isolated-narration-audio-4891.sql.
\set ON_ERROR_STOP on
ALTER TABLE public.content_items ADD COLUMN extras jsonb;
UPDATE public.content_items SET extras='{"Caption":"Explore the historic bridges of Los Angeles."}';
\ir ../../../repair/sql/issue4891-held-caption-candidate.sql
DO $test$
DECLARE profile uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; content uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 target_id uuid:='50000000-0000-4000-8000-000000000001'; other_id uuid:='50000000-0000-4000-8000-000000000002';
 operation uuid:='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'; stamp timestamptz:='2026-12-17T23:52:19.525123Z';
 rr public.platform_outputs%ROWTYPE; proof jsonb; res jsonb; before_row jsonb; before_siblings jsonb; before_parents jsonb;
 caption text:='Explore the historic bridges of Los Angeles.';
BEGIN
 IF has_function_privilege('authenticated','public.studio_4891_fill_held_caption(uuid,int,uuid,uuid,uuid,timestamptz,jsonb)','EXECUTE')
 OR has_table_privilege('anon','public.factory_held_caption_4891','SELECT')
 OR has_table_privilege('service_role','public.factory_held_caption_review_4891','INSERT')
 OR has_table_privilege('service_role','public.factory_held_caption_review_4891','UPDATE')
 OR has_table_privilege('service_role','public.factory_held_caption_review_4891','DELETE')
 THEN RAISE EXCEPTION 'unsafe held caption ACL'; END IF;
 SELECT * INTO rr FROM public.platform_outputs WHERE output_number=13188;
 rr.id:=target_id; rr.output_number:=12914; rr.airtable_record_id:='recB1111111111111';
 rr.output_status:='Ready for Review'; rr.review_status:=NULL; rr.output_caption:=NULL;
 rr.do_not_publish:=true; rr.publish_hold_source:='pipeline'; rr.error_messages:='{"other":"preserve"}'; rr.updated_at:=stamp;
 INSERT INTO public.platform_outputs SELECT (rr).*;
 rr.id:=other_id; rr.output_number:=12913; rr.airtable_record_id:='recB2222222222222';
 INSERT INTO public.platform_outputs SELECT (rr).*;
 SELECT to_jsonb(o)-'updated_at'-'output_caption' INTO before_row FROM public.platform_outputs o WHERE o.id=target_id;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) INTO before_siblings FROM public.platform_outputs o WHERE o.id<>target_id;
 SELECT jsonb_agg(to_jsonb(c)) INTO before_parents FROM public.content_items c;
 proof:=jsonb_build_object('caption_sha256',encode(sha256(convert_to(caption,'UTF8')),'hex'),
 'artifact_sha256',public.studio_4891_held_caption_artifact(target_id),'market','Los Angeles','review_receipt_id','held_edit_review_1',
 'caption_verified',true,'visuals_verified',true,'narration_verified',true,'rights_verified',true,'branding_verified',true,
 'location_verified',true,'provider_outcome','confirmed_no_external_post');
 SET LOCAL ROLE service_role;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'self-attested held review accepted'; END IF;
 RESET ROLE;
 INSERT INTO public.factory_held_caption_review_4891
 (review_receipt_id,output_id,profile_id,content_item_id,market_name,caption_sha256,artifact_sha256,evidence_sha256,reviewed_by,reviewed_at)
 VALUES('held_edit_review_1',target_id,profile,content,'Los Angeles',proof->>'caption_sha256',proof->>'artifact_sha256',
 repeat('f',64),'synthetic_review_owner',clock_timestamp());
 SET LOCAL ROLE service_role;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof||'{"review_receipt_id":"fake_review_receipt"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unknown held review receipt accepted'; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12913,other_id,profile,content,stamp,proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'non-cohort output accepted'; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof||'{"market":"Chicago"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'wrong market accepted'; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof||'{"narration_verified":false}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified narration accepted'; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof||'{"artifact_sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'changed artifact accepted'; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp+interval '1 microsecond',proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale output accepted'; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof||'{"provider_outcome":"unknown"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'ambiguous provider accepted'; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof);
 IF res->>'accepted' IS DISTINCT FROM 'true' OR res->>'publishing_authorized' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'eligible held copy refused %',res; END IF;
 res:=public.studio_4891_held_caption_receipt(operation);
 IF res->>'verified' IS DISTINCT FROM 'true' OR res->>'review_required' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'held receipt failed %',res; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof);
 IF res->>'accepted' IS DISTINCT FROM 'true' OR res->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'held caption lost ACK replay'; END IF;
 res:=public.studio_4891_fill_held_caption(operation,12914,target_id,profile,content,stamp,proof||'{"review_receipt_id":"changed_review_id"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'changed replay accepted'; END IF;
 RESET ROLE;
 IF (SELECT output_caption FROM public.platform_outputs WHERE platform_outputs.id=target_id) IS DISTINCT FROM caption
 OR before_row IS DISTINCT FROM (SELECT to_jsonb(o)-'updated_at'-'output_caption' FROM public.platform_outputs o WHERE o.id=target_id)
 OR before_siblings IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) FROM public.platform_outputs o WHERE o.id<>target_id)
 OR before_parents IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(c)) FROM public.content_items c)
 THEN RAISE EXCEPTION 'held caption mutated sibling, hold, media, parent or statuses'; END IF;
END $test$;
