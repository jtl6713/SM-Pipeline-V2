import test from "node:test";
import assert from "node:assert/strict";
import { automaticIdeaRouteDefaults, automaticSelectedIdeaAdmission, validateExistingCandidateAssignment, qualifyAutomaticSelection, validateAutomaticSelection } from "./idea-auto-selected-admission.mjs";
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


test("native selected Photo Set enforces exact and bounded counts, hold and complete explicit destinations",()=>{
 const selected=ids.slice(0,6), native={...broad,Production_Content_Type:"Photo Set",Studio_Matched_Media_Assets:selected,
   Production_Config_Notes:"media_asset_ids="+selected.join(","),Production_Target_Platforms:["Instagram","Facebook","TikTok"]};
 const selection=(n)=>({...native,Studio_Matched_Media_Assets:ids.slice(0,n),Production_Config_Notes:"media_asset_ids="+ids.slice(0,n).join(",")});
 const range={Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:7};
 const exact={Production_Carousel_Slide_Count_Mode:"Exact",Production_Carousel_Slide_Count:6};
 assert.ok(automaticSelectedIdeaAdmission({...selection(5),...range}));
 assert.ok(automaticSelectedIdeaAdmission({...selection(7),...range}));
 assert.equal(automaticSelectedIdeaAdmission({...selection(4),...range}),null);
 assert.equal(automaticSelectedIdeaAdmission({...selection(8),...range}),null);
 assert.ok(automaticSelectedIdeaAdmission({...native,...exact}));
 assert.equal(automaticSelectedIdeaAdmission({...selection(7),...exact}),null);
 assert.equal(automaticSelectedIdeaAdmission({...native,Studio_Hold_At:"2026-12-13"}),null);
 assert.equal(automaticSelectedIdeaAdmission({...native,Production_Target_Platforms:["Instagram","X"]}),null);
 assert.equal(automaticSelectedIdeaAdmission({...native,Production_Target_Platforms:["Instagram","Instagram"]}),null);
 assert.equal(automaticSelectedIdeaAdmission({...native,...range,Production_Carousel_Slide_Count_Max:null}),null);
});

test("native dispatcher checks catalog source rights and duplicate original master without modifying the saved package",async()=>{
 const profileId="rec00000000000099";
 const selected=ids.slice(0,6), plan={}, lease={job:{idea_id:"rec00000000000098"}};
 const env={STUDIO_MEDIA:{},AIRTABLE_MEDIA_TABLE_ID:"media"};
 const idea={id:lease.job.idea_id,revision:"2026-12-16T12:00:00.123456Z",fields:{Content_Profile:[profileId]}};
 const admission={content_type:"Photo Set",platforms:["Instagram","Facebook","TikTok"],ids:selected};
 const f=(r,k)=>r?.fields?.[k];
 const make=(id)=>({id,fields:{Content_Profile:[profileId],Media_Class:"Image",Asset_Role:"Raw Photo",
   Active:true,Do_Not_Use:false,Classification_Status:"Classified",Asset_Status:"Available",
   Rights_Status:"Owned","Google Drive File ID":"drive-"+id,"Asset Name":"Photo "+id}});
 let assets=selected.map(make), errors=[],observed=[];
 const deps={firstLinkedRecordId:v=>v?.[0],f,airtableFetch:async(_e,table,id)=>table==="profile"?
   {id,fields:{Active:true,Autonomous_Produce_Enabled:true}}:assets.find(a=>a.id===id),
   STUDIO_IDEA_PROFILE_TABLE_ID:"profile",readyProductionFinishClaim:async(_b,_l,patch)=>{errors.push(patch);return patch},
   ideaLibraryRejectReason:a=>a.fields.blocked?"Third-party overlay review required":null,observeQualification:r=>{observed.push(r);throw Error("telemetry unavailable");}};
 const readOnly=await qualifyAutomaticSelection(env,idea,admission,deps);
 assert.deepEqual(readOnly,{status:"ready",profileId,libraryIds:selected,contentType:"Photo Set",platforms:admission.platforms});
 assert.deepEqual(plan,{});assert.equal(errors.length,0);
 assert.equal(await validateAutomaticSelection(env,idea,lease,plan,admission,deps),null);
 assert.deepEqual(plan,{libraryIds:selected,contentType:"Photo Set",platforms:admission.platforms});assert.equal(observed.at(-1).outcome,'ready');assert.equal(observed.at(-1).revision,idea.revision);
 for(const [patch,reason] of [
   [{Rights_Status:"Unknown"},/usage rights/],
   [{Asset_Role:"Final Output"},/Raw Photo/],
   [{Classification_Status:"Needs Review"},/classification/],
   [{Content_Profile:["rec00000000000097"]},/content profile/],
   [{Raw_Source_Eligibility:"Ineligible"},/eligibility/],
   [{blocked:true},/overlay/],
   [{"Google Drive File ID":"drive-"+selected[0]},/duplicate original/],
 ]) {
   assets=selected.map(make);Object.assign(assets[3].fields,patch);
   const empty={};
   const result=await validateAutomaticSelection(env,idea,lease,empty,admission,deps);
   assert.equal(result.status,"retry_wait");
   assert.match(result.last_error,reason);
   assert.ok(result.last_error.includes(selected[3]));
   assert.deepEqual(empty,{});
   assert.deepEqual(admission.ids,selected);
 }
 assets=selected.map(make);
 await assert.rejects(validateAutomaticSelection(env,idea,lease,{},admission,{...deps,
   airtableFetch:async()=>{throw Error("service unavailable")}
 }),/service unavailable/);
});

test("watcher validation accepts narrated projection without entering native admission",()=>{
 const p={...broad,Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Yes",Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:10,Studio_Candidate_Auto_Assigned_Ids:ids};
 assert.equal(automaticSelectedIdeaAdmission(p),null);
 assert.equal(validateExistingCandidateAssignment(p),true);
 for(const patch of [{Production_Include_Voiceover:"No"},{Studio_Production_Mode:"manual"},{Studio_Hold_At:"held"},{Production_Carousel_Slide_Count_Max:11},{Studio_Matched_Media_Assets:ids.slice(1)},{Studio_Selected_VO_Pending:{status:"queued"}},{"Production Requests":["recOther"]}])assert.equal(validateExistingCandidateAssignment({...p,...patch}),false);
 assert.equal(validateExistingCandidateAssignment(broad),true);
});
