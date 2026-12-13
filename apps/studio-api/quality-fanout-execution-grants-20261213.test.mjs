import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("permanent Item4 Quality gates can run as service_role but not public or user JWT roles",()=>{
 const first=readFileSync(new URL("./migrations/20261213_quality_complete_fanout_lifecycle_gate.sql",import.meta.url),"utf8");
 const grant=readFileSync(new URL("./migrations/20261213_quality_fanout_service_role_execute.sql",import.meta.url),"utf8");
 assert.match(first,/SECURITY INVOKER/);
 for(const name of [
   "studio_quality_committed_fanout_20261213(uuid,uuid,jsonb)",
   "studio_guard_fanout_promotion_20261213()",
   "studio_guard_fanout_factory_20261213()"
 ]){
   assert.ok(first.includes("REVOKE ALL ON FUNCTION public."+name));
   assert.ok(grant.includes("GRANT EXECUTE ON FUNCTION public."+name+" TO service_role;"));
 }
 assert.doesNotMatch(grant,/^\s*GRANT\s+(?:ALL|EXECUTE)[^\n]*\bTO\s+(?:PUBLIC|anon|authenticated)\b/im);
 assert.doesNotMatch(grant,/SECURITY DEFINER|GRANT\s+(?:ALL|INSERT|UPDATE|DELETE)\s+ON\s+TABLE/i);
});
