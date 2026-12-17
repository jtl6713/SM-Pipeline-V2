// Bounded private observational receipt for the EXISTING Home warmer.
// No production/provider writes, extra scan, force refresh or scheduler.
const ROOT='studio/state/home-dashboard-v3/warm-health-4874/';
const CADENCE=300000, RING=12, safeInt=n=>Number.isSafeInteger(n)&&n>0;
export const WARM_OUTCOMES=Object.freeze(['refreshed','fresh','refresh_busy','refresh_contended','newer_head','head_contended','cache_binding_unavailable','scope_unavailable','outage_fenced','canonical_unavailable','circuit_open','source_timeout','warm_exception']);
const slotFor=t=>Math.floor(t/CADENCE);
const keyFor=slot=>ROOT+(slot%RING)+'.json';
const metadata={httpMetadata:{contentType:'application/json',cacheControl:'private,no-store'}};
export function warmOutcome(result){
 return result?.ok===true?'refreshed':WARM_OUTCOMES.includes(result?.skipped)?result.skipped:'warm_exception';
}
export function validWarmReceipt(r,slot,now){
 return r?.schema===1&&Number.isSafeInteger(slot)&&r.slot===slot&&safeInt(r.scheduledAt)&&slotFor(r.scheduledAt)===slot&&new Date(r.scheduledAt).getUTCMinutes()%5===1&&safeInt(r.startedAt)&&r.startedAt>=r.scheduledAt&&safeInt(r.completedAt)&&r.completedAt>=r.startedAt&&r.completedAt<=now&&WARM_OUTCOMES.includes(r.outcome)&&(r.profileCount===null||(Number.isSafeInteger(r.profileCount)&&r.profileCount>0&&r.profileCount<=20))&&(r.headObservedAt===null||(safeInt(r.headObservedAt)&&r.headObservedAt<=r.completedAt));
}
export async function recordDashboardWarmReceipt(bucket,{scheduledAt,startedAt,completedAt=Date.now(),outcome,profileCount=null,headObservedAt=null}){
 const slot=slotFor(scheduledAt),r={schema:1,slot,scheduledAt,startedAt,completedAt,outcome,profileCount,headObservedAt};
 if(!bucket?.get||!bucket?.put||!validWarmReceipt(r,slot,completedAt))return false;
 const key=keyFor(slot),prior=await bucket.get(key);
 if(prior){
  const value=await prior.json();
  if(!Number.isSafeInteger(value?.slot)||value.slot>=slot||!prior.etag)return false;
 }
 const written=await bucket.put(key,JSON.stringify(r),{...metadata,onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:'*'}});
 return Boolean(written);
}
export async function readDashboardWarmReceipts(bucket,now=Date.now()){
 if(!bucket?.get||!safeInt(now))throw Error('recovery_warm_status_unavailable');
 const current=slotFor(now),slots=[current-3,current-2,current-1,current];
 const receipts=await Promise.all(slots.map(async slot=>{
  const v=await bucket.get(keyFor(slot));
  if(!v)return null;
  const r=await v.json();
  return validWarmReceipt(r,slot,now)?r:null;
 }));
 return {schema:1,source:'existing_home_warmer',asOf:now,slots:slots.map((slot,i)=>({slot,receipt:receipts[i]}))};
}
