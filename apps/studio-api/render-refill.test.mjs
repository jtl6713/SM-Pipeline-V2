import test from "node:test";
import assert from "node:assert/strict";
import {withRenderRefill,fillRenderSlots,concurrentRenderReleaseEnv,concurrentRenderTrial,concurrentRunnerReady,readConcurrentRunnerReady,concurrentRendererSlots,CONCURRENT_RENDER_MAX,readConcurrentCapacity} from "./render-refill.mjs";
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

test("adaptive release honors only verified cap two or three and zero through three available",()=>{
 const health=(cap,reserved,available)=>({ok:true,remotionMaxConcurrent:cap,admissionFence:{admissionClosed:false},remotionExecutionCapacity:{version:1,enabled:true,configured:cap,reserved,available,exclusive:false}});
 assert.equal(CONCURRENT_RENDER_MAX,3);
 for(const cap of [2,3]) for(let n=0;n<=cap;n++) assert.equal(concurrentRendererSlots(health(cap,0,n)),n);
 assert.equal(concurrentRendererSlots(health(3,2,1)),1);
 for(const cap of [1,4])assert.equal(concurrentRendererSlots(health(cap,0,cap)),null);
 assert.equal(concurrentRendererSlots(health(3,2,2)),null);
 assert.equal(concurrentRendererSlots(health(3,4,0)),null);
 assert.equal(concurrentRendererSlots({...health(3,0,3),remotionMaxConcurrent:2}),null);
 assert.equal(concurrentRendererSlots({...health(3,0,3),admissionFence:{}}),null);
 assert.equal(concurrentRendererSlots({...health(3,0,3),admissionFence:{admissionClosed:true}}),null);
 const h=health(3,1,0);h.remotionExecutionCapacity.exclusive=true;assert.equal(concurrentRendererSlots(h),0);
 h.remotionExecutionCapacity.available=1;assert.equal(concurrentRendererSlots(h),null);
});

const readyRunner={ok:true,studio_concurrent_render_trial:true,studio_concurrent_render_claim_protocol:1,studio_write_source:"supabase",studio_phase6_write_source:"supabase",studio_runner_output_read_source:"supabase",studio_runner_content_read_source:"supabase",supabase_pipeline_writes:true,workload_governor_enabled:true,recovery_read_only:false,recovery_producer_only_enabled:false};
const rendererHealth=available=>({ok:true,remotionMaxConcurrent:3,remotionActiveRenders:0,admissionFence:{admissionClosed:false},remotionExecutionCapacity:{version:1,enabled:true,configured:3,reserved:0,available,exclusive:false}});
const okHealth=health=>({ok:true,status:200,json:async()=>health});
test("#4273 transient health failure recovers via fresh configured Runner and strict renderer proof",async()=>{
 const urls=[];
 const result=await readConcurrentCapacity({runnerUrl:"https://configured.example/",fetcher:async(url,opts)=>{
   urls.push(url);assert.equal(opts.redirect,"manual");assert.ok(opts.signal);
   if(urls.length===1)throw new DOMException("timeout","TimeoutError");
   return okHealth(url.includes("configured.example")?readyRunner:rendererHealth(2));
 }});
 assert.equal(result.available,2);
 assert.deepEqual(urls,["https://configured.example/health","https://configured.example/health","https://render.chicagoshining.com/health"]);
});
test("#4273 refuses wrong authority, unavailable endpoints, and true zero without speculative admission",async()=>{
 for(const [health,reason] of [[{...readyRunner,recovery_read_only:true},"runner_health_contract_rejected"],[{...readyRunner,studio_concurrent_render_claim_protocol:0},"runner_health_contract_rejected"]]){
  let n=0;const got=await readConcurrentCapacity({fetcher:async()=>{n++;return okHealth(health)}});
  assert.equal(got.available,0);assert.equal(got.reason,reason);assert.equal(n,1);
 }
 let n=0;const forbidden=await readConcurrentCapacity({fetcher:async()=>{n++;return {ok:false,status:403}}});
 assert.equal(n,1);assert.equal(forbidden.reason,"runner_health_http_403");
 const zero=await readConcurrentCapacity({fetcher:async url=>okHealth(url.includes("pipeline.")?readyRunner:rendererHealth(0))});
 assert.equal(zero.available,0);assert.equal(zero.reason,"renderer_capacity_zero");
 const invalid=await readConcurrentCapacity({fetcher:async url=>okHealth(url.includes("pipeline.")?readyRunner:{...rendererHealth(3),admissionFence:{admissionClosed:true}})});
 assert.equal(invalid.available,0);assert.equal(invalid.reason,"renderer_health_contract_rejected");
 let admitted=0;const stopped=await fillRenderSlots({assertOwned:async()=>{},capacity:async()=>forbidden,admitOne:async()=>{admitted++;return receipt(1)}});
 assert.equal(admitted,0);assert.equal(stopped.capacity_reason,"runner_health_http_403");
});
test("#4273 renderer transient status retries only once and does not reuse capacity",async()=>{
 let n=0;
 const got=await readConcurrentCapacity({fetcher:async url=>{
  if(url.includes("pipeline."))return okHealth(readyRunner);
  n++;return {ok:false,status:503};
 }});
 assert.equal(n,2);assert.equal(got.available,0);assert.equal(got.reason,"renderer_health_http_503");
});

test("#4273 Worker-compatible manual redirects never admit or retry redirected health",async()=>{
 for(const status of [301,302,303,307,308]){
  const urls=[];
  const runner=await readConcurrentCapacity({fetcher:async(url,opts)=>{
   urls.push(url);assert.equal(opts.redirect,"manual");return {ok:false,status,json:async()=>{throw Error("must not parse redirect")}};
  }});
  assert.equal(runner.available,0);assert.equal(runner.reason,"runner_health_http_"+status);assert.equal(urls.length,1);
  urls.length=0;
  const renderer=await readConcurrentCapacity({fetcher:async(url,opts)=>{
   urls.push(url);assert.equal(opts.redirect,"manual");return url.includes("pipeline.")?okHealth(readyRunner):{ok:false,status};
  }});
  assert.equal(renderer.available,0);assert.equal(renderer.reason,"renderer_health_http_"+status);assert.equal(urls.length,2);
 }
 assert.equal(await readConcurrentRunnerReady(async(url,opts)=>{assert.equal(opts.redirect,"manual");return {ok:false,status:302}}),false);
});
