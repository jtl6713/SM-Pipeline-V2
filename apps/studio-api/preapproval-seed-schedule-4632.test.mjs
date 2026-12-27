import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
const start=source.indexOf("    // #4632: A fresh, held preapproval recovery seed");
const end=source.indexOf("    if (atomicSeedHasScheduleMutation && po?.id) {",start);
assert.ok(start>=0 && end>start);
const code=source.slice(start,end);

async function run({changes={}, rowChanges={}, failRead=false}={}){
  let reads=0;
  const fresh={id:"new",fields:{
    Production_Request_Output:["destination"],Content_Item:["parent"],
    Platform:"Facebook",Studio_Output_Type:"Reel",Do_Not_Publish:true,
    Auto_Publish_Enabled:false,Review_Status:"Pending Review",Publish_Status:"Not Ready",
    ...rowChanges
  }};
  const context={
    atomicSeedHasScheduleMutation:true,atomicSeedVacate:true,
    options:{recoveryHold:true},onlyMissing:true,finishedVideo:false,
    studioIsAzFinishedVideo:()=>false,productionRequestRevisionOpen:()=>false,
    requestRecord:{fields:{Production_Notes:"origin=autonomous"}},
    f:(row,key)=>row?.fields?.[key],arrayOrEmpty:x=>Array.isArray(x)?x:[],
    createdNewPlatformOutput:true,newlyCreatedOutputId:"new",po:{id:"new"},
    seed:{Do_Not_Publish:true,Auto_Publish_Enabled:false},
    env:{},STUDIO_PLATFORM_OUTPUT_TABLE:"outputs",
    outputRow:{id:"destination"},parent:{id:"parent"},
    effective:{platform:"Facebook",output_type:"Reel"},sourcePackage:{status:"Ready"},deferredScheduleMessage:"",
    airtableFetch:async()=>{reads++;if(failRead)throw Error("read unavailable");return fresh;},
    ...changes
  };
  await runInNewContext("(async()=>{"+code+"})()",context);
  return {needsSchedule:context.atomicSeedHasScheduleMutation,reads,message:context.deferredScheduleMessage};
}
test("fresh held unscheduled exact seed proceeds without scheduler",async()=>{
  const result=await run();
  assert.equal(result.needsSchedule,false);assert.equal(result.reads,1);
  assert.match(result.message,/no schedule to vacate/);
});
test("existing seed, different keeper, revision, test, finished and non-autonomous retain scheduler",async()=>{
  for(const changes of [
    {createdNewPlatformOutput:false},
    {newlyCreatedOutputId:"different"},
    {studioIsAzFinishedVideo:()=>true},
    {finishedVideo:true},
    {productionRequestRevisionOpen:()=>true},
    {requestRecord:{fields:{Production_Notes:"origin=autonomous",Test_Run_ID:"test"}}},
    {requestRecord:{fields:{Production_Notes:"manual"}}},
    {options:{recoveryHold:false}},
    {atomicSeedVacate:false},
    {onlyMissing:false}
  ]){
    const result=await run({changes});
    assert.equal(result.needsSchedule,true);assert.equal(result.reads,0);
  }
});
test("fresh readback mismatch, clocks, approval or publication retains scheduler",async()=>{
  for(const rowChanges of [
    {Production_Request_Output:["other"]},{Content_Item:["other"]},
    {Platform:"Instagram"},{Studio_Output_Type:"Story"},{Do_Not_Publish:false},
    {Auto_Publish_Enabled:true},{Review_Status:"Approved"},{Publish_Status:"Ready to Publish"},
    {Scheduled_Post_Date:"2027-01-01"},{Studio_Scheduled_At:"2027-01-01"},
    {YouTube_Scheduled_Publish_At:"2027-01-01"},{Published_At:"2026-12-14"},
    {Platform_Post_ID:"provider"},{Publish_Attempt_Count:1}
  ]){
    const result=await run({rowChanges});
    assert.equal(result.needsSchedule,true);assert.equal(result.reads,1);
  }
});
test("unknown canonical read fails closed",async()=>{
  await assert.rejects(run({failRead:true}),/read unavailable/);
});

test("fresh ordinary autonomous library preapproval can remain unscheduled without a publishing hold",async()=>{
  const changes={options:{recoveryHold:true,promotionReadbackRecovery:true},
    requestRecord:{fields:{Production_Notes:"origin=autonomous cited_trend=library",Request_Status:"Submitted",Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Ready"}},
    seed:{Auto_Publish_Enabled:false,Output_Status:"In Production",Review_Status:"Pending Review",Publish_Status:"Not Ready"}};
  const rowChanges={Do_Not_Publish:false,Output_Status:"In Production"};
  const ok=await run({changes,rowChanges});
  assert.equal(ok.needsSchedule,false);
  assert.equal(ok.reads,1);
  for(const row of [{...rowChanges,Publish_Hold_Reason:"owner hold"},{...rowChanges,Auto_Publish_Enabled:true},{...rowChanges,Scheduled_Post_Date:"2027-01-01"}])
    assert.equal((await run({changes,rowChanges:row})).needsSchedule,true);
  // Any clean recovery seed qualifies, whatever its origin note; unresolved media does not.
  assert.equal((await run({changes:{...changes,options:{recoveryHold:true},requestRecord:{fields:{Production_Notes:"origin=autonomous"}}},rowChanges})).needsSchedule,false);
  assert.equal((await run({changes:{...changes,effective:{...{platform:"Facebook",output_type:"Reel"},recovery_media_issue:"Music source unavailable"}},rowChanges})).needsSchedule,true);
});
