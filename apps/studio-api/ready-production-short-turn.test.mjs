import test from "node:test";
import assert from "node:assert/strict";
import {verifiedPendingVariantHandoff,mayYieldReadyVariantTurn,scheduledPhotoPromotionOptions,verifiedPhotoAdmissionEntry,shouldTransferPhotoPreparation} from "./ready-production-short-turn.mjs";
import {readFileSync} from "node:fs";
const id=n=>"rec"+String(n).padStart(14,"0"),request=id(1);
const expected=[
 {transfer_id:"one",asset:{id:"src1",google_drive_file_id:"source1",media_asset_record_id:id(30)},ratio:"9:16"},
 {transfer_id:"two",asset:{id:"src2",google_drive_file_id:"source2",media_asset_record_id:id(31)},ratio:"9:16"},
 {transfer_id:"three",asset:{id:"src1",google_drive_file_id:"source1",media_asset_record_id:id(30)},ratio:"16:9"}
];
const rows=expected.map((e,i)=>({id:id(i+10),fields:{Transfer_ID:e.transfer_id,Production_Request_Record_ID:request,
 Source_Asset_ID:e.asset.id,Source_Drive_File_ID:e.asset.google_drive_file_id,Source_Media_Asset:[e.asset.media_asset_record_id],Aspect_Ratio:e.ratio,Asset_Kind:"Platform Variant",Transfer_Status:i===0?"Ready":"Pending",
 ...(i===0?{Drive_File_ID:"drive",Generated_Media_Asset:[id(20)]}:{} )}}));
const verify=(r=rows,e=expected,ratios=["9:16"],status="Preparing")=>verifiedPendingVariantHandoff(request,e,r,ratios,status);
test("complete exact durable pending crop family yields only once",()=>{
 assert.equal(verify(),true);
 const reconciled={durable_pending_variant_queue:verify()};
 assert.equal(mayYieldReadyVariantTurn({firstVariantTurn:true},reconciled),true);
 assert.equal(mayYieldReadyVariantTurn({firstVariantTurn:false},reconciled),false);
 assert.equal(mayYieldReadyVariantTurn(null,reconciled),false);
 assert.equal(mayYieldReadyVariantTurn({firstVariantTurn:true},{}),false);
});
test("partial, duplicate, foreign, failed, terminal, or unverified crops never yield",()=>{
 assert.equal(verify([]),false);
 assert.equal(verify(rows.slice(0,2)),false);
 assert.equal(verify([rows[0],rows[1],rows[1]]),false);
 assert.equal(verify(rows,expected,["1:1"]),false);
 assert.equal(verify(rows,expected,["9:16"],"Error"),false);
 for(const patch of [{Production_Request_Record_ID:id(99)},{Source_Asset_ID:"different"},{Aspect_Ratio:"4:5"},
   {Asset_Kind:"Master Original"},{Source_Drive_File_ID:"different"},{Source_Media_Asset:[id(99)]},{Test_Run_ID:"test"},{Transfer_Status:"Error"},{Transfer_Status:"Processing"},{Transfer_Status:"Unknown"}]){
  const changed=rows.map((r,i)=>i===1?{...r,fields:{...r.fields,...patch}}:r);
  assert.equal(verify(changed),false,JSON.stringify(patch));
 }
 assert.equal(verify(rows.map((r,i)=>i===0?{...r,fields:{...r.fields,Drive_File_ID:""}}:r)),false);
 assert.equal(verify(rows.map((r,i)=>i===0?{...r,fields:{...r.fields,Generated_Media_Asset:[]}}:r)),false);
});
test("a Processing row must have a current claim before yielding to its assigned drain",()=>{
 const now=Date.parse("2026-12-30T17:00:00Z");
 const withClaim=stamp=>rows.map((r,i)=>i===1?{...r,fields:{...r.fields,Transfer_Status:"Processing",Last_Attempt_At:new Date(stamp).toISOString()}}:r);
 assert.equal(verifiedPendingVariantHandoff(request,expected,withClaim(now-1000),["9:16"],"Preparing",now),true);
 assert.equal(verifiedPendingVariantHandoff(request,expected,withClaim(now-90000),["9:16"],"Preparing",now),false);
});
test("pending extra crop alone is not a required-plan wait",()=>{
 const complete=rows.map((r,i)=>i===1?{...r,fields:{...r.fields,Transfer_Status:"Ready",Drive_File_ID:"drive2",Media_Asset_Record_ID:id(21)}}:r);
 assert.equal(verify(complete),false);
});
test("one I4 readback is internal, scoped to the governed photo route; ordinary and historical approvals retain polling",()=>{
 assert.deepEqual(scheduledPhotoPromotionOptions({shortReadback:true},{ids:[id(2)]}),{deferPendingReadback:true});
 for(const [turn,route] of [[null,{}],[{shortReadback:false},{}],[{shortReadback:true},null]])assert.deepEqual(scheduledPhotoPromotionOptions(turn,route),{});
 const w2=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 assert.match(w2,/const shortReadback=internalOptions\.deferPendingReadback===true && !reserveStamp/);
 assert.match(w2,/shortReadback \? 1 : autonomousSubmit \? 24 : 3/);
 assert.match(w2,/if \(!shortReadback\) ideaRecord = await waitForPromotionResult/);
 assert.match(w2,/if \(deferDurableQueue && reconciled\.durable_pending_variant_queue === true\)\s*return/);
 const w6=readFileSync(new URL("./worker-functions-06.mjs",import.meta.url),"utf8");
 assert.match(w6,/mayYieldReadyVariantTurn\(options\.readyAdmissionTurn,reconciled\)\)\s*return \{waiting:true,waiting_reason:"variants_still_preparing"/);
 assert.match(w6,/=== "Submitted" && \(!promotionOptions\.deferPendingReadback \|\| resent\)/);
 const w4=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
 assert.match(w4,/readyAdmissionTurn:\{firstVariantTurn:lease\.job\.prior_stage!=="waiting_variants",shortReadback:true\}/);
});

test("exact independent committed admission exits to native producer without Factory success or a second clock",()=>{
 const start=Date.parse("2026-12-30T16:00:00Z"),now=start+35000;
 const idea=id(40),profile=id(41),request=id(42),parent=id(43);
 const revision="11111111-1111-4111-8111-111111111111",armed=new Date(start).toISOString();
 const clock={schema:"studio.idea-handoff-clock.1",source:"photo_wait_ready",idea_id:idea,profile_id:profile,request_id:request,
  selection_revision:revision,selected_ids:[id(44),id(45)],approved_at:null,approval_required:false,armed_at:armed,
  eligible_at:armed,deadline_at:new Date(start+1800000).toISOString()};
 const entry={schema:"studio.idea-production-entry.1",source:"canonical_promoted_complete_fanout",idea_id:idea,profile_id:profile,
  request_id:request,content_item_id:parent,selection_revision:revision,entered_production_at:new Date(start+28000).toISOString(),output_count:6};
 const r={id:request,fields:{Request_Status:"Promoted",Idea_Candidate:[idea],Content_Profile:[profile],Promoted_Content_Item:[parent],Studio_Production_Handoff_Receipt:entry}};
 const proof=verifiedPhotoAdmissionEntry(clock,r,entry,now);
 assert.equal(proof.output_count,6);assert.equal(proof.expected_output_count,6);assert.equal(proof.plan_check_reason,"canonical_fanout_verified_factory_unobserved");
 assert.equal(proof.handoff_entry.entered_production_at,entry.entered_production_at);
 assert.equal(proof.factory_boundary_receipt,undefined);
 assert(shouldTransferPhotoPreparation(true,clock,r,entry,null,now));
 assert(shouldTransferPhotoPreparation(true,clock,r,entry,{job_id:"existing",step:"themes"},now));
 assert(!shouldTransferPhotoPreparation(false,clock,r,entry,null,now));
 for(const step of ["stamp","blocked","escalated","render","done","audio"])
  assert(!shouldTransferPhotoPreparation(true,clock,r,entry,{job_id:"existing",step},now));
 for(const patch of [{Request_Status:"Submitted"},{Test_Run_ID:"test"},{Idea_Candidate:[id(99)]},{Promoted_Content_Item:[id(99)]},{Content_Profile:[id(99)]},{Studio_Production_Handoff_Receipt:null}])
  assert.equal(verifiedPhotoAdmissionEntry(clock,{...r,fields:{...r.fields,...patch}},entry,now),null);
 assert.equal(verifiedPhotoAdmissionEntry({...clock,approval_required:true},r,entry,now),null);
 for(const patch of [{request_id:id(99)},{selection_revision:"22222222-2222-4222-8222-222222222222"},{output_count:0},{entered_production_at:new Date(now+1).toISOString()}]){
  const bad={...entry,...patch};assert.equal(verifiedPhotoAdmissionEntry(clock,{...r,fields:{...r.fields,Studio_Production_Handoff_Receipt:bad}},bad,now),null);
 }
 const w2=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8"),w6=readFileSync(new URL("./worker-functions-06.mjs",import.meta.url),"utf8");
 assert.match(w2.replace(/^[ \t]*\/\/.*$/gm,""), /producerOwnsPreparation\s*\? enqueueStudioProductionJob\(env,requestRecordId\)\s*:\s*completeProductionRequestPromotionSideEffects/);
 assert.match(w6,/if\(admissionEntry\)return \{waiting:false,deferred_produce:true/);
 assert(w6.indexOf("if(admissionEntry)return")<w6.indexOf("if (options.deferProduce)"));
});

test("machine-selected narration exits on original arming plus exact fanout, not manual or unknown acceptance",()=>{
 const start=Date.parse("2026-12-30T16:00:00Z"),now=start+35000;
 const idea=id(60),profile=id(61),request=id(62),parent=id(63);
 const rev="11111111-1111-4111-8111-111111111111",armRev="22222222-2222-4222-8222-222222222222";
 const clock={schema:"studio.idea-handoff-clock.1",source:"selected_vo_acceptance",idea_id:idea,profile_id:profile,
   request_id:request,selection_revision:rev,approved_at:new Date(start+5000).toISOString(),
   armed_at:new Date(start+10000).toISOString(),eligible_at:new Date(start+10000).toISOString(),
   deadline_at:new Date(start+10000+1800000).toISOString(),
   automatic_library_arming:{status:"verified",source:"library_selection_ready",selection_revision:armRev,armed_at:new Date(start).toISOString()}};
 const entry={schema:"studio.idea-production-entry.1",source:"canonical_promoted_complete_fanout",idea_id:idea,profile_id:profile,
   request_id:request,content_item_id:parent,selection_revision:rev,entered_production_at:new Date(start+28000).toISOString(),output_count:6};
 const r={id:request,fields:{Request_Status:"Promoted",Idea_Candidate:[idea],Content_Profile:[profile],Promoted_Content_Item:[parent],Studio_Production_Handoff_Receipt:entry}};
 const turn={shortReadback:true};
 assert.deepEqual(scheduledPhotoPromotionOptions(turn,null,clock,true),{deferPendingReadback:true});
 assert.deepEqual(scheduledPhotoPromotionOptions(turn,null,clock,false),{});
 assert.deepEqual(scheduledPhotoPromotionOptions(null,null,clock,true),{});
 assert.equal(verifiedPhotoAdmissionEntry(clock,r,entry,now).handoff_clock.automatic_library_arming.armed_at,new Date(start).toISOString());
 assert.equal(verifiedPhotoAdmissionEntry(clock,r,entry,now).factory_boundary_receipt,undefined);
 assert(shouldTransferPhotoPreparation(true,clock,r,entry,null,now));
 assert(!shouldTransferPhotoPreparation(true,clock,r,entry,{job_id:"old",step:"audio"},now));
 for(const a of [undefined,{status:"unverified"},{...clock.automatic_library_arming,armed_at:new Date(start+11000).toISOString()},
   {...clock.automatic_library_arming,selection_revision:"unverified"}]){
   const other={...clock,automatic_library_arming:a};
   assert.deepEqual(scheduledPhotoPromotionOptions(turn,null,other,true),{});
   assert.equal(verifiedPhotoAdmissionEntry(other,r,entry,now),null);
   assert(!shouldTransferPhotoPreparation(true,other,r,entry,null,now));
 }
 const bad={...entry,selection_revision:armRev};
 assert.equal(verifiedPhotoAdmissionEntry(clock,{...r,fields:{...r.fields,Studio_Production_Handoff_Receipt:bad}},bad,now),null);
 const w6=readFileSync(new URL("./worker-functions-06.mjs",import.meta.url),"utf8");
 assert.match(w6,/scheduledPhotoPromotionOptions\(options\.readyAdmissionTurn,photoReadyRoute,\s*ideaHandoffClock\(idea,current\),\s*selectedVoReady\(idea,current,timedScriptFromNotes/);
});
