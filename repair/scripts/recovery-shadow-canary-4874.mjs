// Protected release verification only. Never calls a provider, a production
// mutating route, or any arbitrary path. Temporary bridge is random-token
// protected and removed in finally. The actual Workers remain private.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {PRIORITY_TRIAGE,validPriorityTriage} from '../../apps/studio-api/recovery-shadow-priority-contract.mjs';
import {PRODUCTION_TRANSFER_PROTOCOL,sanitizeProductionAgentEvaluation} from '../../apps/studio-api/recovery-priority-production-contract.mjs';
import {validWarmReceipt} from '../../apps/studio-api/recovery-shadow-warm-receipt.mjs';
import {validateInventory,AGENTS} from '../../apps/studio-recovery-worker/shadow.mjs';

const API_WORKER='chicagoshining-studio-api';
const RECOVERY_WORKER='studio-recovery-worker';
const PROFILE_IDS=['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy'].sort();
const EXPECTED_VARS=['RECOVERY_SHADOW_ENABLED','RECOVERY_PAST_DUE_MODE','RECOVERY_FAILED_MODE','RECOVERY_IDEAS_MODE','RECOVERY_PRODUCTION_MODE'];
export function verifySourceSnapshot(value,now=Date.now()) {
 const s=validateInventory(value,now);
 if([...s.profiles].sort().join(',')!==PROFILE_IDS.join(','))throw Error('source_profile_scope_mismatch');
 return {schema:1,generation:s.generation,observedAt:s.observedAt,profiles:s.profiles,buckets:s.buckets};
}
export function verifyPrioritySourceSnapshot(value,now=Date.now(),minObservedAt=0){
 const s=verifySourceSnapshot(value,now);
 if(!Number.isFinite(minObservedAt)||s.observedAt<minObservedAt)throw Error('priority_source_generation_too_old');
 for(const agent of Object.keys(PRIORITY_TRIAGE))if(s.buckets[agent].rows.some(r=>!validPriorityTriage(agent,r.triage)))throw Error('priority_source_evidence_missing');
 return s;
}
export function verifyPriorityTriageHealth(value){
 for(const agent of Object.keys(PRIORITY_TRIAGE)){
   const row=value?.agents?.find(a=>a.agent===agent),counts=row?.triageByReason;
   if(row?.actionableCount!==null||row?.mutationsEnabled!==false||!Number.isSafeInteger(row?.rawCount)||row.rawCount<0||
      Object.keys(counts||{}).sort().join(',')!==[...PRIORITY_TRIAGE[agent]].sort().join(',')||
      Object.values(counts).some(n=>!Number.isSafeInteger(n)||n<0)||Object.values(counts).reduce((sum,n)=>sum+n,0)!==row.rawCount)throw Error('priority_shadow_triage_unverified');
 }
 return value;
}
export function verifyWarmStatus(v,now=Date.now()){
 if(v?.schema!==1||v.source!=='existing_home_warmer'||!Number.isSafeInteger(v.asOf)||v.asOf>now||now-v.asOf>60000||!Array.isArray(v.slots)||v.slots.length!==4)throw Error('warm_status_invalid');
 const last=Math.floor(v.asOf/300000);
 const slots=v.slots.map((s,i)=>{
  const slot=last-3+i;if(s?.slot!==slot||!(s.receipt===null||validWarmReceipt(s.receipt,slot,v.asOf)))throw Error('warm_receipt_invalid');
  if(s.receipt===null)return {slot,receipt:null};
  const {schema,scheduledAt,startedAt,completedAt,outcome,profileCount,headObservedAt}=s.receipt;
  return {slot,receipt:{schema,slot,scheduledAt,startedAt,completedAt,outcome,profileCount,headObservedAt}};
 });
 return {schema:1,source:v.source,asOf:v.asOf,slots};
}
export function verifyDormantHealth(value) {
 if(value?.schema!==1||value.mutationsEnabled!==false||!Array.isArray(value.agents)||value.agents.length!==4||
    AGENTS.some(agent=>value.agents.filter(a=>a.agent===agent&&a.mode==='paused'&&a.status==='paused'&&a.mutationsEnabled===false).length!==1))throw Error('dormant_agent_health_mismatch');
 return value;
}
export function verifyDormantBindings(bindings,crons,subdomain) {
 return verifyRuntimeBindings(bindings,crons,subdomain,false);
}
export function verifyShadowBindings(bindings,crons,subdomain) {
 return verifyRuntimeBindings(bindings,crons,subdomain,true);
}
function verifyRuntimeBindings(bindings,crons,subdomain,shadow) {
 if(!Array.isArray(bindings)||!Array.isArray(crons)||crons.length!==(shadow?1:0)||(shadow&&crons[0]?.cron!=='*/5 * * * *')||subdomain?.enabled!==false||subdomain?.previews_enabled!==false)throw Error('runtime_public_or_cron_mismatch');
 const service=bindings.filter(b=>b.type==='service'&&b.name==='STUDIO_RECOVERY_SOURCE'&&b.service===API_WORKER&&b.entrypoint==='RecoveryShadowSource');
 const state=bindings.filter(b=>b.type==='durable_object_namespace'&&b.name==='RECOVERY_SHADOW_STATE');
 if(service.length!==1||state.length!==1||bindings.length!==EXPECTED_VARS.length+2)throw Error('dormant_runtime_binding_mismatch');
 for(const name of EXPECTED_VARS)if(bindings.filter(b=>b.name===name&&b.type==='plain_text'&&b.text===(name==='RECOVERY_SHADOW_ENABLED'?(shadow?'true':'false'):(shadow?'shadow':'paused'))).length!==1)throw Error('runtime_flags_mismatch');
}
export function verifyIdeasCanaryBindings(bindings,crons,subdomain){
 if(!Array.isArray(bindings))throw Error('ideas_canary_bindings_invalid');
 const flag=bindings.filter(b=>b.name==='RECOVERY_IDEAS_INTERVENTION');
 const action=bindings.filter(b=>b.name==='STUDIO_RECOVERY_ACTIONS');
 if(flag.length!==1||flag[0].type!=='plain_text'||flag[0].text!=='true'||action.length!==1||
  action[0].type!=='service'||action[0].service!==API_WORKER||action[0].entrypoint!=='RecoveryPriorityIntervention')
  throw Error('ideas_canary_action_binding_mismatch');
 verifyShadowBindings(bindings.filter(b=>!['RECOVERY_IDEAS_INTERVENTION','STUDIO_RECOVERY_ACTIONS'].includes(b.name)),crons,subdomain);
}
export function verifyProductionCanaryBindings(bindings,crons,subdomain){
 if(!Array.isArray(bindings))throw Error('production_canary_bindings_invalid');
 const flag=bindings.filter(b=>b.name==='RECOVERY_PRODUCTION_INTERVENTION');
 if(flag.length!==1||flag[0].type!=='plain_text'||flag[0].text!=='true')throw Error('production_canary_action_binding_mismatch');
 verifyIdeasCanaryBindings(bindings.filter(b=>b.name!=='RECOVERY_PRODUCTION_INTERVENTION'),crons,subdomain);
}
export function verifyProductionActiveBindings(bindings,crons,subdomain){
 if(!Array.isArray(bindings))throw Error('production_active_bindings_invalid');
 const protocol=bindings.filter(b=>b.name==='RECOVERY_PRODUCTION_TRANSFER_PROTOCOL');
 if(protocol.length!==1||protocol[0].type!=='plain_text'||protocol[0].text!==PRODUCTION_TRANSFER_PROTOCOL)throw Error('production_transfer_protocol_mismatch');
 verifyProductionCanaryBindings(bindings.filter(b=>b.name!=='RECOVERY_PRODUCTION_TRANSFER_PROTOCOL'),crons,subdomain);
}
// #5787: only the separately activated exact four-agent target may be
// inspected in this mode. Validate every expected flag/service and cron;
// never edit target or source bindings.
export function verifyAllActiveInspectionBindings(bindings,crons,subdomain){
 if(!Array.isArray(bindings))throw Error("active_inspection_bindings_invalid");
 const extra={"RECOVERY_PAST_DUE_INTERVENTION":"true","RECOVERY_PAST_DUE_TRANSFER_PROTOCOL":"past-due-readiness-agent-epoch2-v1",
  "RECOVERY_FAILED_INTERVENTION":"true","RECOVERY_FAILED_TRANSFER_PROTOCOL":"failed-photo-route-agent-epoch2-v1"};
 for(const [name,value] of Object.entries({...extra,RECOVERY_PAST_DUE_MODE:"action",RECOVERY_FAILED_MODE:"action"})){
  const match=bindings.filter(b=>b.name===name);
  if(match.length!==1||match[0].type!=="plain_text"||match[0].text!==value)throw Error("active_inspection_binding_mismatch");
 }
 verifyProductionActiveBindings(bindings.filter(b=>!Object.hasOwn(extra,b.name)).map(b=>["RECOVERY_PAST_DUE_MODE","RECOVERY_FAILED_MODE"].includes(b.name)?{...b,text:"shadow"}:b),crons,subdomain);
}
export function inspectActiveRuntimeHealth(value,now=Date.now()){
 if(value?.schema!==1||value.mutationsEnabled!==true||!Array.isArray(value.agents)||value.agents.length!==AGENTS.length)throw Error("active_runtime_health_scope_mismatch");
 const ts=v=>Number.isSafeInteger(v)&&v>0&&v<=now?v:null;
 const safeStatuses=new Set(["unavailable","ownership_uninitialized","stale_release","policy_conflict","transition_invalid","draining","contended","ownership_transferred","not_owner","unsettled","duplicate_or_stale_slot","claim_unverified","claim_unavailable","execution_unconfirmed","settlement_unconfirmed","returned","blocked_before_execution","binding_unavailable","unconfirmed"]);
 return AGENTS.map((agent,i)=>{
  const matches=value.agents.filter(a=>a.agent===agent),a=matches[0];
  const mode=["past_due","failed"].includes(agent)?"action":"shadow";
  if(matches.length!==1||a.mode!==mode||a.mutationsEnabled!==true||!["shadow","degraded"].includes(a.status)||a.actionableCount!==null)throw Error("active_runtime_lane_contract_mismatch");
  const heartbeatAt=ts(a.lastHeartbeatAt),observedAt=ts(a.observedAt);
  const fresh=heartbeatAt!==null&&now-heartbeatAt<600000;
  const sourceFresh=observedAt!==null&&now-observedAt<600000&&observedAt<=heartbeatAt;
  const coverage=["home_exception_membership","home_exception_membership","unpromoted_inventory_only","active_inventory_only"][i];
  const countVerified=a.status==="shadow"&&fresh&&sourceFresh&&a.coverage===coverage&&Number.isSafeInteger(a.rawCount)&&a.rawCount>=0&&
    Object.keys(a.byProfile||{}).sort().join(",")===PROFILE_IDS.join(",")&&Object.values(a.byProfile).every(n=>Number.isSafeInteger(n)&&n>=0)&&
    Object.values(a.byProfile).reduce((sum,n)=>sum+n,0)===a.rawCount;
  const r=a.intervention,start=ts(r?.startedAt),finish=ts(r?.finishedAt);
  const request= start!==null&&finish!==null&&finish>=start&&safeStatuses.has(r?.status)?{
   status:r.status,owner:["agent","legacy"].includes(r.owner)?r.owner:null,epoch:Number.isSafeInteger(r.epoch)&&r.epoch>0?r.epoch:null,
   startedAt:start,finishedAt:finish,fresh:now-finish<600000,
   currentHeartbeatBound:heartbeatAt!==null&&start>=heartbeatAt,
  }:null;
  return {agent,mode,status:a.status,heartbeatAt,heartbeatFresh:fresh,observedAt,
   observationVerified:countVerified,rawCount:countVerified?a.rawCount:null,coverage:countVerified?coverage:null,
   intervention:request,downstreamCompletionVerified:false};
 });
}
export function verifyProductionDeniedHealth(value,activationAt,now=Date.now(),minObservedAt=0){
 const production=value?.agents?.find(a=>a.agent==='stuck_production'),r=production?.intervention;
 if(production?.mutationsEnabled!==true||r?.status!=='not_owner'||r.owner!=='legacy'||r.epoch!==1||
    !Number.isSafeInteger(r.startedAt)||r.startedAt<activationAt||r.startedAt<production.lastHeartbeatAt||
    !Number.isSafeInteger(r.finishedAt)||r.finishedAt<r.startedAt||r.finishedAt>now||now-r.finishedAt>=600000)
    throw Error('production_canary_denial_unverified');
 const ideasOnly={...value,agents:value.agents.map(a=>a.agent==='stuck_production'?{...a,mutationsEnabled:false,intervention:null}:a)};
 verifyIdeasActiveHealth(ideasOnly,activationAt,now,minObservedAt);
 return value;
}
// Both lanes must have made a fresh natural request under epoch 2; a gate
// returning is not by itself a native evaluation or a downstream recovery.
export function verifyProductionActiveHealth(value,activationAt,now=Date.now(),minObservedAt=0){
 const production=value?.agents?.find(a=>a.agent==='stuck_production'),r=production?.intervention;
 if(production?.mutationsEnabled!==true||r?.status!=='returned'||r.owner!=='agent'||r.epoch!==2||
    !Number.isSafeInteger(r.startedAt)||r.startedAt<activationAt||r.startedAt<production.lastHeartbeatAt||
    !Number.isSafeInteger(r.finishedAt)||r.finishedAt<r.startedAt||r.finishedAt>now||now-r.finishedAt>=600000)
    throw Error('production_active_request_unverified');
 const ideasOnly={...value,agents:value.agents.map(a=>a.agent==='stuck_production'?{...a,mutationsEnabled:false,intervention:null}:a)};
 verifyIdeasActiveHealth(ideasOnly,activationAt,now,minObservedAt);
 return value;
}
export function verifyIdeasDeniedHealth(value,activationAt,now=Date.now(),minObservedAt=0){
 return verifyIdeasRequestHealth(value,activationAt,now,minObservedAt,'not_owner','legacy',1);
}
export function verifyIdeasActiveHealth(value,activationAt,now=Date.now(),minObservedAt=0){
 return verifyIdeasRequestHealth(value,activationAt,now,minObservedAt,'returned','agent',2);
}
function verifyIdeasRequestHealth(value,activationAt,now,minObservedAt,expectedStatus,expectedOwner,expectedEpoch){
 const ideas=value?.agents?.find(a=>a.agent==='asset_ready_ideas'),receipt=ideas?.intervention;
 if(value?.mutationsEnabled!==true||ideas?.mutationsEnabled!==true||
    value.agents.some(a=>a.agent!=='asset_ready_ideas'&&(a.mutationsEnabled!==false||a.intervention!=null))||
    receipt?.status!==expectedStatus||receipt.owner!==expectedOwner||receipt.epoch!==expectedEpoch||
    !Number.isSafeInteger(receipt.startedAt)||receipt.startedAt<activationAt||receipt.startedAt<ideas.lastHeartbeatAt||
    !Number.isSafeInteger(receipt.finishedAt)||receipt.finishedAt<receipt.startedAt||receipt.finishedAt>now||now-receipt.finishedAt>=600000)
    throw Error('ideas_canary_request_unverified');
 const readOnly={...value,mutationsEnabled:false,agents:value.agents.map(a=>({...a,mutationsEnabled:false}))};
 verifyPriorityTriageHealth(verifyShadowHealth(readOnly,activationAt,now,minObservedAt));
 return value;
}
export function verifyShadowHealth(value,activationAt,now=Date.now(),minObservedAt=0) {
 if(!Number.isSafeInteger(activationAt)||activationAt>now||!Number.isSafeInteger(minObservedAt)||minObservedAt<0||minObservedAt>now||value?.schema!==1||value.mutationsEnabled!==false||!Array.isArray(value.agents)||value.agents.length!==4)throw Error('shadow_health_mismatch');
 for(const [i,agent] of AGENTS.entries()) {
  const matching=value.agents.filter(a=>a.agent===agent);const a=matching[0];
  if(matching.length!==1||a.mode!=='shadow'||a.status!=='shadow'||a.mutationsEnabled!==false||a.actionableCount!==null||
     !Number.isSafeInteger(a.lastHeartbeatAt)||a.lastHeartbeatAt<activationAt||a.lastHeartbeatAt>now||now-a.lastHeartbeatAt>=600000||
     !Number.isSafeInteger(a.observedAt)||a.observedAt<minObservedAt||a.observedAt>now||now-a.observedAt>=600000||!Number.isSafeInteger(a.rawCount)||a.rawCount<0||
     a.coverage!==['home_exception_membership','home_exception_membership','unpromoted_inventory_only','active_inventory_only'][i]||
     Object.keys(a.byProfile||{}).sort().join(',')!==PROFILE_IDS.join(',')||Object.values(a.byProfile).some(n=>!Number.isSafeInteger(n)||n<0)||
     Object.values(a.byProfile).reduce((s,n)=>s+n,0)!==a.rawCount)throw Error('shadow_agent_observation_not_verified');
 }
 return value;
}
// Count distinct natural observations, not repeated health probes. All four
// must have seen the same fresh generation and heartbeat. An intervening
// degraded tick or reused generation restarts the sequence.
export function recordNaturalFreshCycle(history,value,activationAt,minObservedAt,now=Date.now()){
 const old=history.at(-1);
 let h;
 try{h=verifyShadowHealth(value,activationAt,now,minObservedAt);}catch{
   const latest=Math.max(0,...(Array.isArray(value?.agents)?value.agents.map(a=>Number.isSafeInteger(a.lastHeartbeatAt)?a.lastHeartbeatAt:0):[]));
   return old&&latest>old.heartbeatAt?[]:history;
 }
 const heartbeatAt=h.agents[0].lastHeartbeatAt,observedAt=h.agents[0].observedAt;
 if(h.agents.some(a=>a.lastHeartbeatAt!==heartbeatAt||a.observedAt!==observedAt))return [];
 if(old&&heartbeatAt<=old.heartbeatAt)return history;
 const current={heartbeatAt,observedAt,counts:Object.fromEntries(h.agents.map(a=>[a.agent,a.rawCount]))};
 if(!old||observedAt<=old.observedAt||heartbeatAt-old.heartbeatAt<180000||heartbeatAt-old.heartbeatAt>420000)return [current];
 return [...history,current];
}
export function verifyActivationWindow(activationAt,expectedVersion,mode,now=Date.now()) {
 const followup=mode==='verify-existing-shadow';
 if(!['verify-shadow','verify-existing-shadow'].includes(mode)||!Number.isSafeInteger(activationAt)||activationAt>now||
    now-activationAt>(followup?86400000:900000)||
    (followup&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expectedVersion||'')))
   throw Error('activation_time_or_version_invalid');
}
// Only stable, known application error classifications may leave the private RPC.
// Never relay stack traces or the original arbitrary exception message.
export const SAFE_SOURCE_ERRORS=Object.freeze([
 'recovery_canonical_source_unavailable','recovery_profile_scope_unverified','recovery_warm_status_unavailable',
 'recovery_home_snapshot_unavailable','recovery_home_snapshot_stale','recovery_home_index_unavailable','recovery_snapshot_unavailable_or_stale',
 'recovery_index_scope_mismatch','recovery_snapshot_over_budget','recovery_record_identity_mismatch',
 'recovery_past_due_home_parity_mismatch','recovery_incomplete_metric_past_due',
 'recovery_incomplete_metric_failed','recovery_incomplete_metric_asset_ready_ideas',
 'recovery_incomplete_metric_stuck_production',
]);
export function scopedProbeError(status,body) {
 if(status===503)try{
   const code=JSON.parse(body)?.error;
   if(SAFE_SOURCE_ERRORS.includes(code)||code==='scoped_rpc_unavailable')return code;
 }catch{}
 return 'scoped_probe_http_'+status;
}
export function inspectShadowHealth(value,now=Date.now()) {
 if(value?.schema!==1||value.mutationsEnabled!==false||!Array.isArray(value.agents)||value.agents.length!==AGENTS.length)throw Error('shadow_health_mismatch');
 return AGENTS.map(agent=>{
   const matches=value.agents.filter(a=>a.agent===agent),a=matches[0];
   if(matches.length!==1||a.mode!=='shadow'||!['shadow','degraded'].includes(a.status)||a.mutationsEnabled!==false||a.actionableCount!==null)throw Error('shadow_status_contract_mismatch');
   const timestamp=t=>t===null||(Number.isSafeInteger(t)&&t<=now&&t>0);
   if(!timestamp(a.lastHeartbeatAt)||!timestamp(a.observedAt)||(a.rawCount!==null&&(!Number.isSafeInteger(a.rawCount)||a.rawCount<0)))throw Error('shadow_status_evidence_invalid');
   return {agent,mode:a.mode,status:a.status,heartbeatAt:a.lastHeartbeatAt,observedAt:a.observedAt,rawCount:a.rawCount};
 });
}
// The ownership bridge can read only the fixed control-plane receipt. A
// returned native adapter is not successful production or independent QA.
export function verifyLegacyPriorityOwnership(value,now=Date.now(),minObservedAt=0){
 const lanes=['asset_ready_ideas','stuck_production'];
 if(!value||Object.keys(value).sort().join(',')!==lanes.sort().join(','))throw Error('priority_ownership_scope_mismatch');
 for(const lane of lanes){
  const row=value[lane],receipt=row?.lastReceipt;
  if(row?.owner!=='legacy'||row.epoch!==1||row.desired?.owner!=='legacy'||row.desired?.epoch!==1||
    row.inFlight!==false||row.startedAt!==null||!Number.isSafeInteger(row.lastSlot)||
    receipt?.outcome!=='returned'||receipt.slot!==row.lastSlot||!Number.isSafeInteger(receipt.at)||
    receipt.at<minObservedAt||receipt.at>now||now-receipt.at>=900000||
    Math.floor(receipt.at/60000)<receipt.slot)throw Error('priority_legacy_receipt_unverified_'+lane);
 }
 return value;
}
export function inspectPriorityOwnership(value){
 const lanes=['asset_ready_ideas','stuck_production'];
 if(!value||Object.keys(value).sort().join(',')!==lanes.sort().join(','))throw Error('priority_ownership_scope_mismatch');
 for(const lane of lanes){
  const row=value[lane];
  if(!row||!['legacy','agent'].includes(row.owner)||!Number.isSafeInteger(row.epoch)||row.epoch<1||
     !['legacy','agent'].includes(row.desired?.owner)||!Number.isSafeInteger(row.desired?.epoch)||
     typeof row.inFlight!=='boolean'||!Number.isSafeInteger(row.lastSlot))throw Error('priority_ownership_inspection_unavailable');
 }
 return value;
}
export function inspectIdeasRequestHealth(value,now=Date.now()){
 const ideas=value?.agents?.find(a=>a.agent==='asset_ready_ideas');
 if(value?.mutationsEnabled!==true||ideas?.mutationsEnabled!==true||
    value.agents.some(a=>a.agent!=='asset_ready_ideas'&&(a.mutationsEnabled!==false||a.intervention!=null)))throw Error('ideas_inspection_scope_mismatch');
 const readOnly={...value,mutationsEnabled:false,agents:value.agents.map(a=>({...a,mutationsEnabled:false}))};
 return {agents:inspectShadowHealth(readOnly,now),ideasReceipt:ideas.intervention??null};
}
// Diagnostic only: staged Production canary exposes both request flags, but
// lacks the transfer protocol. Preserve degraded/stale evidence, never grant
// an action or treat an observed request as successful native execution.
export function inspectStagedProductionRequestHealth(value,now=Date.now()){
 const ideas=value?.agents?.find(a=>a.agent==='asset_ready_ideas');
 const production=value?.agents?.find(a=>a.agent==='stuck_production');
 if(value?.schema!==1||value.mutationsEnabled!==true||ideas?.mutationsEnabled!==true||production?.mutationsEnabled!==true||
    value.agents.some(a=>!['asset_ready_ideas','stuck_production'].includes(a.agent)&&(a.mutationsEnabled!==false||a.intervention!=null)))throw Error('staged_production_inspection_scope_mismatch');
 const readOnly={...value,mutationsEnabled:false,agents:value.agents.map(a=>({...a,mutationsEnabled:false}))};
 const summary=r=>r==null?null:{status:r.status,owner:r.owner,epoch:r.epoch,startedAt:r.startedAt,finishedAt:r.finishedAt};
 return {agents:inspectShadowHealth(readOnly,now),ideasReceipt:summary(ideas.intervention),productionReceipt:summary(production.intervention)};
}
export function verifyActiveIdeasOwnership(value,now=Date.now(),minObservedAt=0,minSlot=-1){
 const ideas=value?.asset_ready_ideas,production=value?.stuck_production;
 const lanes=['asset_ready_ideas','stuck_production'];
 if(!value||Object.keys(value).sort().join(',')!==lanes.sort().join(','))throw Error('priority_ownership_scope_mismatch');
 for(const [row,owner,epoch] of [[ideas,'agent',2],[production,'legacy',1]]){
  const r=row?.lastReceipt;
  if(row?.owner!==owner||row.epoch!==epoch||row.desired?.owner!==owner||row.desired?.epoch!==epoch||
    row.inFlight!==false||row.startedAt!==null||!Number.isSafeInteger(row.lastSlot)||
    r?.owner!==owner||r.epoch!==epoch||r.outcome!=='returned'||r.slot!==row.lastSlot||
    !Number.isSafeInteger(r.at)||r.at<minObservedAt||r.at>now||now-r.at>=900000||Math.floor(r.at/60000)<r.slot)
    throw Error('priority_active_receipt_unverified_'+owner);
 }
 const n=ideas.lastReceipt.native;
 if(ideas.lastSlot<=minSlot||n?.status!=='returned'||!['examined','queued','errors'].every(k=>Number.isSafeInteger(n[k])&&n[k]>=0)||
    n.examined>500||n.queued>3||n.queued+n.errors>n.examined||production.lastReceipt.native?.status!=='adapter_returned')
    throw Error('priority_native_evaluation_unverified');
 return value;
}
export function verifyBothActiveOwnership(value,now=Date.now(),minObservedAt=0,minSlot=-1){
 const lanes=['asset_ready_ideas','stuck_production'];
 if(!value||Object.keys(value).sort().join(',')!==lanes.join(','))throw Error('priority_ownership_scope_mismatch');
 for(const lane of lanes){
  const row=value[lane],r=row?.lastReceipt;
  if(row?.owner!=='agent'||row.epoch!==2||row.desired?.owner!=='agent'||row.desired?.epoch!==2||
    row.inFlight!==false||row.startedAt!==null||!Number.isSafeInteger(row.lastSlot)||row.lastSlot<=minSlot||
    r?.owner!=='agent'||r.epoch!==2||r.outcome!=='returned'||r.slot!==row.lastSlot||
    !Number.isSafeInteger(r.at)||r.at<minObservedAt||r.at>now||now-r.at>=900000||Math.floor(r.at/60000)<r.slot)
    throw Error('priority_active_receipt_unverified_'+lane);
 }
 const idea=value.asset_ready_ideas.lastReceipt.native;
 const prod=sanitizeProductionAgentEvaluation(value.stuck_production.lastReceipt.native);
 if(idea?.status!=='returned'||!['examined','queued','errors'].every(k=>Number.isSafeInteger(idea[k])&&idea[k]>=0)||
    idea.examined>500||idea.queued>3||idea.queued+idea.errors>idea.examined||idea.errors!==0||
    prod.status!=='adapter_evaluated'||prod.healthDeferred!==false)throw Error('priority_native_evaluation_unverified');
 return value;
}
// Cross-file matching is needed to reject stale or mismatched source receipts.
export function verifyBothActiveEvidence(target,source){
 if(target?.status!=='verified'||source?.status!=='verified'||target.temporaryBridgeDeleted!==true||
    source.temporaryBridgeDeleted!==true||!target.sourceVersion||target.sourceVersion!==source.targetVersion)
    throw Error('priority_active_version_mismatch');
 for(const lane of ['asset_ready_ideas','stuck_production']){
  const h=target.evidence?.agents?.find(a=>a.agent===lane),r=source.evidence?.[lane]?.lastReceipt;
  const i=h?.intervention;
  if(i?.status!=='returned'||i.owner!=='agent'||i.epoch!==2||!r||Math.floor(i.startedAt/60000)!==r.slot||
     r.at<i.startedAt||r.at>i.finishedAt)throw Error('priority_active_receipt_mismatch_'+lane);
 }
 return {ideaSlot:source.evidence.asset_ready_ideas.lastReceipt.slot,productionSlot:source.evidence.stuck_production.lastReceipt.slot,
  ideasNative:source.evidence.asset_ready_ideas.lastReceipt.native,productionNative:source.evidence.stuck_production.lastReceipt.native};
}
export function buildBridgeSource(token,mode) {
 if(!/^[a-f0-9]{64}$/.test(token)||!['source','health','warm','ownership'].includes(mode))throw Error('bridge_scope_invalid');
 const method=mode==='source'?'readInventory':mode==='warm'?'readWarmStatus':mode==='ownership'?'readOwnership':'readHealth';
 return `export default {async fetch(request,env){const u=new URL(request.url);if(request.method!=='GET'||u.pathname!=='/probe'||u.search||request.headers.get('Authorization')!=='Bearer ${token}')return new Response('Not found',{status:404});try{return Response.json(await env.SCOPED.${method}(),{headers:{'Cache-Control':'no-store'}});}catch(e){const known=${JSON.stringify(mode==='source'||mode==='warm'?SAFE_SOURCE_ERRORS:[])};const message=String(e?.message||'');const code=known.find(x=>message===x)||'scoped_rpc_unavailable';return Response.json({error:code},{status:503,headers:{'Cache-Control':'no-store'}});}}};`;
}
// Health transport can briefly return 404 after a previously successful
// private bridge read. Retry only that read, and only while the exact bridge
// and pinned Workers still exist. Never recreate it or relax evidence gates.
// Newly installed private bridges can take longer to propagate than a
// subsequent established route. Retry only Cloudflare transport evidence,
// under the same exact bridge/version pins. No new bridge, action or source scan.
export async function readInitialScopedBridge({request,verifyPinned,wait=ms=>new Promise(r=>setTimeout(r,ms)),onRetry=()=>{}}){
 for(let attempt=0;attempt<12;attempt++){
  const response=await request(),body=await response.text();
  if(!response.ok&&(body.includes('error code: 1042')||(response.status===404&&!body.trim().startsWith('{')))){
   if(attempt===11)throw Error('bridge_routing_unavailable');
   if(!await verifyPinned())throw Error('shadow_probe_route_or_version_changed');
   onRetry();await wait(5000);continue;
  }
  if(!response.ok)throw Error(scopedProbeError(response.status,body));
  let result;try{result=JSON.parse(body);}catch{throw Error('scoped_probe_non_json');}
  if(!result)throw Error('scoped_probe_non_json');
  return result;
 }
 throw Error('bridge_routing_unavailable');
}
export async function readShadowHealthWithRoutingRetry({request,verifyPinned,wait=ms=>new Promise(r=>setTimeout(r,ms)),onRetry=()=>{}}){
 for(let attempt=0;attempt<3;attempt++){
  const response=await request();
  if(response.ok)return response.json();
  if(response.status!==404||attempt===2)throw Error('shadow_health_http_'+response.status);
  if(!await verifyPinned())throw Error('shadow_probe_route_or_version_changed');
  onRetry();
  await wait(3000);
 }
 throw Error('shadow_health_http_404');
}
// Every supported protected probe has a distinct bounded alias. Keep the
// established cleanup prefix; isolate run attempts as well as modes. With an
// 18-digit run id and 4-digit attempt, a suffix of at most 12 fits 63 chars.
export const RECOVERY_PROBE_SUFFIXES=Object.freeze({
 'preflight':'preflight','source-readback':'source-read','verify-dormant':'dormant',
 'verify-shadow':'shadow','verify-existing-shadow':'old-shadow','inspect-existing-shadow':'peek-shadow',
 'warm-diagnosis':'warm-diag','ownership-readback':'owner-read','priority-ideas-denied':'ideas-denied',
 'ideas-active-readback':'ideas-own-ok','priority-ideas-active':'ideas-active','priority-production-denied':'prod-denied',
 'priority-production-active':'prod-active','both-active-readback':'both-own-ok',
 'priority-ownership-inspect':'owner-peek','inspect-existing-ideas':'peek-ideas','inspect-staged-production':'peek-prod','inspect-active-runtime':'peek-active',
});
export function recoveryProbeName(runId,mode,attempt='1'){
 if(!/^\d{1,18}$/.test(runId)||!/^\d{1,4}$/.test(attempt)||!Object.hasOwn(RECOVERY_PROBE_SUFFIXES,mode))throw Error('temporary_bridge_name_invalid');
 const suffix=RECOVERY_PROBE_SUFFIXES[mode];
 const name='studio-recovery-4874-probe-'+runId+'-'+attempt+'-'+suffix;
 if(!/^[a-z0-9-]{1,12}$/.test(suffix)||name.length>63)throw Error('temporary_bridge_name_invalid');
 return name;
}
async function main(mode) {
 if(!Object.hasOwn(RECOVERY_PROBE_SUFFIXES,mode))throw Error('unknown_mode');
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||!apiToken||process.env.GITHUB_REF!=='refs/heads/main'||!/^\d{1,18}$/.test(process.env.GITHUB_RUN_ID||''))throw Error('protected_context_required');
 const api='https://api.cloudflare.com/client/v4/accounts/'+account;
 async function cf(path,options={},allow404=false) {
  const response=await fetch(api+path,{...options,headers:{Authorization:'Bearer '+apiToken,...options.headers},signal:AbortSignal.timeout(30000)});
  if(allow404&&response.status===404)return null;
  let body;try{body=await response.json();}catch{throw Error('cloudflare_non_json_'+response.status);}
  if(!response.ok||body.success!==true)throw Error('cloudflare_api_'+response.status);
  return body.result;
 }
 async function version(worker) {
  const d=await cf('/workers/scripts/'+worker+'/deployments');
  const v=d?.deployments?.[0]?.versions;
  if(!Array.isArray(v)||v.length!==1||v[0].percentage!==100||!v[0].version_id)throw Error('active_version_ambiguous');
  return v[0].version_id;
 }
 const warmMode=mode==='warm-diagnosis';
 const activeIdeas=mode==='ideas-active-readback';
 const ownershipInspect=mode==='priority-ownership-inspect';
 const bothActive=mode==='both-active-readback';
 const ownershipMode=mode==='ownership-readback'||activeIdeas||bothActive||ownershipInspect;
 const ideasDenied=mode==='priority-ideas-denied';
 const ideasActiveTarget=mode==='priority-ideas-active';
 const productionDenied=mode==='priority-production-denied';
 const productionActive=mode==='priority-production-active';
 const priorityTarget=ideasDenied||ideasActiveTarget||productionDenied||productionActive;
 const requirePriority=process.env.RECOVERY_SHADOW_REQUIRE_PRIORITY_TRIAGE==='true';
 const expectedSource=process.env.RECOVERY_SHADOW_EXPECTED_SOURCE_VERSION||null;
 const sourceMode=mode==='preflight'||mode==='source-readback'||warmMode||ownershipMode;
 if(ownershipMode&&(!expectedSource||(!ownershipInspect&&(!Number.isSafeInteger(Number(process.env.RECOVERY_SHADOW_MIN_OBSERVED_AT))||Number(process.env.RECOVERY_SHADOW_MIN_OBSERVED_AT)<=0))))throw Error('priority_ownership_pin_required');
 const ideasInspect=mode==='inspect-existing-ideas';
 const stagedInspect=mode==='inspect-staged-production';
 const activeRuntime=mode==='inspect-active-runtime';
 const diagnosticMode=mode==='inspect-existing-shadow'||ideasInspect||stagedInspect||activeRuntime;
 if((stagedInspect||activeRuntime)&&!expectedSource)throw Error('priority_ownership_pin_required');
 const shadowMode=mode==='verify-shadow'||mode==='verify-existing-shadow'||diagnosticMode||priorityTarget;
 const target=sourceMode?API_WORKER:RECOVERY_WORKER;
 const bridge=recoveryProbeName(process.env.GITHUB_RUN_ID,mode,process.env.GITHUB_RUN_ATTEMPT||'1');
 const token=crypto.randomBytes(32).toString('hex');
 const report={schema:1,mode,status:'unavailable',startedAt:new Date().toISOString(),providerWrites:0,outputWrites:0,temporaryBridgeDeleted:false};
 let created=false;
 try {
  if(await cf('/workers/scripts/'+bridge+'/settings',{},true)!==null)throw Error('temporary_bridge_already_exists');
  if(mode==='preflight'&&await cf('/workers/scripts/'+RECOVERY_WORKER+'/settings',{},true)!==null)throw Error('existing_recovery_worker_requires_reconciliation');
  const before=await version(target);report.targetVersion=before;
  if(expectedSource){if(!/^[0-9a-f-]{36}$/i.test(expectedSource))throw Error('expected_source_version_invalid');report.sourceVersion=sourceMode?before:await version(API_WORKER);if(report.sourceVersion!==expectedSource)throw Error('source_version_mismatch');}
  if((mode==='verify-existing-shadow'||diagnosticMode||priorityTarget) && before!==process.env.RECOVERY_SHADOW_EXPECTED_VERSION)throw Error('existing_shadow_version_mismatch');
  if(!sourceMode) {
   const [settings,schedules,subdomain]=await Promise.all([
    cf('/workers/scripts/'+target+'/versions/'+before),cf('/workers/scripts/'+target+'/schedules'),cf('/workers/scripts/'+target+'/subdomain')]);
   (activeRuntime?verifyAllActiveInspectionBindings:productionActive?verifyProductionActiveBindings:productionDenied||stagedInspect?verifyProductionCanaryBindings:priorityTarget||ideasInspect?verifyIdeasCanaryBindings:shadowMode?verifyShadowBindings:verifyDormantBindings)(settings?.resources?.bindings,schedules?.schedules,subdomain);
  }
  const entrypoint=ownershipMode?'RecoveryPriorityIntervention':sourceMode?'RecoveryShadowSource':'RecoveryShadowHealth';
  const source=buildBridgeSource(token,ownershipMode?'ownership':warmMode?'warm':sourceMode?'source':'health');
  const form=new FormData();
  form.append('metadata',new Blob([JSON.stringify({main_module:'worker.js',compatibility_date:'2026-08-02',bindings:[{type:'service',name:'SCOPED',service:target,entrypoint}]})],{type:'application/json'}),'metadata.json');
  form.append('worker.js',new Blob([source],{type:'application/javascript+module'}),'worker.js');
  await cf('/workers/scripts/'+bridge+'/content',{method:'PUT',body:form});created=true;
  await cf('/workers/scripts/'+bridge+'/subdomain',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true,previews_enabled:false})});
  const {subdomain}=await cf('/workers/subdomain');
  if(!/^[a-z0-9-]+$/.test(subdomain||''))throw Error('bridge_subdomain_invalid');
  const url='https://'+bridge+'.'+subdomain+'.workers.dev/probe';
  const verifyPinned=async()=>{
   const settings=await cf('/workers/scripts/'+bridge+'/settings',{},true);
   if(!settings)return false;
   const sub=await cf('/workers/scripts/'+bridge+'/subdomain',{},true);
   return sub?.enabled===true&&await version(target)===before&&(!report.sourceVersion||await version(API_WORKER)===report.sourceVersion);
  };
  // Only retry routing propagation, never a source assessment failure.
  let v=await readInitialScopedBridge({
   request:()=>fetch(url,{method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)}),
   verifyPinned,onRetry:()=>{report.routingRetries=(report.routingRetries||0)+1;},
  });
  const denied=await fetch(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(denied.status!==404)throw Error('temporary_bridge_auth_boundary_failed');
  // Verification may wait for a NATURAL Worker cron observation. Do not
  // manually trigger recovery or force a new Home database scan.
  if(diagnosticMode){
   report.lastHealth=activeRuntime?inspectActiveRuntimeHealth(v):stagedInspect?inspectStagedProductionRequestHealth(v):ideasInspect?inspectIdeasRequestHealth(v):inspectShadowHealth(v);
   report.diagnosticOnly=true;
 }else if(shadowMode){
   const activationAt=Number(process.env.RECOVERY_SHADOW_ACTIVATION_AT);
   verifyActivationWindow(activationAt,process.env.RECOVERY_SHADOW_EXPECTED_VERSION,(ideasActiveTarget||productionDenied||productionActive)?'verify-existing-shadow':priorityTarget?'verify-shadow':mode);
   // Cloudflare cron propagation can take 15 minutes, plus the next tick.
   // A follow-up verifies an already-installed exact version, without redeploy.
   const requestedCycles=Number(process.env.RECOVERY_SHADOW_VERIFY_CYCLES||1);
   const minObservedAt=Number(process.env.RECOVERY_SHADOW_MIN_OBSERVED_AT||0);
   if(!Number.isSafeInteger(requestedCycles)||requestedCycles<1||requestedCycles>2||
      !Number.isSafeInteger(minObservedAt)||minObservedAt<0||minObservedAt>Date.now()||
      requestedCycles===2&&(mode!=='verify-existing-shadow'||minObservedAt<activationAt))throw Error('cycle_verification_config_invalid');
   if(requestedCycles===2&&!report.sourceVersion)report.sourceVersion=await version(API_WORKER);
   const polls=mode==='verify-shadow'||priorityTarget?84:requestedCycles===2?52:32;
   let history=[];
   for(let i=0;i<polls;i++){
    report.lastHealth=Array.isArray(v?.agents)?v.agents.map(a=>({agent:a.agent,mode:a.mode,status:a.status,heartbeatAt:a.lastHeartbeatAt,observedAt:a.observedAt,rawCount:a.rawCount})):null;
    if(requestedCycles===2){
      history=recordNaturalFreshCycle(history,v,activationAt,minObservedAt);
      report.verifiedCycles=history;
      if(history.length===requestedCycles){report.evidence=verifyShadowHealth(v,activationAt,Date.now(),minObservedAt);if(requirePriority)verifyPriorityTriageHealth(report.evidence);break;}
      if(i===polls-1)throw Error('consecutive_fresh_cycles_unverified');
    }else{
      try{report.evidence=ideasDenied?verifyIdeasDeniedHealth(v,activationAt,Date.now(),minObservedAt):ideasActiveTarget?verifyIdeasActiveHealth(v,activationAt,Date.now(),minObservedAt):productionDenied?verifyProductionDeniedHealth(v,activationAt,Date.now(),minObservedAt):productionActive?verifyProductionActiveHealth(v,activationAt,Date.now(),minObservedAt):verifyShadowHealth(v,activationAt,Date.now(),minObservedAt);if(requirePriority&&!priorityTarget)verifyPriorityTriageHealth(report.evidence);break;}catch{if(i===polls-1)throw Error('scheduled_shadow_observation_unverified');}
    }
    await new Promise(r=>setTimeout(r,15000));
    v=await readShadowHealthWithRoutingRetry({
     request:()=>fetch(url,{method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)}),
     verifyPinned,
     onRetry:()=>{report.routingRetries=(report.routingRetries||0)+1;},
    });
   }
  }else report.evidence=ownershipMode?(ownershipInspect?inspectPriorityOwnership(v):activeIdeas?verifyActiveIdeasOwnership(v,Date.now(),Number(process.env.RECOVERY_SHADOW_MIN_OBSERVED_AT),Number(process.env.RECOVERY_PRIORITY_MIN_SLOT||-1)):bothActive?verifyBothActiveOwnership(v,Date.now(),Number(process.env.RECOVERY_SHADOW_MIN_OBSERVED_AT),Number(process.env.RECOVERY_PRIORITY_MIN_SLOT||-1)):verifyLegacyPriorityOwnership(v,Date.now(),Number(process.env.RECOVERY_SHADOW_MIN_OBSERVED_AT))):warmMode?verifyWarmStatus(v):sourceMode?(requirePriority?verifyPrioritySourceSnapshot(v,Date.now(),Number(process.env.RECOVERY_SHADOW_MIN_OBSERVED_AT||0)):verifySourceSnapshot(v)):verifyDormantHealth(v);
  if(await version(target)!==before)throw Error('target_version_changed_during_probe');
  if(report.sourceVersion&&await version(API_WORKER)!==report.sourceVersion)throw Error('source_version_changed_during_probe');
  report.status=diagnosticMode||warmMode||ownershipInspect?'diagnostic_only':'verified';
 }catch(error){report.error=String(error?.message||'probe_failed').replace(/[^a-zA-Z0-9_]/g,'_').slice(0,80);process.exitCode=1;}
 finally {
  if(created)try{await cf('/workers/scripts/'+bridge,{method:'DELETE'});report.temporaryBridgeDeleted=true;}catch{report.status='unavailable';report.error='temporary_bridge_cleanup_failed';process.exitCode=1;}
  report.completedAt=new Date().toISOString();
  await fs.writeFile('recovery-shadow-4874-'+mode+'.json',JSON.stringify(report,null,2),{mode:0o600});
  console.log(JSON.stringify({mode,status:report.status,error:report.error??null,targetVersion:report.targetVersion??null,sourceVersion:report.sourceVersion??null,verifiedCycles:report.verifiedCycles??null,warmStatus:warmMode?report.evidence??null:undefined,priorityOwnership:ownershipMode?report.evidence??null:undefined,ideasDenial:ideasDenied?report.evidence?.agents?.find(a=>a.agent==='asset_ready_ideas')?.intervention??null:undefined,ideasActiveReceipt:ideasActiveTarget||productionDenied||productionActive?report.evidence?.agents?.find(a=>a.agent==='asset_ready_ideas')?.intervention??null:undefined,productionDenial:productionDenied?report.evidence?.agents?.find(a=>a.agent==='stuck_production')?.intervention??null:undefined,productionActiveReceipt:productionActive?report.evidence?.agents?.find(a=>a.agent==='stuck_production')?.intervention??null:undefined,priorityTriage:requirePriority&&report.evidence?.agents?Object.fromEntries(report.evidence.agents.filter(a=>Object.hasOwn(PRIORITY_TRIAGE,a.agent)).map(a=>[a.agent,a.triageByReason])):undefined,temporaryBridgeDeleted:report.temporaryBridgeDeleted,routingRetries:report.routingRetries??0,counts:report.evidence?.buckets?Object.fromEntries(Object.entries(report.evidence.buckets).map(([k,v])=>[k,v.rawCount])):report.evidence?.agents?Object.fromEntries(report.evidence.agents.map(a=>[a.agent,a.rawCount])):null,heartbeats:report.evidence?.agents?Object.fromEntries(report.evidence.agents.map(a=>[a.agent,a.lastHeartbeatAt])):null,lastHealth:report.status==='unavailable'||diagnosticMode?report.lastHealth??null:undefined}));
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv[2]);

