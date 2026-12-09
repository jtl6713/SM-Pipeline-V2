import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");
const start = source.indexOf("  function sameOrderedIdeaMedia(");
const end = source.indexOf("  async function openIdeaDrawer(", start);
assert.ok(start >= 0 && end > start, "production save implementation exists");
const implementation = source.slice(start, end);
function fixture(selection, { mismatch = false, fail = false, queued = false, configDirty = false, configFail = false, route = {platforms:[]}, receiptRoute = {}, savedRoute = {}, autoQueue = false } = {}) {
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
      return {candidate_media_only:true,record:{...idea,library_asset_ids:mismatch?old:body.candidate_media_selection,
        ...(autoQueue && body.prepare_when_ready ? {content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"],selected_vo_pending:{status:"queued"}} : {})}};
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


test("#4384 exact near-photo Save turns a zero-image acquisition into one verified automatic handoff",async()=>{
 const photos=Array.from({length:8},(_,i)=>"rec"+String(i+100).padStart(14,"0"));
 const f=fixture(photos,{autoQueue:true,savedRoute:{summary:"Shining Beyond Downtown — CHI-02",required_new_image_count:8,library_asset_ids:[],status:"Generated"}});
 const handlers={},messages=[];
 f.sandbox.$=id=>id==="ideaLibraryContinueButton"?{addEventListener:(name,fn)=>handlers[name]=fn}:null;
 f.sandbox.setManageMessage=(message,kind)=>messages.push({message,kind});
 const start=source.indexOf('$("ideaLibraryContinueButton")?.addEventListener("click"');
 const end=source.indexOf("  function leaveProductionWorkspace(",start);
 assert.ok(start>=0&&end>start);
 vm.runInContext(source.slice(start,end),f.sandbox);
 await handlers.click();
 assert.equal(f.calls.length,1);
 assert.deepEqual(f.calls[0].body,{candidate_media_selection:photos,expected_media_ids:[],content_profile_id:"recProfile",prepare_when_ready:true});
 assert.equal(f.sandbox.activeIdea.selected_vo_pending.status,"queued");
 assert.deepEqual(f.sandbox.activeIdea.library_asset_ids,photos);
 assert.match(messages.at(-1).message,/queued for Automatic Production/);
});

test("#4384 bottom save commits changed settings before authorizing completed photos",async()=>{
 const photos=Array.from({length:8},(_,i)=>"rec"+String(i+200).padStart(14,"0"));
 const route={content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"]};
 const f=fixture(photos,{autoQueue:true,configDirty:true,route,receiptRoute:route,savedRoute:{summary:"Shining Beyond Downtown — CHI-03",required_new_image_count:8,library_asset_ids:[],status:"Generated"}});
 const result=await vm.runInContext("saveManagedIdeaIdentity({forceProduction:true,prepareWhenReady:true})",f.sandbox);
 assert.equal(f.calls.length,3);
 assert.equal(f.calls[0].body.prepare_when_ready,undefined);
 assert.equal(f.calls[1].body.save_production_config,true);
 assert.equal(f.calls[2].body.prepare_when_ready,true);
 assert.deepEqual(f.calls[2].body.expected_media_ids,photos);
 assert.equal(result.selected_vo_pending.status,"queued");
 const fail=fixture(photos,{autoQueue:true,configDirty:true,configFail:true,route,savedRoute:{summary:"Shining Beyond Downtown",required_new_image_count:8,library_asset_ids:[]}});
 await assert.rejects(vm.runInContext("saveManagedIdeaIdentity({forceProduction:true,prepareWhenReady:true})",fail.sandbox),/Media saved/);
 assert.equal(fail.calls.length,2);
 assert.equal(fail.calls[0].body.prepare_when_ready,undefined);
});
