'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {summarizeHealth,createSnapshot}=require('./render-capacity-status-4403.cjs');
test('invalid capacity is unknown, preparing is independent, no identities exposed',()=>{
 const h={ok:true,remotionActiveRenders:0,remotionPreparingJobs:1,
  remotionExecutionCapacity:{version:1,enabled:true,configured:3,reserved:1,available:3},
  remotionJobs:[{jobId:'private-job',status:'completed',createdAt:'2026-12-09T20:00:00Z',updatedAt:'2026-12-09T20:01:00Z'}]};
 const r=summarizeHealth(h,Date.parse('2026-12-09T20:30:00Z'));
 assert.equal(r.capacity,null);assert.equal(r.preparing,1);assert.equal(r.completedObservedLastHour,1);
 assert.equal(r.medianCreatedToUpdatedSeconds,60);assert.ok(!JSON.stringify(r).includes('private-job'));
 assert.equal(summarizeHealth({...h,ok:false}).status,'unavailable');
});
test('pressure and admission fence do not look idle',()=>{
 const c={version:1,enabled:true,configured:3,reserved:1,available:0,reason:'memory_pressure'};
 assert.equal(summarizeHealth({ok:true,remotionExecutionCapacity:c}).capacity.reason,'memory_pressure');
 assert.equal(summarizeHealth({ok:true,remotionExecutionCapacity:{...c,available:2},admissionFence:{admissionClosed:true}}).capacity.available,0);
 assert.equal(summarizeHealth({ok:true,remotionMaxConcurrent:1}).capacity.available,null);
});
test('bounded host sampling coalesces concurrent reads and reports missing disk',async()=>{
 let t=100,cpu=10,reads=0;
 const host={cpus:()=>[{times:{idle:cpu,user:cpu}}],totalmem:()=>100,freemem:()=>25};
 const get=createSnapshot({host,now:()=>t,statfs:async()=>{throw Error('unavailable')},readHealth:async()=>{reads++;return {ok:true,remotionMaxConcurrent:1}}});
 const [a,b]=await Promise.all([get('/host'),get('/host')]);
 assert.equal(reads,1);assert.deepEqual(a,b);assert.equal(a.cpuPercent,null);assert.equal(a.freeDiskBytes,null);
 t+=6000;cpu+=10;const c=await get('/host');assert.equal(c.cpuPercent,50);assert.equal(reads,2);
});

test('exclusive legacy renderer throttle is distinguishable from resource pressure',()=>{
 const h={ok:true,remotionExecutionCapacity:{version:1,enabled:true,configured:3,reserved:1,available:0,exclusive:true,reason:'legacy_exclusive_execution'}};
 assert.equal(summarizeHealth(h).capacity.reason,'legacy_exclusive_execution');
 assert.equal(summarizeHealth(h).capacity.available,0);
});
