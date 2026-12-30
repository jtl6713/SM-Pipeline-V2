import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileOverdueAccountability} from './recovery-overdue-accountability.mjs';
const id=n=>'rec'+String(n).padStart(14,'0');
const now=1797990000000,profiles=[1,2,3,4].map(id);
const row=n=>({id:id(n),profileId:profiles[0],platform:'Instagram',dueAt:now-60000});
const handoff=(rows,at=now)=>({schema:1,generation:'fixture',observedAt:at,profiles,rows});
test('departures require verification and reentry preserves first observation',()=>{
 const first=reconcileOverdueAccountability([],handoff([row(10),row(11)]),now);
 assert.equal(first.length,2);
 const second=reconcileOverdueAccountability(first,handoff([row(11)],now+1000),now+1000);
 assert.equal(second.find(r=>r.id===id(10)).state,'verification_required');
 assert.equal(second.find(r=>r.id===id(11)).state,'overdue');
 const third=reconcileOverdueAccountability(second,handoff([row(10)],now+2000),now+2000);
 assert.equal(third.find(r=>r.id===id(10)).firstSeen,now);
 assert.equal(third.find(r=>r.id===id(10)).state,'overdue');
 assert.equal(third.length,2);
});
test('invalid or stale membership cannot erase outstanding identities',()=>{
 const first=reconcileOverdueAccountability([],handoff([row(10)]),now);
 assert.equal(reconcileOverdueAccountability(first,handoff([]),now+600000),null);
 assert.equal(reconcileOverdueAccountability(first,handoff([row(10),row(10)]),now),null);
 assert.equal(reconcileOverdueAccountability(first,handoff([{...row(10),platform:'Facebook'}]),now),null);
 assert.equal(reconcileOverdueAccountability(first,handoff([]),now)[0].state,'verification_required');
});


import {OVERDUE_LEDGER_KEY,enrollFactoryReceiptCohort,readOverdueLedger,recordOverdueObservation,overdueEntriesDue} from './recovery-overdue-accountability.mjs';
import {FACTORY_RECEIPT_COHORT,FACTORY_RECEIPT_COHORT_VERSION} from './recovery-factory-receipt-cohort.mjs';
function bucketFixture(){
 let object=null,seq=0;
 return {async get(key){assert.equal(key,OVERDUE_LEDGER_KEY);return object?{etag:object.etag,json:async()=>structuredClone(object.body)}:null;},
  async put(key,body,{onlyIf}){
   assert.equal(key,OVERDUE_LEDGER_KEY);
   if(onlyIf.etagMatches&&onlyIf.etagMatches!==object?.etag||onlyIf.etagDoesNotMatch==='*'&&object)return null;
   object={etag:String(++seq),body:JSON.parse(body)};return {etag:object.etag};}};
}
test('35 exact Factory records are enrolled once atomically without artificial overdue timestamps or new database reads',async()=>{
 const bucket=bucketFixture(),initial=await readOverdueLedger(bucket,now);
 const original=FACTORY_RECEIPT_COHORT.filter(x=>x.number!==12886);
 assert.equal(new Set(original.map(x=>x.id)).size,35);
 const result=await enrollFactoryReceiptCohort(bucket,initial.ledger,initial.etag,original,1,now);
 assert.equal(result.status,'enrolled');
 assert.equal(result.ledger.entries.length,35);
 assert.ok(result.ledger.entries.every(e=>e.dueAt===null&&e.state==='verification_required'&&e.source==='factory_publication_reconciliation'));
 const next=await recordOverdueObservation(bucket,handoff([row(99)],now+1000),now+1000);
 assert.equal(next.status,'recorded');
 const actual=await readOverdueLedger(bucket,now+1000);
 assert.equal(actual.ledger.factoryReceiptCohortVersion,1);
 assert.equal(actual.ledger.entries.length,36);
 assert.equal(overdueEntriesDue(actual.ledger,now+1000,8).length,8);
 assert.equal((await enrollFactoryReceiptCohort(bucket,actual.ledger,actual.etag,FACTORY_RECEIPT_COHORT,1,now+2000)).status,'already_enrolled');
});
test('cohort identity conflicts, duplicate IDs and lost CAS never rewrite the existing ledger',async()=>{
 const bucket=bucketFixture(),candidate={...row(1),number:1};
 await recordOverdueObservation(bucket,handoff([row(1)]),now);
 const r=await readOverdueLedger(bucket,now);
 for(const [rows,reason] of [[[candidate,{...candidate}],'cohort_rejected'],[[{...candidate,platform:'Facebook'}],'cohort_identity_mismatch']]){
  assert.equal((await enrollFactoryReceiptCohort(bucket,r.ledger,r.etag,rows,1,now)).status,reason);
 }
 assert.equal((await enrollFactoryReceiptCohort(bucket,r.ledger,'wrong',[row(2)],1,now)).status,'contended');
 assert.deepEqual((await readOverdueLedger(bucket,now)).ledger,r.ledger);
});

import {dueFactoryDiagnostics,registerFactoryDiagnostics,applyOverdueOutcomes} from './recovery-overdue-accountability.mjs';
import {FACTORY_DIAGNOSTIC_COHORT,FACTORY_DIAGNOSTIC_OBSERVED_AT} from './recovery-factory-diagnostic-cohort.mjs';
test('exact diagnostic census separates 84 Stories and 23 disabled outputs; no fake record identities',()=>{
 assert.equal(FACTORY_DIAGNOSTIC_COHORT.filter(r=>r.kind==='story').length,84);
 assert.equal(FACTORY_DIAGNOSTIC_COHORT.filter(r=>r.kind==='hold').length,23);
 assert.equal(new Set(FACTORY_DIAGNOSTIC_COHORT.map(r=>r.number)).size,107);
 assert.ok(FACTORY_DIAGNOSTIC_OBSERVED_AT>0);
 assert.deepEqual(FACTORY_DIAGNOSTIC_COHORT.filter(r=>r.verifyReceipt).map(r=>r.number),[2886,11012,13122,13265]);
});
test('mapping uses exact canonical number/profile/platform and never releases a hold or treats it as owner authorization',async()=>{
 const b=bucketFixture(),profile=profiles[0],uuid='fixture-profile-uuid';
 await recordOverdueObservation(b,handoff([]),now);
 const roster=[{number:1,profileId:profile,platform:'Facebook',kind:'story'},{number:2,profileId:profile,platform:'Instagram',kind:'hold'},
  {number:3,profileId:profile,platform:'Facebook',kind:'story'}];
 const rows=[{output_number:1,airtable_record_id:id(1),content_profile_id:uuid,platform:'Facebook',platform_output_type:'Facebook Story',scheduled_post_date:null},
  {output_number:2,airtable_record_id:id(2),content_profile_id:uuid,platform:'Instagram',do_not_publish:true,publish_hold_reason:'some reason'}];
 const selected=dueFactoryDiagnostics(null,roster,now);
 assert.deepEqual(selected.map(r=>r.number),[1,2]);
 const reg=await registerFactoryDiagnostics(b,selected,rows,{[profile]:uuid},now-1000,now+1);
 assert.equal(reg.status,'recorded');assert.equal(reg.open,1);
 const actual=(await readOverdueLedger(b,now+1)).ledger;
 assert.equal(actual.entries[0].id,id(1));
 assert.equal(actual.entries[0].source,'factory_diagnostic_story_no_media');
 assert.equal(actual.entries[0].dueAt,null);
 assert.equal(actual.factoryDiagnosticObservations[1].status,'hold_authentication_unknown');
 assert.equal(actual.factoryDiagnosticObservations[1].disabled,true);
 assert.equal(actual.factoryDiagnosticObservations[1].holdReasonPresent,true);
 assert.deepEqual(dueFactoryDiagnostics(actual,roster,now+1).map(r=>r.number),[3]);
 const bad=await registerFactoryDiagnostics(b,[roster[2]],[{...rows[0],output_number:3,content_profile_id:'wrong-profile'}],{[profile]:uuid},now-1000,now+2);
 assert.equal(bad.open,1);
 const after=(await readOverdueLedger(b,now+2)).ledger;
 assert.equal(after.factoryDiagnosticObservations[2].status,'canonical_identity_unverified');
 assert.deepEqual(dueFactoryDiagnostics(after,roster,now+2),[]);
});

test('an older long Story cohort cannot starve hold provenance observation within the same two positions',()=>{
 const roster=[{number:1,profileId:profiles[0],platform:'Facebook',kind:'story'},
  {number:2,profileId:profiles[0],platform:'Facebook',kind:'story'},
  {number:99,profileId:profiles[0],platform:'Instagram',kind:'hold'}];
 assert.deepEqual(dueFactoryDiagnostics(null,roster,now).map(r=>r.number),[1,99]);
});

test('exact ambiguity fences acquire durable verification ownership, never release or replay, and close only on matching proof',async()=>{
 const objects=new Map();let seq=0;
 const b={async get(key){const obj=objects.get(key);return obj?{etag:obj.etag,json:async()=>JSON.parse(obj.body)}:null;},
  async put(key,body,{onlyIf}){const old=objects.get(key);if(onlyIf.etagMatches&&old?.etag!==onlyIf.etagMatches||onlyIf.etagDoesNotMatch==='*'&&old)return null;
   const etag=String(++seq);objects.set(key,{etag,body});return {etag};}};
 const profile=profiles[0],uuid='fixture-uuid',observedAt=now-1000;
 const candidate={number:1,profileId:profile,platform:'Instagram',kind:'hold',verifyReceipt:true,observedAt};
 const other={number:2,profileId:profile,platform:'Facebook',kind:'hold',verifyReceipt:true,observedAt};
 const row={output_number:1,airtable_record_id:id(1),content_profile_id:uuid,platform:'Instagram',do_not_publish:true,publish_hold_reason:'ambiguous provider outcome',scheduled_post_date:new Date(now-60000).toISOString()};
 const before=structuredClone(row);
 await recordOverdueObservation(b,handoff([]),now);
 const reg=await registerFactoryDiagnostics(b,[candidate,other],[row,{...row,output_number:2,airtable_record_id:id(2),platform:'Facebook',content_profile_id:'mismatch'}],{[profile]:uuid},observedAt,now+1);
 assert.equal(reg.status,'recorded');assert.equal(reg.open,1);assert.deepEqual(row,before);
 let actual=(await readOverdueLedger(b,now+1)).ledger;
 assert.equal(actual.entries[0].source,'factory_diagnostic_hold_verification');
 assert.equal(actual.entries[0].state,'verification_required');
 assert.equal(actual.factoryDiagnosticObservations[0].verificationRegistered,true);
 assert.equal(actual.factoryDiagnosticObservations[0].disabled,true);
 assert.equal(actual.factoryDiagnosticObservations[1].status,'canonical_identity_unverified');
 const proof={id:id(1),profileId:profile,platform:'Instagram',disposition:'published',remoteId:'123456789',publishedAt:now-100,checkedAt:now+2,evidence:'instagram_owned_media_edge_exact_id'};
 const wrong=await applyOverdueOutcomes(b,[{id:id(1),resolution:{...proof,profileId:profiles[1]}}],now+2);
 assert.equal(wrong.open,1);assert.equal(wrong.resolved.length,0);
 const resolved=await applyOverdueOutcomes(b,[{id:id(1),resolution:proof}],now+3);
 assert.equal(resolved.open,0);assert.equal(resolved.resolved.length,1);assert.deepEqual(row,before);
 actual=(await readOverdueLedger(b,now+3)).ledger;
 assert.equal(actual.factoryDiagnosticObservations[0].receipt.remoteId,proof.remoteId);
 assert.equal(actual.factoryDiagnosticObservations[0].disabled,true);
 const published={...row,output_status:'Published',publish_status:'Published',published_at:new Date(now-100).toISOString(),error_messages:{Platform_Post_ID:proof.remoteId}};
 const recheck=await registerFactoryDiagnostics(b,[candidate],[published],{[profile]:uuid},observedAt,now+4);
 assert.equal(recheck.open,0);
 assert.equal((await readOverdueLedger(b,now+4)).ledger.factoryDiagnosticObservations[0].receipt.remoteId,proof.remoteId);
});
test('exact fence enrollment preserves the 32 ordinary Home slots and rejects future census evidence',async()=>{
 const b=bucketFixture(),profile=profiles[0],uuid='fixture-uuid';
 await recordOverdueObservation(b,handoff([]),now);
 const original=await readOverdueLedger(b,now);
 const filled={...original.ledger,entries:Array.from({length:224},(_,i)=>({...row(100+i),firstSeen:now,lastSeen:now,state:'verification_required'}))};
 await b.put(OVERDUE_LEDGER_KEY,JSON.stringify(filled),{onlyIf:{etagMatches:original.etag}});
 const candidate={number:1,profileId:profile,platform:'Instagram',kind:'hold',verifyReceipt:true,observedAt:now};
 const exact={output_number:1,airtable_record_id:id(1),content_profile_id:uuid,platform:'Instagram',do_not_publish:true};
 assert.equal((await registerFactoryDiagnostics(b,[candidate],[exact],{[profile]:uuid},now,now+1)).open,224);
 let ledger=(await readOverdueLedger(b,now+1)).ledger;
 assert.equal(ledger.factoryDiagnosticObservations[0].status,'capacity_deferred');
 assert.equal((await registerFactoryDiagnostics(b,[{...candidate,observedAt:now+10000}],[exact],{[profile]:uuid},now,now+2)).open,224);
 ledger=(await readOverdueLedger(b,now+2)).ledger;
 assert.equal(ledger.factoryDiagnosticObservations[0].status,'canonical_identity_unverified');
});

test('Factory cohort v2 adds only the newly verified Reel identity, preserves old receipts and Home ownership',async()=>{
 const bucket=bucketFixture(),old=FACTORY_RECEIPT_COHORT.filter(x=>x.number!==12886);
 const first=await enrollFactoryReceiptCohort(bucket,null,null,old,1,now);
 assert.equal(first.status,'enrolled');
 const {ledger,etag}=await readOverdueLedger(bucket,now);
 const resolved={...old[0],source:'factory_publication_reconciliation',disposition:'published',remoteId:'abcdefghijkl',evidence:'provider_verified',resolvedAt:now,checkedAt:now,publishedAt:now-1000};
 const seeded={...ledger,entries:ledger.entries.filter(e=>e.id!==resolved.id),factoryReceiptCohortResolved:[resolved]};
 assert.ok(await bucket.put(OVERDUE_LEDGER_KEY,JSON.stringify(seeded),{onlyIf:{etagMatches:etag}}));
 const current=await readOverdueLedger(bucket,now);
 const result=await enrollFactoryReceiptCohort(bucket,current.ledger,current.etag,FACTORY_RECEIPT_COHORT,FACTORY_RECEIPT_COHORT_VERSION,now+1000);
 assert.equal(result.status,'enrolled');assert.equal(result.ledger.factoryReceiptCohortVersion,1);assert.equal(result.ledger.factoryReceiptSupplementVersion,2);
 assert.equal(result.ledger.entries.length,35);assert.deepEqual(result.ledger.factoryReceiptCohortResolved,[resolved]);
 assert.equal(result.ledger.entries.some(e=>e.id===resolved.id),false);
 const newRow=result.ledger.entries.find(e=>e.id==='recAN0KGpQ5tABO7D');
 assert.equal(newRow.profileId,'recF7UAn0LkMZZrWZ');assert.equal(newRow.state,'verification_required');assert.equal(newRow.source,'factory_publication_reconciliation_supplement');
 assert.equal((await enrollFactoryReceiptCohort(bucket,result.ledger,'bogus',FACTORY_RECEIPT_COHORT,1,now+2000)).status,'already_enrolled');
});

test('supplement closure creates its own immutable receipt without modifying the v1 ledger contract',async()=>{
 const objects=new Map();let seq=0;
 const b={async get(key){const obj=objects.get(key);return obj?{etag:obj.etag,json:async()=>JSON.parse(obj.body)}:null;},
  async put(key,body,{onlyIf}){const old=objects.get(key);if(onlyIf.etagMatches&&old?.etag!==onlyIf.etagMatches||onlyIf.etagDoesNotMatch==='*'&&old)return null;
   const etag=String(++seq);objects.set(key,{etag,body});return {etag};}};
 const init=await enrollFactoryReceiptCohort(b,null,null,FACTORY_RECEIPT_COHORT,2,now);
 assert.equal(init.status,'enrolled');assert.equal(init.ledger.entries.length,36);
 const entry=init.ledger.entries.find(e=>e.id==='recAN0KGpQ5tABO7D');
 const proof={id:entry.id,profileId:entry.profileId,platform:'Facebook',remoteId:'12345678901234',kind:'facebook_reel',session:'12345678901234',
  disposition:'published',publishedAt:now-1000,checkedAt:now+1000,evidence:'facebook_owned_page_exact_reel_complete',source:entry.source};
 const result=await applyOverdueOutcomes(b,[{id:entry.id,resolution:proof}],now+1000);
 assert.equal(result.status,'recorded');assert.equal(result.open,35);
 const {ledger}=await readOverdueLedger(b,now+1000);
 assert.equal(ledger.factoryReceiptCohortVersion,1);assert.equal(ledger.factoryReceiptCohortResolved,undefined);
 assert.equal(ledger.factoryReceiptSupplementResolved.length,1);
 assert.equal(ledger.factoryReceiptSupplementResolved[0].remoteId,proof.remoteId);
 assert.ok(objects.has('studio/state/recovery-4874/overdue-resolutions-v1/'+entry.id+'/'+proof.checkedAt+'.json'));
});

test('aged Home observations cannot reopen either pinned Factory cohort after recent exits rotate out',async()=>{
 const b=bucketFixture();
 await recordOverdueObservation(b,handoff([]),now);
 const {ledger,etag}=await readOverdueLedger(b,now);
 const proof=n=>({id:id(n),profileId:profiles[0],platform:'Instagram',disposition:'published',remoteId:String(n),
  evidence:'provider_verified',publishedAt:now-10000,checkedAt:now+3000,resolvedAt:now+4000});
 const pinned={...ledger,factoryReceiptCohortVersion:1,factoryReceiptSupplementVersion:2,
  factoryReceiptCohortResolved:[proof(10)],factoryReceiptSupplementResolved:[proof(11)],
  resolved:Array.from({length:32},(_,i)=>proof(100+i))};
 await b.put(OVERDUE_LEDGER_KEY,JSON.stringify(pinned),{onlyIf:{etagMatches:etag}});
 const stale=await recordOverdueObservation(b,handoff([row(10),row(11),row(12)],now+2000),now+5000);
 assert.equal(stale.status,'recorded');assert.equal(stale.open,1);
 const current=await readOverdueLedger(b,now+5000);
 assert.deepEqual(current.ledger.entries.map(e=>e.id),[id(12)]);
 assert.deepEqual(current.ledger.resolved,pinned.resolved);
 assert.deepEqual(current.ledger.factoryReceiptCohortResolved,pinned.factoryReceiptCohortResolved);
 assert.deepEqual(current.ledger.factoryReceiptSupplementResolved,pinned.factoryReceiptSupplementResolved);
 // A genuinely newer observation reopens verification as before.
 const newer=await recordOverdueObservation(b,handoff([row(10),row(11),row(12)],now+6000),now+6000);
 assert.equal(newer.open,3);
});

test('stale suppression cannot hide a malformed snapshot, changed identity, or equal-time receipt conflict',async()=>{
 const b=bucketFixture();
 await recordOverdueObservation(b,handoff([]),now);
 const {ledger,etag}=await readOverdueLedger(b,now);
 const proof=n=>({id:id(n),profileId:profiles[0],platform:'Instagram',disposition:'published',remoteId:String(n),
  evidence:'provider_verified',publishedAt:now-10000,checkedAt:now+3000,resolvedAt:now+4000});
 const seeded={...ledger,factoryReceiptCohortResolved:[proof(10),proof(11)],resolved:[{...proof(11),remoteId:'changed'}]};
 await b.put(OVERDUE_LEDGER_KEY,JSON.stringify(seeded),{onlyIf:{etagMatches:etag}});
 assert.equal((await recordOverdueObservation(b,handoff([row(10),row(10)],now+2000),now+5000)).status,'observation_rejected');
 const r=await recordOverdueObservation(b,handoff([{...row(10),platform:'Facebook'},row(11)],now+2000),now+5000);
 assert.equal(r.open,2);
 assert.deepEqual((await readOverdueLedger(b,now+5000)).ledger.entries.map(e=>e.id),[id(10),id(11)]);
});

test('newer observation between provider check and ledger commit is not suppressed',async()=>{
 const b=bucketFixture();await recordOverdueObservation(b,handoff([]),now);
 const {ledger,etag}=await readOverdueLedger(b,now);
 const resolved={id:id(10),profileId:profiles[0],platform:'Instagram',disposition:'published',remoteId:'100',
  evidence:'provider_verified',publishedAt:now-10000,checkedAt:now+1000,resolvedAt:now+3000};
 await b.put(OVERDUE_LEDGER_KEY,JSON.stringify({...ledger,factoryReceiptSupplementResolved:[resolved]}),{onlyIf:{etagMatches:etag}});
 assert.equal((await recordOverdueObservation(b,handoff([row(10)],now+2000),now+4000)).open,1);
});

test('supplement v2 marker cannot strand the exact missing identity after ordinary exits rotate',async()=>{
 const b=bucketFixture();await recordOverdueObservation(b,handoff([]),now);
 const {ledger,etag}=await readOverdueLedger(b,now);
 const seeded={...ledger,factoryReceiptCohortVersion:1,factoryReceiptSupplementVersion:2};
 await b.put(OVERDUE_LEDGER_KEY,JSON.stringify(seeded),{onlyIf:{etagMatches:etag}});
 const current=await readOverdueLedger(b,now);
 const result=await enrollFactoryReceiptCohort(b,current.ledger,current.etag,FACTORY_RECEIPT_COHORT,2,now+1000);
 assert.equal(result.status,'enrolled');assert.equal(result.ledger.entries.length,1);
 const entry=result.ledger.entries[0];assert.equal(entry.id,'recAN0KGpQ5tABO7D');
 assert.equal(entry.source,'factory_publication_reconciliation_supplement');assert.equal(entry.state,'verification_required');
 assert.equal(entry.dueAt,null);assert.equal(result.ledger.factoryReceiptSupplementVersion,2);
 assert.equal((await enrollFactoryReceiptCohort(b,result.ledger,'bogus',FACTORY_RECEIPT_COHORT,2,now+2000)).status,'already_enrolled');
});

test('supplement already owned by Home is not replaced, but its unpinned recent exit is reverified within the cohort',async()=>{
 const b=bucketFixture(),target=FACTORY_RECEIPT_COHORT.find(r=>r.number===12886);
 await recordOverdueObservation(b,handoff([]),now);
 const {ledger,etag}=await readOverdueLedger(b,now);
 const open={id:target.id,profileId:target.profileId,platform:target.platform,dueAt:now-60000,firstSeen:now,lastSeen:now,state:'overdue'};
 const seeded={...ledger,factoryReceiptCohortVersion:1,factoryReceiptSupplementVersion:2,entries:[open]};
 await b.put(OVERDUE_LEDGER_KEY,JSON.stringify(seeded),{onlyIf:{etagMatches:etag}});
 let current=await readOverdueLedger(b,now);
 assert.equal((await enrollFactoryReceiptCohort(b,current.ledger,current.etag,FACTORY_RECEIPT_COHORT,2,now+1000)).status,'already_enrolled');
 const old={id:target.id,profileId:target.profileId,platform:target.platform,disposition:'published',remoteId:'123456789',checkedAt:now,resolvedAt:now,publishedAt:now-100,evidence:'facebook_owned_page_exact_reel_complete'};
 await b.put(OVERDUE_LEDGER_KEY,JSON.stringify({...seeded,entries:[],resolved:[old]}),{onlyIf:{etagMatches:current.etag}});
 current=await readOverdueLedger(b,now);
 const result=await enrollFactoryReceiptCohort(b,current.ledger,current.etag,FACTORY_RECEIPT_COHORT,2,now+1000);
 assert.equal(result.status,'enrolled');assert.deepEqual(result.ledger.resolved,[old]);
 assert.equal(result.ledger.entries[0].source,'factory_publication_reconciliation_supplement');
});




import './recovery-owner-retirement-ledger.test.mjs';
