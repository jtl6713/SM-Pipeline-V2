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
import {FACTORY_RECEIPT_COHORT} from './recovery-factory-receipt-cohort.mjs';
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
 assert.equal(new Set(FACTORY_RECEIPT_COHORT.map(x=>x.id)).size,35);
 const result=await enrollFactoryReceiptCohort(bucket,initial.ledger,initial.etag,FACTORY_RECEIPT_COHORT,1,now);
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
