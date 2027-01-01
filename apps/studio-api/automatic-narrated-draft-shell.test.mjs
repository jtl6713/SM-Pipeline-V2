import test from "node:test";
import assert from "node:assert/strict";
import {linkedArmedNarratedDraft,narratedDraftShellReceipt,readNarratedDraftShell,adoptNarratedDraftShell} from "./automatic-narrated-draft-shell.mjs";
import {automaticNarratedCandidate,qualifyAutomaticNarratedSelection,reconcileAutomaticNarratedIdeas} from "./automatic-narrated-idea-readiness.mjs";
import {mergeIdeaProducerDirection} from "./idea-producer-direction.mjs";
const rec=n=>"rec"+String(n).padStart(14,"0"),uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const ids=[rec(1),rec(2),rec(3),rec(4),rec(5)],request=rec(20),profile=rec(30),ideaId=rec(40),timestamp="2026-12-30T22:53:56.873132Z", platforms=["Instagram","TikTok","YouTube","Facebook"];
const route={content_type:"Vertical Short Video",platforms}, now=()=>Date.parse("2027-01-01T04:53:13Z");
const fixture=()=>{
  const f={Candidate_Status:"Generated",Candidate_Title:"Palm House Magic",Idea_Summary:"Palm House explainer",Content_Profile:[profile],Primary_Location:"Palm House",
    Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Production_Content_Type:route.content_type,Production_Target_Platforms:platforms,
    Production_Include_Voiceover:"Yes",Asset_Sourcing_Mode:"existing",Studio_Photo_Wait_Status:"Not Needed",Studio_Candidate_Manual_Selection:true,
    Studio_Matched_Media_Assets:ids,Verified_Library_Asset_IDs:ids,Studio_Candidate_Auto_Assigned_Ids:ids,Production_Config_Notes:"media_asset_ids="+ids.join(","),
    Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:10,
    "Production Requests":[request],Studio_Idea_Arming_Receipt:{schema:"studio.idea-arming.1",source:"library_selection_ready",idea_id:ideaId,profile_id:profile,request_id:null,selected_ids:ids,selection_revision:uuid(6),armed_at:"2026-12-30T22:53:56.478Z"}};
  const row={id:uuid(1),airtable_record_id:ideaId,content_profile_id:uuid(2),updated_at:timestamp,created_at:timestamp,payload:f,status:"Generated",production_mode:"automatic",production_source:"idea"};
  const draft={id:uuid(3),airtable_record_id:request,idea_candidate_id:row.id,request_status:"Draft",created_at:timestamp,updated_at:timestamp,
    production_notes:mergeIdeaProducerDirection("",f.Idea_Summary),master_assets:[],master_asset_status:"None",output_plan:{},output_plan_status:"Needs Plan",variant_manifest:{},variant_status:null,production_job:{},promoted_content_item_id:null,
    publish_status:{Active:true,Idea_Candidate:[ideaId],Master_Content_Type:route.content_type,Target_Platforms:platforms,Script_Mode:"AI decides",Voiceover_Mode:"Yes",Requested_Script:null,Studio_Master_Asset_Count:0,Studio_Master_Asset_Status:"None"}};
  return {f,row,idea:{id:ideaId,fields:f},draft};
};
test("exact armed existing library Idea qualifies the same virgin Draft, not a duplicate",()=>{
 const {f,row,idea,draft}=fixture();
 assert.equal(automaticNarratedCandidate(f,now()).draftRequest,request);
 const receipt=narratedDraftShellReceipt(row,idea,ids,route,draft);
 assert.equal(receipt.request_id,request);assert.equal(receipt.arming_revision,f.Studio_Idea_Arming_Receipt.selection_revision);
 for(const override of [{Studio_Hold_At:timestamp},{Studio_Production_Mode:"manual"},{Studio_Idea_Arming_Receipt:null},{"Production Requests":[request,rec(99)]},{Verified_Library_Asset_IDs:ids.slice(1)},{Production_Request:[rec(99)]}]){
  assert.equal(linkedArmedNarratedDraft({...f,...override},ids),null);
 }
 for(const override of [{updated_at:"2026-12-31T10:00:00Z"},{idea_candidate_id:uuid(9)},{request_status:"Ready"},{master_assets:[{}]},{output_plan:{outputs:[]}},{variant_status:"Ready"},{promoted_content_item_id:uuid(8)},{production_notes:"Owner edited notes"},{publish_status:{...draft.publish_status,Requested_Script:"Owner script"}}])
  assert.equal(narratedDraftShellReceipt(row,idea,ids,route,{...draft,...override}),null);
});
test("child evidence or changed request refuses adoption; one exact CAS on valid draft",async()=>{
 const {row,idea,draft}=fixture();let writes=0,children=[],current=draft;
 const rest=async(_e,path,options={})=>{
   if(options.method==="PATCH"){writes++;assert.match(path,/request_status=eq.Draft/);assert.match(path,/updated_at=eq\./);assert.match(path,/idea_candidate_id=eq\./);return [{...current,...options.body}];}
   if(path.startsWith("production_requests?"))return [current];
   return children;
 };
 const expected=narratedDraftShellReceipt(row,idea,ids,route,draft);
 const args={row,idea,ids,route,expected,notes:"exact narration and unchanged human direction",script:"test narration",duration:15,assertLease:async()=>{}};
 children=[{id:uuid(42)}];assert.equal(await readNarratedDraftShell({},rest,row,idea,ids,route,expected),null);
 await assert.rejects(adoptNarratedDraftShell({},rest,args));assert.equal(writes,0);
 children=[];current={...draft,updated_at:"2027-01-01T00:00:00Z"};await assert.rejects(adoptNarratedDraftShell({},rest,args));assert.equal(writes,0);
 current=draft;assert.equal(await adoptNarratedDraftShell({},rest,args),request);assert.equal(writes,1);
});
test("reconciler queues exactly one existing-draft intent, without calling generic selection mutation",async()=>{
 const {row,f,draft}=fixture();let canonical=structuredClone(row),writes=0;
 const rest=async(_e,path,options={})=>{
  if(path.startsWith("production_requests?"))return [draft];
  if(path.startsWith("content_items?")||path.startsWith("production_request_outputs?"))return [];
  if(options.method==="PATCH"){writes++;canonical={...canonical,...options.body};return [canonical];}
  return canonical.payload.Studio_Selected_VO_Pending?[]:[canonical];
 };
 const auth={authorized:true,permissions:{ideas_promote:true,production_configure:true},user:{record_id:rec(80)},organization:{record_id:rec(81)},email:"test@example.test"};
 const asset=id=>({id,fields:{Content_Profile:[profile],Media_Class:"Image",Active:true,Do_Not_Use:false,Classification_Status:"Classified",Asset_Status:"Available",Raw_Source_Eligibility:"Eligible",Rights_Status:"Owned","Google Drive File ID":"drive-"+id,Location:"Palm House"}});
 const result=await reconcileAutomaticNarratedIdeas({},{
  authorization:auth,authorizedProfiles:[{id:profile}],now,uuid:()=>uuid(90),rest,
  shape:r=>({id:r.airtable_record_id,fields:r.payload}),rejectReason:()=>null,openRequests:async()=>[request],
  readProfile:async()=>({id:profile,fields:{Active:true,Autonomous_Produce_Enabled:true,Default_Formats:["Vertical Short Video"]}}),
  readAssetFamily:async(_e,ids)=>ids.map(asset),commit:()=>{throw Error("generic mutation forbidden");},limit:1
 });
 assert.equal(result.queued,1);assert.equal(writes,1);
 assert.equal(canonical.payload.Studio_Selected_VO_Pending.empty_draft.request_id,request);
 assert.deepEqual(canonical.payload.Studio_Idea_Arming_Receipt,f.Studio_Idea_Arming_Receipt);
 assert.deepEqual(canonical.payload.Studio_Automatic_Selected_VO_Source.selected_ids,ids);
});
