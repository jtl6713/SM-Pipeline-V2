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
    const a=g.reserve('a'),b=g.reserve('b');
    assert.ok(a.ok&&b.ok);
    assert.equal(a.frameWorkers,4);
    assert.equal(g.snapshot().reserved,2);
    assert.equal(g.reserve('c').ok,false);
    a.release();
    const c=g.reserve('c');assert.ok(c.ok);
    a.release();assert.equal(g.snapshot().reserved,2);
    b.release();c.release();assert.equal(g.snapshot().available,2);
});
test('pressure throttles new work without revoking existing reservations',()=>{
    const {g,pressure}=fixture(3);
    const a=g.reserve('a');pressure(true);
    assert.equal(g.reserve('b').reason,'cpu_pressure');
    assert.equal(g.snapshot().reserved,1);
    pressure(false);assert.ok(g.reserve('b').ok);assert.ok(g.reserve('c').ok);
    assert.equal(g.reserve('d').ok,false);assert.equal(a.frameWorkers,3);
});
test('duplicate and stale owner cannot release another reservation',()=>{
    const {g}=fixture();
    const a=g.reserve('same');
    assert.equal(g.reserve('same').reason,'duplicate_execution');
    a.release();const b=g.reserve('same');a.release();
    assert.equal(g.snapshot().reserved,1);b.release();
});
test('invalid config or telemetry fails closed; disabled mode changes no admission',()=>{
    assert.equal(fixture(4).g.reserve('a').ok,false);
    const g=createRenderExecutionCapacity({enabled:true,configuredCap:2,observe:()=>null});
    assert.equal(g.reserve('a').ok,false);
    const off=fixture(1,false).g;
    assert.ok(off.reserve('a').ok&&off.reserve('b').ok);
    assert.equal(off.snapshot().reserved,0);
});
