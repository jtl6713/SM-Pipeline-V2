import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const helper=readFileSync(new URL("./assets/demand-refresh-5098.js",import.meta.url),"utf8");
const code=readFileSync(new URL("./assets/autonomous-handoff-health-1201.js",import.meta.url),"utf8");
function harness(){
 const events={},pending=[];
 const classes=new Set(["error-text"]);
 const target={hidden:true,textContent:"",classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)}};
 const select={id:"studioProfileSelect",value:"rec00000000000001"};
 const document={readyState:"loading",getElementById:id=>({"ideasHandoffHealth":target,"page-ideas":{classList:{contains:()=>true}},"studioProfileSelect":select})[id],addEventListener:(name,fn)=>events[name]=fn};
 const window={location:{origin:"https://example.test"}};
 runInNewContext(helper+"\n"+code,{window,document,AbortSignal,setTimeout:fn=>fn(),setInterval:()=>{},fetch:url=>new Promise(resolve=>pending.push({url,resolve}))});
 return {window,events,pending,target,select,classes};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const reply=(p,profile,state)=>p.resolve({ok:true,json:async()=>({ok:true,profile_id:profile,handoff:state})});
test("scope requests to selected profile and discard stale profile response",async()=>{
 const h=harness();h.events.DOMContentLoaded();
 const old=h.select.value;assert.match(h.pending[0].url,/handoff_profile_id=rec00000000000001/);
 h.select.value="rec00000000000002";h.window.studioRefreshAutonomousHandoff("scope");
 reply(h.pending[1],h.select.value,{state:"clear"});await flush();
 reply(h.pending[0],old,{state:"unresolved",unresolved:4});await flush();
 assert.equal(h.target.hidden,true);
});
test("scheduling waits and unavailable telemetry are neutral, actual unresolved failure visible",()=>{
 const {window:w}=harness();const message=w.studioScopedAutonomousHandoffMessage;
 assert.equal(message({state:"clear"}).message,"");
 assert.match(message({state:"unresolved",unresolved:1,schedule_blocked:1}).message,/awaiting scheduling reconciliation/);
 assert.equal(message({state:"unresolved",unresolved:1,schedule_blocked:1}).error,false);
 assert.equal(message({state:"unresolved",unresolved:2,schedule_blocked:1}).error,true);
 assert.match(message(null).message,/could not be verified/);
});
