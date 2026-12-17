import test from 'node:test';
import assert from 'node:assert/strict';
import {runPriorityAdmission,readPriorityOwnership,PRIORITY_OWNERS} from './recovery-priority-admission.mjs';
const IDEAS='asset_ready_ideas',PROD='stuck_production',at=Date.parse('2026-12-17T15:00:00Z');
const bucket=()=>{const data=new Map();let revision=0;return {
 get:async key=>{const v=data.get(key);return v?{etag:v.etag,json:async()=>JSON.parse(v.body)}:null;},
 put:async(key,body,{onlyIf})=>{const old=data.get(key);if(onlyIf.etagMatches?old?.etag!==onlyIf.etagMatches:!!old)return null;data.set(key,{etag:String(++revision),body});return {etag:String(revision)};},
};};
const run=(b,lane,actor,t,execute,policy=PRIORITY_OWNERS[lane],opts={})=>runPriorityAdmission(b,lane,actor,t,execute,{policy,now:()=>t,uuid:()=>crypto.randomUUID(),...opts});
test('legacy initializes; agent cannot execute or recreate absent ownership',async()=>{
 const b=bucket();let executed=0;const work=async()=>{executed++;};
 assert.equal((await run(b,IDEAS,'agent',at,work)).status,'ownership_uninitialized');
 assert.equal((await run(b,IDEAS,'legacy',at,work)).status,'returned');
 assert.equal((await run(b,IDEAS,'legacy',at,work)).status,'duplicate_or_stale_slot');
 assert.equal((await run(b,IDEAS,'agent',at+60000,work)).status,'not_owner');
 assert.equal(executed,1);
 assert.equal((await readPriorityOwnership(b,IDEAS)).lastReceipt.outcome,'returned');
});
test('concurrent old/new calls share one epoch and claim; transfer drains, then next natural tick owns; safe rollback',async()=>{
 const b=bucket(),agent={epoch:2,owner:'agent'},rollback={epoch:3,owner:'legacy'};let count=0,release;
 const held=new Promise(r=>release=r);const p=run(b,IDEAS,'legacy',at,async()=>{count++;await held;});
 await new Promise(r=>setImmediate(r));
 assert.equal((await run(b,IDEAS,'agent',at+60000,()=>count++,agent)).status,'draining');
 assert.equal((await run(b,IDEAS,'legacy',at+60000,()=>count++)).status,'unsettled');
 release();assert.equal((await p).status,'returned');
 const changes=await Promise.all([run(b,IDEAS,'agent',at+60000,()=>count++,agent),run(b,IDEAS,'legacy',at+60000,()=>count++,agent)]);
 assert.equal(changes.filter(x=>x.status==='ownership_transferred').length,1);assert.equal(count,1);
 assert.equal((await run(b,IDEAS,'agent',at+60000,()=>count++,agent)).status,'duplicate_or_stale_slot');
 assert.equal((await run(b,IDEAS,'legacy',at+120000,()=>count++)).status,'stale_release');
 assert.equal((await run(b,IDEAS,'agent',at+120000,()=>count++,agent)).status,'returned');assert.equal(count,2);
 assert.equal((await run(b,IDEAS,'legacy',at+180000,()=>count++,rollback)).status,'ownership_transferred');
 assert.equal((await run(b,IDEAS,'agent',at+240000,()=>count++,agent)).status,'stale_release');
 assert.equal((await run(b,IDEAS,'legacy',at+240000,()=>count++,rollback)).status,'returned');assert.equal(count,3);
});
test('ambiguous operation never expires or allows cutover, other lane independent',async()=>{
 const b=bucket();let ran=0;const work=async()=>{ran++;throw Error('late receipt ambiguous');};
 assert.equal((await run(b,IDEAS,'legacy',at,work)).status,'execution_unconfirmed');
 assert.equal((await run(b,IDEAS,'legacy',at+86400000,()=>ran++)).status,'unsettled');
 assert.equal((await run(b,IDEAS,'agent',at+86400000,()=>ran++,{epoch:2,owner:'agent'})).status,'draining');
 assert.equal((await run(b,PROD,'legacy',at,()=>ran++)).status,'returned');assert.equal(ran,2);
 assert.equal((await readPriorityOwnership(b,IDEAS)).inFlight,true);
});
test('no stale, future, unhealthy, invalid policy, missing active gate or competing claims',async()=>{
 const b=bucket();let ran=0;const work=()=>ran++;
 for(const opts of [{now:()=>at+60000},{now:()=>at-1},{healthy:()=>false}])assert.equal((await run(b,IDEAS,'legacy',at,work,undefined,opts)).status,'unavailable');
 assert.equal((await run(b,IDEAS,'agent',at,work,{epoch:2,owner:'agent'})).status,'ownership_uninitialized');
 const results=await Promise.all([run(b,IDEAS,'legacy',at,work),run(b,IDEAS,'legacy',at,work)]);
 assert.equal(results.filter(x=>x.status==='returned').length,1);assert.equal(ran,1);
 assert.equal((await run(b,IDEAS,'agent',at+60000,work,{epoch:3,owner:'agent'})).status,'transition_invalid');
 assert.equal((await run(b,IDEAS,'agent',at+60000,work,{epoch:1,owner:'agent'})).status,'policy_conflict');
});
test('health lost after claim is settled without invoking native adapter',async()=>{
 const b=bucket();let checks=0,ran=0;
 assert.equal((await run(b,IDEAS,'legacy',at,()=>ran++,undefined,{healthy:()=>++checks===1})).status,'blocked_before_execution');
 assert.equal(ran,0);assert.equal((await readPriorityOwnership(b,IDEAS)).inFlight,false);
});

test('unconfirmed settlement never permits replay or cutover',async()=>{
 const original=bucket();let writes=0,ran=0;const b={...original,put:async(...args)=>{writes++;if(writes===2)return null;return original.put(...args);}};
 assert.equal((await run(b,IDEAS,'legacy',at,()=>ran++)).status,'settlement_unconfirmed');
 assert.equal((await run(b,IDEAS,'legacy',at+60000,()=>ran++)).status,'unsettled');
 assert.equal((await run(b,IDEAS,'agent',at+60000,()=>ran++,{epoch:2,owner:'agent'})).status,'draining');assert.equal(ran,1);
});
