import test from "node:test";
import assert from "node:assert/strict";
import {sampleActivity,activityResponse} from "./work-activity.mjs";
const env={PIPELINE_RUNNER_URL:"https://pipeline.chicagoshining.com",PIPELINE_RUNNER_SHARED_SECRET:"fixture-secret"};
const runner={ok:true,enabled:true,scope:"single_windows_host",available_physical_bytes:9*1024**3,active_jobs:2,queued_jobs:8,runnable_queued_jobs:5,paused_jobs:1,runner_request_history:["private"]};
const render={ok:true,remotionActiveRenders:1,remotionMaxConcurrent:3,remotionQueuedRenders:0,
  remotionExecutionCapacity:{version:1,enabled:true,exclusive:false,configured:3,reserved:2,available:1},
  admissionFence:{admissionClosed:false}};
test("idle stream costs zero reads, first observation hits only two hosts, bounded payload and cancellation",async()=>{
  const calls=[];
  const response=activityResponse(env,async(url,opts)=>{
    calls.push([url,opts.headers["X-Pipeline-Secret"]]);
    return Response.json(url.includes("render.")?render:runner);
  });
  const reader=response.body.getReader();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,0);
  const {value}=await reader.read();
  const line=new TextDecoder().decode(value);
  const data=JSON.parse(line);
  assert.equal(data.render.active,1);
  assert.equal(data.render.free,1);
  assert.equal(data.render.queued,0);
  assert.equal(data.runner.queued,8);
  assert.equal(data.runner.ready,5);
  assert.equal(data.runner.availableBytes,9*1024**3);
  assert.equal(data.runner.paused,1);
  assert.doesNotMatch(line,/private|fixture-secret/);
  assert.ok(value.length<512);
  const pending=reader.read();
  await reader.cancel();
  await pending;
  assert.deepEqual(calls,[["https://pipeline.chicagoshining.com/internal/workload/snapshot","fixture-secret"],["https://render.chicagoshining.com/health",undefined]]);
});
test("missing, failed and invalid data stay unknown, never imply idle",async()=>{
  const data=await sampleActivity(env,async url=>{
    if(url.includes("pipeline."))throw Error();
    return Response.json({...render,remotionActiveRenders:-1,remotionQueuedRenders:null,admissionFence:{admissionClosed:true}});
  });
  assert.equal(data.runner,null);
  assert.equal(data.render.active,null);
  assert.equal(data.render.queued,null);
  assert.equal(data.render.free,null);
  assert.equal(data.render.closed,true);
  const calls=[];
  const offline=await sampleActivity({...env,PIPELINE_RUNNER_URL:"https://example.invalid"},async url=>{calls.push(url);return Response.error()});
  assert.deepEqual(calls,["https://render.chicagoshining.com/health"]);
  assert.equal(offline.render,null);
  assert.equal(offline.runner,null);
});

test("memory bands match renderer policy down to the byte and missing readings stay unknown",async()=>{
  const {memoryReading}=await import("../studio-web/assets/work-activity.mjs");
  const {createRequire}=await import("node:module");
  const {estimateCapacity}=createRequire(import.meta.url)("../../services/remotion-renderer/render-capacity-observer.js");
  for(const v of [null,undefined,-1,"8",NaN])assert.equal(memoryReading(v),null);
  for(const gib of [6,8,10]){
    for(const delta of [-1,0,1]){
      const freeMemory=gib*1024**3+delta;
      const sample={freeMemory,freeDisk:100*1024**3,cpuBusy:0,logicalCpu:8,sampledAt:10};
      const capacity=estimateCapacity(sample,{configuredCap:3,occupied:0,now:10});
      assert.equal(memoryReading(freeMemory).supported,capacity.available);
    }
  }
});
