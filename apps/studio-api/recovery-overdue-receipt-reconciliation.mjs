// #4874 closes overdue accountability with independent provider receipts.
// Reads the canonical row, asks the provider, and writes only the private
// ledger. It never edits an output, retries a provider operation, moves a
// schedule or releases a hold; unfinished outputs stay with their native owner.
import {matchesStoryEvent,readCapturedStoryReceipt,nativeStoryProviderTimeMatches,capturedReceiptMatches,nativeStoryImmediateReceipt} from './native-story-receipt-capture.mjs';
import {newHistoricalStoryProof,hasHistoricalStoryProof,historicalStoryReceipt} from './recovery-historical-story-proof-5787.mjs';
import {receiptKeySelect,foldReceiptKeys} from './past-due-guarded-finish.mjs';
import {isTikTokEmailedManualHandoff} from './tiktok-emailed-handoff.mjs';
import {savedPublicReceiptMatchesProvider} from './exception-recovery-actions.mjs';
import {auditedFacebookStoryRetirement,verifyFacebookStoryOwnerRetirement,publicationOwnerRetirementCandidate,verifyPublicationOwnerRetirement} from './factory-facebook-story-retirement-proof.mjs';
import {authorizedRetirementCandidate,authorizedRetirementProof,AUTHORIZED_RETIREMENT_RECORDED_AT} from './recovery-authorized-publication-retirement.mjs';
import {historicalRetirementCandidate,historicalRetirementProof,HISTORICAL_RETIREMENT_AT} from './recovery-historical-exception-retirement.mjs';
import {PRODUCTION_PROFILE_UUIDS} from './fbs4-exact-receipt-3096.mjs';
import {readOverdueLedger,applyOverdueOutcomes,enrollHistoricalRetirements,overdueEntriesDue,enrollFactoryReceiptCohort,needsFactoryReceiptEnrollment,dueFactoryDiagnostics,registerFactoryDiagnostics,nextNativeStoryCapture,settleNativeStoryCapture} from './recovery-overdue-accountability.mjs';
// Budget per five-minute tick: zero database reads when nothing is due, else one
// projected primary-key read of at most 8 rows plus one per verified output.
export const OVERDUE_RECEIPT_ROWS=8,OVERDUE_RECEIPT_PROVIDERS=3,OVERDUE_RECEIPT_BUDGET_MS=12000,OVERDUE_VERIFY_TIMEOUT_MS=10000;
const DAY=86400000;
// A slow provider is recorded as unverified and backed off, not retried blindly.
const within=async(work,limit)=>{
 let timer;
 try{return await Promise.race([work,new Promise(resolve=>{timer=setTimeout(()=>resolve({verified:false,evidence:'provider_verifier_timeout'}),limit);})]);}
 finally{clearTimeout(timer);}
};
export const OVERDUE_RECEIPT_KEYS=Object.freeze([
 'Platform_Post_ID','Platform_Media_ID','Manual_Published_URL','IG_Carousel_Published_Media_ID',
 'IG_Carousel_Parent_Container_ID','IG_Story_Post_ID','IG_Story_Container_ID','FB_Slideshow_Meta_Video_ID',
 'YouTube_Video_ID','YouTube_Upload_Job_ID','YouTube_Scheduled_Publish_At',
 'TikTok_Draft_Publish_ID','TikTok_Draft_Status','TikTok_Draft_Email_Sent_At',
]);
export const overdueReceiptQuery=ids=>'platform_outputs?airtable_record_id=in.('+ids.join(',')+')&select='
 +'airtable_record_id,content_profile_id,platform,platform_output_type,output_status,publish_status,published_at,platform_post_url,'
 +'scheduled_post_date,do_not_publish,publish_hold_reason,test_run_id,tiktok_draft_status,'+receiptKeySelect(OVERDUE_RECEIPT_KEYS)+'&limit='+ids.length;
// Keep the original exact record-ID query for ordinary verification. Only
// a diagnostic mapping tick reserves two positions within the same initial
// eight-row read, using numeric identities from the protected census.
const RETIREMENT_KEYS=['Platform_Post_URL','Published_At','Publish_Locked_By','Publish_Locked_At','Publish_Started_At','Publish_Error_Stage','Studio_Publish_Dispatch_Note','Studio_Publish_Dispatch_Count','Studio_Publish_Dispatch_At','Studio_FB_Story_Owner_Resend_20261224','Studio_Render_Review_Hold_Active','Factory_Review_Handoff_Safety_Hold_At'];
const auditedStoryRetirementCandidate=e=>e?.source==='factory_diagnostic_story_no_media'&&e.state==='verification_required'&&Boolean(auditedFacebookStoryRetirement(e.id));
const retirementCandidate=e=>auditedStoryRetirementCandidate(e)||authorizedRetirementCandidate(e)||publicationOwnerRetirementCandidate(e)||historicalRetirementCandidate(e);
export const overdueMixedReceiptQuery=(ids,diagnostics,retirement=false)=>{
 const base=overdueReceiptQuery(ids);
 const project=q=>retirement?q.replace('&select=', '&select=id,review_status,auto_publish_enabled,publish_retry_eligible,publish_hold_source,publish_hold_actor,content_item_id,render_status,studio_scheduled_at,youtube_scheduled_publish_at,updated_at,'+(!diagnostics.length?'output_number,publish_hold_set_at,publish_hold_released_at,':'')).replace(/&limit=/,','+receiptKeySelect(RETIREMENT_KEYS)+'&limit='):q;
 if(!diagnostics.length)return project(base);
 const numbers=diagnostics.map(r=>r.number);
 const filter=ids.length?'or=(airtable_record_id.in.('+ids.join(',')+'),output_number.in.('+numbers.join(',')+'))':'output_number=in.('+numbers.join(',')+')';
 return project(base.replace('airtable_record_id=in.('+ids.join(',')+')',filter)
  .replace('&select=', '&select=output_number,publish_hold_set_at,publish_hold_released_at,')
  .replace(/&limit=\d+$/, '&limit='+(ids.length+numbers.length)));
};
const text=v=>String(v??'').trim();
const one=values=>{const ids=[...new Set(values.map(text).filter(Boolean))];return ids.length===1?ids[0]:ids.length?false:null;};

/** The one saved provider identity for this output, or why there is none. */
export function overdueProviderIdentity(row){
 const b=row.error_messages??{},type=text(row.platform_output_type),story=/story/i.test(type);
 const make=(kind,remoteId,session,pattern)=>remoteId===false?{reason:'conflicting_saved_remote_ids'}:
  remoteId===null?null:!pattern.test(remoteId)?{reason:'saved_remote_id_invalid'}:{kind,remoteId,session:text(session)||null};
 const number=/^\d{6,35}$/;
 if(row.platform==='Instagram')return story
  ?make('instagram_story',one([b.IG_Story_Post_ID,b.Platform_Post_ID]),b.IG_Story_Container_ID,number)
  :make('instagram_media',one([b.Platform_Post_ID,b.IG_Carousel_Published_Media_ID]),b.IG_Carousel_Parent_Container_ID,number);
 if(row.platform==='Facebook'){
  if(story){
   const media=text(b.Platform_Media_ID),post=text(b.Platform_Post_ID);
   if(!media)return post?{reason:'story_upload_session_missing'}:null;
   if(!number.test(media)||(post&&!number.test(post)))return {reason:'saved_remote_id_invalid'};
   // Older rows copied the upload media ID into the post field.
   return {kind:'facebook_story',remoteId:post&&post!==media?post:null,session:media};
  }
  if(/reel|video/i.test(type)||text(b.FB_Slideshow_Meta_Video_ID))
   return make('facebook_reel',one([b.FB_Slideshow_Meta_Video_ID,b.Platform_Post_ID]),b.FB_Slideshow_Meta_Video_ID,number);
  return make('facebook_post',one([b.Platform_Post_ID]),null,/^\d{6,30}_\d{6,30}$/);
 }
 if(row.platform==='YouTube')return make('youtube_video',one([b.YouTube_Video_ID,b.Platform_Post_ID]),b.YouTube_Upload_Job_ID,/^[A-Za-z0-9_-]{11}$/);
 if(row.platform==='TikTok')return make('tiktok_draft',one([b.TikTok_Draft_Publish_ID]),b.TikTok_Draft_Publish_ID,/^[A-Za-z0-9._~-]{6,200}$/);
 return {reason:'provider_not_supported'};
}
const canonicalPublished=row=>row.output_status==='Published'&&row.publish_status==='Published'&&Number.isFinite(Date.parse(row.published_at));

/** Why an output without a usable provider identity is still open. */
export function overdueOpenReason(entry,row,now,held=[]){
 if(!row)return 'canonical_row_missing';
 if(row.airtable_record_id!==entry.id||row.platform!==entry.platform||!PRODUCTION_PROFILE_UUIDS[entry.profileId]||
    row.content_profile_id!==PRODUCTION_PROFILE_UUIDS[entry.profileId]||row.test_run_id)return 'canonical_identity_mismatch';
 const identity=overdueProviderIdentity(row);
 if(identity?.reason)return identity.reason;
 if(identity)return null;
 if(held.includes(entry.id))return 'interrupted_create_outcome_unknown';
 if(row.output_status==='Published'||row.publish_status==='Published'||row.published_at)return 'published_without_provider_identity';
 if(row.do_not_publish===true||text(row.publish_hold_reason))return 'owner_or_safety_hold';
 return Date.parse(row.scheduled_post_date)>now?'rescheduled_without_publication':'no_saved_provider_identity';
}

/** Pure decision: does this receipt settle this exact overdue output? */
export function decideOverdueReceipt(entry,row,identity,receipt,checkedAt){
 const open=reason=>({id:entry.id,reason});
 if(receipt?.verified!==true)return open(text(receipt?.evidence)||'provider_unverified');
 if(identity.remoteId?receipt.remoteId!==identity.remoteId:identity.kind!=='facebook_story'||!text(receipt.remoteId))return open('provider_remote_id_mismatch');
 const tiktok=entry.platform==='TikTok';
 if(receipt.disposition==='delivered_to_inbox'?!tiktok:receipt.disposition!=='published')return open('provider_disposition_unsupported');
 if(!tiktok){
  if(!Number.isFinite(receipt.publishedAt)||receipt.publishedAt>checkedAt)return open('provider_publication_time_invalid');
  const dueAt=entry.dueAt??Date.parse(row.scheduled_post_date);
  if(!Number.isFinite(dueAt)||dueAt<=0)return open('canonical_schedule_unknown');
  if(receipt.publishedAt<dueAt-DAY)return open('publication_predates_schedule');
  // Every saved link must be the same post. Stories have no comparable link.
  if(!/story|post/.test(identity.kind))for(const url of [row.platform_post_url,row.error_messages?.Manual_Published_URL].map(text).filter(Boolean))
   if(!url.includes(identity.remoteId)&&!savedPublicReceiptMatchesProvider({fields:{Platform_Post_URL:url}},{permalink:receipt.permalink,platform:entry.platform}))
    return open('conflicting_saved_permalink');
 }
 // The provider has it, but the native owner has not finished our record. Keep
 // responsibility until both agree; never write the status from here.
 if(!(canonicalPublished(row)||(tiktok&&isTikTokEmailedManualHandoff(row))))
  return open(tiktok?'delivered_handoff_not_finalized':'published_canonical_not_finalized');
 return {id:entry.id,resolution:{id:entry.id,profileId:entry.profileId,platform:entry.platform,disposition:receipt.disposition,
  kind:identity.kind,remoteId:receipt.remoteId,session:identity.session,accountId:receipt.accountId??null,postId:receipt.postId??null,
  permalink:receipt.permalink??null,publishedAt:receipt.publishedAt??null,canonicalPublishedAt:row.published_at??null,
  evidence:receipt.evidence,checkedAt,...(entry.source?{source:entry.source,observedScheduleAt:Date.parse(row.scheduled_post_date)||null}:{})}};
}

export function planOverdueReceiptRows(ledger,started,budget,captureId){
 const entries=(ledger?.entries??[]).filter(e=>e.id!==captureId);
 const historical=entries.filter(newHistoricalStoryProof).slice(0,Math.min(2,budget));
 const historicalIds=new Set(historical.map(e=>e.id));
 const rest=entries.filter(e=>!historicalIds.has(e.id));
 const ordinary=overdueEntriesDue({entries:rest.filter(e=>!retirementCandidate(e))},started,budget);
 const available=Math.max(0,budget-historical.length);
 // Protect up to three ordinary candidates, including provider verification.
 // A backed-off retirement may bypass backoff only on the original owner hold;
 // evidence mismatches and receipt-write failures honor the normal backoff.
 const reserved=Math.min(OVERDUE_RECEIPT_PROVIDERS,ordinary.length,available);
 const retirements=rest.filter(e=>retirementCandidate(e)&&(!(e.nextCheckAt>started)||e.reason==='owner_or_safety_hold'||(publicationOwnerRetirementCandidate(e)&&e.reason==='no_exact_match_not_proof_of_absence')||((authorizedRetirementCandidate(e)&&started>=AUTHORIZED_RETIREMENT_RECORDED_AT||historicalRetirementCandidate(e)&&started>=HISTORICAL_RETIREMENT_AT)&&!['owner_authorized_retirement_mismatch','owner_retirement_receipt_not_durable'].includes(e.reason))))
  .sort((a,b)=>Number(authorizedRetirementCandidate(b)||publicationOwnerRetirementCandidate(b)||historicalRetirementCandidate(b))-Number(authorizedRetirementCandidate(a)||publicationOwnerRetirementCandidate(a)||historicalRetirementCandidate(a)))
  .slice(0,available-reserved);
 return [...historical,...retirements,...ordinary].slice(0,budget);
}

export async function reconcileOverdueReceipts({bucket,readRows,verify,held=[],healthy=()=>true,now=Date.now,budgetMs=OVERDUE_RECEIPT_BUDGET_MS,verifyTimeoutMs=OVERDUE_VERIFY_TIMEOUT_MS,factoryCohort=null,factoryDiagnostics=null}){
 const started=now(),live=()=>healthy()&&now()-started<budgetMs;
 let ledger;
 let enrollment;
 try{
  const current=await readOverdueLedger(bucket,started);
  ledger=current.ledger;
  if(factoryCohort&&live()&&needsFactoryReceiptEnrollment(ledger,factoryCohort.version)){
   const result=await enrollFactoryReceiptCohort(bucket,ledger,current.etag,factoryCohort.rows,factoryCohort.version,started);
   enrollment=result.status;ledger=result.ledger;
  }else if(ledger&&live()&&ledger.factoryHistoricalRetirementVersion!==1&&started>=HISTORICAL_RETIREMENT_AT){
   const result=await enrollHistoricalRetirements(bucket,ledger,current.etag,started);
   enrollment=result.status;ledger=result.ledger;
  }
 }catch{return {status:'unavailable'};}
 const diagnosticDue=factoryDiagnostics?dueFactoryDiagnostics(ledger,factoryDiagnostics.rows,started,2):[];
 const rowBudget=OVERDUE_RECEIPT_ROWS-diagnosticDue.length;
 const capture=nextNativeStoryCapture(ledger,started);
 const normalBudget=rowBudget-(capture?1:0);
 // Reserve ordinary work when due, then use otherwise idle positions for
 // exact audited owner retirements. The initial projected read stays at 8.
 const regular=planOverdueReceiptRows(ledger,started,normalBudget,capture?.id);
 const due=capture?[capture,...regular]:regular;
 if(!due.length&&!diagnosticDue.length)return {status:'idle',open:ledger?.entries.length??0,...(enrollment?{enrollment}:{})};
 if(!live()||!ledger)return {status:'deferred',open:ledger?.entries.length??0};
 const read=async (ids,diagnostics=[],retirement=false)=>{
  const rows=foldReceiptKeys(await readRows(overdueMixedReceiptQuery(ids,diagnostics,retirement)),retirement?[...OVERDUE_RECEIPT_KEYS,...RETIREMENT_KEYS]:OVERDUE_RECEIPT_KEYS);
  const numbers=diagnostics.map(r=>r.number);
  if(!Array.isArray(rows)||rows.length>ids.length+diagnostics.length||new Set(rows.map(r=>r.airtable_record_id)).size!==rows.length||
   rows.some(r=>!ids.includes(r.airtable_record_id)&&!numbers.includes(r.output_number)))throw Error('overdue_canonical_read_unverified');
  return new Map(rows.map(r=>[r.airtable_record_id,r]));
 };
 const outcomes=[];
 let providers=0,verifications=0,diagnosticRegistration=null,captureOutcome=null;
 const add=(entry,outcome)=>{if(entry===capture)captureOutcome=outcome;else outcomes.push(outcome);};
 try{
  const rows=await read(due.map(e=>e.id),diagnosticDue,due.some(retirementCandidate));
  if(diagnosticDue.length&&live())diagnosticRegistration=await registerFactoryDiagnostics(bucket,diagnosticDue,[...rows.values()],PRODUCTION_PROFILE_UUIDS,factoryDiagnostics.observedAt,now());
  for(const entry of due){
   const row=rows.get(entry.id),reason=overdueOpenReason(entry,row,now(),held);
   if(historicalRetirementCandidate(entry)){
    if(historicalRetirementProof(entry,row,now()))add(entry,{id:entry.id,historicalRetirement:{row,checkedAt:now()}});
    else add(entry,{id:entry.id,reason:'owner_authorized_retirement_mismatch'});
    continue;
   }
   if(authorizedRetirementCandidate(entry)){
    if(authorizedRetirementProof(entry,row,now()))add(entry,{id:entry.id,authorizedRetirement:{row,checkedAt:now()}});
    else add(entry,{id:entry.id,reason:'owner_authorized_retirement_mismatch'});
    continue;
   }
   if(publicationOwnerRetirementCandidate(entry)&&(row?.do_not_publish===true||held.includes(entry.id))){
    if(!held.includes(entry.id)&&!reason&&verifyPublicationOwnerRetirement(row,now()))add(entry,{id:entry.id,publicationOwnerRetirement:{row,checkedAt:now()}});
    else add(entry,{id:entry.id,reason:'owner_retirement_evidence_mismatch'});
    continue;
   }
   if(auditedStoryRetirementCandidate(entry)&&!held.includes(entry.id)&&reason==='owner_or_safety_hold'){
    if(verifyFacebookStoryOwnerRetirement(row,now()))add(entry,{id:entry.id,ownerRetirement:{row,checkedAt:now()}});
    else add(entry,{id:entry.id,reason:'owner_retirement_evidence_mismatch'});
    continue;
   }
   if(reason){add(entry,{id:entry.id,reason});continue;}
   // Out of budget: leave the entry untouched so it is first next tick.
   if(verifications>=OVERDUE_RECEIPT_PROVIDERS||!live())continue;
   verifications++;
   const identity=overdueProviderIdentity(row);
   const capturing=entry===capture;
   const historical=hasHistoricalStoryProof(entry);
   if(capturing&&!matchesStoryEvent(entry,row,identity)){add(entry,{id:entry.id,reason:'native_story_canonical_mismatch'});continue;}
   let receipt;
   if(historical)receipt=historicalStoryReceipt(entry,row,identity,now())??{verified:false,evidence:'historical_story_receipt_mismatch'};
   else{
    receipt=await readCapturedStoryReceipt(bucket,entry,row,identity,now());
    if(!receipt&&capturing)receipt=nativeStoryImmediateReceipt(entry,now());
    if(!receipt){
     providers++;
     try{receipt=await within(verify(entry,row,identity),verifyTimeoutMs);}catch{receipt={verified:false,evidence:'provider_verifier_unavailable'};}
    }
   }
   if(capturing&&receipt?.verified===true&&!nativeStoryProviderTimeMatches(entry,receipt))
    receipt={verified:false,evidence:'native_story_publication_time_mismatch'};
   let outcome=decideOverdueReceipt(entry,row,identity,receipt,now());
   if(outcome.resolution){
    const latest=(await read([entry.id])).get(entry.id);
    const changed=overdueOpenReason(entry,latest,now(),held)||JSON.stringify(overdueProviderIdentity(latest))!==JSON.stringify(identity)||
     ((capturing||receipt?.capturedProofAt)&&(Date.parse(latest.published_at)!==Date.parse(row.published_at)||Date.parse(latest.scheduled_post_date)!==Date.parse(row.scheduled_post_date)||
       latest.platform_post_url!==row.platform_post_url||latest.error_messages?.Manual_Published_URL!==row.error_messages?.Manual_Published_URL||
       (capturing&&!matchesStoryEvent(entry,latest,identity))));
    outcome=changed?{id:entry.id,reason:'canonical_changed_during_verification'}:
     decideOverdueReceipt(entry,latest,identity,historical?(historicalStoryReceipt(entry,latest,identity,now())??{verified:false,evidence:'historical_story_receipt_mismatch'}):receipt,now());
    if(historical&&outcome.resolution)outcome.resolution.historicalProof=receipt.historicalProof;
    if(capturing&&outcome.resolution&&!capturedReceiptMatches({schema:1,...outcome.resolution},entry,latest,identity,now()))
     outcome={id:entry.id,reason:'native_story_receipt_contract_mismatch'};
    if(receipt?.capturedProofAt&&outcome.resolution)outcome.resolution.capturedProofAt=receipt.capturedProofAt;
   }
   add(entry,outcome);
  }
 }catch{
  // Database trouble: keep what is already proven, change nothing else.
  if(!outcomes.length&&!captureOutcome)return {status:'unavailable',open:ledger.entries.length};
 }
 const applied=await applyOverdueOutcomes(bucket,outcomes,now());
 const captureResult=captureOutcome?await settleNativeStoryCapture(bucket,capture,captureOutcome,now()):null;
 return {status:applied.status,...(captureResult?{nativeStoryCapture:captureResult}:{}),...(enrollment?{enrollment}:{}),...(diagnosticRegistration?{diagnosticRegistration}:{}),checked:outcomes.length,providers,open:applied.open??diagnosticRegistration?.open??ledger.entries.length,
  resolved:applied.resolved.map(r=>r.id),retired:applied.retired??[],
  reasons:outcomes.filter(o=>o.reason).reduce((n,o)=>({...n,[o.reason]:(n[o.reason]??0)+1}),{})};
}



