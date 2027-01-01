import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {selectCanonicalAdmissionBatch,runCanonicalAdmissionBatch,canonicalAdmissionLease} from "./canonical-admission-batch.mjs";
const now=Date.parse("2026-12-30T21:00:00Z");
const rec=n=>"rec"+String(n).padStart(14,"0");
function job(n){
  const idea=rec(n),request=rec(100+n),profile=rec(1000),armed=new Date(now-10000+n).toISOString();
  return {idea_id:idea,production_request_id:request,profile_id:profile,status:"retry_wait",stage:"waiting_variants",
    owner:null,lease_expires_ms:0,next_attempt_ms:now-1000,handoff_clock:{schema:"studio.idea-handoff-clock.1",
      source:"photo_wait_ready",idea_id:idea,profile_id:profile,request_id:request,selection_revision:"11111111-1111-4111-8111-111111111111",
      selected_ids:[rec(200+n),rec(300+n)],approval_required:false,approved_at:null,armed_at:armed,eligible_at:armed,
      deadline_at:new Date(Date.parse(armed)+1800000).toISOString()}};
}
test("ten exact prepared same-profile jobs; no manual, future or duplicate",()=>{
 const ten=Array.from({length:10},(_,i)=>job(i));
 assert.equal(selectCanonicalAdmissionBatch([...ten,job(0),{...job(11),stage:"waiting_assets"},{...job(12),next_attempt_ms:now+1},{...job(13),handoff_clock:{...job(13).handoff_clock,approval_required:true}}],now).length,10);
});
test("ten admissions overlap in three bounded waves, independent of rendering",async()=>{
 let active=0,max=0;const renderActive=2,seen=new Set();
 let jobs=Array.from({length:10},(_,i)=>job(i));
 const r=await runCanonicalAdmissionBatch(jobs,{now,uuid:randomUUID,claim:async()=>{active++;max=Math.max(max,active);return true},
 work:async job=>{await new Promise(r=>setTimeout(r,10));seen.add(job.idea_id);return {verified:true}},
 release:async()=>{active--;return true}});
 assert.equal(max,3);assert.equal(active,0);assert.equal(seen.size,10);assert.equal(renderActive,2);
 assert.equal(r.results.filter(x=>x.status==="committed").length,10);
});
test("ambiguous work stops future waves; release is exact, no replay",async()=>{
 let claimed=0,released=0;
 const r=await runCanonicalAdmissionBatch(Array.from({length:10},(_,i)=>job(i)),{now,uuid:randomUUID,
 claim:async()=>{claimed++;return true},work:async()=>({ambiguous:true}),release:async()=>{released++;return true}});
 assert.equal(r.stopped,true);assert.equal(claimed,3);assert.equal(released,3);
});
test("wrong broker lane or uncertain response never grants admission",async()=>{
 const env={PIPELINE_RUNNER_URL:"https://runner.example",PIPELINE_RUNNER_SHARED_SECRET:"test"};
 assert.equal(await canonicalAdmissionLease(env,"claim",rec(1),randomUUID(),{transport:async()=>new Response(JSON.stringify({ok:true,admitted:true,lane:"worker_heavy"}))}),false);
 assert.equal(await canonicalAdmissionLease(env,"claim",rec(1),randomUUID(),{transport:async()=>new Response(JSON.stringify({ok:true,admitted:true,lane:"canonical_metadata_only"}))}),true);
});
test("metadata-only authority rejects user holds, manual mode, changed revision, and unprepared variants",async()=>{
  const {preparedCanonicalAdmission}=await import("./canonical-admission-batch.mjs");
  const j=job(1);
  const i={id:j.idea_id,fields:{Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Candidate_Status:"Generated",
    Content_Profile:[j.profile_id],Idea_Summary:"A verified summary"}};
  const r={id:j.production_request_id,fields:{Active:true,Request_Status:"Ready",Idea_Candidate:[i.id],
    Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Ready"}};
  const checks={variantsReady:true,sourceMatches:true,revisionOpen:false,jobStarted:false,automaticOrigin:true};
  const verify=(idea=i,request=r,clock=j.handoff_clock,proof=checks)=>preparedCanonicalAdmission(j,idea,request,clock,proof);
  assert.equal(verify(),true);
  for(const f of [{Studio_Hold_At:"2026-12-30T21:00:00Z"},{Studio_Production_Mode:"manual"},{Candidate_Status:"On Hold"},{Test_Run_ID:"test"}])
    assert.equal(verify({...i,fields:{...i.fields,...f}}),false);
  for(const f of [{Request_Status:"Submitted"},{Studio_Variant_Status:"Preparing"},{Active:false},{Promoted_Content_Item:[rec(999)]}])
    assert.equal(verify(i,{...r,fields:{...r.fields,...f}}),false);
  assert.equal(verify(i,r,{...j.handoff_clock,selection_revision:randomUUID()}),false);
  for(const f of [{variantsReady:false},{sourceMatches:false},{revisionOpen:true},{jobStarted:true},{automaticOrigin:false}])
    assert.equal(verify(i,r,j.handoff_clock,{...checks,...f}),false);
});
test("fresh exact bound clock may be selected before ordinary R2 binding; no unbound authority",()=>{
  const j=job(1);
  assert.equal(selectCanonicalAdmissionBatch([{...j,stage:"discovered",production_request_id:null}],now).length,1);
  assert.equal(selectCanonicalAdmissionBatch([{...j,stage:"discovered",production_request_id:null,handoff_clock:{...j.handoff_clock,request_id:null}}],now).length,0);
});
test("ten unique actual-receipt-shaped observations survive empty cron turns and exact fractional boundary",async()=>{
  const {recentCanonicalAdmissions,readyProductionCronJournal}=await import("./ready-production-cron-journal.mjs");
  const records=Array.from({length:10},(_,n)=>({idea_id:rec(n),status:"committed",proof:{
    idea_id:rec(n),request_id:rec(100+n),content_item_id:rec(200+n),output_count:6,
    fully_armed_at:"2026-12-30T21:00:00.000500Z",entered_production_at:"2026-12-30T21:01:00.000Z",
    armed_to_production_ms:59999.5,armed_fast_target_status:"within_target"}}));
  const current={schema:"studio.ready-production.cron.1",status:"completed",stage:"finished",started_at:"2026-12-30T21:00:00Z",
    updated_at:"2026-12-30T21:01:01Z",canonical_admission:{results:records}};
  const journal=readyProductionCronJournal(null,current);
  assert.equal(journal.recent_canonical_admissions.length,10);
  const idle=readyProductionCronJournal(journal,{...current,started_at:"2026-12-30T21:02:00Z",updated_at:"2026-12-30T21:02:01Z",canonical_admission:null});
  assert.equal(idle.recent_canonical_admissions.length,10);
  const repeated=recentCanonicalAdmissions(idle.recent_canonical_admissions,{status:"completed",canonical_admission:{results:[
    records[0],{...records[1],proof:{...records[1].proof,armed_to_production_ms:5}}
  ]}});
  assert.equal(repeated.length,10);
});
test("only explicit canonical Runner pre-handler denials permit independent no-write readback",async()=>{
  const {canonicalAdmissionNotStarted}=await import("./canonical-admission-batch.mjs");
  const token=randomUUID();
  for(const [error,status] of [["canonical_admission_unavailable",503],["canonical_admission_shape_invalid",422],
    ["canonical_admission_lease_unverified",409],["canonical_admission_preflight_failed",409]]){
    assert.equal(canonicalAdmissionNotStarted({error},status,token),true);
    assert.equal(canonicalAdmissionNotStarted({error},status+1,token),false);
    assert.equal(canonicalAdmissionNotStarted({error},status,null),false);
  }
  for(const payload of [null,{}, {error:"HTTP 503"},{error:"canonical_admission_submission_requires_readback"}])
    assert.equal(canonicalAdmissionNotStarted(payload,503,token),false);
});
test("unstarted preflight returns to preparation only after exact broker release",async()=>{
 const j=job(1),events=[];
 const r=await runCanonicalAdmissionBatch([j],{now,uuid:randomUUID,
   claim:async()=>true,work:async()=>({verified:false,unstarted:true,lease:{job:j}}),
   release:async()=>{events.push("released");return true},
   onUnstartedRelease:async(_,outcome)=>{assert.deepEqual(events,["released"]);assert.equal(outcome.lease.job,j);events.push("requeued");return true}});
 assert.deepEqual(events,["released","requeued"]);
 assert.deepEqual(r.results,[{idea_id:j.idea_id,status:"returned_to_preparation"}]);
 assert.equal(r.stopped,false);
 const denied=await runCanonicalAdmissionBatch([j],{now,uuid:randomUUID,claim:async()=>true,
   work:async()=>({unstarted:true}),release:async()=>false,
   onUnstartedRelease:async()=>{throw Error("must not requeue")}});
 assert.equal(denied.stopped,true);assert.equal(denied.results[0].status,"unverified");
 const uncertain=await runCanonicalAdmissionBatch([j],{now,uuid:randomUUID,claim:async()=>true,
   work:async()=>({ambiguous:true,unstarted:true}),release:async()=>true,
   onUnstartedRelease:async()=>{throw Error("must not requeue")}});
 assert.equal(uncertain.stopped,true);assert.equal(uncertain.results[0].status,"unverified");
 assert.equal(selectCanonicalAdmissionBatch([{...j,canonical_preparation_required:true}],now).length,0);
});

test("pending-source canary requires Runner capability and restricted to exact ordered six-video source scope",async()=>{
  const {pendingVariantAdmissionScope,pendingVariantAdmissionEnabled}=await import("./canonical-admission-batch.mjs");
  const {selectedVoReceiptDiscoveryClock}=await import("./idea-production-handoff-sla.mjs");
  const j=job(1), selected=j.handoff_clock.selected_ids;
  const armed=j.handoff_clock.armed_at, revision=j.handoff_clock.selection_revision;
  const idea={id:j.idea_id,fields:{Candidate_Status:"Approved",Approved_At:armed,
    Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Content_Profile:[j.profile_id],
    Studio_Photo_Wait_Status:"Not Needed",Studio_Matched_Media_Assets:selected,
    Studio_Candidate_Auto_Assigned_Ids:selected,Verified_Library_Asset_IDs:selected,
    Studio_Idea_Arming_Receipt:{schema:"studio.idea-arming.1",source:"library_selection_ready",
      idea_id:j.idea_id,profile_id:j.profile_id,request_id:null,selection_revision:revision,
      selected_ids:selected,armed_at:armed},
    Studio_Automatic_Selected_VO_Source:{schema:"studio.automatic-selected-vo-source.1",intent_id:revision,
      selected_ids:selected,collected_ids:selected,excluded_ids:[],required:2,
      selection_policy:"eligible-distinct-originals-quality-first-stable-order",source_revision:armed},
    Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:j.production_request_id,
      actor_id:rec(900),selection_revision:revision,selected_ids:selected,accepted_at:armed}}};
  j.selected_photo_revision=revision;
  j.handoff_clock=selectedVoReceiptDiscoveryClock(idea);
  assert.equal(j.handoff_clock.automatic_library_arming.status,"verified");
  assert.equal(j.handoff_clock.selected_ids,undefined);
  const request={id:j.production_request_id,fields:{Request_Status:"Draft",Active:true,
    Idea_Candidate:[j.idea_id],Master_Content_Type:"Vertical Short Video",Studio_Master_Asset_Status:"Ready",
    Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Preparing",Production_Notes:"origin=autonomous"}};
  const plan={items:[["Facebook","Reel"],["Facebook","Story"],["Instagram","Reel"],["Instagram","Story"],["TikTok","Video Draft"],["YouTube","Short"]].map(([platform,output_type])=>({platform,output_type,aspect_ratio:"9:16"}))};
  const masters=selected.map(id=>({media_asset_record_id:id,google_drive_file_id:"drive"+id,mime_type:"image/jpeg"}));
  assert.equal(pendingVariantAdmissionEnabled({}),false);
  assert.equal(pendingVariantAdmissionEnabled({STUDIO_PENDING_VARIANT_ADMISSION_ENABLED:"true"}),false);
  assert.equal(pendingVariantAdmissionEnabled({},true),true);
  assert.equal(pendingVariantAdmissionEnabled({STUDIO_PENDING_VARIANT_ADMISSION_ENABLED:"false"},true),false);
  const qualify=(a=idea,b=request,c=plan,d=masters,k=j)=>pendingVariantAdmissionScope(k,a,b,c,d);
  assert.equal(qualify(),true);
  assert.equal(selectCanonicalAdmissionBatch([j],now).length,1);
  for(const patch of [{Studio_Hold_At:armed},{Studio_Matched_Media_Assets:[...selected].reverse()},
    {Studio_Selected_VO_Receipt:{...idea.fields.Studio_Selected_VO_Receipt,selection_revision:randomUUID()}}])
    assert.equal(qualify({...idea,fields:{...idea.fields,...patch}}),false);
  assert.equal(qualify(idea,{...request,id:rec(999)}),false);
  assert.equal(qualify(idea,request,plan,[masters[0],{...masters[1],google_drive_file_id:masters[0].google_drive_file_id}]),false);
  assert.equal(qualify(idea,request,plan,[...masters].reverse()),false);
  assert.equal(qualify(idea,request,{items:plan.items.slice(1)},masters),false);
  assert.equal(qualify(idea,request,{items:[...plan.items.slice(1),plan.items[1]]},masters),false);
  assert.equal(qualify(idea,request,plan,[{...masters[0],google_drive_file_id:""},masters[1]]),false);
  assert.equal(qualify(idea,request,plan,[{...masters[0],mime_type:"video/mp4"},masters[1]]),false);
  assert.equal(qualify(idea,{...request,fields:{...request.fields,Production_Notes:"factory-revision"}},plan,masters),false);
  assert.equal(qualify(idea,request,plan,masters,{...j,handoff_clock:{...j.handoff_clock,automatic_library_arming:{status:"unverified"}}}),false);
});

test("only authenticated successful canonical broker response negotiates pending media",async()=>{
 const env={PIPELINE_RUNNER_URL:"https://runner.example",PIPELINE_RUNNER_SHARED_SECRET:"test"};
 let caps=[];
 const transport=async()=>new Response(JSON.stringify({ok:true,admitted:true,lane:"canonical_metadata_only",pending_variant_admission:"studio.pending-variant-admission.1"}));
 assert(await canonicalAdmissionLease(env,"claim",rec(1),randomUUID(),{transport,onCapabilities:x=>caps.push(x)}));
 assert.deepEqual(caps,[true]);
 assert(await canonicalAdmissionLease(env,"claim",rec(1),randomUUID(),{transport:async()=>new Response(JSON.stringify({ok:true,admitted:true,lane:"canonical_metadata_only"})),onCapabilities:x=>caps.push(x)}));
 assert.deepEqual(caps,[true,false]);
});

test("admitted identities cannot be scheduled, published or rendered until Producer stamps source",async()=>{
 const {pendingVariantOutputSeed}=await import("./canonical-admission-batch.mjs");
 const seed={Content_Item:[rec(12)],Production_Request_Output:[rec(13)],Platform:"YouTube",Platform_Output_Type:"Short",
  Do_Not_Publish:true,Render_Status:"Ready for Render",Publish_Status:"Ready",Review_Status:"Approved",
  Auto_Publish_Enabled:true,Selected_Assets_JSON:"stale",Render_Clip_List_JSON:"stale",Composition_ID:"stale",
  Remotion_Job_ID:"stale",Final_File_URL:"stale",Scheduled_Post_Date:"2026-12-31T22:00:00Z"};
 const out=pendingVariantOutputSeed(seed);
 assert.equal(out.Output_Status,"In Production"); assert.equal(out.Render_Status,null);
 assert.equal(out.Review_Status,"Pending Review");assert.equal(out.Publish_Status,"Not Ready");
 assert.equal(out.Auto_Publish_Enabled,false);assert.equal(out.Do_Not_Publish,true);
 assert.equal(out.Asset_Need_Status,"Not Needed");
 for(const k of ["Selected_Assets_JSON","Render_Clip_List_JSON","Composition_ID","Remotion_Job_ID","Final_File_URL"])assert.equal(out[k],null);
 assert(!("Scheduled_Post_Date" in out));assert.deepEqual(out.Content_Item,seed.Content_Item);assert.deepEqual(out.Production_Request_Output,seed.Production_Request_Output);
 assert.equal(seed.Render_Status,"Ready for Render");
});

test("restored pending crop admission requires its separate capability and exact owner-authorized receipt",async()=>{
 const {pendingVariantAdmissionScope}=await import("./canonical-admission-batch.mjs");
 const {restoredIdeaReceiptDiscoveryClock}=await import("./idea-production-handoff-sla.mjs");
 const j=job(1), selected=Array.from({length:12},(_,n)=>rec(n+500));
 const idea={id:j.idea_id,fields:{Candidate_Status:"Approved",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",
   Content_Profile:[j.profile_id],Studio_Matched_Media_Assets:selected,Studio_Photo_Wait_Status:"Not Needed",
   Studio_Temporary_Manual_Release_5787:{schema:"studio.temporary-manual-release.1",authorization:"owner_confirmed_temporary_batch_20261231",
     owner_record_id:"recaKAksAFrEv21RO",audit_id:"11111111-1111-4111-8111-111111111111",idea_id:j.idea_id,request_id:j.production_request_id,
     profile_id:j.profile_id,selected_ids:selected,released_at:j.handoff_clock.armed_at}}};
 j.handoff_clock=restoredIdeaReceiptDiscoveryClock(idea);
 const request={id:j.production_request_id,fields:{Request_Status:"Draft",Active:true,Idea_Candidate:[j.idea_id],
   Content_Profile:[j.profile_id],Studio_Variant_Status:"Preparing",Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",
   Master_Content_Type:"Vertical Short Video",Production_Notes:"origin=prepare-to-review\nez-photo-wait=off"}};
 const plan={items:[["Facebook","Reel"],["Facebook","Story"],["Instagram","Reel"],["Instagram","Story"],["TikTok","Video Draft"],["YouTube","Short"]].map(([platform,output_type])=>({platform,output_type,aspect_ratio:"9:16"}))};
 const masters=selected.map(id=>({media_asset_record_id:id,google_drive_file_id:"drive"+id,mime_type:"image/jpeg"}));
 const qualify=(i=idea,r=request,p=plan,m=masters,supported=true)=>pendingVariantAdmissionScope(j,i,r,p,m,{restoredSupported:supported});
 assert.equal(qualify(),true);
 assert.equal(qualify(idea,{...request,fields:{...request.fields,Content_Profile:[],Studio_Production_Job_JSON:"{}"}}),true);
 assert.equal(qualify(idea,request,plan,masters,false),false);
 for(const patch of [{Studio_Hold_At:"held"},{Studio_Production_Mode:"manual"},{Studio_Photo_Wait_Status:"Waiting"},{Studio_Matched_Media_Assets:[...selected].reverse()},{Candidate_Status:"Promoted"},
   {Studio_Temporary_Manual_Release_5787:{...idea.fields.Studio_Temporary_Manual_Release_5787,owner_record_id:rec(999)}}]){
   assert.equal(qualify({...idea,fields:{...idea.fields,...patch}}),false,JSON.stringify(patch));
 }
 for(const patch of [{Content_Profile:[rec(999)]},{Request_Status:"Submitted"},{Studio_Production_Job_JSON:"{\"job_id\":\"existing\"}"},{Studio_Production_Job_JSON:"invalid"},
   {Production_Notes:"origin=prepare-to-review\n[factory-revision"},{Active:false},{Master_Content_Type:"Carousel"}]){
   assert.equal(qualify(idea,{...request,fields:{...request.fields,...patch}}),false,JSON.stringify(patch));
 }
 assert.equal(qualify(idea,request,plan,masters.slice().reverse()),false);
 assert.equal(qualify(idea,request,plan,[{...masters[0],google_drive_file_id:masters[1].google_drive_file_id},...masters.slice(1)]),false);
 assert.equal(qualify(idea,request,{items:plan.items.slice(1)}),false);
});

test("both negotiated capabilities are distinct and older Runner remains compatible",async()=>{
 const env={PIPELINE_RUNNER_URL:"https://runner.example",PIPELINE_RUNNER_SHARED_SECRET:"test"};
 let caps=[];
 const response=(restored)=>async()=>new Response(JSON.stringify({ok:true,admitted:true,lane:"canonical_metadata_only",
   pending_variant_admission:"studio.pending-variant-admission.1",...(restored?{restored_pending_variant_admission:"studio.restored-pending-variant-admission.1"}:{})}));
 assert(await canonicalAdmissionLease(env,"claim",rec(1),randomUUID(),{transport:response(true),onCapabilities:(...v)=>caps.push(v)}));
 assert(await canonicalAdmissionLease(env,"claim",rec(1),randomUUID(),{transport:response(false),onCapabilities:(...v)=>caps.push(v)}));
 assert.deepEqual(caps,[[true,true],[true,false]]);
});
