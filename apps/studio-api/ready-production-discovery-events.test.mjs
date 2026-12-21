import test from "node:test";
import assert from "node:assert/strict";
import {DISCOVERY_LANES, completeReadyDiscoveryPass, readyDiscoveryDecision, MAX_RECONCILE_MS} from "./ready-production-discovery-events.mjs";

const t=1_000_000, scope="org:ready-prod", lanes=DISCOVERY_LANES.map(lane=>({lane,complete:true,durable_enqueue_confirmed:true}));
const feed=(over={})=>({schema:"studio.ready-discovery-feed.1",scope,epoch:"e1",selector_version:"v1",
  coverage_complete:true,contiguous:true,lanes:[...DISCOVERY_LANES],head:10,observed_at_ms:t,...over});
const time={timeCoverageComplete:true};
const checkpoint=completeReadyDiscoveryPass(feed(),scope,t,t+100,lanes,time);
const decide=(over={})=>readyDiscoveryDecision({scope,feed:feed({observed_at_ms:t+150}),checkpoint,timeCoverageComplete:true,nowMs:t+200,...over});
test("verified unchanged discovery performs zero discovery calls without extending deadline",()=>{
  assert.equal(decide().action,"skip_discovery_only");
  assert.equal(checkpoint.next_reconcile_ms,t+100+MAX_RECONCILE_MS);
});
test("pre-pass observation cannot be reused after checkpoint completion",()=>{
  assert.deepEqual(decide({feed:feed()}),{action:"discover",reason:"pre_checkpoint_observation"});
});
test("material event during or after discovery is not acknowledged by prior pass",()=>{
  assert.equal(checkpoint.acknowledged_head,10);
  assert.deepEqual(decide({feed:feed({head:11})}),{action:"discover",reason:"material_change"});
});
test("missing stale incomplete gap foreign scope invalid generation and wrong lanes fall through",()=>{
  for(const f of [null,feed({observed_at_ms:t-60001}),feed({coverage_complete:false}),feed({contiguous:false}),
    feed({scope:"other"}),feed({head:-1}),feed({lanes:["ready_ideas","ready_ideas","asset_ready_drafts"]})])
    assert.equal(decide({feed:f}).action,"discover");
  assert.equal(decide({timeCoverageComplete:false}).action,"discover");
});
test("epoch selector and head changes never suppress discovery",()=>{
  for(const f of [feed({epoch:"e2"}),feed({selector_version:"v2"}),feed({head:9})])
    assert.equal(decide({feed:f}).action,"discover");
});
test("any partial lane stalled enqueue or missing lane prohibits acknowledgement",()=>{
  for(const results of [lanes.slice(0,2),lanes.map((r,i)=>i===0?{...r,complete:false}:r),
    lanes.map((r,i)=>i===0?{...r,durable_enqueue_confirmed:false}:r)])
    assert.equal(completeReadyDiscoveryPass(feed(),scope,t,t+100,results,time),null);
});
test("bounded reconciliation cannot be extended by repeated no-op or forged long deadline",()=>{
  const now=t+100+MAX_RECONCILE_MS;
  assert.equal(decide({nowMs:now,feed:feed({observed_at_ms:now})}).reason,"reconciliation_due");
  assert.equal(decide({checkpoint:{...checkpoint,next_reconcile_ms:now+1}}).action,"discover");
});
test("time dependent eligibility wakes at known deadline even with unchanged event head",()=>{
  const c=completeReadyDiscoveryPass(feed(),scope,t,t+100,lanes,{...time,nextTimeDueMs:t+300});
  assert.equal(decide({checkpoint:c,nowMs:t+299}).action,"skip_discovery_only");
  assert.equal(decide({checkpoint:c,nowMs:t+300}).reason,"reconciliation_due");
});
test("no valid checkpoint, future observation or reversed completion fails through",()=>{
  assert.equal(decide({checkpoint:null}).action,"discover");
  assert.equal(decide({feed:feed({observed_at_ms:t+201})}).action,"discover");
  assert.equal(completeReadyDiscoveryPass(feed(),scope,t,t-1,lanes,time),null);
});

test("a completed scan without verified time coverage cannot authorize skipping",()=>{
  assert.equal(completeReadyDiscoveryPass(feed(),scope,t,t+100,lanes),null);
  assert.equal(decide({checkpoint:{...checkpoint,time_coverage_complete:false}}).action,"discover");
});
test("synthetic dispatch only omits discovery, never durable job handling",()=>{
  const counts={discovery:0,ordinary:0};
  const pass=decision=>{if(decision.action==="discover") counts.discovery+=3;counts.ordinary++;};
  pass(decide()); pass(decide({feed:feed({head:11})})); pass(decide({feed:null}));
  assert.deepEqual(counts,{discovery:6,ordinary:3});
});
