/** #5787: Factory diagnostic exit proof, NOT a lifecycle mutation.
 * Reuse the existing independently verified Past Due ledger and immutable
 * receipts. Keep raw candidates, Home parity, holds and ambiguous cases intact.
 */
import { readOverdueLedger } from './recovery-overdue-accountability.mjs';
import { overdueProviderIdentity } from './recovery-overdue-receipt-reconciliation.mjs';
import { savedPublicReceiptMatchesProvider } from './exception-recovery-actions.mjs';
import {authorizedPublicationRetirement,validAuthorizedRetirement,matchesAuthorizedRetirementReceipt,AUTHORIZED_RETIREMENT_PREFIX} from './recovery-authorized-publication-retirement.mjs';
import {historicalRetirementScope,validHistoricalRetirement,historicalReceiptMatches} from './recovery-historical-exception-retirement.mjs';
import { historicalStoryReceipt } from './recovery-historical-story-proof-5787.mjs';
import { isTikTokEmailedManualHandoff,normalizeTikTokDraftStatus } from './tiktok-emailed-handoff.mjs';
const REC=/^rec[A-Za-z0-9]{14}$/;
const REASON=/^[a-z0-9_]{1,80}$/;
const MAX_RECEIPTS=85, MAX_CACHE=128, MAX_RECEIPT_BYTES=8192;
const PREFIX='studio/state/recovery-4874/overdue-resolutions-v1/';
const clean=v=>typeof v==='string'?v.trim():'';
const time=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const timestamp=v=>typeof v==='string'?Date.parse(v):NaN;
const one=a=>Array.isArray(a)&&a.length===1?a[0]:null;
const receiptCache=new WeakMap();
const DAY=86400000;
function publicUrl(value,hosts){
 try{
  const u=new URL(value);
  return u.protocol==='https:'&&hosts.includes(u.hostname.toLowerCase())&&!u.username&&!u.password&&!u.port&&!u.hash?u:null;
 }catch{return null;}
}
function storyPath(value){
 const u=publicUrl(value,['instagram.com','www.instagram.com']);
 if(!u||u.search)return null;
 const path=u.pathname.replace(/\/$/,'');
 return /^\/stories\/[A-Za-z0-9._]+\/\d{6,35}$/.test(path)?path:null;
}
function exactFacebookVideoLink(value){
 const u=publicUrl(value,['facebook.com','www.facebook.com']);
 if(!u)return null;
 const path=u.pathname.replace(/\/$/,'');
 if(['fbid','story_fbid','id'].some(k=>u.searchParams.has(k)))return null;
 if(path==='/watch'){
  const ids=u.searchParams.getAll('v');
  return ids.length===1&&/^\d{6,35}$/.test(ids[0])?ids[0]:null;
 }
 if(u.searchParams.has('v'))return null;
 return /^\/(?:reels?|videos)\/(\d{6,35})$/.exec(path)?.[1]??
  /^\/[A-Za-z0-9._-]+\/(?:posts|videos|reels?)\/(\d{6,35})$/.exec(path)?.[1]??null;
}
function canonicalCandidate(record,now){
 const f=record?.fields||{};
 if(!REC.test(record?.id||'')||!REC.test(one(f.Content_Profile)||'')||
    !Number.isSafeInteger(Number(f.Output_ID))||Number(f.Output_ID)<1||
    f.Output_Status!=='Published'||f.Publish_Status!=='Published'||
    ![true,false].includes(f.Do_Not_Publish)||f.Test_Run_ID||!Object.hasOwn(f,'Publish_Hold_Reason')||f.Publish_Hold_Reason||
    f.Publish_Locked_By||f.Studio_Render_Review_Hold_Active===true||
    f.Manual_Fallback_Required===true||f.SM_Creative_QA_Hold||f.SM_Creative_QA_Hold_2593||
    f.Render_Status==='Failed'||!Number.isFinite(timestamp(f.Published_At))||!Number.isFinite(timestamp(f.Scheduled_Post_Date)))return null;
 const identity=overdueProviderIdentity({platform:f.Platform,platform_output_type:f.Platform_Output_Type,error_messages:f});
 // An unmatched Story/session or TikTok inbox delivery is not public proof.
 if(!identity?.kind||!identity.remoteId||identity.kind==='tiktok_draft')return null;
 // No active owner or recent/invalid lock may disappear. An old ownerless
 // diagnostic timestamp is only terminal evidence if a later exact receipt
 // proves publication; this does not release or change any lock.
 const orphanLockAt=f.Publish_Locked_At?timestamp(f.Publish_Locked_At):null;
 if(f.Publish_Locked_At&&(!time(orphanLockAt,now)||orphanLockAt>now-DAY))return null;
 let historical=null;
 if(f.Do_Not_Publish===true){
  // Only the already-reviewed historical Story generation explicitly
  // requiring this protective flag may qualify. All other holds remain.
  if(orphanLockAt!==null)return null;
  historical=historicalStoryReceipt({id:record.id,profileId:one(f.Content_Profile),platform:f.Platform,source:'factory_publication_reconciliation'},
   {airtable_record_id:record.id,platform:f.Platform,platform_output_type:f.Platform_Output_Type,error_messages:f,
    output_status:f.Output_Status,publish_status:f.Publish_Status,do_not_publish:f.Do_Not_Publish,test_run_id:f.Test_Run_ID,
    platform_post_url:f.Platform_Post_URL,published_at:f.Published_At,scheduled_post_date:f.Scheduled_Post_Date},identity,now);
  if(!historical||historical.historicalProof.outputNumber!==Number(f.Output_ID))return null;
 }
 return {f,identity,profile:one(f.Content_Profile),number:Number(f.Output_ID),orphanLockAt,historical};
}
function sameSummary(summary,record,candidate,now){
 return summary?.id===record.id&&summary.profileId===candidate.profile&&summary.platform===candidate.f.Platform&&
   summary.disposition==='published'&&summary.remoteId===candidate.identity.remoteId&&
   time(summary.checkedAt,now)&&time(summary.resolvedAt,now)&&summary.resolvedAt>=summary.checkedAt&&
   time(summary.publishedAt,summary.checkedAt)&&REASON.test(summary.evidence||'');
}
// Owner inbox delivery is an independently verified automated handoff, never
// proof of public posting. A manually completed row may retain an unrelated
// historical diagnostic (e.g. a Facebook finalization error on TikTok). Keep
// this separate from publication exits and leave manual-action visibility,
// raw evidence, schedules, approvals, and all holds untouched.
function canonicalInboxCandidate(record,now){
 const f=record?.fields||{},profile=one(f.Content_Profile),number=Number(f.Output_ID);
 const draft=normalizeTikTokDraftStatus(f.TikTok_Draft_Status);
 const manual=f.Output_Status==='Approved for Publishing'&&f.Publish_Status==='Manual Publish Required'&&draft==='Draft Delivered - Manual Action Required';
 const completed=f.Output_Status==='Published'&&f.Publish_Status==='Published'&&draft==='Manual Completion Received';
 if(!REC.test(record?.id||'')||!REC.test(profile||'')||!Number.isSafeInteger(number)||number<1||f.Platform!=='TikTok'||
    !(manual||completed)||!isTikTokEmailedManualHandoff(record)||f.Review_Status!=='Approved'||
    !['Rendered','Native Photo Route'].includes(f.Render_Status)||f.Publish_Retry_Eligible!==false||f.Do_Not_Publish!==false||
    f.Test_Run_ID||!Object.hasOwn(f,'Publish_Hold_Reason')||f.Publish_Hold_Reason||f.Publish_Locked_By||
    f.Studio_Render_Review_Hold_Active===true||f.Factory_Review_Handoff_Safety_Hold_At||f.SM_Creative_QA_Hold||f.SM_Creative_QA_Hold_2593||
    f.Manual_Fallback_Required===true||!Number.isFinite(timestamp(f.Scheduled_Post_Date)))return null;
 if(completed?!time(timestamp(f.Published_At),now):Boolean(f.Published_At||f.Platform_Post_URL||f.Platform_Post_ID||f.Manual_Published_URL))return null;
 const identity=overdueProviderIdentity({platform:f.Platform,platform_output_type:f.Platform_Output_Type,error_messages:f});
 if(identity?.kind!=='tiktok_draft'||!identity.remoteId||identity.session!==identity.remoteId)return null;
 const proofTimes=[f.TikTok_Draft_Email_Sent_At,f.TikTok_Draft_Delivered_At].filter(Boolean).map(timestamp);
 if(!proofTimes.length||proofTimes.some(t=>!time(t,now)))return null;
 const orphanLockAt=f.Publish_Locked_At?timestamp(f.Publish_Locked_At):null;
 if(f.Publish_Locked_At&&(!time(orphanLockAt,now)||orphanLockAt>now-DAY))return null;
 return {f,profile,number,identity,proofTimes,orphanLockAt};
}
function sameInboxSummary(summary,record,c,now){
 return summary?.id===record.id&&summary.profileId===c.profile&&summary.platform==='TikTok'&&summary.disposition==='delivered_to_inbox'&&
   summary.evidence==='tiktok_exact_publish_id_inbox_delivery'&&summary.remoteId===c.identity.remoteId&&summary.publishedAt==null&&
   time(summary.checkedAt,now)&&time(summary.resolvedAt,now)&&summary.resolvedAt>=summary.checkedAt&&
   c.proofTimes.every(t=>t<=summary.checkedAt)&&(c.orphanLockAt===null||summary.checkedAt>c.orphanLockAt);
}
export function factoryInboxReceiptMatchesCanonical(record,summary,receipt,now=Date.now()){
 const c=canonicalInboxCandidate(record,now);if(!c||!sameInboxSummary(summary,record,c,now))return false;
 const f=c.f;
 return Boolean(receipt?.schema===1&&['id','profileId','platform','disposition','remoteId','evidence','checkedAt','source'].every(k=>receipt[k]===summary[k])&&
   receipt.kind==='tiktok_draft'&&receipt.session===c.identity.session&&receipt.publishedAt==null&&receipt.postId==null&&receipt.permalink==null&&
   (f.Published_At?timestamp(receipt.canonicalPublishedAt)===timestamp(f.Published_At)&&timestamp(f.Published_At)<=receipt.checkedAt:receipt.canonicalPublishedAt==null)&&
   (receipt.observedScheduleAt??receipt.dueAt)===timestamp(f.Scheduled_Post_Date));
}
export function factoryReceiptMatchesCanonical(record,summary,receipt,now=Date.now()){
 const c=canonicalCandidate(record,now);if(!c||!sameSummary(summary,record,c,now))return false;
 const f=c.f,id=c.identity;
 if(receipt?.schema!==1||!['id','profileId','platform','disposition','remoteId','evidence','publishedAt','checkedAt'].every(k=>receipt[k]===summary[k])||
    receipt.kind!==id.kind||(receipt.session??null)!==(id.session??null)||receipt.source!==summary.source||
    timestamp(receipt.canonicalPublishedAt)!==timestamp(f.Published_At)||timestamp(f.Published_At)>receipt.checkedAt||
    !Number.isFinite(receipt.observedScheduleAt??receipt.dueAt)||(receipt.observedScheduleAt??receipt.dueAt)!==timestamp(f.Scheduled_Post_Date))return false;
 if(c.orphanLockAt!==null&&receipt.checkedAt<=c.orphanLockAt)return false;
 if(c.historical){
  const h=c.historical;
  if(receipt.evidence!==h.evidence||receipt.permalink!==h.permalink||receipt.publishedAt!==h.publishedAt||
      !Object.keys(h.historicalProof).every(k=>receipt.historicalProof?.[k]===h.historicalProof[k]))return false;
 }
 // Every saved permalink, not just one matching link, must identify the same
 // provider post. Preserve a conflicting/new URL as an outstanding diagnostic.
 for(const url of [f.Platform_Post_URL,f.Manual_Published_URL].map(clean).filter(Boolean)){
  if(savedPublicReceiptMatchesProvider({fields:{Platform_Post_URL:url}},{permalink:receipt.permalink,platform:f.Platform}))continue;
  if(id.kind==='instagram_story'&&storyPath(url)&&storyPath(url)===storyPath(receipt.permalink))continue;
  // Provider-confirmed Facebook video IDs are global, unlike profile slugs.
  // Compare whole numeric path/query identities, never substring matching.
  if(id.kind==='facebook_reel'&&receipt.evidence==='facebook_owned_page_exact_reel_complete'&&
      /^\d{6,35}$/.test(receipt.accountId||'')&&exactFacebookVideoLink(url)===id.remoteId&&
      exactFacebookVideoLink(receipt.permalink)===id.remoteId)continue;
  return false;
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
 const unchanged={rows,rawCount:rows.length,verifiedOutputNumbers:[],retiredOutputNumbers:[],inboxOutputNumbers:[],status:'not_required'};
 if(!bucket?.get||!rows.some(row=>canonicalCandidate(row,now)||canonicalInboxCandidate(row,now)||authorizedPublicationRetirement(row.id)||historicalRetirementScope(row.id)))return unchanged;
 try{
  const {ledger}=await readOverdueLedger(bucket,now);if(!ledger)return {...unchanged,status:'unavailable'};
  const open=new Set(ledger.entries.map(e=>e.id)),summaries=new Map(),conflicts=new Set();
  for(const r of [...ledger.resolved,...(ledger.factoryReceiptCohortResolved||[]),...(ledger.factoryReceiptSupplementResolved||[])]){
   const p=summaries.get(r.id);
   if(p&&p.checkedAt===r.checkedAt&&['profileId','platform','remoteId','disposition','evidence','publishedAt','resolvedAt','source'].some(k=>p[k]!==r[k]))conflicts.add(r.id);
   if(!p||r.checkedAt>p.checkedAt)summaries.set(r.id,r);
  }
  const verified=new Set(),numbers=[],retiredNumbers=[],inboxNumbers=[];let checked=0;
  const retired=new Map([...(ledger.factoryReceiptCohortRetired??[]).filter(r=>validAuthorizedRetirement(r,now)),...(ledger.factoryHistoricalRetired??[]).filter(r=>validHistoricalRetirement(r,now))].map(r=>[r.id,r]));
  for(const row of rows){
   const disposition=retired.get(row.id);
   if(disposition&&!open.has(row.id)&&!summaries.has(row.id)&&!conflicts.has(row.id)&&checked<MAX_RECEIPTS){
    checked++;
    let receipt;try{receipt=await exactReceipt(bucket,AUTHORIZED_RETIREMENT_PREFIX+row.id+'/'+disposition.checkedAt+'.json');}catch{continue;}
    if(matchesAuthorizedRetirementReceipt(row,disposition,receipt,now)||historicalReceiptMatches(row,disposition,receipt,now)){verified.add(row.id);retiredNumbers.push(disposition.number);continue;}
   }
   const summary=summaries.get(row.id),inbox=canonicalInboxCandidate(row,now);
   if(inbox&&summary&&!open.has(row.id)&&!conflicts.has(row.id)&&sameInboxSummary(summary,row,inbox,now)&&checked<MAX_RECEIPTS){
    checked++;
    let receipt;try{receipt=await exactReceipt(bucket,PREFIX+row.id+'/'+summary.checkedAt+'.json');}catch{continue;}
    if(factoryInboxReceiptMatchesCanonical(row,summary,receipt,now)){verified.add(row.id);inboxNumbers.push(inbox.number);continue;}
   }
   const c=canonicalCandidate(row,now);
   if(!c||!summary||open.has(row.id)||conflicts.has(row.id)||!sameSummary(summary,row,c,now)||checked>=MAX_RECEIPTS)continue;
   checked++;
   let receipt;try{receipt=await exactReceipt(bucket,PREFIX+row.id+'/'+summary.checkedAt+'.json');}catch{continue;}
   if(factoryReceiptMatchesCanonical(row,summary,receipt,now)){verified.add(row.id);numbers.push(c.number);}
  }
  return {rows:rows.filter(row=>!verified.has(row.id)),rawCount:rows.length,verifiedOutputNumbers:numbers.sort((a,b)=>a-b),retiredOutputNumbers:retiredNumbers.sort((a,b)=>a-b),inboxOutputNumbers:inboxNumbers.sort((a,b)=>a-b),status:'checked'};
 }catch{return {...unchanged,status:'unavailable'};}
}
