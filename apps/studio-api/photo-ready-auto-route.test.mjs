import assert from "node:assert/strict";
import test from "node:test";
import { ordinaryPhotoReadyDraft, photoReadyDraftEvidence, photoReadyRoutePlan, photoReadyRoutePlanMatches, verifyPhotoReadyCatalog, photoReadyRematchDecision } from "./photo-ready-auto-route.mjs";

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
  const opts={ideaId:id,rows:[{fields:{Output_Status:"Draft"}}],job:{},now:0};
  const decide=(i=a,r=request,media=assets,o=opts)=>photoReadyRematchDecision(i,r,masters,media,profile,()=>null,o);
  assert.deepEqual(decide().invalid,[ids[0]]);
  assert.equal(decide({...a,Studio_Candidate_Manual_Selection:true}),null);
  assert.equal(decide({...a,Candidate_Status:"Approved"}),null);
  assert.equal(decide({...a,Studio_Hold_At:"now"}),null);
  assert.equal(decide({...a,Studio_Photo_Match_JSON:"{}"}),null);
  assert.equal(decide(a,{...request,Request_Status:"Submitted"}),null);
  assert.equal(decide(a,request,assets,{...opts,job:{step:"running"}}),null);
  assert.equal(decide(a,request,assets,{...opts,rows:[{fields:{Output_Status:"Draft",Platform_Output:["linked"]}}]}),null);
  assert.equal(decide(a,request,assets.slice(1)),null);
  assert.equal(decide(a,request,[{...assets[0],fields:{...assets[0].fields,Content_Profile:["other"]}},assets[1]]),null);
  assert.equal(photoReadyRematchDecision(a,request,masters,assets,profile,()=>"excluded",opts),null);
  assert.equal(decide(a,request,[{...assets[0],fields:assets[1].fields},assets[1]]),null);
});
