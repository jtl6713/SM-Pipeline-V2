// Six-agent heartbeat watchdog (#5787). No database, provider, renderer or
// native execution calls. Reads only exact existing evidence at the existing
// source schedule; a reporting failure never authorizes a work replay.
import {readCoordinatorHealth,coordinatorHeartbeatForLane} from "./recovery-coordinator-health-5787.mjs";
import {readQualityFactoryActivity,summarizeQualityFactoryActivity} from "./quality-factory-activity-5787.mjs";
import {readFactoryTerminalActivity} from "./factory-approval-queue.mjs";
export const HEARTBEAT_WATCH_KEY="studio/recovery/agent-heartbeat-watchdog.v1.json";
export const HEARTBEAT_AGENT_IDS=Object.freeze(["past_due","failed","asset_ready_ideas","stuck_production","quality","factory"]);
const statuses=new Set(["healthy","missing","stale","degraded","paused","unavailable"]);
const time=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const action={
 healthy:"none",paused:"preserve_explicit_pause",
 missing:"await_next_guarded_scheduled_receipt",
 stale:"await_next_guarded_scheduled_receipt",
 degraded:"existing_dependency_and_retry_guards",
 unavailable:"reconcile_reporting_storage_or_protected_trigger"
};
function result(status,at=null){return {status,heartbeatAt:at,nextAction:action[status]};}
export function classifyPriorityHeartbeat(health,{unavailable=false}={}){
 if(unavailable)return result("unavailable");
 if(!health)return result("missing");
 if(health.mode==="paused")return result("paused",health.heartbeatAt);
 if(health.heartbeatAt===null)return result("missing");
 if(!health.fresh)return result("stale",health.heartbeatAt);
 if(health.status!=="shadow"||!health.sourceFresh)return result("degraded",health.heartbeatAt);
 return result("healthy",health.heartbeatAt);
}
export function classifyQualityHeartbeat(summary,{disabled=false,unavailable=false}={}){
 if(disabled)return result("paused",summary?.lastSettledAt??null);
 if(unavailable)return result("unavailable");
 if(!summary?.lastSettledAt)return result("missing");
 if(!summary.fresh)return result("stale",summary.lastSettledAt);
 return result(summary.status==="recent_settlement"?"healthy":"degraded",summary.lastSettledAt);
}
export function classifyFactoryHeartbeat(terminal,{unavailable=false}={}){
 if(unavailable)return result("unavailable");
 const inv=terminal?.invocation;
 if(!inv)return result("missing"); // historical terminal rows do not establish current runtime
 if(inv.status==="disabled")return result("paused",inv.settledAt);
 if(!inv.fresh)return result("stale",inv.settledAt);
 return result(inv.status==="returned"?"healthy":"degraded",inv.settledAt);
}
// Reattempt only the same immutable telemetry receipt after a transient I/O
// exception. Its existing CAS/read-back fencing makes an ambiguous PUT safe.
// Never retry validation errors, call a native adapter or rerun a QA scan.
export async function retryHeartbeatReceipt(write,onRetry=()=>{}){
 try{return await write();}
 catch(error){
  if(/^invalid_(coordinator_health|quality_activity)/.test(String(error?.message??"")))throw error;
  try{const status=await write();onRetry({status});return status;}
  catch(error){onRetry({status:"unavailable"});throw error;}
 }
}
function validLedger(s,now){
 return s?.schema===1&&Array.isArray(s.agents)&&
  (s.agents.length===HEARTBEAT_AGENT_IDS.length||
    (s.agents.length===HEARTBEAT_AGENT_IDS.length-1&&!s.agents.some(a=>a.id==="factory")))&&
  new Set(s.agents.map(a=>a.id)).size===s.agents.length&&s.agents.every(a=>
   HEARTBEAT_AGENT_IDS.includes(a.id)&&statuses.has(a.status)&&time(a.changedAt,now)&&
   (a.detectedAt===null||time(a.detectedAt,a.changedAt))&&
   (a.escalatedAt===null||time(a.escalatedAt,a.changedAt)&&a.detectedAt!==null&&a.escalatedAt>=a.detectedAt)&&
   (a.lastRecoveryAt===null||time(a.lastRecoveryAt,a.changedAt))&&
   (a.lastRecoveryHeartbeatAt===null||time(a.lastRecoveryHeartbeatAt,a.lastRecoveryAt??0))&&
   ((a.status==="healthy"||a.status==="paused")?a.detectedAt===null:a.detectedAt!==null));
}
export async function readHeartbeatWatch(bucket,now=Date.now()){
 if(!bucket?.get)return null;
 const obj=await bucket.get(HEARTBEAT_WATCH_KEY);
 if(!obj)return null;
 if(!obj.etag||obj.size!=null&&obj.size>8192)throw Error("invalid_heartbeat_watch_object");
 const state=await obj.json();
 if(!validLedger(state,now))throw Error("invalid_heartbeat_watch_state");
 return {state,etag:obj.etag};
}
export function mergeHeartbeatWatch(previous,observations,now){
 if(!time(now,now)||previous&&!validLedger(previous,now))return null;
 let changed=false;
 const agents=HEARTBEAT_AGENT_IDS.map(id=>{
  const prior=previous?.agents.find(a=>a.id===id),obs=observations[id];
  if(!obs||!statuses.has(obs.status))throw Error("invalid_heartbeat_observation");
  if(prior?.changedAt>=now)return prior;
  if(prior?.status===obs.status){
   if(prior.detectedAt!==null&&prior.escalatedAt===null&&now-prior.detectedAt>=600_000){changed=true;return {...prior,changedAt:now,escalatedAt:now};}
   return prior;
  }
  const active=obs.status!=="healthy"&&obs.status!=="paused";
  const recovered=obs.status==="healthy"&&prior?.detectedAt!=null&&time(obs.heartbeatAt,now);
  // A genuine fresh receipt proves restored visibility, not a new native
  // execution. Preserve the actual heartbeat time separately.
  changed=true;
  return {id,status:obs.status,changedAt:now,detectedAt:active?(prior?.detectedAt??now):null,escalatedAt:active?prior?.escalatedAt??null:null,
   lastRecoveryAt:recovered?now:prior?.lastRecoveryAt??null,
   lastRecoveryHeartbeatAt:recovered?obs.heartbeatAt:prior?.lastRecoveryHeartbeatAt??null};
 });
 return changed?{schema:1,agents}:null;
}
async function observed(read){
 try{return {value:await read(),unavailable:false};}
 catch{return {value:null,unavailable:true};}
}
// Called by the existing minute cron every five minutes. One shared compact
// ledger, three exact existing source receipt reads; unchanged health does not write.
// A CAS collision waits for the next scheduled pass (no polling storm).
export async function observeAgentHeartbeats(bucket,{qualityDisabled=false,now=Date.now(),readCoordinator=readCoordinatorHealth,readQuality=readQualityFactoryActivity,readWatch=readHeartbeatWatch,readFactory=readFactoryTerminalActivity}={}){
 if(!bucket?.get||!bucket?.put)return {status:"unavailable"};
 const [coordinator,quality,watch,factory]=await Promise.all([
  observed(()=>readCoordinator(bucket,now)),observed(()=>readQuality(bucket,now)),observed(()=>readWatch(bucket,now)),observed(()=>readFactory(bucket,now))
 ]);
 if(watch.unavailable)return {status:"ledger_unavailable"};
 const health=Object.fromEntries(HEARTBEAT_AGENT_IDS.slice(0,4).map(id=>[id,classifyPriorityHeartbeat(
  coordinatorHeartbeatForLane(coordinator.value?.state,id,now),coordinator)]));
 health.quality=classifyQualityHeartbeat(summarizeQualityFactoryActivity(quality.value?.state,now),{disabled:qualityDisabled,unavailable:quality.unavailable});
 health.factory=classifyFactoryHeartbeat(factory.value,{unavailable:factory.unavailable});
 const next=mergeHeartbeatWatch(watch.value?.state,health,now);
 if(!next)return {status:"unchanged"};
 const written=await bucket.put(HEARTBEAT_WATCH_KEY,JSON.stringify(next),{onlyIf:watch.value?{etagMatches:watch.value.etag}:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
 return {status:written?"recorded":"contended",...(written?{agents:next.agents.map(a=>({id:a.id,status:a.status,escalatedAt:a.escalatedAt}))}:{})};
}
export function heartbeatIncidentForLane(watch,id,health){
 const row=watch?.state?.agents.find(a=>a.id===id);
 const same=row?.status===health.status;
 return {...health,nextAction:same&&row.escalatedAt?"protected_trigger_or_dependency_inspection_required":health.nextAction,
  detectedAt:same?row.detectedAt:null,escalatedAt:same?row.escalatedAt:null,
  lastRecoveryAt:row?.lastRecoveryAt??null,lastRecoveryHeartbeatAt:row?.lastRecoveryHeartbeatAt??null};
}
