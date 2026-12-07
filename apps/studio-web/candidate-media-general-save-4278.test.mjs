import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");
const start = source.indexOf("  function sameOrderedIdeaMedia(");
const end = source.indexOf("  async function openIdeaDrawer(", start);
assert.ok(start >= 0 && end > start, "production save implementation exists");
const implementation = source.slice(start, end);
function fixture(selection, { mismatch = false, fail = false, queued = false, configDirty = false } = {}) {
  const old = ["recA", "recB", "recC", "recD"];
  const idea = { id: "recIdea", content_profile_links: ["recProfile"], candidate_media_editable: true, library_asset_ids: old, ...(queued ? {selected_vo_pending:{status:"queued"}} : {}) };
  const calls = [];
  const sandbox = {
    activeIdea: idea, selectedProfileId:"recProfile", ideaLibraryPickerTouched:true,
    ideaLibrarySelected:new Set(selection), candidateMediaBusy:false,
    candidateMediaUiAllowed: row => row?.candidate_media_editable === true,
    ideaCanModify: () => true, flushIdeaManageInputs(){},
    managedIdeaDraftDirty: () => false, managedIdeaProductionDirty: () => configDirty,
    managedIdeaDraft: () => ({title:"River",summary:""}),
    managedIdeaProductionPayload: () => ({platforms:[]}),
    mergeIdeaProduction: row => row, syncIdeaLibraryContinue(){},
    ideaLibraryPickerItems: [], ideaAssignedMediaMetadata: new Map(), ideaAssignedDraftAssets:[],
    updateIdeaDrawer(row){ sandbox.activeIdea = row; }, refreshIdeaListRow(){},
    loadIdeas: async () => {}, loadDashboard: async () => {},
    api: async (path, options) => {
      const body = JSON.parse(options.body); calls.push({path,body});
      if (!Object.hasOwn(body,"candidate_media_selection")) return {record:idea};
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
  assert.equal(f.calls[0].body.save_production_config,true);
  assert.deepEqual(f.calls[1].body.candidate_media_selection,["recE"]);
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
