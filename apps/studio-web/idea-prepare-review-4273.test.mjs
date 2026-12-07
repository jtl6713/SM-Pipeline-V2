import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const code=app.slice(app.indexOf("function ordinaryIdeaEditorAllowed("),app.indexOf("function updateIdeaDrawer("));
const ids=Array.from({length:6},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
const idea={id:"rec00000000000099",status:"Generated",candidate_media_editable:true,library_asset_ids:ids,photo_wait_status:"Waiting",content_type:"Vertical Short Video",include_voiceover:"Yes"};
function fixture(){
 const controls=new Map(),calls=[],messages=[];
 const ctx={ordinaryEditorGuardActive:true,ideaIsPromoted:i=>i?.status==="Promoted",ideaHasProductionRequest:i=>Boolean(i?.production_request_id),ideaCanPromote:()=>false,ideaLibraryIdsFromIdea:i=>i.library_asset_ids||[],
 $:id=>{if(!controls.has(id))controls.set(id,{});return controls.get(id);},window:{confirm:()=>true},activeIdea:null,
 setManageMessage:m=>messages.push(m),setIdeasAutonomousMessage:m=>messages.push(m),
 api:async(path,opts)=>{calls.push(JSON.parse(opts.body));return {automatic_selected_media:true,queued:true,pending_admission:true,record:{id:idea.id},selected_count:6};},
 loadIdeas:async()=>{},loadDashboard:async()=>{}};
 vm.createContext(ctx);vm.runInContext(code,ctx);return {ctx,calls,messages};
}
test("#4273 Waiting with six persisted photos uses durable intake not legacy promotion",async()=>{
 const {ctx,calls}=fixture();ctx.syncPrepareReviewControl(idea);
 assert.equal(ctx.$("prepareIdeaToReviewButton").disabled,false);
 await ctx.createAutomaticSelectedVo(idea,{fromPrepare:true});
 assert.equal(calls.length,1);assert.equal(calls[0].accept_saved_photo_wait,true);assert.deepEqual(calls[0].library_asset_ids,ids);
});
test("#4273 manual held queued existing and incomplete ideas cannot start preparation",()=>{
 const {ctx}=fixture();
 for(const patch of [{production_mode:"manual"},{is_on_hold:true},{selected_vo_pending:{status:"queued"}},{production_request_id:"recOther"},{library_asset_ids:ids.slice(0,1)},{content_type:"Carousel"}]){
  assert.equal(ctx.prepareReviewState({...idea,...patch}).route,"");
  assert.ok(ctx.prepareReviewState({...idea,...patch}).reason);
 }
});
test("#4273 actual click and display share one decision",()=>{
 const start=app.indexOf('$("prepareIdeaToReviewButton")?.addEventListener');
 const click=app.slice(start,app.indexOf('$("promoteIdeaButton").addEventListener',start));
 assert.match(click,/prepareReviewState\(idea\)/);assert.match(click,/createAutomaticSelectedVo\(idea, \{fromPrepare: true\}\)/);
 assert.match(click,/setManageMessage\(state.reason/);
 assert.match(app,/syncPrepareReviewControl\(idea\)/);
});
