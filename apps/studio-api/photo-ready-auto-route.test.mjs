import assert from "node:assert/strict";
import test from "node:test";
import { ordinaryPhotoReadyDraft, photoReadyDraftEvidence, photoReadyRoutePlan, photoReadyRoutePlanMatches, verifyPhotoReadyCatalog, photoReadyRematchDecision, photoReadyUnmaterializedPlanRows, photoReadyChangedMatchReceipt, photoReadyRematchWakeProof, recordVerifiedPhotoReadySelection } from "./photo-ready-auto-route.mjs";

const id="recIdea00000000001", profile="recProf00000000001";
const ids=["recMedia0000000001","recMedia0000000002"];
const masters=ids.map(media_asset_record_id=>({media_asset_record_id,source:"idea_photo_wait",media_kind:"photo",mime_type:"image/jpeg",google_drive_file_id:media_asset_record_id}));
const idea={Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Studio_Photo_Wait_Status:"Ready",Candidate_Status:"Generated",Production_Content_Type:"Feed Post",Production_Carousel_Slide_Count_Min:1,Production_Carousel_Slide_Count_Max:4,Studio_Matched_Media_Assets:ids,Suggested_Platforms:["Instagram","Threads","Facebook"],Primary_Location:"Chicago Cultural Center"};
const request={Active:true,Request_Status:"Draft",Production_Notes:"origin=autonomous",Idea_Candidate:[id]};
const route=(a=idea,r=request,m=masters)=>photoReadyDraftEvidence(a,r,m,{ideaId:id,now:0});
test("Tiffany Feed Post preserves native destinations, not default video plan",()=>{
  const x=route(), plan=photoReadyRoutePlan(x);
  assert.equal(x.type,"Feed Post");
  assert.deepEqual(x.platforms,["Instagram","Facebook"]);
  assert.deepEqual(plan.expected,[{platform:"Instagram",output_type:"Carousel"},{platform:"Facebook",output_type:"Multi-Image Post"}]);
  assert.equal(photoReadyRoutePlanMatches(plan.expected,plan),true);
  assert.equal(photoReadyRoutePlanMatches([{platform:"Instagram",output_type:"Reel"}],plan),false);
  assert.equal(photoReadyRoutePlanMatches([...plan.expected,{platform:"Instagram",output_type:"Story",companion:true}],plan),false);
});
test("Photo Set and Carousel retain native planner; video retains scoped stories",()=>{
  for(const type of ["Photo Set","Carousel"]) assert.equal(photoReadyRoutePlan(route({...idea,Production_Content_Type:type})).package,"slides");
  const p=photoReadyRoutePlan(route({...idea,Production_Content_Type:"Vertical Short Video",Production_Target_Platforms:["Instagram","TikTok","YouTube"]}));
  assert.equal(p.package,"video");
  const items=p.expected.map(x=>({...x,companion:x.output_type==="Story"}));
  assert.equal(photoReadyRoutePlanMatches(items,p),true);
  assert.equal(p.expected.some(x=>x.platform==="Facebook"),false);
  assert.equal(photoReadyRoutePlanMatches(items.slice(0,-1),p),false);
});
test("existing manual, held, changed or linked requests cannot be rewritten",()=>{
  assert.equal(ordinaryPhotoReadyDraft({...idea,Studio_Production_Mode:"manual"},request,masters),false);
  assert.throws(()=>route({...idea,Studio_Photo_Wait_Status:"Waiting"}),/not ready/);
  assert.throws(()=>route({...idea,Candidate_Status:"On Hold"}),/held/);
  assert.throws(()=>route(idea,{...request,Request_Status:"Submitted"}),/editable/);
  assert.throws(()=>route(idea,{...request,Promoted_Content_Item:["content"]}),/editable/);
  assert.throws(()=>route(idea,{...request,Idea_Candidate:["different"]}),/editable/);
  assert.throws(()=>route(idea,request,[...masters].reverse()),/selection changed/);
  assert.throws(()=>route({...idea,Production_Target_Platforms:["Instagram","Threads"]}),/destinations/);
});
test("already attached wrong-place, wrong-profile and excluded media fail admission",()=>{
  const assets=ids.map(assetId=>({id:assetId,fields:{Content_Profile:[profile],Location:"Chicago Cultural Center, The Loop"}}));
  assert.equal(verifyPhotoReadyCatalog(route(),idea,assets,profile,()=>null),true);
  assert.throws(()=>verifyPhotoReadyCatalog(route(),idea,[{...assets[0],fields:{...assets[0].fields,Location:"360 Chicago, John Hancock Center"}},assets[1]],profile,()=>null),/needs correction/);
  assert.throws(()=>verifyPhotoReadyCatalog(route(),idea,assets,"wrong",()=>null),/needs correction/);
  assert.throws(()=>verifyPhotoReadyCatalog(route(),idea,assets,profile,()=>"excluded"),/needs correction/);
});

test("machine-selected mismatched photos reopen only the same untouched Draft",()=>{
  const a={...idea,Content_Profile:[profile],Studio_Photo_Match_JSON:JSON.stringify({action:"ready",selected:ids.map(id=>({id,confidence:"high"}))})};
  const assets=ids.map((id,i)=>({id,fields:{Content_Profile:[profile],Location:i?"Chicago Cultural Center, The Loop":"360 Chicago, John Hancock Center"}}));
  const requestId="recReq000000000001";
  const row={id:"recOutput000000001",fields:{Production_Request:[requestId],Platform_Output_Exists:false,Content_Item_Exists:false,Platform_Output:[],Content_Item:[]}};
  const opts={ideaId:id,requestId,rows:[row],job:{},now:0};
  const decide=(i=a,r=request,media=assets,o=opts)=>photoReadyRematchDecision(i,r,masters,media,profile,()=>null,o);
  assert.deepEqual(decide().invalid,[ids[0]]);
  assert.equal(decide({...a,Studio_Candidate_Manual_Selection:true}),null);
  assert.equal(decide({...a,Candidate_Status:"Approved"}),null);
  assert.equal(decide({...a,Studio_Hold_At:"now"}),null);
  assert.equal(decide({...a,Studio_Photo_Match_JSON:"{}"}),null);
  assert.equal(decide(a,{...request,Request_Status:"Submitted"}),null);
  assert.equal(decide(a,request,assets,{...opts,job:{step:"running"}}),null);
  assert.equal(decide(a,request,assets,{...opts,rows:[{...row,fields:{...row.fields,Platform_Output_Exists:true,Platform_Output:["linked"]}}]}),null);
  assert.equal(decide(a,request,assets.slice(1)),null);
  assert.equal(decide(a,request,[{...assets[0],fields:{...assets[0].fields,Content_Profile:["other"]}},assets[1]]),null);
  assert.equal(photoReadyRematchDecision(a,request,masters,assets,profile,()=>"excluded",opts),null);
  assert.equal(decide(a,request,[{...assets[0],fields:assets[1].fields},assets[1]]),null);
});

test("canonical Supabase PRO projection permits only untouched request-owned destination rows",()=>{
  const requestId="recReq000000000001";
  const fields={Production_Request:[requestId],Platform_Output_Exists:false,Content_Item_Exists:false,
    Platform_Output:[],Content_Item:[],Enabled:true,Active:true,Platform:"Instagram",Output_Type:"Reel"};
  const row={id:"recOutput000000001",fields};
  const safe=(patch)=>photoReadyUnmaterializedPlanRows([{...row,fields:{...fields,...patch}}],requestId);
  assert.equal(photoReadyUnmaterializedPlanRows([],requestId),true);
  assert.equal(safe({}),true); // actual SoR shape: no Output_Status column
  assert.equal(safe({Enabled:false,Active:false}),true);
  assert.equal(safe({Platform_Output_Exists:true}),false); // typed FK with missing join
  assert.equal(safe({Content_Item_Exists:true}),false);
  assert.equal(safe({Platform_Output:["recLinked"]}),false);
  assert.equal(safe({Content_Item:["recLinked"]}),false);
  assert.equal(safe({Platform_Output_Exists:undefined}),false);
  assert.equal(safe({Content_Item_Exists:undefined}),false);
  assert.equal(safe({Production_Request:["other"]}),false);
  assert.equal(safe({Production_Request:[requestId,"other"]}),false);
  assert.equal(safe({Output_Status:"Submitted"}),false);
  assert.equal(photoReadyUnmaterializedPlanRows(null,requestId),false);
  assert.equal(photoReadyUnmaterializedPlanRows([row,row],requestId),false);
  assert.equal(photoReadyUnmaterializedPlanRows([row],""),false);
});

test("changed ready receipt is proof only for exact untouched request and absent failed asset",()=>{
 const requestId="recReq000000000001", failed="rec12345678901234";
 const old="2026-12-16T23:53:27.956Z",fresh="2026-12-17T00:04:26.204Z";
 const a={...idea,Content_Profile:[profile],Studio_Photo_Match_JSON:JSON.stringify({
   action:"ready",evaluated_at:fresh,selected:ids.map(id=>({id,confidence:"high"}))
 })};
 const req={...request,Updated_At:fresh};
 const job={idea_id:id,profile_id:profile,status:"retry_wait",lease_expires_ms:0,owner:null,
    production_request_id:requestId,last_error:"Photo-ready media needs correction: "+failed,updated_at:old};
 const opts={ideaId:id,requestId,job,rows:[],producerJob:{}};
 const check=(i=a,r=req,o=opts)=>photoReadyRematchWakeProof(i,r,masters,o);
 assert.ok(photoReadyChangedMatchReceipt(a,job));
 assert.equal(check().failed_asset,failed);
 assert.equal(check(a,{...req,Updated_At:old}),null);
 assert.equal(check({...a,Studio_Photo_Match_JSON:JSON.stringify({action:"ready",evaluated_at:old,selected:ids.map(id=>({id,confidence:"high"}))})}),null);
 assert.equal(check(a,req,{...opts,job:{...job,last_error:"Photo-ready media needs correction: "+ids[0]}}),null);
 assert.equal(check(a,req,{...opts,job:{...job,owner:"some-owner"}}),null);
 assert.equal(check(a,req,{...opts,requestId:"other"}),null);
 assert.equal(check({...a,Studio_Hold_At:"held"}),null);
 assert.equal(check(a,req,{...opts,producerJob:{step:"render"}}),null);
});

test("photo-ready video suggestions retain YouTube Shorts as canonical YouTube Short",()=>{
  const suggested={...idea,Production_Content_Type:"Vertical Short Video",Suggested_Platforms:["Instagram","TikTok","YouTube Shorts"]};
  const p=photoReadyRoutePlan(route(suggested));
  assert.deepEqual(p.platforms,["Instagram","Facebook","TikTok","YouTube"]);
  assert.deepEqual(p.expected,[{platform:"Instagram",output_type:"Reel"},{platform:"Facebook",output_type:"Reel"},{platform:"TikTok",output_type:"Video Draft"},{platform:"YouTube",output_type:"Short"},{platform:"Instagram",output_type:"Story"},{platform:"Facebook",output_type:"Story"}]);
  const complete=p.expected.map(row=>({...row,companion:row.output_type==="Story"}));
  assert.equal(photoReadyRoutePlanMatches(complete,p),true);
  assert.equal(photoReadyRoutePlanMatches(complete.filter(row=>row.platform!=="YouTube"),p),false);
  assert.deepEqual(route({...suggested,Production_Target_Platforms:["Instagram","YouTube Shorts"]}).platforms,["Instagram","YouTube"]);
  assert.throws(()=>route({...suggested,Production_Target_Platforms:["YouTube Shorts","YouTube"]}),/destinations/);
  assert.throws(()=>route({...suggested,Production_Target_Platforms:["Instagram","Threads","YouTube Shorts"]}),/destinations/);
  assert.deepEqual(route({...suggested,Suggested_Platforms:["Instagram","Threads","YouTube Shorts"]}).platforms,["Instagram","Facebook","TikTok","YouTube"]);
  assert.deepEqual(route({...idea,Suggested_Platforms:["Instagram","YouTube Shorts","Facebook"]}).platforms,["Instagram","Facebook"]);
});


test("catalog-qualified photo-ready Draft corrects only stale metadata under the exact Idea revision",async()=>{
  const payload={...idea,Content_Profile:[profile],Asset_Readiness:"Needs new media",Verified_Library_Asset_IDs:[],unrelated:"preserve"};
  const record={id,revision:"2026-12-20T00:00:00Z",fields:{...payload}};
  const req={fields:request};
  const assets=ids.map(id=>({id,fields:{Content_Profile:[profile],Location:"Chicago Cultural Center"}}));
  const row={airtable_record_id:id,content_profile_id:"uuid",status:"Generated",production_mode:"automatic",production_source:"idea",updated_at:record.revision,payload};
  const calls=[];
  const rest=async(env,path,options)=>{calls.push({path,options});return options?[{airtable_record_id:id,updated_at:"new",payload:options.body.payload}]:[row];};
  const deps={rest,assets,profileId:profile,rejectReason:()=>null};
  assert.equal(await recordVerifiedPhotoReadySelection({},record,req,masters,route(),deps),true);
  assert.equal(calls.length,2);
  assert.ok(calls[1].path.includes("updated_at=eq."));
  assert.equal(calls[1].options.body.payload.unrelated,"preserve");
  assert.deepEqual(record.fields.Verified_Library_Asset_IDs,ids);
  assert.equal(record.fields.Asset_Readiness,"Library candidates");
  assert.equal(await recordVerifiedPhotoReadySelection({},record,req,masters,route(),deps),true);
  assert.equal(calls.length,2);
  const stale={id,revision:row.updated_at,fields:{...payload}};
  await assert.rejects(recordVerifiedPhotoReadySelection({},stale,req,masters,route(),{...deps,rest:async()=>[]}),/revision changed/);
  await assert.rejects(recordVerifiedPhotoReadySelection({},stale,req,masters,route(),{...deps,rest:async()=>[{...row,status:"On Hold"}]}),/held/);
  assert.equal(await recordVerifiedPhotoReadySelection({}, {...stale,fields:{...payload,Asset_Sourcing_Mode:"explore"}},req,masters,route(),deps),false);
  assert.equal(calls.length,2);
});

// #4874: submitted listener work must not reenter the editable-Draft path.
test("submitted listener preserves the exact original I4 owner and waits with bounded backoff",async()=>{
 const {photoReadyCommittedContinuation}=await import("./photo-ready-auto-route.mjs");
 const id="rec00000000000001",pr="rec00000000000002";
 const idea={id,fields:{Candidate_Status:"Generated",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Studio_Photo_Wait_Status:"Ready"}};
 const request={id:pr,fields:{Request_Status:"Submitted",Active:true,Idea_Candidate:[id],Production_Notes:"origin=autonomous"}};
 const masters=[{source:"idea_photo_wait",media_kind:"photo",media_asset_record_id:"rec00000000000003"}];
 const expected={blocked:false,request_id:pr,stage:"awaiting_i4",retry_delay_ms:1800000};
 assert.deepEqual(photoReadyCommittedContinuation(idea,request,masters,{boundRequestId:pr}),expected);
 assert.deepEqual(photoReadyCommittedContinuation({...idea,fields:{...idea.fields,Candidate_Status:"Promoted",Promoted_Content_Record_ID:"rec00000000000004"}},request,masters),expected);
 assert.equal(photoReadyCommittedContinuation(idea,{...request,fields:{...request.fields,Request_Status:"Draft"}},masters),null);
 assert.equal(photoReadyCommittedContinuation(idea,request,masters,{boundRequestId:"rec00000000000009"}).reason,"submitted_photo_owner_unverified");
 assert.equal(photoReadyCommittedContinuation({...idea,fields:{...idea.fields,Studio_Hold_At:"held"}},request,masters).reason,"submitted_photo_hold_or_revision");
 assert.equal(photoReadyCommittedContinuation(idea,{...request,fields:{...request.fields,Production_Notes:"origin=autonomous\n[factory-revision-open]"}},masters).reason,"submitted_photo_hold_or_revision");
});

test("committed photo continuation uses fenced I4 finalization without draft submission",async()=>{
 const {readFile}=await import("node:fs/promises");
 const worker=await readFile(new URL("./worker-functions-06.mjs",import.meta.url),"utf8");
 const start=worker.indexOf("const committedPhoto=photoReadyCommittedContinuation");
 const end=worker.indexOf("// A reopened match",start);
 assert.ok(start>0&&end>start);
 const body=worker.slice(start,end);
 const finalize=body.indexOf("await finalizeProductionRequestPromotion(");
 assert.ok(finalize>0);
 for(const guard of ["productionRequestRevisionOpen(requestRecord)","autonomousPlanVariantsReady(requestRecord)","await verifyAutomaticMode(requestRecord)","await item4SourceToProductionBridgePreflight","if(!parity.ok)","photoReadyCommittedContinuation(latestIdea,latest","await verifyAutomaticMode(latest)"]){
   assert.ok(body.includes(guard)&&body.indexOf(guard)<finalize,guard);
 }
 assert.ok(!body.includes("promoteProductionRequestViaI3I4("));
 assert.ok(!body.includes("attachItem4LibraryAssetIds("));
 assert.ok(body.indexOf('f(after,"Request_Status")==="Promoted"')>finalize);
});

test("owner-restored committed stamp recovers only exact saved six-output family, including authorized 12-photo selection",async()=>{
 const {restoredCommittedRoute,photoReadyCommittedContinuation}=await import("./photo-ready-auto-route.mjs");
 const req="rec00000000000005",ideaId="rec00000000000006",prof="rec00000000000007";
 const assets=Array.from({length:12},(_,n)=>"rec"+String(n+100).padStart(14,"0"));
 const masters=assets.map(media_asset_record_id=>({media_asset_record_id,google_drive_file_id:media_asset_record_id,mime_type:"image/jpeg",source:"library"}));
 const receipt={schema:"studio.temporary-manual-release.1",authorization:"owner_confirmed_temporary_batch_20261231",
  owner_record_id:"recaKAksAFrEv21RO",audit_id:"99999999-aaaa-4bbb-8ccc-dddddddddddd",idea_id:ideaId,profile_id:prof,request_id:req,selected_ids:assets,released_at:"2026-12-31T22:35:55.44131Z"};
 const a={id:ideaId,fields:{Candidate_Status:"Promoted",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Studio_Photo_Wait_Status:"Not Needed",Content_Profile:[prof],Studio_Matched_Media_Assets:assets,Studio_Temporary_Manual_Release_5787:receipt,Promoted_Content_Record_ID:"rec00000000000008"}};
 const items=[["Facebook","Reel"],["Facebook","Story"],["Instagram","Reel"],["Instagram","Story"],["TikTok","Video Draft"],["YouTube","Short"]].map(([platform,output_type])=>({platform,output_type,aspect_ratio:"9:16"}));
 const job={job_id:"spj-test",step:"stamp",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff"};
 const r={id:req,fields:{Request_Status:"Submitted",Active:true,Idea_Candidate:[ideaId],Production_Notes:"ez-photo-wait=off\norigin=prepare-to-review",Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",Master_Content_Type:"Vertical Short Video",Studio_Production_Job_JSON:JSON.stringify(job),Studio_Output_Plan_JSON:JSON.stringify({items})}};
 assert.equal(restoredCommittedRoute(a,r,masters),true);
 assert.deepEqual(photoReadyCommittedContinuation(a,r,masters,{boundRequestId:req}),{blocked:false,request_id:req,stage:"awaiting_i4",retry_delay_ms:60000,restored:true});
 assert.equal(photoReadyCommittedContinuation(a,r,masters,{boundRequestId:"rec00000000000009"}).blocked,true);
 const mutateIdea=fields=>({...a,fields:{...a.fields,...fields}});
 const mutateRequest=fields=>({...r,fields:{...r.fields,...fields}});
 for(const changed of [
   mutateIdea({Studio_Hold_At:"held"}),mutateIdea({Studio_Production_Mode:"manual"}),
   mutateIdea({Studio_Temporary_Manual_Release_5787:{...receipt,owner_record_id:"rec00000000000009"}}),
   mutateIdea({Studio_Matched_Media_Assets:assets.slice(0,11)}),
   mutateIdea({Candidate_Status:"Approved"}),mutateIdea({Studio_Selected_VO_Pending:{id:"other"}})
 ])assert.equal(restoredCommittedRoute(changed,r,masters),false);
 for(const changed of [
   mutateRequest({Request_Status:"Draft"}),mutateRequest({Idea_Candidate:["rec00000000000009"]}),
   mutateRequest({Content_Profile:["rec00000000000009"]}),mutateRequest({Active:false}),
   mutateRequest({Studio_Production_Job_JSON:JSON.stringify({...job,step:"render"})}),
   mutateRequest({Studio_Production_Job_JSON:JSON.stringify({...job,error:"blocked"})}),
   mutateRequest({Studio_Output_Plan_JSON:JSON.stringify({items:items.slice(0,4)})}),
   {...r,id:"rec00000000000009"}
 ])assert.equal(restoredCommittedRoute(a,changed,masters),false);
 assert.equal(restoredCommittedRoute(a,r,masters.slice(0,11)),false);
 assert.equal(restoredCommittedRoute(a,r,masters.map((m,i)=>i===1?{...m,google_drive_file_id:masters[0].google_drive_file_id}:m)),false);
 assert.equal(photoReadyCommittedContinuation(a,mutateRequest({Production_Notes:r.fields.Production_Notes+"\n[factory-revision-open]"}),masters).blocked,true);
});

test("target max is advisory for a supported exact master family; exact count remains binding",()=>{
  const selected=Array.from({length:10},(_,n)=>"rec"+String(n).padStart(14,"0"));
  const media=selected.map(id=>({...masters[0],media_asset_record_id:id,google_drive_file_id:id}));
  const draft={...idea,Studio_Matched_Media_Assets:selected,Production_Carousel_Slide_Count_Mode:"Target range",
    Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:8};
  assert.deepEqual(route(draft,request,media).ids,selected);
  assert.throws(()=>route({...draft,Production_Carousel_Slide_Count_Mode:"Exact",Production_Carousel_Slide_Count:8},request,media),/selection changed/);
  assert.throws(()=>route(draft,request,media.slice(1)),/selection changed/);
});

test("held operator-selected library photos remain fenced until explicit release and cannot be rematched",()=>{
  const requestId="recReq000000000001", hold="2027-01-01T02:44:24.193Z";
  const library=masters.map(a=>({...a,source:"library"}));
  const receipt={source:"held_operator_selection",request_id:requestId,hold_at:hold,action:"ready",allow_low_quality:true,selected:ids.map(id=>({id,confidence:"operator"}))};
  const held={...idea,Content_Profile:[profile],"Production Requests":[requestId],Studio_Candidate_Manual_Selection:true,
    Studio_Photo_Match_JSON:JSON.stringify(receipt),Candidate_Status:"On Hold",Studio_Hold_At:hold};
  const r={...request,Production_Notes:"origin=autonomous\nez-photo-wait=off"};
  assert.equal(ordinaryPhotoReadyDraft(held,r,library),true);
  assert.throws(()=>route(held,r,library),/held/);
  const released={...held,Candidate_Status:"Generated",Studio_Hold_At:null};
  assert.equal(route(released,r,library).operator,true);
  assert.throws(()=>route(released,r,[...library].reverse()),/operator selection changed/);
  assert.throws(()=>route({...released,Studio_Candidate_Manual_Selection:false},r,library),/operator selection changed/);
  assert.throws(()=>route({...released,Studio_Photo_Match_JSON:JSON.stringify({...receipt,request_id:"recDifferent"})},r,library),/operator selection changed/);
  const assets=ids.map(id=>({id,fields:{Content_Profile:[profile],Rights_Status:"Owned",Location:"Other subject"}}));
  assert.equal(verifyPhotoReadyCatalog(route(released,r,library),released,assets,profile,(_asset,options)=>{assert.equal(options.allowLowQuality,true);return null;}),true);
  assert.throws(()=>verifyPhotoReadyCatalog(route(released,r,library),released,assets,profile,()=>"rights"),/needs correction/);
  assert.throws(()=>verifyPhotoReadyCatalog(route(released,r,library),released,[{...assets[0],fields:{...assets[0].fields,Rights_Status:"Unknown"}},assets[1]],profile,()=>null),/needs correction/);
  assert.equal(photoReadyRematchDecision(released,r,library,assets,profile,()=>null,{ideaId:id,requestId,rows:[],job:{}}),null);
});
