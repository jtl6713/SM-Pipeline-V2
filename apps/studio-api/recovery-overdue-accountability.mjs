// #4874 durable overdue accountability. A missing Home member is not resolution
// evidence: only an authoritative provider receipt closes an entry.
//
// The ledger is its own compare-and-set object. It deliberately does not live in
// past_due.json: that ownership record is reread every minute, is size-capped by
// the protected readback, and must never lose a settlement race to a receipt.
import {sanitizeHistoricalPastDueHandoff} from './recovery-past-due-handoff.mjs';
export const OVERDUE_LEDGER_KEY='studio/state/recovery-4874/overdue-accountability-v1.json';
const RECEIPT_PREFIX='studio/state/recovery-4874/overdue-resolutions-v1/';
const MAX_ENTRIES=256,MAX_RESOLVED=32,MINUTE=60000;
const RECORD=/^rec[A-Za-z0-9]{14}$/,REASON=/^[a-z0-9_]{1,80}$/;
const PLATFORMS=['Facebook','Instagram','TikTok','YouTube'];
const STATES=['overdue','verification_required'];
const time=v=>Number.isSafeInteger(v)&&v>0;
// Minutes until an unresolved entry is verified again. Never gives up.
const BACKOFF=[5,15,30,60,120,240,360];
export const overdueRetryDelay=checks=>BACKOFF[Math.min(Math.max(checks,1),BACKOFF.length)-1]*MINUTE;
const validEntry=(row,now)=>RECORD.test(row?.id||'')&&time(row.firstSeen)&&row.firstSeen<=now&&
 time(row.lastSeen)&&row.lastSeen>=row.firstSeen&&row.lastSeen<=now&&STATES.includes(row.state);

export function reconcileOverdueAccountability(previous, handoff, now) {
 const fresh=sanitizeHistoricalPastDueHandoff(handoff,now);
 if(!fresh) return null;
 if(!Array.isArray(previous)||previous.length>MAX_ENTRIES) return null;
 const entries=new Map();
 for(const row of previous){
  if(!validEntry(row,now)||entries.has(row.id))return null;
  if(row.state==='verification_required'){entries.set(row.id,row);continue;}
  // Leaving Home is a new event: verify it now, not at the old backoff.
  const {checks,nextCheckAt,...rest}=row;
  entries.set(row.id,{...rest,state:'verification_required'});
 }
 const prior=new Map(previous.map(row=>[row.id,row]));
 for(const row of fresh.rows){
  const old=prior.get(row.id);
  if(old&&(old.profileId!==row.profileId||old.platform!==row.platform))return null;
  entries.set(row.id,{...(old?.state==='overdue'?old:old?.source?{source:old.source}:{}),id:row.id,profileId:row.profileId,platform:row.platform,
   dueAt:row.dueAt,firstSeen:old?.firstSeen??fresh.observedAt,
   lastSeen:Math.max(old?.lastSeen??0,fresh.observedAt),state:'overdue'});
 }
 if(entries.size>MAX_ENTRIES)return null;
 return [...entries.values()].sort((a,b)=>a.firstSeen-b.firstSeen||a.id.localeCompare(b.id));
}

const validLedger=(s,now)=>s?.schema===1&&time(s.observedAt)&&(s.factoryReceiptCohortVersion===undefined||s.factoryReceiptCohortVersion===1)&&Array.isArray(s.entries)&&
 s.entries.length<=MAX_ENTRIES&&s.entries.every(e=>validEntry(e,now)&&PLATFORMS.includes(e.platform)&&RECORD.test(e.profileId||''))&&
 new Set(s.entries.map(e=>e.id)).size===s.entries.length&&
 Array.isArray(s.resolved)&&s.resolved.length<=MAX_RESOLVED&&s.resolved.every(r=>RECORD.test(r?.id||'')&&time(r.resolvedAt));
export async function readOverdueLedger(bucket,now=Date.now()){
 const object=await bucket.get(OVERDUE_LEDGER_KEY);
 if(!object)return {ledger:null,etag:null};
 const ledger=await object.json();
 // Unknown content is never replaced: that could erase an open incident.
 if(!object.etag||!validLedger(ledger,now))throw Error('overdue_ledger_invalid');
 return {ledger,etag:object.etag};
}
const meta={httpMetadata:{contentType:'application/json',cacheControl:'private,no-store'}};
const write=async(bucket,ledger,etag)=>Boolean(await bucket.put(OVERDUE_LEDGER_KEY,JSON.stringify(ledger),
 {onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'},...meta}));

/** Merge one complete, sealed Home membership. Unchanged membership writes at
 * most twice an hour. */
export async function recordOverdueObservation(bucket,handoff,now=Date.now()){
 if(!bucket?.get||!bucket?.put)return {status:'unavailable'};
 try{
  const {ledger,etag}=await readOverdueLedger(bucket,now);
  if(ledger&&!(handoff?.observedAt>ledger.observedAt))return {status:'already_observed',open:ledger.entries.length};
  // A cached snapshot taken before a verified resolution cannot reopen it.
  const settled=new Map((ledger?.resolved??[]).map(r=>[r.id,r.resolvedAt]));
  const rows=Array.isArray(handoff?.rows)?handoff.rows.filter(r=>!(settled.get(r?.id)>=handoff.observedAt)):handoff?.rows;
  const previous=ledger?.entries??[];
  const entries=reconcileOverdueAccountability(previous,{...handoff,rows},now);
  if(entries===null)return {status:'observation_rejected',open:previous.length};
  const shape=list=>JSON.stringify(list.map(({lastSeen,...e})=>e));
  if(ledger&&shape(entries)===shape(previous)&&handoff.observedAt-ledger.observedAt<30*MINUTE)
   return {status:'unchanged',open:entries.length};
  const next={...ledger,schema:1,observedAt:handoff.observedAt,entries,resolved:ledger?.resolved??[]};
  return {status:await write(bucket,next,etag)?'recorded':'contended',open:entries.length};
 }catch{return {status:'unavailable'};}
}

/** Enroll an exact, independently observed Factory cohort once, without
 * replacing Home membership or treating its publication status as proof.
 * The enrollment version is saved atomically with entries, and survives
 * Home observations and the bounded recent-resolution ring.
 */
export async function enrollFactoryReceiptCohort(bucket,ledger,etag,cohort,version,now){
 if(ledger?.factoryReceiptCohortVersion===version)return {status:'already_enrolled',ledger};
 if(ledger?.factoryReceiptCohortVersion!==undefined||!Number.isSafeInteger(version)||version<1||
    !Array.isArray(cohort)||!cohort.length||cohort.length>MAX_ENTRIES||
    new Set(cohort.map(r=>r.id)).size!==cohort.length)return {status:'cohort_rejected',ledger};
 const entries=new Map((ledger?.entries??[]).map(e=>[e.id,e]));
 const resolved=new Map((ledger?.resolved??[]).map(e=>[e.id,e]));
 for(const row of cohort){
  if(!RECORD.test(row?.id||'')||!RECORD.test(row?.profileId||'')||!PLATFORMS.includes(row.platform))
   return {status:'cohort_rejected',ledger};
  const old=entries.get(row.id)??resolved.get(row.id);
  if(old){
   if(old.profileId!==row.profileId||old.platform!==row.platform)return {status:'cohort_identity_mismatch',ledger};
   continue;
  }
  entries.set(row.id,{id:row.id,profileId:row.profileId,platform:row.platform,dueAt:null,
   firstSeen:now,lastSeen:now,nextCheckAt:now,state:'verification_required',source:'factory_publication_reconciliation'});
 }
 if(entries.size>MAX_ENTRIES)return {status:'cohort_capacity_deferred',ledger};
 const next={schema:1,observedAt:ledger?.observedAt??now,entries:[...entries.values()],
  resolved:ledger?.resolved??[],factoryReceiptCohortVersion:version};
 return await write(bucket,next,etag)?{status:'enrolled',ledger:next}:{status:'contended',ledger};
}

export function overdueEntriesDue(ledger,now,limit){
 return (ledger?.entries??[]).filter(e=>!(e.nextCheckAt>now))
  .sort((a,b)=>(a.state==='overdue')-(b.state==='overdue')||(a.nextCheckAt??0)-(b.nextCheckAt??0)||a.dueAt-b.dueAt||a.id.localeCompare(b.id))
  .slice(0,limit);
}

const validResolution=(r,e,now)=>r&&r.id===e.id&&r.profileId===e.profileId&&r.platform===e.platform&&
 ['published','delivered_to_inbox'].includes(r.disposition)&&(r.disposition==='published'||r.platform==='TikTok')&&
 typeof r.remoteId==='string'&&r.remoteId.length>0&&r.remoteId.length<=200&&REASON.test(r.evidence||'')&&
 time(r.checkedAt)&&r.checkedAt<=now&&now-r.checkedAt<=60000&&r.checkedAt>=e.lastSeen&&
 (r.disposition!=='published'||r.platform==='TikTok'||(time(r.publishedAt)&&r.publishedAt<=r.checkedAt));

/** Apply independently verified outcomes. An immutable receipt is stored and
 * read back before its entry may leave the ledger. Losing the ledger write
 * leaves the incident open, to be verified again. */
export async function applyOverdueOutcomes(bucket,outcomes,now=Date.now()){
 if(!bucket?.get||!bucket?.put||!Array.isArray(outcomes))return {status:'unavailable',resolved:[]};
 if(!outcomes.length)return {status:'idle',resolved:[]};
 const stored=new Set();
 try{
  for(let attempt=0;attempt<2;attempt++){
   const {ledger,etag}=await readOverdueLedger(bucket,now);
   if(!ledger)return {status:'unavailable',resolved:[]};
   const byId=new Map(outcomes.map(o=>[o.id,o])),entries=[],closed=[];
   for(const entry of ledger.entries){
    const outcome=byId.get(entry.id);
    if(!outcome){entries.push(entry);continue;}
    let reason=REASON.test(outcome.reason||'')?outcome.reason:'unverified';
    if(outcome.resolution){
     const r=outcome.resolution;
     if(validResolution(r,entry,now)){
      const key=RECEIPT_PREFIX+entry.id+'/'+r.checkedAt+'.json';
      const body=JSON.stringify({schema:1,...r,dueAt:entry.dueAt,firstSeen:entry.firstSeen});
      if(!stored.has(key)){
       await bucket.put(key,body,{onlyIf:{etagDoesNotMatch:'*'},...meta});
       const saved=await bucket.get(key);
       if(saved&&JSON.stringify(await saved.json())===body)stored.add(key);
      }
      if(stored.has(key)){
       closed.push({id:r.id,profileId:r.profileId,platform:r.platform,disposition:r.disposition,remoteId:r.remoteId,
        evidence:r.evidence,publishedAt:r.publishedAt??null,...(entry.source?{source:entry.source}:{}),checkedAt:r.checkedAt,firstSeen:entry.firstSeen,resolvedAt:now});
       continue;
      }
      reason='receipt_not_durable';
     }else reason='stale_or_mismatched_receipt';
    }
    const checks=Math.min((Number.isSafeInteger(entry.checks)?entry.checks:0)+1,1000);
    entries.push({...entry,checks,nextCheckAt:now+overdueRetryDelay(checks),reason});
   }
   const gone=new Set(closed.map(r=>r.id));
   const next={...ledger,entries,resolved:[...closed,...ledger.resolved.filter(r=>!gone.has(r.id))].slice(0,MAX_RESOLVED)};
   if(await write(bucket,next,etag))return {status:'recorded',resolved:closed,open:entries.length};
  }
  return {status:'contended',resolved:[]};
 }catch{return {status:'unavailable',resolved:[]};}
}

