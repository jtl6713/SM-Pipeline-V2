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

test("age uses server observation time, preserves last successful time after failure, resets for new scope; tick makes no reads",()=>{
  let now=180001, tick, reads=0;
  const attrs={}; const node={textContent:"",setAttribute(k,v){attrs[k]=v;}};
  class Clock extends Date {static now(){return now;}}
  const window={setInterval(fn){tick=fn;return 1;}};
  vm.runInNewContext(helper,{window,Date:Clock,document:{getElementById:()=>node},fetch(){reads++;}});
  const {note}=window.StudioDemandRefresh;
  note("age","a","verified",60001);
  assert.match(node.textContent,/Data refreshed at .* · Updated 2 min ago/);
  now+=60000;tick();assert.match(node.textContent,/Data refreshed at .* · Updated 3 min ago/);
  note("age","a","failed");assert.match(node.textContent,/Refresh failed.*Updated 3 min ago/);
  note("age","b","loading");assert.match(node.textContent,/Refreshing data.*Never checked/); assert.equal(attrs["data-demand-status"],"loading");
  note("age","a","verified",60001);assert.equal(attrs["data-demand-status"],"loading");
  note("age","b","checked");assert.match(node.textContent,/currentness not certified/);
  const first=node.textContent;now+=2000;note("age","b","loading");note("age","b","checked");assert.notEqual(node.textContent,first);
  for(let i=0;i<10;i++){now+=60000;tick();}
  assert.equal(reads,0);assert.match(node.textContent,/Data checked at .*currentness not certified/);
});

test("legacy Home, Production, Pipeline, Operations intake/queue/desk passive schedulers do not arm acquisition",()=>{
  const app=fs.readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
  const names=["stopDashboardPoll","scheduleDashboardPoll","ensureDashboardPoll","stopProductionPoll","scheduleProductionPoll","stopPipelinePoll","schedulePipelinePoll","stopIntakeFormRefresh","startIntakeFormRefresh","stopOperationsQualityPoll","startOperationsQualityPoll","stopOperationsQueuePoll","startOperationsQueuePoll"];
  const chunks=names.map(name=>{
    const start=app.indexOf("  function "+name+"(");
    assert.notEqual(start,-1,name);
    const end=app.indexOf("\n  }",start);
    const line=app.slice(start,app.indexOf("\n",start));
    return line.endsWith("}")?line:app.slice(start,end+4);
  });
  let timers=0, calls=0;
  const ctx={document:{hidden:false},homePageActive:()=>true,$:()=>null,productionPageActive:()=>true,pipelinePageActive:()=>true,
    dashboardPollTimer:null,productionPollTimer:null,pipelinePollTimer:null,pipelineCountdownTimer:null,pipelineNextRefreshAt:0,intakeFormRefreshTimer:null,operationsQualityPollTimer:null,operationsQueueTimer:0,
    setTimeout(){timers++;},setInterval(){timers++;},clearTimeout(){},clearInterval(){},api(){calls++;}};
  vm.createContext(ctx);
  vm.runInContext(chunks.join("\n"),ctx);
  for(const hidden of [false,true]){
    ctx.document.hidden=hidden;
    for(let i=0;i<60;i++)for(const name of names.filter(n=>/^(schedule|start|ensure)/.test(n)))ctx[name]();
  }
  assert.equal(timers,0);assert.equal(calls,0);
});

test("conditional lanes do not poll oversized inventory or the full classification page when idle",()=>{
 const app=fs.readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
 const compression=app.slice(app.indexOf("function renderOperationsOversized("),app.indexOf("function renderOperationsOversized(")+2200);
 assert.match(compression,/syncCompressionPoll\(activeJobs.length > 0\)/);
 assert.doesNotMatch(compression,/syncCompressionPoll\([^)]*operationsOversizedCache/);
 const poll=app.slice(app.indexOf("async function pollLibraryClassification("),app.indexOf("function markLibraryCardsClassifying("));
 assert.match(poll,/watchIds.length \? watchIds : libraryVisibleClassifyingIds\(\)/);
 assert.match(poll,/if \(!watched.length\) return/);
 assert.match(poll,/fetchLibraryClassificationRecords\(watched\)/);
 assert.doesNotMatch(poll,/await api\(/);
});

test("storyboard boot is gated to accepted Ideas navigation; manual generation has a single exact status owner",()=>{
 const app=fs.readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
 const story=fs.readFileSync(new URL("./assets/story-first-workspace.js",import.meta.url),"utf8");
 const config=fs.readFileSync(new URL("./assets/config-0621.js",import.meta.url),"utf8");
 assert.doesNotMatch(story,/setInterval\(switchProfile/);
 assert.match(story,/window.StudioEnterStoryFirst = \(\) => \{\s*if \(!document.getElementById\("page-ideas"\)\?\.classList.contains\("active"\)\) return;/);
 assert.match(story,/generation !== storyScopeGeneration \|\| profileId\(\) !== id/);
 assert.match(app,/window.StudioStoryFirstProfileChanged\?\.\(\)/);
 assert.match(app,/window.StudioEnterStoryFirst\?\.\(\)/);
 assert.doesNotMatch(config,/\/api\/ideas\/generate|pollBatch\(/);
 assert.match(app,/async function pollIdeaGenerationBatch\(/);
});

test("Home quick cache completion acknowledges without false loading or currentness; new demand resets acknowledgement",()=>{
 const attrs={};const node={textContent:"",setAttribute(k,v){attrs[k]=v;},removeAttribute(k){delete attrs[k];}};
 let now=100000;
 class Clock extends Date{static now(){return now;}}
 const window={setInterval(){return 1;}};
 vm.runInNewContext(helper,{window,Date:Clock,document:{getElementById:()=>node}});
 const {note}=window.StudioDemandRefresh;
 for(const id of ["allProfilesRefreshFeedback","homeChartRefreshStatus"]){
  note(id,"all","loading");assert.equal(attrs["data-demand-status"],"loading");
  assert.equal(attrs["data-home-refresh-ack"],undefined);
  now+=10;note(id,"all","cached",50000);
  assert.equal(attrs["data-demand-status"],"cached");
  assert.match(attrs["data-home-refresh-ack"],/odd|even/);
  assert.match(node.textContent,/Saved dashboard checked.*freshness not verified.*Snapshot as of/);
  assert.doesNotMatch(node.textContent,/Refreshing data|Data refreshed/);
  note(id,"all","loading");assert.equal(attrs["data-home-refresh-ack"],undefined);
  now+=10;note(id,"all","pending",50000);
  assert.match(node.textContent,/Dashboard refresh pending/);
 }
});
