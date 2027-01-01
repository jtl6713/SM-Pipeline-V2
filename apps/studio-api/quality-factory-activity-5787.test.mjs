import test from "node:test";
import assert from "node:assert/strict";
import {QUALITY_ACTIVITY_KEY,recordQualityFactoryActivity,readQualityFactoryActivity,mergeQualityFactoryActivity,summarizeQualityFactoryActivity,selectRetainedQualityCases,selectPositiveFactoryProjectionTargets} from "./quality-factory-activity-5787.mjs";
const at=Date.parse("2026-12-28T01:00:00Z"),id="recAAAAAAAAAAAAAA",other="recBBBBBBBBBBBBBB",contentId="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const item=(request_id=id,status="repair_required",stage="factory")=>({request_id,content_item_id:contentId,status,stage});
const obs=(rows,startedAt=at-10,settledAt=at,checked=true)=>({startedAt,settledAt,report:{status:"ok",checked_at:new Date(startedAt+1).toISOString(),scanned:rows.length,reports:rows,
 incomplete_count:rows.filter(r=>["repair_required","blocked"].includes(r.status)).length,verification_required_count:rows.filter(r=>r.status==="verification_required").length,findings:rows.map(()=>({ignored:"secret"}))},receipt:{status:checked?"checked":"unavailable",repair:{status:"repaired"}}});
test("actual scanned cases counted once, no raw findings nor synthetic independent closure",()=>{
 const s=mergeQualityFactoryActivity(null,obs([item()]),at);
 assert.equal(s.cases.length,1);
 assert.equal(s.lastScan.scanned,1);
 assert.equal(s.lastAttempt.repairStatus,"repaired");
 assert(!JSON.stringify(s).includes("secret"));
 const update=mergeQualityFactoryActivity(s,obs([item(other,"past_factory_review","complete")],at+10,at+20),at+20);
 assert.equal(update.cases.length,1);
 assert.equal(update.lastScan.priorFactoryReview,1);
 assert.equal(summarizeQualityFactoryActivity(update,at+20).retainedCases.independentExitProofConnected,false);
 const priorSeen=mergeQualityFactoryActivity(update,obs([item(id,"past_factory_review","complete")],at+30,at+40),at+40);
 assert.equal(priorSeen.cases.length,1);assert.equal(priorSeen.cases[0].lastStatus,"past_factory_review");
 assert.equal(priorSeen.cases[0].firstSeen,at-9);
});
test("unavailable/duplicate/stale attempts cannot imply clearance or refresh positive evidence",()=>{
 const s=mergeQualityFactoryActivity(null,obs([item()]),at);
 const no=mergeQualityFactoryActivity(s,obs([item(),item()],at+10,at+20),at+20);
 assert.equal(no.lastAttempt.status,"unavailable");
 assert.equal(no.lastScan.checkedAt,s.lastScan.checkedAt);
 assert.equal(no.cases.length,1);
 assert.deepEqual(summarizeQualityFactoryActivity(no,at+20).lastInvocation,{});
 assert.equal(mergeQualityFactoryActivity(no,obs([item(other)],at-5,at+30),at+30),null);
 assert.equal(summarizeQualityFactoryActivity(no,at+600021).status,"stale");
});
test("bounded capacity is visible; never silently evict previously retained identities",()=>{
 let s=null;
 for(let i=0;i<17;i++){
  const rows=Array.from({length:8},(_,j)=>item("rec"+String(i*8+j).padStart(14,"0")));
  s=mergeQualityFactoryActivity(s,obs(rows,at+i*100,at+i*100+20),at+i*100+20);
 }
 assert.equal(s.cases.length,128);assert.equal(s.coverageLimited,true);
 assert.equal(s.cases[0].requestId,"rec00000000000000");
 assert.equal(summarizeQualityFactoryActivity(s,at+1700).retainedCases.distinctRequests,128);
});
test("exact one fixed R2 key and conditional writes prevent lost updates",async()=>{
 let v=null,etag=null,writes=0;
 const b={async get(key){assert.equal(key,QUALITY_ACTIVITY_KEY);return v===null?null:{etag,size:v.length,json:async()=>JSON.parse(v)};},
  async put(key,value,opts){assert.equal(key,QUALITY_ACTIVITY_KEY);writes++;assert.deepEqual(opts.onlyIf,etag?{etagMatches:etag}:{etagDoesNotMatch:"*"});v=value;etag="etag"+writes;return {etag};}};
 assert.equal(await recordQualityFactoryActivity(b,obs([item()]),at),"recorded");
 assert.equal(await recordQualityFactoryActivity(b,obs([item(other)],at+1,at+3),at+3),"recorded");
 assert.equal((await readQualityFactoryActivity(b,at+3)).state.cases.length,2);
 assert.equal(await recordQualityFactoryActivity(b,obs([item()],at-100,at+5),at+5),"stale_or_invalid");
 assert.equal(writes,2);
});

test("only independently verified exact present render job evidence correlates to the current sample; never clears Quality cases",()=>{
 const outputId="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",claimId="cccccccc-cccc-cccc-cccc-cccccccccccc";
 const jobId="job-20261228010000-12345678-1234567890abcdef1234567890abcdef";
 const candidate={requestId:id,contentId,outputId,recordId:other,jobId};
 const result={status:"technical_verified",output_id:outputId,claim_id:claimId,job_id:jobId,reason:"independent_preview_sha256_match",preview_bytes_verified:true,publishing_authorized:false};
 const observation={...obs([item()]),technicalObservation:{result,at:at-10},technicalCandidates:[candidate,candidate]};
 const s=mergeQualityFactoryActivity(null,observation,at);
 assert.equal(s.technicalProofs.length,1);assert.equal(s.lastScan.currentSampleTechnicalOutputIds,1);
 assert.equal(s.cases.length,1);
 const summary=summarizeQualityFactoryActivity(s,at);
 assert.equal(summary.retainedTechnicalEvidence.uniqueOutputIds,1);assert.equal(summary.retainedTechnicalEvidence.creativeQaVerified,false);
 assert.equal(summary.retainedCases.independentExitProofConnected,false);
 const later={...obs([item(id,"past_factory_review","complete")],at+10,at+20),technicalCandidates:[{...candidate,jobId:jobId.replace("12345678","abcdef01")}]};
 const next=mergeQualityFactoryActivity(s,later,at+20);
 assert.equal(next.lastScan.currentSampleTechnicalOutputIds,0);assert.equal(next.cases.length,1);
 const fake=mergeQualityFactoryActivity(null,{...observation,technicalObservation:{result:{...result,preview_bytes_verified:false},at:at-10}},at);
 assert.equal(fake.technicalProofs.length,0);assert.equal(fake.lastScan.currentSampleTechnicalOutputIds,0);
});


test("last blocking observation survives subsequent healthy scans but a renewed issue supersedes it",()=>{
 const first=mergeQualityFactoryActivity(null,obs([item()]),at);
 const clearedStatus=mergeQualityFactoryActivity(first,obs([item(id,"past_factory_review","complete")],at+10,at+20),at+20);
 assert.equal(clearedStatus.cases[0].lastBlockingAt,at-9);
 assert.equal(clearedStatus.cases[0].lastSeen,at+11);
 assert.equal(clearedStatus.cases.length,1);
 const recurring=mergeQualityFactoryActivity(clearedStatus,obs([item(id,"repair_required","media")],at+30,at+40),at+40);
 assert.equal(recurring.cases[0].lastBlockingAt,at+31);
 assert.equal(recurring.cases[0].lastBlockingStage,"media");
 const old=structuredClone(first);delete old.cases[0].lastBlockingAt;delete old.cases[0].lastBlockingStage;
 assert.equal(mergeQualityFactoryActivity(old,obs([item(id,"past_factory_review","complete")],at+10,at+20),at+20).cases[0].lastBlockingAt,at-9);
});

test("retained exact case inspections walk the durable inventory, preserve absent and progressed cases",()=>{
 const s=mergeQualityFactoryActivity(null,obs([item(),item(other)]),at);
 const targets=selectRetainedQualityCases(s,1);assert.equal(targets[0].requestId,id);
 const next=mergeQualityFactoryActivity(s,{...obs([item(id,"past_factory_review","complete")],at+10,at+20),
   report:{...obs([item(id,"past_factory_review","complete")],at+10,at+20).report,scope:"exact_retained_quality_cases"},retainedTargets:targets},at+20);
 assert.equal(next.cases.length,2);assert.equal(next.cases[0].reinspectionStatus,"progress_requires_independent_proof");
 assert.equal(selectRetainedQualityCases(next,1)[0].requestId,other);
 const absent=obs([],at+30,at+40);
 const end=mergeQualityFactoryActivity(next,{...absent,report:{...absent.report,scope:"exact_retained_quality_cases"},retainedTargets:selectRetainedQualityCases(next,1)},at+40);
 assert.equal(end.cases[1].reinspectionStatus,"exact_identity_unverified");
 assert.equal(end.cases.length,2);assert.equal(summarizeQualityFactoryActivity(end,at+40).retainedCases.exactReinspectionRemaining,0);
 assert.equal(selectRetainedQualityCases(end,1)[0].requestId,id);
});
test("fair complete sweep covers 81 distinct retained cases without expanding per-tick budget",()=>{
 let s=null;
 for(let i=0;i<81;i+=8){const rows=Array.from({length:Math.min(8,81-i)},(_,j)=>item("rec"+String(i+j).padStart(14,"0")));
  s=mergeQualityFactoryActivity(s,obs(rows,at+i*100,at+i*100+20),at+i*100+20);}
 let observed=new Set();
 for(let i=0;i<14&&observed.size<81;i++){
  const targets=selectRetainedQualityCases(s,i%2===0?4:8);
  targets.forEach(t=>observed.add(t.requestId));const invocation=obs(targets.map(t=>item(t.requestId)),at+10000+i*100,at+10020+i*100);
  s=mergeQualityFactoryActivity(s,{...invocation,report:{...invocation.report,scope:"exact_retained_quality_cases"},retainedTargets:targets},at+10020+i*100);
 }
 assert.equal(observed.size,81);assert.equal(s.cases.length,81);
 assert.equal(summarizeQualityFactoryActivity(s,at+12000).retainedCases.exactReinspectionRemaining,0);
});

test("new positive Factory receipt prioritizes one retained exact canonical request before history cooldown",()=>{
 const state={cases:[{requestId:id,contentId,firstSeen:at-10000,lastBlockingAt:at-6000,lastReinspectionAt:at-5000},
  {requestId:other,contentId,firstSeen:at-20000,lastReinspectionAt:at-2000}]};
 const projection={schema:1,source:"authenticated_factory_desk_needs_eyes",observedAt:at-1000,positiveCount:2,sample:[
  {recordId:"recCCCCCCCCCCCCCC",requestId:id,outputNumber:1,rowUpdatedAt:at-1500},
  {recordId:"recDDDDDDDDDDDDDD",requestId:other,outputNumber:2,rowUpdatedAt:at-1500}]};
 assert.deepEqual(selectPositiveFactoryProjectionTargets(state,projection,at),[{requestId:id,contentId}]);
 const checked={cases:state.cases.map(c=>({...c,lastReinspectionAt:at}))};
 assert.deepEqual(selectPositiveFactoryProjectionTargets(checked,projection,at),[]);
 assert.deepEqual(selectPositiveFactoryProjectionTargets(state,{...projection,sample:[]},at),[]);
 assert.deepEqual(selectPositiveFactoryProjectionTargets({cases:[state.cases[0],{...state.cases[0],contentId:"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}]},projection,at),[]);
 assert.deepEqual(selectPositiveFactoryProjectionTargets({cases:[state.cases[0]],governance:{independentVerification:{factory:{milestones:[{requestId:id,contentId,factoryVisibilityVerified:true,verifiedAt:at}]}}}},projection,at),[]);
});

test("Overdue active Production cases skip the historical 24h cooldown, exact identity only",async()=>{
 const {selectOverdueProductionCases}=await import("./quality-factory-activity-5787.mjs");
 const time=Date.parse("2027-01-01T16:00:00Z");
 const a={requestId:"recAAAAAAAAAAAAAA",contentId:"aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",firstSeen:time-8*3600000,lastStatus:"repair_required",lastStage:"produce",lastReinspectionAt:time-2*3600000};
 const b={...a,requestId:"recBBBBBBBBBBBBBB",lastReinspectionAt:time-1*3600000};
 const c={...a,requestId:"recCCCCCCCCCCCCCC",lastStage:"factory"};
 assert.deepEqual(selectOverdueProductionCases({cases:[b,c,a]},time).map(c=>c.requestId),[a.requestId,b.requestId]);
 assert.equal(selectOverdueProductionCases({cases:[{...a,lastReinspectionAt:time-5*60000},c]},time).length,0);
 assert.equal(selectOverdueProductionCases({cases:[a,{...a,contentId:"bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb"}]},time).length,0);
});
