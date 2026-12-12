import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const app=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const html=readFileSync(new URL("./index.html",import.meta.url),"utf8");
const code=app.slice(app.indexOf("function ordinaryIdeaEditorAllowed("),app.indexOf("function updateIdeaDrawer("));
const active={ok:true,ordinary_editor_boundary_enabled:true};
const legacy={ok:true,ordinary_editor_boundary_enabled:false};

test("ordinary editor is manual-only under guard, legacy compatible while explicitly off, and fails closed on unknown capabilities",()=>{
  const ctx={};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  for(const idea of [null,{}, {production_mode:"automatic",production_source:"idea"},
    {production_mode:"manual",production_source:"script_a_short"},
    {production_mode:"automatic",production_source:"finished_video"}])
    assert.equal(ctx.ordinaryIdeaEditorAllowed(idea,active),false);
  const manual={production_mode:"manual",production_source:"idea"};
  assert.equal(ctx.ordinaryIdeaEditorAllowed(manual,active),true);
  assert.equal(ctx.ordinaryIdeaEditorAllowed({},legacy),true);
  for(const caps of [null,{}, {ok:true}, {ok:false,ordinary_editor_boundary_enabled:false}])
    assert.equal(ctx.ordinaryIdeaEditorAllowed(manual,caps),false);
});

test("automatic Idea drawer hides intermediate editor controls but retains direct upload",()=>{
  const controls=new Map();
  const ctx={ordinaryEditorGuardActive:true,$:id=>{
    if(!controls.has(id))controls.set(id,{hidden:false,disabled:false});
    return controls.get(id);
  }};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  ctx.syncOrdinaryIdeaModeControls({production_mode:"automatic",production_source:"idea"});
  for(const id of ["configureProductionButton","openIdeaProductionButton","createIdeaTimelineButton","useExistingLibraryButton","ideaLibraryContinueButton"])
    assert.equal(controls.get(id).hidden,true);
  assert.match(controls.get("ideaProductionModeHint").textContent,/Approval Factory/);
  assert.equal(controls.has("ideaDirectUploadInput"),false);
  assert.match(html,/id="ideaDirectUploadInput"/);
  assert.match(html,/id="ideaProductionModeHint" role="status" hidden/);
});

test("editor, timeline and library entry paths verify fresh capability before performing work",()=>{
  const editor=app.slice(app.indexOf("async function openProductionRequestForIdea("),app.indexOf("window.StudioOpenProductionRequestById ="));
  const timeline=app.slice(app.indexOf("async function openOrCreateIdeaTimeline("),app.indexOf('$("createIdeaTimelineButton")?.addEventListener'));
  const library=app.slice(app.indexOf("async function openProductionRequestWithLibrary("),app.indexOf("async function openProductionRequestWithLibrary(")+1800);
  assert.ok(editor.indexOf("await requireOrdinaryIdeaEditor(idea)")>=0);
  assert.ok(editor.indexOf("await requireOrdinaryIdeaEditor(idea)")<editor.indexOf("loadEzAudioOptions()"));
  assert.ok(timeline.indexOf("await requireOrdinaryIdeaEditor(idea)")<timeline.indexOf("const entries"));
  assert.ok(timeline.includes("await requireOrdinaryIdeaEditor(idea)"));
  assert.ok(library.indexOf("await requireOrdinaryIdeaEditor(idea)")<library.indexOf("await Promise.all"));
  assert.ok(library.includes("await requireOrdinaryIdeaEditor(idea)"));
  assert.match(code,/api\("\/api\/production-mode\/capabilities", \{ timeoutMs: 8000, retries: 0 \}\)/);
  assert.match(code,/profile !== selectedProfileId/);
});

test("candidate media remains visible under the automatic editor boundary and lifecycle hold",()=>{
  const controls=new Map();
  const ctx={ordinaryEditorGuardActive:true,ideaHasProductionRequest:()=>false,$:id=>{
    if(!controls.has(id))controls.set(id,{hidden:false,disabled:false});
    return controls.get(id);
  }};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  ctx.syncOrdinaryIdeaModeControls({production_mode:"automatic",production_source:"idea",candidate_media_editable:true,is_on_hold:true});
  for(const id of ["configureProductionButton","openIdeaProductionButton","createIdeaTimelineButton"])
    assert.equal(controls.get(id).hidden,true);
  for(const id of ["useExistingLibraryButton","ideaLibraryContinueButton"])
    assert.equal(ctx.$(id).hidden,false);
  assert.match(controls.get("ideaProductionModeHint").textContent,/independent of Production mode/);
});

test("released Geneva candidate with six saved photos enables Create VO only, not ordinary Production",()=>{
  const controls=new Map();
  const ids=Array.from({length:6},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
  const ctx={ordinaryEditorGuardActive:true,ideaHasProductionRequest:()=>false,
    ideaIsPromoted:idea=>idea.status==="Promoted",ideaLibraryIdsFromIdea:idea=>idea.library_asset_ids||[],
    $:id=>{if(!controls.has(id))controls.set(id,{hidden:false,disabled:false});return controls.get(id);}};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  const idea={title:"Geneva: Chicago's Charming Escape",status:"Generated",candidate_media_editable:true,
    candidate_media_requires_new:true,required_assets:"Required new images (8)",library_asset_ids:ids,
    is_on_hold:false,photo_wait_status:"Not Needed"};
  for(const mode of [null,"automatic"]){
    ctx.syncOrdinaryIdeaModeControls({...idea,production_mode:mode,production_source:mode?"idea":null});
    assert.equal(ctx.$("createIdeaTimelineButton").hidden,false);
    assert.equal(ctx.$("createIdeaTimelineButton").disabled,false);
    assert.equal(ctx.$("configureProductionButton").hidden,true);
    assert.equal(ctx.$("openIdeaProductionButton").hidden,true);
    assert.equal(ctx.$("useExistingLibraryButton").hidden,false);
    assert.match(ctx.$("ideaProductionModeHint").textContent,/6 assigned photos/);
  }
  ctx.syncOrdinaryIdeaModeControls({...idea,library_asset_ids:ids.slice(0,1)});
  assert.equal(ctx.$("createIdeaTimelineButton").disabled,true);
  ctx.syncOrdinaryIdeaModeControls({...idea,is_on_hold:true});
  assert.equal(ctx.$("createIdeaTimelineButton").hidden,true);
});


test("selected VO submits only persisted Geneva associations, ignoring stale match suggestions",async()=>{
  const ids=Array.from({length:6},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
  const stale="rec"+"9".repeat(14);
  const idea={id:"rec"+"8".repeat(14),status:"Generated",candidate_media_editable:true,library_asset_ids:ids,photo_match:{selected:[stale]},photo_wait_status:"Not Needed"};
  let submitted;
  const ctx={ordinaryEditorGuardActive:true,ideaIsPromoted:()=>false,ideaLibraryIdsFromIdea:()=>[...ids,stale],
    $:()=>null,window:{confirm:()=>true},activeIdea:null,setManageMessage:()=>{},setIdeasAutonomousMessage:()=>{},
    api:async(path,options)=>{submitted=JSON.parse(options.body);return {automatic_selected_media:true,queued:true,record:{id:idea.id},scene_count:6};},
    loadIdeas:async()=>{},loadDashboard:async()=>{}};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  assert.deepEqual(Array.from(ctx.automaticSelectedVoIds(idea)),ids);
  await ctx.createAutomaticSelectedVo(idea);
  assert.deepEqual(submitted.library_asset_ids,ids);
  assert.equal(ctx.automaticSelectedVoEligible({...idea,library_asset_ids:[]}),false);
  assert.equal(ctx.automaticSelectedVoEligible({...idea,library_asset_ids:[ids[0],ids[0]]}),false);
  assert.equal(ctx.automaticSelectedVoEligible({...idea,library_asset_ids:[ids[0],"invalid"]}),false);
});


test("queued selected-photo request remains visible and cannot be double-submitted after reload",()=>{
 const controls=new Map(),ids=Array.from({length:6},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
 const ctx={ordinaryEditorGuardActive:true,ideaHasProductionRequest:()=>false,ideaIsPromoted:()=>false,$:id=>{if(!controls.has(id))controls.set(id,{hidden:false,disabled:false});return controls.get(id);}};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 const idea={status:"Generated",candidate_media_editable:true,library_asset_ids:ids,selected_vo_pending:{status:"queued"}};
 ctx.syncOrdinaryIdeaModeControls(idea);
 assert.equal(ctx.$("createIdeaTimelineButton").hidden,false);
 assert.equal(ctx.$("createIdeaTimelineButton").disabled,true);
 assert.match(ctx.$("ideaProductionModeHint").textContent,/close Manage/);
 ctx.syncOrdinaryIdeaModeControls({...idea,selected_vo_pending:{status:"blocked"}});
 assert.equal(ctx.$("createIdeaTimelineButton").disabled,false);
});

test("queued card uses assigned count only and shows actual retry reason and age",()=>{
 const start=app.indexOf("  function ideaPhotoRequirement("),end=app.indexOf("  async function toggleIdeaWatchFromRow",start);
 assert.ok(start>=0&&end>start);
 const statusStart=app.indexOf("  function ideaStatusLabel("),statusEnd=app.indexOf("  function ideaIsPromoted(",statusStart);
 const ctx={ideaIsPromoted:()=>false,ideaInlineWatchAllowed:()=>true,ideaHasProductionRequest:()=>false,ideaRowWatchInFlight:new Set(),escapeHtml:s=>s,formatStudioDateTime:s=>s};
 vm.createContext(ctx);vm.runInContext(code+app.slice(start,end)+app.slice(statusStart,statusEnd),ctx);
 const ids=Array.from({length:6},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
 const idea={id:"rec1",status:"Generated",candidate_media_editable:true,library_asset_ids:ids,library_asset_kinds:Object.fromEntries(ids.map(id=>[id,"photo"])),candidate_media_watch:{enabled:true,match_ids:ids.slice(0,3)},selected_vo_pending:{status:"queued",reason:"awaiting_capacity",admission_detail:"capacity_or_circuit",queued_at:"2026-12-06T01:00:00Z",last_attempt_at:"2026-12-06T01:10:00Z"}};
 const html=ctx.ideaInlineWatchHtml(idea);
 assert.match(html,/6 assigned photos · minimum not set/);assert.match(ctx.ideaInlineWatchHtml({...idea,required_new_image_count:8}),/6 assigned photos \/ 8 required · 2 more needed/);assert.doesNotMatch(html,/3 matching|Last scan|role="switch"/);assert.match(html,/suspended/);
 assert.equal(ctx.ideaStatusLabel(idea),"Queued for production");assert.equal(ctx.ideaStatusLabel({...idea,is_on_hold:true}),"On Hold");
 const d=ctx.selectedVoQueueDescription(idea,Date.parse("2026-12-06T01:12:00Z"));assert.match(d,/Waiting for production capacity or circuit recovery/);assert.match(d,/12 min queued/);assert.match(d,/Last attempt/);
 assert.match(ctx.ideaInlineWatchHtml({...idea,selected_vo_pending:null}),/6 assigned photos/);
});

test("mixed selected media is retained and the dedicated still-only VO route is not submitted",()=>{
  const ctx={ordinaryEditorGuardActive:true,ideaIsPromoted:()=>false};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  const ids=["rec00000000000001","rec00000000000002"];
  const idea={id:"recIdea",status:"Generated",candidate_media_editable:true,photo_wait_status:"Not Needed",library_asset_ids:ids,library_asset_kinds:{[ids[0]]:"photo",[ids[1]]:"clip"}};
  assert.equal(ctx.automaticSelectedVoEligible(idea),false);
  assert.deepEqual(idea.library_asset_ids,ids);
  assert.equal(ctx.automaticSelectedVoEligible({...idea,library_asset_kinds:{[ids[0]]:"photo",[ids[1]]:"photo"}}),true);
});
