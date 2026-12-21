import test from 'node:test';
import assert from 'node:assert/strict';
import {resumeRepairedStamp as run} from './repaired-stamp-4874.mjs';
const idle={status:'adapter_evaluated',scanned:0,examined:0,attempted:0,confirmedPromoted:0,deferred:0,scopeWithheld:0,healthDeferred:false};
const row={request_id:'recI6K8qaiHA7e6VU',profile_id:'recT2rbKX3MF7cVFU',job_id:'spj-c0c373598ab1',revision:'1838beab-56b9-4085-92b0-8313fb2473e0',created_at:'2026-12-20T08:51:11.722021+00:00',outputs:[13544,13615,13616,13617,13618,13619]};
function fixture(){
 const m=new Map();
 return {calls:[],m,healthy:()=>true,read:async()=>[row],bucket:{head:async k=>m.get(k),
 put:async(k,v,{onlyIf})=>{
 if(onlyIf.etagDoesNotMatch==='*'?m.has(k):onlyIf.etagMatches!=='1')return null;
 m.set(k,JSON.parse(v));return {etag:'1'};
 }},async resume(id){return {response:{status:202},payload:{ok:true,accepted:true,production_request_record_id:id,queued:true,job:row}}}};
}
test('one exact resume under overlap and later slots, no promotion credit',async()=>{
 const f=fixture();const send=f.resume;f.resume=id=>{f.calls.push(id);return send(id);};
 const results=await Promise.all([run(idle,f),run(idle,f)]);await run(idle,f);
 assert.deepEqual(f.calls,[row.request_id]);assert.equal(results.reduce((s,r)=>s+r.attempted,0),1);
 assert.equal(results[0].confirmedPromoted,0);assert.equal([...f.m.values()][0].state,'accepted');
});
test('lost acknowledgement cannot reopen a claim',async()=>{
 const f=fixture();f.resume=async()=>{throw Error('timeout');};
 assert.equal((await run(idle,f)).attempted,1);assert.equal((await run(idle,f)).attempted,0);
 assert.equal([...f.m.values()][0].state,'unconfirmed');
});
test('skip nonempty, unverified or health-deferred discovery',async()=>{
 const f=fixture();f.read=()=>assert.fail();
 for(const patch of [{scanned:1},{healthDeferred:true},{status:'scan_unavailable'}])await run({...idle,...patch},f);
});
test('reject incomplete, duplicate, historical, out-of-profile and changed evidence',async()=>{
 for(const patch of [{outputs:[]},{outputs:[1,2,3,4,5,5]},{created_at:'2026-12-17T12:00:00Z'},{profile_id:'other'},{job_id:'bad'}]){
 const f=fixture();f.read=async()=>[{...row,...patch}];await run(idle,f);assert.equal(f.m.size,0);}
 const f=fixture();let n=0;f.read=async()=>n++?[]:[row];await run(idle,f);assert.equal(f.m.size,0);
});
test('loss of health after reservation cannot send',async()=>{
 const f=fixture();f.healthy=()=>!f.m.size;f.resume=()=>assert.fail();assert.equal((await run(idle,f)).attempted,0);
});
test('read or receipt outage does not strand the Production owner or replay',async()=>{
 const f=fixture();
 assert.equal((await run(idle,{...f,read:async()=>{throw Error('offline');}})).status,'scan_unavailable');
 const put=f.bucket.put;
 f.bucket.put=(k,v,opts)=>{if(opts.onlyIf.etagMatches)throw Error('ack lost');return put(k,v,opts);};
 assert.equal((await run(idle,f)).attempted,1);
 assert.equal((await run(idle,f)).attempted,0);
});
