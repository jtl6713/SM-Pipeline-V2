import test from "node:test";
import assert from "node:assert/strict";
import {candidateMediaEligible,candidateRequiresNewMedia,candidateAssetIsNew,candidateMediaPatch,candidateMediaIds,validateCandidateSelection,candidateWatchState} from "./idea-candidate-media.mjs";
for(const profile of ["recChicago","recLA","recMiami","recNewYork"]) {
  for(const mode of ["manual","automatic"]) test(profile+" "+mode+" held candidate media is independent of lifecycle",()=>{
    const fields={Candidate_Status:"On Hold",Studio_Production_Source:"idea",Studio_Production_Mode:mode,Content_Profile:[profile],Studio_Photo_Wait_Status:"Not Needed",Production_Config_Notes:"owner brief"};
    assert.equal(candidateMediaEligible(fields),true);
    const patch=candidateMediaPatch(fields,["recPhoto"]);
    assert.deepEqual(Object.keys(patch),["Production_Config_Notes"]);
    assert.deepEqual(candidateMediaIds({...fields,...patch}),["recPhoto"]);
    assert.equal(fields.Candidate_Status,"On Hold");
    assert.equal(fields.Studio_Production_Mode,mode);
    const upload=candidateMediaPatch({...fields,...patch},["recPhoto","recNew"],{uploaded:true});
    assert.deepEqual(candidateMediaIds({...fields,...upload}),["recPhoto","recNew"]);
  });
}
test("promoted, rejected and dedicated flows are locked",()=>{
  for(const fields of [{Candidate_Status:"Rejected"},{Candidate_Status:"Approved"},{Candidate_Status:"Generated",Studio_Production_Source:"script_a_short"},{Candidate_Status:"Generated",Promoted_Content_Record_ID:"recContent"}]) assert.equal(candidateMediaEligible(fields),false);
});
test("acquisition brief rejects old or unknown intake; newly linked upload stays eligible",()=>{
  const fields={Candidate_Title:"Shining Beyond Downtown",Candidate_Status:"On Hold",Create_Date:"2026-11-27T12:00:00Z"};
  assert.equal(candidateRequiresNewMedia(fields),true);
  assert.equal(candidateAssetIsNew(fields,{id:"recOld",fields:{Intake_Date:"2026-11-26T12:00:00Z"}}),false);
  assert.equal(candidateAssetIsNew(fields,{id:"recUnknown",fields:{}}),false);
  assert.equal(candidateAssetIsNew({...fields,Studio_Candidate_Upload_Ids:["recNew"]},{id:"recNew",fields:{}}),true);
});
test("selection validation and existing photo-workflow ownership",()=>{
  assert.deepEqual(validateCandidateSelection(["recOne","recOne"]),["recOne"]);
  assert.throws(()=>validateCandidateSelection(["bad"]));
  assert.throws(()=>candidateMediaPatch({Candidate_Status:"Generated",Studio_Matched_Media_Assets:["recOwned"]},[]));
  assert.deepEqual(candidateWatchState({}),{enabled:false});
});
