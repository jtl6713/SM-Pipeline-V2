// Existing natural Judy cycles record bounded daily operational evidence.
// No new schedule, database query, renderer, provider or customer action.
// A partial/idle/late day is never an acceptance pass.
const CAP=128, MAX_BYTES=64*1024;
const time=v=>Number.isSafeInteger(v)&&v>0;
const record=v=>typeof v==="string"&&/^rec[A-Za-z0-9]{14}$/.test(v);
const validCount=v=>Number.isSafeInteger(v)&&v>=0;
const day=ms=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(ms).map(x=>[x.type,x.value]));
 return p.year+"-"+p.month+"-"+p.day;
};
const uniqueCount=rows=>new Set(rows.map(r=>r.requestId)).size;
function cases(state){
 const rows=state.cases||[],set=new Map();
 for(const c of rows)if(record(c.requestId))set.set(c.requestId,c);
 return {retainedUnique:uniqueCount([...set.values()]),openOrBlocked:[...set.values()].filter(r=>r.reinspectionStatus==="open_or_blocked").length,
  needsIndependentProof:[...set.values()].filter(r=>r.reinspectionStatus!=="open_or_blocked"&&r.reinspectionStatus!=="independent_fanout_stage_verified").length,
  independentlyVerifiedFanoutStage:[...set.values()].filter(r=>r.reinspectionStatus==="independent_fanout_stage_verified").length};
}
function boundedMap(old,next,identity,cap=CAP){
 const map=new Map((old||[]).map(x=>[identity(x),x]));let limited=false;
 for(const x of next){const k=identity(x);if(!map.has(k)&&map.size>=cap){limited=true;continue;}map.set(k,x);}
 return {rows:[...map.values()],limited};
}
const admissionKey=x=>[x.ideaId,x.profileId,x.revision,x.source].join(":");
export function mergeDailyJudyAcceptance(previous,state){
 const a=state?.lastAttempt,g=state?.governance,at=a?.settledAt;
 if(!time(at)||!time(a.startedAt)||a.startedAt>at||!time(g?.checkedAt)||g.checkedAt<a.startedAt||g.checkedAt>at||
    g.scope!=="all_four_profiles"||g.owner!=="quality_agent"||!Array.isArray(g.agents)||g.agents.length!==5||!Array.isArray(g.stages)||g.stages.length!==12||!Array.isArray(state.cases))return null;
 const date=day(at),old=previous;
 if(old&&(old.schema!==1||old.day!==date||!time(old.firstSettledAt)||!time(old.lastSettledAt)||!validCount(old.cycles)||old.lastSettledAt>=at||
  !Array.isArray(old.admission)||old.admission.length>CAP||!Array.isArray(old.factory)||old.factory.length>CAP||!Array.isArray(old.publication)||old.publication.length>CAP))return null;
 if(old&&["openingIds","closingIds","seenIds"].some(k=>old[k]!=null&&(!Array.isArray(old[k])||old[k].length>CAP||!old[k].every(record)||new Set(old[k]).size!==old[k].length)))return null;
 const current=cases(state),e=g.admission?.eventDriven;
 const closingIds=[...new Set(state.cases.filter(c=>record(c.requestId)).map(c=>c.requestId))].sort();
 // Legacy first-day summaries lacked opening identities; do not reconstruct
 // unknown arrivals or exits from counts. Future day keys carry exact identities.
 const openingIds=old?(Array.isArray(old.openingIds)?old.openingIds:null):closingIds;
 const seenIds=old&&Array.isArray(old.seenIds)?old.seenIds:openingIds??[];
 const observedIds=[...new Set([...seenIds,...closingIds])].sort();
 const clipped=old?.caseIdentityCoverageLimited===true||observedIds.length>CAP;
 const arrivals=openingIds&&!clipped?observedIds.filter(id=>!openingIds.includes(id)).length:null;
 const disappeared=openingIds&&!clipped?observedIds.filter(id=>!closingIds.includes(id)).length:null;
 const admission=(e?.cases||[]).filter(r=>record(r.idea_id)&&record(r.profile_id)&&typeof r.selection_revision==="string"&&r.selection_revision.length<=80&&
  typeof r.source==="string"&&r.source.length<=80&&["within_60s","late","pending","overdue_unverified"].includes(r.status)&&time(Date.parse(r.armed_at))&&day(Date.parse(r.armed_at))===date)
  .map(r=>({ideaId:r.idea_id,profileId:r.profile_id,revision:r.selection_revision,source:r.source,requestId:record(r.request_id)?r.request_id:null,
   armedAt:r.armed_at,enteredAt:r.entered_production_at??null,status:r.status,elapsedMs:r.elapsed_ms??null}));
 const admitted=boundedMap(old?.admission,admission,admissionKey);
 const iv=g.independentVerification||{},f=iv.factory||{},pub=iv.publication||{};
 const factory=(f.milestones||[]).filter(r=>record(r.requestId)&&r.factoryVisibilityVerified===true&&time(r.verifiedAt)&&day(r.verifiedAt)===date)
  .map(r=>{const entry=admitted.rows.find(x=>x.requestId===r.requestId);const visibilityAt=time(r.factoryVisibilityAt)?r.factoryVisibilityAt:r.verifiedAt;const elapsed=entry? visibilityAt-Date.parse(entry.armedAt):null;
   return {requestId:r.requestId,outputCount:r.outputCount,verifiedAt:r.verifiedAt,visibilityAt,
    // A positive actual membership observed within the deadline is proof.
    // A later observation is only a late observation, not a measured SLA miss.
    factoryWithin30MinutesProven:elapsed!==null&&elapsed>=0&&elapsed<1800000};});
 const factories=boundedMap(old?.factory,factory,x=>x.requestId);
 const publications=boundedMap(old?.publication,(pub.verified||[]).filter(r=>record(r.id)&&time(r.verifiedAt)&&day(r.verifiedAt)===date)
  .map(r=>({id:r.id,disposition:r.disposition,checkedAt:r.checkedAt,verifiedAt:r.verifiedAt})),x=>x.id);
 const observedOwners=g.agents.filter(r=>r.status==="observed").length;
 const stageCounts=Object.fromEntries(g.stages.map(r=>[r.id,{status:r.status,count:r.count}]));
 const gaps=g.stages.filter(r=>r.status!=="observed_no_exception_in_scope").length;
 return {schema:1,day:date,timezone:"America/Chicago",source:"natural_judy_governance",status:"observed_not_acceptance",
  firstSettledAt:old?.firstSettledAt??at,lastSettledAt:at,cycles:(old?.cycles??0)+1,
  checkedCycles:(old?.checkedCycles??0)+(a.status==="checked"?1:0),
  allOwnersObservedCycles:(old?.allOwnersObservedCycles??0)+(observedOwners===5?1:0),
  maxGapStages:Math.max(old?.maxGapStages??0,gaps),scope:g.scope,opening:old?.opening??current,closing:current,
  openingIds,closingIds,seenIds:observedIds.slice(0,CAP),caseIdentityCoverageLimited:clipped||!openingIds,distinctObservedArrivals:arrivals,disappearedNotVerifiedExits:disappeared,
  lastStageCounts:stageCounts,admission:admitted.rows,factory:factories.rows,publication:publications.rows,
  coverageLimited:!!(old?.coverageLimited||clipped||!openingIds||state.coverageLimited||e?.coverageLimited||pub.capacityLimited||f.capacityLimited||admitted.limited||factories.limited||publications.limited),
  unresolvedPublicationReceipts:pub.remainingDistinctOutputs??null,wholeRequestClearance:false,commercialAcceptance:false};
}
export async function recordDailyJudyAcceptance(bucket,state){
 if(!bucket?.get||!bucket?.put||!time(state?.lastAttempt?.settledAt))return "unavailable";
 const key="studio/recovery/judy-acceptance-5787/days/"+day(state.lastAttempt.settledAt)+".json";
 const current=await bucket.get(key);
 if(current&&(!current.etag||!Number.isSafeInteger(current.size)||current.size>MAX_BYTES))return "unavailable";
 const previous=current?await current.json():null;
 const next=mergeDailyJudyAcceptance(previous,state);
 if(!next)return "stale_or_invalid";
 const body=JSON.stringify(next);
 if(new TextEncoder().encode(body).length>MAX_BYTES)return "capacity_limited";
 const result=await bucket.put(key,body,{onlyIf:current?{etagMatches:current.etag}:{etagDoesNotMatch:"*"},
  httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
 return result?"recorded":"contended";
}
