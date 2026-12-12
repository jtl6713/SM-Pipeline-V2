import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ownerPhotoSetPlan,ownerPhotoSetPlanMatches,ownerPhotoSetResumeType,ownerPhotoSetReplanContext} from "./owner-photo-set-plan-4522.mjs";

test("#4522 City Island: eight stills and three platforms yield only native galleries",()=>{
  const p=ownerPhotoSetPlan("Photo Set",["Instagram","Facebook","TikTok"],8);
  assert.deepEqual(p.expected,[
    {platform:"Instagram",output_type:"Carousel"},
    {platform:"Facebook",output_type:"Multi-Image Post"},
    {platform:"TikTok",output_type:"Multi-Photo"},
  ]);
  assert.equal(p.package,"slides");
  assert.deepEqual(p.overrides,{});
  assert.deepEqual(p.extras,[]);
  assert.equal(ownerPhotoSetPlanMatches(p.expected,p.expected),true);
  for(const bad of [
    [{platform:"Instagram",output_type:"Reel"},{platform:"Facebook",output_type:"Story"},{platform:"TikTok",output_type:"Video Draft"}],
    p.expected.slice(0,2),
    [...p.expected,p.expected[0]],
    p.expected.map((x,i)=>({...x,companion:i===0})),
  ]) assert.equal(ownerPhotoSetPlanMatches(bad,p.expected),false);
});
test("explicit selected platforms, single photo, and video defaults",()=>{
  assert.deepEqual(ownerPhotoSetPlan("Photo Set",["TikTok","TikTok"],1).expected,[{platform:"TikTok",output_type:"Single Photo"}]);
  assert.deepEqual(ownerPhotoSetPlan("Photo Set",["Facebook"],8).expected,[{platform:"Facebook",output_type:"Multi-Image Post"}]);
  assert.equal(ownerPhotoSetPlan("Vertical Short Video",["Instagram"],8),null);
  assert.throws(()=>ownerPhotoSetPlan("Photo Set",["Instagram"],8,{hasVideo:true}),/still-photo/);
  assert.throws(()=>ownerPhotoSetPlan("Photo Set",[],8),/selected platforms/);
});
test("owner prepare-to-review intent survives canonical autonomous video fallback",()=>{
  for(const type of ["Photo Set","Carousel"]) assert.equal(ownerPhotoSetResumeType("origin=prepare-to-review\nnotes","Photo Set",type,"Vertical Short Video"),"Photo Set");
  assert.equal(ownerPhotoSetResumeType("origin=autonomous","Photo Set","Photo Set","Vertical Short Video"),"Vertical Short Video");
  assert.equal(ownerPhotoSetResumeType("origin=prepare-to-review","Vertical Short Video","Photo Set","Vertical Short Video"),"Vertical Short Video");
});
test("production route reuses existing plan sync and verifies destination before promotion",()=>{
  const worker=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const start=worker.indexOf("export async function finishAutonomousProductionRequest");
  const end=worker.indexOf("/*__STUDIO_WORKER_END:finishAutonomousProductionRequest__*/",start);
  const fn=worker.slice(start,end);
  assert.match(fn,/ownerPhotoSetPlanMatches/);
  assert.match(fn,/ownerPhotoSetReplanContext/);
  assert.match(readFileSync(new URL("./owner-photo-set-plan-4522.mjs",import.meta.url),"utf8"),/existing production preserved for review/);
  assert.match(fn,/buildItem4OutputPlan\(planCall.request/);
  assert.match(fn,/Photo Set destination plan changed before promotion/);
  assert.ok(fn.indexOf("Photo Set destination plan changed before promotion")<fn.indexOf("await promoteProductionRequestViaI3I4"));
});

test("replan accepts only the existing untouched Draft and refuses linked outputs",async()=>{
  const old={id:"request",Production_Notes:"origin=prepare-to-review",Master_Content_Type:"Photo Set",Request_Status:"Draft",Studio_Output_Plan_JSON:JSON.stringify({items:[{platform:"Instagram",output_type:"Reel"}]})};
  const idea={Production_Content_Type:"Photo Set",Production_Target_Platforms:["Instagram","Facebook","TikTok"]};
  const deps={f:(r,k)=>r?.[k],canonicalProductionPlatforms:x=>x,item4AssetManifest:()=>Array(8).fill({}),item4PlanHasVideo:()=>false,item4ParseJson:JSON.parse,autonomousHasUsableItem4Plan:()=>true,airtableFetch:async()=>old,PRODUCTION_REQUEST_TABLE:"requests",outputRowsForProductionRequest:async()=>[],linkedRecordIds:x=>x||[],productionNotesRevisionOpen:()=>false,parseStudioProductionJob:()=>null,HttpError:class extends Error { constructor(status,message){super(message);this.status=status;} }};
  const result=await ownerPhotoSetReplanContext({},old,idea,{content_type:"Photo Set"},deps);
  assert.equal(result.ownerPlanMismatch,true);
  assert.equal(result.ownerPhotoPlan.expected.length,3);
  await assert.rejects(ownerPhotoSetReplanContext({},old,idea,{content_type:"Photo Set"},{...deps,outputRowsForProductionRequest:async()=>[{Platform_Output:["recExisting"]}]}),/existing production preserved/);
  await assert.rejects(ownerPhotoSetReplanContext({},old,idea,{content_type:"Photo Set"},{...deps,airtableFetch:async()=>({...old,Request_Status:"Submitted"})}),/existing production preserved/);
});
