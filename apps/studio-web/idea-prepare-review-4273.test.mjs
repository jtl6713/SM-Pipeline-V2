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
 assert.match(click,/setPrepareReviewMessage\(state.reason/);
 assert.match(app,/syncPrepareReviewControl\(idea\)/);
});

test("unconfigured automatic Idea exposes a recommended route, not a dead click",()=>{
 const {ctx}=fixture();
 const unset={...idea,content_type:"",photo_wait_status:"Not Needed",prepare_default_content_type:"Vertical Short Video",prepare_default_platforms:["Instagram","Facebook","TikTok","YouTube"]};
 assert.equal(ctx.prepareReviewState(unset).route,"selected-vo");
 ctx.syncPrepareReviewControl(unset);
 assert.match(ctx.$("prepareIdeaToReviewHint").textContent,/Automatic master: Vertical Short Video/);
 const missing={...unset,prepare_default_content_type:""};
 assert.equal(ctx.prepareReviewState(missing).route,"");
 assert.match(ctx.prepareReviewState(missing).reason,/Choose a master/);
});
test("Prepare feedback is local to the control and defaults do not overwrite saved routes",()=>{
 const html=readFileSync(new URL("./index.html",import.meta.url),"utf8");
 assert.match(html,/id="prepareIdeaToReviewButton"[\s\S]{0,500}id="prepareIdeaToReviewFeedback"/);
 assert.match(app,/!idea\.content_type && idea\.prepare_default_content_type/);
 assert.match(app,/!idea\.platforms\?\.length && Array\.isArray\(idea\.prepare_default_platforms\)/);
});


test("automatic Manage defaults are visible, saved choices win and manual/queued ideas do not invent settings",()=>{
 const {ctx}=fixture();
 const blank={...idea,production_mode:"automatic",production_source:"idea",content_type:"",platforms:[],prepare_default_content_type:"Feed Post",prepare_default_platforms:["Instagram","Facebook"]};
 const route=ctx.ideaManageRouteDefaults(blank);
 assert.equal(route.content_type,"Feed Post");assert.equal(route.platforms.join(","),"Instagram,Facebook");
 assert.equal(ctx.ideaManageRouteDefaults({...blank,content_type:"Vertical Short Video",platforms:["YouTube"]}).platforms.join(","),"YouTube");
 for(const patch of [{production_mode:"manual"},{is_on_hold:true},{production_request_id:"recOther"},{selected_vo_pending:{status:"queued"}},{production_source:"script_a_short"}]) assert.equal(ctx.ideaManageRouteDefaults({...blank,...patch}).content_type,"");
 assert.match(app,/const recommendedRoute = ideaManageRouteDefaults\(idea\);/);
});
test("progress distinguishes confirmed Factory completion from queued or rendering work",()=>{
 const {ctx}=fixture();
 const waiting={...idea,selected_vo_pending:{status:"queued"}};
 assert.match(ctx.ideaAutomaticProgressText(waiting),/Waiting for production admission/);
 assert.match(ctx.ideaAutomaticProgressText({...idea,automatic_progress:{status:"awaiting_review",stage:"production_render_qa"}}),/Rendering and quality review/);
 assert.match(ctx.ideaAutomaticProgressText({...idea,automatic_progress:{status:"completed",stage:"awaiting_final_approval",output_count:4}}),/Approval Factory.*4 outputs/);
 assert.doesNotMatch(ctx.ideaAutomaticProgressText({...idea,automatic_progress:{status:"completed",stage:"promoted_elsewhere"}}),/Ready for your approval/);
 assert.match(app,/refreshManagedAutomaticProgress\(profile\)/);
 assert.match(app,/unknown && !count \? \(count\+clips\+other\+unknown\)\+" assigned assets"/);
});

test("existing ordinary Photo Set provides recovery without starting a second request",()=>{
 const {ctx}=fixture();
 const existing={...idea,content_type:"Photo Set",production_request_id:"rec00000000000123",photo_wait_status:"Not Needed"};
 assert.equal(ctx.prepareReviewState(existing).route,"resume-photo-set");
 ctx.syncPrepareReviewControl(existing);
 assert.equal(ctx.$("prepareIdeaToReviewButton").disabled,false);
 assert.match(ctx.$("prepareIdeaToReviewButton").textContent,/Resume existing Photo Set/);
 for(const patch of [{is_on_hold:true},{production_mode:"manual"},{production_source:"script_a_short"},{automatic_progress:{status:"running"}},{automatic_progress:{status:"retry_wait"}}])
   assert.equal(ctx.prepareReviewState({...existing,...patch}).route,"");
 assert.match(app,/JSON\.stringify\(\{resume_existing:true\}\)/);
});
