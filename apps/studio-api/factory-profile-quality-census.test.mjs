import test from "node:test";
import assert from "node:assert/strict";
import {factoryProfileQualityCensus,factoryProfileBatchStatus} from "./factory-profile-quality-census.mjs";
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
test("profile monitor is wired behind resolved profile",()=>{
  const source=fs.readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const start=source.indexOf("export async function factoryBatchStatusRoute");
  const end=source.indexOf("/*__STUDIO_WORKER_END:factoryBatchStatusRoute__*/",start);
  const route=source.slice(start,end);
  const scoped=route.slice(route.lastIndexOf("const profile = await resolveWorkingContentProfile"));
  assert.match(scoped,/factoryProfileBatchStatus/);
  assert.match(scoped,/profileId:profile\.id/);
  assert.match(scoped,/loadCensus:loadStudioFailedOutputSnapshot/);
});
const dependencies=(url,overrides={})=>({
  url:new URL("https://studio.example/api/factory/approval-batches?"+url),env:{STUDIO_MEDIA:{}},profileId:a,
  readBatch:async(_bucket,_profile,id)=>({id}),listBatches:async()=>[{id:"latest"}],
  needsAttention:()=>false,readClaim:async()=>null,summary:job=>({job_id:job?.id||null,total:2,pending_count:0,failed_count:0}),
  signals:()=>[],rollout:()=>({enabled:true}),loadCensus:async()=>({...census([item(a,"a")]),approved_past_due:census([])}),
  ...overrides,
});
test("profile health refresh forwards fresh flag and retains scoped census if R2 fails",async()=>{
  let fresh=false;
  const r=await factoryProfileBatchStatus(dependencies("quality_only=1&fresh_output_failures=1",{
    listBatches:async()=>{throw Error("R2 unavailable")},
    loadCensus:async(_env,opts)=>{fresh=opts.fresh;return {...census([item(a,"a"),item(b,"b")]),approved_past_due:census([])}},
  }));
  assert.equal(fresh,true);
  assert.equal(r.quality_status,"partial");
  assert.equal(r.batch_monitor_status,"unavailable");
  assert.equal(r.pending_count,null);
  assert.equal(r.output_failures.count,1);
  assert.equal(r.approved_past_due.count,0);
});
test("profile health retains batch when census fails and exact batch route stays unchanged",async()=>{
  let scans=0;
  const fail=async()=>{scans++;throw Error("census unavailable")};
  const r=await factoryProfileBatchStatus(dependencies("quality_only=1",{loadCensus:fail}));
  assert.equal(r.job_id,"latest");
  assert.equal(r.quality_status,"ok");
  assert.equal(r.output_failures.count,null);
  assert.equal(r.approved_past_due.count,null);
  const exact=await factoryProfileBatchStatus(dependencies("quality_only=1&request_id=exact",{loadCensus:fail}));
  assert.equal(exact.job_id,"exact");
  assert.equal(exact.output_failures,undefined);
  assert.equal(scans,1);
});
