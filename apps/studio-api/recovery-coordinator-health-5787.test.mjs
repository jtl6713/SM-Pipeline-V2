import test from "node:test";
import assert from "node:assert/strict";
import {compactCoordinatorHealth,recordCoordinatorHealth,readCoordinatorHealth,coordinatorHeartbeatForLane} from "./recovery-coordinator-health-5787.mjs";
const now=Date.parse("2026-12-27T23:00:00Z");
const agents=["past_due","failed","asset_ready_ideas","stuck_production"];
const health=(at=now)=>({schema:1,agents:agents.map(agent=>({agent,mode:"action",status:"shadow",lastHeartbeatAt:at-100,observedAt:at-200,rawCount:99,intervention:{secret:"do not retain"}}))});
class Bucket{
 row=null;serial=0;
 async get(){return this.row;}
 async put(_,body,opts){if(this.row?opts.onlyIf.etagMatches!==this.row.etag:opts.onlyIf.etagDoesNotMatch!=="*")return null;
  this.row={etag:String(++this.serial),json:async()=>JSON.parse(body)};return this.row;}
}
test("private actual health records four separately timed lanes, not source invocation timestamps or unrelated row contents",async()=>{
 const bucket=new Bucket(),h=health();
 h.agents[1].status="degraded";h.agents[1].observedAt=null;
 assert.equal(await recordCoordinatorHealth(bucket,h,now,now),"recorded");
 const state=(await readCoordinatorHealth(bucket,now)).state;
 assert.equal(state.agents.length,4);assert.equal(state.agents[0].heartbeatAt,now-100);
 assert.equal(state.agents[0].rawCount,undefined);assert.equal(state.agents[0].intervention,undefined);
 const a=coordinatorHeartbeatForLane(state,"failed",now);
 assert.equal(a.fresh,true);assert.equal(a.sourceFresh,false);assert.equal(a.status,"degraded");
 assert.equal(coordinatorHeartbeatForLane(state,"past_due",now+600_000).fresh,false);
 assert.equal(coordinatorHeartbeatForLane(state,"quality",now),null);
});
test("stale, malformed and incomplete snapshots never fabricate or overwrite a heartbeat",async()=>{
 const bucket=new Bucket(),h=health();
 assert.equal(compactCoordinatorHealth({...h,agents:h.agents.slice(1)},now,now),null);
 assert.equal(compactCoordinatorHealth(health(now+1),now+1,now),null);
 const corrupt=health();corrupt.agents[0].observedAt=now;
 assert.equal(compactCoordinatorHealth(corrupt,now,now),null);
 assert.equal(await recordCoordinatorHealth(bucket,h,now,now),"recorded");
 assert.equal(await recordCoordinatorHealth(bucket,health(now-1000),now-1000,now),"stale");
 assert.equal(await recordCoordinatorHealth(bucket,h,now,now),"stale");
 const next=health(now+1000);next.agents[0].lastHeartbeatAt=now-1000;next.agents[0].observedAt=now-2000;
 assert.equal(await recordCoordinatorHealth(bucket,next,now+1000,now+1000),"stale");
 assert.equal((await readCoordinatorHealth(bucket,now+1000)).state.capturedAt,now);
});
