import test from "node:test";
import assert from "node:assert/strict";
import {selectedPhotoProducerVersioned,selectedPhotoWatchdog,commitSelectedPhotoProducerCheckpoint} from "./selected-photo-producer-watchdog.mjs";

const now=Date.parse("2026-12-06T00:00:00Z");
const identity={selection_revision:"revision-a",production_request_id:"rec00000000000001",selected_ids:["a","b"]};
const job={job_id:"spj-aaaaaaaaaaaa",step:"blocked",selected_photo_identity:identity,heal:{}};
const escalation={schema:"studio.selected-photo-escalation.1",id:"spj-aaaaaaaaaaaa:revision-a",status:"pending"};
test("version marker cannot enter legacy producer writer",()=>{
  assert.equal(selectedPhotoProducerVersioned({fields:{Production_Notes:"[selected-vo-revision.1] revision-a"}},null),true);
  assert.equal(selectedPhotoProducerVersioned({fields:{}},null),false);
});
test("cooldown skips and ordinary pulse does not charge retry",async()=>{
  const next={...job,heal:{next_resume_at:new Date(now+60000).toISOString()}};
  let pulses=0;
  const common={commit:()=>assert.fail("must not write"),alert:()=>assert.fail("must not notify"),pulse:async()=>{pulses++;return {payload:{accepted:true}}}};
  assert.equal((await selectedPhotoWatchdog({job:next,nowMs:now,...common})).skipped,"selected_photo_retry_cooldown");
  assert.equal((await selectedPhotoWatchdog({job:next,nowMs:now+60000,...common})).resumed,true);
  assert.equal(pulses,1);
});
test("escalation is claimed before alert; no second send on ambiguous receipt",async()=>{
  const writes=[];let alerts=0;
  const blocked={...job,heal:{selected_photo_escalation:escalation}};
  const result=await selectedPhotoWatchdog({job:blocked,nowMs:now,commit:async(old,next)=>writes.push(next),pulse:()=>assert.fail("no retry"),alert:async()=>{assert.equal(writes[0].heal.selected_photo_escalation.status,"claimed");alerts++;throw Error("timeout")}});
  assert.equal(result.notification,"delivery_unverified");
  assert.equal(writes[1].step,"escalated");assert.equal(alerts,1);
  const stale=await selectedPhotoWatchdog({job:writes[0],nowMs:now+11*60000,commit:async()=>{},pulse:()=>assert.fail(),alert:()=>assert.fail("ambiguous alert must not repeat")});
  assert.equal(stale.notification,"delivery_unverified");
});
test("failed claim never emits alert",async()=>{
  await assert.rejects(()=>selectedPhotoWatchdog({job:{...job,heal:{selected_photo_escalation:escalation}},nowMs:now,commit:async()=>{throw Error("CAS lost")},pulse:()=>assert.fail(),alert:()=>assert.fail("must not notify")}),/CAS lost/);
});
test("worker checkpoint invokes exact existing atomic RPC, never generic patch",async()=>{
  const record={id:"rec00000000000001",fields:{Production_Notes:"[selected-vo-revision.1] revision-a"}};
  const next={...job,step:"escalated"};
  const seen=[];
  const rest=async(env,path,options)=>{
    seen.push(path);
    if(path.startsWith("production_requests?"))return [{id:"request-a",airtable_record_id:record.id,idea_candidate_id:"idea-a",production_notes:record.fields.Production_Notes,production_job:job}];
    if(path.startsWith("idea_candidates?"))return [{id:"idea-a",content_profile_id:"profile-a",payload:{Studio_Selected_VO_Receipt:{selection_revision:"revision-a"}}}];
    assert.equal(path,"rpc/studio_4090_selected_photo_job_cas");assert.equal(options.body.p_expected_job,job);return [{request_id:"request-a",production_job:next,updated_at:"now"}];
  };
  assert.equal(await commitSelectedPhotoProducerCheckpoint({},rest,record,job,next),next);assert.equal(seen.length,3);
});
