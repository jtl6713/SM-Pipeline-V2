// Independent receipt consumer for the existing Quality cycle. No SQL,
// provider request, publishing, approval, renderer, or additional scheduler.
const REC=/^rec[A-Za-z0-9]{14}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const REASON=/^[a-z0-9_]{1,80}$/;
const PREFIX="studio/state/recovery-4874/overdue-resolutions-v1/";
const PLATFORMS=["Facebook","Instagram","TikTok","YouTube"];
export const MAX_PUBLICATION_RECEIPT_READS=50;
const MAX_VERIFIED=80,MAX_RETRY=80,MAX_MILESTONES=128;
const stamp=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const positive=v=>Number.isSafeInteger(v)&&v>0;
const unique=a=>new Set(a).size===a.length;
const fullIdentity=r=>REC.test(r?.id||"")&&REC.test(r?.profileId||"")&&PLATFORMS.includes(r.platform);
const validDisposition=r=>r?.disposition==="published"||(r?.disposition==="delivered_to_inbox"&&r.platform==="TikTok");
const validReceiptClock=(r,now)=>stamp(r?.firstSeen,now)&&stamp(r.checkedAt,now)&&r.checkedAt>=r.firstSeen&&stamp(r.resolvedAt,now)&&r.resolvedAt>=r.checkedAt;
const publishedClock=r=>r.disposition!=="published" ? r.publishedAt==null : stamp(r.publishedAt,r.checkedAt);
// A provider receipt is NOT a status label, retirement, or retry return.
function validSummary(r,now){
 return fullIdentity(r)&&validDisposition(r)&&validReceiptClock(r,now)&&publishedClock(r)&&
   typeof r.remoteId==="string"&&r.remoteId.length>0&&r.remoteId.length<=200&&REASON.test(r.evidence||"");
}
function resolutionKey(r){return PREFIX+r.id+"/"+r.checkedAt+".json";}
function sameImmutable(r,proof){
 return proof?.schema===1&&["id","profileId","platform","disposition","remoteId","evidence","checkedAt","firstSeen"].every(k=>proof[k]===r[k])&&
   (proof.publishedAt??null)===(r.publishedAt??null);
}
function selectedSummaries(ledger,now){
 if(!Array.isArray(ledger?.entries)||!Array.isArray(ledger?.resolved))return [];
 const active=new Set(ledger.entries.map(r=>r.id));
 const groups=new Map();
 for(const r of [...ledger.resolved,...(ledger.factoryReceiptCohortResolved??[]),...(ledger.factoryReceiptSupplementResolved??[])]){
  if(!validSummary(r,now)||active.has(r.id))continue;
  const key=r.id+":"+r.checkedAt;
  const old=groups.get(key);
  if(old===undefined)groups.set(key,r);
  else if(old!==null&&(!sameImmutable(old,{schema:1,...r})||old.resolvedAt!==r.resolvedAt))groups.set(key,null);
 }
 // Count one current resolution per output. A conflicting/newer receipt is
 // never substituted by an older confirmed version of the same output.
 const latest=new Map();
 const blocked=new Set([...groups].filter(([,r])=>r===null).map(([k])=>k.split(":")[0]));
 for(const r of groups.values())if(r&&!blocked.has(r.id)&&(!latest.has(r.id)||latest.get(r.id).checkedAt<r.checkedAt))latest.set(r.id,r);
 return [...latest.values()].sort((a,b)=>a.checkedAt-b.checkedAt||a.id.localeCompare(b.id));
}
// Archive only an already independently verified historical receipt. The
// immutable output/revision object survives rolling live-window retention.
// Never overwrite, and never discard the live copy if the archive is unknown.
export const MAX_PUBLICATION_ARCHIVES_PER_CYCLE=16;
export async function archiveIndependentPublication(bucket,proof,now){
 if(!bucket?.put||!bucket?.get||!validPublicationProof(proof,now))return false;
 const key="studio/recovery/judy-publication-proof-v1/"+proof.id+"/"+proof.checkedAt+".json";
 const record={schema:1,source:"independently_verified_immutable_publication",proof};
 try{
  const written=await bucket.put(key,JSON.stringify(record),{onlyIf:{etagDoesNotMatch:"*"},
    httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  if(written)return true;
  const existing=await bucket.get(key);
  if(!existing||!Number.isSafeInteger(existing.size)||existing.size>4096)return false;
  const saved=await existing.json();
  return saved?.schema===1&&saved.source===record.source&&validPublicationProof(saved.proof,now)&&
   ["id","profileId","platform","disposition","checkedAt","firstSeen","resolvedAt","verifiedAt"].every(k=>saved.proof[k]===proof[k]);
 }catch{return false;}
}
export async function verifyIndependentPublication({ledger,prior,bucket,archive,now}){
 const confirmed=new Map((prior?.verified??[]).map(r=>[r.id,r]));
 const retry=new Map((prior?.retry??[]).filter(r=>r.retryAfter>now).map(r=>[r.id,r]));
 const summaries=selectedSummaries(ledger,now);
 const outstanding=summaries.filter(r=>!confirmed.has(r.id)||confirmed.get(r.id).checkedAt<r.checkedAt);
 let status=ledger?"no_new_receipt":"source_unavailable",verifiedThisCycle=0,attempted=0;
 let capacityLimited=false,unavailable=0,mismatched=0,archiveAttempted=0;
 const archived=[];
 // Keep current source-window evidence; make room only by durably archiving
 // independently verified IDs no longer in the authoritative source window.
 const current=new Set(summaries.map(r=>r.id));
 if(ledger&&typeof archive==='function'&&outstanding.length&&confirmed.size+outstanding.filter(r=>!confirmed.has(r.id)).length>MAX_VERIFIED){
  for(const proof of [...confirmed.values()].filter(r=>!current.has(r.id)).sort((a,b)=>a.checkedAt-b.checkedAt||a.id.localeCompare(b.id))){
   if(archiveAttempted>=MAX_PUBLICATION_ARCHIVES_PER_CYCLE||confirmed.size+outstanding.filter(r=>!confirmed.has(r.id)).length<=MAX_VERIFIED)break;
   archiveAttempted++;let ok=false;try{ok=await archive(proof)===true;}catch{}
   if(ok){confirmed.delete(proof.id);archived.push({id:proof.id,checkedAt:proof.checkedAt,verifiedAt:proof.verifiedAt});}
  }
 }
 // Drain exact, unique outstanding immutable receipts in this same invocation.
 // No read is repeated for a confirmed revision; each failure retains cooldown.
 for(const target of outstanding){
  if(attempted>=MAX_PUBLICATION_RECEIPT_READS)break;
  if(retry.get(target.id)?.checkedAt===target.checkedAt)continue;
  if(!confirmed.has(target.id)&&confirmed.size>=MAX_VERIFIED){capacityLimited=true;continue;}
  attempted++;
  let proof,failed=false;
  try{const object=await bucket.get(resolutionKey(target));proof=object?await object.json():null;}
  catch{unavailable++;failed=true;}
  if(sameImmutable(target,proof)){
    confirmed.set(target.id,{id:target.id,profileId:target.profileId,platform:target.platform,disposition:target.disposition,
      checkedAt:target.checkedAt,firstSeen:target.firstSeen,resolvedAt:target.resolvedAt,verifiedAt:now});
    retry.delete(target.id);verifiedThisCycle++;
  }else{
    if(!failed)mismatched++;
    if(retry.size<MAX_RETRY||retry.has(target.id))retry.set(target.id,{id:target.id,checkedAt:target.checkedAt,retryAfter:now+15*60000});
    else capacityLimited=true;
  }
 }
 if(verifiedThisCycle)status="independently_verified";
 else if(unavailable)status="receipt_unavailable";
 else if(mismatched)status="missing_or_mismatched_receipt";
 else if(outstanding.length)status=capacityLimited?"capacity_limited":"awaiting_retry";
 const verified=[...confirmed.values()];
 return {source:"independent_immutable_publication_receipt",status,attempted,verifiedThisCycle,
  distinctSourceOutputs:summaries.length,remainingDistinctOutputs:outstanding.length-verifiedThisCycle,
  unavailableThisCycle:unavailable,mismatchedThisCycle:mismatched,
  verified,retry:[...retry.values()],archived,archiveAttempted,capacityLimited,providerLookupPerformed:false,
  published:verified.filter(v=>v.disposition==="published").length,
  deliveredToInbox:verified.filter(v=>v.disposition==="delivered_to_inbox").length};
}
const validPublicationProof=(r,now)=>fullIdentity(r)&&validDisposition(r)&&validReceiptClock(r,now)&&stamp(r.verifiedAt,now)&&r.verifiedAt>=r.resolvedAt;
export function validIndependentPublication(v,now){
 return v?.source==="independent_immutable_publication_receipt"&&v.providerLookupPerformed===false&&
  ["no_new_receipt","source_unavailable","independently_verified","receipt_unavailable","missing_or_mismatched_receipt","capacity_limited","awaiting_retry"].includes(v.status)&&
  Number.isSafeInteger(v.attempted)&&v.attempted>=0&&v.attempted<=MAX_PUBLICATION_RECEIPT_READS&&Number.isSafeInteger(v.verifiedThisCycle)&&v.verifiedThisCycle>=0&&v.verifiedThisCycle<=v.attempted&&
  (v.unavailableThisCycle===undefined&&v.mismatchedThisCycle===undefined||Number.isSafeInteger(v.unavailableThisCycle)&&v.unavailableThisCycle>=0&&Number.isSafeInteger(v.mismatchedThisCycle)&&v.mismatchedThisCycle>=0&&v.unavailableThisCycle+v.mismatchedThisCycle+v.verifiedThisCycle===v.attempted)&&
  Number.isSafeInteger(v.distinctSourceOutputs)&&v.distinctSourceOutputs>=0&&Number.isSafeInteger(v.remainingDistinctOutputs)&&v.remainingDistinctOutputs>=0&&v.remainingDistinctOutputs<=v.distinctSourceOutputs&&
  Array.isArray(v.verified)&&v.verified.length<=MAX_VERIFIED&&v.verified.every(r=>validPublicationProof(r,now))&&unique(v.verified.map(r=>r.id))&&
  Array.isArray(v.retry)&&v.retry.length<=MAX_RETRY&&unique(v.retry.map(r=>r.id))&&v.retry.every(r=>REC.test(r.id)&&stamp(r.checkedAt,now)&&Number.isSafeInteger(r.retryAfter)&&r.retryAfter>r.checkedAt)&&
  (v.archived===undefined&&v.archiveAttempted===undefined||Array.isArray(v.archived)&&v.archived.length<=MAX_PUBLICATION_ARCHIVES_PER_CYCLE&&unique(v.archived.map(r=>r.id))&&v.archived.every(r=>REC.test(r.id)&&stamp(r.checkedAt,now)&&stamp(r.verifiedAt,now)&&r.verifiedAt>=r.checkedAt)&&Number.isSafeInteger(v.archiveAttempted)&&v.archiveAttempted>=v.archived.length&&v.archiveAttempted<=MAX_PUBLICATION_ARCHIVES_PER_CYCLE)&&
 typeof v.capacityLimited==="boolean"&&v.published===v.verified.filter(r=>r.disposition==="published").length&&v.deliveredToInbox===v.verified.filter(r=>r.disposition==="delivered_to_inbox").length;
}
// Current fully reciprocal typed plan from an independent existing Quality
// query. Require same request, content and complete exact output identities;
// a saved-plan receipt alone or merely a count never certifies a handoff.
export function compactFanoutObservation(request,outputs,destinations,report){
 if(request?.output_plan?.schema_version!=="item4.output-plan.1"||!REC.test(request.airtable_record_id||"")||
    !UUID.test(request.id||"")||!UUID.test(request.promoted_content_item_id||"")||!Array.isArray(request.output_plan.items)||
    !Array.isArray(outputs)||!Array.isArray(destinations))return null;
 const plan=request.output_plan.items.filter(x=>x?.enabled!==false).map(x=>(x?.platform||"")+":"+(x?.output_type||x?.studio_output_type||""));
 if(!plan.length||plan.length>20||!unique(plan)||!plan.every(k=>/^[A-Za-z0-9 _-]{1,30}:[A-Za-z0-9 _-]{1,40}$/.test(k)))return null;
 const intended=plan.sort().join("|");
 const links=destinations.filter(r=>r?.enabled===true);
 const actual=outputs.filter(r=>!r.test_run_id);
 const complete=report?.expected_count===plan.length&&report.actual_count===plan.length&&report.linked_count===plan.length&&
  links.length===plan.length&&actual.length===plan.length&&unique(actual.map(r=>r.id))&&unique(actual.map(r=>r.airtable_record_id))&&
  links.every(r=>r.production_request_id===request.id&&r.content_item_id===request.promoted_content_item_id&&
    actual.some(o=>UUID.test(o.id||"")&&REC.test(o.airtable_record_id||"")&&positive(o.output_number)&&o.content_item_id===r.content_item_id&&o.id===r.platform_output_id&&o.platform===r.platform&&o.studio_output_type===r.output_type))&&
  unique(links.map(r=>r.platform+":"+r.output_type))&&links.every(r=>plan.includes(r.platform+":"+r.output_type))&&
  Array.isArray(report.findings)&&!report.findings.some(r=>r.stage==="plan"||r.stage==="fanout");
 return {requestId:request.airtable_record_id,contentId:request.promoted_content_item_id,plan:intended,
  complete,outputs:complete?actual.map(r=>({id:r.airtable_record_id,number:r.output_number,rowUpdatedAt:Number.isFinite(Date.parse(r.updated_at))?Date.parse(r.updated_at):null})):[]};
}
export async function fingerprintFanoutObservations(observations){
 return Promise.all(observations.map(async o=>{
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(o.plan));
  return {...o,plan:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")};
 }));
}
export function verifyIndependentFactory({observations,prior,boundary,projection,qualityState,now}){
 const milestones=new Map((prior?.milestones??[]).map(r=>[r.requestId,r]));
 let capacityLimited=prior?.capacityLimited===true,verifiedThisCycle=0,distinctCurrent=0;
 for(const obs of Array.isArray(observations)?observations:[]){
  if(!obs?.complete||!Array.isArray(obs.outputs)||!obs.outputs.length||obs.outputs.length>20||!unique(obs.outputs.map(r=>r.id)))continue;
  const ids=obs.outputs.map(r=>r.id).sort();
  const proof=boundary?.proofs?.find(r=>r.requestId===obs.requestId);
  if(!proof||!stamp(proof.verifiedAt,now)||!Array.isArray(proof.outputIds)||proof.outputIds.length!==ids.length||[...proof.outputIds].sort().join(",")!==ids.join(","))continue;
  // Current canonical query + independently re-read complete saved plan.
  // A positive authenticated Factory projection must include every exact
  // output and request, not just the count. Human review remains separate.
  const matched=projection?.schema===1&&projection.source==="authenticated_factory_desk_needs_eyes"&&stamp(projection.observedAt,now)&&
    Number.isSafeInteger(projection.positiveCount)&&projection.positiveCount>=0&&Array.isArray(projection.sample)&&projection.sample.length===Math.min(projection.positiveCount,64)&&unique(projection.sample.map(p=>p.recordId))&&obs.outputs.every(o=>projection.sample.some(p=>p.recordId===o.id&&p.requestId===obs.requestId&&p.outputNumber===o.number));
  const fresh=matched&&now-projection.observedAt<600000;
  // A historical positive server membership is durable evidence of actual
  // arrival only if all current canonical output row revisions still match.
  // This must never be called a fresh projection or used to infer absence.
  const sameRevision=matched&&obs.outputs.every(o=>stamp(o.rowUpdatedAt,projection.observedAt)&&projection.sample.some(p=>p.recordId===o.id&&p.requestId===obs.requestId&&p.outputNumber===o.number&&p.rowUpdatedAt===o.rowUpdatedAt));
  const visible=fresh||sameRevision;
  const blocking=(qualityState?.cases??[]).find(c=>c.requestId===obs.requestId&&c.contentId===obs.contentId&&c.lastBlockingStage==="fanout"&&c.planIdentity===obs.plan);
  const fanoutResolution=!!blocking&&stamp(blocking.lastBlockingAt,proof.verifiedAt)&&proof.verifiedAt>blocking.lastBlockingAt;
  distinctCurrent++;
  const old=milestones.get(obs.requestId);
  if(old&&old.contentId===obs.contentId&&old.boundaryAt>=proof.verifiedAt&&(!visible||old.factoryVisibilityVerified)&&(!fanoutResolution||old.fanoutResolutionVerified))continue;
  if(!old&&milestones.size>=MAX_MILESTONES){capacityLimited=true;continue;}
  milestones.set(obs.requestId,{requestId:obs.requestId,contentId:obs.contentId,outputCount:ids.length,boundaryAt:proof.verifiedAt,verifiedAt:now,
    factoryVisibilityVerified:!!visible,...(visible?{factoryVisibilityAt:projection.observedAt,factoryVisibilityBasis:fresh?"fresh_positive_projection":"historical_same_row_revision"}:{}),fanoutResolutionVerified:fanoutResolution});
  verifiedThisCycle++;
 }
 return {source:"independent_canonical_plan_and_saved_boundary",milestones:[...milestones.values()],distinctCurrent,verifiedThisCycle,
  capacityLimited,creativeClearance:false};
}
export function validIndependentFactory(v,now){
 return v?.source==="independent_canonical_plan_and_saved_boundary"&&v.creativeClearance===false&&
 Array.isArray(v.milestones)&&v.milestones.length<=MAX_MILESTONES&&unique(v.milestones.map(r=>r.requestId))&&
 v.milestones.every(r=>REC.test(r.requestId)&&UUID.test(r.contentId)&&positive(r.outputCount)&&r.outputCount<=20&&stamp(r.boundaryAt,now)&&stamp(r.verifiedAt,now)&&r.verifiedAt>=r.boundaryAt&&typeof r.factoryVisibilityVerified==="boolean"&&(r.factoryVisibilityAt===undefined&&r.factoryVisibilityBasis===undefined||r.factoryVisibilityVerified===true&&stamp(r.factoryVisibilityAt,r.verifiedAt)&&["fresh_positive_projection","historical_same_row_revision"].includes(r.factoryVisibilityBasis))&&typeof r.fanoutResolutionVerified==="boolean")&&
 Number.isSafeInteger(v.distinctCurrent)&&v.distinctCurrent>=0&&v.distinctCurrent<=8&&Number.isSafeInteger(v.verifiedThisCycle)&&v.verifiedThisCycle>=0&&v.verifiedThisCycle<=v.distinctCurrent&&typeof v.capacityLimited==="boolean";
}
