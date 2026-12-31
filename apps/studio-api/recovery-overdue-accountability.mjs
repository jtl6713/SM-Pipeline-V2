// #4874 durable overdue accountability. A missing Home member is not resolution
// evidence: only an authoritative provider receipt closes an entry.
//
// The ledger is its own compare-and-set object. It deliberately does not live in
// past_due.json: that ownership record is reread every minute, is size-capped by
// the protected readback, and must never lose a settlement race to a receipt.
import {NATIVE_STORY_CAPTURE_LIMIT,validNativeStoryEvent,sameStoryEvent,storyReceiptKey} from './native-story-receipt-capture.mjs';
import {PRODUCTION_PROFILE_UUIDS} from './fbs4-exact-receipt-3096.mjs';
import {auditedFacebookStoryRetirement,verifyFacebookStoryOwnerRetirement,FACEBOOK_STORY_RETIREMENT_AUDITED_AT,PUBLICATION_OWNER_RETIREMENT,publicationOwnerRetirementCandidate,verifyPublicationOwnerRetirement} from './factory-facebook-story-retirement-proof.mjs';
import {authorizedRetirementProof,validAuthorizedRetirement,authorizedRetirementReceipt,AUTHORIZED_RETIREMENT_PREFIX} from './recovery-authorized-publication-retirement.mjs';
import {HISTORICAL_RETIREMENT_ROSTER,HISTORICAL_RETIREMENT_SOURCE,HISTORICAL_RETIREMENT_AT,historicalRetirementProof,validHistoricalRetirement} from './recovery-historical-exception-retirement.mjs';
import {sanitizeHistoricalPastDueHandoff} from './recovery-past-due-handoff.mjs';
export const OVERDUE_LEDGER_KEY='studio/state/recovery-4874/overdue-accountability-v1.json';
const OWNER_RETIREMENT_PREFIX='studio/state/recovery-4874/owner-retirement-resolutions-v1/';
const RECEIPT_PREFIX='studio/state/recovery-4874/overdue-resolutions-v1/';
const MAX_ENTRIES=256,MAX_RESOLVED=32,MINUTE=60000;
const SUPPLEMENT=Object.freeze({id:'recAN0KGpQ5tABO7D',number:12886,platform:'Facebook',profileId:'recF7UAn0LkMZZrWZ'});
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

const diagnosticStates=new Set(['story_registered','hold_authentication_unknown','canonical_identity_unverified','capacity_deferred']);
const validOwnerRetirement=(r,now)=>{const p=auditedFacebookStoryRetirement(r?.id),proof=r?.ownerRetirement;return Boolean(p&&r.kind==='story'&&r.status==='story_registered'&&r.number===p.number&&!r.receipt&&
 proof?.kind==='owner_retired_facebook_story'&&proof.holdSetAt===p.holdSetAt&&proof.eventAt===p.eventAt&&proof.auditedAt===FACEBOOK_STORY_RETIREMENT_AUDITED_AT&&
 time(proof.checkedAt)&&proof.checkedAt>=proof.auditedAt&&proof.checkedAt<=now);};
const validDiagnostic=(r,now)=>Number.isSafeInteger(r?.number)&&r.number>0&&diagnosticStates.has(r.status)&&['story','hold'].includes(r.kind)&&
 time(r.checkedAt)&&r.checkedAt<=now&&(r.id===undefined||RECORD.test(r.id))&&
 (r.nextCheckAt===undefined||time(r.nextCheckAt))&&(r.ownerRetirement===undefined||validOwnerRetirement(r,now))&&
 (r.verificationRegistered===undefined||(r.kind==='hold'&&r.status==='hold_authentication_unknown'&&r.verificationRegistered===true&&RECORD.test(r.id)))&&
 (r.receipt===undefined||(((r.kind==='story'&&r.status==='story_registered')||(r.kind==='hold'&&r.verificationRegistered===true))&&time(r.receipt.publishedAt)&&time(r.receipt.checkedAt)&&time(r.receipt.resolvedAt)&&
  r.receipt.publishedAt<=r.receipt.checkedAt&&r.receipt.checkedAt<=r.receipt.resolvedAt&&r.receipt.resolvedAt<=now&&
  typeof r.receipt.remoteId==='string'&&r.receipt.remoteId.length>0&&r.receipt.remoteId.length<=200&&REASON.test(r.receipt.evidence)));
const validDiagnostics=(rows,now)=>Array.isArray(rows)&&rows.length<=107&&rows.every(r=>validDiagnostic(r,now))&&
 new Set(rows.map(r=>r.number)).size===rows.length;
const validCaptureQueue=(a,now)=>Array.isArray(a)&&a.length<=NATIVE_STORY_CAPTURE_LIMIT&&a.every(e=>validNativeStoryEvent(e,now))&&new Set(a.map(e=>e.id)).size===a.length;
const validPublicationRetirement=(r,now)=>{const p=PUBLICATION_OWNER_RETIREMENT;return r?.kind==='owner_retired_facebook_story'&&r.id===p.id&&r.number===p.number&&r.profileId===p.profileId&&r.platform==='Facebook'&&r.source==='factory_publication_reconciliation'&&r.holdSetAt===p.holdSetAt&&r.eventAt===p.eventAt&&r.auditedAt===p.auditedAt&&time(r.checkedAt)&&r.checkedAt>=p.auditedAt&&r.checkedAt<=now;};
const validLedger=(s,now)=>s?.schema===1&&(s.factoryHistoricalRetirementVersion===undefined||s.factoryHistoricalRetirementVersion===1)&&(s.factoryHistoricalRetired===undefined||(Array.isArray(s.factoryHistoricalRetired)&&s.factoryHistoricalRetired.length<=17&&s.factoryHistoricalRetired.every(r=>validHistoricalRetirement(r,now))&&new Set(s.factoryHistoricalRetired.map(r=>r.id)).size===s.factoryHistoricalRetired.length))&&(s.factoryReceiptCohortRetired===undefined||(Array.isArray(s.factoryReceiptCohortRetired)&&s.factoryReceiptCohortRetired.length<=16&&s.factoryReceiptCohortRetired.every(r=>validAuthorizedRetirement(r,now))&&new Set(s.factoryReceiptCohortRetired.map(r=>r.id)).size===s.factoryReceiptCohortRetired.length))&&(s.factoryPublicationOwnerRetirement===undefined||validPublicationRetirement(s.factoryPublicationOwnerRetirement,now))&&(s.nativeStoryCaptures===undefined||validCaptureQueue(s.nativeStoryCaptures,now))&&time(s.observedAt)&&(s.factoryReceiptCohortVersion===undefined||s.factoryReceiptCohortVersion===1)&&(s.factoryDiagnosticObservations===undefined||validDiagnostics(s.factoryDiagnosticObservations,now))&&(s.factoryReceiptCohortResolved===undefined||(Array.isArray(s.factoryReceiptCohortResolved)&&s.factoryReceiptCohortResolved.length<=35&&s.factoryReceiptCohortResolved.every(r=>RECORD.test(r.id)&&time(r.resolvedAt))&&new Set(s.factoryReceiptCohortResolved.map(r=>r.id)).size===s.factoryReceiptCohortResolved.length))&&(s.factoryReceiptSupplementVersion===undefined||s.factoryReceiptSupplementVersion===2)&&(s.factoryReceiptSupplementResolved===undefined||(Array.isArray(s.factoryReceiptSupplementResolved)&&s.factoryReceiptSupplementResolved.length<=1&&s.factoryReceiptSupplementResolved.every(r=>RECORD.test(r.id)&&time(r.resolvedAt))))&&Array.isArray(s.entries)&&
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
  const previous=ledger?.entries??[];
  // Validate the complete sealed snapshot before removing stale members.
  const fresh=sanitizeHistoricalPastDueHandoff(handoff,now);
  if(!fresh)return {status:'observation_rejected',open:previous.length};
  // The permanent Factory cohorts outlive the recent-resolution ring. A
  // cached observation predating independent verification cannot recreate
  // an incident merely because that ring rotated. A newer observation or
  // conflicting identity must still enter verification; never suppress it.
  const settled=new Map(),conflicts=new Set();
  for(const r of [...(ledger?.resolved??[]),...(ledger?.factoryReceiptCohortResolved??[]),...(ledger?.factoryReceiptSupplementResolved??[])]){
   if(!time(r.checkedAt)||r.checkedAt>r.resolvedAt||r.resolvedAt>now)continue;
   const prior=settled.get(r.id);
   if(!prior||r.checkedAt>prior.checkedAt){settled.set(r.id,r);conflicts.delete(r.id);}
   else if(r.checkedAt===prior.checkedAt&&['profileId','platform','remoteId','disposition','evidence','publishedAt','resolvedAt','source'].some(k=>r[k]!==prior[k]))conflicts.add(r.id);
  }
  // Preserve the distinct, audited retirement disposition across a stale
  // cached Home observation. A genuinely newer observation must be owned
  // again, then checked against the original exact hold generation.
  const retirements=new Map((ledger?.factoryDiagnosticObservations??[]).filter(o=>validOwnerRetirement(o,now)).map(o=>[o.id,o.ownerRetirement]));
  const authorizedRetirements=new Map([...(ledger?.factoryReceiptCohortRetired??[]),...(ledger?.factoryHistoricalRetired??[])].map(r=>[r.id,r]));
  const matchingAuthorizedRetirement=row=>{const r=authorizedRetirements.get(row.id);return r?.profileId===row.profileId&&r.platform===row.platform?r:null;};
  const previousById=new Map(previous.map(e=>[e.id,e]));
  const matchingRetirement=row=>{
   const special=ledger?.factoryPublicationOwnerRetirement;
    if(validPublicationRetirement(special,now)&&row.id===special.id&&row.profileId===special.profileId&&row.platform===special.platform)return special;
    const p=auditedFacebookStoryRetirement(row.id),proof=retirements.get(row.id);
   return p&&proof&&row.platform==='Facebook'&&PRODUCTION_PROFILE_UUIDS[row.profileId]===p.profileUuid?proof:null;
  };
  const rows=fresh.rows.filter(row=>{
   const r=settled.get(row.id),retired=matchingRetirement(row)||matchingAuthorizedRetirement(row),existing=previousById.get(row.id);
   if(retired&&retired.checkedAt>=fresh.observedAt&&(!existing||existing.lastSeen<=retired.checkedAt)&&!r&&!conflicts.has(row.id))return false;
   return !(r&&!conflicts.has(row.id)&&r.profileId===row.profileId&&r.platform===row.platform&&
     ['published','delivered_to_inbox'].includes(r.disposition)&&r.checkedAt>=fresh.observedAt);
  });
  const entries=reconcileOverdueAccountability(previous,{...fresh,rows},now);
  if(entries===null)return {status:'observation_rejected',open:previous.length};
  for(const e of entries)if(!e.source){if(matchingRetirement(e))e.source=e.id===PUBLICATION_OWNER_RETIREMENT.id?'factory_publication_reconciliation':'factory_diagnostic_story_no_media';else if(matchingAuthorizedRetirement(e))e.source=matchingAuthorizedRetirement(e).source;}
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
export function needsFactoryReceiptEnrollment(ledger,version){
 if(version!==2)return ledger?.factoryReceiptCohortVersion!==version;
 if(ledger?.factoryReceiptSupplementVersion!==2)return true;
 // The enrollment bit is not ownership evidence: the exact supplement may
 // have been already settled by ordinary Home before its cohort enrolled.
 // Reacquire only this known identity if neither live ownership nor a pinned
 // receipt survives. Ordinary recent exits do not satisfy the durable pin.
 return !(ledger.entries??[]).some(e=>e.id===SUPPLEMENT.id)&&
        !(ledger.factoryReceiptSupplementResolved??[]).some(e=>e.id===SUPPLEMENT.id);
}
export async function enrollFactoryReceiptCohort(bucket,ledger,etag,cohort,version,now){
 if(!needsFactoryReceiptEnrollment(ledger,version))return {status:'already_enrolled',ledger};
 if(![1,2].includes(version)||version===1&&ledger?.factoryReceiptSupplementVersion!==undefined||
    !Array.isArray(cohort)||!cohort.length||cohort.length>MAX_ENTRIES||
    new Set(cohort.map(r=>r.id)).size!==cohort.length)return {status:'cohort_rejected',ledger};
 const supplement=version===2;
 if(supplement&&!cohort.some(row=>Object.keys(SUPPLEMENT).every(k=>row?.[k]===SUPPLEMENT[k])))return {status:'cohort_rejected',ledger};
 const entries=new Map((ledger?.entries??[]).map(e=>[e.id,e]));
 const resolved=new Map([...(ledger?.resolved??[]),...(ledger?.factoryReceiptCohortResolved??[]),...(ledger?.factoryReceiptSupplementResolved??[]),...(ledger?.factoryReceiptCohortRetired??[])].map(e=>[e.id,e]));
 for(const row of cohort){
  if(!RECORD.test(row?.id||'')||!RECORD.test(row?.profileId||'')||!PLATFORMS.includes(row.platform))
   return {status:'cohort_rejected',ledger};
  const added=supplement&&row.number===12886;
  if(added&&!Object.keys(SUPPLEMENT).every(k=>row[k]===SUPPLEMENT[k]))return {status:'cohort_identity_mismatch',ledger};
  // A v1 enrollment already owned or settled the original roster. Never
  // recreate it simply because a recent exit has rotated out of the ring.
  if(supplement&&ledger?.factoryReceiptCohortVersion===1&&!added)continue;
  const old=entries.get(row.id)??resolved.get(row.id);
  if(old){
   if(old.profileId!==row.profileId||old.platform!==row.platform)return {status:'cohort_identity_mismatch',ledger};
   // Never replace an extant owner. For this supplement only, an ordinary
   // ring exit without its pinned receipt is eligible for fresh read-only
   // verification; keep the historic exit and require new exact proof.
   if(!added||entries.has(row.id)||(ledger?.factoryReceiptSupplementResolved??[]).some(r=>r.id===row.id))continue;
  }
  if(added&&entries.size>=MAX_ENTRIES-32)return {status:'cohort_capacity_deferred',ledger};
  entries.set(row.id,{id:row.id,profileId:row.profileId,platform:row.platform,dueAt:null,
   firstSeen:now,lastSeen:now,nextCheckAt:now,state:'verification_required',source:added?'factory_publication_reconciliation_supplement':'factory_publication_reconciliation'});
 }
 if(entries.size>MAX_ENTRIES)return {status:'cohort_capacity_deferred',ledger};
 const next={...ledger,schema:1,observedAt:ledger?.observedAt??now,entries:[...entries.values()],
  resolved:ledger?.resolved??[],factoryReceiptCohortVersion:1,...(supplement?{factoryReceiptSupplementVersion:2}:{})};
 return await write(bucket,next,etag)?{status:'enrolled',ledger:next}:{status:'contended',ledger};
}

/** Enroll the newly authorized exact historical roster once, atomically,
 * preserving every existing owner and keeping normal Home capacity reserved.
 * No database access, provider action or output mutation here. */
export async function enrollHistoricalRetirements(bucket,ledger,etag,now){
 if(!ledger||ledger.factoryHistoricalRetirementVersion===1||now<HISTORICAL_RETIREMENT_AT)return {status:'already_enrolled',ledger};
 const entries=new Map(ledger.entries.map(e=>[e.id,e]));
 const settled=new Map([...ledger.resolved,...(ledger.factoryReceiptCohortResolved??[]),...(ledger.factoryReceiptSupplementResolved??[]),...(ledger.factoryReceiptCohortRetired??[]),...(ledger.factoryHistoricalRetired??[])].map(r=>[r.id,r]));
 for(const p of HISTORICAL_RETIREMENT_ROSTER){
  const old=entries.get(p.id)??settled.get(p.id);
  if(old){if(old.profileId!==p.profileId||old.platform!==p.platform)return {status:'cohort_identity_mismatch',ledger};continue;}
  entries.set(p.id,{id:p.id,profileId:p.profileId,platform:p.platform,dueAt:null,firstSeen:now,lastSeen:now,nextCheckAt:now,state:'verification_required',source:HISTORICAL_RETIREMENT_SOURCE});
 }
 if(entries.size>MAX_ENTRIES-32)return {status:'cohort_capacity_deferred',ledger};
 const next={...ledger,entries:[...entries.values()],factoryHistoricalRetirementVersion:1};
 return validLedger(next,now)&&await write(bucket,next,etag)?{status:'enrolled',ledger:next}:{status:'contended',ledger};
}
/** Discover no more than two exact diagnostic numbers in the existing
 * canonical row budget. A checked but unmapped candidate rotates behind
 * others and is never mistaken for a resolved case. */
export function dueFactoryDiagnostics(ledger,roster,now,limit=2){
 if(!Array.isArray(roster)||roster.length>107||new Set(roster.map(r=>r.number)).size!==roster.length)return [];
 const prior=new Map((ledger?.factoryDiagnosticObservations??[]).map(r=>[r.number,r]));
 const historical=new Map((ledger?.factoryHistoricalRetired??[]).map(r=>[r.number,r]));
 const eligible=roster.filter(r=>!(historical.get(r.number)?.profileId===r.profileId&&historical.get(r.number)?.platform===r.platform&&historical.get(r.number)?.checkedAt>=r.observedAt)&&Number.isSafeInteger(r.number)&&r.number>0&&RECORD.test(r.profileId)&&PLATFORMS.includes(r.platform)&&
  ['story','hold'].includes(r.kind)&&prior.get(r.number)?.status!=='story_registered'&&!(prior.get(r.number)?.nextCheckAt>now))
  .sort((a,b)=>(prior.get(a.number)?.checkedAt??0)-(prior.get(b.number)?.checkedAt??0)||a.number-b.number);
 // Do not let a long Story backlog starve hold-provenance observation.
 // Both share the same two existing diagnostic positions.
 const selected=limit>=2?['story','hold'].map(kind=>eligible.find(r=>r.kind===kind)).filter(Boolean):[];
 return [...selected,...eligible.filter(r=>!selected.includes(r))].slice(0,limit);
}

/** Canonical output-number identity is resolved only from the shared exact
 * verification read. Story ownership and four explicitly identified ambiguity
 * fences are verification-only; ordinary holds remain observation-only.
 * A disabled flag does not prove user authority.
 * Reserve 32 ledger slots for normal Home membership even if this cohort
 * cannot yet be verified. */
export async function registerFactoryDiagnostics(bucket,candidates,rows,profileUuids,observedAt,now){
 if(!Array.isArray(candidates)||candidates.length>2||!Array.isArray(rows)||rows.length>8||!time(observedAt)||observedAt>now)
  return {status:'diagnostic_rejected'};
 try{
  const {ledger,etag}=await readOverdueLedger(bucket,now);
  if(!ledger)return {status:'unavailable'};
  const entries=new Map(ledger.entries.map(e=>[e.id,e])),observations=new Map((ledger.factoryDiagnosticObservations??[]).map(e=>[e.number,e]));
  const verified=new Map(ledger.resolved.map(e=>[e.id,e]));
  for(const candidate of candidates){
   const prior=observations.get(candidate.number);
   if(prior?.status==='story_registered'||prior?.checkedAt>=now)continue;
   const matching=rows.filter(r=>r.output_number===candidate.number);
   const row=matching.length===1?matching[0]:null;
   const note={number:candidate.number,kind:candidate.kind,checkedAt:now,nextCheckAt:now+6*60*MINUTE};
   if(!row||!RECORD.test(row.airtable_record_id)||row.test_run_id||row.platform!==candidate.platform||
      !profileUuids[candidate.profileId]||row.content_profile_id!==profileUuids[candidate.profileId]||
      (candidate.kind==='story'&&(row.platform!=='Facebook'||row.platform_output_type!=='Facebook Story'))){
    observations.set(candidate.number,{...note,...(prior?.id?{id:prior.id}:{}),status:'canonical_identity_unverified'});continue;
   }
   const id=row.airtable_record_id;
   if(candidate.kind==='hold'){
    const setAt=Date.parse(row.publish_hold_set_at),releasedAt=Date.parse(row.publish_hold_released_at);
    const hold={...note,id,status:'hold_authentication_unknown',
      disabled:typeof row.do_not_publish==='boolean'?row.do_not_publish:null,
      holdReasonPresent:typeof row.publish_hold_reason==='string'&&row.publish_hold_reason.trim().length>0,
      holdSetAt:Number.isFinite(setAt)?setAt:null,holdReleasedAt:Number.isFinite(releasedAt)?releasedAt:null};
    if(candidate.verifyReceipt!==true){observations.set(candidate.number,hold);continue;}
    // Independently observed ambiguity belongs to the read-only receipt
    // verifier, not a publisher. It cannot authorize a hold or a replay.
    if(!time(candidate.observedAt)||candidate.observedAt<observedAt||candidate.observedAt>now||
       !['Instagram','Facebook'].includes(candidate.platform)||(prior?.id&&prior.id!==id)){
     observations.set(candidate.number,{...note,...(prior?.id?{id:prior.id}:{}),status:'canonical_identity_unverified'});continue;
    }
    const historical=(ledger.factoryHistoricalRetired??[]).find(r=>r.id===id&&r.number===candidate.number&&r.profileId===candidate.profileId&&r.platform===candidate.platform&&r.checkedAt>=candidate.observedAt);
    if(historical&&!entries.has(id)){observations.set(candidate.number,{...hold,verificationRegistered:true});continue;}
    const old=entries.get(id),exit=verified.get(id);
    if([old,exit].some(e=>e&&(e.platform!==candidate.platform||e.profileId!==candidate.profileId))){
     observations.set(candidate.number,{...note,status:'canonical_identity_unverified'});continue;
    }
    const proof=exit?.disposition==='published'?exit:prior?.verificationRegistered===true&&prior.id===id?prior.receipt:null;
    const currentVerified=proof?.resolvedAt>=candidate.observedAt&&row.output_status==='Published'&&row.publish_status==='Published'&&
     Number.isFinite(Date.parse(row.published_at))&&String(row.error_messages?.Platform_Post_ID??'')===proof.remoteId;
    if(!old&&!currentVerified&&entries.size>=MAX_ENTRIES-32){
     observations.set(candidate.number,{...note,id,status:'capacity_deferred',nextCheckAt:now+5*MINUTE});continue;
    }
    if(!old&&!currentVerified){
     const schedule=Date.parse(row.scheduled_post_date);
     entries.set(id,{id,profileId:candidate.profileId,platform:candidate.platform,dueAt:Number.isFinite(schedule)&&schedule>0?schedule:null,
      firstSeen:now,lastSeen:now,nextCheckAt:now,state:'verification_required',source:'factory_diagnostic_hold_verification'});
     verified.delete(id);
    }
    observations.set(candidate.number,{...hold,verificationRegistered:true,
      ...(currentVerified?{receipt:{remoteId:proof.remoteId,evidence:proof.evidence,publishedAt:proof.publishedAt,checkedAt:proof.checkedAt,resolvedAt:proof.resolvedAt}}:{})});
    continue;
   }
   const old=entries.get(id),exit=verified.get(id);
   if((old||exit)&&((old??exit).platform!==candidate.platform||(old??exit).profileId!==candidate.profileId)){
    observations.set(candidate.number,{...note,status:'canonical_identity_unverified'});continue;
   }
   // An independently verified exit after the original diagnostic already
   // proves ownership. Otherwise keep or reopen verification responsibility.
   const currentVerified=exit?.resolvedAt>=observedAt&&row.output_status==='Published'&&row.publish_status==='Published'&&
     Number.isFinite(Date.parse(row.published_at))&&String(row.error_messages?.Platform_Post_ID??'')===exit.remoteId;
   if(!old&&!currentVerified&&entries.size>=MAX_ENTRIES-32){
    observations.set(candidate.number,{...note,status:'capacity_deferred',nextCheckAt:now+5*MINUTE});continue;
   }
   if(!old&&!currentVerified){
    const schedule=Date.parse(row.scheduled_post_date);
    entries.set(id,{id,profileId:candidate.profileId,platform:candidate.platform,dueAt:Number.isFinite(schedule)&&schedule>0?schedule:null,
     firstSeen:now,lastSeen:now,nextCheckAt:now,state:'verification_required',source:'factory_diagnostic_story_no_media'});
    // An old independent exit predating a newly observed exception is not
    // current closure evidence. The immutable historical receipt stays intact.
    verified.delete(id);
   }
   observations.set(candidate.number,{number:candidate.number,kind:'story',id,status:'story_registered',checkedAt:now,
    ...(currentVerified&&exit.disposition==='published'?{receipt:{remoteId:exit.remoteId,evidence:exit.evidence,publishedAt:exit.publishedAt,checkedAt:exit.checkedAt,resolvedAt:exit.resolvedAt}}:{})});
  }
  const next={...ledger,entries:[...entries.values()],resolved:[...verified.values()],factoryDiagnosticObservations:[...observations.values()]};
  if(!validLedger(next,now))return {status:'diagnostic_rejected'};
  return await write(bucket,next,etag)?{status:'recorded',open:next.entries.length,observed:next.factoryDiagnosticObservations.length}:{status:'contended'};
 }catch{return {status:'unavailable'};}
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
 if(!outcomes.length)return {status:'idle',resolved:[],retired:[]};
 const stored=new Set();
 try{
  for(let attempt=0;attempt<2;attempt++){
   const {ledger,etag}=await readOverdueLedger(bucket,now);
   if(!ledger)return {status:'unavailable',resolved:[]};
   const byId=new Map(outcomes.map(o=>[o.id,o])),entries=[],closed=[],retired=[],authorizedRetired=[],historicalRetired=[];
    let publicationRetirement=ledger.factoryPublicationOwnerRetirement;
   for(const entry of ledger.entries){
    const outcome=byId.get(entry.id);
    if(!outcome){entries.push(entry);continue;}
    let reason=REASON.test(outcome.reason||'')?outcome.reason:'unverified';
    if(outcome.historicalRetirement){
     const {row,checkedAt}=outcome.historicalRetirement,proof=historicalRetirementProof(entry,row,checkedAt);
     if(proof&&checkedAt>=entry.lastSeen&&checkedAt<=now&&now-checkedAt<=60000&&![...ledger.resolved,...(ledger.factoryReceiptCohortResolved??[]),...(ledger.factoryReceiptSupplementResolved??[])].some(r=>r.id===entry.id)){
      const summary={...proof,resolvedAt:now};
      if(validHistoricalRetirement(summary,now)){
       const key=AUTHORIZED_RETIREMENT_PREFIX+entry.id+'/'+checkedAt+'.json',body=JSON.stringify(authorizedRetirementReceipt(summary));
       if(!stored.has(key)){await bucket.put(key,body,{onlyIf:{etagDoesNotMatch:'*'},...meta});const saved=await bucket.get(key);if(saved&&JSON.stringify(await saved.json())===body)stored.add(key);}
       if(stored.has(key)){historicalRetired.push(summary);continue;}
      }
      reason='owner_retirement_receipt_not_durable';
     }else reason='owner_authorized_retirement_mismatch';
    }
    if(outcome.authorizedRetirement){
     const {row,checkedAt}=outcome.authorizedRetirement;
     const proof=authorizedRetirementProof(entry,row,checkedAt);
     if(proof&&checkedAt>=entry.lastSeen&&checkedAt<=now&&now-checkedAt<=60000&&![...ledger.resolved,...(ledger.factoryReceiptCohortResolved??[])].some(r=>r.id===entry.id)){
      const summary={...proof,resolvedAt:now};
      if(validAuthorizedRetirement(summary,now)){
       const key=AUTHORIZED_RETIREMENT_PREFIX+entry.id+'/'+checkedAt+'.json';
       const body=JSON.stringify(authorizedRetirementReceipt(summary));
       if(!stored.has(key)){
        await bucket.put(key,body,{onlyIf:{etagDoesNotMatch:'*'},...meta});
        const saved=await bucket.get(key);
        if(saved&&JSON.stringify(await saved.json())===body)stored.add(key);
       }
       if(stored.has(key)){authorizedRetired.push(summary);continue;}
      }
      reason='owner_retirement_receipt_not_durable';
     }else reason='owner_authorized_retirement_mismatch';
    }
    if(outcome.publicationOwnerRetirement){
      const p=PUBLICATION_OWNER_RETIREMENT,{row,checkedAt}=outcome.publicationOwnerRetirement;
      if(publicationOwnerRetirementCandidate(entry)&&time(checkedAt)&&checkedAt>=entry.lastSeen&&checkedAt<=now&&now-checkedAt<=60000&&verifyPublicationOwnerRetirement(row,checkedAt)&&
        ![...ledger.resolved,...(ledger.factoryReceiptCohortResolved??[])].some(r=>r.id===entry.id)){
       const proof={kind:'owner_retired_facebook_story',id:entry.id,number:p.number,profileId:entry.profileId,platform:entry.platform,source:entry.source,holdSetAt:p.holdSetAt,eventAt:p.eventAt,auditedAt:p.auditedAt,checkedAt};
       const key=OWNER_RETIREMENT_PREFIX+entry.id+'/'+checkedAt+'.json',body=JSON.stringify({schema:1,...proof});
       if(!stored.has(key)){await bucket.put(key,body,{onlyIf:{etagDoesNotMatch:'*'},...meta});const saved=await bucket.get(key);if(saved&&JSON.stringify(await saved.json())===body)stored.add(key);}
       if(stored.has(key)){publicationRetirement=proof;retired.push({id:entry.id,number:p.number,proof});continue;}
       reason='owner_retirement_receipt_not_durable';
      }else reason='owner_retirement_evidence_mismatch';
     }
     if(outcome.ownerRetirement){
     const {row,checkedAt}=outcome.ownerRetirement,p=auditedFacebookStoryRetirement(entry.id);
     const observation=ledger.factoryDiagnosticObservations?.find(o=>o.number===p?.number);
     if(p&&row?.airtable_record_id===entry.id&&PRODUCTION_PROFILE_UUIDS[entry.profileId]===p.profileUuid&&entry.platform==='Facebook'&&entry.state==='verification_required'&&entry.source==='factory_diagnostic_story_no_media'&&
       observation?.id===entry.id&&observation.kind==='story'&&observation.status==='story_registered'&&!observation.receipt&&
       time(checkedAt)&&checkedAt>=entry.lastSeen&&checkedAt<=now&&now-checkedAt<=60000&&verifyFacebookStoryOwnerRetirement(row,checkedAt)){
      const proof={kind:'owner_retired_facebook_story',holdSetAt:p.holdSetAt,eventAt:p.eventAt,auditedAt:FACEBOOK_STORY_RETIREMENT_AUDITED_AT,checkedAt};
      const key=OWNER_RETIREMENT_PREFIX+entry.id+'/'+checkedAt+'.json';
      const body=JSON.stringify({schema:1,id:entry.id,number:p.number,profileId:entry.profileId,platform:entry.platform,source:entry.source,...proof});
      if(!stored.has(key)){
       await bucket.put(key,body,{onlyIf:{etagDoesNotMatch:'*'},...meta});
       const saved=await bucket.get(key);
       if(saved&&JSON.stringify(await saved.json())===body)stored.add(key);
      }
      if(stored.has(key)){retired.push({id:entry.id,number:p.number,proof});continue;}
      reason='owner_retirement_receipt_not_durable';
     }else reason='owner_retirement_evidence_mismatch';
    }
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
   const exactCohortExits=new Map((ledger.factoryReceiptCohortResolved??[]).map(r=>[r.id,r]));
   const supplementExits=new Map((ledger.factoryReceiptSupplementResolved??[]).map(r=>[r.id,r]));
   const authorizedExits=new Map((ledger.factoryReceiptCohortRetired??[]).map(r=>[r.id,r]));
   for(const r of authorizedRetired)authorizedExits.set(r.id,r);
   const historicalExits=new Map((ledger.factoryHistoricalRetired??[]).map(r=>[r.id,r]));
   for(const r of historicalRetired)historicalExits.set(r.id,r);
   for(const r of [...ledger.resolved,...closed])if(r.source==='factory_publication_reconciliation_supplement')supplementExits.set(r.id,r);
   // The exact 35-record roster must remain independently auditable even
   // after the shared 32-entry recent-exit ring rotates.
   for(const r of [...ledger.resolved,...closed])if(r.source==='factory_publication_reconciliation')exactCohortExits.set(r.id,r);
   const publishedExits=new Map(closed.filter(r=>['Facebook','Instagram'].includes(r.platform)&&r.disposition==='published').map(r=>[r.id,r]));
   const retiredByNumber=new Map(retired.map(r=>[r.number,r]));
   const diagnosticObservations=ledger.factoryDiagnosticObservations?.map(o=>{
    const retirement=retiredByNumber.get(o.number);
    if(retirement&&retirement.id===o.id)return {...o,ownerRetirement:retirement.proof};
    const r=(o.kind==='story'&&o.status==='story_registered'||o.kind==='hold'&&o.verificationRegistered===true)?publishedExits.get(o.id):null;
    const {ownerRetirement,...other}=o;
    return r?{...other,receipt:{remoteId:r.remoteId,evidence:r.evidence,publishedAt:r.publishedAt,checkedAt:r.checkedAt,resolvedAt:r.resolvedAt}}:o;
   });
   const next={...ledger,entries,resolved:[...closed,...ledger.resolved.filter(r=>!gone.has(r.id))].slice(0,MAX_RESOLVED),
    ...(diagnosticObservations?{factoryDiagnosticObservations:diagnosticObservations}:{}),
     ...(publicationRetirement?{factoryPublicationOwnerRetirement:publicationRetirement}:{}),
    ...(exactCohortExits.size?{factoryReceiptCohortResolved:[...exactCohortExits.values()]}:{}),
    ...(authorizedExits.size?{factoryReceiptCohortRetired:[...authorizedExits.values()]}:{}),
    ...(historicalExits.size?{factoryHistoricalRetired:[...historicalExits.values()]}:{}),
    ...(supplementExits.size?{factoryReceiptSupplementResolved:[...supplementExits.values()]}:{})};
   if(!validLedger(next,now))return {status:'unavailable',resolved:[]};
   if(await write(bucket,next,etag))return {status:'recorded',resolved:closed,retired:[...retired,...authorizedRetired,...historicalRetired].map(r=>r.id),open:entries.length};
  }
  return {status:'contended',resolved:[]};
 }catch{return {status:'unavailable',resolved:[]};}
}


// A native success event does not become an overdue incident. Store it
// separately in the same CAS object so the existing verifier can prioritize
// ephemeral evidence, without extra database reads or any publisher action.
export async function recordNativeStoryCapture(bucket,event,now=Date.now()){
 if(!validNativeStoryEvent(event,now))return {status:'not_eligible'};
 try{
  for(let i=0;i<2;i++){
   const {ledger,etag}=await readOverdueLedger(bucket,now);
   const queue=ledger?.nativeStoryCaptures??[];
   const old=queue.find(e=>e.id===event.id);
   if(old&&sameStoryEvent(old,event))return {status:'already_queued'};
   const key=storyReceiptKey(event.id,event.remoteId,event.session);
   if(old||queue.length>=NATIVE_STORY_CAPTURE_LIMIT){
    const reason=old?'identity_conflict':'capacity_deferred';
    const deferredKey=key.replace('/native-story-receipts-v1/','/native-story-unverified-v1/');
    const body=JSON.stringify({schema:1,...event,verified:false,reason});
    await bucket.put(deferredKey,body,{onlyIf:{etagDoesNotMatch:'*'},...meta});
    const saved=await bucket.get(deferredKey);
    return {status:saved?'event_retained_'+reason:'unavailable'};
   }
   if(await bucket.get(key))return {status:'receipt_exists'};
   const next={...ledger,schema:1,observedAt:ledger?.observedAt??now,entries:ledger?.entries??[],resolved:ledger?.resolved??[],
    nativeStoryCaptures:[...queue,event]};
   if(await write(bucket,next,etag))return {status:'queued'};
  }
  return {status:'contended'};
 }catch{return {status:'unavailable'};}
}
export function nextNativeStoryCapture(ledger,now){
 return (ledger?.nativeStoryCaptures??[]).filter(e=>e.nextCheckAt<=now)
  .sort((a,b)=>a.eventAt-b.eventAt||a.id.localeCompare(b.id))[0]??null;
}
// Only a fully verified receipt, stored immutably and read back, removes a
// successful event. Expired unverified events are archived as failures, not
// publication receipts, and are never used for accountability closure.
export async function settleNativeStoryCapture(bucket,event,outcome,now=Date.now()){
 try{
  for(let i=0;i<2;i++){
   const {ledger,etag}=await readOverdueLedger(bucket,now);
   const queue=ledger?.nativeStoryCaptures??[],current=queue.find(e=>e.id===event.id);
   if(!current||!sameStoryEvent(current,event)||current.checks!==event.checks)return {status:'changed'};
   let status='pending',nextEvent={...current,checks:Math.min(current.checks+1,1000),
    nextCheckAt:now+Math.min(overdueRetryDelay(current.checks+1),60*MINUTE),
    reason:REASON.test(outcome?.reason||'')?outcome.reason:'unverified'};
   const r=outcome?.resolution;
   if(r&&validResolution(r,{...current,lastSeen:current.eventAt},now)&&sameStoryEvent(r,current)&&r.source==='native_story_capture'){
    const key=storyReceiptKey(current.id,current.remoteId,current.session);
    const body=JSON.stringify({schema:1,...r});
    await bucket.put(key,body,{onlyIf:{etagDoesNotMatch:'*'},...meta});
    const saved=await bucket.get(key);
    const actual=saved?await saved.json():null;
    // An identical immutable proof is idempotent across CAS contention.
    if(actual&&(JSON.stringify(actual)===body||
      (r.capturedProofAt===actual.checkedAt&&sameStoryEvent(r,actual)&&r.canonicalPublishedAt===actual.canonicalPublishedAt&&
       r.observedScheduleAt===actual.observedScheduleAt&&r.evidence===actual.evidence&&r.publishedAt===actual.publishedAt&&
       r.permalink===actual.permalink&&r.accountId===actual.accountId))){status='verified';nextEvent=null;}
    else nextEvent.reason='receipt_not_durable';
   }else if(now-current.eventAt>=24*60*MINUTE){
    const key=storyReceiptKey(current.id,current.remoteId,current.session).replace('/native-story-receipts-v1/','/native-story-unverified-v1/');
    const body=JSON.stringify({schema:1,...current,reason:nextEvent.reason,checkedAt:now,verified:false});
    await bucket.put(key,body,{onlyIf:{etagDoesNotMatch:'*'},...meta});
    const saved=await bucket.get(key);
    const actual=saved?await saved.json():null;
    if(actual?.schema===1&&actual.verified===false&&sameStoryEvent(actual,current)&&actual.eventAt===current.eventAt){
     status='expired_unverified';nextEvent=null;
    }
   }
   const next={...ledger,nativeStoryCaptures:queue.flatMap(e=>e.id!==event.id?[e]:nextEvent?[nextEvent]:[]),
    nativeStoryCaptureLast:{id:event.id,profileId:event.profileId,platform:event.platform,remoteId:event.remoteId,session:event.session,status,checkedAt:now,reason:nextEvent?.reason??null}};
   if(await write(bucket,next,etag))return {status,pending:next.nativeStoryCaptures.length};
  }
  return {status:'contended'};
 }catch{return {status:'unavailable'};}
}



