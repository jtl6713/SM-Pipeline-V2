import test from 'node:test';
import assert from 'node:assert/strict';
import {AUTHORIZED_PUBLICATION_RETIREMENTS as scope,AUTHORIZED_RETIREMENT_RECORDED_AT as authAt,AUTHORIZED_RETIREMENT_PREFIX,authorizedRetirementProof,authorizedRetirementReceipt} from './recovery-authorized-publication-retirement.mjs';
import {reconcileOverdueReceipts} from './recovery-overdue-receipt-reconciliation.mjs';
import {OVERDUE_LEDGER_KEY,readOverdueLedger,recordOverdueObservation,applyOverdueOutcomes} from './recovery-overdue-accountability.mjs';
import {PRODUCTION_PROFILE_UUIDS} from './fbs4-exact-receipt-3096.mjs';
import {PUBLICATION_OWNER_RETIREMENT} from './factory-facebook-story-retirement-proof.mjs';
import {verifyFactoryTerminalRetirement} from './factory-terminal-retirement-exits.mjs';
import {excludeVerifiedFactoryPublications} from './factory-verified-publication-exits.mjs';
const now=authAt+60000;
const entry=p=>({id:p.id,profileId:p.profileId,platform:p.platform,state:'verification_required',source:'factory_publication_reconciliation',firstSeen:authAt-60000,lastSeen:authAt-60000,nextCheckAt:now+3600000,reason:'provider_unverified'});
const iso=x=>x===null?null:new Date(x).toISOString();
const row=p=>({airtable_record_id:p.id,output_number:p.number,content_profile_id:PRODUCTION_PROFILE_UUIDS[p.profileId],platform:p.platform,platform_output_type:p.type,output_status:p.outputStatus,publish_status:p.publishStatus,published_at:iso(p.publishedAt),scheduled_post_date:iso(p.scheduleAt),platform_post_url:p.url||null,do_not_publish:p.disabled,publish_hold_reason:p.number===5317?'Retired by owner 2026-12-28: already posted; no link was saved.':null,publish_hold_set_at:p.number===5317?'2026-12-29T02:07:27.171207Z':null,publish_hold_released_at:null,test_run_id:null,error_messages:{...p.bag}});
const card=(p,r=row(p))=>({id:p.id,fields:{Output_ID:p.number,Content_Profile:[p.profileId],Platform:r.platform,Platform_Output_Type:r.platform_output_type,Output_Status:r.output_status,Publish_Status:r.publish_status,Published_At:r.published_at,Scheduled_Post_Date:r.scheduled_post_date,Platform_Post_URL:r.platform_post_url,Do_Not_Publish:r.do_not_publish,Publish_Hold_Reason:r.publish_hold_reason,Test_Run_ID:r.test_run_id,...r.error_messages}});
function bucket(rows=scope){
 const objects=new Map();let seq=0;
 const b={objects,failReceipt:false,failCas:false,async get(k){const o=objects.get(k);return o?{etag:o.etag,json:async()=>JSON.parse(o.body)}:null;},async put(k,body,opts={}){
  if(b.failReceipt&&k.startsWith(AUTHORIZED_RETIREMENT_PREFIX))return null;
  if(b.failCas&&k===OVERDUE_LEDGER_KEY)return null;
  const existing=objects.get(k);
  if(opts.onlyIf?.etagMatches&&existing?.etag!==opts.onlyIf.etagMatches||opts.onlyIf?.etagDoesNotMatch==='*'&&existing)return null;
  const etag='e'+(++seq);objects.set(k,{etag,body});return {etag};
 }};
 objects.set(OVERDUE_LEDGER_KEY,{etag:'e0',body:JSON.stringify({schema:1,observedAt:authAt-60000,entries:rows.map(entry),resolved:[],factoryReceiptCohortVersion:1})});
 return b;
}
const project=(q,rows)=>{
 const ids=q.match(/airtable_record_id=in\.\(([^)]+)\)/)?.[1]?.split(',')||[];
 assert.ok(ids.length<=8);
 const fields=q.split('&select=')[1].split('&limit=')[0].split(',');
 return rows.filter(r=>ids.includes(r.airtable_record_id)).map(r=>Object.fromEntries(fields.map(f=>{const k=f.split(':')[0];return [k,f.includes(':')?r.error_messages[k]??null:r[k]??null];})));
};
test('all 16 remaining explicitly authorized historical cases settle via existing bounded exact rows and immutable separate dispositions',async()=>{
 assert.equal(scope.length,16);assert.equal(new Set(scope.map(p=>p.id)).size,16);assert.ok(scope.every(p=>p.profileId));
 const b=bucket(),rows=scope.map(row),calls=[],retirements=new Set();
 const readRows=async q=>{calls.push(q);return project(q,rows);};
 for(let i=0;i<2;i++){
  const r=await reconcileOverdueReceipts({bucket:b,readRows,verify:()=>assert.fail('provider verification must not run for authorized retirement'),now:()=>now+i*300000});
  for(const id of r.retired)retirements.add(id);
  assert.equal(r.providers,0);assert.equal(r.resolved.length,0);
 }
 const {ledger}=await readOverdueLedger(b,now+600000);
 assert.equal(calls.length,2);assert.equal(retirements.size,16);assert.equal(ledger.entries.length,0);assert.equal(ledger.resolved.length,0);assert.equal(ledger.factoryReceiptCohortRetired.length,16);
 assert.equal([...b.objects.keys()].filter(k=>k.startsWith(AUTHORIZED_RETIREMENT_PREFIX )).length,16);
 const visible=await excludeVerifiedFactoryPublications(scope.map(p=>card(p)),b,now+600000);
 assert.equal(visible.rows.length,0);assert.equal(visible.verifiedOutputNumbers.length,0);assert.equal(visible.retiredOutputNumbers.length,16);
 // No further DB reads after the exact queue settles.
 await reconcileOverdueReceipts({bucket:b,readRows:()=>assert.fail('idle DB read'),verify:()=>assert.fail('idle provider'),now:()=>now+900000});
});
test('invalid generation, wrong profile, active lock, changed dispatch, and unauthorized source remain open',async()=>{
 const p=scope[0],e=entry(p),r=row(p);
 for(const bad of [{...r,scheduled_post_date:new Date(now).toISOString()},{...r,content_profile_id:'other'},{...r,error_messages:{...r.error_messages,Publish_Locked_By:'active',Publish_Locked_At:new Date(now).toISOString()}},{...r,error_messages:{...r.error_messages,Studio_Publish_Dispatch_At:new Date(now).toISOString()}},{...r,platform_post_url:'https://example.com'}])assert.equal(authorizedRetirementProof(e,bad,now),null);
 assert.equal(authorizedRetirementProof({...e,source:'other'},r,now),null);
 assert.equal(authorizedRetirementProof({...e,state:'overdue'},r,now),null);
 const b=bucket([p]);const result=await reconcileOverdueReceipts({bucket:b,readRows:async q=>project(q,[{...r,publish_status:'Failed'}]),verify:()=>assert.fail('must not replay'),now:()=>now});assert.equal(result.open,1);assert.equal(result.reasons.owner_authorized_retirement_mismatch,1);
 await reconcileOverdueReceipts({bucket:b,readRows:()=>assert.fail('mismatch backoff'),now:()=>now+1000});
});
test('lost immutable receipt or ledger CAS cannot close the case; changed Factory row and reopened ownership cannot be hidden',async()=>{
 const p=scope[0],e=entry(p),r=row(p),b=bucket([p]);
 const attempt=()=>applyOverdueOutcomes(b,[{id:e.id,authorizedRetirement:{row:r,checkedAt:now}}],now);
 b.failReceipt=true;await attempt();assert.equal((await readOverdueLedger(b,now)).ledger.entries.length,1);
 b.failReceipt=false;b.failCas=true;await attempt();assert.equal((await readOverdueLedger(b,now)).ledger.entries.length,1);
 b.failCas=false;const result=await attempt();assert.deepEqual(result.retired,[p.id]);
 const original=card(p);const changed={...original,fields:{...original.fields,Scheduled_Post_Date:new Date(now).toISOString()}};
 const visible=await excludeVerifiedFactoryPublications([changed],b,now);assert.equal(visible.rows.length,1);assert.equal(visible.retiredOutputNumbers.length,0);
 const {ledger}=await readOverdueLedger(b,now);
 const key=AUTHORIZED_RETIREMENT_PREFIX+p.id+'/'+now+'.json';
 assert.deepEqual(await (await b.get(key)).json(),authorizedRetirementReceipt(ledger.factoryReceiptCohortRetired[0]));
 // A new observation must reacquire ownership rather than being erased.
 const handoff={schema:1,generation:'g',observedAt:now+1000,profiles:Object.keys(PRODUCTION_PROFILE_UUIDS).sort(),rows:[{id:e.id,profileId:e.profileId,platform:e.platform,dueAt:authAt-60000}]};
 const stale=await recordOverdueObservation(b,{...handoff,observedAt:now-100},now+1000);assert.equal(stale.open,0);
 const observed=await recordOverdueObservation(b,handoff,now+1000);assert.equal(observed.open,1);
 assert.equal((await readOverdueLedger(b,now+1000)).ledger.entries[0].source,'factory_publication_reconciliation');
 assert.equal((await excludeVerifiedFactoryPublications([original],b,now+1000)).rows.length,1);
});

test('the already independently audited 5317 retirement retains its stronger original proof in Factory',()=>{
 const p=PUBLICATION_OWNER_RETIREMENT;
 const exact={id:p.uuid,airtable_record_id:p.id,content_profile_id:p.profileUuid,output_number:p.number,platform:'Facebook',platform_output_type:'Facebook Story',output_status:'Skipped',review_status:'Approved',publish_status:'Not Ready',do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,test_run_id:null,publish_hold_source:'owner',publish_hold_actor:'owner',publish_hold_reason:'Retired by owner 2026-12-28: already posted; no link was saved.',publish_hold_set_at:p.holdSetAt,publish_hold_released_at:null,published_at:null,platform_post_url:null,error_messages:{Platform_Post_ID:'1805581141084409',Platform_Media_ID:'30107709262156511',Publish_Error_Stage:'FACEBOOK_STORY_RATE_LIMIT_368',Studio_Publish_Dispatch_Note:'past-due-hold: FB story live on Graph; desc_len 0 so not stamped Published',Studio_Publish_Dispatch_Count:'2',Studio_Publish_Dispatch_At:'2026-11-14T21:42:12.883Z'}};
 assert.deepEqual(verifyFactoryTerminalRetirement(exact,now),{kind:'owner_retired_facebook_story',number:5317});
 assert.equal(verifyFactoryTerminalRetirement({...exact,publish_hold_released_at:new Date(now).toISOString()},now),null);
 assert.ok(!scope.some(r=>r.number===5317));
});
