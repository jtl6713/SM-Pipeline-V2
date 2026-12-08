import test from "node:test";
import assert from "node:assert/strict";
import {factoryRevisionIdentity,readFactoryRevisionReceipt,readFactoryRevisionProgressReceipt,
  loadFactoryRevisionSnapshot,acceptFactoryRevisionAtomic,factoryRevisionParentPatch} from "./factory-revision-atomic.mjs";
const requestId="rec"+"r".repeat(14), contentId="rec"+"c".repeat(14), id="rec"+"o".repeat(14), other="rec"+"p".repeat(14);
const nonce="fpr-"+"a".repeat(32), actor="operator@example.test",note="Make the video 15 seconds.";
const request={id:"11111111-1111-1111-1111-111111111111",airtable_record_id:requestId,promoted_content_item_id:"content-uuid",request_status:"Promoted",publish_status:{}};
const output={id:"22222222-2222-2222-2222-222222222222",airtable_record_id:id,content_item_id:"content-uuid",content_profile_id:"profile-uuid",output_status:"Ready for Review"};
const patch={id,fields:{Review_Status:"Changes Requested",Output_Status:"Changes Requested",Publish_Status:"Not Ready",Render_Status:"Needs Changes",Do_Not_Publish:true,Review_Notes:note}};
const parentFields={Request_Status:"Draft",Production_Notes:"marker",Studio_Production_Job_JSON:JSON.stringify({job_id:nonce}),Active:true,Caption_Mode:"Force exact",Requested_Caption:"caption"};
const identity=await factoryRevisionIdentity(requestId,nonce,actor,note,[id]);
const snapshot={request,outputs:[output]};
const receipt={...identity,output_ids:[id],producer_queued:true,accepted_at:"2026-12-07T20:00:00Z"};
test("canonical snapshot is exact and refuses mixed profile or missing ownership",async()=>{
 const rest=async(_env,path)=>path.startsWith("production_requests?")?[request]:
   path.startsWith("content_items?")?[{id:"content-uuid",airtable_record_id:contentId,content_profile_id:"profile-uuid"}]:[output];
 const result=await loadFactoryRevisionSnapshot({},requestId,rest);
 assert.equal(result.requestRecord.id,requestId);
 assert.equal(result.contentId,contentId);
 assert.equal(result.contentOutputs[0].id,id);
 await assert.rejects(()=>loadFactoryRevisionSnapshot({},requestId,async(e,p)=>p.startsWith("platform_outputs?")?[{...output,content_profile_id:"wrong"}]:rest(e,p)),/identity mismatch/);
});
test("same nonce is bound to request, actor, note and selected outputs",async()=>{
 assert.equal((await readFactoryRevisionReceipt({},identity,async()=>[receipt])).producer_revision_id,nonce);
 for(const override of [{actor:"other"},{feedback_sha256:"b".repeat(64)},{request_record_id:other},{requested_output_ids:[other]}])
   await assert.rejects(()=>readFactoryRevisionReceipt({},identity,async()=>[{...receipt,...override}]),/identity belongs to different/);
});
test("only exact actor-scoped receipt is projected for progress",async()=>{
 const seen=[];
 const projected=await readFactoryRevisionProgressReceipt({},requestId,nonce,actor,async(_e,p)=>{seen.push(p);return [receipt]});
 assert.deepEqual(projected,{id:nonce,producer_queued:true,accepted_at:receipt.accepted_at});
 assert.match(seen[0],/request_record_id=eq\./);assert.match(seen[0],/actor=eq\./);
 assert.equal(await readFactoryRevisionProgressReceipt({},requestId,"old",actor,async()=>{throw Error("must not read")}),null);
});
test("one RPC only; preserves exact target snapshot and metadata directives",async()=>{
 const calls=[];
 const result=await acceptFactoryRevisionAtomic({}, {snapshot,identity,patches:[patch],parentFields},async(_env,p,o)=>{
   calls.push({p,o});return {accepted:true,revision_id:nonce,request_record_id:requestId,output_ids:[id],producer_queued:true};
 });
 assert.equal(result.accepted,true);assert.equal(calls.length,1);
 assert.equal(calls[0].p,"rpc/studio_4324_accept_factory_revision");
 assert.deepEqual(calls[0].o.body.p_expected_request,request);
 assert.deepEqual(calls[0].o.body.p_expected_outputs,[output]);
 assert.equal(calls[0].o.body.p_parent_patch.publish_status_patch.Requested_Caption,"caption");
 assert.throws(()=>factoryRevisionParentPatch({...parentFields,Published_At:"bad"}),/Unsupported/);
});
test("RPC conflict is definitive; network or invalid response is unconfirmed; no fallback",async()=>{
 const args={snapshot,identity,patches:[patch],parentFields};
 let calls=0;
 await assert.rejects(()=>acceptFactoryRevisionAtomic({},args,async()=>{calls++;return {accepted:false,reason:"snapshot changed"}}),err=>err.factoryRevisionRejectedBeforeWrite==="atomic_conflict");
 assert.equal(calls,1);
 await assert.rejects(()=>acceptFactoryRevisionAtomic({},args,async()=>{throw Error("timeout")}),err=>err.message==="timeout"&&!err.factoryRevisionRejectedBeforeWrite);
 await assert.rejects(()=>acceptFactoryRevisionAtomic({},args,async()=>({accepted:true,revision_id:"wrong"})),/acknowledgement unconfirmed/);
 await assert.rejects(()=>acceptFactoryRevisionAtomic({}, {...args,patches:[{...patch,id:other}]},async()=>{throw Error("must not call")}),/exactly selected/);
});
