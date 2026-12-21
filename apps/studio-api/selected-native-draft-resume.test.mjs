import test from "node:test";
import assert from "node:assert/strict";
import {automaticSelectedIdeaAdmission,automaticSelectedDraftCandidate,automaticSelectedDraftAdmission,verifyEmptySelectedDraftRequest} from "./idea-auto-selected-admission.mjs";
const rec=n=>"rec"+String(n).padStart(14,"0");
const ideaId=rec(11),requestId=rec(22),profileId=rec(33),ids=[rec(1),rec(2),rec(3),rec(4)],now=Date.parse("2026-12-18T13:00:00Z");
const idea={id:ideaId,fields:{Candidate_Status:"Generated",Candidate_Title:"Ventra On Your Phone",Idea_Summary:"Show how to add Ventra to phone for faster CTA boarding.",Asset_Sourcing_Mode:"existing",Content_Profile:[profileId],Studio_Production_Mode:"automatic",Studio_Production_Source:"idea","Production Requests":[requestId],Studio_Photo_Wait_Status:"Not Needed",Studio_Candidate_Manual_Selection:true,Studio_Matched_Media_Assets:ids,Production_Config_Notes:"media_asset_ids="+ids.join(",")+"\nez-photo-manage-pause=2026-12-17T08:15:36.049Z",Production_Content_Type:"Feed Post",Suggested_Platforms:["Threads","X"],Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:1,Production_Carousel_Slide_Count_Max:4}};
const request={id:requestId,fields:{Active:true,Request_Status:"Draft",Idea_Candidate:[ideaId],Master_Content_Type:"Feed Post",Target_Platforms:["Instagram","Facebook","TikTok","YouTube"],Studio_Master_Asset_Status:"None",Studio_Master_Asset_Count:0,Studio_Master_Assets_JSON:"[]",Studio_Output_Plan_Status:"Needs Plan",Studio_Output_Plan_JSON:"{}",Studio_Variant_Manifest_JSON:"{}",Studio_Production_Job_JSON:"{}",Production_Notes:"origin=prepare-to-review\n\nIdea creative direction (human-authored; never an asset authorization):\nShow how to add Ventra to phone"}};
test("exact interrupted ordinary native Draft is discoverable but cannot create a second request",()=>{
 assert.equal(automaticSelectedIdeaAdmission(idea.fields,now),null);
 assert.deepEqual(automaticSelectedDraftCandidate(idea.fields,now),{content_type:"Feed Post",platforms:request.fields.Target_Platforms,ids,request_id:requestId});
 assert.deepEqual(automaticSelectedDraftAdmission(idea,request,now),{content_type:"Feed Post",platforms:request.fields.Target_Platforms,ids,request_id:requestId});
 // Hollow reciprocal list can only use a separately resolved canonical request.
 assert.ok(automaticSelectedDraftAdmission({...idea,fields:{...idea.fields,"Production Requests":[]}},request,now));
});
test("never replace media, plan, active work, revisions, user holds, platform scope or alternate request",()=>{
 for(const override of [{Active:false},{Request_Status:"Ready"},{Request_Status:"Submitted"},{Test_Run_ID:"test"},{Submitted_At:"2026-12-18"},{Promoted_Content_Item:[rec(77)]},{Studio_Master_Asset_Status:"Ready"},{Studio_Master_Asset_Count:1},{Studio_Master_Assets_JSON:"[{}]"},{Studio_Master_Media_Assets:[ids[0]]},{Studio_Output_Plan_Status:"Ready"},{Studio_Output_Plan_JSON:'{"items":[{}]}'},{Studio_Variant_Status:"Preparing"},{Studio_Variant_Manifest_JSON:'{"items":[{}]}'},{Studio_Production_Job_JSON:'{"step":"queued"}'},{Production_Notes:"origin=prepare-to-review\n[factory-revision-open]"},{Production_Notes:"origin=manual"},{Master_Content_Type:"Carousel"},{Target_Platforms:["Instagram"]},{Idea_Candidate:[rec(44)]},{Content_Profile:[rec(44)]}])assert.equal(automaticSelectedDraftAdmission(idea,{...request,fields:{...request.fields,...override}},now),null,JSON.stringify(override));
 for(const override of [{Studio_Production_Mode:"manual"},{Studio_Hold_At:"2026-12-18"},{Candidate_Status:"On Hold"},{Studio_Production_Source:"story_first"},{Studio_Matched_Media_Assets:ids.slice().reverse()},{"Production Requests":[requestId,rec(44)]},{Production_Request:"invalid"},{Production_Config_Notes:"media_asset_ids="+ids.join(",")+"\nez-photo-manage-pause=2026-12-19T00:00:00Z"},{Studio_Selected_VO_Receipt:{}}])assert.equal(automaticSelectedDraftAdmission({...idea,fields:{...idea.fields,...override}},request,now),null,JSON.stringify(override));
 assert.equal(automaticSelectedDraftAdmission(idea,{...request,id:rec(999)},now),null);
});
test("typed canonical request, parent and all plan rows must prove empty, including inactive destinations",async()=>{
 let mode="ok",paths=[];
 const rest=async(_env,path)=>{paths.push(path);if(path.startsWith("idea_candidates?"))return mode==="ambiguousIdea"?[]:[{id:"idea-uuid"}];
 if(path.startsWith("production_requests?"))return mode==="wrongOwner"?[{id:"req-uuid",idea_candidate_id:"other",request_status:"Draft"}]:mode==="promoted"?[{id:"req-uuid",idea_candidate_id:"idea-uuid",promoted_content_item_id:"parent",request_status:"Draft"}]:[{id:"req-uuid",idea_candidate_id:"idea-uuid",request_status:"Draft"}];
 if(path.startsWith("content_items?"))return mode==="parent"?[{id:"parent"}]:[];
 if(path.startsWith("production_request_outputs?"))return mode==="output"?[{id:"destination"}]:mode==="unavailable"?null:[];
 throw Error("unplanned read");};
 assert.equal(await verifyEmptySelectedDraftRequest({},idea,request,{rest}),true);
 assert.ok(paths.some(p=>p.startsWith("production_request_outputs?")&&!p.includes("enabled")));
 for(mode of ["ambiguousIdea","wrongOwner","promoted","parent","output","unavailable"])assert.equal(await verifyEmptySelectedDraftRequest({},idea,request,{rest}),false,mode);
});


test("explicit human selection waiver survives exact empty draft resume, never an automatic receipt",()=>{
 const human={...idea,fields:{...idea.fields,Studio_Candidate_Auto_Assigned_Ids:null}};
 assert.equal(automaticSelectedDraftCandidate(human.fields,now).allowLowQuality,true);
 assert.equal(automaticSelectedDraftAdmission(human,request,now).allowLowQuality,true);
 const machine={...idea,fields:{...idea.fields,Studio_Candidate_Auto_Assigned_Ids:ids}};
 assert.equal(automaticSelectedDraftAdmission(machine,request,now).allowLowQuality,undefined);
 assert.equal(automaticSelectedDraftAdmission(human,{...request,fields:{...request.fields,Studio_Master_Asset_Count:1}},now),null);
});
