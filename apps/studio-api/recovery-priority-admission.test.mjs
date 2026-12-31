import './recovery-failed-photo-route.test.mjs';
import './recovery-priority-failed-contract.test.mjs';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileReturnedPrioritySettlement,releaseDeadPriorityClaim,DEAD_CLAIM_MS,postIncidentProductionRequest,reserveIdeasAgentWatchSlot,runIdeasNativeBusyRetry,runPriorityAdmission,readPriorityOwnership,PRIORITY_OWNERS,nativePriorityReceipt,preflightPriorityAdmissionDenial} from './recovery-priority-admission.mjs';
const IDEAS='asset_ready_ideas',PROD='stuck_production',at=Date.parse('2026-12-17T15:00:00Z');
const bucket=()=>{const data=new Map();let revision=0;return {
 get:async key=>{const v=data.get(key);return v?{etag:v.etag,json:async()=>JSON.parse(v.body)}:null;},
 put:async(key,body,{onlyIf})=>{const old=data.get(key);if(onlyIf.etagMatches?old?.etag!==onlyIf.etagMatches:!!old)return null;data.set(key,{etag:String(++revision),body});return {etag:String(revision)};},
};};
const run=(b,lane,actor,t,execute,policy={epoch:1,owner:'legacy'},opts={})=>runPriorityAdmission(b,lane,actor,t,execute,{policy,now:()=>t,uuid:()=>crypto.randomUUID(),...opts});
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

test('legacy retains committed epoch until a fresh new-owner request initiates cutover',async()=>{
 const b=bucket(),next=PRIORITY_OWNERS[IDEAS];let ran=0;
 await run(b,IDEAS,'legacy',at,()=>({examined:1,queued:0,errors:0}));
 assert.equal((await run(b,IDEAS,'legacy',at+60000,()=>{ran++;return {examined:1,queued:0,errors:0};},next)).status,'returned');
 assert.equal((await readPriorityOwnership(b,IDEAS)).epoch,1);assert.equal(ran,1);
 assert.equal((await run(b,IDEAS,'agent',at+120000,()=>assert.fail('transfer must not execute'),next)).status,'ownership_transferred');
 assert.equal((await run(b,IDEAS,'legacy',at+180000,()=>ran++,next)).status,'not_owner');assert.equal(ran,1);
});
test('staged policy desires both agent epochs, while native lease outcome is not recovery proof',async()=>{
 assert.deepEqual(PRIORITY_OWNERS,{past_due:{epoch:2,owner:'agent'},failed:{epoch:2,owner:'agent'},asset_ready_ideas:{epoch:2,owner:'agent'},stuck_production:{epoch:2,owner:'agent'}});
 const b=bucket();await run(b,IDEAS,'legacy',at,()=>({examined:7,queued:1,errors:0}));
 assert.equal((await run(b,IDEAS,'agent',at+60000,()=>assert.fail('transition cannot execute'),PRIORITY_OWNERS[IDEAS])).status,'ownership_transferred');
 assert.equal((await run(b,IDEAS,'agent',at+120000,()=>({status:'busy'}),PRIORITY_OWNERS[IDEAS])).status,'returned');
 let receipt=(await readPriorityOwnership(b,IDEAS)).lastReceipt;
 assert.deepEqual(receipt.native,{status:'busy'});assert.equal(receipt.owner,'agent');assert.equal(receipt.epoch,2);
 await run(b,IDEAS,'agent',at+180000,()=>({status:'returned',result:{examined:3,queued:1,errors:0,privateId:'never persist'}}),PRIORITY_OWNERS[IDEAS]);
 receipt=(await readPriorityOwnership(b,IDEAS)).lastReceipt;
 assert.deepEqual(receipt.native,{status:'returned',examined:3,queued:1,errors:0});
 assert.deepEqual(nativePriorityReceipt(IDEAS,'agent',{status:'returned',result:{examined:3,queued:5,errors:0}}),{status:'unverified'});
 assert.deepEqual(nativePriorityReceipt(IDEAS,'agent',{status:'scope_or_health_unverified'}),{status:'scope_or_health_unverified'});
});

test('reserve healthy five-minute watch slot and bounded lead-in only after exact durable Ideas ownership; no writes or override',async()=>{
 const b=bucket(),opts={cron:'* * * * *',scheduledAt:at+300000,now:at+300000,guarded:true,outageActive:false,routingEnabled:true};
 assert.equal(await reserveIdeasAgentWatchSlot(b,opts),false);
 await run(b,IDEAS,'legacy',at,()=>({examined:1,queued:0,errors:0}));
 assert.equal(await reserveIdeasAgentWatchSlot(b,opts),false);
 await run(b,IDEAS,'agent',at+60000,()=>assert.fail('transfer cannot execute'),PRIORITY_OWNERS[IDEAS]);
 const before=await readPriorityOwnership(b,IDEAS);
 assert.equal(await reserveIdeasAgentWatchSlot({...b,put:()=>assert.fail('read only')},opts),true);
 assert.deepEqual(await readPriorityOwnership(b,IDEAS),before);
 for(let m=1;m<5;m++)assert.equal(await reserveIdeasAgentWatchSlot(b,{...opts,scheduledAt:opts.scheduledAt+m*60000,now:opts.now+m*60000}),false);
 // Keep ordinary slots and the early part of the fourth minute available.
 const prior=opts.scheduledAt-60000;
 for(const [delay,expected] of [[0,false],[14999,false],[15000,true],[30000,true],[51000,true],[59999,true]]){
  const beforeBoundary={...opts,scheduledAt:prior,now:prior+delay};
  assert.equal(await reserveIdeasAgentWatchSlot({...b,put:()=>assert.fail('read only')},beforeBoundary),expected);
 }
 // Reproduce the observed :44:51 start. No reserved lead-in when the
 // native recovery policy is paused, unavailable, not healthy or legacy.
 const late={...opts,scheduledAt:prior,now:prior+51000};
 for(const bad of [{guarded:false},{outageActive:true},{routingEnabled:false}])assert.equal(await reserveIdeasAgentWatchSlot(b,{...late,...bad}),false);
 assert.equal(await reserveIdeasAgentWatchSlot({...b,get:async()=>{throw Error('unavailable');}},late),false);
 // Delayed minute events with a still-fresh timestamp must respect real time.
 assert.equal(await reserveIdeasAgentWatchSlot(b,{...opts,scheduledAt:opts.scheduledAt-2000,now:opts.now+1000}),true);
 // A late previous-minute event can be stale but still try to launch native
 // scanning during the real reservation. Only the real-time window applies.
 assert.equal(await reserveIdeasAgentWatchSlot(b,{...opts,scheduledAt:prior,now:opts.now+1000}),true);
 assert.equal(await reserveIdeasAgentWatchSlot(b,{...opts,scheduledAt:prior,now:opts.now+60000}),false);
 assert.deepEqual(await readPriorityOwnership(b,IDEAS),before);
 for(const bad of [{cron:'*/5 * * * *'},{guarded:false},{outageActive:true},{routingEnabled:false},{now:opts.now+60000},{now:opts.now-1}])assert.equal(await reserveIdeasAgentWatchSlot(b,{...opts,...bad}),false);
 assert.equal(await reserveIdeasAgentWatchSlot({...b,get:async()=>{throw Error('unavailable');}},opts),false);
 await run(b,IDEAS,'legacy',at+120000,()=>assert.fail('transfer cannot execute'),{epoch:3,owner:'legacy'});
 assert.equal(await reserveIdeasAgentWatchSlot(b,opts),false);
 assert.equal(await reserveIdeasAgentWatchSlot(b,late),false);
});

test('dedicated Ideas retries only a proven busy native claim inside the same fresh slot',async()=>{
 let clock=at+36000,calls=0,waits=0;
 const opts={now:()=>clock,wait:async ms=>{assert.equal(ms,5000);clock+=ms;waits++;}};
 const result=await runIdeasNativeBusyRetry(at,async()=>{calls++;return calls===1?{status:'busy'}:{status:'returned',result:{examined:2,queued:0,errors:0}};},opts);
 assert.deepEqual(result,{status:'returned',result:{examined:2,queued:0,errors:0}});
 assert.equal(calls,2);assert.equal(waits,1);
 for(const status of ['returned','unavailable','scope_or_health_unverified','unconfirmed']){
  clock=at+36000;calls=0;waits=0;
  assert.deepEqual(await runIdeasNativeBusyRetry(at,async()=>{calls++;return {status};},opts),{status});
  assert.equal(calls,1);assert.equal(waits,0);
 }
 clock=at+36000;calls=0;waits=0;
 assert.deepEqual(await runIdeasNativeBusyRetry(at,async()=>{calls++;return {status:'busy'};},opts),{status:'busy'});
 assert.equal(calls,3);assert.equal(waits,2);
 clock=at+56000;calls=0;waits=0;
 assert.deepEqual(await runIdeasNativeBusyRetry(at,async()=>{calls++;return {status:'busy'};},opts),{status:'busy'});
 assert.equal(calls,1);assert.equal(waits,0);
 clock=at+60000;
 assert.deepEqual(await runIdeasNativeBusyRetry(at,async()=>assert.fail('stale slot cannot execute'),opts),{status:'unavailable'});
 clock=at+10000;calls=0;waits=0;let healthy=true;
 assert.deepEqual(await runIdeasNativeBusyRetry(at,async()=>{calls++;healthy=false;return {status:'busy'};},{...opts,healthy:()=>healthy}),{status:'busy'});
 assert.equal(calls,1);
 clock=at+10000;calls=0;
 await assert.rejects(()=>runIdeasNativeBusyRetry(at,async()=>{calls++;throw Error('ambiguous native operation');},opts),/ambiguous native operation/);
 assert.equal(calls,1);
});

test('legacy Production remains committed under staged epoch2 policy until an authorized new-owner invocation; cutover never executes work',async()=>{
 const b=bucket(),policy=PRIORITY_OWNERS[PROD];let calls=0;
 await run(b,PROD,'legacy',at,()=>{calls++;return {status:'adapter_returned'};});
 assert.equal((await run(b,PROD,'legacy',at+60000,()=>{calls++;return {status:'adapter_returned'};},policy)).status,'returned');
 assert.equal((await readPriorityOwnership(b,PROD)).owner,'legacy');assert.equal(calls,2);
 assert.equal((await run(b,PROD,'agent',at+300000,()=>assert.fail('transfer cannot execute'),policy)).status,'ownership_transferred');
 assert.equal((await run(b,PROD,'legacy',at+360000,()=>assert.fail('old owner cannot execute'),policy)).status,'not_owner');
 assert.equal((await run(b,PROD,'agent',at+600000,()=>{calls++;return {status:'adapter_evaluated',scanned:0,examined:0,attempted:0,confirmedPromoted:0,deferred:0,scopeWithheld:0,healthDeferred:false};},policy)).status,'returned');
 assert.equal(calls,3);assert.equal((await readPriorityOwnership(b,PROD)).lastReceipt.native.status,'adapter_evaluated');
});

test('returned native work survives one transient settlement read error without replay',async()=>{
 const original=bucket();let ran=0,failed=false;
 const b={...original,get:async(...args)=>{if(ran&&!failed){failed=true;throw Error('read transport');}return original.get(...args);}};
 const result=await run(b,PROD,'legacy',at,()=>{ran++;return {status:'adapter_returned'};});
 assert.equal(result.status,'returned');assert.equal(ran,1);assert.equal(failed,true);
 const row=await readPriorityOwnership(b,PROD);
 assert.equal(row.inFlight,false);assert.equal(row.lastReceipt.native.status,'adapter_returned');
});
test('lost settlement response is read back, not written twice or executed twice',async()=>{
 const original=bucket();let ran=0,writes=0;
 const b={...original,put:async(...args)=>{writes++;const result=await original.put(...args);if(writes===2)throw Error('response lost after commit');return result;}};
 assert.equal((await run(b,PROD,'legacy',at,()=>{ran++;return {status:'adapter_returned'};})).status,'returned');
 assert.equal(writes,2);assert.equal(ran,1);assert.equal((await readPriorityOwnership(b,PROD)).inFlight,false);
});
test('one thrown pre-commit settlement write may retry same CAS without native replay',async()=>{
 const original=bucket();let ran=0,writes=0;
 const b={...original,put:async(...args)=>{writes++;if(writes===2)throw Error('write transport');return original.put(...args);}};
 assert.equal((await run(b,PROD,'legacy',at,()=>{ran++;return {status:'adapter_returned'};})).status,'returned');
 assert.equal(writes,3);assert.equal(ran,1);assert.equal((await readPriorityOwnership(b,PROD)).inFlight,false);
});
test('persistent settlement transport errors retain the exact claim and deny cutover',async()=>{
 const original=bucket();let ran=0,writes=0;
 const b={...original,put:async(...args)=>{writes++;if(writes>1)throw Error('persistent transport');return original.put(...args);}};
 assert.equal((await run(b,PROD,'legacy',at,()=>{ran++;return {status:'adapter_returned'};})).status,'settlement_unconfirmed');
 assert.equal(writes,3);assert.equal(ran,1);assert.equal((await readPriorityOwnership(b,PROD)).inFlight,true);
 assert.equal((await run(b,PROD,'agent',at+300000,()=>assert.fail('must not replay'),PRIORITY_OWNERS[PROD])).status,'draining');
});
test('settlement readback with changed claim token does not retry or settle another owner',async()=>{
 const original=bucket();let ran=0,writes=0;
 const b={...original,put:async(key,body,options)=>{
  writes++;if(writes===2){
   const old=await original.get(key),s=await old.json();
   await original.put(key,JSON.stringify({...s,inFlight:{...s.inFlight,token:'different-token'}}),{onlyIf:{etagMatches:old.etag}});
   throw Error('ambiguous response');
  }return original.put(key,body,options);
 }};
 assert.equal((await run(b,PROD,'legacy',at,()=>{ran++;return {status:'adapter_returned'};})).status,'settlement_unconfirmed');
 assert.equal(writes,2);assert.equal(ran,1);assert.equal((await readPriorityOwnership(b,PROD)).inFlight,true);
});

test('durable denial before authorization: unsettled ownership does not generate work, changed state restores eligibility',async()=>{
 const b=bucket(),p={epoch:2,owner:'agent'};let release;
 const held=new Promise(r=>release=r),active=run(b,PROD,'legacy',at,()=>held);
 await new Promise(r=>setImmediate(r));
 const pre=(t)=>preflightPriorityAdmissionDenial(b,PROD,'agent',t,{policy:p,now:()=>t});
 assert.equal((await pre(at+60000)).status,'draining');
 assert.equal((await pre(at+300000)).status,'draining');
 release();await active;
 assert.equal(await pre(at+360000),null);
 assert.equal((await run(b,PROD,'agent',at+360000,()=>{throw Error('transfer must not execute')},p)).status,'ownership_transferred');
 assert.equal((await pre(at+360000)).status,'duplicate_or_stale_slot');
 assert.equal(await pre(at+420000),null);
});
test('ambiguous or inaccessible control plane does not permit authorization spend or a claimed success',async()=>{
 const b=bucket(),p={epoch:2,owner:'agent'};
 assert.equal((await preflightPriorityAdmissionDenial(b,IDEAS,'agent',at,{policy:p,now:()=>at})).status,'ownership_uninitialized');
 assert.equal((await preflightPriorityAdmissionDenial({get:async()=>{throw Error('unavailable')}},IDEAS,'agent',at,{policy:p,now:()=>at})).status,'claim_unavailable');
 assert.equal((await preflightPriorityAdmissionDenial(b,IDEAS,'agent',at,{policy:p,now:()=>at+60000})).status,'unavailable');
});

const incidentKey='studio/state/recovery-4874/priority-admission-v1/stuck_production.json';
const evidence=()=>({schema:1,owner:'legacy',epoch:1,lastSlot:29959231,
 inFlight:{owner:'legacy',epoch:1,token:'private',slot:29959231,startedAt:1797553911578},
 lastReceipt:{owner:'legacy',epoch:1,slot:29959226,at:1797553611578,outcome:'returned',native:{status:'adapter_returned'}}});
const tick=Date.parse('2026-12-20T16:16:00Z');
async function seeded(row=evidence()){
 const b=bucket();await b.put(incidentKey,JSON.stringify(row),{onlyIf:{etagDoesNotMatch:'*'}});return b;
}
const restricted=(b,t,execute)=>run(b,PROD,'legacy',t,execute,PRIORITY_OWNERS[PROD],{guardedProduction:true});
test('exact terminated slot preserves original claim and disjoint guarded scope on the same legacy key',async()=>{
 const b=await seeded();let called=0;
 const work=async scope=>{assert.deepEqual(scope,{postIncidentOnly:true});called++;return {status:'adapter_returned'};};
 assert.equal((await run(b,PROD,'legacy',tick,work,PRIORITY_OWNERS[PROD])).status,'unsettled');
 const first=await Promise.all([restricted(b,tick,work),restricted(b,tick,work)]);
 assert.equal(first.filter(x=>x.status==='interrupted_scope_quarantined').length,1);
 assert.equal(called,0);
 assert.equal((await restricted(b,tick,work)).status,'duplicate_or_stale_slot');
 assert.equal((await run(b,PROD,'agent',tick+60000,work,PRIORITY_OWNERS[PROD])).status,'draining');
 assert.equal((await run(b,PROD,'legacy',tick+300000,work,PRIORITY_OWNERS[PROD])).status,'draining');
 for(const delta of [300000,600000])assert.equal((await restricted(b,tick+delta,work)).status,'returned');
 assert.equal(called,2);
 const saved=await (await b.get(incidentKey)).json();
 assert.equal(saved.schema,2);assert.deepEqual(saved.quarantine.original,evidence());
 assert.equal(saved.owner,'legacy');assert.equal(saved.epoch,1);assert.equal(saved.inFlight,null);
 assert.equal(saved.lastReceipt.slot,(tick+600000)/60000);
 assert.equal(JSON.stringify(await readPriorityOwnership(b,PROD)).includes('private'),false);
});
test('no general expiry, no replay of a second interruption, invalid evidence fails closed',async()=>{
 const work=async()=>{throw Error('ambiguous')};
 for(const change of [r=>r.inFlight.startedAt++,r=>r.lastReceipt.slot--,r=>r.lastReceipt.native.status='unknown']){
   const row=evidence();change(row);
   assert.equal((await restricted(await seeded(row),tick,work)).status,'unsettled');
 }
 const b=await seeded();await restricted(b,tick,work);
 assert.equal((await restricted(b,tick+300000,work)).status,'execution_unconfirmed');
 assert.equal((await restricted(b,tick+600000,work)).status,'unsettled');
 const old=await b.get(incidentKey),row=await old.json();delete row.quarantine;
 await b.put(incidentKey,JSON.stringify(row),{onlyIf:{etagMatches:old.etag}});
 assert.equal((await restricted(b,tick+900000,work)).status,'claim_unavailable');
});
test('guarded discovery excludes earlier or unknown timestamps even with a later editable date',()=>{
 for(const created_at of [undefined,null,'','2026-12-18','2026-12-18T00:32:59.999Z','2026-12-18T00:34:00'])
  assert.equal(postIncidentProductionRequest({created_at,publish_status:{Created_At:'2026-12-20T01:00:00Z'}}),false);
 assert.equal(postIncidentProductionRequest({created_at:'2026-12-20T07:03:56.430426+00:00'}),true);
});

test('the restricted adapter filters the canonical RPC before mapping or mutations',async()=>{
 const {readFileSync}=await import('node:fs');
 const code=readFileSync(new URL('./worker-functions-03.mjs',import.meta.url),'utf8');
 const block=code.slice(code.indexOf('export async function studioHealPromotedMissingFanout('));
 assert.ok(block.indexOf('if(postIncidentOnly&&!guardedSelectedPhotoOnly)throw')>0);
 assert.match(block,/rpc\/studio_guarded_production_discovery[\s\S]*?postIncidentOnly\?rows\.filter\(postIncidentProductionRequest\):rows[\s\S]*?orderSubmittedRecoveryRequests/);
});

import {runLegacyReadiness} from './recovery-priority-admission.mjs';
test('4874 legacy readiness fences only overlapping items, no extra native or idle reads',async()=>{
 const b=bucket(), now=()=>at,opts={now,uuid:()=>'one',policy:{epoch:1,owner:'legacy'}};
 const a={id:'rec00000000000001',platform:'Facebook',window:'2h',due:new Date(at+600000).toISOString(),reasons:['ready_to_schedule_unarmed']};
 const other={...a,id:'rec00000000000002',platform:'Instagram'};
 const ready={status:'structural_scan_only',checked_at:new Date(at).toISOString(),items:[a,other]};
 const seen=[];
 const exec=async r=>{seen.push(r.items.map(x=>x.id));return {repaired:r.items.map(x=>({output_record_id:x.id}))};};
 await runLegacyReadiness({get:()=>assert.fail()},at,{...ready,items:[other]},()=>true,exec,opts);
 await runLegacyReadiness(b,at,ready,()=>true,exec,opts);
 const owner=await readPriorityOwnership(b,'past_due');
 assert.equal(owner.owner,'legacy');
 assert.deepEqual(owner.lastReceipt.native.committed,[a.id]);
 const next={owner:'agent',epoch:2};
 assert.equal((await runPriorityAdmission(b,'past_due','agent',at+60000,()=>assert.fail(),{policy:next,now:()=>at+60000})).status,'ownership_transferred');
 await runLegacyReadiness(b,at+120000,ready,()=>true,exec,{now:()=>at+120000});
 assert.deepEqual(seen,[[other.id],[a.id,other.id],[other.id]]);
});
test('4874 uncertain readiness outcome cannot be replayed',async()=>{
 let calls=0;
 const b=bucket(),ready={status:'structural_scan_only',checked_at:new Date(at).toISOString(),items:[
  {id:'rec00000000000001',platform:'Facebook',window:'2h',due:new Date(at+600000).toISOString(),reasons:['ready_to_schedule_unarmed']}]};
 for(const time of [at,at+60000])await runLegacyReadiness(b,time,ready,()=>true,async()=>{calls++;throw Error('unknown');},{now:()=>time,uuid:()=>'locked',policy:{epoch:1,owner:'legacy'}});
 assert.equal(calls,1);
});

test('4874 quiet readiness initializes once without claiming a repair or caching authority',async()=>{
 const b=bucket(),initialGet=b.get,initialPut=b.put;
 let reads=0,writes=0,calls=0;
 b.get=async k=>{reads++;return initialGet(k);};
 b.put=async(...args)=>{writes++;return initialPut(...args);};
 const ready=time=>({status:'structural_scan_only',items:[],scanned:0,checked_at:new Date(time).toISOString(),
   publication_authorized:false,output_writes:0,provider_writes:0});
 const tick=(time,receipt=ready(time),healthy=()=>true)=>runLegacyReadiness(b,time,receipt,healthy,
   async r=>{assert.equal(r,receipt);calls++;return {status:'idle'};},{now:()=>time,policy:{epoch:1,owner:'legacy'}});
 await tick(at+60000);
 await tick(at,{...ready(at),output_writes:1});
 await tick(at,ready(at-60000));
 await tick(at,ready(at),()=>false);
 assert.deepEqual([reads,writes],[0,0]);
 await tick(at);
 await tick(at+300000);
 assert.deepEqual([reads,writes,calls],[1,1,6]);
 const owner=await readPriorityOwnership(b,'past_due');
 assert.deepEqual([owner.owner,owner.epoch,owner.lastSlot,owner.inFlight,owner.lastReceipt],['legacy',1,-1,false,null]);
 const transition=await runPriorityAdmission(b,'past_due','agent',at+600000,()=>assert.fail(),
   {policy:{owner:'agent',epoch:2},now:()=>at+600000});
 assert.equal(transition.status,'ownership_transferred');
 await tick(at+900000);
 assert.equal((await readPriorityOwnership(b,'past_due')).owner,'agent');
});
test('4874 quiet readiness never overwrites a concurrent owner or blocks unrelated work',async()=>{
 let calls=0,puts=0;
 const b={get:async()=>null,put:async(k,body,opts)=>{puts++;assert.deepEqual(opts.onlyIf,{etagDoesNotMatch:'*'});return null;}};
 const ready={status:'structural_scan_only',items:[],scanned:0,checked_at:new Date(at).toISOString(),
    publication_authorized:false,output_writes:0,provider_writes:0};
 await runLegacyReadiness(b,at,ready,()=>true,()=>{calls++;},{now:()=>at,policy:{epoch:1,owner:'legacy'}});
 assert.deepEqual([puts,calls],[1,1]);
});

test('guarded agent only takes a fresh settled restricted cycle, retains exclusions and never replays',async()=>{
 const b=await seeded(),policy=PRIORITY_OWNERS[PROD],opts={guardedProduction:true};
 const legacy=async()=>({status:'adapter_returned'});
 const t=tick+540000;let calls=0;
 const agent=async scope=>{assert.deepEqual(scope,{postIncidentOnly:true});calls++;return {status:'scan_unavailable'};};
 const invoke=time=>run(b,PROD,'agent',time,agent,policy,opts);
 await restricted(b,tick,legacy);
 assert.equal((await invoke(tick+240000)).status,'draining');
 await restricted(b,tick+300000,legacy);
 assert.equal((await invoke(t+300000)).status,'draining');
 assert.equal((await run(b,PROD,'agent',t,agent,policy)).status,'draining');
 assert.equal(await preflightPriorityAdmissionDenial(b,PROD,'agent',t,{...opts,now:()=>t}),null);
 const results=await Promise.all([invoke(t),invoke(t)]);
 assert.equal(results.filter(r=>r.status==='ownership_transferred').length,1);
 assert.equal((await restricted(b,t+60000,agent)).status,'not_owner');
 assert.equal(calls,0);
 assert.equal((await invoke(t+300000)).status,'returned');
 assert.equal(calls,1);
 assert.deepEqual((await (await b.get(incidentKey)).json()).quarantine.original,evidence());
 const failed=await run(b,PROD,'agent',t+600000,async()=>{throw Error('unknown')},policy,opts);
 assert.equal(failed.status,'execution_unconfirmed');
 assert.equal((await invoke(t+900000)).status,'unsettled');
 assert.equal(calls,1);
});

import {IDEAS_CANCEL_EVENT,IDEAS_CANCEL_SLOT,IDEAS_CANCEL_STARTED,postIncidentIdeaCreatedAt,postIncidentIdeaIds} from './recovery-ideas-incident-4874.mjs';
test('#4874 exact canceled Ideas claim is archived once without replay, subsequent owner scope stays restricted',async()=>{
 const b=bucket(),key='studio/state/recovery-4874/priority-admission-v1/asset_ready_ideas.json';
 const original={schema:1,owner:'agent',epoch:2,lastSlot:IDEAS_CANCEL_SLOT,
  inFlight:{owner:'agent',epoch:2,slot:IDEAS_CANCEL_SLOT,startedAt:IDEAS_CANCEL_STARTED,token:'private'},
  lastReceipt:{owner:'agent',epoch:2,slot:29964875,at:29964875*60000+18000,outcome:'returned',native:{status:'returned',examined:0,queued:0,errors:0}}};
 await b.put(key,JSON.stringify(original),{onlyIf:{etagDoesNotMatch:'*'}});
 const time=Date.parse('2026-12-22T11:00:00Z'),policy=PRIORITY_OWNERS[IDEAS];
 let work=0;const execute=async scope=>{assert.deepEqual(scope,{postIncidentOnly:true});work++;return {status:'returned',result:{examined:0,queued:0,errors:0}}};
 const guarded=(t,fn=execute)=>run(b,IDEAS,'agent',t,fn,policy,{guardedIdeas:true});
 assert.equal((await run(b,IDEAS,'agent',time,execute,policy)).status,'unsettled');
 assert.equal(await preflightPriorityAdmissionDenial(b,IDEAS,'agent',time,{now:()=>time,guardedIdeas:true}),null);
 const outcomes=await Promise.all([guarded(time),guarded(time)]);
 assert.equal(outcomes.filter(r=>r.status==='interrupted_scope_quarantined').length,1);assert.equal(work,0);
 const saved=await (await b.get(key)).json();
 assert.equal(saved.schema,2);assert.equal(saved.quarantine.event,IDEAS_CANCEL_EVENT);assert.deepEqual(saved.quarantine.original,original);
 assert.equal(saved.owner,'agent');assert.equal(saved.epoch,2);assert.equal(saved.lastReceipt,null);
 assert.equal((await guarded(time)).status,'duplicate_or_stale_slot');
 assert.equal((await run(b,IDEAS,'agent',time+300000,execute,policy)).status,'draining');
 assert.equal((await guarded(time+300000)).status,'returned');assert.equal(work,1);
 const receipt=await readPriorityOwnership(b,IDEAS);assert.equal(receipt.quarantinedSlot,IDEAS_CANCEL_SLOT);
 assert.equal(receipt.inFlight,false);assert.equal(receipt.lastReceipt.native.status,'returned');
 assert.equal((await guarded(time+600000,async()=>{throw Error('new unknown callback');})).status,'execution_unconfirmed');
 assert.equal((await guarded(time+900000)).status,'unsettled');
 // Live shape on Dec 28: the restricted record releases and keeps its archive.
 const freed=time+600000+DEAD_CLAIM_MS;
 assert.equal(await releaseDeadPriorityClaim(b,IDEAS,freed,{now:()=>freed}),true);
 const open=await (await b.get(key)).json();
 assert.equal(open.schema,2);assert.deepEqual(open.quarantine.original,original);assert.equal(open.inFlight,null);
 assert.equal((await guarded(freed+300000)).status,'returned');assert.equal(work,2);
 for(const patch of [{startedAt:IDEAS_CANCEL_STARTED+1},{slot:IDEAS_CANCEL_SLOT+1}]){
  const bad=bucket();await bad.put(key,JSON.stringify({...original,inFlight:{...original.inFlight,...patch}}),{onlyIf:{etagDoesNotMatch:'*'}});
  const result=await run(bad,IDEAS,'agent',time,execute,policy,{guardedIdeas:true});assert.notEqual(result.status,'interrupted_scope_quarantined');}
});
test('#4874 post-cancel Ideas uses only rotating eligible cached hints and server creation cutoff',()=>{
 const time=Date.parse('2026-12-22T11:00:00Z'),profileId='rec00000000000009';
 for(const v of [null,undefined,'2026-12-21T22:40:59.999Z','2026-12-22','2027-01-01T00:00:00Z'])assert.equal(postIncidentIdeaCreatedAt(v,time),false);
 assert.equal(postIncidentIdeaCreatedAt('2026-12-21T22:41:00+00:00',time),true);
 const ids=['rec00000000000001','rec00000000000002','rec00000000000003','rec00000000000004'];
 const rows=ids.map(id=>({id,profileId}));
 const snapshot={buckets:{asset_ready_ideas:{rows}}};
 const index={records:Object.fromEntries(rows.map((r,i)=>[r.id,{...r,status:'Generated',createdAt:i===0?'2026-12-21T22:40:00Z':i===3?'2027-01-01T00:00:00Z':'2026-12-21T22:41:00Z'}]))};
 assert.deepEqual(new Set([...postIncidentIdeaIds(snapshot,index,time,time),...postIncidentIdeaIds(snapshot,index,time+300000,time+300000)]),new Set(ids.slice(1,3)));
 assert.deepEqual(postIncidentIdeaIds({buckets:{asset_ready_ideas:{rows:[]}}},index,time,time),[]);
 assert.throws(()=>postIncidentIdeaIds(snapshot,index,time,time+60000),/slot_unverified/);
});

test('4874 YouTube first readiness joins only the exactly typed shared scope; unrelated legacy repairs remain',async()=>{
 const b=bucket(),a={id:'rec00000000000001',platform:'YouTube',output_type:'YouTube Short',first_readiness_candidate:true,window:'2h',due:new Date(at+600000).toISOString(),reasons:['ready_to_schedule_unarmed']};
 const other={...a,id:'rec00000000000002',output_type:'YouTube Long'};
 const saved={...a,id:'rec00000000000003',reasons:['ready_to_schedule_unarmed','attempt_history_requires_reconciliation']};
 const old={...a,id:'rec00000000000004',output_type:undefined};
 const ready={status:'structural_scan_only',checked_at:new Date(at).toISOString(),items:[a,other,saved,old]};
 const seen=[];
 const exec=async r=>{seen.push(r.items.map(x=>x.id));return {repaired:r.items.map(x=>({output_record_id:x.id}))};};
 await runLegacyReadiness(b,at,ready,()=>true,exec,{now:()=>at,uuid:()=>'legacy',policy:{epoch:1,owner:'legacy'}});
 assert.deepEqual((await readPriorityOwnership(b,'past_due')).lastReceipt.native.committed,[a.id]);
 assert.equal((await runPriorityAdmission(b,'past_due','agent',at+60000,()=>assert.fail(),{policy:{owner:'agent',epoch:2},now:()=>at+60000})).status,'ownership_transferred');
 await runLegacyReadiness(b,at+120000,ready,()=>true,exec,{now:()=>at+120000});
 assert.deepEqual(seen,[[a.id,other.id,saved.id,old.id],[other.id,saved.id,old.id]]);
});

test('Failed source stages epoch two; original legacy remains owner until guarded fresh transfer, no transfer-tick action',async()=>{
 const b=bucket(),policy=PRIORITY_OWNERS.failed,legacy={epoch:1,owner:'legacy'},checked={status:'checked',eligible:0,examined:0,attempted:0,metadataRepaired:[]};
 assert.deepEqual(policy,{epoch:2,owner:'agent'});
 assert.equal((await run(b,'failed','agent',at,()=>assert.fail('not initialized'),policy,{guardedFailed:true})).status,'ownership_uninitialized');
 assert.equal((await run(b,'failed','legacy',at-60000,()=>checked,legacy)).status,'returned');
 assert.equal((await run(b,'failed','agent',at,()=>assert.fail('unarmed'),policy)).status,'unavailable');
 assert.equal((await run(b,'failed','legacy',at+240000,()=>checked,policy)).status,'returned');
 assert.equal((await readPriorityOwnership(b,'failed')).epoch,1);
 assert.equal((await run(b,'failed','agent',at+300000,()=>assert.fail('transfer does not execute'),policy,{guardedFailed:true})).status,'ownership_transferred');
 assert.equal((await run(b,'failed','legacy',at+540000,()=>assert.fail('legacy retired'),policy)).status,'not_owner');
 assert.equal((await run(b,'failed','agent',at+600000,()=>checked,policy,{guardedFailed:true})).status,'returned');
 assert.deepEqual((await readPriorityOwnership(b,'failed')).lastReceipt.native,{...checked,downstreamCompletionVerified:false});
});
test('Failed transfer denied when prior legacy receipt is stale, unverified or unsettled',async()=>{
 const policy=PRIORITY_OWNERS.failed,legacy={epoch:1,owner:'legacy'},checked={status:'checked',eligible:0,examined:0,attempted:0,metadataRepaired:[]};
 for(const [slot,work] of [[at-360000,()=>checked],[at-60000,()=>({status:'scope_or_health_unverified'})],[at-60000,()=>{throw Error('unknown');}]]){
  const b=bucket();await run(b,'failed','legacy',slot,work,legacy);
  assert.equal((await run(b,'failed','agent',at,()=>assert.fail('must not transfer'),policy,{guardedFailed:true})).status,'draining');
  assert.equal((await readPriorityOwnership(b,'failed')).owner,'legacy');
 }
});

test('Failed source schedule is one natural slot; competing generic route query excludes Failed and retains preventive path',()=>{
 const worker=readFileSync(new URL('./worker.js',import.meta.url),'utf8');
 const healing=readFileSync(new URL('./worker-functions-01.mjs',import.meta.url),'utf8');
 const target=readFileSync(new URL('../studio-recovery-worker/recovery-priority-target.mjs',import.meta.url),'utf8');
 assert.equal((worker.match(/runRecoveryPriorityFailedLegacy\(env,scheduledAt\)/g)||[]).length,1);
 assert.match(worker,/collectorCron === "\* \* \* \* \*" && collectorMinute % 5 === 4\) \{\s*ctx.waitUntil\(runRecoveryPriorityFailedLegacy/);
 const old=healing.split('export async function studioHealTtd0RouteBlankDraft(')[1].split('/*__STUDIO_WORKER_END:studioHealTtd0RouteBlankDraft__*/')[0];
 assert.match(old,/publish_status=neq.Failed&error_messages->>Publish_Error_Stage=in.\(TTD0_ROUTE,TTD0_ASSETS\)/);
 assert.match(old,/preventive:true/);
 assert.doesNotMatch(target,/runFailedPhotoRoute/); // target cannot invoke native callback directly
 const config=JSON.parse(readFileSync(new URL('../studio-recovery-worker/wrangler.priority-ideas-production-predue-active.jsonc',import.meta.url),'utf8'));
 assert.equal(config.vars.RECOVERY_FAILED_MODE,'shadow');
 assert.notEqual(config.vars.RECOVERY_FAILED_INTERVENTION,'true'); // deployed target config remains dormant
});

test('#4874 a dead Ideas or Past Due claim is released once after 30 minutes, then work resumes on the next tick',async()=>{
 for(const lane of [IDEAS,'past_due']){
  const b=bucket(),policy=PRIORITY_OWNERS[lane],legacy={epoch:1,owner:'legacy'};let work=0;
  await run(b,lane,'legacy',at,async()=>{},legacy);
  await run(b,lane,'agent',at+300000,async()=>{},policy);
  const t=at+600000,dead=()=>run(b,lane,'agent',t,async()=>{throw Error('killed');},policy);
  const release=time=>releaseDeadPriorityClaim(b,lane,time,{now:()=>time});
  assert.equal((await dead()).status,'execution_unconfirmed');
  assert.equal(await release(t+DEAD_CLAIM_MS-300000),false);
  assert.equal((await run(b,lane,'agent',t+DEAD_CLAIM_MS-300000,()=>work++,policy)).status,'unsettled');
  const later=t+DEAD_CLAIM_MS;
  assert.deepEqual((await Promise.all([release(later),release(later)])).sort(),[false,true]);
  assert.equal((await run(b,lane,'agent',later,()=>work++,policy)).status,'duplicate_or_stale_slot');
  assert.equal(work,0);
  assert.equal((await run(b,lane,'agent',later+300000,async()=>{work++;},policy)).status,'returned');
  assert.equal(work,1);assert.equal(await release(later+600000),false);
 }
});
test('#4874 a late owner cannot reclaim a released claim, and other lanes or stale ticks never release',async()=>{
 const b=bucket(),policy=PRIORITY_OWNERS[IDEAS];let finish;const held=new Promise(r=>finish=r);
 await run(b,IDEAS,'legacy',at,async()=>{},{epoch:1,owner:'legacy'});
 await run(b,IDEAS,'agent',at+300000,async()=>{},policy);
 const slow=run(b,IDEAS,'agent',at+600000,()=>held,policy);await new Promise(r=>setImmediate(r));
 const later=at+600000+DEAD_CLAIM_MS;
 assert.equal(await releaseDeadPriorityClaim(b,IDEAS,later-120000,{now:()=>later}),false);
 assert.equal(await releaseDeadPriorityClaim(b,PROD,later,{now:()=>later}),false);
 assert.equal(await releaseDeadPriorityClaim(b,'failed',later,{now:()=>later}),false);
 assert.equal(await releaseDeadPriorityClaim(b,IDEAS,later,{now:()=>later}),true);
 finish();assert.equal((await slow).status,'settlement_unconfirmed');
 assert.equal((await readPriorityOwnership(b,IDEAS)).inFlight,false);
});

test('all four epoch-2 agents reconcile only an exact journaled return, preserve original receipt, and never replay the callback',async()=>{
 for(const lane of [IDEAS,PROD,'past_due','failed']){
  const b=bucket(),policy=PRIORITY_OWNERS[lane],key='studio/state/recovery-4874/priority-admission-v1/'+lane+'.json';
  const initial={schema:1,epoch:2,owner:'agent',lastSlot:Math.floor(at/60000)-5,inFlight:null,lastReceipt:null};
  await b.put(key,JSON.stringify(initial),{onlyIf:{etagDoesNotMatch:'*'}});
  const realPut=b.put;let writes=0,called=0;
  b.put=async(...args)=>{writes++;if(writes===3||writes===4)throw Error('final settlement lost');return realPut(...args);};
  const opts={guardedFailed:true,guardedIdeas:true,guardedProduction:true};
  assert.equal((await run(b,lane,'agent',at,()=>{called++;return {status:'busy'};},policy,opts)).status,'settlement_unconfirmed');
  const after=await readPriorityOwnership(b,lane);
  assert.equal(after.inFlight,true);assert.equal(after.settlementRecoveryAvailable,true);
  const next=at+300000;
  assert.equal((await preflightPriorityAdmissionDenial(b,lane,'agent',next,{...opts,policy,now:()=>next})).status,'settlement_recovery_available');
  assert.equal(await releaseDeadPriorityClaim(b,lane,at+DEAD_CLAIM_MS,{now:()=>at+DEAD_CLAIM_MS}),false);
  const settled=await reconcileReturnedPrioritySettlement(b,lane,'agent',next,{...opts,policy,now:()=>next});
  assert.equal(settled.status,'settlement_reconciled');assert.equal(settled.originalSlot,Math.floor(at/60000));
  const verified=await readPriorityOwnership(b,lane);
  assert.equal(verified.inFlight,false);assert.equal(verified.lastReceipt.slot,Math.floor(at/60000));
  assert.equal(verified.lastReceipt.at,at);assert.equal(verified.lastReceipt.native.status,'busy');
  assert.equal(verified.settlementReconciledSlot,Math.floor(next/60000));assert.equal(called,1);
  assert.equal((await run(b,lane,'agent',next,()=>assert.fail('same slot replay'),policy,opts)).status,'duplicate_or_stale_slot');
  assert.equal((await run(b,lane,'agent',next+300000,()=>{called++;return {status:'busy'};},policy,opts)).status,'returned');
  assert.equal(called,2);
 }
});
test('mismatched positive receipt is not recovery authority and cannot be discarded by dead-claim code',async()=>{
 const b=bucket(),policy=PRIORITY_OWNERS[IDEAS],key='studio/state/recovery-4874/priority-admission-v1/'+IDEAS+'.json';
 const slot=Math.floor(at/60000),inFlight={token:'original',owner:'agent',epoch:2,slot,startedAt:at};
 await b.put(key,JSON.stringify({schema:1,owner:'agent',epoch:2,lastSlot:slot,inFlight,lastReceipt:null,
  pendingSettlement:{schema:1,token:'different',startedAt:at,receipt:{slot,at,outcome:'returned',owner:'agent',epoch:2,native:{status:'busy'}}}}),{onlyIf:{etagDoesNotMatch:'*'}});
 const t=at+DEAD_CLAIM_MS;
 assert.equal((await reconcileReturnedPrioritySettlement(b,IDEAS,'agent',t,{policy,now:()=>t})).status,'unsettled');
 assert.equal(await releaseDeadPriorityClaim(b,IDEAS,t,{now:()=>t}),false);
 assert.equal((await run(b,IDEAS,'agent',t,()=>assert.fail('no replay'),policy)).status,'unsettled');
});
test('direct active call reconciles a returned journal without calling native work; failed CAS cannot be treated as success',async()=>{
 const b=bucket(),policy=PRIORITY_OWNERS[PROD],key='studio/state/recovery-4874/priority-admission-v1/'+PROD+'.json';
 const slot=Math.floor(at/60000),inFlight={token:'original',owner:'agent',epoch:2,slot,startedAt:at};
 await b.put(key,JSON.stringify({schema:1,owner:'agent',epoch:2,lastSlot:slot,inFlight,lastReceipt:null,
  pendingSettlement:{schema:1,token:inFlight.token,startedAt:at,receipt:{slot,at,outcome:'returned',owner:'agent',epoch:2,native:{status:'busy'}}}}),{onlyIf:{etagDoesNotMatch:'*'}});
 const next=at+300000;
 assert.equal((await run({...b,put:async()=>null},PROD,'agent',next,()=>assert.fail('no replay'),policy)).status,'contended');
 assert.equal((await readPriorityOwnership(b,PROD)).inFlight,true);
 assert.equal((await run(b,PROD,'agent',next,()=>assert.fail('settlement only'),policy)).status,'settlement_reconciled');
 assert.equal((await readPriorityOwnership(b,PROD)).inFlight,false);
});

test('active returned journal and final settlement recover lost response without executing again',async()=>{
 for(const missingResponse of [2,3]){
  const b=bucket(),policy=PRIORITY_OWNERS[PROD],key='studio/state/recovery-4874/priority-admission-v1/'+PROD+'.json';
  await b.put(key,JSON.stringify({schema:1,owner:'agent',epoch:2,lastSlot:Math.floor(at/60000)-5,inFlight:null,lastReceipt:null}),{onlyIf:{etagDoesNotMatch:'*'}});
  const original=b.put;let writes=0,calls=0;
  b.put=async(...args)=>{const result=await original(...args);if(++writes===missingResponse)throw Error('lost successful response');return result;};
  assert.equal((await run(b,PROD,'agent',at,()=>{calls++;return {status:'busy'};},policy)).status,'returned');
  assert.equal(calls,1);assert.equal((await readPriorityOwnership(b,PROD)).inFlight,false);
  assert.equal((await readPriorityOwnership(b,PROD)).lastReceipt.native.status,'busy');
 }
});

test("scoped Ideas agent settles up to ten exact candidates, never an inflated count or a legacy expansion",()=>{
 const counters={examined:10,queued:10,errors:0};
 assert.deepEqual(nativePriorityReceipt(IDEAS,'agent',{status:'returned',result:counters}),{status:'returned',...counters});
 assert.deepEqual(nativePriorityReceipt(IDEAS,'agent',{status:'returned',result:{examined:11,queued:11,errors:0}}),{status:'unverified'});
 assert.deepEqual(nativePriorityReceipt(IDEAS,'legacy',counters),{status:'unverified'});
});
