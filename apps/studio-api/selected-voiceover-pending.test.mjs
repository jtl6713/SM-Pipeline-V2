import test from "node:test";
import assert from "node:assert/strict";
import {buildSelectedVoIntent, selectedVoIntentMatches, runSelectedVoPending, writeSelectedVoIntent, SELECTED_VO_PENDING} from "./selected-voiceover-pending.mjs";
const rec=n=>"rec"+String(n).padStart(14,"0");
const ids=[1,2,3,4,5,6].map(rec),profile=rec(7);
const authorization={authorized:true,user:{record_id:rec(8)},organization:{record_id:rec(9)},email:"operator@example.test",permissions:{ideas_promote:true,production_configure:true}};
const idea={id:rec(10),fields:{Candidate_Status:"Generated",Studio_Matched_Media_Assets:ids,Content_Profile:[profile],Studio_Photo_Wait_Status:"Not Needed"}};
const intent=buildSelectedVoIntent({idea,authorization,ids,profileId:profile,id:"aabbccdd-1234-4abc-8abc-123456789012",now:"2026-12-06T00:00:00Z"});
test("durable intent is exact and bound to the verified operator",()=>{
 assert.deepEqual(intent.selected_ids,ids);
 assert.equal(selectedVoIntentMatches(intent,authorization,ids,idea.id,profile),true);
 assert.equal(selectedVoIntentMatches(intent,{...authorization,user:{record_id:rec(99)}},ids,idea.id,profile),false);
 assert.equal(selectedVoIntentMatches(intent,authorization,ids.slice(1),idea.id,profile),false);
 assert.throws(()=>buildSelectedVoIntent({idea:{...idea,fields:{...idea.fields,Studio_Hold_At:"now"}},authorization,ids,profileId:profile,id:intent.id,now:intent.queued_at}));
});
function fixture({auth=authorization,shape=()=>idea,execute}={}){
 let row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{[SELECTED_VO_PENDING]:{...intent}},updated_at:"2026-12-06T00:00:00Z",production_mode:null,production_source:null};
 let calls=0;
 const rest=async(env,path,opts)=>{if(opts?.method==="PATCH"){assert.match(path,/updated_at=eq/);row={...row,...opts.body};return [row];}return [row];};
 const deps={rest,shape,authorize:async()=>auth,execute:async(...args)=>{calls++;return execute?.(...args)??new Response(JSON.stringify({pending_admission:true,admission_reason:"capacity_or_circuit"}),{status:202});}};
 return {deps,get:()=>row.payload[SELECTED_VO_PENDING],calls:()=>calls};
}
test("capacity denial retains queued receipt; subsequent minute can resume same exact request",async()=>{
 const f=fixture();
 assert.equal((await runSelectedVoPending({},f.deps)).status,"queued");
 assert.equal(f.get().id,intent.id);assert.deepEqual(f.get().selected_ids,ids);
 assert.equal(f.get().attempts,0);
 assert.equal(f.get().admission_detail,"capacity_or_circuit");
 assert.ok(Number.isFinite(Date.parse(f.get().last_attempt_at)));
 assert.equal((await runSelectedVoPending({},f.deps)).status,"queued");
 assert.equal(f.calls(),2);
});
test("changed hold, selected assets or operator permission prevents heavy work",async()=>{
 for(const cfg of [{shape:()=>({...idea,fields:{...idea.fields,Candidate_Status:"On Hold"}})},{shape:()=>({...idea,fields:{...idea.fields,Studio_Matched_Media_Assets:ids.slice(1)}})},{auth:{...authorization,permissions:{}}}]){
  const f=fixture(cfg);assert.equal((await runSelectedVoPending({},f.deps)).status,"blocked");assert.equal(f.calls(),0);
 }
});
test("unknown service failure has bounded retries; a successful handoff is not reported as waiting",async()=>{
 const f=fixture({execute:()=>{throw Error("service unavailable");}});
 for(let i=0;i<2;i++)assert.equal((await runSelectedVoPending({},f.deps)).status,"queued");
 assert.equal((await runSelectedVoPending({},f.deps)).status,"blocked");assert.equal(f.get().attempts,3);
 const ok=fixture({execute:()=>new Response(JSON.stringify({automatic_selected_media:true,queued:true}),{status:202})});
 assert.equal((await runSelectedVoPending({},ok.deps)).status,"accepted");
});

test("misconfigured or unauthorized broker is not mislabeled as a capacity wait",async()=>{
 const f=fixture({execute:()=>new Response(JSON.stringify({pending_admission:true,admission_reason:"broker_auth_denied"}),{status:202})});
 assert.equal((await runSelectedVoPending({},f.deps)).status,"blocked");
 assert.equal(f.get().reason,"admission_configuration_requires_review");
 const transient=fixture({execute:()=>new Response(JSON.stringify({pending_admission:true,admission_reason:"broker_timeout"}),{status:202})});
 for(let i=0;i<2;i++)assert.equal((await runSelectedVoPending({},transient.deps)).status,"queued");
 assert.equal((await runSelectedVoPending({},transient.deps)).status,"blocked");
});
test("queue acceptance requires exact persisted actor and photo receipt",async()=>{
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{},updated_at:intent.queued_at,production_mode:null,production_source:null};
 for(const wrong of [{actor_id:rec(99)},{selected_ids:ids.slice(1)}]){
  const rest=async()=>[{...row,payload:{[SELECTED_VO_PENDING]:{...intent,...wrong}}}];
  await assert.rejects(()=>writeSelectedVoIntent({},rest,row,intent),/changed while saving/);
 }
});


test("unconfirmed recovery checkpoint defers without exhausting retries",async()=>{
 const f=fixture({execute:()=>new Response(JSON.stringify({pending_admission:true,admission_reason:"recovery_probe_unconfirmed"}),{status:202})});
 for(let i=0;i<4;i++)assert.equal((await runSelectedVoPending({},f.deps)).status,"queued");
 assert.equal(f.get().attempts,0);assert.equal(f.get().admission_detail,"recovery_probe_unconfirmed");
});


test("#4090 exact existing intent identity becomes the new ordered-selection revision",async()=>{
 assert.equal(intent.selection_revision,intent.id);
 assert.equal(selectedVoIntentMatches({...intent,selection_revision:"foreign"},authorization,ids,idea.id,profile),false);
 assert.equal(selectedVoIntentMatches(intent,authorization,[...ids].reverse(),idea.id,profile),false);
 const legacy=buildSelectedVoIntent({idea,authorization,ids,profileId:profile,id:intent.id,now:intent.queued_at,orderedSelection:false});
 assert.equal(legacy.selection_revision,undefined);
 assert.equal(selectedVoIntentMatches(legacy,authorization,ids,idea.id,profile),true);
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{},updated_at:intent.queued_at,production_mode:null,production_source:null};
 const rest=async()=>[{...row,payload:{[SELECTED_VO_PENDING]:{...intent,selection_revision:undefined}}}];
 await assert.rejects(()=>writeSelectedVoIntent({},rest,row,intent),/changed while saving/);
});


test("#4090 stale attempt cannot overwrite a reauthorized same-revision intent",async()=>{
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{[SELECTED_VO_PENDING]:intent},updated_at:intent.queued_at,production_mode:null,production_source:null};
 const newer={...row,payload:{[SELECTED_VO_PENDING]:{...intent,queued_at:"2026-12-06T00:10:00Z"}},updated_at:"2026-12-06T00:10:00Z"};
 let reads=0,writes=0;
 const rest=async(env,path,opts)=>{if(opts?.method==="PATCH"){writes++;throw Error("stale write");}return [reads++===0?row:newer];};
 const result=await runSelectedVoPending({}, {rest,shape:()=>idea,authorize:async()=>authorization,execute:async()=>{throw Error("service unavailable");}});
 assert.equal(result.status,"changed");
 assert.equal(writes,0);
});
