import {withSupabaseEgressLane} from "./supabase-egress-sample.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { readStudioWorkerSource } from "./worker-source-reader.mjs";
import {mapAirtableOutputToSupabase,airtableShapedOutputFromSupabase,deskHealOutputFilter} from "./supabase-pipeline-reads.mjs";
import {assessFreshSupabasePublish} from "./approved-publish-flow.mjs";
import {stagedMetaGallery4522,metaGalleryStageFields4522} from "./native-gallery-lifecycle-4522.mjs";
import {selectedPhotoReviewFanout,reviewSeedFields} from "./selected-photo-fanout-review.mjs";
import {storyFirstReviewFanout,storyboardReviewSeedFields} from "./story-first-automatic-handoff.mjs";

const worker=fs.readFileSync(new URL("./worker.js",import.meta.url),"utf8");
const code=fs.readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
const section=(name)=>code.slice(code.indexOf("export async function "+name+"("),
  code.indexOf("/*__STUDIO_WORKER_END:"+name+"__*/"));

test("source extraction includes new backend repair without duplicate definitions",()=>{
 assert.doesNotThrow(()=>readStudioWorkerSource());
 assert.match(worker,/\/*__STUDIO_WORKER_EXTRACT:studioRecoverEmptyPlatformOutputCron__\*\//);
 assert.match(worker,/ctx\.waitUntil\(studioRecoverEmptyPlatformOutputCron\(env,ctx\)/);
});

test("root repair is per-profile, exact-plan and zero-output only",()=>{
 const body=section("studioRecoverEmptyPlatformOutputCron");
 assert.match(body,/studioWriteSource\(env\) !== "supabase"/);
 assert.match(body,/No Platform Outputs found for this Production Request/);
 assert.match(body,/String\(f\(requestRecord,"Request_Status"\)\|\|""\)==="Submitted"/);
 assert.match(body,/String\(f\(idea,"Candidate_Status"\)\|\|""\)==="Promoted"/);
 assert.match(body,/owners\.length===1 && owners\[0\]===sampled\.id/);
 assert.match(body,/outputs\.length===0/);
 assert.match(body,/plan\.items\.length===rows\.length/);
 assert.match(body,/planned\.size===rows\.length/);
 assert.match(body,/!productionRequestRevisionOpen\(requestRecord\)/);
 assert.ok(body.indexOf('STUDIO_MEDIA.put(receiptKey') <
   body.indexOf('finalizeProductionRequestPromotion(env,sampled.id'));
 assert.match(body,/recoveryHold:true,skipDirectiveSync:true/);
 assert.match(body,/real\.length===rows\.length/);
 assert.match(body,/STUDIO_3017_ZERO_OUTPUT_REVIEW_ONLY_REQUEST_ID/);
 assert.match(body,/reviewOnlyRequestId === sampled\.id/);
 assert.match(body,/recoveryHold:true,skipDirectiveSync:true,recoveryReviewOnly,/);
 assert.match(body,/recoveryReviewOnly \? \(f\(row,"Do_Not_Publish"\)===false/);
 assert.match(body,/f\(row,"Do_Not_Publish"\)===true \|\| \(f\(row,"Output_Status"\)==="In Production"/);
 assert.match(body,/&& f\(row,"Auto_Publish_Enabled"\)!==true\)\)/);
 for (const field of ["Output_Status","Review_Status","Publish_Status","Auto_Publish_Enabled","Review_Decision_At","Published_At","Platform_Post_URL","YouTube_Video_ID","Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At"]) {
   assert.ok(body.includes('f(row,"'+field+'")'), "recovery verifies "+field);
 }
 assert.match(body,/f\(row,"Auto_Publish_Enabled"\)===false/);
 assert.match(body,/studioFinishedOriginKind\(requestRecord\)!=="finished-video"/);
 assert.doesNotMatch(body,/publishNow|scheduleOutput|sendToMeta|approveAll/i);
});

test("media source failure cannot block creation of user-editable recovery outputs or silently publish",()=>{
 const effect=code.slice(code.indexOf("export async function buildOutputWorkItemEffective("),
   code.indexOf("/*__STUDIO_WORKER_END:buildOutputWorkItemEffective__*/"));
 const seed=code.slice(code.indexOf("function platformOutputSeedFields("),
   code.indexOf("/*__STUDIO_WORKER_END:platformOutputSeedFields__*/"));
 assert.match(effect,/options\.recoveryHold !== true\) throw error/);
 assert.match(effect,/effective\.music = emptyStudioMusic\(\)/);
 assert.match(effect,/effective\.recovery_media_issue/);
 assert.match(seed,/Render_Status: "Blocked"/);
 assert.match(seed,/Asset_Selection_Notes: effective\.recovery_media_issue/);
 assert.match(seed,/\.\.\.\(recoveryNeedsHold \? \{\s*Do_Not_Publish: true,/);
 assert.doesNotMatch(seed,/Recovery fanout requires separate safety verification/);
 assert.match(seed,/productionRequestRevisionOpen\(requestRecord\)/);
 assert.match(seed,/Test_Run_ID/);
 assert.match(seed,/Review-only recovery requires a new non-test output/);
 assert.match(code,/if \(poId && options\.recoveryReviewOnly === true\)/);
 assert.ok(code.indexOf("Existing output discovered during review-only recovery; reconcile instead") <
   code.indexOf("let createdNewPlatformOutput=false"));
 assert.match(seed,/Publish_Status: "Not Ready"/);
 assert.match(seed,/Output_Status: "In Production"/);
 assert.match(seed,/Auto_Publish_Enabled: false/);
 assert.match(seed,/Scheduled_Post_Date: null/);
 assert.match(seed,/Review_Status: "Pending Review"/);
 assert.match(code,/buildOutputWorkItemEffective\(env,outputRow,requestRecord,parent,profileDefaults,\{recoveryHold:options\.recoveryHold===true\}\)/);
});

test("execute real seed: ordinary recovery cannot arm publication; legacy and test recovery stay held",()=>{
 const start=code.indexOf("export function platformOutputSeedFields(");
 const end=code.indexOf("/*__STUDIO_WORKER_END:platformOutputSeedFields__*/",start);
 assert.ok(start>=0 && end>start);
 const seed=vm.runInNewContext(code.slice(start,end).replace(/^export /,"")+"\nplatformOutputSeedFields",{
   f:(r,k)=>r?.fields?.[k],
   HttpError:class extends Error{constructor(status,message){super(message);this.status=status;}},
   productionRequestRevisionOpen:r=>Boolean(r.fields.revision),
   selectedPhotoReviewFanout,reviewSeedFields,storyFirstReviewFanout,storyboardReviewSeedFields,stagedMetaGallery4522,metaGalleryStageFields4522,
   item4PlanItemForOutput:()=>({}),
   studioOutputIsNativePhotoRoute:()=>false,
   storySeedRenderStatus:()=> "Ready for Render",
   studioAiThumbnailUrl:()=>null,
   item4ThumbnailSource:()=> "none",
   studioWritableTextMode:x=>x,
   studioIsFinishedPassthrough:()=>false,
   studioIsAzFinishedVideo:()=>false,
   studioFinishedSeedOverlay:()=>({}),
   item4StudioDirectiveYes:x=>x==="Yes",
 });
 const parent={id:"parent",fields:{}};
 const request={id:"request",fields:{}};
 const output={id:"output",fields:{}};
 const effective={platform:"Instagram",output_type:"Story",voiceover_mode:"Yes",
   background_music_mode:"Yes",video_duration_seconds:10,
   scheduled_at:"2026-12-01T12:00:00Z",recovery_media_issue:"Music source unavailable"};
 const pkg={story_teaser:true,clips:[]};
 const ordinary=seed(parent,request,output,effective,pkg,{recoveryHold:true,recoveryReviewOnly:true});
 assert.equal(Object.hasOwn(ordinary,"Do_Not_Publish"),false);
 assert.equal(ordinary.Render_Status,"Blocked");
 assert.equal(ordinary.Asset_Selection_Notes,"Music source unavailable");
 for(const [key,value] of Object.entries({Output_Status:"In Production",Review_Status:"Pending Review",
   Publish_Status:"Not Ready",Auto_Publish_Enabled:false,Scheduled_Post_Date:null,
   Studio_Scheduled_At:null,YouTube_Scheduled_Publish_At:null})) assert.equal(ordinary[key],value,key);
 assert.equal(ordinary.Studio_Effective_Video_Duration_Seconds,10);
 assert.equal(ordinary.Studio_Effective_Voiceover_Mode,"Yes");
 assert.equal(ordinary.Studio_Effective_Background_Music_Mode,"Yes");
 const ready=seed(parent,request,output,{...effective,recovery_media_issue:null},pkg,{recoveryHold:true,recoveryReviewOnly:true});
 assert.equal(ready.Render_Status,"Ready for Render");
 assert.equal(ready.Output_Status,"In Production");
 assert.equal(Object.hasOwn(ready,"Do_Not_Publish"),false);
 // Exercise actual canonical typed write mapping + read projection and the
 // real five-minute initial publication gate, not an invented safety predicate.
 const profileUuid="00000000-0000-4000-8000-000000000001";
 const context={profileUuid,contentUuidByAirtableId:new Map([["parent","00000000-0000-4000-8000-000000000002"]]),fullRecord:true};
 for (const [platform,type] of [["Instagram","Story"],["Instagram","Reel"],
   ["Instagram","Carousel"],["Facebook","Story"],["Facebook","Photo Set"],
   ["YouTube","Short"],["TikTok","Video Draft"]]) {
   const fields=seed(parent,request,output,{...effective,platform,output_type:type,recovery_media_issue:null},pkg,
     {recoveryHold:true,recoveryReviewOnly:true});
   const row=mapAirtableOutputToSupabase({id:"rec00000000000001",fields},context);
   assert.equal(row.do_not_publish,false);
   assert.equal(row.auto_publish_enabled,false);
   assert.equal(row.output_status,"In Production");
   assert.equal(row.review_status,"Pending Review");
   assert.equal(row.publish_status,"Not Ready");
   for (const key of ["scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","youtube_stage","tiktok_draft_status","fb_publish_status","ig_carousel_status"]) assert.ok(row[key]==null,key);
   const readback=airtableShapedOutputFromSupabase(row);
   assert.equal(readback.fields.Do_Not_Publish,false);
   assert.equal(readback.fields.Auto_Publish_Enabled,false);
   assert.equal(assessFreshSupabasePublish(readback).reason,"auto_publish_disabled");
   assert.equal(assessFreshSupabasePublish({...readback,fields:{...readback.fields,Auto_Publish_Enabled:true}}).reason,"not_final_approved");
 }
 assert.match(deskHealOutputFilter("fresh_publish_ready"),/auto_publish_enabled=eq.true&review_status=eq.Approved/);
 assert.match(deskHealOutputFilter("fresh_publish_ready"),/scheduled_post_date.lte/);
 // Execute the real selected-photo seed path with exact versioned notes, not a mocked predicate.
 const versioned={...request,fields:{Request_Status:"Submitted",Production_Notes:"origin=prepare-to-review\n[selected-vo-revision.1] fcefaddc-9097-4300-9bff-bbb709dcae04"}};
 const versionedSeed=seed(parent,versioned,output,{...effective,recovery_media_issue:null},pkg,{});
 assert.equal(versionedSeed.Review_Status,"Pending Review");
 assert.equal(versionedSeed.Publish_Status,"Not Ready");
 assert.equal(versionedSeed.Auto_Publish_Enabled,false);
 for(const key of ["Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At"]) assert.ok(versionedSeed[key]==null,key);
 // Exact normal promotion readback is not a publishing safety incident.
 const autoRequest={...request,fields:{Request_Status:"Submitted",Production_Notes:"origin=autonomous cited_trend=library\n\nIdea creative direction (human-authored; never an asset authorization):\nLibrary stills.",Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Ready"}};
 const complete={status:"Ready",story_teaser:true,clips:[{url:"https://media.example.test/asset.jpg",media_asset_record_id:"rec00000000000003"}],clip_count:1,total_frames:300,selected_assets_json:"{}"};
 const readyEffective={...effective,recovery_media_issue:null};
 const opt={recoveryHold:true,promotionReadbackRecovery:true};
 const receiptSeed=seed(parent,autoRequest,output,readyEffective,complete,opt);
 assert.equal(Object.hasOwn(receiptSeed,"Do_Not_Publish"),false);
 assert.equal(Object.hasOwn(receiptSeed,"Publish_Hold_Reason"),false);
 assert.match(receiptSeed.Asset_Selection_Notes,/exact source authority locked/);
 for(const [key,value] of Object.entries({Output_Status:"In Production",Review_Status:"Pending Review",Publish_Status:"Not Ready",Auto_Publish_Enabled:false,Scheduled_Post_Date:null,Studio_Scheduled_At:null,YouTube_Scheduled_Publish_At:null})) assert.equal(receiptSeed[key],value,key);
 const receiptRow=mapAirtableOutputToSupabase({id:"rec00000000000001",fields:receiptSeed},context);
 assert.equal(receiptRow.do_not_publish,false);
 assert.equal(assessFreshSupabasePublish(airtableShapedOutputFromSupabase(receiptRow)).reason,"auto_publish_disabled");
 // Rebuilding an output is not itself a reason to hold it. Every rebuilt
 // output still needs Factory approval before the publish gate can open.
 for(const [req,eff,pack,opts,p] of [
   [autoRequest,readyEffective,complete,{recoveryHold:true},parent],
   [autoRequest,readyEffective,{...complete,status:"Pending"},opt,parent],
   [{...autoRequest,fields:{...autoRequest.fields,revision:true}},readyEffective,complete,opt,parent],
   [autoRequest,readyEffective,complete,opt,{...parent,fields:{Do_Not_Produce:true}}],
   [{...autoRequest,fields:{...autoRequest.fields,Production_Notes:"origin=manual"}},readyEffective,complete,opt,parent],
 ]) {
   const rebuilt=seed(p,req,output,eff,pack,opts);
   assert.notEqual(rebuilt.Do_Not_Publish,true);
   assert.equal(Object.hasOwn(rebuilt,"Publish_Hold_Reason"),false);
   for(const [key,value] of Object.entries({Output_Status:"In Production",Review_Status:"Pending Review",Publish_Status:"Not Ready",
     Auto_Publish_Enabled:false,Scheduled_Post_Date:null,Studio_Scheduled_At:null,YouTube_Scheduled_Publish_At:null})) assert.equal(rebuilt[key],value,key);
   const row=mapAirtableOutputToSupabase({id:"rec00000000000001",fields:rebuilt},context);
   assert.equal(assessFreshSupabasePublish(airtableShapedOutputFromSupabase(row)).reason,"auto_publish_disabled");
 }
 // A real media problem, or a test run, still holds the output.
 const media=seed(parent,autoRequest,output,{...readyEffective,recovery_media_issue:"Music source unavailable"},complete,opt);
 assert.equal(media.Do_Not_Publish,true);
 assert.equal(media.Publish_Hold_Reason,"Music source unavailable");
 const tested=seed(parent,{...autoRequest,fields:{...autoRequest.fields,Test_Run_ID:"test"}},output,readyEffective,complete,opt);
 assert.equal(tested.Do_Not_Publish,true);
 assert.match(tested.Publish_Hold_Reason,/Test output/);
 const legacy=seed(parent,request,output,effective,pkg,{recoveryHold:true});
 assert.equal(legacy.Do_Not_Publish,true);
 assert.equal(legacy.Auto_Publish_Enabled,false);
 assert.equal(legacy.Scheduled_Post_Date,null);
 const testRequest={...request,fields:{Test_Run_ID:"test"}};
 assert.equal(seed(parent,testRequest,output,effective,pkg,{recoveryHold:true}).Do_Not_Publish,true);
 for(const [req,options] of [[testRequest,{recoveryHold:true,recoveryReviewOnly:true}],
   [{...request,fields:{revision:true}},{recoveryHold:true,recoveryReviewOnly:true}],
   [request,{recoveryReviewOnly:true}]]) {
   assert.throws(()=>seed(parent,req,output,effective,pkg,options),/new non-test output/);
 }
});

test("review-only cron executes exact isolated recovery and refuses unsafe readback",async()=>{
 const source=section("studioRecoverEmptyPlatformOutputCron").replace(/^export /,"");
 for (const mode of ["safe","blocked","held","armed","provider","existing","finished","claimed","default","other","invalid","legacy-finished"]) {
   const legacy=["default","other","invalid","legacy-finished"].includes(mode);
   const req={id:"rec00000000000002",fields:{Request_Status:"Submitted",Production_Notes:"origin=autonomous",
     Idea_Candidate:["idea"],Promoted_Content_Item:["parent"],Studio_Master_Asset_Status:"Ready",
     Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Ready",Studio_Master_Assets_JSON:"[1]",
     Studio_Output_Plan_JSON:JSON.stringify({schema_version:"item4.output-plan.1",items:[{platform:"Instagram",output_type:"Story"}]})}};
   const idea={id:"idea",fields:{Candidate_Status:"Promoted",Promoted_Content_Record_ID:"parent"}};
   const parent={id:"parent",fields:{Production_Request:[req.id],Content_Status:"In Production"}};
   const pro={id:"pro",fields:{Platform:"Instagram",Output_Type:"Story",Enabled:true}};
   const fields={Platform:"Instagram",Studio_Output_Type:"Story",Do_Not_Publish:legacy||mode==="held",
     Auto_Publish_Enabled:mode==="armed",Output_Status:"In Production",Review_Status:"Pending Review",
     Publish_Status:"Not Ready",Render_Status:mode==="blocked"?"Blocked":"Ready for Render",
     Platform_Media_ID:mode==="provider"?"provider-id":null};
   const po={id:"rec00000000000001",fields};
   let committed=false,finalized=0,resumes=0;
   const receipts=[];
   const env={AIRTABLE_IDEA_TABLE_ID:"ideas",AIRTABLE_CONTENT_TABLE_ID:"contents",
     ...(mode==="default"||mode==="legacy-finished"?{}:{STUDIO_3017_ZERO_OUTPUT_REVIEW_ONLY_REQUEST_ID:mode==="other"?"rec00000000000003":mode==="invalid"?"*":req.id}),
     STUDIO_MEDIA:{get:async()=>null,put:async(k,v,options)=>{
       if(options.onlyIf&&mode==="claimed")return null;
       receipts.push(JSON.parse(v));return {};
     }}};
   const cron=vm.runInNewContext(source+"\n"+"studioRecoverEmptyPlatformOutputCron",{
     studioWriteSource:()=>"supabase",studioSupabaseConfigured:()=>true,
     PRODUCTION_REQUEST_TABLE:"requests",withSupabaseEgressLane,listSupabaseEscalatedRecoveryCandidateHints:async()=>[{id:req.id,fields:{Request_Status:req.fields.Request_Status,Production_Notes:req.fields.Production_Notes}}],
     parseStudioProductionJob:()=>({step:"escalated",error:"No Platform Outputs found for this Production Request"}),
     f:(r,k)=>r?.fields?.[k],studioFirstLinkedId:a=>a?.[0],arrayOrEmpty:x=>Array.isArray(x)?x:[],
     airtableFetch:async(e,table)=>({requests:req,ideas:idea,contents:parent}[table]),
     outputRowsForProductionRequest:async()=>[committed?{...pro,fields:{...pro.fields,Platform_Output_Exists:true}}:pro],
     listSupabaseContentPlatformOutputs:async()=>committed||mode==="existing"?[po]:[],
     item4ParseJson:(x,d)=>x?JSON.parse(x):d,productionRequestRevisionOpen:()=>false,
     studioFinishedOriginKind:()=>["finished","legacy-finished"].includes(mode)?"finished-video":"",Headers,console:{info(){},warn(){},error(){}},
     finalizeProductionRequestPromotion:async(e,id,i,ctx,opts)=>{
       assert.equal(opts.recoveryReviewOnly,!legacy);
       assert.equal(opts.recoveryHold,true);
       assert.equal(opts.skipDirectiveSync,true);
       finalized++;committed=true;
       return {requestRecord:{fields:{Request_Status:"Promoted"}},outputFanout:{routed_count:1,blocked_count:0}};
     },
     enqueueStudioProductionJob:async(e,id,opts)=>{assert.equal(opts.resume,true);resumes++;return {accepted:true};},
   });
   const result=await cron(env);
   if (["existing","finished","claimed"].includes(mode)) {
     assert.equal(finalized,0,mode);assert.equal(resumes,0,mode);continue;
   }
   assert.equal(finalized,1,mode);
   assert.equal(result.verified,legacy||["safe","blocked"].includes(mode),mode);
   assert.equal(resumes,legacy||mode==="safe"?1:0,mode);
   assert.equal(receipts.at(-1).recovery_mode,legacy?undefined:"review_only_exact_pilot",mode);
   if(legacy)assert.equal(result.status,"verified_held_outputs_resumed",mode);
   assert.equal(receipts.at(-1).publication_authorized,false);
   assert.equal(receipts.at(-1).publish_actions,0);
   assert.equal(receipts.at(-1).schedule_actions,0);
 }
});

test("Geneva paid narration gates exact 2+2+2 fanout, receipt replay, and ordinary review-only resume",async()=>{
 const req={id:"recR6L9zaB206JLnO",fields:{Request_Status:"Submitted",Idea_Candidate:["rec9892fa65d1ab7e"],
   Promoted_Content_Item:["reczgaSUWtJzvZEh0"],Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Ready"}};
 const idea={id:"rec9892fa65d1ab7e",fields:{Candidate_Status:"Promoted",Promoted_Content_Record_ID:"reczgaSUWtJzvZEh0"}};
 const receipt={version:1,content_id:"reczgaSUWtJzvZEh0",profile_id:"3d0d5221-9e53-4513-972c-67b70963a97d",
   voice_id:"xVQH621DS3eyBYrseRt5",attempt:"tts-lease:1796573165531:2ebd9d9d5efc:5609749b8ec8579e",
   url:"verified-audio",file_id:"drive-id",audio_sha256:"a".repeat(64),provider_receipts:Array.from({length:6},()=>({}))};
 const parent={id:"reczgaSUWtJzvZEh0",fields:{Production_Request:[req.id],Content_Profile:["recT2rbKX3MF7cVFU"],
   Voiceover_Normalization_Details:"tts-lease",Voiceover_URL:"verified-audio",Voiceover_Google_Drive_File_ID:"drive-id"}};
 const pros=["rectxaJoaYsrKqt80","recVBBu5IhN1YOBku","receRGo30xMlow0g3","recdGehDr3y3DvjzV","recjEWThsFoMrrA4B","rec51x9bA0pPuLw8X"];
 const pos=["recEbpSC0nU8zmxGx","recYgzz0wObbdOJA5","new1","new2","new3","new4"];
 const destinations=[["Facebook","Reel"],["Instagram","Reel"],["Facebook","Story"],["Instagram","Story"],["TikTok","Video Draft"],["YouTube","Short"]];
 let count=2, writes=0, resumes=0, finalize=0, fault=false;
 const ledger=new Map();
 const env={AIRTABLE_IDEA_TABLE_ID:"ideas",AIRTABLE_CONTENT_TABLE_ID:"contents",
   STUDIO_MEDIA:{get:async k=>ledger.has(k)?{text:async()=>JSON.stringify(ledger.get(k))}:null,
     put:async(k,v,o)=>{if(o.onlyIf&&ledger.has(k))return null;ledger.set(k,JSON.parse(v));return {};}}};
 const cron=vm.runInNewContext(section("studioRecoverEmptyPlatformOutputCron").replace(/^export /,"")+"\nstudioRecoverEmptyPlatformOutputCron",{
   studioWriteSource:()=>"supabase",studioSupabaseConfigured:()=>true,PRODUCTION_REQUEST_TABLE:"requests",
   withSupabaseEgressLane,listSupabaseEscalatedRecoveryCandidateHints:async()=>[{id:req.id,fields:{Request_Status:req.fields.Request_Status,Production_Notes:req.fields.Production_Notes}}],parseStudioProductionJob:()=>({job_id:"spj-e6b6fb230dec",step:"escalated",error:"voiceover_claim_or_attempt_reconciliation_required"}),
   f:(r,k)=>r?.fields?.[k],studioFirstLinkedId:a=>a?.[0],arrayOrEmpty:x=>Array.isArray(x)?x:[],
   airtableFetch:async(e,t)=>({requests:req,ideas:idea,contents:parent}[t]),
   productionRequestRevisionOpen:()=>false,Headers,console:{info(){},warn(){},error(){}},
   outputRowsForProductionRequest:async()=>pros.map((id,i)=>({id,fields:{Platform:destinations[i][0],Output_Type:destinations[i][1],Enabled:true,Platform_Output:i<count?[pos[i]]:[]}})),
   listSupabaseContentPlatformOutputs:async()=>pos.slice(0,count).map((id,i)=>({id,fields:{Platform:destinations[i][0],Studio_Output_Type:destinations[i][1],
     Production_Request_Output:[pros[i]],Review_Status:"Pending Review",Auto_Publish_Enabled:false,Published_At:fault&&i===0?"now":null}})),
   fanoutProductionRequestOutputsToContentItems:async(e,r,p,o)=>{assert.equal(o.onlyMissing,true);assert.equal(o.limit,2);assert.equal(o.recoveryReviewOnly,true);writes++;count+=2;return {routed_count:2,blocked_count:0};},
   readCommittedPromotionFanout:async(e,r,p,n)=>({ok:count===n}),
   finalizeProductionRequestPromotion:async(e,r,i,c,o)=>{assert.equal(o.skipDirectiveSync,true);assert.equal(o.recoveryReviewOnly,true);finalize++;return {requestRecord:{fields:{Request_Status:"Promoted"}}};},
   enqueueStudioProductionJob:async(e,r,o)=>{assert.equal(o.resume,true);resumes++;return {accepted:true};},
 });
 await cron(env);
 assert.equal(writes,0,"unreconciled claim cannot fan out");
 parent.fields.Voiceover_Normalization_Details="recovered\n[runner-narration-v1] "+JSON.stringify(receipt);
 fault=true;await cron(env);assert.equal(writes,0,"existing provider activity blocks repair");
 fault=false;assert.equal((await cron(env)).after,4);assert.equal(writes,1);assert.equal(finalize,0);
 assert.equal((await cron(env)).after,6);assert.equal(writes,2);assert.equal(finalize,0);
 assert.equal((await cron(env)).status,"verified_fanout_resume_accepted");assert.equal(finalize,1);assert.equal(resumes,1);
 await cron(env);assert.equal(finalize,1,"receipt prevents replay");assert.equal(writes,2);
});


test("ordinary acknowledgement recovery is wired separately from escalated zero-output recovery",()=>{
 assert.match(code,/recoveryHold: requestStatus !== "Promoted", promotionReadbackRecovery: true/);
 assert.match(code,/recoveryHold: true, promotionReadbackRecovery: true/);
 assert.match(code,/promotionHandoff = \{ recoveryHold: true, promotionReadbackRecovery: true \}/);
 assert.match(code,/promotionReadbackRecovery: promotionHandoff\?\.promotionReadbackRecovery === true/);
 assert.match(code,/promotionReadbackRecovery:options\.promotionReadbackRecovery===true/);
 assert.match(code,/promotionReadbackRecovery: options\.promotionReadbackRecovery === true/);
});
