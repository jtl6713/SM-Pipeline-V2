-- Disposable PostgreSQL ONLY, run after isolated-narration-admission-4891.sql.
\set ON_ERROR_STOP on
CREATE TABLE public.content_profiles(id uuid PRIMARY KEY,market_name text,platform_setup jsonb);
GRANT SELECT ON public.content_profiles TO service_role;
INSERT INTO public.content_profiles VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Los Angeles','{"Default_Narration_Voice_ID":"canonical_voice_01"}');
\ir ../../../repair/sql/issue4891-shared-audio-candidate.sql
DO $test$
DECLARE first_rev uuid:='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 second_rev uuid:='cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
 third_rev uuid:='cccccccc-cccc-4ccc-8ccc-ccccccccccc3';
 fourth_rev uuid:='cccccccc-cccc-4ccc-8ccc-ccccccccccc4';
 claim uuid:='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
 new_claim uuid:='dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
 profile uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 content uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 voice text:='canonical_voice_01'; intent jsonb:='{"caption":"K-Town in Los Angeles","hashtags":"#LosAngeles","narration":"Explore Koreatown after dark."}';
 script text:=encode(sha256(convert_to(intent->>'narration','UTF8')),'hex');
 stamp timestamptz:='2026-12-17T23:52:19.525123Z'; provider jsonb; upload jsonb; committed jsonb;
 rr public.platform_outputs%ROWTYPE; proof jsonb; all_proofs jsonb; res jsonb; before_rows jsonb; before_content jsonb;
 revs uuid[]:=ARRAY[first_rev,second_rev]; i int; v uuid;
BEGIN
 IF has_function_privilege('anon','public.studio_4891_reserve_audio(uuid,uuid[],text,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4891_advance_audio(uuid,uuid[],text,jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','public.factory_narration_audio_4891','SELECT')
 OR has_table_privilege('service_role','public.factory_narration_source_review_4891','INSERT')
 OR has_table_privilege('service_role','public.factory_narration_source_review_4891','UPDATE')
 OR has_table_privilege('service_role','public.factory_narration_source_review_4891','DELETE')
 THEN RAISE EXCEPTION 'unsafe audio grants'; END IF;
 FOR i IN 2..4 LOOP
  SELECT * INTO rr FROM public.platform_outputs WHERE output_number=13188;
  rr.id:=('40000000-0000-4000-8000-00000000000'||i)::uuid;
  rr.airtable_record_id:='recA'||repeat(i::text,13); rr.output_number:=13193+i;
  rr.output_status:='Ready for Review'; rr.review_status:='Review Sent'; rr.do_not_publish:=false;
  rr.updated_at:=stamp; rr.error_messages:='{}';
  INSERT INTO public.platform_outputs SELECT (rr).*;
  v:=CASE i WHEN 2 THEN second_rev WHEN 3 THEN third_rev ELSE fourth_rev END;
  res:=public.studio_4891_stage_review_narration(v,rr.airtable_record_id,rr.output_number,profile,content,stamp,
    'operator', CASE WHEN i=4 THEN intent||'{"narration":"Different script"}' ELSE intent END,
    jsonb_build_object('outcome','confirmed_no_external_post','source','canonical_never_dispatched','output_record_id',rr.airtable_record_id,'observed_updated_at',stamp));
  IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'fixture stage denied %',res; END IF;
 END LOOP;
 SELECT jsonb_agg(to_jsonb(p) ORDER BY id) INTO before_rows FROM public.platform_outputs p;
 SELECT jsonb_agg(to_jsonb(c)) INTO before_content FROM public.content_items c;
 SELECT jsonb_agg(jsonb_build_object('revision_id',revision_id,'source_sha256',public.studio_4891_source_digest(output_id),
 'review_receipt_id','review_'||revision_id,'market','Los Angeles','location_verified',true,'branding_verified',true,'rights_verified',true))
 INTO all_proofs FROM public.factory_narration_correction_4891;
 SELECT jsonb_agg(x) INTO proof FROM jsonb_array_elements(all_proofs) x WHERE (x->>'revision_id')::uuid=ANY(revs);
 SET LOCAL ROLE service_role;
 IF public.studio_4891_source_proofs(revs) IS NOT NULL THEN RAISE EXCEPTION 'unreviewed proof discovery succeeded'; END IF;
 res:=public.studio_4891_reserve_audio(claim,revs,voice,script,proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'self-attested source accepted without trusted receipt'; END IF;
 RESET ROLE;
 -- Only disposable test owner can create synthetic review receipts.
 INSERT INTO public.factory_narration_source_review_4891
 (review_receipt_id,output_id,source_sha256,profile_id,content_item_id,market_name,intent,evidence_sha256,max_audio_seconds,reviewed_by,reviewed_at)
 SELECT 'review_'||r.revision_id,r.output_id,public.studio_4891_source_digest(r.output_id),r.profile_id,r.content_item_id,
 'Los Angeles',r.intent,repeat('e',64),CASE WHEN r.revision_id=third_rev THEN 10 ELSE 20 END,'synthetic_review_owner',clock_timestamp()
 FROM public.factory_narration_correction_4891 r;
 SET LOCAL ROLE service_role;
 IF jsonb_array_length(public.studio_4891_source_proofs(revs)) IS DISTINCT FROM 2
 OR public.studio_4891_source_proofs(ARRAY[first_rev,first_rev]) IS NOT NULL
 THEN RAISE EXCEPTION 'invalid exact proof resolution'; END IF;
 proof:=public.studio_4891_source_proofs(revs);
 res:=public.studio_4891_reserve_audio(claim,revs,voice,script,jsonb_set(proof,'{0,review_receipt_id}','"fake_receipt_123"'));
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'untrusted receipt ID accepted'; END IF;
 res:=public.studio_4891_reserve_audio(claim,revs,'wrong_voice_1',script,proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'wrong voice accepted'; END IF;
 res:=public.studio_4891_reserve_audio(claim,revs,voice,script,jsonb_set(proof,'{0,location_verified}','false'));
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unreviewed source accepted'; END IF;
 res:=public.studio_4891_reserve_audio(claim,revs,voice,script,proof);
 IF res->>'new_paid_reservation' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'reservation refused %',res; END IF;
 res:=public.studio_4891_reserve_audio(new_claim,revs,voice,script,proof);
 IF res->>'new_paid_reservation' IS DISTINCT FROM 'false' OR res->>'claim_id' IS DISTINCT FROM claim::text THEN RAISE EXCEPTION 'duplicate paid reservation %',res; END IF;
 provider:=jsonb_build_object('provider','elevenlabs','requested_voice_id',voice,'request_id','request_id_1','history_item_id','history_id_1','audio_sha256',repeat('b',64));
 res:=public.studio_4891_advance_audio(claim,ARRAY[first_rev],'provider_received',provider);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'partial cohort advanced'; END IF;
 res:=public.studio_4891_advance_audio(claim,revs,'provider_received',provider);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'provider receipt refused %',res; END IF;
 res:=public.studio_4891_advance_audio(claim,revs,'provider_received',provider||'{"request_id":"wrong_request"}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'changed provider receipt accepted'; END IF;
 upload:=jsonb_build_object('file_id','reserved_drive_file_001','history_sha256',repeat('c',64),'audio_sha256',repeat('d',64),'duration_seconds',12.3,'bytes',100,'normalizer_policy','eleven_multilingual_v2/mp3_44100_128/speed1/-16lufs/-1.5dbtp/lra7/v1');
 res:=public.studio_4891_advance_audio(claim,revs,'upload_reserved',upload||'{"duration_seconds":21}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'overlong audio reserved'; END IF;
 res:=public.studio_4891_advance_audio(claim,revs,'upload_reserved',upload);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'upload reservation refused %',res; END IF;
 committed:=jsonb_build_object('file_id','reserved_drive_file_001','audio_sha256',repeat('d',64),'drive_verified',true,'permission_verified',true);
 res:=public.studio_4891_advance_audio(claim,revs,'committed',committed||'{"permission_verified":false}');
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unverified drive committed'; END IF;
 res:=public.studio_4891_advance_audio(claim,revs,'committed',committed);
 IF res->>'accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'commit refused %',res; END IF;
 SELECT jsonb_agg(x) INTO proof FROM jsonb_array_elements(all_proofs) x WHERE x->>'revision_id'=third_rev::text;
 res:=public.studio_4891_reserve_audio(new_claim,ARRAY[third_rev],voice,script,proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'overlong committed audio reused'; END IF;
 RESET ROLE;
 UPDATE public.factory_narration_source_review_4891 SET max_audio_seconds=20 WHERE review_receipt_id='review_'||third_rev;
 SET LOCAL ROLE service_role;
 res:=public.studio_4891_reserve_audio(new_claim,ARRAY[third_rev],voice,script,proof);
 IF res->>'accepted' IS DISTINCT FROM 'true' OR res->>'new_paid_reservation' IS DISTINCT FROM 'false' OR res->>'claim_id' IS DISTINCT FROM claim::text
 THEN RAISE EXCEPTION 'committed compatible reuse refused %',res; END IF;
 res:=public.studio_4891_audio_receipt(claim,ARRAY[third_rev]);
 IF res->>'verified' IS DISTINCT FROM 'true' OR res->>'state' IS DISTINCT FROM 'committed' OR res->'committed_receipt' IS DISTINCT FROM committed
 THEN RAISE EXCEPTION 'reused readback refused %',res; END IF;
 SELECT jsonb_agg(x) INTO proof FROM jsonb_array_elements(all_proofs) x WHERE x->>'revision_id'=fourth_rev::text;
 res:=public.studio_4891_reserve_audio(new_claim,ARRAY[fourth_rev],voice,script,proof);
 IF res->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'different script reused'; END IF;
 RESET ROLE;
 IF (SELECT count(*) FROM public.factory_narration_audio_4891)<>1 OR (SELECT count(*) FROM public.factory_narration_audio_member_4891)<>3
 THEN RAISE EXCEPTION 'duplicate paid claims/member conflict'; END IF;
 IF before_rows IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.platform_outputs p)
 OR before_content IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(c)) FROM public.content_items c)
 THEN RAISE EXCEPTION 'audio operation mutated output or parent'; END IF;
END $test$;
