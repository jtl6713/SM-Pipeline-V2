'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createKeyedTerminalLifecycle}=require('./keyed-terminal-lifecycle');
const job={jobId:'job-a',status:'completed',completedAt:'fixture',privateTemp:{owner:'private'}};
test('terminal status is hidden until durable write resolves',async()=>{
 let finish;
 const journal={record:()=>new Promise(resolve=>{finish=resolve})};
 const jobs=new Map([[job.jobId,job]]);
 const lifecycle=createKeyedTerminalLifecycle(journal,jobs,3333);
 lifecycle.begin(job.jobId,'claim');
 assert.equal(lifecycle.publicStatus(job),'preparing');
 assert.equal(lifecycle.publicJob(job).completedAt,undefined);
 assert.equal(lifecycle.publicJob(job).privateTemp,undefined);
 const settling=lifecycle.settle(job);
 assert.equal(lifecycle.isPending(job.jobId),true);
 finish();
 assert.equal(await settling,true);
 assert.equal(lifecycle.publicStatus(job),'completed');
 assert.equal(await lifecycle.settle(job),false);
});
test('failed journal write leaves terminal status fenced',async()=>{
 const lifecycle=createKeyedTerminalLifecycle({record:async()=>{throw Error('disk failure')}},new Map(),3333);
 lifecycle.begin(job.jobId,'claim');
 await assert.rejects(lifecycle.settle(job),/disk failure/);
 assert.equal(lifecycle.isPending(job.jobId),true);
 assert.equal(lifecycle.publicStatus(job),'preparing');
 assert.equal(lifecycle.publicJob({...job,status:'failed',error:'internal'}).error,undefined);
});
test('restore caches only verified exact outcome and never creates unknown job',async()=>{
 const jobs=new Map();
 const journal={restore:async id=>id===job.jobId?{...job,filename:'render.mp4'}:null};
 const lifecycle=createKeyedTerminalLifecycle(journal,jobs,4000);
 assert.equal(await lifecycle.restore('unknown'),null);
 assert.equal(jobs.size,0);
 const recovered=await lifecycle.restore(job.jobId);
 assert.equal(recovered.renderUrl,'http://127.0.0.1:4000/out/render.mp4');
 assert.equal(await lifecycle.restore(job.jobId),recovered);
 assert.equal(jobs.size,1);
});
test('legacy status unchanged and failed restore never caches',async()=>{
 const jobs=new Map();
 const lifecycle=createKeyedTerminalLifecycle({restore:async()=>{throw Error('bad receipt')}},jobs,3333);
 assert.equal(lifecycle.publicStatus(job),'completed');
 assert.equal(await lifecycle.settle(job),false);
 await assert.rejects(lifecycle.restore('unknown'),/bad receipt/);
 assert.equal(jobs.size,0);
});
