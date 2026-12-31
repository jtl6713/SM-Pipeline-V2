import test from "node:test";
import assert from "node:assert/strict";
import {HEARTBEAT_AGENT_IDS,HEARTBEAT_WATCH_KEY,observeAgentHeartbeats,readHeartbeatWatch,retryHeartbeatReceipt,classifyPriorityHeartbeat,heartbeatIncidentForLane} from "./recovery-heartbeat-watchdog.mjs";
import {COORDINATOR_HEALTH_KEY,recordCoordinatorHealth,compactCoordinatorHealth} from "./recovery-coordinator-health-5787.mjs";
import {QUALITY_ACTIVITY_KEY,recordQualityFactoryActivity} from "./quality-factory-activity-5787.mjs";
import {recordFactoryRecoveryInvocation} from "./factory-approval-queue.mjs";
const factory=at=>({source:"natural_factory_cron",startedAt:at-10,settledAt:at,status:"returned",indexedJobs:0,historicalJobs:0,dispatchedProfiles:0,receiptChecks:0,terminalAttempts:0,terminalReturns:0,errors:0});
const start=Date.parse("2026-12-28T12:00:00Z");
function fakeBucket(){
 const map=new Map();let reads=0,writes=0,etag=0;
 return {map,get reads(){return reads},get writes(){return writes},
  async get(key){reads++;const v=map.get(key);return v?{etag:v.etag,size:JSON.stringify(v.state).length,json:async()=>structuredClone(v.state),text:async()=>JSON.stringify(v.state)}:null;},
  async put(key,body,opts){writes++;const old=map.get(key);if(opts?.onlyIf?.etagMatches!==undefined&&old?.etag!==opts.onlyIf.etagMatches||opts?.onlyIf?.etagDoesNotMatch==="*"&&old)return null;
   const item={etag:String(++etag),state:JSON.parse(body)};map.set(key,item);return {etag:item.etag};}};
}
const coordinator=(at,overrides={})=>({schema:1,agents:HEARTBEAT_AGENT_IDS.slice(0,4).map(agent=>({agent,mode:"action",status:"shadow",lastHeartbeatAt:at,observedAt:at-1,...overrides[agent]}))});
const quality=(at)=>({startedAt:at-10,settledAt:at,receipt:{status:"checked"},report:{status:"ok",checked_at:new Date(at-5).toISOString(),reports:[],scanned:0,incomplete_count:0,verification_required_count:0,findings:[]}});
test("detect six missing, steady health has four reads and no writes, then exact actual receipts restore all six",async()=>{
 const b=fakeBucket();
 assert.equal((await observeAgentHeartbeats(b,{now:start})).status,"recorded");
 let state=(await readHeartbeatWatch(b,start)).state;
 assert.equal(state.agents.length,6);assert.ok(state.agents.every(a=>a.status==="missing"&&a.detectedAt===start));
 const reads=b.reads,writes=b.writes;
 assert.equal((await observeAgentHeartbeats(b,{now:start+300000})).status,"unchanged");
 assert.equal(b.reads-reads,4);assert.equal(b.writes-writes,0);
 const at=start+310000;
 assert.equal(await retryHeartbeatReceipt(()=>recordCoordinatorHealth(b,coordinator(at),at,at)),"recorded");
 assert.equal(await retryHeartbeatReceipt(()=>recordQualityFactoryActivity(b,quality(at),at)),"recorded");
 assert.equal(await recordFactoryRecoveryInvocation(b,factory(at),at),"recorded");
 assert.equal((await observeAgentHeartbeats(b,{now:at+1})).status,"recorded");
 state=(await readHeartbeatWatch(b,at+1)).state;
 assert.ok(state.agents.every(a=>a.status==="healthy"&&a.detectedAt===null&&a.lastRecoveryAt===at+1&&a.lastRecoveryHeartbeatAt===at));
 assert.equal((await observeAgentHeartbeats(b,{now:at+600000})).status,"recorded");
 assert.ok((await readHeartbeatWatch(b,at+600000)).state.agents.every(a=>a.status==="stale"));
});
test("stale missing incident escalates once; no write on unchanged subsequent ticks",async()=>{
 const b=fakeBucket();await observeAgentHeartbeats(b,{now:start});
 await observeAgentHeartbeats(b,{now:start+600000});
 const watch=await readHeartbeatWatch(b,start+600000);
 const health=heartbeatIncidentForLane(watch,"failed",classifyPriorityHeartbeat(null));
 assert.equal(health.detectedAt,start);assert.equal(health.escalatedAt,start+600000);assert.equal(health.nextAction,"protected_trigger_or_dependency_inspection_required");
 const writes=b.writes;assert.equal((await observeAgentHeartbeats(b,{now:start+900000})).status,"unchanged");assert.equal(b.writes,writes);
});
test("paused, degraded and unavailable are not successful or missing",async()=>{
 const b=fakeBucket();
 const at=start;
 await recordCoordinatorHealth(b,coordinator(at,{failed:{mode:"paused",status:"paused",lastHeartbeatAt:null,observedAt:null},past_due:{status:"degraded",observedAt:null}}),at,at);
 await observeAgentHeartbeats(b,{now:at+1,qualityDisabled:true});
 let s=(await readHeartbeatWatch(b,at+1)).state;
 assert.equal(s.agents.find(a=>a.id==="failed").status,"paused");assert.equal(s.agents.find(a=>a.id==="past_due").status,"degraded");assert.equal(s.agents.find(a=>a.id==="quality").status,"paused");
 await observeAgentHeartbeats(b,{now:at+2,readCoordinator:async()=>{throw Error("storage down");},readQuality:async()=>{throw Error("storage down");},readFactory:async()=>{throw Error("storage down");}});
 s=(await readHeartbeatWatch(b,at+2)).state;assert.ok(s.agents.every(a=>a.status==="unavailable"));
});
test("bounded identical telemetry retry; ambiguous successful write is not replayed",async()=>{
 const b=fakeBucket();let attempts=0;
 const out=await retryHeartbeatReceipt(async()=>{attempts++;const result=await recordCoordinatorHealth(b,coordinator(start),start,start);if(attempts===1)throw Error("transport after commit");return result;});
 assert.equal(out,"stale");assert.equal(attempts,2);assert.equal(b.writes,1);
 let calls=0;await assert.rejects(()=>retryHeartbeatReceipt(async()=>{calls++;throw Error("invalid_coordinator_health_receipt");}));assert.equal(calls,1);
 calls=0;await assert.rejects(()=>retryHeartbeatReceipt(async()=>{calls++;throw Error("network");}));assert.equal(calls,2);
});
test("stale or failed QA sample is never manufactured into fresh successful work",async()=>{
 const b=fakeBucket();const c=quality(start);
 await recordQualityFactoryActivity(b,{...c,receipt:{status:"unavailable"}},start);
 await observeAgentHeartbeats(b,{now:start+1});
 assert.equal((await readHeartbeatWatch(b,start+1)).state.agents.find(a=>a.id==="quality").status,"degraded");
 assert.equal(b.map.get(QUALITY_ACTIVITY_KEY).state.lastScan,null);
});
test("read failure on incident ledger is fail closed, no overwrite",async()=>{
 const b=fakeBucket();const writes=b.writes;
 assert.equal((await observeAgentHeartbeats(b,{now:start,readWatch:async()=>{throw Error("corrupt");}})).status,"ledger_unavailable");
 assert.equal(b.writes,writes);
});

test("five-agent watchdog upgrades without losing existing incidents",async()=>{
 const b=fakeBucket();await observeAgentHeartbeats(b,{now:start});
 const item=b.map.get(HEARTBEAT_WATCH_KEY);
 item.state.agents=item.state.agents.filter(a=>a.id!=="factory");
 assert.equal((await observeAgentHeartbeats(b,{now:start+1000})).status,"recorded");
 const upgraded=(await readHeartbeatWatch(b,start+1000)).state;
 assert.equal(upgraded.agents.length,6);
 assert.equal(upgraded.agents.find(a=>a.id==="failed").detectedAt,start);
 assert.equal(upgraded.agents.find(a=>a.id==="factory").detectedAt,start+1000);
});
