import test from "node:test";
import assert from "node:assert/strict";
import {mergeDailyJudyAcceptance,recordDailyJudyAcceptance} from "./quality-acceptance-ledger-5787.mjs";
const start=Date.parse("2027-01-02T05:10:00Z"),rid="recAAAAAAAAAAAAAA",idea="recBBBBBBBBBBBBBB",profile="recCCCCCCCCCCCCCC";
function state(at=start){
 const event={idea_id:idea,profile_id:profile,selection_revision:"r1",source:"library_selection_ready",request_id:rid,armed_at:new Date(start-30000).toISOString(),
  entered_production_at:new Date(start-10000).toISOString(),elapsed_ms:20000,status:"within_60s"};
 return {lastAttempt:{startedAt:at-1000,settledAt:at,status:"checked"},cases:[{requestId:rid,reinspectionStatus:"progress_requires_independent_proof"}],
  coverageLimited:false,governance:{checkedAt:at,owner:"quality_agent",scope:"all_four_profiles",agents:Array.from({length:5},(_,i)=>({id:"o"+i,status:"observed"})),
  stages:Array.from({length:12},(_,i)=>({id:"s"+i,status:"attention_required",count:1})),admission:{eventDriven:{cases:[event],coverageLimited:false}},
  independentVerification:{factory:{milestones:[{requestId:rid,verifiedAt:at,outputCount:6,factoryVisibilityVerified:true}]},
   publication:{verified:[{id:rid,disposition:"published",checkedAt:at-100,verifiedAt:at}],remainingDistinctOutputs:1}}}};
}
test("natural Chicago day keeps unique evidence across cycles, never commercial clearance",()=>{
 const a=mergeDailyJudyAcceptance(null,state());assert.equal(a.day,"2027-01-01");assert.equal(a.cycles,1);
 assert.equal(a.factory[0].factoryWithin30MinutesProven,true);assert.equal(a.admission.length,1);
 const b=mergeDailyJudyAcceptance(a,state(start+1000));assert.equal(b.cycles,2);assert.equal(b.admission.length,1);assert.equal(b.publication.length,1);
 assert.deepEqual(b.opening,a.opening);assert.equal(b.wholeRequestClearance,false);assert.equal(b.commercialAcceptance,false);
 assert.equal(mergeDailyJudyAcceptance(b,state(start)),null);
 const stale=state(start+2000);stale.governance.checkedAt=start;assert.equal(mergeDailyJudyAcceptance(b,stale),null);
});
test("daily sink uses exact day, conditional private put and no additional work",async()=>{
 let obj=null;const calls=[];
 const bucket={async get(k){calls.push(k);return obj?{etag:"one",size:JSON.stringify(obj).length,json:async()=>obj}:null;},
  async put(k,body,opt){calls.push(k);assert.equal(opt.onlyIf.etagDoesNotMatch??opt.onlyIf.etagMatches,obj?"one":"*");obj=JSON.parse(body);return {}; }};
 assert.equal(await recordDailyJudyAcceptance(bucket,state()),"recorded");
 assert.equal(await recordDailyJudyAcceptance(bucket,state(start+1000)),"recorded");
 assert.equal(obj.cycles,2);assert.equal(new Set(calls).size,1);assert.ok(calls[0].endsWith("/2027-01-01.json"));
});
