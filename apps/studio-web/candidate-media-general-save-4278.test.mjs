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
      if (body.prepare_selected_photos) return {automatic_selected_media:true,queued:true,record:{...idea,library_asset_ids:mismatch?old:body.candidate_media_selection,content_type:"Vertical Short Video",platforms:body.prepare_platforms.length?body.prepare_platforms:["Instagram","Facebook","TikTok","YouTube"],selected_vo_pending:{status:"queued"}}};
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
  assert.match(source,/await commitManagedCandidateSelection\(idea, fields\.candidate_media_selection\)/);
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


test("#4384 fully armed narrated acquisition picker commits one exact save-and-prepare",async()=>{
  const selected=Array.from({length:8},(_,i)=>"rec"+String(i).padStart(14,"0"));
  const f=fixture(selected,{route:{platforms:["Instagram","YouTube"]},savedRoute:{status:"Generated",candidate_media_requires_new:true,required_new_image_count:8,summary:"Create original narration"}});
  const handoff=vm.runInContext("candidatePhotoSaveHandoff(activeIdea,[...ideaLibrarySelected])",f.sandbox);
  assert.equal(handoff.prepare_selected_photos,true);
  const record=await vm.runInContext("commitManagedCandidateSelection(activeIdea,[...ideaLibrarySelected],candidatePhotoSaveHandoff(activeIdea,[...ideaLibrarySelected]))",f.sandbox);
  assert.equal(f.calls.length,1);
  assert.deepEqual(f.calls[0].body.candidate_media_selection,selected);
  assert.deepEqual(f.calls[0].body.prepare_platforms,["Instagram","YouTube"]);
  assert.equal(record.selected_vo_pending.status,"queued");
  for(const patch of [{production_mode:"manual"},{is_on_hold:true},{status:"Approved"},{candidate_media_requires_new:false},{selected_vo_pending:{status:"blocked"}},{include_voiceover:"No"},{library_asset_kinds:{[selected[0]]:"clip"}}]){
    const x=fixture(selected,{savedRoute:{status:"Generated",candidate_media_requires_new:true,required_new_image_count:8,summary:"Create original narration",...patch}});
    assert.equal(vm.runInContext("candidatePhotoSaveHandoff(activeIdea,[...ideaLibrarySelected])",x.sandbox),null);
  }
  const partial=fixture(selected.slice(0,7),{savedRoute:{status:"Generated",candidate_media_requires_new:true,required_new_image_count:8,summary:"Create original narration"}});
  assert.equal(vm.runInContext("candidatePhotoSaveHandoff(activeIdea,[...ideaLibrarySelected])",partial.sandbox),null);
  assert.match(source,/Save & prepare for review/);
});
