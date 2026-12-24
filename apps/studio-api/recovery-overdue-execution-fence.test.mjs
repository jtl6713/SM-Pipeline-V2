import test from 'node:test';
import assert from 'node:assert/strict';
import {withOverdueExecutionFence} from './recovery-overdue-execution-fence.mjs';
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
