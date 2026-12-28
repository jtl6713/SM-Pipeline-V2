// #5787. The private recovery target reports a compact actual coordinator
// DO GET /health after its existing natural tick. A source invocation, owner
// receipt, or reporting timestamp must never fabricate a target heartbeat.
export const COORDINATOR_HEALTH_KEY="studio/recovery/coordinator-heartbeats-5787.v1.json";
const AGENTS=["past_due","failed","asset_ready_ideas","stuck_production"];
const FRESH_MS=600_000;
const MODES=new Set(["paused","shadow","action"]);
const STATUS=new Set(["paused","shadow","degraded"]);
const stamp=(v,upper)=>Number.isSafeInteger(v)&&v>0&&v<=upper;
export function compactCoordinatorHealth(health,capturedAt,now=Date.now()){
 if(health?.schema!==1||!stamp(capturedAt,now)||now-capturedAt>=FRESH_MS||
    !Array.isArray(health.agents)||health.agents.length!==AGENTS.length||
    new Set(health.agents.map(a=>a?.agent)).size!==AGENTS.length)return null;
 const agents=[];
 for(const agent of AGENTS){
  const a=health.agents.find(row=>row?.agent===agent);
  if(!a||!MODES.has(a.mode)||!STATUS.has(a.status)||(a.mode==="paused")!==(a.status==="paused"))return null;
  const heartbeatAt=a.lastHeartbeatAt??null,sourceObservedAt=a.observedAt??null;
  if(heartbeatAt!==null&&!stamp(heartbeatAt,capturedAt)||
     sourceObservedAt!==null&&(!stamp(sourceObservedAt,capturedAt)||heartbeatAt===null||sourceObservedAt>heartbeatAt)||
     a.status==="shadow"&&(heartbeatAt===null||sourceObservedAt===null||capturedAt-heartbeatAt>=FRESH_MS))return null;
  agents.push({agent,mode:a.mode,status:a.status,heartbeatAt,sourceObservedAt});
 }
 return {schema:1,source:"private_coordinator_do_get_health",capturedAt,agents};
}
function validate(v,now){
 if(v?.source!=="private_coordinator_do_get_health"||!stamp(v.capturedAt,now)||
    !Array.isArray(v.agents)||v.agents.length!==AGENTS.length)return null;
 const data=compactCoordinatorHealth({schema:v.schema,agents:v.agents.map(a=>({
   agent:a.agent,mode:a.mode,status:a.status,lastHeartbeatAt:a.heartbeatAt,observedAt:a.sourceObservedAt
 }))},v.capturedAt,v.capturedAt);
 return data;
}
export async function readCoordinatorHealth(bucket,now=Date.now()){
 if(!bucket?.get)return null;
 const row=await bucket.get(COORDINATOR_HEALTH_KEY);
 if(!row)return null;
 if(!row.etag||row.size!=null&&row.size>8192)throw Error("invalid_coordinator_health_object");
 const state=validate(await row.json(),now);
 if(!state)throw Error("invalid_coordinator_health_receipt");
 return {state,etag:row.etag};
}
export async function recordCoordinatorHealth(bucket,health,capturedAt,now=Date.now()){
 const next=compactCoordinatorHealth(health,capturedAt,now);
 if(!next||!bucket?.get||!bucket?.put)return "unverified";
 for(let attempt=0;attempt<2;attempt++){
  const prior=await readCoordinatorHealth(bucket,now);
  if(prior&&(prior.state.capturedAt>=next.capturedAt||
     prior.state.agents.some(a=>a.heartbeatAt!==null&&
      (next.agents.find(b=>b.agent===a.agent)?.heartbeatAt??0)<a.heartbeatAt)))return "stale";
  const write=await bucket.put(COORDINATOR_HEALTH_KEY,JSON.stringify(next),{
   onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:"*"},
   httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
  if(write)return "recorded";
 }
 return "contended";
}
export function coordinatorHeartbeatForLane(state,agent,now=Date.now()){
 const sanitized=validate(state,now),row=sanitized?.agents.find(a=>a.agent===agent);
 if(!row)return null;
 return {source:sanitized.source,capturedAt:sanitized.capturedAt,heartbeatAt:row.heartbeatAt,
  sourceObservedAt:row.sourceObservedAt,mode:row.mode,status:row.status,
  fresh:row.mode!=="paused"&&row.heartbeatAt!==null&&now-row.heartbeatAt<FRESH_MS&&now-sanitized.capturedAt<FRESH_MS,
  sourceFresh:row.status==="shadow"&&row.sourceObservedAt!==null&&now-row.sourceObservedAt<FRESH_MS};
}
