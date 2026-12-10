'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {cpuBusy, estimateCapacity, createResourceMonitor} = require('./render-capacity-observer');
const G = 1024 ** 3;
const sample = {sampledAt: 100, logicalCpu: 12, cpuBusy: .2, freeMemory: 24*G, freeDisk: 200*G};
const opts = {now: 100, configuredCap: 3};
test('two or three slots are only recommendations, including accepted preparing work', () => {
    assert.equal(estimateCapacity(sample, {...opts, configuredCap:2, occupied:1}).available,1);
    assert.equal(estimateCapacity(sample, {...opts, occupied:1}).available,2);
    assert.equal(estimateCapacity(sample, {...opts, occupied:3}).available,0);
    assert.equal(estimateCapacity(sample, {...opts, configuredCap:1}).available,1);
});
test('pressure and fences never recommend another job or revoke active work', () => {
    for (const [patch,reason] of [[{cpuBusy:.9},'cpu_pressure'],[{freeMemory:3*G},'memory_pressure'],[{freeDisk:19*G},'disk_pressure']]) {
        const r=estimateCapacity({...sample,...patch},{...opts,occupied:1});
        assert.equal(r.available,0); assert.equal(r.reason,reason); assert.equal(r.effectiveCap,1);
    }
    assert.equal(estimateCapacity(sample,{...opts,fenced:true}).available,0);
    assert.equal(estimateCapacity(sample,{...opts,now:20000}).available,0);
    assert.equal(estimateCapacity(null,opts).available,0);
    assert.equal(estimateCapacity({...sample,cpuBusy:null},opts).available,0);
    assert.equal(estimateCapacity(sample,{...opts,occupied:-1}).available,0);
});
test('CPU uses deltas and rejects missing or invalid intervals',()=>{
    assert.equal(cpuBusy(null,{total:10,idle:5}),null);
    assert.equal(cpuBusy({total:10,idle:5},{total:20,idle:13}),.19999999999999996);
    assert.equal(cpuBusy({total:20,idle:13},{total:10,idle:5}),null);
});
test('host sampler is bounded, private and clears stale measurements after errors',async()=>{
    let ticks=10, clock=0, fail=false;
    const host={cpus:()=>[{times:{user:ticks,idle:ticks*4}}],availableParallelism:()=>8,totalmem:()=>32*G,freemem:()=>24*G};
    const observer=createResourceMonitor('.', {host,now:()=>clock,statfs:async()=>{if(fail)throw Error('disk');return {bavail:200,blocks:400,bsize:G}}});
    await observer.sample(); assert.equal(observer.snapshot(opts).recommendation.available,0);
    ticks=20; clock=100; await observer.sample();
    assert.equal(observer.snapshot({configuredCap:3,occupied:1}).recommendation.available,2);
    for(let i=0;i<105;i++)observer.terminal('completed',100+i);
    assert.equal(observer.snapshot(opts).processLifetime.completed,105);
    assert.equal(observer.snapshot(opts).processLifetime.recent.length,100);
    fail=true; await observer.sample(); assert.equal(observer.snapshot(opts).sample,null);
});

test('a second reservation cannot spend memory or disk already reserved since the sample',()=>{
    assert.equal(estimateCapacity({...sample,freeMemory:6*G},{...opts,occupied:0}).available,1);
    assert.equal(estimateCapacity({...sample,freeMemory:6*G},{...opts,occupied:1}).available,0);
    assert.equal(estimateCapacity({...sample,freeDisk:25*G},{...opts,occupied:1}).available,0);
});

test('memory failure halts fresh admissions for ten minutes without revoking existing work',async()=>{
 let ticks=10,clock=0;
 const host={cpus:()=>[{times:{user:ticks,idle:ticks*4}}],availableParallelism:()=>8,totalmem:()=>32*G,freemem:()=>24*G};
 const observer=createResourceMonitor('.',{host,now:()=>clock,statfs:async()=>({bavail:200,blocks:400,bsize:G})});
 await observer.sample();ticks=20;clock=100;await observer.sample();
 observer.memoryFailure();
 assert.equal(observer.snapshot({configuredCap:2,occupied:1}).recommendation.reason,'memory_failure_cooldown');
 assert.equal(observer.snapshot({configuredCap:2,occupied:1}).recommendation.available,0);
 assert.equal(observer.snapshot({configuredCap:2,occupied:1}).recommendation.effectiveCap,1);
 assert.equal(observer.memoryStatus().failures,1);
 clock+=600001;ticks=30;await observer.sample();
 assert.equal(observer.memoryStatus().cooldownActive,false);
 assert.equal(observer.snapshot({configuredCap:2,occupied:0}).recommendation.available,2);
});

test('adaptive cap three degrades to two, one and zero without changing resource floors',()=>{
 for(const [ram,n] of [[10,3],[8,2],[6,1],[5,0]]) assert.equal(estimateCapacity({...sample,freeMemory:ram*G},{...opts,occupied:0}).available,n);
 assert.equal(estimateCapacity({...sample,logicalCpu:4},{...opts,occupied:0}).available,2);
 assert.equal(estimateCapacity({...sample,freeDisk:30*G},{...opts,occupied:0}).available,2);
 assert.equal(estimateCapacity({...sample,cpuBusy:.8},{...opts,occupied:0}).available,0);
});
