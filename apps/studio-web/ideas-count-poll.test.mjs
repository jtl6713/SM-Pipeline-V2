import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const source=app.slice(app.indexOf("  let ideasLoadFlight ="),app.indexOf("  function productionPageActive()"));
function harness({hidden=false, menu=false, active=null,drawerOpen=true}={}){
 const calls=[],renders=[],timers=[],notes=[];
 const list={innerHTML:"last verified",body:{scrollTop:40},hasAttribute(){return !!this.inert;},setAttribute(){this.inert=true;},removeAttribute(){this.inert=false;},querySelector(sel){if(sel==="table")return {};if(sel===".idea-window-body")return this.body;if(sel===".idea-more-actions[open]"&&menu)return {};return null;},contains:()=>false};
 const ctx={activeIdea:active,selectedProfileId:"nyc",ideasCache:[],candidateMediaBusy:false,ideaRowWatchInFlight:new Set(),ideaRowDeletesInFlight:new Set(),ideaModeInFlight:new Set(),selectedVoInFlight:new Set(),prepareReviewInFlight:new Set(),existingIdeaModeChoiceAvailable:false,ordinaryEditorGuardActive:false,
  document:{hidden,body:{},activeElement:null},window:{},Date,
  $(id){return id==="ideasList"?list:id==="page-ideas"||id==="ideaManageDrawer"?{classList:{contains:()=>id==="page-ideas"||drawerOpen}}:null;},
  api:async path=>{calls.push(path);if(path.includes("capabilities"))return {ok:true,ordinary_editor_boundary_enabled:true};return {live:true,observed_at:"2026-12-19T20:00:00Z",records:[{id:"rec1",library_asset_ids:["A","B"]}]};},
  noteInventoryCheck(...args){notes.push(args)},populateIdeaExistingSelect(){},renderIdeasTable(_,rows){renders.push(rows);list.body={scrollTop:0};},escapeHtml:x=>x,
  ideaHasProductionRequest:()=>true,ideaIsPromoted:r=>r.status==="Promoted",managedIdeaDraftDirty:()=>false,managedIdeaProductionDirty:()=>false,managedCandidateMediaDirty:()=>false,updateIdeaDrawer(record){ctx.activeIdea=record;},
  setTimeout(fn,ms){const timer={fn,ms,cleared:false};timers.push(timer);return timer;},clearTimeout(timer){timer.cleared=true;}
 };
 vm.createContext(ctx);vm.runInContext(source+";globalThis.ops={loadIdeas,scheduleIdeasPoll,stopIdeasPoll};",ctx);
 return {ctx,ops:ctx.ops,calls,renders,timers,notes,list};
}
test("Ideas idle (visible or hidden) never starts a list request, entry/re-entry fetches and coalesces",async()=>{
 const h=harness();
 for(let i=0;i<30;i++)h.ops.scheduleIdeasPoll();
 h.ctx.document.hidden=true;for(let i=0;i<30;i++)h.ops.scheduleIdeasPoll();
 assert.equal(h.calls.length,0);assert.equal(h.timers.length,0);
 h.ctx.document.hidden=false;
 const a=h.ops.loadIdeas(),b=h.ops.loadIdeas();assert.equal(a,b);await a;
 assert.equal(h.calls.filter(x=>x.includes("limit=100")).length,1);
 assert.equal(h.renders.length,1);assert.equal(h.list.body.scrollTop,40);
 await h.ops.loadIdeas();assert.equal(h.calls.filter(x=>x.includes("limit=100")).length,2);assert.equal(h.renders.length,1);
 assert.equal(h.notes.at(-1)[2],"verified");
});
test("failed/partial Ideas reads keep last verified rows and still permit intentional retry",async()=>{
 const h=harness();await h.ops.loadIdeas();h.ctx.api=async path=>path.includes("capabilities")?{ok:true}:{live:false,records:[]};
 await h.ops.loadIdeas();assert.equal(h.renders.length,1);assert.equal(h.ctx.ideasCache.length,1);assert.equal(h.notes.at(-1)[2],"failed");
});
test("active Manage progress checks exact ID only and stops at terminal",async()=>{
 const h=harness({active:{id:"rec1",production_mode:"automatic",automatic_progress:{status:"running"}}});
 h.ctx.api=async path=>{h.calls.push(path);return {record:{id:"rec1",production_mode:"automatic",automatic_progress:{status:"completed"}}};};
 h.ops.scheduleIdeasPoll();assert.equal(h.timers.length,1);assert.equal(h.timers[0].ms,20000);
 h.timers[0].fn();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(h.calls,["/api/ideas/rec1"]);assert.equal(h.timers.length,1);
});
test("Ideas list keeps fresh-status authority, and hidden timer/focus never reloads inventory",()=>{
 assert.match(source,/result\?\.live !== true/);
 assert.match(source,/ideasCountsBusy\(\)/);
 assert.match(source,/candidate_media_watch/);
 assert.doesNotMatch(source,/refreshIdeasCounts\(\)\.finally/);
 assert.match(app,/stopIdeasPoll\(\);\s*else scheduleIdeasPoll\(\)/);
});

test("visible closed drawer reconciles only active automatic rows and never reloads inventory",async()=>{
 const h=harness({drawerOpen:false});
 const id="rec00000000000001",other="rec00000000000002",missing="rec00000000000003";
 const rows=[{id,production_mode:"automatic"},{id:other,production_mode:"manual"},{id:missing,production_mode:"automatic"}];
 h.ctx.api=async path=>{h.calls.push(path);return path.includes("capabilities")?{ok:true}:path.includes("status_ids")?{live:true,records:[{id,status:"Promoted",promoted_content_record_id:"rec00000000000004"}]}:{live:true,records:rows};};
 await h.ops.loadIdeas();assert.equal(h.timers.at(-1).ms,45000);
 h.timers.at(-1).fn();await new Promise(r=>setImmediate(r));
 assert.equal(h.calls.filter(p=>p.includes("limit=100")).length,1);
 assert.equal(h.calls.filter(p=>p.includes("status_ids")).length,1);
 assert.ok(h.calls.at(-1).includes(encodeURIComponent(id+","+missing)));
 assert.deepEqual(Array.from(h.ctx.ideasCache,r=>r.id),[other,missing]);
 assert.equal(h.list.body.scrollTop,40);
 h.ctx.document.hidden=true;h.timers.at(-1).fn();await new Promise(r=>setImmediate(r));assert.equal(h.calls.filter(p=>p.includes("status_ids")).length,1);
});
