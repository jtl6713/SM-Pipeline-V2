import test from "node:test";
import assert from "node:assert/strict";
import {restoredIdeaReleaseClock,restoredIdeaReceiptDiscoveryClock,ideaHandoffClock,validHandoffClock,genericHandoffRequestMatches,buildHandoffEntry,measureHandoffSla} from "./idea-production-handoff-sla.mjs";
import {selectCanonicalAdmissionBatch,preparedCanonicalAdmission,runCanonicalAdmissionBatch} from "./canonical-admission-batch.mjs";
import {verifiedPhotoAdmissionEntry,shouldTransferPhotoPreparation} from "./ready-production-short-turn.mjs";
import {readyProductionEnqueue,readyProductionClaim,readyProductionFinishClaim,readyProductionSelectJobs} from "./ready-production-queue.mjs";
import {recordArmedReadyHint,readArmedReadyHints} from "./ready-production-armed-hints.mjs";
import {randomUUID} from "node:crypto";
const id=n=>"rec"+String(n).padStart(14,"0");
const released="2026-12-31T19:20:53.316681Z", now=Date.parse("2026-12-31T19:21:45Z"), audit="12345678-1234-4234-8234-123456789abc";
function idea(n=1){return {id:id(n),fields:{Candidate_Status:"Approved",Content_Profile:[id(100)],Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Idea_Summary:"Verified original source",Approved_At:released,Studio_Photo_Wait_Status:"Not Needed",Studio_Matched_Media_Assets:[id(300+n),id(400+n)],Studio_Temporary_Manual_Release_5787:{schema:"studio.temporary-manual-release.1",idea_id:id(n),request_id:id(200+n),profile_id:id(100),selected_ids:[id(300+n),id(400+n)],released_at:released,authorization:"owner_confirmed_temporary_batch_20261231",owner_record_id:"recaKAksAFrEv21RO",audit_id:audit}}};}
const request=(i=idea(),status="Draft")=>({id:i.fields.Studio_Temporary_Manual_Release_5787.request_id,fields:{Active:true,Request_Status:status,Idea_Candidate:[i.id],Content_Profile:i.fields.Content_Profile,Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Ready"}});
const job=(i=idea())=>({schema:"studio.ready-production.1",idea_id:i.id,profile_id:i.fields.Content_Profile[0],production_request_id:request(i).id,status:"retry_wait",stage:"waiting_variants",owner:null,lease_expires_ms:0,attempts:1,next_attempt_ms:now-1000,updated_at:released,handoff_clock:ideaHandoffClock(i)});
const checks={variantsReady:true,sourceMatches:true,revisionOpen:false,jobStarted:false,automaticOrigin:true};
class R2{
 constructor(){this.m=new Map();this.n=0}
 async get(k){const r=this.m.get(k);return r?{etag:r.etag,text:async()=>r.body}:null}
 async put(k,body,o={}){const old=this.m.get(k),c=o.onlyIf||{};if((c.etagDoesNotMatch==="*"||c instanceof Headers&&c.get("If-None-Match")==="*")&&old||c.etagMatches&&old?.etag!==c.etagMatches)return null;const etag=String(++this.n);this.m.set(k,{etag,body});return {etag};}
 async list({prefix=""}={}){return {objects:[...this.m.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false}}
}
test("exact restored authorization survives I3 approval overwrite; original arming is not fabricated",()=>{
 const i=idea(),clock=restoredIdeaReleaseClock(i);
 assert.equal(clock.source,"temporary_manual_release");
 assert.equal(clock.eligible_at,released);
 assert.equal(clock.armed_at,released);
 assert.deepEqual(restoredIdeaReceiptDiscoveryClock(i),clock);
 i.fields.Approved_At="2026-12-31T19:24:00Z";i.fields.Candidate_Status="Promoted";
 assert.deepEqual(ideaHandoffClock(i),clock);assert.equal(restoredIdeaReceiptDiscoveryClock(i),null);
 const r=request(i,"Submitted");assert.equal(genericHandoffRequestMatches(clock,r,clock.selected_ids),true);
 assert.equal(genericHandoffRequestMatches(clock,r,clock.selected_ids.slice().reverse()),false);
 assert.equal(genericHandoffRequestMatches(clock,{...r,id:id(999)},clock.selected_ids),false);
 const proof=buildHandoffEntry(clock,r,id(800),{ok:true,exact_owner:true,enabled:6,linked:6,committed:6},"2026-12-31T19:21:53.316680Z");
 const measured=measureHandoffSla(clock,proof,Date.parse("2026-12-31T19:22:00Z"));
 assert.equal(measured.fast_target_status,"within_target");
 assert.equal(measured.elapsed_ms,59999.999);
 assert.equal(measured.armed_fast_target_status,"unknown");
 assert.equal(measured.fully_armed_at,null);
 assert.equal(measured.restored_eligible_at,released);
 assert.equal(measureHandoffSla(clock,null,Date.parse("2026-12-31T19:22:00Z")).fast_target_status,"deadline_passed_entry_unverified");
});
test("held, changed, unauthorized, unbound or fake release never enters the fast path",()=>{
 for(const patch of [{Studio_Hold_At:released},{Studio_Production_Mode:"manual"},{Candidate_Status:"On Hold"},{Test_Run_ID:"test"},{Studio_Photo_Wait_Status:"Waiting"},{Studio_Matched_Media_Assets:[id(999)]},{Studio_Selected_VO_Pending:true}]){
  const i=idea();Object.assign(i.fields,patch);assert.equal(restoredIdeaReleaseClock(i),null,JSON.stringify(patch));
 }
 for(const patch of [{request_id:null},{idea_id:id(999)},{profile_id:id(999)},{audit_id:"fake"},{authorization:"unverified"},{owner_record_id:id(999)},{released_at:"bad"},{selected_ids:[id(301),id(301)]}]){
  const i=idea();Object.assign(i.fields.Studio_Temporary_Manual_Release_5787,patch);assert.equal(restoredIdeaReleaseClock(i),null,JSON.stringify(patch));
 }
 const c=ideaHandoffClock(idea());assert.equal(validHandoffClock({...c,approved_at:"2026-12-31T19:20:00Z"}),false);
 assert.equal(validHandoffClock(c,{...job(),production_request_id:id(999)}),false);
});
test("same-profile restored requests enter the independent prepared admission lane; variants remain a safety gate",async()=>{
 const jobs=Array.from({length:10},(_,n)=>job(idea(n+1)));
 assert.equal(selectCanonicalAdmissionBatch(jobs,now).length,10);
 assert.equal(selectCanonicalAdmissionBatch([{...jobs[0],stage:"discovered"}],now).length,0);
 const i=idea(),r=request(i),j=job(i); // candidate() uses live wall clock
 assert.equal(preparedCanonicalAdmission(j,i,r,j.handoff_clock,checks),true);
 assert.equal(preparedCanonicalAdmission(j,i,{...r,fields:{...r.fields,Studio_Variant_Status:"Preparing"}},j.handoff_clock,checks),false);
 assert.equal(preparedCanonicalAdmission(j,i,r,j.handoff_clock,{...checks,sourceMatches:false}),false);
 let active=0,peak=0;
 const result=await runCanonicalAdmissionBatch(jobs,{now,uuid:randomUUID,claim:async()=>{active++;peak=Math.max(peak,active);return true},work:async()=>{await new Promise(r=>setTimeout(r,3));return {verified:true}},release:async()=>{active--;return true}});
 assert.equal(result.results.length,10);assert.equal(peak,3);
});
test("complete fanout transfers only the existing owner to asynchronous production",()=>{
 const i=idea(),c=ideaHandoffClock(i),r=request(i,"Submitted"),parent=id(800);
 const entry=buildHandoffEntry(c,r,parent,{ok:true,exact_owner:true,enabled:6,linked:6,committed:6},"2026-12-31T19:21:10Z");
 const promoted={...r,fields:{...r.fields,Request_Status:"Promoted",Promoted_Content_Item:[parent],Studio_Production_Handoff_Receipt:entry}};
 assert.ok(verifiedPhotoAdmissionEntry(c,promoted,entry,now));
 assert.equal(shouldTransferPhotoPreparation(true,c,promoted,entry,null,now),true);
 assert.equal(shouldTransferPhotoPreparation(true,c,promoted,{...entry,output_count:5},null,now),false);
});
test("same atomic dormant-key revival keeps the release clock, no new key or producer",async()=>{
 const b=new R2(),i=idea(),c=ideaHandoffClock(i),opts={ideaId:i.id,profileId:c.profile_id,now:released};
 await readyProductionEnqueue(b,opts);
 const claim=await readyProductionClaim(b,i.id,"owner",Date.parse(released));
 assert.ok(claim);
 await readyProductionFinishClaim(b,claim,{status:"blocked",stage:"manual_production",completed_reason:"manual_production",production_request_id:c.request_id},Date.parse(released)+1);
 const revived=await readyProductionEnqueue(b,{...opts,canonicalIdeaDiscovery:true,handoffClock:c});
 assert.equal(revived.revived,true);assert.deepEqual(revived.job.handoff_clock,c);
 assert.equal(revived.job.production_request_id,c.request_id);
 assert.equal(revived.job.owner,null);
});
test("minute breach is prioritized without jumping backoff, committed ownership, or lease",()=>{
 const overdue={...job(),next_attempt_ms:now-1000};
 const observed=Date.parse(released)+61000;
 const ordinary={...overdue,idea_id:id(999),profile_id:id(998),handoff_clock:null,stage:"waiting_variants",updated_at:new Date(observed-5000).toISOString()};
 const pick=(rows)=>readyProductionSelectJobs(rows,{nowMs:observed,maxConcurrency:1}).map(j=>j.idea_id);
 assert.deepEqual(pick([ordinary,overdue]),[overdue.idea_id]);
 assert.deepEqual(pick([ordinary,{...overdue,next_attempt_ms:observed+1}]),[ordinary.idea_id]);
 const committed={...ordinary,stage:"awaiting_i4",production_request_id:id(888)};
 assert.deepEqual(pick([overdue,committed]),[committed.idea_id]);
});
test("restoration receipt writes one bounded R2 hint; no Supabase scan",async()=>{
 const b=new R2(),j=job(),c=j.handoff_clock;assert.equal(await recordArmedReadyHint(b,j,c,now),true);
 const rows=await readArmedReadyHints(b,[],async key=>key===j.idea_id?j:null,now);
 assert.deepEqual(rows,[j]);
});
