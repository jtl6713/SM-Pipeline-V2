import test from "node:test";
import assert from "node:assert/strict";
import {recordFactoryBoundaryActivity,readFactoryBoundaryActivity,summarizeFactoryBoundaryActivity,FACTORY_ACTIVITY_KEY} from "./factory-boundary-activity-5787.mjs";
const at=Date.parse("2026-12-28T01:00:00Z");
const rec=c=>"rec"+c.repeat(14);
const job=(requestId=rec("A"),ids=[rec("B"),rec("C")],verifiedAt=at-1)=>({
 status:"completed",stage:"awaiting_final_approval",completed_reason:"awaiting_final_approval",plan_check_reason:"all_planned_outputs_factory_ready",
 idea_id:rec("I"),profile_id:rec("P"),production_request_id:requestId,expected_output_count:ids.length,output_count:ids.length,
 missing_output_routes:[],pending_output_routes:[],factory_boundary_receipt:{schema:"studio.factory-boundary.1",source:"complete_saved_plan_readback",
 idea_id:rec("I"),profile_id:rec("P"),request_id:requestId,output_ids:ids,verified_at:new Date(verifiedAt).toISOString()}});
function bucket(){
 let body=null,etag=null,writes=0;
 return {async get(k){assert.equal(k,FACTORY_ACTIVITY_KEY);return body===null?null:{etag,size:body.length,json:async()=>JSON.parse(body)}},
  async put(k,value,opts){assert.equal(k,FACTORY_ACTIVITY_KEY);assert.deepEqual(opts.onlyIf,etag?{etagMatches:etag}:{etagDoesNotMatch:"*"});body=value;etag="e"+(++writes);return {etag}},writes:()=>writes};
}
test("only exact complete saved-plan evidence creates actual Factory boundary activity",async()=>{
 const b=bucket(),j=job();
 for(const bad of [{...j,factory_boundary_receipt:null},{...j,status:"awaiting_review"},{...j,output_count:1},
  {...j,pending_output_routes:["x"]},{...j,factory_boundary_receipt:{...j.factory_boundary_receipt,request_id:rec("X")}},
  job(rec("X"),[rec("Y"),rec("Y")]),job(rec("X"),[rec("Y")],at+1)])assert.equal(await recordFactoryBoundaryActivity(b,bad,at),"unverified");
 assert.equal(b.writes(),0);
 assert.equal(await recordFactoryBoundaryActivity(b,j,at),"recorded");
 assert.equal(await recordFactoryBoundaryActivity(b,j,at),"already_recorded");
 assert.equal(b.writes(),1);
 const state=(await readFactoryBoundaryActivity(b,at)).state;
 const report=summarizeFactoryBoundaryActivity(state,{cases:[{requestId:rec("A"),lastSeen:at-2}]},at);
 assert.equal(report.distinctRequests,1);assert.equal(report.uniqueOutputIds,2);assert.equal(report.observedQualityRequestsWithLaterBoundaryReadback,1);
 assert.equal(report.creativeQaVerified,false);assert.equal(report.independentFactoryRuntimeVerified,false);
});
test("proof refresh replaces same request, output counts are distinct IDs not retries",async()=>{
 const b=bucket();
 assert.equal(await recordFactoryBoundaryActivity(b,job(),at),"recorded");
 assert.equal(await recordFactoryBoundaryActivity(b,job(rec("A"),[rec("B"),rec("D")],at),at),"recorded");
 assert.equal(await recordFactoryBoundaryActivity(b,job(rec("E"),[rec("D"),rec("F")],at),at),"recorded");
 const state=(await readFactoryBoundaryActivity(b,at)).state;
 assert.equal(state.proofs.length,2);
 const summary=summarizeFactoryBoundaryActivity(state,{cases:[{requestId:rec("A"),lastSeen:at+10}]},at);
 assert.equal(summary.uniqueOutputIds,3);assert.equal(summary.observedQualityRequestsWithLaterBoundaryReadback,0);
});

test("independent technical and later saved-plan evidence correlate only exact unique outputs, never creative clearance",async()=>{
 const b=bucket();assert.equal(await recordFactoryBoundaryActivity(b,job(),at),"recorded");
 const state=(await readFactoryBoundaryActivity(b,at)).state;
 const shared={requestId:rec("A"),recordId:rec("B"),verifiedAt:at-2};
 const report=summarizeFactoryBoundaryActivity(state,{lastScan:{technicalMatches:[shared,shared,{...shared,requestId:rec("X")},{...shared,recordId:rec("C"),verifiedAt:at}]}},at);
 assert.equal(report.technicalAndSavedPlanOutputIds,1);assert.equal(report.creativeQaVerified,false);assert.equal(report.independentFactoryRuntimeVerified,false);
});


test("later benign scan does not erase independently observed Factory boundary corroboration; a recurrence does",async()=>{
 const b=bucket();assert.equal(await recordFactoryBoundaryActivity(b,job(),at),"recorded");
 const state=(await readFactoryBoundaryActivity(b,at)).state;
 const c={requestId:rec("A"),firstSeen:at-10,lastBlockingAt:at-2,lastSeen:at,lastStatus:"past_factory_review"};
 const summary=summarizeFactoryBoundaryActivity(state,{cases:[c]},at);
 assert.equal(summary.observedQualityRequestsWithLaterBoundaryReadback,1);
 assert.equal(summary.creativeQaVerified,false);
 assert.equal(summarizeFactoryBoundaryActivity(state,{cases:[{...c,lastBlockingAt:at,lastStatus:"repair_required"}]},at).observedQualityRequestsWithLaterBoundaryReadback,0);
 assert.equal(summarizeFactoryBoundaryActivity(state,{cases:[{...c,lastBlockingAt:at+1}]},at).observedQualityRequestsWithLaterBoundaryReadback,0);
});
