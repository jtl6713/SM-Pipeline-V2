-- #3096 exact metadata precision repair; no scheduling, approval, or retry change.
-- PostgREST JSON numeric transport loses the full 26.8333333333333333 precision.
-- Use six decimal seconds (26.833333), stable under both PG float output modes and Python/JS. This single non-roundtrippable scalar in each row
-- prevents the exact qualification CAS. 805 frames / 30fps remains authoritative.
BEGIN;
DO $fix$
DECLARE
 r public.platform_outputs; a public.platform_outputs; item record; n int:=0;
 d text; f regprocedure:='public.studio_3096_brickell_released_retry_valid(public.platform_outputs)'::regprocedure;
BEGIN
 d:=pg_get_functiondef(f::oid);
 IF md5(d)<>'9ef4c82a62be89a700989e347e041c89' THEN RAISE EXCEPTION 'eligibility definition drift'; END IF;
 FOR item IN SELECT * FROM (VALUES
 (11246,'rechGp2O1CBjGyetM','1c50ce8c728e4e18eeb2c0660f651567','ef2daadb27db1dd6983d72029d00a044','0e2fc6e4b2430602e7a0d2a3acb68820'),
 (11247,'recKuxwvLaWscxH96','b9aabb1ffceb20f668178c801b15a7ae','d227f0453f2943ea27b84c61cb7dcc52','11897f8b7f0b9adcbcaaa92e13d6bf16'),
 (11249,'recgr10CGfPa5AsIM','a29a76d0de527a7cc1f8b63c114a5d09','6a13797d4c30baab8227961293ccfb36','1193b1f3be4af87c8a0aa514230c8968')
 ) t(output,rid,row_hash,old_bag,new_bag) LOOP
 SELECT * INTO STRICT r FROM public.platform_outputs WHERE output_number=item.output AND airtable_record_id=item.rid FOR UPDATE;
 IF md5(to_jsonb(r)::text) IS DISTINCT FROM item.row_hash OR NOT public.studio_3096_brickell_released_retry_valid(r)
 OR r.render_total_frames IS DISTINCT FROM 805
 OR r.error_messages->'Studio_3096_Owner_Reviewed_Media_v1'->>'target_seconds' IS DISTINCT FROM '26.8333333333333333'
 OR r.error_messages ?| ARRAY['Studio_3096_Historical_Qualification','Studio_3096_Historical_MAE_Receipt']
 OR r.publish_retry_eligible IS DISTINCT FROM false OR r.publish_hold_reason IS NOT NULL
 THEN RAISE EXCEPTION 'exact prior approved row changed %',item.output; END IF;
 IF (length(d)-length(replace(d,item.old_bag,'')))<>length(item.old_bag) THEN RAISE EXCEPTION 'fingerprint drift'; END IF;
 d:=replace(d,item.old_bag,item.new_bag);
 UPDATE public.platform_outputs SET error_messages=jsonb_set(r.error_messages,'{Studio_3096_Owner_Reviewed_Media_v1,target_seconds}','26.833333'::jsonb),updated_at=clock_timestamp()
 WHERE id=r.id AND md5(to_jsonb(platform_outputs)::text)=item.row_hash RETURNING * INTO STRICT a;
 IF (to_jsonb(a)-ARRAY['error_messages','updated_at']) IS DISTINCT FROM (to_jsonb(r)-ARRAY['error_messages','updated_at'])
 OR jsonb_set(a.error_messages,'{Studio_3096_Owner_Reviewed_Media_v1,target_seconds}','26.8333333333333333'::jsonb) IS DISTINCT FROM r.error_messages
 OR md5(a.error_messages::text) IS DISTINCT FROM item.new_bag
 OR EXISTS(SELECT 1 FROM jsonb_path_query(to_jsonb(a),'strict $.** ? (@.type() == "number")') v WHERE (v::text)::numeric IS DISTINCT FROM (((v::text)::double precision)::text)::numeric)
 THEN RAISE EXCEPTION 'precision-only readback failed %',item.output; END IF;
 n:=n+1;
 END LOOP;
 IF n<>3 THEN RAISE EXCEPTION 'exact three required'; END IF;
 EXECUTE d;
 FOR r IN SELECT * FROM public.platform_outputs WHERE output_number IN (11246,11247,11249) LOOP
 IF NOT public.studio_3096_released_story_retry_valid(r) THEN RAISE EXCEPTION 'exact scheduling predicate failed %',r.output_number; END IF;
 a:=r; a.error_messages:=a.error_messages||'{"Publish_Started_At":"2026-12-05T05:01:00Z"}'::jsonb;
 IF public.studio_3096_released_story_retry_valid(a) THEN RAISE EXCEPTION 'new operation admitted'; END IF;
 a:=r; a.publish_hold_reason:='new hold';
 IF public.studio_3096_released_story_retry_valid(a) THEN RAISE EXCEPTION 'new hold admitted'; END IF;
 END LOOP;
 IF has_function_privilege('anon',f::oid,'EXECUTE') OR has_function_privilege('authenticated',f::oid,'EXECUTE') OR NOT has_function_privilege('service_role',f::oid,'EXECUTE') THEN RAISE EXCEPTION 'privilege drift'; END IF;
END $fix$;
NOTIFY pgrst,'reload schema';
COMMIT;
