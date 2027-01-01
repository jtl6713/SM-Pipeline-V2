import test from "node:test";
import assert from "node:assert/strict";
import { manualDraftSelectionInput, assertManualDraftOwner, exactManualDraftManifest, manualDraftMediaIds } from "./manual-draft-library-selection.mjs";

const scope = {ideaId:"recIdea", profileId:"recProfile", selected:["recMontrose"], expected:["recTrail"]};
const idea = {id:"recIdea",fields:{Content_Profile:["recProfile"], "Production Requests":["recDraft"], Studio_Production_Mode:"manual", Studio_Production_Source:"idea", Candidate_Status:"On Hold", Studio_Hold_At:"2026-12-31"}};
const draft={id:"recDraft",fields:{Idea_Candidate:["recIdea"],Request_Status:"Draft",Active:true}};
const old={id:"oldMaster",media_asset_record_id:"recTrail",google_drive_file_id:"driveTrail",source:"idea_photo_wait",order:1};
const replacement={id:"newMaster",media_asset_record_id:"recMontrose",google_drive_file_id:"driveMontrose",source:"library",order:2};

test("held manual Draft can curate exact checked photos; the lifecycle hold is not a release",()=>{
  assert.deepEqual(assertManualDraftOwner(idea,draft,[old],scope),["recTrail"]);
  const before=structuredClone(idea);
  const checked=exactManualDraftManifest([old],[replacement],scope.selected);
  assert.deepEqual(manualDraftMediaIds(checked),["recMontrose"]);
  assert.equal(checked[0].order,1);
  assert.deepEqual(idea,before);
  assert.equal(old.google_drive_file_id,"driveTrail");
});

test("selection applies both additions and removals; retained master identity and metadata survive",()=>{
  const keep={id:"keep",media_asset_record_id:"recKeep",google_drive_file_id:"drive",focal_point:"left",order:3};
  const selected=["recKeep","recMontrose"];
  assert.deepEqual(exactManualDraftManifest([old,keep],[replacement],selected),
    [{...keep,order:1},{...replacement,order:2}]);
  assert.deepEqual(exactManualDraftManifest([old],[],[]),[]);
  assert.throws(()=>exactManualDraftManifest([old],[],["recMontrose"]),/not all checked images/i);
});

test("scope rejects stale and ambiguous ownership and started production",()=>{
  for(const fields of [{Studio_Production_Mode:"automatic"},{Content_Profile:["recOther"]},{"Production Requests":["recDraft","recOther"]},{Promoted_Content_Record_ID:"recContent"},{Studio_Selected_VO_Pending:{status:"queued"}}])
    assert.throws(()=>assertManualDraftOwner({...idea,fields:{...idea.fields,...fields}},draft,[old],scope),/no longer editable/);
  for(const fields of [{Request_Status:"Ready"},{Submitted_At:"now"},{Promoted_Content_Item:["recContent"]},{Active:false}])
    assert.throws(()=>assertManualDraftOwner(idea,{...draft,fields:{...draft.fields,...fields}},[old],scope),/no longer editable/);
  assert.throws(()=>assertManualDraftOwner(idea,draft,[{...old,media_asset_record_id:"recOther"}],scope),/changed/);
  assert.throws(()=>assertManualDraftOwner(idea,draft,[{...old,r2_key:"pending"}],scope),/non-library/);
  // Retry after a partial projection failure reconciles the same exact selection.
  assert.deepEqual(assertManualDraftOwner(idea,draft,[replacement],scope),scope.selected);
});

test("bounded strict IDs, including an explicit empty selection",()=>{
  const manual_idea_selection={idea_id:"recIdea",profile_id:"recProfile",expected_media_ids:["recTrail"]};
  assert.deepEqual(manualDraftSelectionInput({manual_idea_selection,media_asset_ids:[]}).selected,[]);
  for(const ids of [["recA","recA"],["bogus"],Array.from({length:51},(_,i)=>"rec"+i)])
    assert.throws(()=>manualDraftSelectionInput({manual_idea_selection,media_asset_ids:ids}),/50 distinct/);
});

test("3080 held Automatic Production accepts only an exact current ordinary photo Draft",()=>{
  const held={...idea,fields:{...idea.fields,Studio_Production_Mode:"automatic",Studio_Hold_At:"2027-01-01T02:44:24.193Z"}};
  const parent={...draft,fields:{...draft.fields,Production_Notes:"origin=autonomous"}};
  const master={...old,media_kind:"photo",mime_type:"image/jpeg"};
  const s={...scope,expectedHoldAt:held.fields.Studio_Hold_At};
  assert.deepEqual(assertManualDraftOwner(held,parent,[master],s),scope.expected);
  for(const fields of [{Candidate_Status:"Generated"},{Studio_Hold_At:null},{Studio_Hold_At:"another hold"},{Studio_Production_Source:"script_a_short"}])
    assert.throws(()=>assertManualDraftOwner({...held,fields:{...held.fields,...fields}},parent,[master],s),/no longer editable/);
  assert.throws(()=>assertManualDraftOwner(held,parent,[master],scope),/no longer editable/);
  assert.throws(()=>assertManualDraftOwner(held,{...parent,fields:{...parent.fields,Production_Notes:"origin=other"}},[master],s),/no longer editable/);
  assert.throws(()=>assertManualDraftOwner(held,parent,[{...master,media_kind:"video",mime_type:"video/mp4"}],s),/non-library/);
  assert.throws(()=>assertManualDraftOwner(held,parent,[{...master,media_asset_record_id:"recStale"}],s),/changed/);
  assert.equal(manualDraftSelectionInput({manual_idea_selection:{idea_id:"recIdea",profile_id:"recProfile",expected_media_ids:["recTrail"]},media_asset_ids:["recMontrose"],expected_hold_at:s.expectedHoldAt}).expectedHoldAt,s.expectedHoldAt);
});
