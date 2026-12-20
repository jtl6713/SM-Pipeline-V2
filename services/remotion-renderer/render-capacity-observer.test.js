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

test('the first render has no RAM floor, additional slots require 8 and 10 GiB',()=>{
    for (const [freeMemory,limit] of [[0,1],[3*G,1],[6*G-1,1],[8*G-1,1],[8*G,2],[10*G-1,2],[10*G,3]]) {
        for (const occupied of [0,1,2,3]) {
            const r=estimateCapacity({...sample,freeMemory},{...opts,occupied});
            assert.equal(r.available,Math.max(0,limit-occupied));
            assert.equal(r.effectiveCap,Math.max(limit,occupied));
        }
    }
    const low={...sample,freeMemory:0};
    for (const patch of [{configuredCap:0},{fenced:true},{now:20000}])
        assert.equal(estimateCapacity(low,{...opts,...patch}).available,0);
    for (const patch of [{cpuBusy:.8},{freeDisk:24*G},{freeMemory:null},{freeMemory:-1}])
        assert.equal(estimateCapacity({...low,...patch},opts).available,0);
});

test('one reservation below 6 GiB blocks a second until release or sufficient memory',()=>{
    const {createRenderExecutionCapacity}=require('./render-execution-capacity');
    const host={...sample,freeMemory:3*G};
    const pool=createRenderExecutionCapacity({enabled:true,configuredCap:3,
        observe:settings=>({sample:host,recommendation:estimateCapacity(host,{...opts,...settings})})});
    const first=pool.reserve('first',{keyed:true});
    assert.equal(first.ok,true);
    assert.equal(pool.reserve('second',{keyed:true}).reason,'memory_pressure');
    host.freeMemory=8*G;
    const second=pool.reserve('second',{keyed:true});
    assert.equal(second.ok,true);
    assert.equal(pool.reserve('third',{keyed:true}).ok,false);
    host.freeMemory=10*G;
    const third=pool.reserve('third',{keyed:true});
    assert.equal(third.ok,true);
    host.freeMemory=0;
    assert.equal(pool.snapshot().reserved,3);
    first.release();second.release();third.release();
    assert.equal(pool.snapshot().available,1);
});
