// #5787: report actual settled autonomous invocations and durable open
// accountability, not a historical actor count or a synthetic heartbeat.
// Four fixed owner reads and six bounded R2 receipts; no native DB operation.
import {classifyPriorityHeartbeat,classifyQualityHeartbeat,classifyFactoryHeartbeat,heartbeatIncidentForLane,readHeartbeatWatch} from "./recovery-heartbeat-watchdog.mjs";
import {readCoordinatorHealth,coordinatorHeartbeatForLane} from './recovery-coordinator-health-5787.mjs';
import {readQualityFactoryActivity,summarizeQualityFactoryActivity} from "./quality-factory-activity-5787.mjs";
import {readFactoryBoundaryActivity,summarizeFactoryBoundaryActivity} from "./factory-boundary-activity-5787.mjs";

import {readFactoryTerminalActivity} from "./factory-approval-queue.mjs";

const PROFILES=["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recpNlNn6U6eq0M9r","recgtK8Z7eNADNtVy"].sort();
const LANES=[
 ["asset_ready_ideas","Ideas & Asset Readiness"],
 ["stuck_production","Production"],
 ["failed","Failed"],
 ["past_due","Scheduling & Publishing / Past Due"]
];
const FRESH_MS=10*60_000;
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const time=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now?v:null;
const min=values=>values.length?Math.min(...values):null;
export function authorizedAgentActivityScope(profiles,filters={}){
 return Array.isArray(profiles)&&profiles.length===PROFILES.length&&
  [...profiles.map(p=>p?.id)].sort().join(",")===PROFILES.join(",")&&
  !filters.profileId&&!filters.platform&&!filters.outputType&&!filters.mode;
}
function nativeMetrics(lane,native){
 if(native?.status==="returned"&&lane==="asset_ready_ideas")return {examined:count(native.examined),queued:count(native.queued),errors:count(native.errors)};
 if(native?.status==="adapter_evaluated"&&lane==="stuck_production")return {examined:count(native.examined),attempted:count(native.attempted),confirmedPromoted:count(native.confirmedPromoted),deferred:count(native.deferred),scopeWithheld:count(native.scopeWithheld)};
 if(native?.status==="checked"&&lane==="failed")return {eligible:count(native.eligible),examined:count(native.examined),attempted:count(native.attempted),metadataRepaired:Array.isArray(native.metadataRepaired)?new Set(native.metadataRepaired).size:null,downstreamCompletionVerified:native.downstreamCompletionVerified===true};
 if(lane==="past_due"&&native?.status==="readiness_repaired")return {readinessRepaired:1};
 if(lane==="past_due"&&native?.status==="legacy_checked")return {eligible:count(native.eligible),committed:count(native.committed)};
 return {};
}
export function summarizePriorityActivity(lane,label,row,now){
 const actualOwner=["agent","legacy"].includes(row?.owner)?row.owner:null;
 const epoch=Number.isSafeInteger(row?.epoch)&&row.epoch>0?row.epoch:null;
 const receipt=row?.lastReceipt;
 const lastSlot=count(row?.lastSlot),receiptSlot=count(receipt?.slot),quarantinedSlot=count(row?.quarantinedSlot);
 const inFlight=Boolean(row?.inFlight);
 // Schema 2 intentionally preserves the historical quarantined slot forever.
 // A new, settled natural slot proves current activity without changing the
 // original quarantine, owner, epoch, scheduling authority, or native fence.
 const activeQuarantine=quarantinedSlot!==null&&(lastSlot===null||lastSlot<=quarantinedSlot);
 const historicalQuarantinedSlot=quarantinedSlot!==null&&!activeQuarantine?quarantinedSlot:null;
 const slotMatches=lastSlot!==null&&receiptSlot!==null&&
  (inFlight?receiptSlot<lastSlot:receiptSlot===lastSlot)&&
  (quarantinedSlot===null||receiptSlot>quarantinedSlot);
 // An old slot or previous owner's receipt must never prove current activity.
 const sameOwner=actualOwner&&epoch&&receipt?.owner===actualOwner&&receipt?.epoch===epoch&&slotMatches;
 const at=sameOwner?time(receipt.at,now):null;
 const fresh=at!==null&&now-at<FRESH_MS;
 const native=sameOwner&&receipt.outcome==="returned"?receipt.native:null;
 const code=typeof native?.status==="string"&&/^[a-z_]{1,70}$/.test(native.status)?native.status:null;
 const degraded=["unavailable","unverified","scan_unavailable","scope_or_health_unverified","busy"].includes(code);
 const state=!actualOwner||!epoch?"unavailable":activeQuarantine?"quarantined":
   inFlight?(row?.settlementRecoveryAvailable===true?"returned_receipt_awaiting_settlement":"in_flight_unsettled"):!at?"no_verified_invocation":!fresh?"stale":
   receipt.outcome!=="returned"||degraded?"blocked_or_degraded":"recent_settlement";
 return {id:lane,label,owner:actualOwner,epoch,mode:actualOwner==="agent"?"action_owner":actualOwner==="legacy"?"legacy_owner":"unknown",
   desiredOwner:row?.desired?.owner==="agent"||row?.desired?.owner==="legacy"?row.desired.owner:null,
   status:state,lastSettledAt:at,fresh,historicalQuarantinedSlot,receiptOutcome:at?receipt.outcome:null,nativeStatus:at?code:null,
   inFlightSince:inFlight?time(row.startedAt,now):null,
   recoveredSettlementSlot:count(row?.settlementReconciledSlot),lastDeadClaimReleaseAt:time(row?.deadClaim?.releasedAt,now),
   lastInvocation:at?nativeMetrics(lane,native):{},currentCaseOwnership:null,
   heartbeatAt:null,sourceVersion:null};
}
export function summarizeOverdueAccountability(ledger,now){
 if(!ledger||!Array.isArray(ledger.entries)||!Array.isArray(ledger.resolved))return null;
 const at=time(ledger.observedAt,now);
 if(at===null)return null;
 const unique=new Map(ledger.entries.map(e=>[e.id,e]));
 const entries=[...unique.values()];
 const oldest=min(entries.map(e=>time(e.firstSeen,now)).filter(v=>v!==null));
 // Entries are never removed because Home membership disappeared. The source
 // ledger independently seals verified exits; retained history is bounded.
 return {source:"durable_overdue_accountability",observedAt:at,fresh:now-at<FRESH_MS,
   open:entries.length,overdue:entries.filter(e=>e.state==="overdue").length,
   awaitingVerification:entries.filter(e=>e.state==="verification_required").length,
   oldestOpenSince:oldest,recentVerifiedExits:new Set(ledger.resolved.filter(e=>time(e.resolvedAt,now)!==null).map(e=>e.id)).size,
   historyLimit:32};
}
export async function readHomeAgentActivity(bucket,profiles,filters,now=Date.now(),
 {readOwner,readLedger,readQuality=readQualityFactoryActivity,readBoundary=readFactoryBoundaryActivity,readHeartbeat=readCoordinatorHealth,readFactoryTerminal=readFactoryTerminalActivity,readWatch=readHeartbeatWatch,onEvidence=null}={}){
 if(!authorizedAgentActivityScope(profiles,filters)||!bucket?.get||typeof readOwner!=="function"||typeof readLedger!=="function")return null;
 const [owners,ledger,quality,boundary,heartbeat,terminal,watch]=await Promise.all([
  Promise.all(LANES.map(([lane])=>Promise.resolve().then(()=>readOwner(bucket,lane)).catch(()=>null))),
  Promise.resolve().then(()=>readLedger(bucket,now)).catch(()=>null),
  Promise.resolve().then(()=>readQuality(bucket,now)).catch(()=>({unavailable:true})),
  Promise.resolve().then(()=>readBoundary(bucket,now)).catch(()=>null),
  Promise.resolve().then(()=>readHeartbeat(bucket,now)).catch(()=>({unavailable:true})),
  Promise.resolve().then(()=>readFactoryTerminal(bucket,now)).catch(()=>null),
  Promise.resolve().then(()=>readWatch(bucket,now)).catch(()=>null)
 ]);
 if(typeof onEvidence==="function")onEvidence({ledger:ledger?.ledger??null,boundary:boundary?.state??null,qualityState:quality?.state??null});
 const lanes=LANES.map(([lane,label],i)=>{
  const activity=summarizePriorityActivity(lane,label,owners[i],now);
  const live=coordinatorHeartbeatForLane(heartbeat?.state,lane,now);
  const observed=heartbeatIncidentForLane(watch,lane,classifyPriorityHeartbeat(live,{unavailable:heartbeat?.unavailable===true}));
  return {...activity,heartbeatAt:live?.heartbeatAt??null,coordinatorHealth:live??undefined,heartbeatHealth:observed};
 });
 lanes.find(x=>x.id==="past_due").currentCaseOwnership=summarizeOverdueAccountability(ledger?.ledger,now);
 const q=summarizeQualityFactoryActivity(quality?.state,now);
 const qWatch=watch?.state?.agents?.find(a=>a.id==="quality");
 const qualityPaused=qWatch?.status==="paused"&&(!q?.lastSettledAt||q.lastSettledAt<=qWatch.changedAt);
 const qHealth=heartbeatIncidentForLane(watch,"quality",classifyQualityHeartbeat(q,{disabled:qualityPaused,unavailable:quality?.unavailable===true}));
 const b=summarizeFactoryBoundaryActivity(boundary?.state,quality?.state,now);
 const fHealth=heartbeatIncidentForLane(watch,"factory",classifyFactoryHeartbeat(terminal));
 const fInv=terminal?.invocation;
 lanes.push({id:"quality",label:"Independent Quality Agent (scheduled lifecycle governance)",owner:q?"quality_agent":null,status:q?.status??"live_activity_unavailable",
   lastSettledAt:q?.lastSettledAt??null,lastSuccessfulScanAt:q?.lastSuccessfulScanAt??null,lastInvocation:q?.lastInvocation??{},
   sourceVersion:q?.sourceVersion??null,heartbeatAt:qHealth.heartbeatAt,heartbeatHealth:qHealth,currentCaseOwnership:null,observedRequestCases:q?.retainedCases??null,technicalEvidence:q?.retainedTechnicalEvidence??null,governance:q?.governance??null},
   {id:"factory",label:"Factory Agent (existing approval recovery and review accountability)",owner:fInv?"factory_approval_recovery":null,
    status:fInv?(fHealth.status==="healthy"?"recent_settlement":fHealth.status==="paused"?"paused":fHealth.status==="stale"?"stale":"blocked_or_degraded"):"separate_responsibility_not_verified",
    lastSettledAt:fInv?.settledAt??null,heartbeatAt:fHealth.heartbeatAt,heartbeatHealth:fHealth,lastInvocation:fInv??{},
    currentCaseOwnership:null,terminalRecovery:terminal,
    observedBy:q?"quality_agent":null,lastSuccessfulScanAt:q?.lastSuccessfulScanAt??null,verifiedBoundary:b});
 return {schema:1,scope:"all_four_authorized_profiles",observedAt:now,source:"durable_priority_admission_and_bounded_quality_evidence",lanes};
}
const metric=(label,count=null,tone="gray")=>({label,count,tone,drilldown:null});
const iso=v=>v===null?"unavailable":new Date(v).toISOString();
function laneExtra(lane){
 const stamp=lane.lastSettledAt===null?"no verified invocation":iso(lane.lastSettledAt);
 const label=lane.label+" — "+lane.status.replaceAll("_"," ")+"; owner "+(lane.owner||"unverified")+
  (lane.epoch?"/epoch "+lane.epoch:"")+"; last settled "+stamp+
  (lane.historicalQuarantinedSlot!==null&&lane.historicalQuarantinedSlot!==undefined?"; historical quarantined slot retained":"")+
  (lane.recoveredSettlementSlot!==null&&lane.recoveredSettlementSlot!==undefined?"; prior returned receipt reconciled":"")+
  (lane.lastDeadClaimReleaseAt?"; last dead-claim release "+iso(lane.lastDeadClaimReleaseAt):"");
 const heartbeat=lane.heartbeatHealth; const heartbeatText=heartbeat?"; "+(lane.id==="quality"?"scheduled Quality heartbeat":"coordinator heartbeat")+" "+iso(heartbeat.heartbeatAt)+" ("+heartbeat.status+"); next: "+heartbeat.nextAction.replaceAll("_"," ")+(heartbeat.detectedAt?"; detected "+iso(heartbeat.detectedAt):"")+(heartbeat.lastRecoveryAt?"; last verified heartbeat recovery "+iso(heartbeat.lastRecoveryAt):""):"";
 const n=lane.lastInvocation||{};
 const [suffix,value]=lane.id==="asset_ready_ideas"?["Ideas queued in last invocation",n.queued]:
  lane.id==="stuck_production"?["Promotions confirmed in last invocation",n.confirmedPromoted]:
  lane.id==="failed"?["Metadata repairs in last invocation (completion not verified)",n.metadataRepaired]:
  lane.id==="past_due"?["Open durable cases (latest recorded ledger)",lane.currentCaseOwnership?.open]:
  lane.id==="quality"?["Requests inspected in latest settled scan",n.examined]:
  lane.id==="factory"?["Unique output IDs in latest bounded native recovery evidence",lane.terminalRecovery?.uniqueOutputIds]:["",null];
 return metric(label+heartbeatText+(suffix?" — "+suffix:""),count(value),heartbeat&&["missing","stale","degraded","unavailable"].includes(heartbeat.status)?"amber":lane.status==="recent_settlement"?"blue":"gray");
}
export function attachHomeAgentActivity(data,activity){
 if(!activity||!Array.isArray(data?.panels))return data;
 return {...data,panels:data.panels.map(panel=>{
  if(panel.id!=="agents")return panel;
  const overdue=activity.lanes.find(l=>l.id==="past_due")?.currentCaseOwnership;
  const extras=activity.lanes.map(laneExtra);
  const quality=activity.lanes.find(l=>l.id==="quality");
  if(quality?.observedRequestCases) {
   const q=quality.observedRequestCases,n=quality.lastInvocation;
   extras.push(metric("Quality: repair-required requests in latest settled sample",count(n.repairRequired),"amber"),
    metric("Quality: verification-required requests in latest settled sample",count(n.verificationRequired),"amber"),
    metric("Quality: distinct requests retained pending independent exit proof"+(q.coverageLimited?" (capacity exceeded; incomplete coverage)":" (bounded sample, not global total)"),q.distinctRequests,"amber"),
    metric("Factory: requests observed past review in latest Quality sample (not independent QA clearance)",count(n.priorFactoryReview)),
    metric("Latest successful Quality/Factory sample: "+iso(quality.lastSuccessfulScanAt)));
  }
  const governance=quality?.governance;
  if(governance) {
   extras.push(metric("Overall Quality governance — "+(governance.fresh?"scheduled observation":"stale; current execution unverified")+" · "+iso(governance.checkedAt)));
   for(const stage of governance.stages)extras.push(metric("Quality oversight: "+stage.id.replaceAll("_"," ")+" — "+stage.status.replaceAll("_"," ")+"; "+stage.owner.replaceAll("_"," ")+"; "+stage.coverage.replaceAll("_"," "),
      governance.fresh?stage.count:null,stage.status==="observed_no_exception_in_scope"?"gray":"amber"));
   const independent=governance.independentVerification;
   if(independent){
    const p=independent.publication,f=independent.factory;
    extras.push(metric("Quality: distinct independently corroborated public publication receipts",p.published,"green"),
      metric("Quality: distinct independently corroborated TikTok inbox deliveries (not public posts)",p.deliveredToInbox,"green"),
      metric("Quality: additional immutable publication receipts awaiting independent check",p.remainingDistinctOutputs,"amber"),
      metric("Quality: distinct exact canonical plan and saved Factory milestones; not creative clearance",f.milestones.length,"green"),
      metric("Quality: exact fanout recovery milestones independently verified",f.milestones.filter(r=>r.fanoutResolutionVerified).length,"green"));
   }
   extras.push(metric("Quality: Facebook saved-session source — "+governance.savedFinish.status.replaceAll("_"," ")+"; actual source "+iso(governance.savedFinish.sourceCheckedAt),
      governance.fresh?governance.savedFinish.pending.length:null,"amber"));
  }
  const technical=quality?.technicalEvidence;
  if(technical)extras.push(metric("Quality: distinct retained output IDs with independent render-byte evidence (not creative clearance)",technical.uniqueOutputIds),
    metric("Quality: current sampled output IDs matching independent render-byte evidence",count(quality.lastInvocation?.currentSampleTechnicalOutputIds)));
  const boundary=activity.lanes.find(l=>l.id==="factory")?.verifiedBoundary;
  const terminal=activity.lanes.find(l=>l.id==="factory")?.terminalRecovery;
  if(terminal?.invocation)extras.push(metric("Factory Agent: exact native scheduled recovery settlement, not downstream clearance",count(terminal.invocation.dispatchedProfiles)),
    metric("Factory Agent: terminal probes attempted in latest invocation",count(terminal.invocation.terminalAttempts)));
  if(terminal)extras.push(metric("Factory: verified prior approval or retirement dispositions (latest 24 unique output IDs)",terminal.verifiedPriorDisposition,"green"),
   metric("Factory: retry queued, downstream completion not verified",terminal.retryQueued),
   metric("Factory: unresolved or routed, not a verified clearance",terminal.unresolvedOrRouted,"amber"));
  if(boundary)extras.push(metric("Factory: distinct requests with verified saved-plan boundary (last 32 retained)",boundary.distinctRequests,"green"),
   metric("Factory: unique output IDs in retained boundary proofs (not retry attempts)",boundary.uniqueOutputIds,"green"),
   metric("Quality: previously observed requests with later saved-plan boundary evidence (not independent QA clearance)",boundary.observedQualityRequestsWithLaterBoundaryReadback),
   metric("Shared exact output IDs in current technical and later saved-plan observations (not full QA clearance)",count(boundary.technicalAndSavedPlanOutputIds)),
   metric("Latest verified saved-plan boundary: "+iso(boundary.latestVerifiedAt)));
  if(overdue)extras.push(metric("Past Due awaiting independent verification",overdue.awaitingVerification,"amber"),
    metric("Past Due recently verified exits (up to 32 retained)",overdue.recentVerifiedExits,"green"),
    metric("Oldest open Past Due case: "+iso(overdue.oldestOpenSince)+"; ledger observed "+iso(overdue.observedAt)));
  return {...panel,title:"Individual Agent Activity",note:panel.note+" Separate latest operational evidence below is all four authorized profiles. Coordinator heartbeats are independent of native settlements; Quality uses only its actual scheduled scan settlement. Missing or stale heartbeat never authorizes native work replay; and queued or repaired work is not independently verified downstream completion. Quality findings retain request identity across samples; exact independently matched publication and handoff milestones are reported separately from unresolved request identities; Factory natural approval-recovery settlement is separate from historical terminal outcomes and independent downstream verification.",extras,agentActivity:activity};
 })};
}



