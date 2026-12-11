'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createRenderExecutionCapacity}=require('./render-execution-capacity');
function fixture(cap=2, enabled=true){
    let pressure=false;
    const g=createRenderExecutionCapacity({enabled,configuredCap:cap,
        observe:({occupied,configuredCap})=>({sample:{logicalCpu:12},recommendation:{
            occupied,available:pressure?0:Math.max(0,configuredCap-occupied),reason:pressure?'cpu_pressure':'capacity_available'}})});
    return {g,pressure:value=>pressure=value};
}
test('preparing and running jobs occupy the same finite execution budget',()=>{
    const {g}=fixture(2);
    const a=g.reserve('a',{keyed:true}),b=g.reserve('b',{keyed:true});
    assert.ok(a.ok&&b.ok);
    assert.equal(a.frameWorkers,4);
    assert.equal(g.snapshot().reserved,2);
    assert.equal(g.reserve('c',{keyed:true}).ok,false);
    a.release();
    const c=g.reserve('c',{keyed:true});assert.ok(c.ok);
    a.release();assert.equal(g.snapshot().reserved,2);
    b.release();c.release();assert.equal(g.snapshot().available,2);
});
test('pressure throttles new work without revoking existing reservations',()=>{
    const {g,pressure}=fixture(3);
    const a=g.reserve('a',{keyed:true});pressure(true);
    assert.equal(g.reserve('b',{keyed:true}).reason,'cpu_pressure');
    assert.equal(g.snapshot().reserved,1);
    pressure(false);assert.ok(g.reserve('b',{keyed:true}).ok);assert.ok(g.reserve('c',{keyed:true}).ok);
    assert.equal(g.reserve('d',{keyed:true}).ok,false);assert.equal(a.frameWorkers,3);
});
test('duplicate and stale owner cannot release another reservation',()=>{
    const {g}=fixture();
    const a=g.reserve('same',{keyed:true});
    assert.equal(g.reserve('same',{keyed:true}).reason,'duplicate_execution');
    a.release();const b=g.reserve('same',{keyed:true});a.release();
    assert.equal(g.snapshot().reserved,1);b.release();
});
test('invalid config or telemetry fails closed; disabled mode changes no admission',()=>{
    assert.equal(fixture(4).g.reserve('a',{keyed:true}).ok,false);
    const g=createRenderExecutionCapacity({enabled:true,configuredCap:2,observe:()=>null});
    assert.equal(g.reserve('a',{keyed:true}).ok,false);
    const off=fixture(1,false).g;
    assert.ok(off.reserve('a').ok&&off.reserve('b').ok);
    assert.equal(off.snapshot().reserved,0);
});

test('unkeyed operations are exclusive, including preparation and terminal receipt',()=>{
    const {g}=fixture(3);
    const a=g.reserve('a',{keyed:true});
    assert.equal(g.reserve('legacy').reason,'legacy_exclusive_execution');
    a.release();
    const legacy=g.reserve('legacy');
    assert.equal(legacy.ok,true);
    assert.equal(g.snapshot().exclusive,true);
    assert.equal(g.snapshot().available,0);
    assert.equal(g.reserve('b',{keyed:true}).reason,'legacy_exclusive_execution');
    legacy.release();
    assert.equal(g.snapshot().exclusive,false);
    const b=g.reserve('b',{keyed:true});
    const c=g.reserve('c',{keyed:true});
    assert.ok(b.ok&&c.ok);
    legacy.release();
    assert.equal(g.snapshot().reserved,2);
    b.release();c.release();
});

test('renderer first-frame media helpers use bounded decoder/filter threads only during trial',()=>{
    const {mediaThreads}=require('./first-frame-verify');
    assert.deepEqual(mediaThreads(false,true),[]);
    assert.deepEqual(mediaThreads(true,false),['-threads','1']);
    assert.deepEqual(mediaThreads(true,true),['-threads','1','-filter_threads','1']);
});
