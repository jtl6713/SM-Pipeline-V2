import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const source=fs.readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const fn=name=>{const start=source.indexOf("  function "+name+"(");assert.ok(start>=0,name);const end=source.indexOf("\n  }",start);return source.slice(start,end+4);};
const oneLine=name=>source.match(new RegExp("  function "+name+"\\([^\\n]+"))[0];
const idea={id:"recIdea",is_on_hold:true,production_mode:"manual",production_source:"idea",production_request_links:["recDraft"],library_asset_ids:["recMontrose"],library_asset_kinds:{recMontrose:"photo"}};
const draft={id:"recDraft",idea_record_id:"recIdea",idea_candidate_links:["recIdea"],status:"Draft",active:true,promoted_content_item_links:[]};
const context=vm.createContext({activeIdea:idea,ideaLibraryDraftBaseline:{ideaId:idea.id,requestId:"recDraft",ids:["recTrail"]},ideaLibrarySelected:new Set(["recMontrose"]),ideaAssignedDraftSnapshotId:"recDraft",ideaAssignedAssetRows:()=>[{id:"recMontrose",media_kind:"photo"},{id:"recTrail",media_kind:"photo"}]});
vm.runInContext([fn("ideaLinkId"),fn("ideaIdFromRequest"),fn("ideaIsPromoted"),oneLine("selectedVoOwnsSelection"),fn("sameOrderedIdeaMedia"),fn("manualIdeaDraftId"),fn("verifiedManualIdeaMediaDraft"),fn("manualDraftPickerReady"),fn("manualDraftPickerDirty"),fn("ideaDrawerMediaView"),fn("ideaAssignedMediaCounts")].join("\n"),context);
test("held manual Draft uses save-only and preserves operator's selected Idea versus stale Draft",()=>{
  assert.equal(context.manualIdeaDraftId(idea),"recDraft");
  assert.equal(context.verifiedManualIdeaMediaDraft(idea,draft),true);
  assert.equal(context.manualDraftPickerDirty(idea),true);
  assert.equal(context.manualIdeaDraftId({...idea,production_mode:"automatic"}),"");
  assert.equal(context.verifiedManualIdeaMediaDraft(idea,{...draft,status:"Ready"}),false);
  assert.match(source,/manualDraft \? "Save image selection"/);
  assert.match(source,/if \(manualIdeaDraftId\(activeIdea\)\) \{\s*await saveManualDraftMedia\(activeIdea\);\s*return;/);
});
test("visible gallery and progress count use the same distinct actual assigned media",()=>{
  const view=context.ideaDrawerMediaView(idea);
  assert.equal(context.ideaAssignedMediaCounts(view).count,2);
  assert.equal(context.ideaAssignedMediaCounts(idea).count,1);
  assert.deepEqual(Array.from(view.library_asset_ids),["recMontrose","recTrail"]);
  assert.deepEqual(idea.library_asset_ids,["recMontrose"]);
});
test("bottom Save changes uses the exact media save instead of silently assigning only idea links",()=>{
  assert.match(source,/if \(manualDraft && manualDraftPickerDirty\(\)\) \{\s*if \(!await saveManualDraftMedia\(activeIdea\)\) return;/);
  assert.match(source,/manual_idea_selection: \{ idea_id: idea.id, profile_id: profileId, expected_media_ids: ids \}/);
});

test("3080 held automatic ordinary Draft uses save-only, without switching Production mode",()=>{
  const held={...idea,production_mode:"automatic",studio_hold_at:"2027-01-01T02:44:24.193Z"};
  assert.equal(context.manualIdeaDraftId(held),"recDraft");
  assert.equal(context.verifiedManualIdeaMediaDraft(held,draft),true);
  assert.equal(context.manualIdeaDraftId({...held,is_on_hold:false}),"");
  assert.equal(context.manualIdeaDraftId({...held,studio_hold_at:null}),"");
  assert.equal(context.verifiedManualIdeaMediaDraft(held,{...draft,status:"Submitted"}),false);
  assert.match(source,/!candidateMediaUiAllowed\(idea\) && !manualIdeaDraftId\(idea\) \? \["useExistingLibraryButton", "ideaLibraryContinueButton"\]/);
  assert.match(source,/expected_hold_at: idea\.studio_hold_at/);
});

test("held automatic selection never uses the ordinary editor read or write route",async()=>{
  const start=source.indexOf("  async function fetchFullProductionRequest(");
  const end=source.indexOf("\n  }",start)+4;
  const calls=[];
  context.URLSearchParams=URLSearchParams;
  context.api=async(path)=>{calls.push(path);return {record:draft};};
  vm.runInContext(source.slice(start,end),context);
  const held={...idea,production_mode:"automatic",studio_hold_at:"2027-01-01T02:44:24.193Z",content_profile_links:["recProfile"]};
  await context.fetchFullProductionRequest(draft.id,held);
  assert.match(calls[0],/^\/api\/ideas\/recIdea\/held-draft-media\/recDraft\?/);
  assert.match(calls[0],/expected_hold_at=2027-01-01/);
  await context.fetchFullProductionRequest(draft.id,idea);
  assert.equal(calls[1],"/api/production-requests/recDraft");
  assert.match(source,/const path = idea.production_mode === "automatic"\s*\? `\/api\/ideas\/\$\{encodeURIComponent\(idea.id\)\}\/held-draft-media/);
});

test("a newly held automatic Draft permits explicit confirmation of already-matching photos",()=>{
  const held={...idea,production_mode:"automatic",studio_hold_at:"new-hold",held_selection_confirmation_required:true};
  context.ideaLibraryDraftBaseline={ideaId:idea.id,requestId:"recDraft",ids:["recMontrose"]};
  context.ideaLibrarySelected=new Set(["recMontrose"]);
  assert.equal(context.manualDraftPickerDirty(held),true);
  assert.equal(context.manualDraftPickerDirty({...held,held_selection_confirmation_required:false}),false);
  assert.equal(context.manualDraftPickerDirty({...held,is_on_hold:false}),false);
  assert.equal(context.manualDraftPickerDirty({...idea,held_selection_confirmation_required:true}),false);
});
