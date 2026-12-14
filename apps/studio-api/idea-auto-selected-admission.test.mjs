import test from "node:test";
import assert from "node:assert/strict";
import { automaticIdeaRouteDefaults, automaticSelectedIdeaAdmission } from "./idea-auto-selected-admission.mjs";
const ids=Array.from({length:9},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
const broad={Candidate_Status:"Generated",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Studio_Photo_Wait_Status:"Not Needed",Studio_Candidate_Manual_Selection:true,Studio_Matched_Media_Assets:ids,Production_Config_Notes:"media_asset_ids="+ids.join(","),Suggested_Format:["Thread"],Suggested_Platforms:["Threads","X"],Asset_Sourcing_Mode:"existing",Asset_Readiness:"Needs new media"};
test("Broad-style committed selection uses supported automatic format and destinations",()=>{
 const route=automaticIdeaRouteDefaults(broad);
 assert.equal(route.content_type,"Feed Post");
 assert.deepEqual(route.platforms,["Instagram","Facebook","TikTok","YouTube"]);
 assert.deepEqual(automaticSelectedIdeaAdmission(broad),{...route,ids});
});
test("no admission for manual, held, uncommitted, acquisition, dedicated or linked requests",()=>{
 for(const patch of [{Studio_Production_Mode:"manual"},{Studio_Production_Mode:null},{Candidate_Status:"On Hold"},{Studio_Candidate_Manual_Selection:false},{Studio_Matched_Media_Assets:ids.slice(1)},{Studio_Matched_Media_Assets:[...ids].reverse()},{Required_New_Image_Count:10},{Asset_Sourcing_Mode:"explore"},{Idea_Summary:"Shining Beyond Downtown"},{Production_Content_Type:"Vertical Short Video"},{Studio_Selected_VO_Pending:{status:"queued"}},{"Production Requests":["recOther"]},{"Content Items":["recOther"]},{Studio_Production_Source:"script_a_short"},{Test_Run_ID:"test"}])
   assert.equal(automaticSelectedIdeaAdmission({...broad,...patch}),null,JSON.stringify(patch));
});
test("explicit saved route stays authoritative and unsupported explicit destinations fail closed",()=>{
 assert.deepEqual(automaticIdeaRouteDefaults({...broad,Production_Content_Type:"Photo Set",Production_Target_Platforms:["Facebook"]}),{content_type:"Photo Set",platforms:["Facebook"]});
 assert.equal(automaticSelectedIdeaAdmission({...broad,Production_Target_Platforms:["X"]}),null);
});

test("Coconut Grove automatic Photo Set meets a five-to-ten target with six selected originals",()=>{
 const selected=ids.slice(0,6);
 const notes="media_asset_ids="+selected.join(",")+"\\nez-photo-manage-pause=2026-12-12T06:47:21.613Z\\norigin=prepare-to-review";
 const idea={...broad,Production_Content_Type:"Photo Set",Production_Target_Platforms:["Instagram","Facebook","TikTok"],Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count:10,Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:10,Studio_Matched_Media_Assets:selected,Production_Config_Notes:notes};
 assert.deepEqual(automaticSelectedIdeaAdmission(idea,Date.parse("2026-12-14T03:00:00Z")),{content_type:"Photo Set",platforms:["Instagram","Facebook","TikTok"],ids:selected});
 assert.equal(automaticSelectedIdeaAdmission({...idea,Studio_Matched_Media_Assets:selected.slice(0,4)}),null);
});
