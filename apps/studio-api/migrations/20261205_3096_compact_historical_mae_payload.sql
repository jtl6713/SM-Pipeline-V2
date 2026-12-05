-- Preserve the existing service-role-only exact CAS and all reservation gates.
-- Compact requests carry the full expected row and only the changed receipt.
DO $migration$
DECLARE
 target regprocedure:='public.studio_3096_historical_mae_body_cas(jsonb,jsonb)'::regprocedure;
 def text; changed text;
 old_block constant text:=$old$ IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR NOT(p_patch ?& patch_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) x WHERE NOT(x=ANY(patch_keys)))
 OR octet_length(p_expected::text)+octet_length(p_patch::text)>262144 THEN RETURN; END IF;
 proposed:=jsonb_populate_record(NULL::public.platform_outputs,p_patch);$old$;
 new_block constant text:=$new$ -- Compact historical MAE receipt delta. The full expected row has already
 -- been compared under FOR UPDATE. Never accept a caller-supplied replacement bag.
 IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object'
 OR octet_length(p_expected::text)+octet_length(p_patch::text)>262144 THEN RETURN; END IF;
 IF p_patch ? 'receipt_delta' THEN
   IF NOT(p_patch ?& ARRAY['scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at','receipt_delta'])
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) x WHERE NOT(x=ANY(ARRAY['scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','updated_at','receipt_delta'])))
   OR jsonb_typeof(p_patch->'receipt_delta') IS DISTINCT FROM 'object'
   OR coalesce(p_patch->'receipt_delta'->>'state','') NOT IN ('pending_commit','committed')
   OR octet_length((p_patch->'receipt_delta')::text)>8192
   OR jsonb_typeof(locked_row.error_messages) IS DISTINCT FROM 'object'
   THEN RETURN; END IF;
   p_patch:=(p_patch-'receipt_delta')||jsonb_build_object('error_messages',locked_row.error_messages||jsonb_build_object(receipt_key,p_patch->'receipt_delta'));
 END IF;
 IF NOT(p_patch ?& patch_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) x WHERE NOT(x=ANY(patch_keys)))
 THEN RETURN; END IF;
 proposed:=jsonb_populate_record(NULL::public.platform_outputs,p_patch);$new$;
BEGIN
 SELECT pg_get_functiondef(target) INTO def;
 IF strpos(def,new_block)>0 THEN RETURN; END IF;
 IF (length(def)-length(replace(def,old_block,'')))<>length(old_block)
 THEN RAISE EXCEPTION 'exact historical MAE body guard required'; END IF;
 changed:=replace(def,old_block,new_block);
 EXECUTE changed;
 IF has_function_privilege('anon',target,'EXECUTE') OR has_function_privilege('authenticated',target,'EXECUTE')
 OR NOT has_function_privilege('service_role',target,'EXECUTE')
 THEN RAISE EXCEPTION 'historical MAE grants changed'; END IF;
END;
$migration$;
