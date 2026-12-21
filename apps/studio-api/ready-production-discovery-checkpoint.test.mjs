import test from "node:test";
import assert from "node:assert/strict";
import { createReadyDiscoveryCheckpointStore as store } from "./ready-production-discovery-checkpoint.mjs";
import { DISCOVERY_LANES } from "./ready-production-discovery-events.mjs";

const scope = "project:studio";
const feed = (head=1, time=1000, epoch="e1") => ({
  schema:"studio.ready-discovery-feed.1", scope, epoch, selector_version:"s1",
  coverage_complete:true, contiguous:true, lanes:DISCOVERY_LANES,
  head, observed_at_ms:time,
});
const pass = (f=feed(), startedMs=1000, completedMs=1100) => ({
  feedBefore:f, startedMs, completedMs, timeCoverageComplete:true,
  laneResults:DISCOVERY_LANES.map(lane=>({lane, complete:true, durable_enqueue_confirmed:true})),
});
function fixture() {
  const objects = new Map();
  let generation=0;
  const calls={get:0,put:0};
  const bucket={
    async get(k) {
      calls.get++;
      const o=objects.get(k);
      return o ? {httpEtag:`"${o.etag}"`,size:Buffer.byteLength(o.body),json:async()=>JSON.parse(o.body)} : null;
    },
    async put(k,body,{onlyIf}) {
      calls.put++;
      const o=objects.get(k);
      if (onlyIf.get("If-None-Match")==="*" ? !!o : onlyIf.get("If-Match")!==`"${o?.etag}"`) return null;
      const etag=String(++generation);
      objects.set(k,{body,etag});
      return {etag};
    }
  };
  return {bucket,calls,objects};
}
const decision=(s,h,f=feed(1,1150), nowMs=1200)=>s.decide(h,{scope,feed:f,timeCoverageComplete:true,nowMs});
test("first complete pass saves one scoped conditional checkpoint; unchanged head skips only discovery",async()=>{
  const {bucket,calls}=fixture(), s=store(bucket);
  const h=await s.begin(scope);
  assert.equal(decision(s,h).action,"discover");
  assert.equal((await s.acknowledge(h,pass())).saved,true);
  assert.deepEqual(calls,{get:1,put:1});
  const next=await s.begin(scope);
  assert.equal(decision(s,next).action,"skip_discovery_only");
  assert.equal(decision(s,next,feed(2)).action,"discover");
});
test("simultaneous initial creation cannot overwrite the winner",async()=>{
  const {bucket,calls}=fixture(), a=store(bucket), b=store(bucket);
  const ha=await a.begin(scope), hb=await b.begin(scope);
  assert.equal((await b.acknowledge(hb,pass(feed(2)))).saved,true);
  assert.equal((await a.acknowledge(ha,pass())).reason,"cas_conflict");
  assert.equal((await a.begin(scope)).checkpoint.acknowledged_head,2);
  assert.equal(calls.put,2);
});
test("existing object CAS blocks a stale overlapping acknowledgement",async()=>{
  const {bucket}=fixture(), a=store(bucket), b=store(bucket);
  await a.acknowledge(await a.begin(scope),pass());
  const ha=await a.begin(scope), hb=await b.begin(scope);
  await b.acknowledge(hb,pass(feed(3,1200),1200,1300));
  assert.equal((await a.acknowledge(ha,pass(feed(2,1200),1200,1400))).reason,"cas_conflict");
  assert.equal((await a.begin(scope)).checkpoint.acknowledged_head,3);
});
test("source head advancement during discovery remains unacknowledged",async()=>{
  const {bucket}=fixture(), s=store(bucket);
  const h=await s.begin(scope);
  await s.acknowledge(h,pass(feed(1)));
  assert.equal(decision(s,await s.begin(scope),feed(2,1150)).reason,"material_change");
});
test("regressed head and stale overlapping pass cannot replace a checkpoint",async()=>{
  const {bucket,calls}=fixture(), s=store(bucket);
  await s.acknowledge(await s.begin(scope),pass(feed(3)));
  assert.equal((await s.acknowledge(await s.begin(scope),pass(feed(2,1200),1200,1300))).reason,"stale_pass");
  assert.equal((await s.acknowledge(await s.begin(scope),pass(feed(4,1000),1000,1300))).reason,"stale_pass");
  assert.equal(calls.put,1);
});
test("incomplete, foreign, or reused handles cannot write",async()=>{
  const {bucket,calls}=fixture(), s=store(bucket), foreign=store(bucket);
  const h=await s.begin(scope), p=pass();
  assert.equal((await foreign.acknowledge(h,p)).reason,"missing_read");
  p.laneResults[0].complete=false;
  assert.equal((await s.acknowledge(h,p)).reason,"incomplete_pass");
  assert.equal((await s.acknowledge(h,pass())).reason,"missing_read");
  assert.equal(decision(s,h).action,"discover");
  assert.equal(calls.put,0);
});
test("scope isolation and malformed or unreadable objects fail closed",async()=>{
  const {bucket,objects,calls}=fixture(), s=store(bucket);
  await s.acknowledge(await s.begin(scope),pass());
  assert.equal((await s.begin("another")).checkpoint,null);
  assert.equal(await s.begin("../bad"),null);
  const k=[...objects.keys()][0];
  objects.set(k,{body:"{broken",etag:"2"});
  assert.equal(await s.begin(scope),null);
  assert.equal(decision(s,null).action,"discover");
  bucket.get=async()=>{throw Error("unavailable")};
  assert.equal(await s.begin(scope),null);
  assert.equal(calls.put,1);
});
test("ambiguous write never retries or allows a speculative skip",async()=>{
  const {bucket,calls}=fixture(), s=store(bucket);
  bucket.put=async()=>{calls.put++;throw Error("timeout")};
  const h=await s.begin(scope);
  assert.equal((await s.acknowledge(h,pass())).reason,"write_unknown");
  assert.equal((await s.acknowledge(h,pass())).reason,"missing_read");
  assert.equal(decision(s,h).action,"discover");
  assert.equal(calls.put,1);
});
test("new verified epoch requires ordinary discovery before it can replace older proof",async()=>{
  const {bucket}=fixture(), s=store(bucket);
  await s.acknowledge(await s.begin(scope),pass(feed(5)));
  const h=await s.begin(scope), next=feed(0,1200,"e2");
  assert.equal(decision(s,h,next).action,"discover");
  assert.equal((await s.acknowledge(h,pass(next,1200,1250))).saved,true);
  assert.equal(decision(s,await s.begin(scope),feed(0,1280,"e2"),1300).action,"skip_discovery_only");
});
