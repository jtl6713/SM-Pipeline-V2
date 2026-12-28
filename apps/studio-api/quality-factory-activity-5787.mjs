/** #5787: compact observed Quality scan evidence, no DB reads or action authority. */
export const QUALITY_ACTIVITY_KEY="studio/recovery/quality-factory-activity-5787.v1.json";
const CAP=128, FRESH_MS=10*60_000;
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
function validState(v,now) {
 return v?.schema===1&&time(v.lastAttempt?.settledAt,now)&&time(v.lastAttempt?.startedAt,v.lastAttempt.settledAt)&&
  ["checked","unavailable"].includes(v.lastAttempt.status)&&Array.isArray(v.cases)&&v.cases.length<=CAP&&
  v.cases.every(c=>RECORD.test(c.requestId)&&(!c.contentId||OWNER_ID.test(c.contentId))&&OPEN.has(c.firstStatus)&&
   STATUS.has(c.lastStatus)&&time(c.firstSeen,now)&&time(c.lastSeen,now)&&c.lastSeen>=c.firstSeen)&&
  new Set(v.cases.map(key)).size===v.cases.length&&typeof v.coverageLimited==="boolean"&&
  (v.lastScan===null||time(v.lastScan?.checkedAt,v.lastAttempt.settledAt)&&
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
export function mergeQualityFactoryActivity(previous,{startedAt,settledAt,report,receipt},now=Date.now()) {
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
  if(prior) {
   // Absence from a sample, status movement, and a repair return are NOT
   // independently verified exits. Retain until a revision-bound proof consumer
   // is connected; expose latest observations without implying clearance.
   cases.set(id,{...prior,lastSeen:checkedAt,lastStatus:row.status,lastStage:row.stage});
  } else if(OPEN.has(row.status)) {
   if(cases.size>=CAP){coverageLimited=true;continue;}
   cases.set(id,{requestId:row.requestId,contentId:row.contentId,firstSeen:checkedAt,lastSeen:checkedAt,
    firstStatus:row.status,lastStatus:row.status,lastStage:row.stage});
  }
 }
 const next={schema:1,lastAttempt,lastScan:checked?{checkedAt,scanned:report.scanned,
  repairRequired:report.incomplete_count,verificationRequired:report.verification_required_count,
  findings:report.findings.length,priorFactoryReview:rows.filter(r=>r.status==="past_factory_review").length,
  independentlyReadyForApproval:rows.filter(r=>r.status==="awaiting_human_factory_approval").length}:previous?.lastScan??null,
  cases:[...cases.values()],coverageLimited};
 return validState(next,now)?next:null;
}
export async function recordQualityFactoryActivity(bucket,observation,now=Date.now()) {
 if(!bucket?.get||!bucket?.put)return "unavailable";
 // At most two conditional attempts on the same small fixed key.
 for(let attempt=0;attempt<2;attempt++) {
  const current=await readQualityFactoryActivity(bucket,now);
  const next=mergeQualityFactoryActivity(current?.state,observation,now);
  if(!next)return "stale_or_invalid";
  const written=await bucket.put(QUALITY_ACTIVITY_KEY,JSON.stringify(next),{onlyIf:current?.etag?
   {etagMatches:current.etag}:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
  if(written)return "recorded";
 }
 return "contended";
}
export function summarizeQualityFactoryActivity(state,now=Date.now()) {
 if(!validState(state,now))return null;
 const a=state.lastAttempt,s=state.lastScan;
 const fresh=now-a.settledAt<FRESH_MS;
 return {source:"scheduled_quality_factory_handoff_scan",sourceVersion:"quality-factory-activity.1",fresh,
  status:!fresh?"stale":a.status==="checked"?"recent_settlement":"blocked_or_degraded",
  lastSettledAt:a.settledAt,lastSuccessfulScanAt:s?.checkedAt??null,
  lastInvocation:a.status==="checked"?{examined:s.scanned,repairRequired:s.repairRequired,verificationRequired:s.verificationRequired,
   findings:s.findings,priorFactoryReview:s.priorFactoryReview,independentlyReadyForApproval:s.independentlyReadyForApproval,
   repairStatus:a.repairStatus}: {},
  retainedCases:{source:"bounded_observed_request_cases",retained:state.cases.length,
   distinctRequests:new Set(state.cases.map(c=>c.requestId)).size,
   oldestSeen:state.cases.length?Math.min(...state.cases.map(c=>c.firstSeen)):null,
   cap:CAP,coverageLimited:state.coverageLimited,independentExitProofConnected:false}};
}
