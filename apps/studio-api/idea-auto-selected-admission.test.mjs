import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readyProductionOutputsAwaitingFinalApproval} from "./ready-production-queue.mjs";
import { automaticIdeaRouteDefaults, automaticSelectedIdeaAdmission, validateExistingCandidateAssignment, qualifyAutomaticSelection, validateAutomaticSelection, nativeSelectionIdentity, recordVerifiedNativeSelection, monitorReadyProductionRequest, observedPublishedProductionFamily } from "./idea-auto-selected-admission.mjs";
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
 assert.ok(automaticSelectedIdeaAdmission({...selection(8),...range}));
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
 for(const patch of [{Production_Include_Voiceover:"No"},{Studio_Production_Mode:"manual"},{Studio_Hold_At:"held"},{Production_Carousel_Slide_Count_Max:4},{Studio_Matched_Media_Assets:ids.slice(1)},{Studio_Selected_VO_Pending:{status:"queued"}},{"Production Requests":["recOther"]}])assert.equal(validateExistingCandidateAssignment({...p,...patch}),false);
 assert.equal(validateExistingCandidateAssignment(broad),true);
});


test("explicit candidate-save receipt carries low-quality advisory; automatic and ambiguous selections do not",()=>{
 const selected=ids.slice(0,8);
 const base={...broad,Production_Content_Type:"Carousel",Production_Target_Platforms:["Instagram","TikTok"],
   Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:8,
   Studio_Matched_Media_Assets:selected,Production_Config_Notes:"media_asset_ids="+selected.join(",")};
 assert.equal(automaticSelectedIdeaAdmission({...base,Studio_Candidate_Auto_Assigned_Ids:null}).allowLowQuality,true);
 for(const marker of [undefined,[],selected,"",false]) {
   assert.equal(automaticSelectedIdeaAdmission({...base,Studio_Candidate_Auto_Assigned_Ids:marker}).allowLowQuality,undefined);
 }
 assert.equal(automaticSelectedIdeaAdmission({...base,Studio_Candidate_Auto_Assigned_Ids:null,Studio_Hold_At:"held"}),null);
 assert.equal(automaticSelectedIdeaAdmission({...base,Studio_Candidate_Auto_Assigned_Ids:null,Studio_Production_Mode:"manual"}),null);
});
test("owner reviewed native ordered selection passes the narrow low quality waiver only; hard blockers remain",async()=>{
 const profileId="rec00000000000099",selected=ids.slice(0,8);
 const fields={...broad,Content_Profile:[profileId],Production_Content_Type:"Carousel",Production_Target_Platforms:["Instagram","TikTok"],
   Studio_Matched_Media_Assets:selected,Production_Config_Notes:"media_asset_ids="+selected.join(","),Studio_Candidate_Auto_Assigned_Ids:null};
 const idea={id:"rec00000000000098",fields};
 const admission=automaticSelectedIdeaAdmission(fields);
 const make=id=>({id,fields:{Content_Profile:[profileId],Media_Class:"Image",Asset_Role:"Raw Photo",Active:true,
   Do_Not_Use:false,Classification_Status:"Classified",Asset_Status:"Available",Rights_Status:"Owned","Google Drive File ID":"drive-"+id,
   "Asset Name":"Photo "+id}});
 let assets=selected.map(make);
 const f=(r,k)=>r?.fields?.[k];
 const deps={f,firstLinkedRecordId:v=>v?.[0],STUDIO_IDEA_PROFILE_TABLE_ID:"profile",
   airtableFetch:async(_e,table,id)=>table==="profile"?{id,fields:{Active:true,Autonomous_Produce_Enabled:true}}:assets.find(a=>a.id===id),
   ideaLibraryRejectReason:(a,{allowLowQuality}={})=>a.fields.overlay?"overlay review":a.fields.lowQuality&&!allowLowQuality?"low quality":null,
   readyProductionFinishClaim:async(_b,_l,p)=>p};
 const env={STUDIO_MEDIA:{},AIRTABLE_MEDIA_TABLE_ID:"media"};
 assets[6].fields.lowQuality=true;
 const plan={};
 assert.equal(await validateAutomaticSelection(env,idea,{},plan,admission,deps),null);
 assert.deepEqual(plan,{libraryIds:selected,contentType:"Carousel",platforms:["Instagram","TikTok"],allowLowQuality:true});
 const automatic={...idea,fields:{...fields,Studio_Candidate_Auto_Assigned_Ids:selected}};
 assert.match((await qualifyAutomaticSelection(env,automatic,automaticSelectedIdeaAdmission(automatic.fields),deps)).reason,/low quality/);
 assert.match((await qualifyAutomaticSelection(env,automatic,admission,deps)).reason,/low quality/);
 for(const [patch,reason] of [[{overlay:true},/overlay/],[{Do_Not_Use:true},/Do Not Use/],[{Rights_Status:"Unknown"},/rights/],
   [{Raw_Source_Eligibility:"Ineligible"},/eligibility/],[{"Google Drive File ID":""},/master/],
   [{Content_Profile:["rec00000000000097"]},/profile/],[{"Google Drive File ID":"drive-"+selected[0]},/duplicate/]]){
   assets=selected.map(make);Object.assign(assets[6].fields,{lowQuality:true,...patch});
   assert.match((await qualifyAutomaticSelection(env,idea,admission,deps)).reason,reason);
 }
});


test("real library guard admits explicit creative advisories and transport forwards only true",async()=>{
 const source=readFileSync(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
 const extract=name=>{
   const start=source.indexOf("export function "+name+"(")>=0?source.indexOf("export function "+name+"("):source.indexOf("export async function "+name+"(");
   assert.ok(start>=0,name);
   const end=source.indexOf("/*__STUDIO_WORKER_END:"+name+"__*/",start);
   assert.ok(end>start,name);
   return source.slice(start,end).replace(/^export /,"");
 };
 const f=(r,k)=>r.fields[k];
 const getter=new Function("f","ownerOverrideReceiptCurrent","googleDriveFileId",extract("ideaLibraryIsEligibleImage")+"\nreturn ideaLibraryIsEligibleImage;");
 const eligible=getter(f,r=>r.overrideValid!==false,r=>r.fields["Google Drive File ID"]);
 const row={id:ids[0],fields:{Media_Class:"Image",Classification_Status:"Classified",Asset_Status:"Available",Active:true,
   Raw_Source_Eligibility:"Eligible",Rights_Status:"Owned",Exclusion_Reasons:["Low Quality"],"Google Drive File ID":"source"}};
 assert.equal(eligible(row),true,"Low Quality never blocks a photo");
 assert.equal(eligible(row,{allowLowQuality:true}),true);
 const creative={...row,fields:{...row.fields,Exclusion_Reasons:["Low Quality","Wrong Subject"]}};
 assert.equal(eligible(creative),false);
 assert.equal(eligible(creative,{allowLowQuality:true}),true);
 for(const patch of [{Exclusion_Reasons:["Wrong Subject","Watermarked/Branded"]},{Exclusion_Reasons:["Watermarked/Branded"]},
   {Exclusion_Reasons:["Wrong Subject"],Rights_Status:"Unknown"},
   {Do_Not_Use:true},{Active:false},{Raw_Source_Eligibility:"Ineligible"},{Classification_Status:"Needs Review"},
   {"Google Drive File ID":""},{Potential_Match_Notes:"QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW"}])
   assert.equal(eligible({...row,fields:{...row.fields,...patch}},{allowLowQuality:true}),false,JSON.stringify(patch));
 assert.equal(eligible({...row,overrideValid:false},{allowLowQuality:true}),false);
 const attach=new Function("attachItem4LibraryAssets",extract("attachItem4LibraryAssetIds")+"\nreturn attachItem4LibraryAssetIds;")(
   async req=>req.json());
 assert.deepEqual(await attach({},ids[0],ids,{}),{media_asset_ids:ids});
 assert.deepEqual(await attach({},ids[0],ids,{},{allowLowQuality:true}),{media_asset_ids:ids,allow_low_quality:true});
 const dispatch=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
 assert.ok(dispatch.includes("selectedResume.ids,authorization,{allowLowQuality:qualification.allowLowQuality===true}"));
 assert.ok(dispatch.includes("plan.libraryIds, authorization,{allowLowQuality:plan.allowLowQuality===true}"));
});

test("monitor does not retire an incomplete plan even when the single materialized output is ready",async()=>{
 const request={id:"recPlan",fields:{Studio_Output_Plan_Status:"Ready",Studio_Output_Plan_JSON:JSON.stringify({schema_version:"item4.output-plan.1",production_request_record_id:"recPlan",items:[{platform:"Instagram",output_type:"Carousel"},{platform:"TikTok",output_type:"Multi-Photo"}]})}};
 const ig={id:"recIg",fields:{Platform:"Instagram",Studio_Output_Type:"Carousel"}},tt={id:"recTt",fields:{Platform:"TikTok",Studio_Output_Type:"Multi-Photo"}};
 let outputs=[ig],advances=0,reads=0;
 const deps={f:(r,k)=>r.fields[k],listStudioContinuationCandidates:async()=>{reads++;return outputs;},readyProductionOutputsAwaitingFinalApproval:()=>true,
   productionNotesRevisionOpen:()=>false,parseStudioProductionJob:()=>({step:"done"}),enqueueStudioProductionJob:async()=>{},
   advanceStudioProductionOutputs:async()=>{advances++;}};
 const partial=await monitorReadyProductionRequest({},request,deps);
 assert.equal(partial.complete,false);
 assert.deepEqual(partial.missing_output_routes,["TikTok / Multi-Photo"]);
 assert.equal(advances,1);
 assert.equal(reads,1);
 outputs=[ig,tt];
 assert.equal((await monitorReadyProductionRequest({},request,deps)).complete,true);
 assert.equal(advances,1);
 assert.equal(reads,2);
});
test("native selection wake identity changes only with material selection, route, owner receipt or request",()=>{
 const base={ids:ids.slice(0,5),platforms:["Instagram","TikTok"],content_type:"Carousel",allowLowQuality:true};
 assert.equal(nativeSelectionIdentity(base),nativeSelectionIdentity({...base,unrelated:"changed"}));
 for(const patch of [{ids:[...base.ids].reverse()},{platforms:["Instagram"]},{allowLowQuality:false},{request_id:ids[8]}])
   assert.notEqual(nativeSelectionIdentity(base),nativeSelectionIdentity({...base,...patch}));
 assert.equal(nativeSelectionIdentity(null),null);
});

test("count-qualified native readiness is written once with exact revision and unchanged selection",async()=>{
 const selected=ids.slice(0,6), idea={id:"rec00000000000098",revision:"2026-12-20T07:00:00Z",fields:{...broad,Studio_Matched_Media_Assets:selected,Production_Config_Notes:"media_asset_ids="+selected.join(","),Production_Content_Type:"Carousel",Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:8}};
 const admission=automaticSelectedIdeaAdmission(idea.fields);
 const qualification={status:"ready",libraryIds:selected},original=structuredClone(idea.fields);
 let reads=0,writes=0;
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",updated_at:idea.revision,status:"Generated",production_mode:"automatic",production_source:"idea",payload:original};
 const rest=async(_env,path,options={})=>{
  assert.match(path,/airtable_record_id=eq\.rec00000000000098&updated_at=eq\./);
  if(options.method==="PATCH"){
   writes++;
   assert.deepEqual(options.body.payload,{...original,Asset_Readiness:"Library candidates",Verified_Library_Asset_IDs:selected});
   return [{...row,...options.body}];
  }
  reads++;return [row];
 };
 assert.equal(await recordVerifiedNativeSelection({},idea,admission,qualification,{rest}),true);
 assert.equal(idea.fields.Asset_Readiness,"Library candidates");
 assert.deepEqual(idea.fields.Verified_Library_Asset_IDs,selected);
 assert.equal(await recordVerifiedNativeSelection({},idea,admission,qualification,{rest}),true);
 assert.equal(reads,1);assert.equal(writes,1);
 assert.equal(await recordVerifiedNativeSelection({},idea,admission,{status:"waiting_assets"},{rest}),false);
 assert.equal(writes,1);
});

test("automatic monitoring preserves open revisions and avoids duplicate work on ambiguous output links",async()=>{
 const request={id:"recPlan",fields:{Studio_Output_Plan_Status:"Ready",Studio_Output_Plan_JSON:{
  schema_version:"item4.output-plan.1",production_request_record_id:"recPlan",items:[{platform:"Instagram",output_type:"Carousel"}]}}};
 const row={id:"recIg",fields:{Platform:"Instagram",Studio_Output_Type:"Carousel"}};
 let revision=true,reads=0;
 const deps={f:(r,k)=>r.fields[k],listStudioContinuationCandidates:async(_env,options)=>{
  assert.equal(options.requireCompleteRead,true);reads++;return [row,row];},
  readyProductionOutputsAwaitingFinalApproval:()=>true,productionNotesRevisionOpen:()=>revision,
  parseStudioProductionJob:()=>null,enqueueStudioProductionJob:()=>assert.fail("unexpected producer"),
  advanceStudioProductionOutputs:()=>assert.fail("unexpected advancement")};
 const held=await monitorReadyProductionRequest({},request,deps);
 assert.equal(held.complete,false);assert.equal(held.blocked,true);assert.equal(reads,0);
 revision=false;
 const ambiguous=await monitorReadyProductionRequest({},request,deps);
 assert.equal(ambiguous.plan_check_reason,"output_identity_or_route_conflict");
 assert.equal(ambiguous.complete,false);assert.equal(reads,1);
});

test("a failed linked output family read does not look like a missing destination",async()=>{
 const source=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 const body=source.slice(source.indexOf("export async function listStudioContinuationCandidates("),
  source.indexOf("/*__STUDIO_WORKER_END:listStudioContinuationCandidates__")).replace("export ","");
 class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
 let batchCalls=0,individualCalls=0,links=ids.slice(0,3),failed=true;
 const list=Function("outputRowsForProductionRequest","arrayOrEmpty","f","airtableFetch","HttpError","readSupabaseExactOutputFamily",
  body+";return listStudioContinuationCandidates")(async()=>[{Platform_Output:links}],x=>x,
  (r,k)=>r[k],async(_env,_table,id)=>{individualCalls++;if(id===ids[1])throw Error("unavailable");return {id};},HttpError,
  async(_env,requested)=>{batchCalls++;assert.deepEqual(requested,links);if(failed)throw Error("unavailable");return requested.map(id=>({id}));});
 const opts={requestRecordId:ids[8],requireCompleteRead:true};
 await assert.rejects(list({},opts),{status:503});assert.equal(batchCalls,1);assert.equal(individualCalls,0);
 await assert.rejects(list({},{...opts,limit:2}),{status:409});assert.equal(batchCalls,1);
 failed=false;
 assert.deepEqual(await list({},opts),links.map(id=>({id})));assert.equal(batchCalls,2);
 links=[ids[0],ids[0]];
 await assert.rejects(list({},opts),{status:409});assert.equal(batchCalls,2);
 links=ids.slice(0,3);
 assert.deepEqual(await list({},{requestRecordId:ids[8]}),[{id:ids[0]},{id:ids[2]}]);assert.equal(individualCalls,3);
});

test("complete operator-held-only family avoids producer and continuation work but remains incomplete",async()=>{
 const request={id:"recPlan",fields:{Studio_Output_Plan_Status:"Ready",Studio_Output_Plan_JSON:{
   schema_version:"item4.output-plan.1",production_request_record_id:"recPlan",items:[
    {platform:"Instagram",output_type:"Carousel"},{platform:"TikTok",output_type:"Multi-Photo"}]}}};
 const common={Output_Status:"Ready for Review",Review_Status:"Pending Review",Publish_Status:"Not Ready",
   Render_Status:"Native Photo Route",Output_Caption:"Caption",Selected_Clip_Count:2,
   Studio_Preview_URL:"https://media.chicagoshining.com/studio/preview.jpg",
   Thumbnail_URL:"https://media.chicagoshining.com/studio/cover.jpg"};
 const ig={id:"recIg",fields:{...common,Platform:"Instagram",Studio_Output_Type:"Carousel"}};
 const tt={id:"recTt",fields:{...common,Platform:"TikTok",Studio_Output_Type:"Multi-Photo",Do_Not_Publish:true}};
 let outputs=[ig,tt],reads=0,enqueues=0,advances=0;
 const deps={f:(r,k)=>r.fields[k],listStudioContinuationCandidates:async()=>{reads++;return outputs;},
  readyProductionOutputsAwaitingFinalApproval,productionNotesRevisionOpen:()=>false,
  parseStudioProductionJob:()=>({step:"blocked"}),enqueueStudioProductionJob:async()=>{enqueues++;},
  advanceStudioProductionOutputs:async()=>{advances++;}};
 const held=await monitorReadyProductionRequest({},request,deps);
 assert.equal(held.complete,false);
 assert.equal(held.plan_check_reason,"planned_output_operator_hold");
 assert.deepEqual(held.pending_output_routes,["TikTok / Multi-Photo"]);
 assert.deepEqual([reads,enqueues,advances],[1,0,0]);
 outputs=[ig,{...tt,fields:{...tt.fields,Do_Not_Publish:false}}];
 assert.equal((await monitorReadyProductionRequest({},request,deps)).complete,true);
 assert.deepEqual([reads,enqueues,advances],[2,0,0]);
 outputs=[{...ig,fields:{...ig.fields,Output_Status:"In Production"}},tt];
 assert.equal((await monitorReadyProductionRequest({},request,deps)).plan_check_reason,"planned_output_not_factory_ready");
 assert.deepEqual([reads,enqueues,advances],[3,1,1]);
 outputs=[tt];
 assert.equal((await monitorReadyProductionRequest({},request,deps)).plan_check_reason,"planned_output_missing");
 assert.deepEqual([reads,enqueues,advances],[4,2,2]);
});

test("#5787 a completed producer with distinct rendered, locally Published saved outputs retires only the Production monitor",async()=>{
 const [idea,profile,parent,req,y,r,s]=ids;
 const request={id:req,fields:{Request_Status:"Promoted",Idea_Candidate:[idea],Content_Profile:[profile],Promoted_Content_Item:[parent],Studio_Output_Plan_Status:"Ready",Studio_Output_Plan_JSON:{
  schema_version:"item4.output-plan.1",production_request_record_id:req,items:[{platform:"YouTube",output_type:"Short"},{platform:"Facebook",output_type:"Reel"},{platform:"Facebook",output_type:"Story"}]}}};
 const make=(id,n,platform,type,review)=>({id,fields:{Output_ID:n,Platform:platform,Studio_Output_Type:type,Content_Item:[parent],Content_Profile:[profile],
  Output_Status:"Published",Publish_Status:"Published",Review_Status:review,Do_Not_Publish:false,Render_Status:"Rendered",
  Published_At:"2026-12-18T15:04:24Z",Final_File_URL:"https://drive.google.com/file/d/example/view",Studio_Preview_URL:"https://media.chicagoshining.com/preview/video.mp4",Remotion_Job_ID:"job-20261217191215-exact"}});
 const outputs=[make(y,13250,"YouTube","Short",null),make(r,13255,"Facebook","Reel","Approved"),make(s,13256,"Facebook","Story","Approved")];
 const job={step:"done",job_id:"spj-e449d3e40e64"};
 let reads=0,advances=0;
 const deps={listStudioContinuationCandidates:async()=>{reads++;return outputs;},readyProductionOutputsAwaitingFinalApproval,
  f:(r,k)=>r.fields[k],productionNotesRevisionOpen:()=>false,parseStudioProductionJob:()=>job,enqueueStudioProductionJob:()=>assert.fail("never restart a done producer"),advanceStudioProductionOutputs:()=>{advances++;}};
 const report=await monitorReadyProductionRequest({},request,deps);
 assert.equal(report.complete,true);assert.equal(report.plan_check_reason,"all_planned_outputs_rendered_canonical_published");
 assert.equal(report.output_count,3);assert.equal(report.expected_output_count,3);assert.deepEqual(report.pending_output_routes,[]);
 assert.equal(report.factory_boundary_receipt,undefined);assert.equal(report.downstream_publication_observation.factory_receipt_verified,false);
 assert.equal(report.downstream_publication_observation.provider_publication_verified,false);
 assert.deepEqual(report.downstream_publication_observation.output_ids,[y,r,s].sort());assert.deepEqual([reads,advances],[1,0]);
 const coverage={complete:false,plan_check_reason:"planned_output_not_factory_ready",expected_output_count:3,output_count:3,missing_output_routes:[],pending_output_routes:["YouTube / Short"]};
 for(const patch of [{Render_Status:"Blocked"},{Final_File_URL:null},{Studio_Preview_URL:null},{Remotion_Job_ID:null},{Publish_Status:"Publishing"},
   {Published_At:"not a time"},{Published_At:"2099-01-01T00:00:00Z"},{Review_Status:"Rejected"},{Do_Not_Publish:true},
   {Publish_Hold_Reason:"owner hold"},{Test_Run_ID:"test"},{Content_Profile:[ids[8]]},{Content_Item:[ids[8]]},
   {Factory_Review_Handoff_Safety_Hold_At:"2026-12-27T00:00:00Z"},{Output_ID:13255}])
   assert.equal(observedPublishedProductionFamily(request,[{...outputs[0],fields:{...outputs[0].fields,...patch}},...outputs.slice(1)],coverage,job),null,JSON.stringify(patch));
 for(const modifier of [{step:"render"},{paused:true},{lease_token:"active"}])
   assert.equal(observedPublishedProductionFamily(request,outputs,coverage,{...job,...modifier}),null);
 assert.equal(observedPublishedProductionFamily(request,outputs.slice(1),coverage,job),null);
 assert.equal(observedPublishedProductionFamily(request,outputs,{...coverage,plan_check_reason:"output_identity_or_route_conflict"},job),null);
 assert.equal(observedPublishedProductionFamily(request,outputs,{...coverage,missing_output_routes:["TikTok / Video"]},job),null);
 const legacy={...request,fields:{...request.fields,Content_Profile:[]}};
 const scope={idea:{id:idea,fields:{Content_Profile:[profile]}},profileId:profile};
 assert.equal(observedPublishedProductionFamily(legacy,outputs,coverage,job),null);
 const recovered=observedPublishedProductionFamily(legacy,outputs,coverage,job,undefined,scope);
 assert.equal(recovered.profile_id,profile);assert.equal(recovered.profile_evidence,"exact_idea_queue_owner_linked_family");
 assert.equal(recovered.factory_receipt_verified,false);assert.equal(recovered.provider_publication_verified,false);
 assert.equal(observedPublishedProductionFamily(legacy,outputs,coverage,job,undefined,{...scope,profileId:ids[8]}),null);
 assert.equal(observedPublishedProductionFamily(legacy,[{...outputs[0],fields:{...outputs[0].fields,Content_Profile:[ids[8]]}},...outputs.slice(1)],coverage,job,undefined,scope),null);
 const legacyReport=await monitorReadyProductionRequest({},legacy,{...deps,ownerScope:scope});
 assert.equal(legacyReport.plan_check_reason,"all_planned_outputs_rendered_canonical_published");
 assert.equal(legacyReport.factory_boundary_receipt,undefined);assert.deepEqual([reads,advances],[2,0]);
});

test("native selected photo qualification batches exact catalog identities and retains all source gates",async()=>{
 const profileId="rec00000000000099",chosen=ids.slice(0,8),idea={id:ids[8],fields:{Content_Profile:[profileId]}};
 const admission={ids:chosen,content_type:"Photo Set",platforms:["Instagram","Facebook"]};
 const assets=chosen.map(id=>({id,fields:{Content_Profile:[profileId],Media_Class:"Image",Asset_Role:"Raw Photo",Active:true,
   Do_Not_Use:false,Classification_Status:"Classified",Asset_Status:"Available",Raw_Source_Eligibility:"Eligible",
   Rights_Status:"Owned","Google Drive File ID":"drive-"+id}}));
 let batch=0,singles=0,enabled=true,rows=assets;
 const deps={f:(r,k)=>r.fields[k],firstLinkedRecordId:v=>v?.[0],STUDIO_IDEA_PROFILE_TABLE_ID:"profile",
   airtableFetch:async(_env,table,id)=>{if(table!=="profile"){singles++;throw Error("unexpected legacy individual read");}
     return {id,fields:{Active:true,Autonomous_Produce_Enabled:enabled}};},
   ideaLibraryRejectReason:()=>null,readAssetFamily:async(_e,request)=>{batch++;assert.deepEqual(request,chosen);return rows;}};
 assert.equal((await qualifyAutomaticSelection({},idea,admission,deps)).status,"ready");
 assert.equal(batch,1);assert.equal(singles,0);
 rows=assets.map((a,i)=>i===2?null:a);
 assert.match((await qualifyAutomaticSelection({},idea,admission,deps)).reason,/could not be verified/);
 rows=assets.map((a,i)=>i===2?{...a,fields:{...a.fields,Rights_Status:"Unknown"}}:a);
 assert.match((await qualifyAutomaticSelection({},idea,admission,deps)).reason,/rights/);
 rows=[...assets].reverse();
 await assert.rejects(qualifyAutomaticSelection({},idea,admission,deps),/readback unverified/);
 await assert.rejects(qualifyAutomaticSelection({},idea,admission,{...deps,readAssetFamily:async()=>{throw Error("transport unavailable")}}),/transport unavailable/);
 enabled=false;assert.equal((await qualifyAutomaticSelection({},idea,admission,deps)).status,"profile_auto_produce_disabled");
 assert.equal(batch,4);assert.equal(singles,0);
});

test("spare exact Factory monitor never launches another producer or advances incomplete outputs",async()=>{
 const request={id:"recPlan",fields:{Studio_Output_Plan_Status:"Ready",Studio_Output_Plan_JSON:JSON.stringify({schema_version:"item4.output-plan.1",production_request_record_id:"recPlan",items:[{platform:"Instagram",output_type:"Carousel"},{platform:"TikTok",output_type:"Multi-Photo"}]})}};
 let reads=0;
 const deps={f:(r,k)=>r.fields[k],listStudioContinuationCandidates:async()=>{reads++;return [{id:"recIg",fields:{Platform:"Instagram",Studio_Output_Type:"Carousel"}}];},
  readyProductionOutputsAwaitingFinalApproval:()=>true,productionNotesRevisionOpen:()=>false,parseStudioProductionJob:()=>({step:"blocked"}),
  enqueueStudioProductionJob:async()=>assert.fail("no enqueue"),advanceStudioProductionOutputs:async()=>assert.fail("no advance")};
 const partial=await monitorReadyProductionRequest({},request,{...deps,observeOnly:true});
 assert.equal(partial.complete,false);assert.equal(reads,1);assert.deepEqual(partial.missing_output_routes,["TikTok / Multi-Photo"]);
});
