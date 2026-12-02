import test from "node:test";
import assert from "node:assert/strict";
import {factoryProfileQualityCensus} from "./factory-profile-quality-census.mjs";
import fs from "node:fs";
const a="recAAAAAAAAAAAAAA", b="recBBBBBBBBBBBBBB";
const item=(profile_id,record_id)=>({profile_id,record_id});
const census=(items)=>({status:"ok",count:items.length,items,scanned_at:"2026-12-02T07:00:00Z"});
test("profile quality returns only the authenticated profile and exact counts",()=>{
  const snapshot={...census([item(a,"a"),item(b,"b")]),
    approved_past_due:census([item(b,"c"),item(a,"d"),item(a,"e")]),
    verification_recovery:{status:"ok",period_days:7,per_profile:{[a]:{recovered_automatically:2},[b]:{recovered_automatically:50}},items:[item(b,"secret")]}};
  const result=factoryProfileQualityCensus(snapshot,a);
  assert.deepEqual(result.output_failures.items,[item(a,"a")]);
  assert.equal(result.output_failures.count,1);
  assert.equal(result.approved_past_due.count,2);
  assert.equal(result.output_failures.verification_recovery.counts.recovered_automatically,2);
  assert.ok(!JSON.stringify(result).includes(b));
});
test("independent unknown sources, unowned rows and truncated census never become zero",()=>{
  const r=factoryProfileQualityCensus({...census([item(null,"unknown")]),approved_past_due:census([])},a);
  assert.equal(r.output_failures.status,"unavailable");
  assert.equal(r.output_failures.count,null);
  assert.equal(r.approved_past_due.count,0);
  const partial=factoryProfileQualityCensus({...census([]),count:1,approved_past_due:{status:"unavailable"}},a);
  assert.equal(partial.output_failures.count,null);
  assert.equal(partial.approved_past_due.count,null);
  assert.equal(factoryProfileQualityCensus(null,a).output_failures.count,null);
  assert.throws(()=>factoryProfileQualityCensus(census([]),"bad"));
});
test("partial recovery ledger does not fabricate recovered totals",()=>{
  const r=factoryProfileQualityCensus({...census([]),approved_past_due:census([]),
    verification_recovery:{status:"partial",per_profile:{[a]:{pending_verification:1}}}},a);
  assert.equal(r.output_failures.verification_recovery.counts.recovered_automatically,null);
  assert.equal(r.output_failures.verification_recovery.counts.pending_verification,1);
});
test("profile monitor is wired behind resolved profile and independent reads",()=>{
  const source=fs.readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const start=source.indexOf("export async function factoryBatchStatusRoute");
  const end=source.indexOf("/*__STUDIO_WORKER_END:factoryBatchStatusRoute__*/",start);
  const route=source.slice(start,end);
  const scoped=route.slice(route.lastIndexOf("const profile = await resolveWorkingContentProfile"));
  assert.match(scoped,/quality_only/);
  assert.match(scoped,/Promise\.allSettled/);
  assert.match(scoped,/factoryProfileQualityCensus\(snapshot, profile\.id\)/);
  assert.match(scoped,/fresh_output_failures/);
  assert.match(scoped,/batch_monitor_status: "unavailable"/);
});
