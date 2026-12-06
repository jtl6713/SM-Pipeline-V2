import test from "node:test";
import assert from "node:assert/strict";
import {candidatePhotoWatchEligible,newCandidatePhotoWatch} from "./candidate-photo-watch-default.mjs";
const fields={Candidate_Status:"Generated",Production_Content_Type:"Carousel"};
const now="2026-11-29T00:00:00.000Z";
for(const status of ["Generated","Sent for Review","Tune Requested","On Hold"]) {
  test("new photo idea defaults on independently of lifecycle: "+status,()=>{
    const input={...fields,Candidate_Status:status};
    assert.deepEqual(newCandidatePhotoWatch(input,{creating:true,now}),{enabled:true,started_at:now,last_scan_at:null,status:"waiting",match_ids:[]});
    assert.equal(input.Candidate_Status,status);
  });
}
test("acquisition hold with no format is eligible",()=>{
  assert.equal(candidatePhotoWatchEligible({Candidate_Status:"On Hold",Asset_Readiness:"Needs new media",Candidate_Title:"Shining Beyond Downtown"}),true);
});
test("ordinary photo short eligible, dedicated/nonphoto ineligible",()=>{
  assert.equal(candidatePhotoWatchEligible({...fields,Production_Content_Type:"Vertical Short Video",Studio_Photo_Wait_Status:"Waiting"}),true);
  for(const source of ["script_a_short","vibe_cut","finished_video"]) assert.equal(candidatePhotoWatchEligible(fields,source),false);
  for(const patch of [{Production_Content_Type:"Longform Video"},{Production_Content_Type:"Vertical Short Video"},{Production_Config_Notes:"[story-first-production.1]"},{Production_Config_Notes:"[automatic-ez-intake.1]"},{Candidate_Status:"Approved"},{Promoted_Content_Record_ID:"recA"},{"Production Requests":["recB"]}]) assert.equal(candidatePhotoWatchEligible({...fields,...patch}),false);
});
test("explicit opt-out, existing identity, edit and QA test do not initialize",()=>{
  for(const [f,options] of [[{...fields,Studio_Candidate_Photo_Watch:{enabled:false}},{creating:true}],[fields,{creating:true,existing:true}],[fields,{creating:false}],[{...fields,Test_Run_ID:"test"},{creating:true}]]) assert.equal(newCandidatePhotoWatch(f,options),null);
});

test("queued confirmed selection suspends discovery even for a previously enabled watch",()=>{
  assert.equal(candidatePhotoWatchEligible({...fields,Studio_Selected_VO_Pending:{status:"queued"},Studio_Candidate_Photo_Watch:{enabled:true}}),false);
  assert.equal(candidatePhotoWatchEligible({...fields,Studio_Selected_VO_Pending:{status:"blocked"}}),true);
});
