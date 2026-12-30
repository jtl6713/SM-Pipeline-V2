import test from "node:test";
import assert from "node:assert/strict";
import {ARMED_HINT_KEY,recordArmedReadyHint,readArmedReadyHints,readFreshArmedWakeHint} from "./ready-production-armed-hints.mjs";
import {selectedVoHandoffClock} from "./idea-production-handoff-sla.mjs";
import {freshAcceptedWakeJob} from "./ready-production-dispatch-budget.mjs";
import {readyProductionSelectJobs,readyProductionEnqueue} from "./ready-production-queue.mjs";
const id=n=>"rec"+String(n).padStart(14,"0"),rev="12345678-1234-4234-8234-123456789abc";
const now=Date.now(),time=new Date(now).toISOString(),ids=[id(5),id(6)];
function fixture(n=1){
 const clock=selectedVoHandoffClock({id:id(n),fields:{Candidate_Status:"Approved",Content_Profile:[id(n+100)],Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Approved_At:time,Studio_Matched_Media_Assets:ids,Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:id(n+200),actor_id:id(4),accepted_at:time,selection_revision:rev,selected_ids:ids}}});
 const job={schema:"studio.ready-production.1",idea_id:clock.idea_id,profile_id:clock.profile_id,production_request_id:clock.request_id,selected_photo_revision:rev,status:"queued",stage:"discovered",owner:null,lease_expires_ms:0,next_attempt_ms:0,handoff_clock:clock,created_at:time,updated_at:time,attempts:0};
 return {clock,job,identity:{idea_id:clock.idea_id,request_id:clock.request_id,selection_revision:rev}};
}
function bucket(){
 const cells=new Map();let writes=0;
 return {cells,get writes(){return writes;},list:async()=>({objects:[]}),get:async key=>{const o=cells.get(key);return o?{etag:o.etag,text:async()=>o.raw}:null;},
  put:async(key,raw,options)=>{const current=cells.get(key),condition=options.onlyIf;
   const absent=condition?.etagDoesNotMatch==="*"||condition?.get?.("If-None-Match")==="*";
   if(absent&&current||condition?.etagMatches&&current?.etag!==condition.etagMatches)return null;
   const etag=String(++writes);cells.set(key,{raw,etag});return {etag};}};
}
test("a committed fresh arming is retained once, even off the rotating page, then pruned only on observed settlement",async()=>{
 const b=bucket(),{clock,job}=fixture();
 assert.equal(await recordArmedReadyHint(b,job,clock,now),true);
 assert.equal(await recordArmedReadyHint(b,job,clock,now+10),true);assert.equal(b.writes,1);
 let reads=0;
 assert.deepEqual(await readArmedReadyHints(b,[],async key=>{reads++;assert.equal(key,job.idea_id);return job;},now+10),[job]);
 assert.equal(reads,1);
 assert.deepEqual(await readArmedReadyHints(b,[job],async()=>{throw Error("no redundant read");},now+10),[job]);
 assert.deepEqual(await readArmedReadyHints(b,[],async()=>({...job,next_attempt_ms:now+90000}),now+10),[]);
 assert.equal(JSON.parse(b.cells.get(ARMED_HINT_KEY).raw).entries.length,1);
 assert.deepEqual(await readArmedReadyHints(b,[],async()=>({...job,status:"awaiting_review"}),now+100),[]);
 assert.equal(JSON.parse(b.cells.get(ARMED_HINT_KEY).raw).entries.length,0);
});
test("unbound older queue key wakes only on the exact fresh validated arming event",async()=>{
 const b=bucket(),{clock,job,identity}=fixture(),unbound={...job,production_request_id:null};delete unbound.handoff_clock;delete unbound.selected_photo_revision;
 assert.equal(await recordArmedReadyHint(b,unbound,clock,now),true);
 const hint=await readFreshArmedWakeHint(b,identity,now+1);
 assert.equal(freshAcceptedWakeJob(unbound,identity,now+1,hint),unbound);
 assert.equal(freshAcceptedWakeJob(unbound,identity,now+1,null),null);
 assert.equal(freshAcceptedWakeJob({...unbound,production_request_id:id(999)},identity,now+1,hint),null);
 assert.equal(freshAcceptedWakeJob(unbound,{...identity,selection_revision:"wrong"},now+1,hint),null);
 assert.equal(freshAcceptedWakeJob(unbound,identity,now+60000,hint),null);
});
test("central enqueue preserves exact recent arming without rewriting the unbound ownership",async()=>{
 const b=bucket(),{clock,job}=fixture();
 await readyProductionEnqueue(b,{ideaId:job.idea_id,profileId:job.profile_id});
 const result=await readyProductionEnqueue(b,{ideaId:job.idea_id,profileId:job.profile_id,handoffClock:clock,selectedPhotoIdentity:{selection_revision:rev,production_request_id:job.production_request_id}});
 assert.equal(result.job.selected_photo_revision,undefined);
 assert.equal(JSON.parse(b.cells.get(ARMED_HINT_KEY).raw).entries.length,1);
});
test("bounded exact hints preserve ten distinct pending Ideas, prioritize without bypassing existing per-profile and backoff rules",async()=>{
 const b=bucket(),rows=Array.from({length:10},(_,i)=>fixture(i+10));
 for(const {job,clock} of rows)assert.equal(await recordArmedReadyHint(b,job,clock,now),true);
 let reads=0,active=0,peak=0;
 const due=await readArmedReadyHints(b,[],async key=>{reads++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,1));active--;return rows.find(x=>x.job.idea_id===key).job;},now+1);
 assert.equal(due.length,10);assert.equal(reads,10);assert.equal(peak,4);
 const newJob={...due[0],profile_id:id(999)},oldJob={...fixture(90).job,profile_id:id(999),handoff_clock:null,selected_photo_revision:undefined,created_at:new Date(now-60000).toISOString()};
 assert.deepEqual(readyProductionSelectJobs([oldJob,newJob],{nowMs:now+1,maxConcurrency:1,armedHintIdeaIds:[newJob.idea_id]}).map(x=>x.idea_id),[newJob.idea_id]);
 assert.deepEqual(readyProductionSelectJobs([oldJob,{...newJob,next_attempt_ms:now+90000}],{nowMs:now+1,maxConcurrency:1,armedHintIdeaIds:[newJob.idea_id]}).map(x=>x.idea_id),[oldJob.idea_id]);
});

test("an otherwise unused second sequential slot can serve the same city only for two fresh verified arming events",()=>{
 const {job:a}=fixture(11),{job:other}=fixture(12);
 const clock={...other.handoff_clock,profile_id:a.profile_id};
 const b={...other,profile_id:a.profile_id,handoff_clock:clock};
 const options={nowMs:now+100,maxConcurrency:2,armedHintIdeaIds:[a.idea_id,b.idea_id],allowArmedSameProfileSpare:true};
 assert.equal(readyProductionSelectJobs([a,b],options).length,2);
 assert.equal(readyProductionSelectJobs([a,b],{...options,allowArmedSameProfileSpare:false}).length,1);
 assert.equal(readyProductionSelectJobs([a,{...b,handoff_clock:null}],options).length,1);
 assert.equal(readyProductionSelectJobs([a,b],{...options,nowMs:now+5*60_000}).length,1);
 assert.equal(readyProductionSelectJobs([a,{...b,next_attempt_ms:now+5000}],options).length,1);
 const monitor={...fixture(13).job,profile_id:a.profile_id,status:"awaiting_review",handoff_clock:null};
 assert.equal(readyProductionSelectJobs([a,b,monitor],options).length,1);
 const third=fixture(14).job;
 const selected=readyProductionSelectJobs([a,b,third],options);
 assert.equal(selected.length,2);
 assert.ok(selected.some(x=>x.idea_id===third.idea_id));
 assert.equal(selected.filter(x=>x.profile_id===a.profile_id).length,1);
});

test("an overdue exact arming remains discoverable without a new DB read or a refreshed timestamp",async()=>{
 const b=bucket(),{job,clock,identity}=fixture();
 assert.equal(await recordArmedReadyHint(b,job,clock,now),true);
 for(const minutes of [31,45,89]){
   const late=now+minutes*60_000;
   assert.deepEqual(await readArmedReadyHints(b,[],async()=>job,late),[job]);
   assert.equal(await readFreshArmedWakeHint(b,identity,late),null);
   assert.deepEqual(await readArmedReadyHints(b,[],async()=>({...job,next_attempt_ms:late+1}),late),[]);
   assert.equal(JSON.parse(b.cells.get(ARMED_HINT_KEY).raw).entries[0].armed_at,clock.armed_at);
 }
 assert.equal(b.writes,1);
 assert.deepEqual(await readArmedReadyHints(b,[],async()=>job,now+90*60_000),[]);
});

test("the measured earlier automatic arming, not late narration acceptance, orders SLA recovery",()=>{
 const {job:a}=fixture(30),{job:b}=fixture(31);
 const earlier={...a,handoff_clock:{...a.handoff_clock,automatic_library_arming:{
   status:"verified",source:"library_selection_ready",selection_revision:rev,armed_at:new Date(now-29*60_000).toISOString()}}};
 const old={...b,created_at:new Date(now-120*60_000).toISOString(),updated_at:new Date(now-10*60_000).toISOString()};
 const choose=(first,second,opts={})=>readyProductionSelectJobs([second,first],{nowMs:now+10,maxConcurrency:1,...opts}).map(j=>j.idea_id);
 assert.deepEqual(choose(earlier,old),[earlier.idea_id]);
 assert.deepEqual(choose({...earlier,next_attempt_ms:now+90000},old),[old.idea_id]);
 assert.deepEqual(choose({...earlier,handoff_clock:{...earlier.handoff_clock,automatic_library_arming:{status:"unverified"}}},old),[old.idea_id]);
});

test("canonical rediscovery enriches only a matching idle accepted clock; never rewrites verified time",async()=>{
 const b=bucket(),{job,clock}=fixture(32);
 const opts={ideaId:job.idea_id,profileId:job.profile_id,selectedPhotoIdentity:{selection_revision:rev,production_request_id:job.production_request_id}};
 await readyProductionEnqueue(b,{...opts,handoffClock:clock});
 const enriched={...clock,automatic_library_arming:{status:"verified",source:"library_selection_ready",selection_revision:rev,armed_at:new Date(now-10*60_000).toISOString()}};
 assert.deepEqual((await readyProductionEnqueue(b,{...opts,handoffClock:enriched})).job.handoff_clock,clock);
 assert.deepEqual((await readyProductionEnqueue(b,{...opts,handoffClock:enriched,canonicalIdeaDiscovery:true})).job.handoff_clock,enriched);
 const changed={...enriched,automatic_library_arming:{...enriched.automatic_library_arming,armed_at:new Date(now-20*60_000).toISOString()}};
 assert.deepEqual((await readyProductionEnqueue(b,{...opts,handoffClock:changed,canonicalIdeaDiscovery:true})).job.handoff_clock,enriched);
});

test("two overdue same-profile verified hints can use an idle second sequential turn, not a monitor's spot",()=>{
 const {job:a}=fixture(51),{job:other}=fixture(52);
 const b={...other,profile_id:a.profile_id,handoff_clock:{...other.handoff_clock,profile_id:a.profile_id}};
 const opts={nowMs:now+31*60_000,maxConcurrency:2,armedHintIdeaIds:[a.idea_id,b.idea_id],allowArmedSameProfileSpare:true};
 assert.equal(readyProductionSelectJobs([a,b],opts).length,2);
 assert.equal(readyProductionSelectJobs([a,b],{...opts,allowArmedSameProfileSpare:false}).length,1);
 assert.equal(readyProductionSelectJobs([a,{...b,next_attempt_ms:opts.nowMs+1}],opts).length,1);
 const monitor={...fixture(53).job,profile_id:a.profile_id,status:"awaiting_review",handoff_clock:null};
 assert.equal(readyProductionSelectJobs([a,b,monitor],opts).length,1);
});
