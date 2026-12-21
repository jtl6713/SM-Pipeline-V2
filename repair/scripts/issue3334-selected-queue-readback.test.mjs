import test from "node:test";
import assert from "node:assert/strict";
import bridge,{TARGETS,QUEUE_PATH,inspect} from "./issue3334-selected-queue-readback.mjs";

const numbers=[2536,2612,2714,2726,2730,2731,2732,2734,2736];
const receipt=()=>({ok:true,read_only:true,source:"worker_r2_binding",jobs:TARGETS.map(x=>({idea_id:x.id,found:false}))});
test("only nine exact targets and one R2 receipt read",async()=>{
  assert.deepEqual(TARGETS.map(x=>x.number),numbers);
  assert.equal(new Set(TARGETS.map(x=>x.id)).size,9);
  let calls=0;
  const r=await inspect(async path=>{
    calls++;
    assert.equal(path,QUEUE_PATH);
    const u=new URL(path,"https://studio.chicagoshining.com");
    assert.equal(u.pathname,"/api/admin/ready-production-diagnostic");
    assert.deepEqual(u.searchParams.get("ideas").split(","),TARGETS.map(x=>x.id));
    return receipt();
  });
  assert.equal(calls,1);
  assert.deepEqual(r.jobs.map(x=>x.number),numbers);
  assert.ok(r.jobs.every(x=>x.found===false&&x.read_error===null));
});
test("reject missing, duplicated, different or non-R2 identities",async()=>{
  for(const mutate of [
    x=>{x.jobs.pop()},
    x=>{x.jobs[1]=x.jobs[0]},
    x=>{x.jobs[0].idea_id="other"},
    x=>{x.read_only=false},
    x=>{x.source="unverified"}
  ]){
    const raw=receipt();mutate(raw);
    await assert.rejects(inspect(async()=>raw),/exact_queue_readback_unverified/);
  }
});
test("preserve found job receipt and visible per-key read failure",async()=>{
  const raw=receipt();
  Object.assign(raw.jobs[0],{found:true,status:"retry",stage:"stamp",attempts:2,production_request_id:"request123"});
  Object.assign(raw.jobs[1],{read_error:"r2_read_failed"});
  const r=await inspect(async()=>raw);
  assert.equal(r.jobs[0].production_request_id,"request123");
  assert.equal(r.jobs[0].attempts,2);
  assert.equal(r.jobs[1].read_error,"r2_read_failed");
});
test("bridge refuses non-GET and makes no service call",async()=>{
  assert.equal((await bridge.fetch(new Request("https://example.test/anything",{method:"POST"}),{})).status,404);
});
