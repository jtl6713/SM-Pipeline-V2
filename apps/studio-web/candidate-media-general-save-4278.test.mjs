import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");
const start = source.indexOf("  function sameOrderedIdeaMedia(");
const end = source.indexOf("  async function openIdeaDrawer(", start);
assert.ok(start >= 0 && end > start, "production save implementation exists");
const implementation = source.slice(start, end);
function fixture(selection, { mismatch = false, fail = false, queued = false, configDirty = false, configFail = false, route = {platforms:[]}, receiptRoute = {}, savedRoute = {} } = {}) {
  const old = ["recA", "recB", "recC", "recD"];
  const idea = { id: "recIdea", content_profile_links: ["recProfile"], candidate_media_editable: true, library_asset_ids: old, ...savedRoute, ...(queued ? {selected_vo_pending:{status:"queued"}} : {}) };
  const calls = [];
  const sandbox = {
    activeIdea: idea, selectedProfileId:"recProfile", ideaLibraryPickerTouched:true,
    ideaLibrarySelected:new Set(selection), candidateMediaBusy:false,
    candidateMediaUiAllowed: row => row?.candidate_media_editable === true,
    ideaCanModify: () => true, flushIdeaManageInputs(){},
    managedIdeaDraftDirty: () => false, managedIdeaProductionDirty: () => configDirty,
    managedIdeaDraft: () => ({title:"River",summary:""}),
    managedIdeaProductionPayload: () => route,
    mergeIdeaProduction: row => row, syncIdeaLibraryContinue(){},
    ideaLibraryPickerItems: [], ideaAssignedMediaMetadata: new Map(), ideaAssignedDraftAssets:[],
    ideaAssignedAssetLoadSequence:0,ideaAssignedMediaLoading:false,renderIdeaMatchedPhotos(row){sandbox.painted = row.library_asset_ids;},setManageMessage(){},
    updateIdeaDrawer(row){ sandbox.activeIdea = row; }, refreshIdeaListRow(){},
    loadIdeas: async () => {}, loadDashboard: async () => {},
    api: async (path, options) => {
      const body = JSON.parse(options.body); calls.push({path,body});
      if (!Object.hasOwn(body,"candidate_media_selection")) { if (configFail) throw Error("Settings validation failed"); return {record:{...sandbox.activeIdea,...receiptRoute}}; }
      if (fail) throw Error("Conflict");
      return {candidate_media_only:true,record:{...idea,library_asset_ids:mismatch?old:body.candidate_media_selection}};
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(implementation,sandbox);
  return {sandbox,calls,old,save:()=>vm.runInContext("saveManagedIdeaIdentity({forceProduction:true})",sandbox)};
}
for (const [name,selected] of [
  ["remove one and add five",["recB","recC","recD","recE","recF","recG","recH","recI"]],
  ["same count replacement",["recA","recB","recC","recE"]],
  ["remove all",[]],
  ["reorder",["recD","recC","recB","recA"]],
]) test(name,async()=>{
  const f=fixture(selected);
  const record=await f.save();
  assert.equal(f.calls.length,1);
  assert.deepEqual(f.calls[0].body,{candidate_media_selection:selected,expected_media_ids:f.old,content_profile_id:"recProfile"});
  assert.deepEqual(record.library_asset_ids,selected);
  assert.deepEqual(f.sandbox.activeIdea.library_asset_ids,selected);
  assert.equal(f.sandbox.candidateMediaBusy,false);
});
test("configuration and selection use distinct verified writes",async()=>{
  const f=fixture(["recE"],{configDirty:true});
  await f.save();
  assert.equal(f.calls.length,2);
  assert.deepEqual(f.calls[0].body.candidate_media_selection,["recE"]);
  assert.equal(f.calls[1].body.save_production_config,true);
});
test("mismatch or failed write does not report success or erase checks",async()=>{
  for(const options of [{mismatch:true},{fail:true},{queued:true}]){
    const f=fixture(["recE"],options);
    await assert.rejects(f.save());
    assert.deepEqual(f.sandbox.activeIdea.library_asset_ids,f.old);
    assert.deepEqual([...f.sandbox.ideaLibrarySelected],["recE"]);
    assert.equal(f.sandbox.candidateMediaBusy,false);
  }
});
test("dedicated picker uses same verified commit; closing saves dirty selections",()=>{
  assert.match(source,/record = await commitManagedCandidateSelection\(idea, fields\.candidate_media_selection\)/);
  assert.match(source,/managedIdeaDraftDirty\(\) \|\| managedIdeaProductionDirty\(\) \|\| managedCandidateMediaDirty\(\)/);
});

test("media commits and paints even when unrelated settings fail",async()=>{
  const f=fixture(["recE"],{configDirty:true,configFail:true});
  await assert.rejects(f.save(),/Media saved \(1 assigned\), but other changes/);
  assert.deepEqual(f.sandbox.activeIdea.library_asset_ids,["recE"]);
  assert.deepEqual(f.sandbox.painted,["recE"]);
  assert.equal(f.calls.length,2);
});
test("bottom click is directly bound, invokes real media save and displays verified count",async()=>{
  const f=fixture(["recB","recC","recD"]);
  const button={disabled:false,textContent:"Save changes"};
  const form={}, picker={hidden:false}, handlers={};
  button.addEventListener=(name,fn)=>handlers[name]=fn;
  form.addEventListener=(name,fn)=>handlers[name]=fn;
  f.sandbox.$=id=>({saveIdeaButton:button,ideaEditForm:form,ideaLibraryPicker:picker}[id]);
  f.sandbox.fillIdeaProductionSnapshot=()=>{};
  f.sandbox.renderIdeaLibraryPicker=()=>{};
  const messages=[];f.sandbox.setManageMessage=(message,kind)=>messages.push({message,kind});
  const start=source.indexOf("async function handleManagedIdeaSave(");
  const end=source.indexOf('$("holdIdeaButton").addEventListener',start);
  assert.ok(start>=0&&end>start);
  vm.runInContext(source.slice(start,end),f.sandbox);
  let prevented=false;
  await handlers.click({preventDefault(){prevented=true;}});
  assert.equal(prevented,true);
  assert.deepEqual(f.calls[0].body.candidate_media_selection,["recB","recC","recD"]);
  assert.deepEqual(f.sandbox.painted,["recB","recC","recD"]);
  assert.deepEqual(messages.at(-1),{message:"Changes saved. 3 assigned media items.",kind:"success"});
  assert.equal(button.disabled,false);
  assert.match(fs.readFileSync(new URL("./index.html",import.meta.url),"utf8"),/<button type="button" class="primary-button" id="saveIdeaButton">Save changes/);
});


test("explicit four-platform settings require exact confirmed receipt (#4378)", async () => {
  const route={content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"]};
  const f=fixture(["recE"],{configDirty:true,route,receiptRoute:{content_type:route.content_type,platforms:[...route.platforms].reverse()}});
  const record=await f.save();
  assert.equal(record.content_type,route.content_type);
  assert.deepEqual([...record.platforms].sort(),[...route.platforms].sort());
  for(const receiptRoute of [{},{content_type:route.content_type,platforms:["Instagram"]}]){
    const bad=fixture(["recE"],{configDirty:true,route,receiptRoute});
    await assert.rejects(bad.save(),/not confirmed saved/);
    assert.deepEqual(bad.sandbox.activeIdea.library_asset_ids,["recE"]);
  }
});
test("blank controls cannot clear a saved destination route (#4378)",async()=>{
  const f=fixture(["recE"],{configDirty:true,savedRoute:{content_type:"Vertical Short Video",platforms:["Instagram"]}});
  await assert.rejects(f.save(),/cannot be cleared/);
  assert.equal(f.calls.length,0);
});


test("#4384 photo-adjacent save offers explicit preparation for complete acquisition only",()=>{
 const start=source.indexOf("  function candidatePhotoHandoffRoute("),end=source.indexOf("  function syncIdeaLibraryContinue(",start);
 assert.ok(start>=0&&end>start);
 const ids=Array.from({length:8},(_,i)=>"rec"+i),idea={candidate_media_requires_new:true,required_new_image_count:8,candidate_media_editable:true};
 const sandbox={ordinaryEditorGuardActive:true,candidateMediaUiAllowed:()=>true,managedIdeaDraftDirty:()=>false,managedIdeaProductionPayload:()=>({content_type:"",platforms:[]}),ideaLibraryPickerItems:ids.map(id=>({id,media_kind:"photo"})),samePlatformList:(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort()),idea,ids};
 vm.createContext(sandbox);vm.runInContext(source.slice(start,end),sandbox);
 const route=()=>vm.runInContext("candidatePhotoHandoffRoute(idea,ids)",sandbox);
 assert.deepEqual(JSON.parse(JSON.stringify(route())),{content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"]});
 for(const patch of [{production_mode:"manual"},{is_on_hold:true},{required_new_image_count:9},{candidate_media_requires_new:false},{selected_vo_pending:{status:"blocked"}},{content_type:"Photo Set"}]){sandbox.idea={...idea,...patch};assert.equal(route(),null);}
 sandbox.idea=idea;sandbox.ideaLibraryPickerItems[2].media_kind="video";assert.equal(route(),null);
});
test("#4384 explicit picker handoff verifies canonical route and queue receipt",async()=>{
 const f=fixture(["recE"]),prepare={content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"]};
 f.sandbox.prepare=prepare;
 f.sandbox.api=async(path,options)=>{const body=JSON.parse(options.body);f.calls.push({path,body});return {candidate_media_only:true,automatic_selected_media:true,queued:true,record:{...f.sandbox.activeIdea,...prepare,library_asset_ids:body.candidate_media_selection,selected_vo_pending:{status:"queued"}}};};
 await vm.runInContext('commitManagedCandidateSelection(activeIdea,["recE"],prepare)',f.sandbox);
 assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].body.candidate_prepare_selected_photos,prepare);
 f.sandbox.api=async()=>({candidate_media_only:true,record:{...f.sandbox.activeIdea,...prepare,library_asset_ids:["recE"]}});
 await assert.rejects(vm.runInContext('commitManagedCandidateSelection(activeIdea,["recE"],prepare)',f.sandbox),/handoff could not be confirmed/);
});

test("#4384 owner's adjacent Save click queues eight selected photos without confirmation or footer click", async()=>{
 const ids=Array.from({length:8},(_,i)=>"rec"+i);
 const idea={id:"recIdea",candidate_media_requires_new:true,required_new_image_count:8,candidate_media_editable:true,library_asset_ids:[]};
 const calls=[];let click;
 const sandbox={activeIdea:idea,ideaLibrarySelected:new Set(ids),candidateMediaUiAllowed:()=>true,
   candidatePhotoHandoffRoute:(_idea,selected)=>({content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"]}),
   saveCandidateMediaChange:async(...args)=>calls.push(args),
   $:id=>{assert.equal(id,"ideaLibraryContinueButton");return {addEventListener:(name,handler)=>{assert.equal(name,"click");click=handler;}};},
   window:{confirm:()=>{throw Error("Unexpected second confirmation");}}};
 const start=source.indexOf('  $("ideaLibraryContinueButton")?.addEventListener("click", async () => {');
 const end=source.indexOf("    if (!activeIdea || ideaLibrarySelected.size < 1) return;",start);
 assert.ok(start>=0&&end>start);
 vm.createContext(sandbox);vm.runInContext(source.slice(start,end)+"});",sandbox);
 await click();
 assert.equal(calls.length,1);
 assert.deepEqual(JSON.parse(JSON.stringify(calls[0][1])),{candidate_media_selection:ids,expected_media_ids:[]});
 assert.equal(calls[0][3].content_type,"Vertical Short Video");
 assert.match(calls[0][2],/Automatic Production queued/);
});


test("#3334 Hialeah: graphics cannot qualify as acquisition photos even with legacy photo kind",()=>{
 const start=source.indexOf("  function candidatePhotoHandoffRoute("),end=source.indexOf("  function syncIdeaLibraryContinue(",start);
 const ids=Array.from({length:8},(_,i)=>"rec"+i),idea={candidate_media_requires_new:true,required_new_image_count:8,candidate_media_editable:true};
 const sandbox={ordinaryEditorGuardActive:true,candidateMediaUiAllowed:()=>true,managedIdeaDraftDirty:()=>false,managedIdeaProductionPayload:()=>({content_type:"",platforms:[]}),ideaLibraryPickerItems:ids.map(id=>({id,media_kind:"photo",media_class:"Image"})),samePlatformList:()=>true,idea,ids};
 vm.createContext(sandbox);vm.runInContext(source.slice(start,end),sandbox);
 const route=()=>vm.runInContext("candidatePhotoHandoffRoute(idea,ids)",sandbox);
 assert.ok(route());
 sandbox.ideaLibraryPickerItems[7]={id:ids[7],media_kind:"photo",media_class:"Graphic"};
 assert.equal(route(),null);
 sandbox.ideaLibraryPickerItems[7]={id:ids[7],media_kind:"photo",media_class:"Image",candidate_media_new:false};
 assert.ok(route(), "older eligible photos can enter an explicit selected-photo handoff");
});

test("#3334 candidate picker blocks incompatible additions but allows removing previously saved media",()=>{
 const start=source.indexOf('  $("ideaLibraryGrid")?.addEventListener("click",'),end=source.indexOf('  $("ideaLibraryPickerForm")?.addEventListener',start);
 assert.ok(start>=0&&end>start);
 let click,paint=0;const messages=[];
 const sandbox={activeIdea:{},candidateMediaBusy:false,candidateMediaUiAllowed:()=>true,ideaLibraryPickerTouched:false,ideaLibrarySelected:new Set(["recOld"]),ideaLibraryPickerItems:[{id:"recGraphic",candidate_media_block_reason:"Authentic photos required"},{id:"recNew",media_class:"Image",candidate_media_new:false}],renderIdeaLibraryPicker(){paint++;},setManageMessage:(...args)=>messages.push(args),$:()=>({addEventListener:(_event,fn)=>{click=fn;}})};
 vm.createContext(sandbox);vm.runInContext(source.slice(start,end),sandbox);
 const pick=id=>click({target:{closest:selector=>selector==="[data-library-id]"?{dataset:{libraryId:id}}:null}});
 pick("recGraphic");assert.deepEqual([...sandbox.ideaLibrarySelected],["recOld"]);assert.equal(messages.length,1);
 pick("recNew");assert.deepEqual([...sandbox.ideaLibrarySelected],["recOld","recNew"]);
 sandbox.ideaLibrarySelected.add("recGraphic");pick("recGraphic");assert.deepEqual([...sandbox.ideaLibrarySelected],["recOld","recNew"]);assert.equal(paint,2);
});

test("#3334 a location-unverified photo is advice: it shows a label and can be selected",()=>{
 const start=source.indexOf('  $("ideaLibraryGrid")?.addEventListener("click",'),end=source.indexOf('  $("ideaLibraryPickerForm")?.addEventListener',start);
 let click;const messages=[];
 const sandbox={activeIdea:{},candidateMediaBusy:false,candidateMediaUiAllowed:()=>true,ideaLibraryPickerTouched:false,ideaLibrarySelected:new Set(),ideaLibraryPickerItems:[{id:"recPlace",media_class:"Image",candidate_media_block_reason:null,location_confirmation_required:true}],renderIdeaLibraryPicker(){},setManageMessage:(...args)=>messages.push(args),$:()=>({addEventListener:(_event,fn)=>{click=fn;}})};
 vm.createContext(sandbox);vm.runInContext(source.slice(start,end),sandbox);
 click({target:{closest:selector=>selector==="[data-library-id]"?{dataset:{libraryId:"recPlace"}}:null}});
 assert.deepEqual([...sandbox.ideaLibrarySelected],["recPlace"]);assert.equal(messages.length,0);
 assert.match(source,/item\.location_confirmation_required\) \{\s+tags\.push\([^\n]*Location unverified · manual choice/);
});
