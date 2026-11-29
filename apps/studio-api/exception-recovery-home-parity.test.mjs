import test from "node:test";import assert from "node:assert/strict";
import { compareHomeSnapshotToExceptionCensus as compare } from "./exception-recovery-home-parity.mjs";
const at=Date.parse("2026-10-24T04:20:00Z");
const census={status:"complete_census",by_profile:{recAAAAAAAAAAAAAA:{approved_past_due:4,approved_missing_date:0,failed:1}}};
const snap=(gen="overview-A",rows=[{id:"recAAAAAAAAAAAAAA",approved_past_due:4,approved_missing_date:0,failed:1}])=>
 ({complete:true,schemaVersion:6,generation:gen,at:at-1000,rows});
test("a stable recent Home generation can be compared without claiming atomic identity",()=>{
 const r=compare(census,snap(),snap(),{scanAtMs:at});
 assert.equal(r.status,"counts_match_stable_generation");assert.equal(r.compared_profiles,1);
 assert.match(r.note,/not an atomic/);
});
test("changed generation and stale Home snapshots fail closed",()=>{
 assert.equal(compare(census,snap("a"),snap("b"),{scanAtMs:at}).status,"generation_changed_during_census");
 assert.equal(compare(census,snap(),snap(),{scanAtMs:at+3600000}).status,"snapshot_too_old");
});
test("missing profiles and differing values are never accepted as parity",()=>{
 const missing=compare(census,snap("a",[{id:"recBBBBBBBBBBBBBB",approved_past_due:4,approved_missing_date:0,failed:1}]),
   snap("a",[{id:"recBBBBBBBBBBBBBB",approved_past_due:4,approved_missing_date:0,failed:1}]),{scanAtMs:at});
 assert.equal(missing.status,"incomplete_profile_scope");
 const bad=snap("a",[{id:"recAAAAAAAAAAAAAA",approved_past_due:3,approved_missing_date:0,failed:1}]);
 const diff=compare(census,bad,bad,{scanAtMs:at});
 assert.equal(diff.status,"mismatch");assert.deepEqual(diff.differences[0].metric,"approved_past_due");
});
test("incomplete census or unavailable Home generation can never compare",()=>{
 assert.equal(compare({status:"partial"},snap(),snap(),{scanAtMs:at}).status,"incomplete_census");
 assert.equal(compare(census,null,snap(),{scanAtMs:at}).status,"unavailable");
});

const profile="recAAAAAAAAAAAAAA";
const id=n=>"rec"+String(n).padStart(14,"0");
const evidence={approved_past_due:[1,2,3,4].map(id),approved_missing_date:[],failed:[id(5)]};
const frozenCensus={...census,exception_items_truncated:false,exception_items:
 Object.entries(evidence).flatMap(([category,values])=>values.map(record_id=>({record_id,profile_id:profile,categories:[category]})))};
const frozen={...snap("manual-x",[{...snap().rows[0],exception_ids:evidence}]),observation_id:"obs-x",at};
const options={scanAtMs:at,observationId:"obs-x"};
test("frozen observation rejects different identity or clock even with equal counts",()=>{
 const good=compare(frozenCensus,frozen,frozen,options);
 assert.equal(good.status,"counts_match_stable_generation");assert.equal(good.exact_ids_verified,true);
 assert.equal(compare(frozenCensus,frozen,{...frozen,observation_id:"obs-y"},options).status,"observation_mismatch");
 assert.equal(compare(frozenCensus,frozen,frozen,{...options,scanAtMs:at+1}).status,"observation_mismatch");
});
test("equal counts with a different exact Home output ID are a genuine mismatch",()=>{
 const different=structuredClone(frozen);
 different.rows[0].exception_ids.approved_past_due[0]=id(9);
 const result=compare(frozenCensus,different,different,options);
 assert.equal(result.status,"mismatch");assert.equal(result.exact_ids_verified,false);
 assert.equal(result.differences[0].missing_in_home,1);assert.equal(result.differences[0].extra_in_home,1);
});
test("missing or duplicate exact Home IDs fail closed",()=>{
 const missing=structuredClone(frozen);delete missing.rows[0].exception_ids;
 assert.equal(compare(frozenCensus,missing,missing,options).status,"incomplete_exact_id_evidence");
 const duplicate=structuredClone(frozen);duplicate.rows[0].exception_ids.approved_past_due[1]=id(1);
 assert.equal(compare(frozenCensus,duplicate,duplicate,options).status,"incomplete_exact_id_evidence");
});
