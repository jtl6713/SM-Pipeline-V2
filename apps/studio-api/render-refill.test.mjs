import test from "node:test";
import assert from "node:assert/strict";
import {withRenderRefill,fillRenderSlots,concurrentRenderReleaseEnv,concurrentRenderTrial,concurrentRunnerReady,readConcurrentRunnerReady} from "./render-refill.mjs";
test("production-only source release preserves explicit opt-out and other targets",()=>{
 const prod={SUPABASE_URL:"https://vkwvscgisqsbuwagdvtb.supabase.co"};
 assert.equal(concurrentRenderTrial(concurrentRenderReleaseEnv(prod)),true);
 for(const v of ["false","invalid",""])assert.equal(concurrentRenderTrial(concurrentRenderReleaseEnv({...prod,STUDIO_CONCURRENT_RENDER_TRIAL:v})),false);
 assert.equal(concurrentRenderTrial(concurrentRenderReleaseEnv({SUPABASE_URL:"https://example.supabase.co"})),false);
});
test("live Runner handshake rejects old code, wrong authority, pauses and transport failure",async()=>{
 const h={ok:true,studio_concurrent_render_trial:true,studio_concurrent_render_claim_protocol:1,studio_write_source:"supabase",studio_phase6_write_source:"supabase",studio_runner_output_read_source:"supabase",studio_runner_content_read_source:"supabase",supabase_pipeline_writes:true,workload_governor_enabled:true,recovery_read_only:false,recovery_producer_only_enabled:false};
 assert.equal(concurrentRunnerReady(h),true);
 for(const key of Object.keys(h)){const bad={...h};delete bad[key];assert.equal(concurrentRunnerReady(bad),false,key);}
 assert.equal(await readConcurrentRunnerReady(async()=>({ok:true,json:async()=>h})),true);
 assert.equal(await readConcurrentRunnerReady(async()=>{throw Error("unavailable")}),false);
 assert.equal(await readConcurrentRunnerReady(async()=>({ok:false})),false);
});
function bucket(){
 let value=null,seq=0;
 return {async get(){return value?{etag:value.etag,json:async()=>JSON.parse(value.body)}:null},
 async put(key,body,{onlyIf}){if(value?onlyIf.etagMatches!==value.etag:onlyIf.etagDoesNotMatch!=="*")return null;
 value={etag:String(++seq),body};return {etag:value.etag}}};
}
const receipt=n=>({admitted:true,head:"output-"+n,started:{details:{run:{job_id:"job-"+n}}},reason:"started_head"});
test("callback and minute wakeups share one CAS lease",async()=>{
 const b=bucket();let release,entered;
 const started=new Promise(r=>entered=r);
 const a=withRenderRefill(b,async own=>{await own();entered();await new Promise(r=>release=r);return {admitted:true}},{owner:"a"});
 await started;
 const second=await withRenderRefill(b,async()=>{throw Error("must not run")},{owner:"b"});
 assert.equal(second.reason,"render_refill_coalesced");
 release();assert.equal((await a).admitted,true);
 assert.equal((await withRenderRefill(b,async()=>({admitted:true}),{owner:"b"})).admitted,true);
});
test("two and three distinct saved receipts refill until capacity is consumed",async()=>{
 for(const cap of [2,3]){
  let count=0,reads=0;
  const out=await fillRenderSlots({assertOwned:async()=>{},capacity:async()=>{reads++;return cap-count},
   admitOne:async()=>receipt(++count)});
  assert.equal(out.admitted_count,cap);assert.equal(count,cap);
  assert.equal(new Set(out.admissions.map(x=>x.job_id)).size,cap);assert.ok(reads>=cap);
 }
});
test("pressure, unknown and duplicate receipts stop further admission",async()=>{
 let n=0;
 const out=await fillRenderSlots({assertOwned:async()=>{},capacity:async()=>3,
   admitOne:async()=>{n++;return n===1?receipt(1):{admitted:false,reason:"ambiguous"}}});
 assert.equal(out.admitted_count,1);assert.equal(n,2);
 n=0;
 await fillRenderSlots({assertOwned:async()=>{},capacity:async()=>0,admitOne:async()=>{n++}});
 assert.equal(n,0);
 const repeat=await fillRenderSlots({assertOwned:async()=>{},capacity:async()=>3,admitOne:async()=>receipt(1)});
 assert.equal(repeat.admitted_count,1);
});
test("stale owner cannot release or launch under a successor lease",async()=>{
 const b=bucket();let clock=100,release,entered;
 const started=new Promise(r=>entered=r);
 const a=withRenderRefill(b,async own=>{entered();await new Promise(r=>release=r);await own();return {admitted:true}},{owner:"a",now:()=>clock});
 await started;clock+=600001;
 let end,newEntered;
 const ready=new Promise(r=>newEntered=r);
 const other=withRenderRefill(b,async own=>{await own();newEntered();await new Promise(r=>end=r);return {admitted:true}},{owner:"b",now:()=>clock});
 await ready;release();assert.equal((await a).reason,"render_refill_unverified");
 assert.equal((await withRenderRefill(b,async()=>{}, {owner:"c",now:()=>clock})).reason,"render_refill_coalesced");
 end();await other;
});
