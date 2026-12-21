import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ownerPhotoSetPlan,ownerPhotoSetPlanMatches,ownerPhotoSetResumeType,ownerPhotoSetReplanContext,ownerPhotoPrepareEvidence,enqueueOwnerPhotoPrepare,ownerPhotoPreparePromotionConflict} from "./owner-photo-set-plan-4522.mjs";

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
  const worker=readFileSync(new URL("./worker-functions-06.mjs",import.meta.url),"utf8");
  const start=worker.indexOf("export async function finishAutonomousProductionRequest");
  const end=worker.indexOf("/*__STUDIO_WORKER_END:finishAutonomousProductionRequest__*/",start);
  assert.ok(start>=0&&end>start);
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

const ideaId="rec00000000000001", requestId="rec00000000000002", creator="rec00000000000003", profile="rec00000000000004";
const photos=Array.from({length:8},(_,i)=>"rec"+String(10+i).padStart(14,"0"));
const f=(r,k)=>r?.[k], parse=(v,fallback)=>{try{return JSON.parse(v)}catch{return fallback}};
const originalIdea={id:ideaId,Candidate_Status:"Generated",Production_Content_Type:"Photo Set",Asset_Sourcing_Mode:"explore",Studio_Photo_Wait_Status:"Not Needed",Production_Config_Notes:"media_asset_ids="+photos.join(",")+"\norigin=prepare-to-review",Studio_Matched_Media_Assets:photos,Production_Target_Platforms:["Instagram","Facebook","TikTok"],Content_Profile:[profile]};
const originalDraft={id:requestId,Active:true,Created_By:[creator],Idea_Candidate:[ideaId],Production_Notes:"origin=prepare-to-review\n",Master_Content_Type:"Vertical Short Video",Request_Status:"Draft",Studio_Master_Asset_Status:"Ready",Studio_Master_Asset_Count:8,Target_Platforms:["Instagram","Facebook","TikTok","Instagram","Facebook"],Studio_Master_Assets_JSON:JSON.stringify(photos.map(id=>({media_asset_record_id:id,source:"library",media_kind:"photo",mime_type:"image/jpeg",google_drive_file_id:"drive-"+id}))),Studio_Output_Plan_JSON:JSON.stringify({items:[{platform:"Instagram",output_type:"Reel"}]})};
test("actual legacy City Island shape: Generated Explore with eight exact owner-prepared stills is eligible without artificial approval",()=>{
  assert.equal(ownerPhotoPrepareEvidence(originalIdea,originalDraft,f,parse),true);
  for(const change of [{Candidate_Status:"On Hold"},{Candidate_Status:"Rejected"},{Studio_Production_Mode:"manual"},{Production_Config_Notes:"origin=prepare-to-review"},{Studio_Matched_Media_Assets:photos.slice().reverse()},{Production_Target_Platforms:["Instagram"]}])
    assert.equal(ownerPhotoPrepareEvidence({...originalIdea,...change},originalDraft,f,parse),false);
  for(const change of [{Active:false},{Created_By:[]},{Request_Status:"Promoted"},{Idea_Candidate:["rec99999999999999"]},{Promoted_Content_Item:[requestId]},{Studio_Master_Assets_JSON:"[]"}])
    assert.equal(ownerPhotoPrepareEvidence(originalIdea,{...originalDraft,...change},f,parse),false);
});
test("existing Photo Set recovery queues only the exact canonical request",async()=>{
  let calls=0;
  const deps={f,item4ParseJson:parse,readyProductionEnqueue:async(bucket,options)=>{calls++;assert.equal(options.ideaId,ideaId);return {job:{production_request_id:requestId,status:"queued"}};},firstLinkedRecordId:x=>x?.[0],listSupabaseOpenProductionRequestsForIdea:async()=>[{id:requestId}],HttpError:class extends Error{constructor(status,message){super(message);this.status=status;}}};
  await enqueueOwnerPhotoPrepare({STUDIO_MEDIA:{}},originalIdea,originalDraft,deps);
  await assert.rejects(enqueueOwnerPhotoPrepare({},originalIdea,originalDraft,{...deps,listSupabaseOpenProductionRequestsForIdea:async()=>[{id:requestId},{id:creator}]}),/ownership/);
  await assert.rejects(enqueueOwnerPhotoPrepare({},originalIdea,{...originalDraft,Active:false},deps),/reconciliation/);
  assert.equal(calls,1);
});
test("legacy video master is aligned only inside untouched draft replan",async()=>{
  let aligned=0;
  const deps={f,canonicalProductionPlatforms:x=>[...new Set(x)],item4AssetManifest:r=>parse(r.Studio_Master_Assets_JSON,[]),item4PlanHasVideo:()=>false,item4ParseJson:parse,autonomousHasUsableItem4Plan:()=>true,airtableFetch:async()=>originalDraft,PRODUCTION_REQUEST_TABLE:"requests",outputRowsForProductionRequest:async()=>[],linkedRecordIds:x=>x||[],productionNotesRevisionOpen:()=>false,parseStudioProductionJob:()=>({}),alignAutonomousDraftContentType:async(env,r,type)=>{aligned++;return {...r,Master_Content_Type:type}},HttpError:class extends Error{constructor(status,message){super(message);this.status=status;}}};
  const result=await ownerPhotoSetReplanContext({},originalDraft,originalIdea,{content_type:"Photo Set"},deps);
  assert.equal(result.current.Master_Content_Type,"Photo Set");
  assert.equal(result.ownerPhotoPlan.expected.length,3);
  assert.equal(result.ownerPlanMismatch,true);
  assert.equal(aligned,1);
});

test("last pre-I3 boundary refuses stale video master and stale enabled video rows",()=>{
  const plan=ownerPhotoSetPlan("Photo Set",originalIdea.Production_Target_Platforms,8);
  const rows=plan.expected.map(x=>({Enabled:true,Platform:x.platform,Output_Type:x.output_type}));
  const good={...originalDraft,Master_Content_Type:"Photo Set",Studio_Output_Plan_JSON:JSON.stringify({items:plan.expected})};
  assert.match(ownerPhotoPreparePromotionConflict(originalIdea,originalDraft,rows,f,parse),/master differs/);
  assert.match(ownerPhotoPreparePromotionConflict(originalIdea,{...good,Studio_Output_Plan_JSON:originalDraft.Studio_Output_Plan_JSON},rows,f,parse),/destinations differ/);
  assert.match(ownerPhotoPreparePromotionConflict(originalIdea,good,[...rows,{Enabled:true,Platform:"Instagram",Output_Type:"Reel"}],f,parse),/destinations differ/);
  assert.match(ownerPhotoPreparePromotionConflict(originalIdea,good,rows.slice(0,2),f,parse),/destinations differ/);
  assert.equal(ownerPhotoPreparePromotionConflict(originalIdea,good,[...rows,{Enabled:false,Platform:"Instagram",Output_Type:"Reel"}],f,parse),null);
  assert.equal(ownerPhotoPreparePromotionConflict(originalIdea,{...good,Master_Content_Type:"Carousel"},rows,f,parse),null);
  assert.match(ownerPhotoPreparePromotionConflict(originalIdea,{...good,Studio_Master_Assets_JSON:"[]"},rows,f,parse),/not verified/);
  assert.equal(ownerPhotoPreparePromotionConflict({...originalIdea,Production_Content_Type:"Vertical Short Video"},originalDraft,[],f,parse),null);
  assert.equal(ownerPhotoPreparePromotionConflict(originalIdea,{...originalDraft,Production_Notes:"origin=autonomous"},[],f,parse),null);
});
test("pre-I3 check runs before the irreversible Submitted write and handoff",()=>{
  const worker=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  const start=worker.indexOf("export async function promoteProductionRequestViaI3I4(");
  const fn=worker.slice(start,worker.indexOf("/*__STUDIO_WORKER_END:promoteProductionRequestViaI3I4__*/",start));
  const check=fn.indexOf("const photoPrepareConflict = ownerPhotoPreparePromotionConflict");
  assert.ok(check>0);
  assert.ok(check<fn.indexOf("// Mark Submitted before firing I3."));
  assert.ok(check<fn.indexOf("await fetchPromotionHandoff"));
  assert.match(fn,/if \(photoPrepareConflict\) throw new HttpError\(409, photoPrepareConflict\)/);
});

test("automatic prepared stills inherit only matching reciprocal destinations",()=>{
  const platforms=["Instagram","Facebook"], items=ownerPhotoSetPlan("Photo Set",platforms,2).expected;
  const idea={id:"rec00000000000001",Candidate_Status:"Generated",Production_Content_Type:"Photo Set",
    Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Studio_Candidate_Manual_Selection:true,
    Asset_Sourcing_Mode:"existing",Suggested_Platforms:[...platforms,"Threads"],"Production Requests":["rec00000000000002"]};
  const request={id:"rec00000000000002",Idea_Candidate:[idea.id],Production_Notes:"origin=prepare-to-review",
    Active:true,Request_Status:"Draft",Master_Content_Type:"Photo Set",Studio_Master_Asset_Status:"Ready",
    Studio_Master_Assets_JSON:JSON.stringify(Array(2).fill({media_kind:"photo",mime_type:"image/jpeg"})),
    Target_Platforms:platforms,Studio_Output_Plan_JSON:JSON.stringify({items})};
  const rows=items.map(x=>({Enabled:true,Platform:x.platform,Output_Type:x.output_type}));
  const check=(i={},r={},enabled=rows)=>ownerPhotoPreparePromotionConflict({...idea,...i},{...request,...r},enabled,(x,k)=>x[k],JSON.parse);
  assert.equal(check(),null);
  assert.equal(check({Production_Target_Platforms:[]},{Target_Platforms:[...platforms].reverse()}),null);
  for(const patch of [{Studio_Hold_At:"held"},{Studio_Production_Mode:"manual"},{"Production Requests":[]},
    {Suggested_Platforms:null},{Suggested_Platforms:["Instagram"]},{Production_Target_Platforms:["TikTok"]},
    {Production_Target_Platforms:""}]) assert.ok(check(patch));
  for(const patch of [{Active:false},{Request_Status:"Submitted"},{Idea_Candidate:[]},{Target_Platforms:["Instagram","Instagram"]},
    {Target_Platforms:["Instagram","Threads"]},{Studio_Output_Plan_JSON:"{}"}]) assert.ok(check({},patch));
  assert.ok(check({},{},rows.slice(1)));
});
