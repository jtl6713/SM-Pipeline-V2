import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");
const extract = (name) => {
  const start = source.indexOf("  function " + name + "(");
  assert.ok(start >= 0, name);
  const end = source.indexOf("\n  }", start);
  return source.slice(start, end + 4);
};
const context = vm.createContext({ ideaWebPhotos: { names: new Map() } });
const oneLine = name => source.match(new RegExp("  function " + name + "\\([^\\n]+"))[0];
vm.runInContext([
  extract("ideaLinkId"), extract("ideaIdFromRequest"), extract("ideaIsPromoted"),
  extract("ideaHasProductionRequest"), oneLine("selectedVoOwnsSelection"),
  oneLine("candidateMediaUiAllowed"), extract("manualIdeaDraftId"), extract("verifiedManualIdeaMediaDraft"), extract("ideaWebPhotoMode"),
  extract("ideaWebPhotoName"), extract("verifiedManualWebPhotoDraft"),
].join("\n"), context);
const idea = { id: "recIdea", production_mode: "manual", production_source: "idea",
  production_request_links: ["recDraft"], content_profile_links: ["recProfile"] };
// The full GET returns request identity/status; production mode belongs to the idea.
const draft = { id: "recDraft", idea_record_id: "recIdea", idea_candidate_links: ["recIdea"],
  status: "Draft", active: true, promoted_content_item_links: [] };

test("held and released manual Ideas use web alongside existing while automatic, ambiguous and promoted owners stay fenced", () => {
  assert.equal(context.ideaWebPhotoMode(idea), "draft");
  assert.equal(context.ideaWebPhotoMode({ ...idea, is_on_hold: true }), "draft");
  assert.equal(context.ideaWebPhotoMode({ ...idea, production_mode: "automatic" }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, production_request_links: ["recDraft", "recOther"] }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, promoted_content_record_id: "recContent" }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, selected_vo_pending: {status: "queued"} }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, selected_vo_pending: {status: "blocked"} }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, story_first: {} }), "");
  assert.equal(context.ideaWebPhotoMode({ id: "recIdea", candidate_media_editable: true }), "candidate");
});

test("exact Draft ownership is required before any import to its masters", () => {
  assert.equal(context.verifiedManualWebPhotoDraft(idea, draft), true);
  assert.equal(context.verifiedManualWebPhotoDraft({ ...idea, is_on_hold: true }, draft), true);
  for (const change of [{ id: "recOther" }, { idea_record_id: "recOther" }, { status: "Ready" }, { active: false }, { idea_candidate_links: ["recIdea", "recOther"] }, { promoted_content_item_links: ["recContent"] }])
    assert.equal(context.verifiedManualWebPhotoDraft(idea, { ...draft, ...change }), false);
});

test("each photo can carry its own edited name independent of source title", () => {
  const photo = { key: "a", title: "Original", suggested_asset_name: "Suggested" };
  assert.equal(context.ideaWebPhotoName(photo), "Suggested");
  context.ideaWebPhotos.names.set("a", "Operator title 7");
  assert.equal(context.ideaWebPhotoName(photo), "Operator title 7");
  assert.equal(context.ideaWebPhotoName({ key: "b", title: "Other" }), "Other");
  assert.match(source, /asset_name: ideaWebPhotoName\(photo\)\.trim\(\)/);
});

function asyncFunction(name) {
  const start = source.indexOf("  async function " + name + "(");
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf("\n  }", start) + 4);
}

function heldWebFixture({ changed = false, existingPicker = false, missingReceipt = false } = {}) {
  const held = {...idea, is_on_hold:true, library_asset_ids:["recMontrose"], library_asset_kinds:{recMontrose:"photo"}};
  const stale = {id:"oldMaster", media_asset_record_id:"recTrail", name:"Lakefront Trail"};
  const parent = {...draft, studio_master_assets:[stale]};
  const photo = {key:"web1", provider:"wikimedia", id:"123", title:"Original source title", suggested_asset_name:"Suggested"};
  const picker={hidden:!existingPicker,scrollIntoView(){}}, search={value:""};
  const calls=[], messages=[];
  const sandbox = {
    activeIdea:held, selectedProfileId:"recProfile", candidateMediaBusy:false,
    ideaWebPhotos:{busy:false,saving:false,sequence:0,photos:[photo],selected:new Set(["web1"]),names:new Map([["web1","Montrose Birds 12"]]),errors:new Map()},
    ideaLibraryDraftBaseline:existingPicker?{ideaId:held.id,requestId:"recDraft",ids:["recTrail"],assets:[stale]}:null,
    ideaLibrarySelected:new Set(existingPicker?["recManualChoice"]:[]), ideaLibrarySeeded:false,
    ideaLibraryWebImports:new Map(),ideaLibraryPickerItems:[],ideaLibrarySuggestedIds:new Set(),
    ideaLibraryPickerTouched:false,ideaLibraryLoadSequence:0,ideaAssignedAssetLoadSequence:0,ideaAssignedMediaLoading:false,
    ideaAssignedDraftAssets:[stale],ideaAssignedDraftSnapshotId:"recDraft",ideaAssignedMediaMetadata:new Map(),
    ideaAssignedAssetRows:()=>[{id:"recMontrose",name:"Montrose"},{...stale,id:"recTrail"}],
    $:id=>({ideaLibraryPicker:picker,ideaLibrarySearch:search}[id]),
    renderIdeaMatchedPhotos(){},renderIdeaLibraryPicker(){},renderIdeaWebPhotos(){},syncIdeaLibraryContinue(){},
    setIdeaWebPhotosStatus:m=>messages.push(m),setManageMessage:m=>messages.push(m),
    fetchFullProductionRequest:async id=>{assert.equal(id,parent.id);return parent;},
    collectLibraryClassifyIds:r=>r.record_ids||[],crypto:{randomUUID:()=>"batch"},window:{confirm(){throw Error("Unexpected confirmation");}},
    updateIdeaDrawer:r=>{sandbox.activeIdea=r;},refreshIdeaListRow(){},
    refreshIdeaAfterPhotoMatch:()=>{throw Error("Draft web staging must not refresh or attach automatically");},
    api:async(path,options={})=>{
      const body=options.body?JSON.parse(options.body):null;calls.push({path,body});
      if(path==="/api/ideas/recIdea")return{record:{...held,library_asset_ids:changed?["recOther"]:held.library_asset_ids}};
      if(path==="/api/ideas/recIdea/web-photos")return missingReceipt?{}:{record_ids:["recWeb"]};
      if(path==="/api/production-requests/recDraft/assets/library"){
        const assets=body.media_asset_ids.map(media_asset_record_id=>({media_asset_record_id}));
        return{manual_draft_media_saved:true,idea:{...held,library_asset_ids:body.media_asset_ids},record:parent,assets};
      }
      throw Error("Unexpected route "+path);
    },
  };
  vm.createContext(sandbox);
  vm.runInContext([
    extract("ideaLinkId"),extract("ideaIdFromRequest"),extract("ideaIsPromoted"),extract("ideaHasProductionRequest"),
    oneLine("selectedVoOwnsSelection"),oneLine("candidateMediaUiAllowed"),extract("manualIdeaDraftId"),
    extract("verifiedManualIdeaMediaDraft"),extract("ideaWebPhotoMode"),extract("verifiedManualWebPhotoDraft"),
    extract("ideaWebPhotoName"),extract("sameOrderedIdeaMedia"),extract("manualDraftPickerReady"),extract("manualDraftPickerDirty"),
    extract("initializeManualDraftPicker"),extract("manualDraftPickerVisibleRows"),extract("stageManualWebPhotoSelection"),
    extract("mergeLibraryPickerItems"),asyncFunction("saveIdeaWebPhotos"),asyncFunction("saveManualDraftMedia"),
  ].join("\n"),sandbox);
  return {sandbox,calls,messages,picker,import:()=>vm.runInContext("saveIdeaWebPhotos()",sandbox),
    save:()=>vm.runInContext("saveManualDraftMedia(activeIdea)",sandbox)};
}

test("held Montrose web import is separately named, stages alongside saved Idea photos, then exact Save updates Draft without releasing hold",async()=>{
  const f=heldWebFixture();
  await f.import();
  assert.equal(f.calls.length,2,"only exact Idea validation and library import; no early draft mutation");
  assert.deepEqual(f.calls[1].body,{provider:"wikimedia",id:"123",content_profile_id:"recProfile",asset_name:"Montrose Birds 12"});
  assert.deepEqual([...f.sandbox.ideaLibrarySelected],["recMontrose","recWeb"]);
  assert.equal(f.sandbox.ideaLibraryWebImports.get("recWeb").name,"Montrose Birds 12");
  assert.deepEqual(f.sandbox.activeIdea.library_asset_ids,["recMontrose"]);
  assert.equal(f.picker.hidden,false);
  assert.equal(f.sandbox.ideaWebPhotos.saving,false);
  assert.ok(f.messages.some(m=>m.includes("Save image selection")));
  assert.equal(await f.save(),true);
  assert.deepEqual(f.calls[2].body.manual_idea_selection,{idea_id:"recIdea",profile_id:"recProfile",expected_media_ids:["recTrail"]});
  assert.deepEqual(f.calls[2].body.media_asset_ids,["recMontrose","recWeb"]);
  assert.equal(f.sandbox.activeIdea.is_on_hold,true);
  assert.equal(f.sandbox.activeIdea.production_mode,"manual");
  assert.deepEqual(f.sandbox.activeIdea.library_asset_ids,["recMontrose","recWeb"]);
});

test("held web import preserves already checked edits, not stale draft-only or deselected Idea photos",async()=>{
  const f=heldWebFixture({existingPicker:true});
  await f.import();
  assert.deepEqual([...f.sandbox.ideaLibrarySelected],["recManualChoice","recWeb"]);
  assert.equal(f.calls.length,2);
});

test("changed Idea or unconfirmed upload cannot stage an image or start production",async()=>{
  for(const options of [{changed:true},{missingReceipt:true}]){
    const f=heldWebFixture(options);
    await f.import();
    assert.equal(f.calls.length,options.changed?1:2);
    assert.equal(f.sandbox.ideaLibrarySelected.size,0);
    assert.equal(f.sandbox.ideaWebPhotos.saving,false);
    assert.equal(f.picker.hidden,true);
    assert.deepEqual(f.sandbox.activeIdea.library_asset_ids,["recMontrose"]);
  }
});

test("web photo launch and save do not depend on lifecycle release",()=>{
  assert.match(source,/webPhotosButton\.disabled = !ideaWebPhotoMode\(idea\)/);
  const save=asyncFunction("saveIdeaWebPhotos");
  assert.doesNotMatch(save,/\/assets\/library/);
  assert.match(save,/stageManualWebPhotoSelection\(draftIdea, draftRecord, saved,/);
});

test("held automatic 3080 has the same named web import staging route; released automatic remains fenced",()=>{
  const held={...idea,production_mode:"automatic",is_on_hold:true,studio_hold_at:"2027-01-01T02:44:24.193Z"};
  assert.equal(context.ideaWebPhotoMode(held),"draft");
  assert.equal(context.verifiedManualWebPhotoDraft(held,draft),true);
  assert.equal(context.ideaWebPhotoMode({...held,is_on_hold:false}),"");
  assert.equal(context.ideaWebPhotoMode({...held,studio_hold_at:null}),"");
  assert.equal(context.verifiedManualWebPhotoDraft(held,{...draft,status:"Submitted"}),false);
});
