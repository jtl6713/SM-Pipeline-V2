/** #5787: Factory diagnostic exit proof, NOT a lifecycle mutation.
 * Reuse the existing independently verified Past Due ledger and immutable
 * receipts. Keep raw candidates, Home parity, holds and ambiguous cases intact.
 */
import { readOverdueLedger } from './recovery-overdue-accountability.mjs';
import { overdueProviderIdentity } from './recovery-overdue-receipt-reconciliation.mjs';
import { savedPublicReceiptMatchesProvider } from './exception-recovery-actions.mjs';
const REC=/^rec[A-Za-z0-9]{14}$/;
const REASON=/^[a-z0-9_]{1,80}$/;
const MAX_RECEIPTS=67, MAX_CACHE=128, MAX_RECEIPT_BYTES=8192;
const PREFIX='studio/state/recovery-4874/overdue-resolutions-v1/';
const clean=v=>typeof v==='string'?v.trim():'';
const time=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const timestamp=v=>typeof v==='string'?Date.parse(v):NaN;
const one=a=>Array.isArray(a)&&a.length===1?a[0]:null;
const receiptCache=new WeakMap();
function canonicalCandidate(record){
 const f=record?.fields||{};
 if(!REC.test(record?.id||'')||!REC.test(one(f.Content_Profile)||'')||
    !Number.isSafeInteger(Number(f.Output_ID))||Number(f.Output_ID)<1||
    f.Output_Status!=='Published'||f.Publish_Status!=='Published'||
    f.Do_Not_Publish!==false||f.Test_Run_ID||!Object.hasOwn(f,'Publish_Hold_Reason')||f.Publish_Hold_Reason||
    f.Publish_Locked_At||f.Publish_Locked_By||f.Studio_Render_Review_Hold_Active===true||
    f.Manual_Fallback_Required===true||f.SM_Creative_QA_Hold||f.SM_Creative_QA_Hold_2593||
    f.Render_Status==='Failed'||!Number.isFinite(timestamp(f.Published_At))||!Number.isFinite(timestamp(f.Scheduled_Post_Date)))return null;
 const identity=overdueProviderIdentity({platform:f.Platform,platform_output_type:f.Platform_Output_Type,error_messages:f});
 // An unmatched Story/session or TikTok inbox delivery is not public proof.
 if(!identity?.kind||!identity.remoteId||identity.kind==='tiktok_draft')return null;
 return {f,identity,profile:one(f.Content_Profile),number:Number(f.Output_ID)};
}
function sameSummary(summary,record,candidate,now){
 return summary?.id===record.id&&summary.profileId===candidate.profile&&summary.platform===candidate.f.Platform&&
   summary.disposition==='published'&&summary.remoteId===candidate.identity.remoteId&&
   time(summary.checkedAt,now)&&time(summary.resolvedAt,now)&&summary.resolvedAt>=summary.checkedAt&&
   time(summary.publishedAt,summary.checkedAt)&&REASON.test(summary.evidence||'');
}
export function factoryReceiptMatchesCanonical(record,summary,receipt,now=Date.now()){
 const c=canonicalCandidate(record);if(!c||!sameSummary(summary,record,c,now))return false;
 const f=c.f,id=c.identity;
 if(receipt?.schema!==1||!['id','profileId','platform','disposition','remoteId','evidence','publishedAt','checkedAt'].every(k=>receipt[k]===summary[k])||
    receipt.kind!==id.kind||(receipt.session??null)!==(id.session??null)||receipt.source!==summary.source||
    timestamp(receipt.canonicalPublishedAt)!==timestamp(f.Published_At)||timestamp(f.Published_At)>receipt.checkedAt||
    !Number.isFinite(receipt.observedScheduleAt??receipt.dueAt)||(receipt.observedScheduleAt??receipt.dueAt)!==timestamp(f.Scheduled_Post_Date))return false;
 // Every saved permalink, not just one matching link, must identify the same
 // provider post. Preserve a conflicting/new URL as an outstanding diagnostic.
 for(const url of [f.Platform_Post_URL,f.Manual_Published_URL].map(clean).filter(Boolean)){
  if(!savedPublicReceiptMatchesProvider({fields:{Platform_Post_URL:url}},{permalink:receipt.permalink,platform:f.Platform}))return false;
 }
 return true;
}
async function exactReceipt(bucket,key){
 let cache=receiptCache.get(bucket);if(!cache){cache=new Map();receiptCache.set(bucket,cache);}
 if(cache.has(key))return cache.get(key);
 const object=await bucket.get(key);if(!object||!object.etag||(object.size!=null&&object.size>MAX_RECEIPT_BYTES))return null;
 const r=await object.json();if(!r||new TextEncoder().encode(JSON.stringify(r)).length>MAX_RECEIPT_BYTES)return null;
 // Immutable keys were created with etagDoesNotMatch:* and read back before
 // ledger closure. Never cache the mutable ledger, authorization or rows.
 if(cache.size>=MAX_CACHE)cache.delete(cache.keys().next().value);
 cache.set(key,r);return r;
}
export async function excludeVerifiedFactoryPublications(rows,bucket,now=Date.now()){
 const unchanged={rows,rawCount:rows.length,verifiedOutputNumbers:[],status:'not_required'};
 if(!bucket?.get||!rows.some(canonicalCandidate))return unchanged;
 try{
  const {ledger}=await readOverdueLedger(bucket,now);if(!ledger)return {...unchanged,status:'unavailable'};
  const open=new Set(ledger.entries.map(e=>e.id)),summaries=new Map(),conflicts=new Set();
  for(const r of [...ledger.resolved,...(ledger.factoryReceiptCohortResolved||[])]){
   const p=summaries.get(r.id);
   if(p&&p.checkedAt===r.checkedAt&&['profileId','platform','remoteId','disposition','evidence','publishedAt','resolvedAt','source'].some(k=>p[k]!==r[k]))conflicts.add(r.id);
   if(!p||r.checkedAt>p.checkedAt)summaries.set(r.id,r);
  }
  const verified=new Set(),numbers=[];let checked=0;
  for(const row of rows){
   const c=canonicalCandidate(row),summary=summaries.get(row.id);
   if(!c||!summary||open.has(row.id)||conflicts.has(row.id)||!sameSummary(summary,row,c,now)||checked>=MAX_RECEIPTS)continue;
   checked++;
   let receipt;try{receipt=await exactReceipt(bucket,PREFIX+row.id+'/'+summary.checkedAt+'.json');}catch{continue;}
   if(factoryReceiptMatchesCanonical(row,summary,receipt,now)){verified.add(row.id);numbers.push(c.number);}
  }
  return {rows:rows.filter(row=>!verified.has(row.id)),rawCount:rows.length,verifiedOutputNumbers:numbers.sort((a,b)=>a-b),status:'checked'};
 }catch{return {...unchanged,status:'unavailable'};}
}
