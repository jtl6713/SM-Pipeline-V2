import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {stageReviewNarrationCorrection} from "./isolated-narration-admission-4891.mjs";
const expected={airtable_record_id:"recAAAAAAAAAAAAAA",content_profile_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
 content_item_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",output_number:13188,updated_at:"2026-12-17T23:52:19.525123Z"};
const revisionId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
function fixture(){
 const args={expected,revisionId,actor:"operator",caption:"K-Town in Los Angeles",hashtags:"#LosAngeles",narration:"Explore Los Angeles after dark."};
 const calls=[]; let receipt=null;
 const ops={
  withOutputLock:async(id,fn)=>{assert.equal(id,expected.airtable_record_id);return fn()},
  resolveProviderOutcome:async()=>({outcome:"confirmed_no_external_post",source:"canonical_never_dispatched",output_record_id:expected.airtable_record_id,observed_updated_at:expected.updated_at,big:"never transmitted"}),
  rest:async(path,{body})=>{
   calls.push([path,body]);
   if(path==="rpc/studio_4891_stage_review_narration"){
    receipt={verified:true,state:"held_pending_narration",publishing_authorized:false,
      revision_id:body.p_revision,output_record_id:body.p_record,output_number:body.p_number,profile_id:body.p_profile,content_item_id:body.p_content,
      actor:body.p_actor,expected_updated_at:body.p_expected_updated_at.replace("Z","+00:00"),intent_sha256:Object.fromEntries(Object.entries(body.p_intent).map(([k,v])=>[k,createHash("sha256").update(v,"utf8").digest("hex")])),provider_evidence:body.p_provider_evidence};
    return {accepted:true};
   }
   assert.deepEqual(body,{p_revision:revisionId});return receipt;
  }
 };
 return {args:{...args,ops},ops,calls,setReceipt:fn=>{receipt=fn(receipt)}};
}
test("two bounded RPCs acknowledge hold, never imply correction or queued render",async()=>{
 const f=fixture();const r=await stageReviewNarrationCorrection(f.args);
 assert.equal(r.status,"held_pending_narration");assert.equal(r.creative_corrected,false);
 assert.equal(r.render_queued,false);assert.equal(r.publishing_authorized,false);
 assert.equal(f.calls.length,2);assert.equal(f.calls[0][1].p_provider_evidence.big,undefined);
 assert.equal(f.calls[0][1].p_expected_updated_at,expected.updated_at);
 assert.equal(f.calls[0][1].p_record,expected.airtable_record_id);
 assert.ok(JSON.stringify(f.calls[1][1]).length<100);
});
test("ambiguous provider outcome: zero database RPCs",async()=>{
 const f=fixture();f.ops.resolveProviderOutcome=async()=>({outcome:"unknown"});
 assert.equal((await stageReviewNarrationCorrection(f.args)).reason,"provider_outcome_unresolved");assert.equal(f.calls.length,0);
});
test("microsecond revision mismatch is not rounded to milliseconds",async()=>{
 const f=fixture();const old=f.ops.resolveProviderOutcome;
 f.ops.resolveProviderOutcome=async()=>({...await old(),observed_updated_at:"2026-12-17T23:52:19.525124Z"});
 assert.equal((await stageReviewNarrationCorrection(f.args)).reason,"provider_outcome_unresolved");assert.equal(f.calls.length,0);
});
test("definitive SQL rejection causes no retry or read",async()=>{
 const f=fixture();f.ops.rest=async(path,options)=>{f.calls.push([path,options]);return {accepted:false,reason:"changed_protected_or_provider_evidence"}};
 assert.equal((await stageReviewNarrationCorrection(f.args)).reason,"changed_protected_or_provider_evidence");assert.equal(f.calls.length,1);
});
test("lost acknowledgement recovers same verified receipt without replay",async()=>{
 const f=fixture();const rest=f.ops.rest;f.ops.rest=async(path,options)=>{const r=await rest(path,options);if(path.includes("stage_review"))throw Error("timeout");return r};
 assert.equal((await stageReviewNarrationCorrection(f.args)).status,"held_pending_narration");assert.equal(f.calls.length,2);
});
test("receipt copy or ownership mismatch cannot be acknowledged",async()=>{
 for(const changed of [{profile_id:revisionId},{intent_sha256:{caption:"wrong",hashtags:"wrong",narration:"wrong"}},{verified:false},{publishing_authorized:true}]){
   const f=fixture();const rest=f.ops.rest;f.ops.rest=async(path,options)=>{const r=await rest(path,options);return path.includes("receipt")?{...r,...changed}:r};
   assert.equal((await stageReviewNarrationCorrection(f.args)).reason,"admission_unconfirmed");
 }
});
test("readback timeout does not replay",async()=>{
 const f=fixture();const rest=f.ops.rest;f.ops.rest=async(path,options)=>{const r=await rest(path,options);if(path.includes("receipt"))throw Error("timeout");return r};
 assert.equal((await stageReviewNarrationCorrection(f.args)).reason,"admission_unconfirmed");assert.equal(f.calls.length,2);
});

test("no call is made without a valid exact intent",async()=>{
 const f=fixture();await assert.rejects(stageReviewNarrationCorrection({...f.args,narration:""}),/invalid isolated narration/);assert.equal(f.calls.length,0);
});
