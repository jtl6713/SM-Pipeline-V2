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
