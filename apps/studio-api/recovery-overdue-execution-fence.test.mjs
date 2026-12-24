import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withOverdueExecutionFence,INTERRUPTED_AFTER_MS,OVERDUE_RELEASE,overdueFenceEnabled,overdueAgentExecutionEnabled,overdueNativeFenceEnabled,
 readHeldOverdueCreates,releaseHeldOverdueCreates} from './recovery-overdue-execution-fence.mjs';
import {overdueCreateTurn,studioFinishPastDueGuardedCreates} from './past-due-guarded-finish.mjs';
function bucket(){
 let value=null,etag=0;
 return {async get(){if(value===null)return null;const copy=value;return {etag:String(etag),json:async()=>JSON.parse(copy)};},
 async put(key,next,{onlyIf}){if(value===null?onlyIf.etagDoesNotMatch!=='*':onlyIf.etagMatches!==String(etag))return null;
 value=next;etag++;return {etag:String(etag)};}};
}
test('legacy and agent cannot execute concurrently; settled work permits next claim',async()=>{
 const b=bucket();let release,entered;
 const started=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
 const first=withOverdueExecutionFence(b,'legacy',async()=>{entered();await hold;return 'done';},{uuid:()=> 'legacy'});
 await started;
 let calls=0;
 assert.equal((await withOverdueExecutionFence(b,'agent',async()=>{calls++;},{uuid:()=> 'agent'})).status,'busy_or_unconfirmed');
 assert.equal(calls,0);release();assert.equal((await first).status,'returned');
 assert.equal((await withOverdueExecutionFence(b,'agent',async()=>{calls++;},{uuid:()=> 'agent'})).status,'returned');
 assert.equal(calls,1);
});
test('unknown outcome retains claim indefinitely and cannot be replayed',async()=>{
 const b=bucket();
 assert.equal((await withOverdueExecutionFence(b,'agent',async()=>{throw Error('lost response');},{uuid:()=> 'first',now:()=>1})).status,'execution_unconfirmed');
 assert.equal((await withOverdueExecutionFence(b,'legacy',async()=>assert.fail('replay'),{uuid:()=> 'second',now:()=>999999999})).status,'busy_or_unconfirmed');
});

const id=n=>'rec'+String(n).padStart(14,'0');
function scoped(){
 const stores=new Map(),of=k=>stores.get(k)??stores.set(k,bucket()).get(k);
 return {stores,get:k=>of(k).get(k),put:(k,v,o)=>of(k).put(k,v,o)};
}
test('a slow lane does not starve a different lane',async()=>{
 const b=scoped();let release,entered;
 const started=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
 const slow=withOverdueExecutionFence(b,'legacy',async()=>{entered();await hold;},{scope:'ig_story_poll'});
 await started;
 assert.equal((await withOverdueExecutionFence(b,'agent',async()=>1,{scope:'create'})).status,'returned');
 release();await slow;
 assert.equal((await withOverdueExecutionFence(b,'legacy',async()=>assert.fail(),{scope:'anything'})).status,'unavailable');
});
test('an interrupted create is archived later, never replayed, and its outputs stay held until a receipt',async()=>{
 const b=scoped(),options={interruptedAfterMs:INTERRUPTED_AFTER_MS};
 await withOverdueExecutionFence(b,'agent',async({journal})=>{assert.equal(await journal([id(1),id(2)]),true);throw Error('killed');},{...options,now:()=>1});
 const never=async()=>assert.fail('replay');
 assert.equal((await withOverdueExecutionFence(b,'legacy',never,{...options,now:()=>INTERRUPTED_AFTER_MS})).status,'busy_or_unconfirmed');
 assert.deepEqual(await withOverdueExecutionFence(b,'legacy',never,{...options,now:()=>INTERRUPTED_AFTER_MS+1}),{status:'interrupted_archived',held:[id(1),id(2)]});
 let seen;
 assert.equal((await withOverdueExecutionFence(b,'legacy',async({held})=>{seen=held;},options)).status,'returned');
 assert.deepEqual(seen,[id(1),id(2)]);
 assert.deepEqual(await readHeldOverdueCreates(b),[id(1),id(2)],'holds survive later settled claims');
 assert.equal(await releaseHeldOverdueCreates(b,[id(9)]),false);
 assert.equal(await releaseHeldOverdueCreates(b,[id(1)]),true);
 assert.deepEqual(await readHeldOverdueCreates(b),[id(2)]);
});
test('a lost journal write or unreadable state fails closed',async()=>{
 const b=scoped();
 const r=await withOverdueExecutionFence(b,'legacy',async({journal})=>{assert.equal(await journal(['bad']),false);assert.equal(await journal([id(1),id(1)]),false);return 'none';});
 assert.equal(r.result,'none');
 assert.equal(await readHeldOverdueCreates({get:async()=>{throw Error();}}),null);
 const bad={get:async()=>({etag:'1',json:async()=>({schema:1,inFlight:null,held:['x']})}),put:async()=>assert.fail('overwrite')};
 assert.equal((await withOverdueExecutionFence(bad,'legacy',async()=>assert.fail())).status,'busy_or_unconfirmed');
});
test('agent and legacy create cohorts are disjoint, rotate and never strand legacy work',()=>{
 const rows=Array.from({length:35},(_,i)=>({id:id(i),dueAt:1000+i})),at=m=>m*60000;
 const seen=new Set();
 for(let m=0;m<6;m++){
  const turn=overdueCreateTurn({rows},at(m));
  if(m%2===0){assert.equal(turn.actor,'legacy');assert.equal(turn.excludeRecordIds.length,35);assert.equal(turn.exactRecordIds,undefined);}
  else{assert.equal(turn.actor,'agent');assert.ok(turn.exactRecordIds.length<=16);turn.exactRecordIds.forEach(x=>seen.add(x));}
 }
 assert.equal(seen.size,35);
 assert.deepEqual(overdueCreateTurn(null,at(1)),{actor:'legacy'});
});
test('reviewed release state, explicit kill switches and the native lanes staying off',()=>{
 assert.deepEqual(OVERDUE_RELEASE,{sharedFence:true,agentExecution:true,nativeFence:false});
 assert.equal(overdueFenceEnabled({}),true);assert.equal(overdueAgentExecutionEnabled({}),true);assert.equal(overdueNativeFenceEnabled({}),false);
 assert.equal(overdueFenceEnabled({STUDIO_OVERDUE_SHARED_FENCE:'false'}),false);
 assert.equal(overdueAgentExecutionEnabled({STUDIO_OVERDUE_SHARED_FENCE:'false'}),false,'agent needs the shared fence');
 assert.equal(overdueAgentExecutionEnabled({STUDIO_OVERDUE_AGENT_EXECUTION:'false'}),false);
});
test('turns alternate by last use, so long runs cannot starve ordinary publishing',()=>{
 const rows=[{id:id(1),dueAt:1}];
 for(const minute of [1,2,3,4]){
  assert.equal(overdueCreateTurn({rows},minute*60000,'agent').actor,'legacy');
  assert.equal(overdueCreateTurn({rows},minute*60000,'legacy').actor,'agent');
 }
});
test('a read failure before any journaled create releases the lane; after it, the claim is kept',async()=>{
 const b=scoped(),options={interruptedAfterMs:INTERRUPTED_AFTER_MS,journaled:true};
 const failed=await withOverdueExecutionFence(b,'legacy',async()=>{throw Error('read');},options);
 assert.deepEqual(failed,{status:'returned',result:{status:'failed_before_execution'}});
 assert.equal((await withOverdueExecutionFence(b,'legacy',async({journal})=>{await journal([id(1)]);throw Error('lost');},options)).status,'execution_unconfirmed');
 assert.equal((await withOverdueExecutionFence(b,'legacy',async()=>assert.fail('replay'),options)).status,'busy_or_unconfirmed');
});
test('the live create entry point journals under the fence and alternates cohorts',async()=>{
 const original=globalThis.fetch,b=scoped(),now=Date.now(),reads=[];
 const env={STUDIO_WRITE_SOURCE:'supabase',SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-key',STUDIO_MEDIA:b};
 try{
  globalThis.fetch=async url=>{reads.push(String(url));return new Response('[]',{status:200,headers:{'content-type':'application/json'}});};
  assert.equal((await studioFinishPastDueGuardedCreates(env,{nowMs:now,pulses:{}})).actor,'legacy','no handoff: legacy covers everything');
  assert.ok(!reads.some(u=>/not\.in|airtable_record_id=in/.test(decodeURIComponent(u))));
  globalThis.fetch=async()=>{throw Error('database down');};
  await assert.rejects(studioFinishPastDueGuardedCreates(env,{nowMs:now,pulses:{}}));
  const state=await (await b.get('studio/state/recovery-4874/overdue-execution-v1.json')).json();
  assert.equal(state.inFlight,null,'an ordinary read error does not stall publishing');
 }finally{globalThis.fetch=original;}
});
test('receipt verification runs after the priority claim, off the agent RPC path',()=>{
 const source=readFileSync(new URL('./recovery-priority-adapters.mjs',import.meta.url),'utf8');
 const run=source.slice(source.indexOf('export async function runRecoveryPreDue'),source.indexOf('export async function runRecoveryPriorityFailedLegacy'));
 assert.ok(run.indexOf('await after(historical)')>run.indexOf('await repairPreDue('));
 assert.match(run,/if\(defer\)defer\(work\)/);
 assert.doesNotMatch(run,/studioFinishPastDueGuardedCreates/);
 assert.match(readFileSync(new URL('./recovery-priority-source.mjs',import.meta.url),'utf8'),/runPreDue[^\n]+defer:work=>this\.ctx\.waitUntil\(work\)/);
});
