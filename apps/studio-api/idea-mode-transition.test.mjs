import test from "node:test";
import assert from "node:assert/strict";
import {modeTransitionInput, ordinaryModeChoiceEligible, modeTransitionJobIdle, transitionIdeaMode} from "./idea-mode-transition.mjs";
const ideaId="rec12345678901234",profileId="recProfile1234567",actor="recActor123456789",revision="2026-11-29T00:00:00Z";
const base={Candidate_Status:"Generated",Content_Profile:[profileId],Production_Content_Type:"Carousel"};
test("manual choice preserves acquisition hold; automatic cannot release it",()=>{
 const held={...base,Candidate_Status:"On Hold",Asset_Readiness:"Needs new media"};
 assert.equal(ordinaryModeChoiceEligible(held,"manual"),true);
 assert.equal(ordinaryModeChoiceEligible(held,"automatic"),false);
});
test("ordinary source only, no promoted/request links or dedicated input",()=>{
 assert.equal(ordinaryModeChoiceEligible(base,"automatic"),true);
 for(const fields of [{...base,Studio_Production_Source:"vibe_cut"},{...base,Production_Config_Notes:"origin=az-finished-video"},{...base,"Production Requests":[ideaId]},{...base,Candidate_Status:"Approved"}])
  assert.equal(ordinaryModeChoiceEligible(fields,"manual"),false);
});
test("strict transition request; no injected owner or release flag",()=>{
 const body={content_profile_id:profileId,production_mode:"manual",expected_revision:revision};
 assert.deepEqual(modeTransitionInput(body),{profileId,mode:"manual",revision});
 assert.throws(()=>modeTransitionInput({...body,release_hold:true}));
 assert.throws(()=>modeTransitionInput({...body,expected_revision:""}));
});
test("active or uncertain job states never permit mode transitions",()=>{
 for(const status of ["queued","retry_wait","running","awaiting_review","unknown"])assert.equal(modeTransitionJobIdle({status}),false);
 assert.equal(modeTransitionJobIdle({status:"completed",owner:"stale"}),false);
 assert.equal(modeTransitionJobIdle(null),true);
});
function fixture(overrides={}){
 const calls=[];
 const input={profileId,mode:"manual",revision};
 const args={input,ideaId,actor,token:"token",claim:async()=>{calls.push("claim");return {admitted:true}},
 load:async()=>({id:ideaId,fields:base,revision}),readJob:async()=>null,
 renew:async()=>({admitted:true}),release:async()=>{calls.push("release")},
 commit:async()=>{calls.push("commit");return {idea_id:ideaId,profile_id:profileId,production_mode:"manual",revision,audit_id:"audit"}},
 ...overrides};
 return {args,calls};
}
test("mode receipt only after shared lease, fresh revision and exact audited commit",async()=>{
 const {args,calls}=fixture();assert.equal((await transitionIdeaMode(args)).audit_id,"audit");
 assert.deepEqual(calls,["claim","commit","release"]);
});
test("stale revision, active job and lost lease do not commit",async()=>{
 for(const overrides of [{load:async()=>({id:ideaId,fields:base,revision:"other"})},{readJob:async()=>({status:"running"})},{renew:async()=>({admitted:false})}]){
  const {args,calls}=fixture(overrides);await assert.rejects(transitionIdeaMode(args));assert.deepEqual(calls,["claim","release"]);
 }
});
test("unconfirmed commit never retries",async()=>{
 let writes=0;const {args,calls}=fixture({commit:async()=>{writes++;return null}});
 await assert.rejects(transitionIdeaMode(args),/receipt/);assert.equal(writes,1);assert.deepEqual(calls,["claim","release"]);
});
