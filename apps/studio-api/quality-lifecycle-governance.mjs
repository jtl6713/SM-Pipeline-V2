import {IDEA_ARMING_EVENTS_KEY,HANDOFF_PROOF_KEY,verifyIdeaAdmissionEvents} from "./idea-admission-event-evidence.mjs";
import {MAX_PUBLICATION_RECEIPT_READS,archiveIndependentPublication,verifyIndependentPublication,validIndependentPublication,verifyIndependentFactory,validIndependentFactory} from "./quality-independent-resolution.mjs";
// Independent Quality Agent governance; only existing R2 evidence. No native
// admission, publishing, DB reads, media download, lease change or extra cron.
export const GOVERNANCE_PROFILES=Object.freeze(["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recpNlNn6U6eq0M9r","recgtK8Z7eNADNtVy"].sort());
const NATIVE_OWNER_IDS=["asset_ready_ideas","stuck_production","failed","past_due"];
const OWNER_IDS=[...NATIVE_OWNER_IDS,"factory_approval_recovery"];
const MINUTE=60000,FRESH=10*MINUTE,MAX_PENDING=32;
const READY="studio/state/ready-production/v1/last-run.json";
const SAVED="studio/state/fbs3-saved-finish-cron-v1.json";
const PROJECTION="studio/recovery/factory-projection-5787.v1.json";
const CAPS={
 ...Object.fromEntries(NATIVE_OWNER_IDS.map(id=>["studio/state/recovery-4874/priority-admission-v1/"+id+".json",16384])),
 "studio/state/recovery-4874/overdue-accountability-v1.json":131072,
 "studio/recovery/quality-factory-activity-5787.v1.json":98304,
 "studio/recovery/factory-boundary-activity-5787.v1.json":40960,
 "studio/recovery/coordinator-heartbeats-5787.v1.json":8192,
 "studio/state/recovery-4874/factory-terminal-recovery-5787.v1.json":8192,
 "studio/recovery/agent-heartbeat-watchdog.v1.json":8192,
 [READY]:32768,[SAVED]:8192,[PROJECTION]:24576,[IDEA_ARMING_EVENTS_KEY]:32768,[HANDOFF_PROOF_KEY]:49152
};
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const stamp=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now?v:null;
const code=v=>typeof v==="string"&&/^[a-z0-9_]{1,70}$/.test(v)?v:null;
const recent=(at,now,max=FRESH)=>stamp(at,now)!==null&&now-at<max;
const isoMs=(v,now)=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(v)?stamp(Date.parse(v),now):null;
const record=v=>typeof v==="string"&&/^rec[A-Za-z0-9]{14}$/.test(v);
const unique=x=>new Set(x).size===x.length;
const scope=GOVERNANCE_PROFILES.join(",");
export const GOVERNANCE_STAGE_IDS=Object.freeze(["asset_arming","idea_to_production","production","factory_review","factory_approval","approved_unscheduled","past_due","publishing_in_flight","failed","delivery_verification","publication_hold","owner_handoff"]);
// One correction owner per lifecycle checkpoint; Quality verifies across all
// five. Human consent, exact provider and native mutation fences are unchanged.
export const GOVERNANCE_STAGE_OWNERS=Object.freeze({
 asset_arming:"asset_ready_ideas",idea_to_production:"asset_ready_ideas",
 production:"stuck_production",factory_review:"factory_approval_recovery",factory_approval:"factory_approval_recovery",
 approved_unscheduled:"past_due",past_due:"past_due",publishing_in_flight:"past_due",
 failed:"failed",delivery_verification:"past_due",publication_hold:"past_due",owner_handoff:"past_due"
});
// Wrap only the fixed already-existing receipt reads used by this QA cycle.
// The R2 size cap is checked before decoding; missing/oversize is unknown.
export function governanceReadBucket(bucket){
 let calls=0,bytes=0;
 const used=new Set();let resolutionReads=0;
 return {get:async key=>{
  const exactResolution=/^studio\/state\/recovery-4874\/overdue-resolutions-v1\/rec[A-Za-z0-9]{14}\/[0-9]{13}\.json$/.test(key);
  const cap=CAPS[key]??(exactResolution&&resolutionReads<MAX_PUBLICATION_RECEIPT_READS?8192:null)??(/^studio\/state\/home-dashboard-v3\/[a-f0-9]{64}\/head\.json$/.test(key)?524288:null);
  if(!cap||used.has(key)||calls>=16+MAX_PUBLICATION_RECEIPT_READS||!exactResolution&&calls-resolutionReads>=16)throw Error("quality_governance_read_budget");
  used.add(key);calls++;if(exactResolution)resolutionReads++;
  const object=await bucket.get(key);
  if(!object)return null;
  if(!Number.isSafeInteger(object.size)||object.size<0||object.size>cap)throw Error("quality_governance_receipt_size");
  bytes+=object.size;
  return object;
 },budget:()=>({r2Reads:calls,r2Bytes:bytes,supabaseReads:0,providerWrites:0})};
}
const safe=async fn=>{try{return await fn();}catch{return null;}};
const boundedObject=async(bucket,key)=>{const obj=await bucket.get(key);return obj?await obj.json():null;};
function homeMetrics(head,now){
 if(head?.schema!==1||head.scope!==scope||!recent(head.observedAt,now)||!Array.isArray(head.aggregate?.panels))return {status:"unavailable_or_stale",observedAt:stamp(head?.observedAt,now),counts:{}};
 const metrics=new Map();
 for(const panel of head.aggregate.panels){
  for(const row of [panel.total,...(panel.segments??[]),...(panel.points??[]),...(panel.extras??[])])
   if(row?.drilldown?.metricId&&count(row.count)!==null)metrics.set(row.drilldown.metricId,row.count);
 }
 const val=k=>metrics.get(k)??null;
 const sum=(...keys)=>keys.every(k=>val(k)!==null)?keys.reduce((x,k)=>x+val(k),0):null;
 return {status:"observed",observedAt:head.observedAt,counts:{
  ideas:val("ideas.total"),readyIdeasStalled:count(head.agentAttention?.ideas),production:val("production.total"),
  productionStalled:count(head.agentAttention?.production),factoryReview:val("factory.approval"),
  factoryPackageExceptions:sum("factory.stage.2","factory.stage.3","factory.stage.4"),
  failed:val("attention.failed"),approvedUnscheduled:val("attention.no_date"),pastDue:val("attention.past_due"),
  publishingInProgress:val("publishing.3"),publishConfirmation:val("publishing.6"),publishingHolds:val("publishing.5"),scheduled:val("publishing.0"),
  ownerAction:val("attention.manual"),incompletePublicationEvidence:val("performance.publication.incomplete")
 }};
}
function admissionEvidence(raw,now){
 if(raw?.schema!=="studio.ready-production.cron.1"||!Array.isArray(raw.recent_canonical_admissions)||raw.recent_canonical_admissions.length>16)return {status:"not_observed",observed:0,within60s:0,late:0};
 const rows=raw.recent_canonical_admissions;
 if(!rows.every(r=>record(r?.idea_id)&&record(r.request_id)&&record(r.content_item_id)&&
   isoMs(r.fully_armed_at,now)!==null&&isoMs(r.entered_production_at,now)!==null&&
   Date.parse(r.fully_armed_at)<=Date.parse(r.entered_production_at)&&count(r.output_count)>0&&r.output_count<=20)
  ||!["idea_id","request_id","content_item_id"].every(k=>unique(rows.map(r=>r[k]))))return {status:"unverified",observed:0,within60s:0,late:0};
 // Date.parse is millisecond resolution: exactly 60000 is late; do not count
 // near-boundary submillisecond cases as an SLA pass without exact proof.
 const elapsed=rows.map(r=>Date.parse(r.entered_production_at)-Date.parse(r.fully_armed_at));
 return {status:rows.length?"bounded_canonical_receipts":"not_observed",observed:rows.length,within60s:elapsed.filter(v=>v<59999).length,
  late:elapsed.filter(v=>v>=60001).length,boundaryUncertain:elapsed.filter(v=>v>=59999&&v<=60000).length};
}
export function savedFinishEvidence(raw,now){
 const at=isoMs(raw?.checked_at,now),scheduled=isoMs(raw?.scheduled_at,now);
 const validClock=at!==null&&scheduled!==null&&new Date(scheduled).getUTCMinutes()%5===1&&at>=scheduled&&at-scheduled<=10*MINUTE;
 if(!validClock||raw?.version!==1||raw.status!=="returned"||!Array.isArray(raw.results)||raw.results.length!==2||
  !raw.results.every((r,i)=>r?.mode===["poll","finish"][i]&&count(r.scanned)!==null&&r.scanned<=4&&code(r.status)!==null))
  return {status:"unverified",sourceCheckedAt:validClock?at:null,sourceScheduledAt:validClock?scheduled:null,candidates:[],providerCompletionVerified:false};
 const candidates=raw.results.filter(r=>Number.isSafeInteger(r.output_id)&&r.output_id>0).map(r=>({outputNumber:r.output_id,mode:r.mode,status:r.status,sourceCheckedAt:at}));
 const status=now-at>=6*60*MINUTE?"visibility_escalation_required":now-at>=15*MINUTE?"stale":raw.results.every(r=>r.status==="no_eligible_candidate")?"fresh_no_candidate_observed":"fresh_candidate_or_unresolved";
 return {status,sourceCheckedAt:at,sourceScheduledAt:scheduled,pollScanned:raw.results[0].scanned,finishScanned:raw.results[1].scanned,candidates,providerCompletionVerified:false};
}
function projectionEvidence(raw,now){
 if(raw?.schema!==1||raw.source!=="authenticated_factory_desk_needs_eyes"||stamp(raw.observedAt,now)===null||
  count(raw.positiveCount)===null||!Array.isArray(raw.sample)||raw.sample.length!==Math.min(raw.positiveCount,64)||
  !raw.sample.every(r=>record(r?.recordId)&&record(r.requestId)&&count(r.outputNumber)>0)||!unique(raw.sample.map(r=>r.recordId)))
  return {status:"unavailable",observedAt:null,positiveCards:null};
 return {status:recent(raw.observedAt,now)?"positive_server_membership":"stale",observedAt:raw.observedAt,positiveCards:raw.positiveCount,coverageLimited:raw.positiveCount>64};
}
function ownerEvidence(activity,now){
 return OWNER_IDS.map(id=>{
  const row=activity?.lanes?.find(l=>l.id===(id==="factory_approval_recovery"?"factory":id));
  const at=stamp(row?.lastSettledAt,now),heartbeat=stamp(row?.heartbeatAt,now);
  const owner=["agent","legacy","factory_approval_recovery"].includes(row?.owner)?row.owner:null;
  const state=code(row?.status)??"unavailable",health=code(row?.heartbeatHealth?.status)??"unavailable";
  const fresh=(owner==="agent"||id==="factory_approval_recovery"&&owner===id)&&state==="recent_settlement"&&recent(at,now)&&health==="healthy"&&recent(heartbeat,now);
  return {id,owner,epoch:count(row?.epoch),settledAt:at,heartbeatAt:heartbeat,state,health,
    nativeStatus:code(row?.nativeStatus),lastInvocation:Object.fromEntries(["examined","queued","errors","attempted","confirmedPromoted","deferred","scopeWithheld","eligible","metadataRepaired","readinessRepaired","committed","indexedJobs","historicalJobs","dispatchedProfiles","receiptChecks","terminalAttempts","terminalReturns"].map(k=>[k,count(row?.lastInvocation?.[k])])),
    status:fresh?"observed":"attention_required",nextAction:fresh?"verify_downstream_outcome":"inspect_existing_owner_claim_and_heartbeat"};
 });
}
function stage(id,owner,n,unit,evidenceAt,ownerObserved,action,coverage){
 return {id,owner,count:count(n),unit,evidenceAt,status:n===null||!ownerObserved?"verification_required":n>0?"attention_required":"observed_no_exception_in_scope",nextAction:action,coverage};
}
export function evaluateQualityGovernance({activity,head,ready,saved,projection,report,receipt,budget,publicationVerification,factoryVerification,armingEvents,handoffProof},now){
 const home=homeMetrics(head,now),c=home.counts,a=ownerEvidence(activity,now),actual=id=>a.find(x=>x.id===id)?.status==="observed",
  factory=activity?.lanes?.find(x=>x.id==="factory"),overdue=activity?.lanes?.find(x=>x.id==="past_due")?.currentCaseOwnership;
 const savedFinish=savedFinishEvidence(saved,now),admission=admissionEvidence(ready,now),factoryProjection=projectionEvidence(projection,now);
 admission.eventDriven=verifyIdeaAdmissionEvents(armingEvents,handoffProof,now,GOVERNANCE_PROFILES);
 const q=receipt?.status==="checked"&&report?.status==="ok"?{status:"checked",scanned:count(report.scanned),repairRequired:count(report.incomplete_count),verificationRequired:count(report.verification_required_count)}:{status:"unavailable",scanned:null,repairRequired:null,verificationRequired:null};
 const h=home.observedAt,hasHome=home.status==="observed",fAt=stamp(factory?.terminalRecovery?.latestAt,now),oAt=stamp(overdue?.observedAt,now);
 const eventIssues=admission.eventDriven.overdueUnverified;
 const stages=[
  stage("asset_arming","asset_ready_ideas",a.find(x=>x.id==="asset_ready_ideas")?.lastInvocation.errors??null,"observed_errors",a.find(x=>x.id==="asset_ready_ideas")?.settledAt??null,actual("asset_ready_ideas"),"inspect_existing_arming_eligibility_and_missing_media_evidence","native_scan_errors_not_exhaustive_arming_failure_inventory"),
  stage("idea_to_production","asset_ready_ideas",eventIssues?Math.max(c.readyIdeasStalled??0,eventIssues):c.readyIdeasStalled??null,"ideas",h,hasHome&&actual("asset_ready_ideas"),"verify_exact_armed_to_production_receipt","home_stall_heuristic_not_canonical_sla"),
  stage("production","stuck_production",c.productionStalled??null,"outputs",h,hasHome&&actual("stuck_production")&&q.status==="checked","verify_saved_plan_render_transfer_qa_factory_boundary","home_stall_heuristic_and_bounded_quality_sample"),
  stage("factory_review","factory_approval_recovery",c.factoryPackageExceptions??null,"outputs",h,hasHome&&q.status==="checked"&&actual("factory_approval_recovery"),"reconcile_technical_package_and_actual_factory_visibility","package_readiness_partition_not_human_review"),
  stage("factory_approval","factory_approval_recovery",count(factory?.terminalRecovery?.unresolvedOrRouted),"outputs",fAt,recent(fAt,now)&&actual("factory_approval_recovery"),"reconcile_original_approval_transaction_no_owner_approval","bounded_terminal_recovery_history_not_global_inventory"),
  stage("approved_unscheduled","past_due",c.approvedUnscheduled??null,"outputs",h,hasHome&&actual("past_due"),"verify_committed_approval_and_atomic_mae_booking","home_approved_missing_date"),
  stage("past_due","past_due",c.pastDue??null,"outputs",h,hasHome&&actual("past_due"),"reconcile_provider_and_original_reservation_before_retry","home_approved_past_due"),
  stage("publishing_in_flight","past_due",c.publishConfirmation??null,"outputs",h,hasHome&&actual("past_due"),"verify_existing_session_and_provider_status_no_duplicate_publish","home_other_or_confirmation_required_in_flight_age_not_instrumented"),
  stage("failed","failed",c.failed??null,"outputs",h,hasHome&&actual("failed"),"classify_explicit_failure_at_any_stage_and_verify_downstream","home_unpublished_failures"),
  stage("delivery_verification","past_due",count(overdue?.awaitingVerification),"outputs",oAt,recent(oAt,now)&&actual("past_due"),"verify_existing_provider_or_inbox_receipt_no_replay","durable_overdue_accountability_not_all_publications"),
  stage("publication_hold","past_due",c.publishingHolds??null,"outputs",h,hasHome&&actual("past_due"),"distinguish_valid_owner_holds_from_stale_technical_holds_never_release_owner_holds","home_publishing_hold_inventory_not_automatically_a_defect"),
  stage("owner_handoff","past_due",c.ownerAction??null,"outputs",h,hasHome&&actual("past_due"),"preserve_human_decision_holds_and_tiktok_inbox_boundary","home_owner_action_not_exhaustive_tiktok_receipt_feed")
 ];
 return {schema:2,owner:"quality_agent",checkedAt:now,scope:"all_four_profiles",status:"governance_observed_not_clearance",agents:a,stages,home,admission,
  qualitySample:q,factoryProjection,factoryBoundary:{latestVerifiedAt:stamp(factory?.verifiedBoundary?.latestVerifiedAt,now),uniqueOutputIds:count(factory?.verifiedBoundary?.uniqueOutputIds)},
  overdue:{observedAt:oAt,open:count(overdue?.open),awaitingVerification:count(overdue?.awaitingVerification),recentVerifiedExits:count(overdue?.recentVerifiedExits)},
  savedFinish,budget,coverageComplete:false,mutationAuthority:false,
  independentVerification:{publication:publicationVerification??{source:"independent_immutable_publication_receipt",status:"source_unavailable",attempted:0,verifiedThisCycle:0,distinctSourceOutputs:0,remainingDistinctOutputs:0,verified:[],retry:[],capacityLimited:false,providerLookupPerformed:false,published:0,deliveredToInbox:0},
  factory:factoryVerification??{source:"independent_canonical_plan_and_saved_boundary",milestones:[],distinctCurrent:0,verifiedThisCycle:0,capacityLimited:false,creativeClearance:false}}};
}
export async function collectQualityGovernance(bucket,{readActivity,readHome,report,receipt,fanoutObservations,clock=Date.now}){
 const bounded=governanceReadBucket(bucket),now=clock();let sources={};
 const [activity,head,ready,saved,projection,armingEvents,handoffProof]=await Promise.all([
  safe(()=>readActivity(bounded,now,value=>{sources=value??{};})),safe(()=>readHome(bounded,now)),
  safe(()=>boundedObject(bounded,READY)),safe(()=>boundedObject(bounded,SAVED)),safe(()=>boundedObject(bounded,PROJECTION)),safe(()=>boundedObject(bounded,IDEA_ARMING_EVENTS_KEY)),safe(()=>boundedObject(bounded,HANDOFF_PROOF_KEY))
 ]);
 const at=clock(),prior=sources.qualityState?.governance?.independentVerification;
 const publicationVerification=await verifyIndependentPublication({ledger:sources.ledger,prior:prior?.publication,bucket:bounded,archive:proof=>archiveIndependentPublication(bucket,proof,at),now:at});
 const factoryVerification=verifyIndependentFactory({observations:fanoutObservations,prior:prior?.factory,boundary:sources.boundary,
  projection,qualityState:sources.qualityState,now:at});
 return evaluateQualityGovernance({activity,head,ready,saved,projection,report,receipt,budget:bounded.budget(),publicationVerification,factoryVerification,armingEvents,handoffProof},clock());
}
// Carry exact observed candidate signals across idle/missing cycles. They can
// only be closed using independent same-session canonical/provider evidence,
// never due to a no-candidate scan, a returned call, or an old output number.
function retainIndependentEvidence(previous,next){
 if(!previous?.independentVerification)return next.independentVerification;
 const old=previous.independentVerification,p=next.independentVerification.publication,f=next.independentVerification.factory;
 const verified=new Map(old.publication.verified.map(r=>[r.id,r]));
 let publicationCapacity=p.capacityLimited;
 // The current invocation only removes exact historical revisions for which
 // immutable archive acknowledgement was obtained; do not resurrect them
 // from the older CAS state or remove a concurrently newer proof.
 for(const r of p.archived??[]){const prior=verified.get(r.id);if(prior?.checkedAt===r.checkedAt&&prior.verifiedAt===r.verifiedAt)verified.delete(r.id);}
 for(const r of p.verified){const prior=verified.get(r.id);if(prior?.checkedAt>=r.checkedAt)continue;
  if(!prior&&verified.size>=80){publicationCapacity=true;continue;}verified.set(r.id,r);}
 const publication=[...verified.values()];
 const retries=new Map(old.publication.retry.filter(r=>r.retryAfter>next.checkedAt).map(r=>[r.id,r]));
 for(const r of p.retry)if(retries.has(r.id)||retries.size<80)retries.set(r.id,r);
 for(const r of publication)if(retries.get(r.id)?.checkedAt<=r.checkedAt)retries.delete(r.id);
 const milestones=new Map(old.factory.milestones.map(r=>[r.requestId,r]));
 let factoryCapacity=old.factory.capacityLimited||f.capacityLimited;
 for(const r of f.milestones){const prior=milestones.get(r.requestId);if(prior?.verifiedAt>=r.verifiedAt)continue;
  if(!prior&&milestones.size>=128){factoryCapacity=true;continue;}milestones.set(r.requestId,r);}
 return {publication:{...p,verified:publication,retry:[...retries.values()],capacityLimited:publicationCapacity,
  published:publication.filter(r=>r.disposition==="published").length,deliveredToInbox:publication.filter(r=>r.disposition==="delivered_to_inbox").length,
  // The new cycle's read counts describe that invocation, not CAS merge retries.
  verifiedThisCycle:p.verifiedThisCycle},
  factory:{...f,milestones:[...milestones.values()],capacityLimited:factoryCapacity}};
}
export function retainGovernance(previous,next){
 if(!next)return previous??null;
 const pending=new Map((previous?.savedFinish?.pending??[]).map(r=>[r.outputNumber,r]));
 let capacityLimited=previous?.savedFinish?.capacityLimited===true;
 for(const r of next.savedFinish.candidates){
  const old=pending.get(r.outputNumber);
  if(old&&old.sourceCheckedAt>=r.sourceCheckedAt)continue;
  if(!old&&pending.size>=MAX_PENDING){capacityLimited=true;continue;}
  pending.set(r.outputNumber,{...r,firstSeen:old?.firstSeen??r.sourceCheckedAt,disposition:"requires_exact_independent_provider_and_canonical_proof"});
 }
 return {...next,...(next.schema===2?{independentVerification:retainIndependentEvidence(previous,next)}:{}),savedFinish:{...next.savedFinish,pending:[...pending.values()],capacityLimited,
  nextAction:pending.size?"existing_owner_exact_saved_session_reconciliation":next.savedFinish.status==="fresh_no_candidate_observed"?"await_natural_candidate":"inspect_existing_source_visibility_no_replay"}};
}
export function validQualityGovernance(g,now){
 return [1,2].includes(g?.schema)&&g.owner==="quality_agent"&&stamp(g.checkedAt,now)!==null&&g.scope==="all_four_profiles"&&
  g.status==="governance_observed_not_clearance"&&g.coverageComplete===false&&g.mutationAuthority===false&&
  Array.isArray(g.agents)&&g.agents.length===(g.schema===1?NATIVE_OWNER_IDS.length:OWNER_IDS.length)&&g.agents.every(a=>(g.schema===1?NATIVE_OWNER_IDS:OWNER_IDS).includes(a?.id)&&["observed","attention_required"].includes(a.status))&&unique(g.agents.map(a=>a.id))&&
  Array.isArray(g.stages)&&g.stages.length===GOVERNANCE_STAGE_IDS.length&&g.stages.every(s=>GOVERNANCE_STAGE_IDS.includes(s?.id)&&["verification_required","attention_required","observed_no_exception_in_scope"].includes(s.status)&&(s.count===null||count(s.count)!==null)&&(g.schema===1?typeof s.owner==="string":s.owner===GOVERNANCE_STAGE_OWNERS[s.id])&&typeof s.coverage==="string"&&(s.evidenceAt===null||stamp(s.evidenceAt,g.checkedAt)!==null))&&unique(g.stages.map(s=>s.id))&&
  g.savedFinish?.providerCompletionVerified===false&&Array.isArray(g.savedFinish.candidates)&&g.savedFinish.candidates.length<=2&&
  Array.isArray(g.savedFinish.pending)&&g.savedFinish.pending.length<=MAX_PENDING&&unique(g.savedFinish.pending.map(r=>r.outputNumber))&&
  g.savedFinish.pending.every(r=>count(r?.outputNumber)>0&&stamp(r.sourceCheckedAt,g.checkedAt)!==null&&stamp(r.firstSeen,r.sourceCheckedAt)!==null)&&
  Number.isSafeInteger(g.budget?.r2Reads)&&g.budget.r2Reads>=0&&g.budget.r2Reads<=16+MAX_PUBLICATION_RECEIPT_READS&&count(g.budget?.r2Bytes)!==null&&g.budget.supabaseReads===0&&g.budget.providerWrites===0&&
  (g.schema===1||(validIndependentPublication(g.independentVerification?.publication,g.checkedAt)&&validIndependentFactory(g.independentVerification?.factory,g.checkedAt)));
}
