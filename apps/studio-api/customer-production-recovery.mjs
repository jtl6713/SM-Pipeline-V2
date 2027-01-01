// #5787: customer-visible checkpoint and bounded Judy escalation. No polling,
// publication, media writes or new scheduler. This record is not clearance.
export const RECOVERY_WORKLIST_KEY="studio/recovery/customer-production-5787.v1.json";
const ID=/^rec[A-Za-z0-9]{14}$/;
const MAX_CASES=128, MAX_BYTES=64*1024, MIN=60000;
const STAGES=Object.freeze({
  admission:["Ideas Agent","Starting Production",1],
  themes:["Production Agent","Preparing script and themes",5],
  audio:["Production Agent","Preparing voiceover and cover",10],
  images:["Production Agent","Preparing images",10],
  ingest:["Production Agent","Verifying source media",5],
  queue_crops:["Production Agent","Queuing media variants",5],
  crops:["Production Agent","Preparing media variants",10],
  stamp:["Production Agent","Linking planned outputs",5],
  render:["Production Agent","Rendering and saving files",15],
  factory:["Factory Recovery Agent","Verifying review package",5],
  publish:["Failed / Past Due Agent","Verifying publication",15],
  unknown:["Judy","Verifying the current checkpoint",5],
});
const text=v=>typeof v==="string"?v.trim():"";
const stamp=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const millis=(v,now)=>{const n=Date.parse(v);return stamp(n,now)?n:null;};
const state=(stage,status,reason,at,now,extra={})=>{
  const [owner,label,minutes]=STAGES[stage]||STAGES.unknown;
  const age=at==null?null:Math.floor((now-at)/1000);
  return {stage,status,reason,owner,label,last_progress_at:at?new Date(at).toISOString():null,
    seconds_since_progress:age,checkpoint_target_seconds:minutes*60,
    escalated_to_judy:status==="system_attention",customer_action_required:status==="owner_action",
    can_request_recovery:status==="system_attention",can_safely_nudge:false,...extra};
};
export function classifyCustomerRecovery({request,job,output=null,opsPaused=false,now=Date.now()}){
  const f=request?.fields||{},o=output?.fields||{},step=text(job?.step),out=text(o.Output_Status),
    review=text(o.Review_Status),pub=text(o.Publish_Status),render=text(o.Render_Status);
  const at=millis(job?.updated_at,now);
  const entered=f.Studio_Production_Handoff_Receipt?.request_id===request?.id?millis(f.Studio_Production_Handoff_Receipt.entered_production_at,now):null;
  const factoryTargetExceeded=entered!==null&&now-entered>=30*MIN;
  let stage=Object.hasOwn(STAGES,step)?step:step==="done"?"factory":"unknown";
  if(f.Test_Run_ID||o.Test_Run_ID||f.Active===false||["Cancelled","Archived"].includes(f.Request_Status))
    return state(stage,"not_eligible","inactive_or_test",at,now);
  if(opsPaused||job?.paused===true||text(job?.heal?.recovery_class)==="owner_hold"||text(o.Publish_Hold_Source)==="owner")
    return state(stage,"owner_action","explicit_hold",at,now);
  // A technical hold is not automatically customer action. It is never released here.
  if(text(o.Published_At)||text(o.Platform_Post_ID)||text(o.Platform_Post_URL)||out==="Published")
    return state("publish","verification","provider_receipt_requires_verification",at,now);
  if(["Approved","Scheduled","Uploading","Platform Processing","Draft Delivered","Manual Action Required","Failed"].includes(out)
      && (review==="Approved"||pub&&pub!=="Not Ready"||text(o.Publish_Error_Message))){
    if(out==="Manual Action Required"||out==="Draft Delivered")
      return state("publish","owner_action","provider_owner_handoff",at,now);
    if(out==="Failed"||/failed|error/i.test(pub))return state("publish","system_attention","publication_reconciliation_required",at,now);
    return state("publish","verification","publication_owned_by_existing_agent",at,now);
  }
  if(out==="Ready for Review"&&!o.Do_Not_Publish&&!text(o.Publish_Hold_Reason))
    return state("factory","owner_action","normal_creative_review",at,now);
  if(!["Promoted","Submitted"].includes(f.Request_Status)){
    return state("admission","not_eligible","not_submitted_for_automatic_production",at,now);
  }
  if(step==="done")return state("factory","verification","verify_every_review_package",at,now);
  if(!job?.job_id)return state("admission","system_attention","missing_producer_identity",at,now);
  if(["blocked","escalated","failed","error"].includes(step)||text(job.error)){
    const err=text(job.error);
    const reason=/voiceover.*(?:claim|attempt).*reconciliation|uncertain|receipt/i.test(err)?"side_effect_reconciliation_required":
      /location|rights|license|media|source/i.test(err)?"media_or_rights_verification_required":"producer_blocked";
    return state(stage,"system_attention",reason,at,now);
  }
  if(out==="Failed"||render==="Failed"||o.Do_Not_Publish||text(o.Publish_Hold_Reason))
    return state(stage,"system_attention","render_or_review_hold_requires_reconciliation",at,now);
  // Queue membership is a wait, not proof of a failed render or free capacity.
  const waiting=/waiting in render queue|ready for render/i.test(render)||/governed capacity|waiting for.*capacity|backoff/i.test(text(job.detail));
  if(factoryTargetExceeded&&(waiting||at!==null&&now-at<STAGES[stage][2]*MIN))
    return state(stage,"system_attention","factory_target_exceeded",at,now,{production_age_seconds:Math.floor((now-entered)/1000),factory_target_seconds:1800});
  if(waiting&&at!==null&&now-at<30*MIN)return state("render","waiting","governed_capacity",at,now);
  if(at===null||now-at>=STAGES[stage][2]*MIN||waiting&&now-at>=30*MIN){
    const reason=at===null?"progress_unverified":waiting?"capacity_wait_exceeded":"checkpoint_overdue";
    return state(stage,"system_attention",reason,at,now,{
      // An ordinary idempotent delivery can only be requested for a known
      // nonterminal, non-error, already-promoted job. No explicit resume.
      can_safely_nudge:!waiting&&at!==null&&f.Request_Status==="Promoted"&&
        ID.test(f.Promoted_Content_Item?.[0]||"")&&f.Promoted_Content_Item.length===1&&
        ["themes","audio","images","ingest","queue_crops","crops","stamp","render"].includes(step)
        &&!text(job.error)&&!o.Do_Not_Publish&&!text(o.Publish_Hold_Reason),
    });
  }
  return state(stage,"working","producer_progress_observed",at,now);
}
// P0 production ownership is separate from provider retry / notification.
// Actual producer lease execution is not established by a heartbeat or an alert.
const PRODUCER=/^spj-[a-f0-9]{12}$/;
const INCIDENT_STEPS=new Set(["blocked","escalated","failed","error","themes","audio","images","ingest","queue_crops","crops","stamp","render","done"]);
const INCIDENT_REASONS=new Set(["side_effect_reconciliation_required","media_or_rights_verification_required","producer_blocked","factory_target_exceeded","checkpoint_overdue","progress_unverified","capacity_wait_exceeded"]);
const OWNER_CHECK_MIN=15*MIN;
const isIncident=(i,now)=>i&&PRODUCER.test(i.jobId||"")&&INCIDENT_STEPS.has(i.step)&&INCIDENT_REASONS.has(i.reason)&&
  stamp(i.observedAt,now)&&(!i.jobUpdatedAt||stamp(i.jobUpdatedAt,i.observedAt))&&
  (!i.enteredAt||stamp(i.enteredAt,i.observedAt))&&(!i.oldestOutputAt||stamp(i.oldestOutputAt,i.observedAt))&&
  Number.isSafeInteger(i.resumeCount)&&i.resumeCount>=0&&i.resumeCount<=1000&&
  Array.isArray(i.outputNumbers)&&i.outputNumbers.length<=20&&i.outputNumbers.every(n=>Number.isSafeInteger(n)&&n>0)&&new Set(i.outputNumbers).size===i.outputNumbers.length;
export function productionIncidentSignal({requestId,job,reason,enteredAt=null,oldestOutputAt=null,outputNumbers=[],now=Date.now(),source="watchdog",ownerChecked=false}){
  if(!ID.test(requestId||"")||job?.paused===true||job?.heal?.recovery_class==="owner_hold")return null;
  const incident={jobId:job?.job_id,step:job?.step,reason,observedAt:now,jobUpdatedAt:millis(job?.updated_at,now),enteredAt,oldestOutputAt,
    resumeCount:Math.max(0,Math.min(1000,Math.trunc(Number(job?.heal?.resume_count)||0))),outputNumbers:[...new Set(outputNumbers)].sort((a,b)=>a-b)};
  if(!isIncident(incident,now))return null;
  return {requestId,stage:Object.hasOwn(STAGES,job.step)?job.step:"unknown",source,progressAt:incident.jobUpdatedAt,incident,
    ownerChecked:ownerChecked===true&&source==="production_owner"};
}
function incidentMerge(old,signal,now){
  const i=signal.incident;
  if(!i||!isIncident(i,now))return old;
  if(old&&old.observedAt>i.observedAt)return old;
  const same=old?.jobId===i.jobId;
  const earliest=(a,b)=>a&&b?Math.min(a,b):a||b||null;
  return {...i,enteredAt:earliest(old?.enteredAt,i.enteredAt),oldestOutputAt:earliest(old?.oldestOutputAt,i.oldestOutputAt),
    outputNumbers:i.outputNumbers.length?i.outputNumbers:same?old.outputNumbers:[],
    ...(signal.ownerChecked?{ownerCheckedAt:now}:same&&old.ownerCheckedAt?{ownerCheckedAt:old.ownerCheckedAt}:{})};
}
// The existing production watchdog uses at most two existing exact slots.
// Terminal protected jobs are inspected, never resumed as a heartbeat.
export function selectProductionOwnerTargets(cases,limit,now=Date.now()){
  return cases.filter(c=>c.state==="open"&&c.incident&&isIncident(c.incident,now)&&
      (!c.incident.ownerCheckedAt||now-c.incident.ownerCheckedAt>=OWNER_CHECK_MIN))
    .sort((a,b)=>(a.incident.ownerCheckedAt||0)-(b.incident.ownerCheckedAt||0)||a.firstSeen-b.firstSeen||a.requestId.localeCompare(b.requestId))
    .slice(0,Math.max(0,Math.min(2,limit))).map(c=>({requestId:c.requestId,jobId:c.incident.jobId,reason:c.incident.reason}));
}
// Judy's retained cases are actionable even before the exact producer identity
// has been captured. No job ID is invented; existing watchdog slots must read
// the canonical request and classify it before writing an owner acknowledgment.
export function unroutedQualityProductionCases(quality,cases,now=Date.now()){
  const retained=Array.isArray(quality?.cases)&&quality.cases.length<=128?quality.cases:[];
  return retained.filter(c=>ID.test(c?.requestId||"")&&["produce","plan","fanout"].includes(c.lastStage)&&
    ["repair_required","blocked","verification_required","unavailable"].includes(c.lastStatus)&&stamp(c.firstSeen,now)&&now-c.firstSeen>=30*MIN&&
    retained.filter(x=>x.requestId===c.requestId).length===1&&
    !cases.some(w=>w.requestId===c.requestId&&(w.state==="open"&&w.incident&&isIncident(w.incident,now)||
      w.state==="factory_verified"&&w.verifiedAt>=Math.max(c.firstSeen,c.lastBlockingAt||0))))
    .sort((a,b)=>a.firstSeen-b.firstSeen||a.requestId.localeCompare(b.requestId));
}
export function selectUnroutedQualityProductionTargets(quality,cases,limit,now=Date.now(),slot=Math.floor(now/(5*MIN))){
  const list=unroutedQualityProductionCases(quality,cases,now);
  const n=Math.min(list.length,4,Math.max(0,Math.trunc(limit)||0));
  if(!n)return [];
  // A moving window gives every unresolved retained identity a turn, even
  // if one exact read says the producer changed or is no longer eligible.
  const offset=(Math.max(0,Math.trunc(slot)||0)*n)%list.length;
  return Array.from({length:n},(_,i)=>({requestId:list[(offset+i)%list.length].requestId,jobId:null,reason:null,source:"judy_unrouted"}));
}
export function summarizeProductionAccountability(cases,now=Date.now()){
  const open=cases.filter(c=>c.state==="open"&&c.incident&&isIncident(c.incident,now));
  const late=open.filter(c=>c.incident.enteredAt&&now-c.incident.enteredAt>=30*MIN);
  const observedLate=open.filter(c=>!c.incident.enteredAt&&c.incident.oldestOutputAt&&now-c.incident.oldestOutputAt>=30*MIN);
  const pending=open.filter(c=>!c.incident.ownerCheckedAt||now-c.incident.ownerCheckedAt>=OWNER_CHECK_MIN);
  // An owner inspection is not a repair claim. Without downstream evidence
  // these remain P0 requiring action, even when the responsible lane is alive.
  return {schema:1,checkedAt:now,openRequests:open.length,distinctKnownOutputNumbers:new Set(open.flatMap(c=>c.incident.outputNumbers)).size,
    verifiedSlaBreaches:late.length,olderOutputEvidenceWithoutEntryClock:observedLate.length,ownerInspectionOverdue:pending.length,
    executionUnconfirmed:open.length,oldestKnownAgeSeconds:open.length?Math.floor((now-Math.min(...open.map(c=>c.incident.enteredAt||c.incident.oldestOutputAt||c.firstSeen)))/1000):null,
    nextAction:open.length?"existing_production_owner_reconcile_exact_dependency_and_judy_verify_factory":"await_new_evidence",
    coverageComplete:false};
}
const validCase=(c,now)=>ID.test(c?.requestId||"")&&(!c.outputId||ID.test(c.outputId))&&
  Object.hasOwn(STAGES,c.stage)&&["open","factory_verified"].includes(c.state)&&
  stamp(c.firstSeen,now)&&stamp(c.lastSeen,now)&&c.lastSeen>=c.firstSeen&&
  (!c.incident||isIncident(c.incident,now)&&(!c.incident.ownerCheckedAt||stamp(c.incident.ownerCheckedAt,now)))&&
  (!c.checkedAt||stamp(c.checkedAt,now))&&(!c.nudgeAt||stamp(c.nudgeAt,now))&&
  (c.state!=="factory_verified"||stamp(c.verifiedAt,now)&&c.verifiedAt>=c.firstSeen&&Number.isInteger(c.outputCount)&&c.outputCount>0&&c.outputCount<=20);
export async function readCustomerRecoveryWorklist(bucket,now=Date.now()){
  if(!bucket?.get)throw Error("recovery_unavailable");
  const object=await bucket.get(RECOVERY_WORKLIST_KEY);
  if(!object)return {etag:null,cases:[]};
  if(!object.etag||object.size>MAX_BYTES)throw Error("invalid_recovery_worklist");
  const data=await object.json();
  if(data.schema!==1||!Array.isArray(data.cases)||data.cases.length>MAX_CASES||!data.cases.every(c=>validCase(c,now))||
    new Set(data.cases.map(c=>c.requestId)).size!==data.cases.length)throw Error("invalid_recovery_worklist");
  return {etag:object.etag,cases:data.cases};
}
async function modify(bucket,fn,now){
  if(!bucket?.put)throw Error("recovery_unavailable");
  for(let attempt=0;attempt<2;attempt++){
    const before=await readCustomerRecoveryWorklist(bucket,now);
    const next=fn(before.cases);
    if(!next.changed)return next.result;
    const json=JSON.stringify({schema:1,cases:next.cases});
    if(new TextEncoder().encode(json).length>MAX_BYTES)throw Error("recovery_worklist_capacity");
    const ack=await bucket.put(RECOVERY_WORKLIST_KEY,json,{onlyIf:before.etag?{etagMatches:before.etag}:{etagDoesNotMatch:"*"},
      httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
    if(ack)return next.result;
  }
  throw Error("recovery_worklist_contended");
}
// Dedup at request (not six destinations), no eviction of unresolved cases.
// Reserve a single ordinary nudge per request per 15-minute interval.
export async function recordCustomerRecoverySignals(bucket,signals,{now=Date.now()}={}){
  if(!Array.isArray(signals)||signals.length>25||signals.some(s=>!ID.test(s?.requestId||"")||!Object.hasOwn(STAGES,s.stage)||s.outputId&&!ID.test(s.outputId)))throw Error("invalid_recovery_signals");
  return modify(bucket,old=>{
    const cases=new Map(old.map(c=>[c.requestId,c])),result=[];let changed=false;
    for(const signal of signals){
      let c=cases.get(signal.requestId);
      if(!c&&cases.size>=MAX_CASES){
        const discard=[...cases.values()].find(x=>x.state==="factory_verified"&&now-x.verifiedAt>7*24*60*MIN);
        if(discard){cases.delete(discard.requestId);changed=true;}
        else {result.push({requestId:signal.requestId,status:"capacity_limited",nudge:false});continue;}
      }
      if(c?.state==="factory_verified"&&["watchdog","quality_scan","production_owner"].includes(signal.source)&&(!stamp(signal.progressAt,now)||signal.progressAt<=c.verifiedAt)){
        result.push({requestId:signal.requestId,status:"previously_verified",nudge:false});continue;
      }
      const reopen=c?.state==="factory_verified";
      const incident=incidentMerge(reopen?null:c?.incident,signal,now);
      const nudge=signal.nudge===true&&(!c?.nudgeAt||now-c.nudgeAt>=15*MIN);
      if(!c||reopen||nudge||c.stage!==signal.stage||incident!==c.incident||now-c.lastSeen>=15*MIN){
        c={requestId:signal.requestId,outputId:signal.outputId||c?.outputId||null,stage:signal.stage,state:"open",
          firstSeen:reopen?now:c?.firstSeen??now,lastSeen:now,...(incident?{incident}:{}),...(nudge?{nudgeAt:now}:c?.nudgeAt?{nudgeAt:c.nudgeAt}:{}),
          ...(!reopen&&c?.checkedAt?{checkedAt:c.checkedAt}:{}),...(!reopen&&c?.observation?{observation:c.observation}:{})};
        cases.set(c.requestId,c);changed=true;
      }
      result.push({requestId:signal.requestId,status:"retained",nudge,firstSeen:c.firstSeen,...(c.incident?{incidentJobId:c.incident.jobId}:{})});
    }
    return {changed,cases:[...cases.values()],result};
  },now);
}
export function selectCustomerRecoveryTargets(cases,limit,now=Date.now()){
  return cases.filter(c=>c.state==="open"&&(!c.checkedAt||now-c.checkedAt>=(c.incident?15:30)*MIN))
    .sort((a,b)=>Number(!!b.incident)-Number(!!a.incident)||(a.checkedAt||0)-(b.checkedAt||0)||a.firstSeen-b.firstSeen||a.requestId.localeCompare(b.requestId))
    .slice(0,Math.max(0,Math.min(2,limit))).map(c=>({requestId:c.requestId,contentId:null}));
}
// Current independent exact typed plan + authenticated positive Factory proof.
// A retry return, job.done, or a missing row cannot close an incident.
export async function settleCustomerRecoverySignals(bucket,{targets,report,observations,governance,now=Date.now()}){
  const ids=new Set((targets||[]).map(t=>t.requestId));
  if(!ids.size)return [];
  return modify(bucket,old=>{
    let changed=false;const result=[];
    const cases=old.map(c=>{
      if(c.state!=="open"||!ids.has(c.requestId))return c;
      const row=report?.status==="ok"&&report?.scope==="exact_retained_quality_cases"?report.reports?.find(r=>r.request_id===c.requestId):null;
      const obs=observations?.find(o=>o.requestId===c.requestId&&o.contentId===row?.content_item_id);
      const milestone=governance?.independentVerification?.factory?.milestones?.find(m=>m.requestId===c.requestId&&m.contentId===row?.content_item_id);
      const checkedAt=millis(report?.checked_at,now);
      const safe=c.stage!=="publish"&&!!row&&checkedAt!==null&&checkedAt>=c.firstSeen&&
        ["awaiting_human_factory_approval","past_factory_review"].includes(row.status)&&row.expected_count>0&&
        row.expected_count===row.actual_count&&row.expected_count===row.linked_count&&
        obs?.complete===true&&Array.isArray(obs.outputs)&&obs.outputs.length===row.expected_count&&
        new Set(obs.outputs.map(o=>o.id)).size===row.expected_count&&(!c.outputId||obs.outputs.some(o=>o.id===c.outputId))&&
        milestone?.factoryVisibilityVerified===true&&milestone.outputCount===row.expected_count&&
        milestone.verifiedAt>=checkedAt&&milestone.boundaryAt>=c.firstSeen&&
        (!c.incident?.outputNumbers.length||c.incident.outputNumbers.every(n=>obs.outputs.some(o=>o.number===n)));
      const next={...c,checkedAt:now,observation:safe?"factory_verified":row?"still_requires_proof":"exact_read_unavailable",
        ...(safe?{state:"factory_verified",verifiedAt:now,outputCount:row.expected_count}:{})};
      changed=true;result.push({requestId:c.requestId,state:next.state,observation:next.observation});return next;
    });
    return {changed,cases,result};
  },now);
}

// Route-independent exact access proof, DI-tested without DB or provider use.
// The authenticated adapter verifies the request's organization/brand first.
const list=v=>Array.isArray(v)?v.filter(x=>typeof x==="string"):[];
const single=v=>list(v).length===1&&ID.test(v[0])?v[0]:null;
const links=(row,key)=>row?.fields?.[key];
export async function loadCustomerRecoveryContext({kind,id,loadRequest,loadOutput,loadParent,authorizeProfile}){
  if(!ID.test(id)||!["production-requests","outputs"].includes(kind))return null;
  let output=null,parent=null,requestId=id;
  if(kind==="outputs"){
    output=await loadOutput(id);
    if(output?.id!==id)return null;
    const parentId=single(links(output,"Content_Item"));
    if(!parentId)return null;
    parent=await loadParent(parentId);
    if(parent?.id!==parentId)return null;
    const direct=list(links(output,"Production_Request"));
    const owners=[...new Set([...list(links(parent,"Production_Request")),...list(links(parent,"Production Requests"))])];
    if(owners.length!==1||!ID.test(owners[0])||direct.length&&(direct.length!==1||direct[0]!==owners[0]))return null;
    requestId=owners[0];
  }
  const production=await loadRequest(requestId);
  if(production?.id!==requestId)return null;
  const parentId=single(links(production,"Promoted_Content_Item"));
  if(!parent&&parentId)parent=await loadParent(parentId);
  if(parent&&parentId&&parent.id!==parentId)return null;
  const requestProfile=single(links(production,"Content_Profile")),parentProfile=single(links(parent,"Content_Profile")),
    outputProfile=single(links(output,"Content_Profile"));
  const profile=requestProfile||parentProfile;
  if(!profile||[parentProfile,outputProfile].filter(Boolean).some(p=>p!==profile)||!(await authorizeProfile(profile)))return null;
  // Exact parent ownership is mandatory before even idempotent producer
  // delivery. A missing reciprocal link can still be inspected by Judy.
  const parents=parent?[...new Set([...list(links(parent,"Production_Request")),...list(links(parent,"Production Requests"))])]:[];
  const reciprocal=!!parentId&&parent?.id===parentId&&parents.length===1&&parents[0]===requestId&&
    (!output||single(links(output,"Content_Item"))===parentId);
  return {production,output,requestId,profile,reciprocal};
}
