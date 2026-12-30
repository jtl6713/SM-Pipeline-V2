import {sanitizeHistoricalPastDueHandoff} from './recovery-past-due-handoff.mjs';
import {failedLegacyTransferReady} from './recovery-priority-failed-contract.mjs';
import {sanitizeFailedPhotoRouteReceipt} from './recovery-failed-photo-route.mjs';
import {priorityReadinessScope} from './recovery-prevention.mjs';
import {sanitizeProductionAgentEvaluation} from './recovery-priority-production-contract.mjs';
import {IDEAS_CANCEL_EVENT,IDEAS_CANCEL_SLOT,IDEAS_CANCEL_STARTED,POST_INCIDENT_IDEA_BATCH_MAX} from './recovery-ideas-incident-4874.mjs';
// #4874: private control-plane ownership for two existing recovery admissions.
// R2 conditional writes fence invocations. Supabase domain state and existing
// per-Idea revision CAS / Runner native family claim remain authoritative.
// No expiry takeover: an ambiguous invocation requires reconciliation.
export const PRIORITY_LANES=Object.freeze(['asset_ready_ideas','stuck_production','past_due','failed']);
export const PRIORITY_OWNERS=Object.freeze({
 past_due:Object.freeze({epoch:2,owner:'agent'}),
 failed:Object.freeze({epoch:2,owner:'agent'}),
 asset_ready_ideas:Object.freeze({epoch:2,owner:'agent'}),
 stuck_production:Object.freeze({epoch:2,owner:'agent'}),
});
const PREFIX='studio/state/recovery-4874/priority-admission-v1/';
const key=lane=>PREFIX+lane+'.json';
const owners=['legacy','agent'];
const validPolicy=p=>Number.isSafeInteger(p?.epoch)&&p.epoch>=1&&owners.includes(p.owner);
const validState=s=>s?.schema===1&&validPolicy(s)&&Number.isSafeInteger(s.lastSlot)&&s.lastSlot>=-1
 &&(s.inFlight===null||(typeof s.inFlight?.token==='string'&&s.inFlight.token.length>0
 &&s.inFlight.owner===s.owner&&s.inFlight.epoch===s.epoch&&s.inFlight.slot===s.lastSlot&&Number.isSafeInteger(s.inFlight.startedAt)))
 &&(s.lastReceipt===null||(Number.isSafeInteger(s.lastReceipt?.slot)&&s.lastReceipt.slot<=s.lastSlot
 &&Number.isSafeInteger(s.lastReceipt.at)&&['returned','blocked_before_execution'].includes(s.lastReceipt.outcome)));
// Cloudflare scheduled event 01MA390B5Q000000000000009K terminated
// exceededMemory. Its domain effects are unknown. Preserve the *entire*
// original record and fence its original scope indefinitely. No timeout,
// synthetic completion, callback retry, ownership transfer or second key.
const interruptedProduction = s=>s?.schema===1&&s.owner==='legacy'&&s.epoch===1&&
 s.lastSlot===29959231&&s.inFlight?.startedAt===1797553911578&&
 s.lastReceipt?.slot===29959226&&s.lastReceipt.owner==='legacy'&&s.lastReceipt.epoch===1&&
 s.lastReceipt.outcome==='returned'&&s.lastReceipt.native?.status==='adapter_returned'&&
 !Object.hasOwn(s,'quarantine')&&validState(s);
const incidentEvent='01MA390B5Q000000000000009K';
const interruptedIdeas=s=>s?.schema===1&&s.owner==='agent'&&s.epoch===2&&
 s.lastSlot===IDEAS_CANCEL_SLOT&&s.inFlight?.startedAt===IDEAS_CANCEL_STARTED&&
 s.lastReceipt?.slot===29964875&&s.lastReceipt.owner==='agent'&&s.lastReceipt.epoch===2&&
 s.lastReceipt.outcome==='returned'&&!Object.hasOwn(s,'quarantine')&&validState(s);
const validRestrictedIdeas=(state,lane)=>lane==='asset_ready_ideas'&&state?.schema===2&&
 state.owner==='agent'&&state.epoch===2&&state.quarantine?.event===IDEAS_CANCEL_EVENT&&
 interruptedIdeas(state.quarantine.original)&&state.lastSlot>IDEAS_CANCEL_SLOT&&validState({...state,schema:1});
const validRestrictedState=(state,lane)=>lane==='stuck_production'&&state?.schema===2&&
 ((state.owner==='legacy'&&state.epoch===1)||(state.owner==='agent'&&state.epoch===2))&&state.quarantine?.event===incidentEvent&&
 interruptedProduction(state.quarantine.original)&&state.lastSlot>29959231&&
 validState({...state,schema:1});
export function postIncidentProductionRequest(row){
 // Only the server-created timestamp returned by the guarded RPC. No
 // operator-editable date, receipt, missing field or age-based fallback.
 const date=row?.created_at;
 return typeof date==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$/.test(date)&&
  Date.parse(date)>=Date.parse('2026-12-18T00:33:00Z');
}
// Only a settled restricted legacy cycle can hand off. The original claim
// remains archived and the same exclusion applies after every future read.
function eligibleRestrictedOwner(state,actor,slot,policy,guarded){
 if(!guarded||actor!=='agent'||slot%5!==0||policy.owner!=='agent'||policy.epoch!==2)return false;
 if(state.owner==='agent')return state.epoch===2;
 const r=state.lastReceipt;
 return !state.inFlight&&r?.slot===state.lastSlot&&slot>r.slot&&slot-r.slot<=5&&
   r.slot%5===1&&r.owner==='legacy'&&r.epoch===1&&r.outcome==='returned'&&
   r.native?.status==='adapter_returned'&&r.at>=r.slot*60000&&r.at<slot*60000;
}
function guardedIdeasCaller(lane,actor,slot,policy,guarded){
 return guarded===true&&lane==='asset_ready_ideas'&&actor==='agent'&&slot%5===0&&policy.owner==='agent'&&policy.epoch===2;
}
function eligibleRestrictedLane(state,lane,actor,slot,policy,guardedProduction,guardedIdeas){
 return lane==='asset_ready_ideas'?validRestrictedIdeas(state,lane)&&guardedIdeasCaller(lane,actor,slot,policy,guardedIdeas):
  lane==='stuck_production'&&eligibleRestrictedOwner(state,actor,slot,policy,guardedProduction);
}
async function read(bucket,lane){
 const object=await bucket.get(key(lane));
 if(!object)return {state:null,etag:null};
 const state=await object.json();
 if(!object.etag||(!validState(state)&&!validRestrictedState(state,lane)&&!validRestrictedIdeas(state,lane)))throw Error('priority_ownership_state_invalid');
 return {state,etag:object.etag};
}
async function write(bucket,lane,state,etag){
 return Boolean(await bucket.put(key(lane),JSON.stringify(state),{
  onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'},
  httpMetadata:{contentType:'application/json',cacheControl:'private,no-store'}
 }));
}
const status=(s,extra={})=>({status:s,...extra});
// Distinguish a completed gate invocation from actual native admission. A
// busy/unavailable native lease and a zero-work scan are never recovery proof.
export function nativePriorityReceipt(lane,actor,result,now=Date.now()){
 const safe=['busy','unavailable','scope_or_health_unverified'];
 if(safe.includes(result?.status))return {status:result.status};
 if(lane==='past_due'&&actor==='legacy'&&result?.status==='legacy_checked')
   return {status:'legacy_checked',eligible:result.eligible,committed:result.committed};
 if(lane==='past_due'){
   const native=result?.status==='readiness_repaired'&&/^rec[A-Za-z0-9]{14}$/.test(result.id)
     ?{status:'readiness_repaired',id:result.id}:{status:'no_verified_repair'};
   const historical=actor==='agent'?sanitizeHistoricalPastDueHandoff(result?.historical,now):null;
   return historical?{...native,historical}:native;
 }
 if(lane==='failed')return sanitizeFailedPhotoRouteReceipt(result);
 if(lane==='stuck_production')return actor==='agent'?sanitizeProductionAgentEvaluation(result):{status:result?.status==='adapter_returned'?'adapter_returned':'unverified'};
 const counters=actor==='agent'?(result?.status==='returned'?result.result:null):result;
 if(actor==='agent'&&safe.includes(counters?.status))return {status:counters.status};
 if(!counters||!['examined','queued','errors'].every(k=>Number.isSafeInteger(counters[k])&&counters[k]>=0)||
    counters.examined>(actor==='agent'?POST_INCIDENT_IDEA_BATCH_MAX:500)||counters.queued>(actor==='agent'?POST_INCIDENT_IDEA_BATCH_MAX:3)||counters.queued+counters.errors>counters.examined)return {status:'unverified'};
 return {status:'returned',examined:counters.examined,queued:counters.queued,errors:counters.errors};
}
const minute=t=>Math.floor(t/60000);
const fresh=(scheduledAt,now)=>Number.isSafeInteger(scheduledAt)&&scheduledAt>0&&scheduledAt<=now&&now-scheduledAt<60000;
// The native adapter already returned. A later natural slot may only settle
// its immutable receipt, never call the domain operation again. An unknown
// native outcome remains fenced under the existing lane-specific rules.
function exactReturnedSettlement(state){
 const pending=state?.pendingSettlement,claim=state?.inFlight,r=pending?.receipt;
 return pending?.schema===1&&state.owner==='agent'&&state.epoch===2&&claim&&
  pending.token===claim.token&&pending.startedAt===claim.startedAt&&
  r?.owner===state.owner&&r.epoch===state.epoch&&r.slot===claim.slot&&r.slot===state.lastSlot&&
  Number.isSafeInteger(r.at)&&r.at>=claim.startedAt&&
  ['returned','blocked_before_execution'].includes(r.outcome)&&typeof r.native?.status==='string' ? pending : null;
}
const settledSlot=state=>Math.max(state.lastSlot,Number.isSafeInteger(state.settlementReconciledSlot)?state.settlementReconciledSlot:-1);
function closedReturnedSettlement(state,pending,slot){
 const {pendingSettlement,...rest}=state;
 return {...rest,inFlight:null,lastReceipt:pending.receipt,settlementReconciledSlot:slot};
}
export async function reconcileReturnedPrioritySettlement(bucket,lane,actor,scheduledAt,{
 policy=PRIORITY_OWNERS[lane],now=Date.now,guardedProduction=false,guardedIdeas=false,guardedFailed=false
}={}){
 if(!PRIORITY_LANES.includes(lane)||actor!=='agent'||!validPolicy(policy)||policy.owner!==actor||policy.epoch!==2||
    !bucket?.get||!bucket?.put||!fresh(scheduledAt,now()))return status('unavailable');
 const slot=minute(scheduledAt);
 if(lane==='failed'&&(!guardedFailed||slot%5!==0))return status('unavailable');
 try{
  const {state,etag}=await read(bucket,lane);
  const pending=exactReturnedSettlement(state);
  if(!pending||pending.receipt.at>now()||slot<=settledSlot(state)||
     (state.schema===2&&!eligibleRestrictedLane(state,lane,actor,slot,policy,guardedProduction,guardedIdeas)))
    return status('unsettled',{owner:state?.owner,epoch:state?.epoch});
  if(!await write(bucket,lane,closedReturnedSettlement(state,pending,slot),etag))return status('contended');
  return status('settlement_reconciled',{owner:actor,epoch:state.epoch,originalSlot:pending.receipt.slot});
 }catch{return status('settlement_unconfirmed');}
}
export async function readPriorityOwnership(bucket,lane){
 if(!PRIORITY_LANES.includes(lane)||!bucket?.get)return null;
 try{
  const {state}=await read(bucket,lane);
  return state?{...(state.schema===2?{quarantinedSlot:state.quarantine.original.lastSlot}:{}),owner:state.owner,epoch:state.epoch,inFlight:state.inFlight!==null,startedAt:state.inFlight?.startedAt??null,
   lastSlot:state.lastSlot,lastReceipt:state.lastReceipt,desired:PRIORITY_OWNERS[lane],
   ...(exactReturnedSettlement(state)?{settlementRecoveryAvailable:true}:{}),
   ...(Number.isSafeInteger(state.settlementReconciledSlot)?{settlementReconciledSlot:state.settlementReconciledSlot}:{}),
   ...(Number.isSafeInteger(state.deadClaim?.slot)&&Number.isSafeInteger(state.deadClaim?.startedAt)&&Number.isSafeInteger(state.deadClaim?.releasedAt)?{deadClaim:{slot:state.deadClaim.slot,startedAt:state.deadClaim.startedAt,releasedAt:state.deadClaim.releasedAt}}:{})}:null;
 }catch{return null;}
}
// The native photo watcher otherwise starts on every minute, contending
// with the dedicated Ideas request at its only natural five-minute window.
// Reserve the existing five-minute slot plus a bounded 45-second lead-in.
// #4972 observed a native lease acquired at :44:51 and released only
// after :45:17. A late prior-minute invocation can otherwise cross the
// reserved boundary despite its scheduled minute being ordinary.
// Preserve early prior-minute capacity, incident, rollback, unguarded
// and uninitialized behavior. This is not a lease expiry or takeover.
// A failed read is never permission to override either durable lease.
const IDEAS_WATCH_LEAD_MS=45000;
function inIdeasWatchReservation(scheduledAt,now){
 const interval=5*60000,offset=now%interval;
 return (fresh(scheduledAt,now)&&minute(scheduledAt)%5===0)||offset<60000||offset>=interval-IDEAS_WATCH_LEAD_MS;
}
export async function reserveIdeasAgentWatchSlot(bucket,{cron,scheduledAt,guarded,outageActive,routingEnabled,now=Date.now()}={}){
 if(cron!=='* * * * *'||guarded!==true||outageActive!==false||routingEnabled!==true||
    !Number.isSafeInteger(scheduledAt)||scheduledAt<=0||!Number.isSafeInteger(now)||scheduledAt>now||
    !inIdeasWatchReservation(scheduledAt,now))return false;
 const row=await readPriorityOwnership(bucket,'asset_ready_ideas');
 return row?.owner==='agent'&&row.epoch===2&&row.desired?.owner==='agent'&&row.desired?.epoch===2;
}
// Once a verified dedicated owner exists, an ordinary watch can start in
// an unreserved slot but can never start another scan/read/write after the
// next lead-in boundary. The caller rechecks this fixed deadline at every
// existing healthy boundary; it never interrupts a claimed write or clears
// another lease. Earlier watches do not become eligible again after crossing
// the boundary. Preserve all non-agent/incident/unknown-owner paths.
export async function openIdeasAgentWatchWindow(bucket,{cron,scheduledAt,guarded,outageActive,routingEnabled,now=Date.now()}={}){
 const ordinary={reserved:false,deadlineAt:null};
 if(cron!=='* * * * *'||guarded!==true||outageActive!==false||routingEnabled!==true||
    !Number.isSafeInteger(scheduledAt)||scheduledAt<=0||!Number.isSafeInteger(now)||scheduledAt>now)return ordinary;
 const row=await readPriorityOwnership(bucket,'asset_ready_ideas');
 if(row?.owner!=='agent'||row.epoch!==2||row.desired?.owner!=='agent'||row.desired?.epoch!==2)return ordinary;
 if(inIdeasWatchReservation(scheduledAt,now))return {reserved:true,deadlineAt:now};
 const interval=5*60000;
 return {reserved:false,deadlineAt:Math.floor(now/interval)*interval+interval-IDEAS_WATCH_LEAD_MS};
}
// A busy native arbitration result proves no callback was started. The
// dedicated Ideas invocation may recheck only that pre-execution result,
// inside the already-claimed priority slot and its original freshness window.
// Never retry a returned, unavailable, unconfirmed or thrown native action.
export async function runIdeasNativeBusyRetry(scheduledAt,acquire,{
 now=Date.now,healthy=()=>true,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
}={}){
 let last={status:'unavailable'};
 for(let attempt=0;attempt<3;attempt++){
  if(!healthy()||!fresh(scheduledAt,now()))return last;
  last=await acquire();
  if(last?.status!=='busy'||attempt===2||now()+5000>=scheduledAt+60000)return last;
  await wait(5000);
 }
 return last;
}
// #4874 Dec 28: one killed or failed run left its claim open for good, so the
// Ideas and Past Due agents refused every later tick (Ideas stopped for hours).
// Cloudflare ends an invocation within 15 minutes, so a claim this old has no
// running owner. Both lanes save through exact-revision checks and call no
// provider, so a late or repeated look cannot act twice. This only closes the
// claim and records it; work resumes on a later natural tick. Production and
// Failed keep their stricter rule.
export const DEAD_CLAIM_MS=30*60*1000;
const DEAD_CLAIM_LANES=['asset_ready_ideas','past_due'];
export async function releaseDeadPriorityClaim(bucket,lane,scheduledAt,{policy=PRIORITY_OWNERS[lane],now=Date.now}={}){
 if(!DEAD_CLAIM_LANES.includes(lane)||!bucket?.get||!bucket?.put||policy?.owner!=='agent'||!fresh(scheduledAt,now()))return false;
 try{
  const {state,etag}=await read(bucket,lane),claim=state?.inFlight,at=now();
  if(!claim||state.pendingSettlement||state.owner!==policy.owner||state.epoch!==policy.epoch||!(at-claim.startedAt>=DEAD_CLAIM_MS))return false;
  return await write(bucket,lane,{...state,lastSlot:Math.max(state.lastSlot,minute(scheduledAt)),inFlight:null,
   deadClaim:{slot:claim.slot,startedAt:claim.startedAt,releasedAt:at}},etag);
 }catch{return false;}
}
/** Read-only control-plane denial before spending canonical authorization reads.
 * A positive result only denies this invocation; it never authorizes native
 * work or transfers ownership. A changed/settled record is evaluated on the
 * next natural slot. The admitted path still rereads and CASes after auth.
 * No expiry, no cached authorization, no domain-state no-op claim. */
export async function preflightPriorityAdmissionDenial(bucket,lane,actor,scheduledAt,{
 policy=PRIORITY_OWNERS[lane],now=Date.now,guardedProduction=false,guardedIdeas=false,guardedFailed=false
}={}){
 if(!PRIORITY_LANES.includes(lane)||!owners.includes(actor)||!validPolicy(policy)||!bucket?.get||
    !fresh(scheduledAt,now()))return status('unavailable');
 const slot=minute(scheduledAt);
 if(lane==='failed'&&(actor==='agent'?(!guardedFailed||slot%5!==0):slot%5!==4))return status('unavailable');
 try{
  const {state}=await read(bucket,lane);
  if(state?.schema===2&&actor!=='legacy'&&!eligibleRestrictedLane(state,lane,actor,slot,policy,guardedProduction,guardedIdeas))return status('draining',{owner:state.owner,epoch:state.epoch});
  if(!state)return actor==='legacy'&&policy.epoch===1&&policy.owner==='legacy'?null:status('ownership_uninitialized');
  if(policy.epoch<state.epoch)return status('stale_release');
  if(policy.epoch===state.epoch&&policy.owner!==state.owner)return status('policy_conflict');
  if(lane==='failed'&&actor==='agent'&&policy.epoch>state.epoch&&(!guardedFailed||!failedLegacyTransferReady({...state,inFlight:state.inFlight!==null},scheduledAt)))return status('draining',{owner:state.owner,epoch:state.epoch});
  if(policy.epoch>state.epoch){
   if(policy.epoch!==state.epoch+1||policy.owner===state.owner)return status('transition_invalid');
   if(policy.owner==='agent'&&actor==='legacy'){ /* old owner still eligible */ }
   else {
    if(actor!==policy.owner)return status('not_owner',{owner:state.owner,epoch:state.epoch});
    if(state.inFlight)return status('draining',{owner:state.owner,epoch:state.epoch});
    return null; // fresh authorization and live CAS are still mandatory
   }
  }
  if(state.owner!==actor)return status('not_owner',{owner:state.owner,epoch:state.epoch});
  if(guardedIdeasCaller(lane,actor,slot,policy,guardedIdeas)&&interruptedIdeas(state)&&slot>state.lastSlot)return null;
  if(state.inFlight)return status(exactReturnedSettlement(state)&&slot>settledSlot(state)?'settlement_recovery_available':'unsettled',{owner:state.owner,epoch:state.epoch});
  if(slot<=settledSlot(state))return status('duplicate_or_stale_slot');
  return null;
 }catch{return status('claim_unavailable');}
}
export async function runPriorityAdmission(bucket,lane,actor,scheduledAt,execute,{
 guardedProduction=false,guardedIdeas=false,guardedFailed=false,policy=PRIORITY_OWNERS[lane],now=Date.now,uuid=()=>crypto.randomUUID(),healthy=()=>true
}={}){
 if(!PRIORITY_LANES.includes(lane)||!owners.includes(actor)||!validPolicy(policy)||!bucket?.get||!bucket?.put
 ||typeof execute!=='function'||!fresh(scheduledAt,now())||!healthy())return status('unavailable');
 const slot=minute(scheduledAt);
 if(lane==='failed'&&(actor==='agent'?(!guardedFailed||slot%5!==0):slot%5!==4))return status('unavailable');
 let claim;
 try{
  let {state,etag}=await read(bucket,lane);
  const restrictedCaller=guardedProduction===true&&lane==='stuck_production'&&actor==='legacy'&&
    policy.owner==='agent'&&policy.epoch===2&&slot%5===1;
  if(state?.schema===2&&!restrictedCaller&&!eligibleRestrictedLane(state,lane,actor,slot,policy,guardedProduction,guardedIdeas))return status('draining',{owner:state.owner,epoch:state.epoch});
  if(guardedIdeasCaller(lane,actor,slot,policy,guardedIdeas)&&interruptedIdeas(state)&&slot>state.lastSlot&&healthy()){
    // Same epoch, exact original canceled invocation preserved; no callback
    // on the quarantine tick. Older releases reject this schema.
    const restricted={schema:2,owner:'agent',epoch:2,lastSlot:slot,
      quarantine:{event:IDEAS_CANCEL_EVENT,original:state},lastReceipt:null,inFlight:null};
    if(!await write(bucket,lane,restricted,etag))return status('contended');
    return status('interrupted_scope_quarantined');
  }
  if(restrictedCaller&&interruptedProduction(state)&&slot>state.lastSlot&&healthy()){
    // Schema 2 makes prior deployments fail closed. Never execute on the
    // rollover tick. A fresh tick must read back the exact archived fence.
    const restricted={schema:2,owner:state.owner,epoch:state.epoch,lastSlot:slot,
      quarantine:{event:incidentEvent,original:state},lastReceipt:null,inFlight:null};
    if(!await write(bucket,lane,restricted,etag))return status('contended');
    return status('interrupted_scope_quarantined');
  }
  // Only legacy may establish the initial control record. Never recreate a
  // missing record after ownership activation or an uncertain cutover.
  if(!state){
   if(actor!=='legacy'||policy.epoch!==1||policy.owner!=='legacy')return status('ownership_uninitialized');
   state={schema:1,epoch:1,owner:'legacy',lastSlot:-1,inFlight:null,lastReceipt:null};
  }else{
   if(policy.epoch<state.epoch)return status('stale_release');
   if(policy.epoch===state.epoch&&policy.owner!==state.owner)return status('policy_conflict');
   if(lane==='failed'&&actor==='agent'&&policy.epoch>state.epoch&&(!guardedFailed||!failedLegacyTransferReady({...state,inFlight:state.inFlight!==null},scheduledAt)))return status('draining',{owner:state.owner,epoch:state.epoch});
  if(policy.epoch>state.epoch){
    if(policy.epoch!==state.epoch+1||policy.owner===state.owner)return status('transition_invalid');
    // Forward cutover is initiated only by the fresh, scoped new owner.
    // Until that natural request arrives, the old owner may continue safely
    // using its existing epoch. Rollback never grants new work to the old agent.
    if(policy.owner==='agent'&&actor==='legacy'){ /* continue at committed epoch */ }
    else {
     if(actor!==policy.owner)return status('not_owner',{owner:state.owner,epoch:state.epoch});
     if(state.inFlight)return status('draining',{owner:state.owner,epoch:state.epoch});
     const next={...state,epoch:policy.epoch,owner:policy.owner,lastSlot:Math.max(state.lastSlot,slot)};
    if(!await write(bucket,lane,next,etag))return status('contended');
    // Do not begin an operation in the same invocation that transferred
    // ownership. A later natural invocation must reread the committed epoch.
     return status('ownership_transferred',{owner:next.owner,epoch:next.epoch});
    }
   }
  }
  if(state.owner!==actor)return status('not_owner',{owner:state.owner,epoch:state.epoch});
  if(state.inFlight){
   if(exactReturnedSettlement(state)&&slot>settledSlot(state))return reconcileReturnedPrioritySettlement(bucket,lane,actor,scheduledAt,{policy,now,guardedProduction,guardedIdeas,guardedFailed});
   return status('unsettled',{owner:state.owner,epoch:state.epoch});
  }
  if(slot<=settledSlot(state))return status('duplicate_or_stale_slot');
  const token=uuid();
  if(typeof token!=='string'||!token)return status('unavailable');
  claim={...state,lastSlot:slot,inFlight:{token,owner:actor,epoch:state.epoch,slot,startedAt:now()}};
  if(!await write(bucket,lane,claim,etag))return status('contended');
  const confirmed=await read(bucket,lane);
  if(confirmed.state?.inFlight?.token!==token||confirmed.state.epoch!==claim.epoch||confirmed.state.owner!==actor)
   return status('claim_unverified');
 }catch{return status('claim_unavailable');}
 let outcome='blocked_before_execution',result=null;
 try{
  if(healthy()&&fresh(scheduledAt,now())){
   // Only the existing operation-specific adapter performs domain mutations.
   // A returned invocation isn't a Factory arrival or recovery success.
   result=claim.schema===2?await execute({postIncidentOnly:true}):await execute();
   outcome='returned';
  }
 }catch{
  // An unknown callback outcome MUST NOT release the admission owner or
  // allow replay. Readback/operator reconciliation precedes any resumption.
  return status('execution_unconfirmed',{owner:actor,epoch:claim.epoch});
 }
 // The native callback has returned (or was never invoked). Retrying
 // ONLY its immutable control-plane settlement cannot replay native work.
 // A lost transport response may mean the CAS committed; read back the
 // exact receipt before considering a second write. Never steal a claim,
 // override a negative CAS, settle another invocation, or use age as proof.
 let receipt;
 try{
  receipt={slot,at:now(),outcome,owner:actor,epoch:claim.epoch,native:outcome==='returned'?nativePriorityReceipt(lane,actor,result,now()):{status:'not_executed'}};
 }catch{return status('settlement_unconfirmed');}
 const completed=()=>status(outcome,{owner:actor,epoch:claim.epoch,result});
 // Journal the exact positive return before trying to release an active agent.
 // Retain the old unconfirmed fence if the receipt cannot be made durable.
 const journal=actor==='agent'&&claim.epoch===2;
 const pending={schema:1,token:claim.inFlight.token,startedAt:claim.inFlight.startedAt,receipt};
 if(journal){
  let durable=false;
  for(let attempt=0;attempt<2;attempt++)try{
   const current=await read(bucket,lane),s=current.state;
   if(s?.owner!==actor||s.epoch!==claim.epoch||s.lastSlot!==slot||
      s.inFlight?.token!==pending.token||s.inFlight.startedAt!==pending.startedAt)return status('settlement_unconfirmed');
   if(s.pendingSettlement){
    if(JSON.stringify(s.pendingSettlement)!==JSON.stringify(pending))return status('settlement_unconfirmed');
    durable=true;break;
   }
   if(!await write(bucket,lane,{...s,pendingSettlement:pending},current.etag))return status('settlement_unconfirmed');
   durable=true;break;
  }catch{/* recover only the exact journal after an uncertain transport result */}
  if(!durable)return status('settlement_unconfirmed');
 }
 for(let attempt=0;attempt<2;attempt++){
  try{
   const current=await read(bucket,lane),s=current.state;
   if(s?.owner!==actor||s.epoch!==claim.epoch||s.lastSlot!==slot)return status('settlement_unconfirmed');
   if(s.inFlight===null){
    // Only the exact immutable receipt from this invocation is evidence.
    return JSON.stringify(s.lastReceipt)===JSON.stringify(receipt)?completed():status('settlement_unconfirmed');
   }
   if(s.inFlight.token!==claim.inFlight.token||s.inFlight.startedAt!==claim.inFlight.startedAt)
    return status('settlement_unconfirmed');
   if(journal&&JSON.stringify(exactReturnedSettlement(s))!==JSON.stringify(pending))return status('settlement_unconfirmed');
   const {pendingSettlement,...rest}=s;
   if(!await write(bucket,lane,{...rest,inFlight:null,lastReceipt:receipt},current.etag))return status('settlement_unconfirmed');
   return completed();
  }catch{/* bounded reread; the callback is never invoked here */}
 }
 return status('settlement_unconfirmed');
}

// A quiet queue must not prevent the legacy owner from establishing its
// initial fence. This cache only suppresses redundant bootstrap work. Real
// admissions always reread R2 and verify the conditional claim.
const initializedReadiness=new WeakSet();
async function establishLegacyReadiness(bucket,scheduledAt,receipt,healthy,now,policy=PRIORITY_OWNERS.past_due){
 if(policy.owner!=='legacy'||policy.epoch!==1||!bucket?.get||!bucket?.put||
    initializedReadiness.has(bucket)||!fresh(scheduledAt,now())||minute(scheduledAt)%5!==0||
    receipt.publication_authorized!==false||receipt.provider_writes!==0||receipt.output_writes!==0||
    receipt.scanned!==receipt.items.length||receipt.scanned>600||
    !fresh(Date.parse(receipt.checked_at),now())||Date.parse(receipt.checked_at)<scheduledAt||!healthy())return;
 try{
   const {state}=await read(bucket,'past_due');
   if(state){initializedReadiness.add(bucket);return;}
   if(!healthy()||!fresh(scheduledAt,now()))return;
   const initial={schema:1,epoch:1,owner:'legacy',lastSlot:-1,inFlight:null,lastReceipt:null};
   if(await write(bucket,'past_due',initial,null))initializedReadiness.add(bucket);
 }catch{
   // No overlapping repair here. Never synthesize a successful receipt,
   // change a competing owner or suppress unrelated native maintenance.
   console.warn('4874 predue ownership bootstrap unavailable');
 }
}

// Only the fixed first-readiness scope overlaps this canary.
// Keep the existing lease, one native call, one budget and one cursor. Never
// replay a callback whose outcome or durable settlement is ambiguous.
export async function runLegacyReadiness(bucket,scheduledAt,readiness,healthy,execute,options={}) {
 const items=readiness?.items;
 if(readiness?.status!=='structural_scan_only'||!Array.isArray(items))return execute(readiness);
 const at=Date.parse(readiness.checked_at);
 const overlap=new Set(items.filter(item=>priorityReadinessScope(item)&&item.window==='2h'&&
   item.reasons?.length===1&&item.reasons[0]==='ready_to_schedule_unarmed'&&
   (!Number.isFinite(at)||Date.parse(item.due)<=at+3600000)).map(item=>item.id));
 if(!overlap.size){
   await establishLegacyReadiness(bucket,scheduledAt,readiness,healthy,options.now??Date.now,options.policy??PRIORITY_OWNERS.past_due);
   return execute(readiness);
 }
 let started=false,native;
 const result=await runPriorityAdmission(bucket,'past_due','legacy',scheduledAt,async()=>{
   started=true;
   native=await execute(readiness);
   const committed=[...new Set((native?.repaired??[]).map(r=>r.output_record_id)
     .filter(id=>overlap.has(id)&&/^rec[A-Za-z0-9]{14}$/.test(id)))].slice(0,6);
   return {status:'legacy_checked',eligible:overlap.size,committed};
 },{...options,healthy});
 if(started)return native??{status:'execution_unconfirmed',repaired:[]};
 // The shared fence applies only to overlapping records. Other platforms
 // and unrelated readiness stages continue through their normal guards.
 const rest=items.filter(item=>!overlap.has(item.id));
 if(!rest.length||!healthy())return {status:result.status,repaired:[]};
 return execute({...readiness,items:rest,scanned:rest.length,risk_count:rest.filter(r=>r.reasons?.length).length});
}
