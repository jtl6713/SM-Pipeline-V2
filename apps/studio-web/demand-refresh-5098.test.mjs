import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const helper=fs.readFileSync(new URL("./assets/demand-refresh-5098.js",import.meta.url),"utf8");
const footer=fs.readFileSync(new URL("./assets/ai-api-footer.js",import.meta.url),"utf8");
const handoff=fs.readFileSync(new URL("./assets/autonomous-handoff-health-1201.js",import.meta.url),"utf8");
test("demand controller denies passive triggers, coalesces, rejects obsolete scope, reloads same scope",async()=>{
  const window={};vm.runInNewContext(helper,{window});
  const controller=window.StudioDemandRefresh.create();
  let reads=0;const pending=[], accepted=[], rejected=[];
  const read=()=>{reads++;return new Promise((resolve,reject)=>pending.push({resolve,reject}));};
  const run=(key,reason)=>controller.run(key,reason,read,v=>accepted.push(v),e=>rejected.push(e.message));
  for(const reason of ["idle","focus","visibility","rerender"])await run("a",reason);
  assert.equal(reads,0);
  const a=run("a","entry");assert.equal(a,run("a","manual"));assert.equal(reads,1);
  const b=run("b","scope");assert.equal(reads,2);
  pending[0].resolve("old");pending[1].resolve("current");await Promise.all([a,b]);
  assert.deepEqual(accepted,["current"]);
  const c=run("b","entry");assert.equal(reads,3);
  pending[2].reject(new Error("unavailable"));await c;
  assert.deepEqual(rejected,["unavailable"]);
  const d=run("b","manual");pending[3].resolve("new");await d;
  assert.deepEqual(accepted,["current","new"]);
  assert.equal(window.StudioDemandRefresh.age(1000,241000),"Checked 4 min ago");
});
function harness(source,kind){
  const events={},timers=[],calls=[],buttons={},nodes={};
  const node=id=>nodes[id]??=( {textContent:"",innerHTML:"",hidden:false,value:"a",classList:{contains:()=>true,toggle(){}},addEventListener:(event,fn)=>buttons[id]=fn} );
  const document={readyState:"loading",getElementById:node,addEventListener:(type,fn)=>events[type]=fn};
  const window={location:{origin:"https://example.test"},setInterval:fn=>timers.push(fn)};
  const fetch=(url,opts)=>{calls.push({url,opts});return Promise.resolve({ok:true,json:async()=>kind==="footer"?{preferred_provider:"Azure",settings_cached:false,runner_connected:true}:{ok:true,profile_id:node("studioProfileSelect").value,handoff:{state:"clear"}}});};
  vm.runInNewContext(helper+"\n"+source,{window,document,fetch,sessionStorage:{getItem:()=>null,setItem(){}},AbortSignal,setInterval:fn=>timers.push(fn)});
  return {node,events,timers,calls,buttons,window,document};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test("footer: one initial GET, zero additional GETs over ten idle minutes visible or hidden, explicit Refresh only",async()=>{
  const h=harness(footer,"footer");await h.events.DOMContentLoaded();
  assert.equal(h.calls.length,1);
  for(const hidden of [false,true]){h.document.hidden=hidden;for(let i=0;i<10;i++)for(const tick of h.timers)tick();}
  assert.equal(h.calls.length,1);assert.equal(h.events.focus,undefined);assert.equal(h.events.visibilitychange,undefined);
  await h.buttons.aiApiRefresh();assert.equal(h.calls.length,2);
  assert.equal(h.calls[1].opts.cache,"no-store");
});
test("Ideas handoff: entry, re-entry, scope and manual each load once; idle/focus do not",async()=>{
  const h=harness(handoff,"handoff");h.events.DOMContentLoaded();await flush();
  assert.equal(h.calls.length,1);
  for(const hidden of [false,true]){h.document.hidden=hidden;for(let i=0;i<10;i++)for(const tick of h.timers)tick();}
  assert.equal(h.calls.length,1);
  assert.equal(h.events.focus,undefined);assert.equal(h.events.visibilitychange,undefined);
  h.document.hidden=false;await h.window.studioRefreshAutonomousHandoff("entry");
  h.node("studioProfileSelect").value="b";await h.window.studioRefreshAutonomousHandoff("scope");
  await h.window.studioRefreshAutonomousHandoff("manual");
  assert.equal(h.calls.length,4);assert.match(h.calls[2].url,/handoff_profile_id=b/);
  assert.match(h.node("ideasHandoffFreshness").textContent,/currentness not certified/);
});
