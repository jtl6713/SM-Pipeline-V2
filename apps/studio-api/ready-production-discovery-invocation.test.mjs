import test from "node:test";
import assert from "node:assert/strict";
import {beginReadyDiscoveryInvocation as begin} from "./ready-production-discovery-invocation.mjs";
import { createReadyDiscoveryCheckpointStore as store } from "./ready-production-discovery-checkpoint.mjs";
import { DISCOVERY_LANES } from "./ready-production-discovery-events.mjs";
const scope="project:studio";
const lanes=DISCOVERY_LANES.map(lane=>({lane,complete:true,durable_enqueue_confirmed:true}));
const feed=(head, observed_at_ms)=>({schema:"studio.ready-discovery-feed.1",scope,epoch:"e1",selector_version:"s1",
  coverage_complete:true,contiguous:true,lanes:DISCOVERY_LANES,head,observed_at_ms});
function fixture() {
  let timestamp=1000, body=null, etag=0, head=1;
  const calls={get:0,put:0,observe:0};
  const bucket={
    async get(){calls.get++;return body===null?null:{httpEtag:`"${etag}"`,size:Buffer.byteLength(body),json:async()=>JSON.parse(body)};},
    async put(k,value,{onlyIf}) {
      calls.put++;
      if(body===null?onlyIf.get("If-None-Match")!=="*":onlyIf.get("If-Match")!==`"${etag}"`)return null;
      body=value;etag++;return {etag};
    },
  };
  const now=()=>timestamp;
  const observeFeed=async s=>{assert.equal(s,scope);calls.observe++;return feed(head,timestamp);};
  const options={store:store(bucket),scope,observeFeed,now,timeCoverageComplete:true};
  return {calls, options, tick:n=>timestamp+=n, setHead:n=>head=n, now};
}
test("unchanged fresh observation skips only discovery; event after pass cannot be swallowed",async()=>{
  const f=fixture(), a=await begin(f.options);
  assert.equal(a.decision.action,"discover");
  f.tick(100);
  assert.equal((await a.complete({laneResults:lanes})).saved,true);
  f.tick(100);
  const b=await begin(f.options);
  assert.equal(b.decision.action,"skip_discovery_only");
  assert.equal((await b.complete({laneResults:lanes})).saved,false);
  f.setHead(2);f.tick(100);
  const c=await begin(f.options);
  assert.equal(c.decision.reason,"material_change");
  assert.deepEqual(f.calls,{get:3,put:1,observe:3});
});
test("cached or future receipt is not re-stamped and cannot skip or acknowledge",async()=>{
  const f=fixture(), a=await begin(f.options);
  f.tick(100);await a.complete({laneResults:lanes});f.tick(100);
  for (const timestamp of [1000,1199,1201]) {
    const b=await begin({...f.options,observeFeed:async()=>feed(1,timestamp)});
    assert.equal(b.decision.reason,"feed_not_fresh_for_invocation");
    assert.equal((await b.complete({laneResults:lanes})).saved,false);
  }
  assert.equal(f.calls.put,1);
});
test("read failure checkpoint failure and incomplete lane never create suppression proof",async()=>{
  const f=fixture();
  const broken=await begin({...f.options,observeFeed:async()=>{throw Error("timeout")}});
  assert.equal(broken.decision.action,"discover");
  assert.equal((await broken.complete({laneResults:lanes})).saved,false);
  const unavailable=await begin({...f.options,store:{begin:async()=>null}});
  assert.equal(unavailable.decision.action,"discover");
  const incomplete=await begin(f.options);
  assert.equal((await incomplete.complete({laneResults:lanes.slice(0,2)})).saved,false);
  assert.equal((await incomplete.complete({laneResults:lanes})).saved,false);
  assert.equal(f.calls.put,0);
});
test("during-pass change is not acknowledged; missing time coverage is never promoted",async()=>{
  const f=fixture(), a=await begin(f.options);
  f.setHead(2);f.tick(100);assert.equal((await a.complete({laneResults:lanes})).saved,true);
  const b=await begin(f.options);
  assert.equal(b.decision.reason,"material_change");
  const c=await begin({...f.options,timeCoverageComplete:false});
  assert.equal(c.decision.reason,"unverified_coverage");
  assert.equal((await c.complete({laneResults:lanes})).saved,false);
  assert.equal(f.calls.put,1);
});