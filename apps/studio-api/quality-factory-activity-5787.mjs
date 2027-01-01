/** #5787: compact observed Quality scan evidence, no DB reads or action authority. */
import {retainGovernance,validQualityGovernance} from "./quality-lifecycle-governance.mjs";
export const QUALITY_ACTIVITY_KEY="studio/recovery/quality-factory-activity-5787.v1.json";
const CAP=128, FRESH_MS=10*60_000, TECHNICAL_CAP=32;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const JOB=/^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
const TECHNICAL_REASONS=new Set(['independent_preview_sha256_match','independent_shared_preview_sha256_match']);
const RECORD=/^rec[A-Za-z0-9]{14}$/;
const OWNER_ID=/^(?:rec[A-Za-z0-9]{14}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const STATUS=new Set(["repair_required","blocked","verification_required","unavailable","in_progress","past_factory_review","awaiting_human_factory_approval","excluded_test"]);
const OPEN=new Set(["repair_required","blocked","verification_required","unavailable"]);
const STAGE=new Set(["plan","fanout","produce","media","holds","factory","publish","verification","approval","complete"]);
const code=(value,allowed)=>allowed.has(value)?value:"unknown";
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=80?v:null;
const time=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const safeAt=(value,now)=>{const at=Date.parse(value);return time(at,now)?at:null;};
const key=r=>r.requestId+":"+String(r.contentId??"unlinked");
const REVIEW_OWNER=new Set(["stuck_production","failed","factory_approval_recovery","quality_agent"]);
const reviewOwner=stage=>["plan","fanout","produce"].includes(stage)?"stuck_production":stage==="publish"?"failed":["media","factory","verification","approval"].includes(stage)?"factory_approval_recovery":"quality_agent";
const REVIEW_STATUS=new Set(["exact_identity_unverified","open_or_blocked","progress_requires_independent_proof","independent_fanout_stage_verified"]);
// Fair oldest-first round over the durable case identities. Uninspected
// cases come first; a later sweep revisits the oldest completed inspection.
export function selectRetainedQualityCases(state,limit,{now=Date.now(),minReinspectionAge=0,uninspectedOnly=false}={}){
 const n=Math.max(0,Math.min(8,Number(limit)||0)),selected=[],ids=new Set();
 for(const c of [...(state?.cases??[])].sort((a,b)=>(a.lastReinspectionAt??0)-(b.lastReinspectionAt??0)||a.firstSeen-b.firstSeen||key(a).localeCompare(key(b)))){
  if(selected.length>=n)break;
  if(ids.has(c.requestId)||c.lastReinspectionAt&&(uninspectedOnly||now-c.lastReinspectionAt<minReinspectionAge))continue;
  ids.add(c.requestId);selected.push({requestId:c.requestId,contentId:c.contentId??null});
 }
 return selected;
}
// Technical Production incidents have a separate active inspection cadence.
// Historical proof follow-up remains fair; a retry cap is not a 24-hour hold.
export function selectOverdueProductionCases(state,now=Date.now()){
 const cases=state?.cases??[];
 return cases.filter(c=>OPEN.has(c.lastStatus)&&["plan","fanout","produce"].includes(c.lastStage)&&
    now-c.firstSeen>=30*60_000&&(!c.lastReinspectionAt||now-c.lastReinspectionAt>=15*60_000)&&
    cases.filter(x=>x.requestId===c.requestId).length===1)
  .sort((a,b)=>(a.lastReinspectionAt??0)-(b.lastReinspectionAt??0)||a.firstSeen-b.firstSeen||key(a).localeCompare(key(b))).slice(0,2)
  .map(c=>({requestId:c.requestId,contentId:c.contentId??null}));
}
// New positive server membership is an evidence event, not a case exit.
// Use one existing exact scan slot before the 24-hour history sweep, never
// infer absence from the bounded sample or consume an unmatched identity.
export function selectPositiveFactoryProjectionTargets(state,projection,now=Date.now()){
 if(projection?.schema!==1||projection.source!=="authenticated_factory_desk_needs_eyes"||!time(projection.observedAt,now)||
  !Number.isSafeInteger(projection.positiveCount)||projection.positiveCount<0||!Array.isArray(projection.sample)||
  projection.sample.length!==Math.min(projection.positiveCount,64)||new Set(projection.sample.map(r=>r?.recordId)).size!==projection.sample.length||
  !projection.sample.every(r=>RECORD.test(r?.recordId||"")&&RECORD.test(r.requestId||"")&&Number.isSafeInteger(r.outputNumber)&&r.outputNumber>0&&time(r.rowUpdatedAt,projection.observedAt)))return [];
 const requestIds=new Set(projection.sample.map(r=>r.requestId));
 const cases=Array.isArray(state?.cases)?state.cases:[];
 const candidates=cases.filter(c=>requestIds.has(c.requestId)&&UUID.test(c.contentId||"")&&
  cases.filter(x=>x.requestId===c.requestId).length===1&&time(c.firstSeen,projection.observedAt)&&
  (!c.lastBlockingAt||c.lastBlockingAt<=projection.observedAt)&&(!c.lastReinspectionAt||c.lastReinspectionAt<projection.observedAt)&&
  !state.governance?.independentVerification?.factory?.milestones?.some(m=>m.requestId===c.requestId&&m.contentId===c.contentId&&m.factoryVisibilityVerified===true&&m.verifiedAt>=projection.observedAt));
 return candidates.sort((a,b)=>(a.lastReinspectionAt??0)-(b.lastReinspectionAt??0)||a.firstSeen-b.firstSeen||a.requestId.localeCompare(b.requestId)).slice(0,1).map(c=>({requestId:c.requestId,contentId:c.contentId}));
}
function observedCases(report) {
 if(report?.status!=="ok"||!Array.isArray(report.reports)||report.reports.length>8||report.scanned!==report.reports.length)return null;
 const result=[];
 for(const r of report.reports) {
  if(!RECORD.test(r?.request_id||"")||!STATUS.has(r.status))return null;
  if(r.content_item_id!=null&&!OWNER_ID.test(r.content_item_id))return null;
  result.push({requestId:r.request_id,contentId:r.content_item_id??null,status:r.status,stage:code(r.stage,STAGE)});
 }
 if(new Set(result.map(r=>r.requestId)).size!==result.length)return null;
 return result;
}
const validTechnical=(p,now)=>UUID.test(p?.outputId||"")&&UUID.test(p?.claimId||"")&&JOB.test(p?.jobId||"")&&time(p.verifiedAt,now)&&TECHNICAL_REASONS.has(p.reason);
const technicalKey=p=>p.outputId+":"+p.jobId;
function technicalProof(result,at){
 if(result?.status!=="technical_verified"||result.preview_bytes_verified!==true||result.publishing_authorized!==false)return null;
 const proof={outputId:result.output_id,claimId:result.claim_id,jobId:result.job_id,reason:result.reason,verifiedAt:at};
 return validTechnical(proof,at)?proof:null;
}
function validState(v,now) {
 return v?.schema===1&&(v.governance===undefined||validQualityGovernance(v.governance,v.lastAttempt?.settledAt))&&time(v.lastAttempt?.settledAt,now)&&time(v.lastAttempt?.startedAt,v.lastAttempt.settledAt)&&
  ["checked","unavailable"].includes(v.lastAttempt.status)&&Array.isArray(v.cases)&&v.cases.length<=CAP&&
  v.cases.every(c=>RECORD.test(c.requestId)&&(c.planIdentity===undefined||typeof c.planIdentity==="string"&&/^[a-f0-9]{64}$/.test(c.planIdentity))&&(!c.contentId||OWNER_ID.test(c.contentId))&&OPEN.has(c.firstStatus)&&
   STATUS.has(c.lastStatus)&&(c.lastReinspectionAt===undefined&&c.reinspectionStatus===undefined||time(c.lastReinspectionAt,now)&&c.lastReinspectionAt>=c.firstSeen&&REVIEW_STATUS.has(c.reinspectionStatus)&&(c.reinspectionOwner===undefined||REVIEW_OWNER.has(c.reinspectionOwner)))&&time(c.firstSeen,now)&&time(c.lastSeen,now)&&c.lastSeen>=c.firstSeen&&
   (c.lastBlockingAt===undefined||(time(c.lastBlockingAt,c.lastSeen)&&c.lastBlockingAt>=c.firstSeen&&(STAGE.has(c.lastBlockingStage)||c.lastBlockingStage==="unknown"))))&&
  new Set(v.cases.map(key)).size===v.cases.length&&typeof v.coverageLimited==="boolean"&&
  (v.technicalProofs===undefined||(Array.isArray(v.technicalProofs)&&v.technicalProofs.length<=TECHNICAL_CAP&&
    v.technicalProofs.every(p=>validTechnical(p,now))&&new Set(v.technicalProofs.map(technicalKey)).size===v.technicalProofs.length))&&
  (v.lastScan===null||time(v.lastScan?.checkedAt,v.lastAttempt.settledAt)&&
   (v.lastScan.technicalMatches===undefined||(Array.isArray(v.lastScan.technicalMatches)&&v.lastScan.technicalMatches.length<=TECHNICAL_CAP&&
    v.lastScan.technicalMatches.every(m=>RECORD.test(m.requestId)&&RECORD.test(m.recordId)&&UUID.test(m.outputId)&&JOB.test(m.jobId)&&time(m.verifiedAt,now))))&&
   [v.lastScan.scanned,v.lastScan.repairRequired,v.lastScan.verificationRequired,v.lastScan.findings,v.lastScan.priorFactoryReview,
    v.lastScan.independentlyReadyForApproval].every(n=>count(n)!==null)&&v.lastScan.scanned<=8)&&
  (v.lastAttempt.status!=="checked"||v.lastScan!==null&&v.lastScan.checkedAt>=v.lastAttempt.startedAt);
}
export async function readQualityFactoryActivity(bucket,now=Date.now()) {
 if(!bucket?.get)return null;
 const object=await bucket.get(QUALITY_ACTIVITY_KEY);
 if(!object)return null;
 if((object.size!=null&&object.size>96*1024)||!object.etag)throw Error("invalid_quality_activity_object");
 const state=await object.json();
 if(!validState(state,now))throw Error("invalid_quality_activity_state");
 return {state,etag:object.etag};
}
export function mergeQualityFactoryActivity(previous,{startedAt,settledAt,report,receipt,technicalObservation,technicalCandidates,governance,fanoutObservations,retainedTargets,productionAccountability},now=Date.now()) {
 if(!time(startedAt,settledAt)||!time(settledAt,now))return null;
 // A late settlement from an old tick may not overwrite a newer invocation.
 if(previous&&startedAt<=previous.lastAttempt.startedAt)return null;
 const rows=observedCases(report);
 const checkedAt=safeAt(report?.checked_at,settledAt);
 const checked=!!rows&&checkedAt!==null&&checkedAt>=startedAt&&receipt?.status==="checked"&&
  [report?.scanned,report?.incomplete_count,report?.verification_required_count,report?.findings?.length].every(v=>count(v)!==null);
 const lastAttempt={startedAt,settledAt,status:checked?"checked":"unavailable",
  repairStatus:code(receipt?.repair?.status,new Set(["repaired","skipped","unverified"]))};
 const cases=new Map((previous?.cases||[]).map(c=>[key(c),c]));
 let coverageLimited=previous?.coverageLimited===true;
 if(checked)for(const row of rows) {
  const id=key(row),prior=cases.get(id);
  const plan=OPEN.has(row.status)&&row.stage==="fanout"&&Array.isArray(fanoutObservations)?
    fanoutObservations.find(o=>o.requestId===row.requestId&&o.contentId===row.contentId)?.plan:null;
  const planned=typeof plan==="string"&&/^[a-f0-9]{64}$/.test(plan)?{planIdentity:plan}:{};
  if(prior) {
   // Absence from a sample, status movement, and a repair return are NOT
   // independently verified exits. Retain until a revision-bound proof consumer
   // is connected; expose latest observations without implying clearance.
   // Remember the latest actual open observation separately from the last
   // scan. A subsequent clean/status-only observation must not erase the
   // chronological relationship to an independent saved-plan readback.
   const blocking=OPEN.has(row.status)?{lastBlockingAt:checkedAt,lastBlockingStage:row.stage}:
    OPEN.has(prior.lastStatus)?{lastBlockingAt:prior.lastSeen,lastBlockingStage:code(prior.lastStage,STAGE)}:{};
   cases.set(id,{...prior,...blocking,...planned,...(prior.lastReinspectionAt&&OPEN.has(row.status)?{reinspectionStatus:"open_or_blocked"}:{}),lastSeen:checkedAt,lastStatus:row.status,lastStage:row.stage});
  } else if(OPEN.has(row.status)) {
   if(cases.size>=CAP){coverageLimited=true;continue;}
   cases.set(id,{requestId:row.requestId,contentId:row.contentId,firstSeen:checkedAt,lastSeen:checkedAt,
    firstStatus:row.status,lastStatus:row.status,lastStage:row.stage,...planned,lastBlockingAt:checkedAt,lastBlockingStage:row.stage});
  }
 }
 const technical=new Map((previous?.technicalProofs||[]).map(p=>[technicalKey(p),p]));
 const evidence=technicalObservation&&time(technicalObservation.at,settledAt)&&technicalObservation.at>=startedAt?
   technicalProof(technicalObservation.result,technicalObservation.at):null;
 if(evidence)technical.set(technicalKey(evidence),evidence);
 const technicalProofs=[...technical.values()].sort((a,b)=>b.verifiedAt-a.verifiedAt||technicalKey(a).localeCompare(technicalKey(b))).slice(0,TECHNICAL_CAP);
 // Match only a current exact output/job in the already-read canonical sample
 // and the retained proof for that same artifact. This is technical byte
 // verification, not creative/location/rights or Factory visibility proof.
 const proofByIdentity=new Map(technicalProofs.map(p=>[technicalKey(p),p]));
 const matched=checked&&Array.isArray(technicalCandidates)&&technicalCandidates.length<=193?
  [...new Map(technicalCandidates.filter(c=>rows.some(r=>r.requestId===c.requestId&&r.contentId===c.contentId)&&
    RECORD.test(c.recordId||"")&&UUID.test(c.outputId||"")&&JOB.test(c.jobId||"")&&proofByIdentity.get(technicalKey(c))?.verifiedAt<=checkedAt)
    .map(c=>[c.outputId,{requestId:c.requestId,recordId:c.recordId,outputId:c.outputId,jobId:c.jobId,verifiedAt:proofByIdentity.get(technicalKey(c)).verifiedAt}])).values()].slice(0,TECHNICAL_CAP):null;
 const proposed=governance&&governance.checkedAt>=startedAt&&governance.checkedAt<=settledAt?
   retainGovernance(previous?.governance,governance):null;
 // An invalid/missing current governance read must never freshen prior evidence.
 const currentGovernance=proposed&&validQualityGovernance(proposed,settledAt)?proposed:previous?.governance;
 // Exact target selection is internal to the scheduled scan. Never treat
 // an absent row, changed content identity or mere status as a verified exit.
 if(checked&&report.scope==="exact_retained_quality_cases"&&Array.isArray(retainedTargets)&&retainedTargets.length<=8&&new Set(retainedTargets.map(r=>r.requestId)).size===retainedTargets.length){
  for(const target of retainedTargets){
   const id=key(target),prior=cases.get(id),before=(previous?.cases??[]).find(c=>key(c)===id);
   if(!prior)continue;
   const row=rows.find(r=>key(r)===id),obs=fanoutObservations?.find(o=>o.requestId===target.requestId&&o.contentId===target.contentId);
   const milestone=currentGovernance?.independentVerification?.factory?.milestones?.find(m=>m.requestId===target.requestId&&m.contentId===target.contentId);
   // A previously observed exact plan and later independent saved-boundary
   // and positive Factory evidence verify only that fanout stage, not creative
   // clearance or the entire request. Historical identity gaps stay retained.
   const verified=!!row&&!!obs?.complete&&before?.lastBlockingStage==="fanout"&&before.planIdentity===obs.plan&&
    !!milestone?.fanoutResolutionVerified&&milestone.factoryVisibilityVerified&&milestone.boundaryAt>before.lastBlockingAt&&
    milestone.verifiedAt>=startedAt;
   const reinspectionStatus=!row?"exact_identity_unverified":verified?"independent_fanout_stage_verified":OPEN.has(row.status)?"open_or_blocked":"progress_requires_independent_proof";
   cases.set(id,{...prior,lastReinspectionAt:checkedAt,reinspectionStatus,reinspectionOwner:row?reviewOwner(row.stage):"quality_agent"});
  }
 }
 const next={schema:1,lastAttempt,technicalProofs,...(productionAccountability?{productionAccountability}:previous?.productionAccountability?{productionAccountability:previous.productionAccountability}:{}),...(currentGovernance?{governance:currentGovernance}:{}),lastScan:checked?{checkedAt,scanned:report.scanned,
  repairRequired:report.incomplete_count,verificationRequired:report.verification_required_count,
  findings:report.findings.length,priorFactoryReview:rows.filter(r=>r.status==="past_factory_review").length,
  independentlyReadyForApproval:rows.filter(r=>r.status==="awaiting_human_factory_approval").length,
  currentSampleTechnicalOutputIds:matched?.length??null,technicalMatches:matched??[]}:previous?.lastScan??null,
  cases:[...cases.values()],coverageLimited};
 return validState(next,now)?next:null;
}
export async function recordQualityFactoryActivity(bucket,observation,now=Date.now(),onRecorded=null) {
 if(!bucket?.get||!bucket?.put)return "unavailable";
 // At most two conditional attempts on the same small fixed key.
 for(let attempt=0;attempt<2;attempt++) {
  const current=await readQualityFactoryActivity(bucket,now);
  const next=mergeQualityFactoryActivity(current?.state,observation,now);
  if(!next)return "stale_or_invalid";
  const body=JSON.stringify(next);
  if(new TextEncoder().encode(body).length>96*1024)return "receipt_capacity_limited";
  const written=await bucket.put(QUALITY_ACTIVITY_KEY,body,{onlyIf:current?.etag?
   {etagMatches:current.etag}:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
  if(written){
   // Only the existing natural scheduled caller supplies the acceptance sink.
   // Failure cannot replay the canonical scan, repair, or receipt CAS.
   if(typeof onRecorded==="function")try{await onRecorded(next);}catch{console.warn("JUDY_ACCEPTANCE_DAY_5787 unavailable");}
   return "recorded";
  }
 }
 return "contended";
}
const recentGovernance=(g,a,now)=>g.checkedAt>=a.startedAt&&now-g.checkedAt<FRESH_MS;
export function summarizeQualityFactoryActivity(state,now=Date.now()) {
 if(!validState(state,now))return null;
 const a=state.lastAttempt,s=state.lastScan;
 const fresh=now-a.settledAt<FRESH_MS;
 return {source:"scheduled_quality_factory_handoff_scan",sourceVersion:"quality-factory-activity.1",fresh,
  status:!fresh?"stale":a.status==="checked"?"recent_settlement":"blocked_or_degraded",
  lastSettledAt:a.settledAt,lastSuccessfulScanAt:s?.checkedAt??null,
  governance:state.governance?{...state.governance,fresh:recentGovernance(state.governance,a,now)}:null,
  lastInvocation:a.status==="checked"?{examined:s.scanned,repairRequired:s.repairRequired,verificationRequired:s.verificationRequired,
   findings:s.findings,priorFactoryReview:s.priorFactoryReview,independentlyReadyForApproval:s.independentlyReadyForApproval,
   repairStatus:a.repairStatus,currentSampleTechnicalOutputIds:s.currentSampleTechnicalOutputIds??null}: {},
  retainedTechnicalEvidence:{source:"independent_render_preview_sha256",uniqueOutputIds:new Set((state.technicalProofs||[]).map(p=>p.outputId)).size,distinctOutputJobRevisions:(state.technicalProofs||[]).length,creativeQaVerified:false,historyLimit:TECHNICAL_CAP},
  retainedCases:{source:"bounded_observed_request_cases",retained:state.cases.length,
   distinctRequests:new Set(state.cases.map(c=>c.requestId)).size,
   lastBlockingObservationKnown:state.cases.filter(c=>Number.isSafeInteger(c.lastBlockingAt)).length,
   exactReinspected:state.cases.filter(c=>Number.isSafeInteger(c.lastReinspectionAt)).length,
   exactReinspectionRemaining:state.cases.filter(c=>!Number.isSafeInteger(c.lastReinspectionAt)).length,
   exactReinspectionDispositions:Object.fromEntries([...REVIEW_STATUS].map(s=>[s,state.cases.filter(c=>c.reinspectionStatus===s).length])),
   exactReinspectionOwners:Object.fromEntries([...REVIEW_OWNER].map(s=>[s,state.cases.filter(c=>c.reinspectionOwner===s).length])),
   oldestSeen:state.cases.length?Math.min(...state.cases.map(c=>c.firstSeen)):null,
   cap:CAP,coverageLimited:state.coverageLimited,independentExitProofConnected:state.governance?.schema===2}};
}


