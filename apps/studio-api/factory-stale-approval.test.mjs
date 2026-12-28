import test from 'node:test';
import assert from 'node:assert/strict';
import {factoryBatchKey,factoryBatchRead,factoryBatchRecoverExactRetirement,factoryBatchNeedsAttention} from './factory-approval-queue.mjs';
import {factoryCurrentApprovalProof,factoryResolvePreviousFailure} from './factory-approval-output-claims.mjs';
import {FACTORY_GROUP_PREFIX} from './factory-approval-groups.mjs';

const profileId='recProfile0000001', id='recOutput00000001', requestId='child_request_001';
const old='group_request_001', owner='group_request_002', created='2026-01-01T00:00:00Z';
const row={airtable_record_id:id,output_number:11832,content_profile_id:'uuid',
  profile:{airtable_record_id:profileId},content:{content_profile_id:'uuid'},
  review_status:'Approved',output_status:'Approved for Publishing',publish_status:'Ready to Schedule',
  auto_publish_enabled:true,do_not_publish:false,scheduled_post_date:'2027-01-20T18:00:00Z',
  approval:{request_id:owner,authority:'supabase',output_record_id:id,profile_record_id:profileId,
    output_number:11832,approved_at:'2026-01-02T00:00:00Z',scheduled:true,scheduled_for:'2027-01-20T18:00:00Z'}};
function fixture(){
  const store=new Map();
  const bucket={list:async()=>({objects:[]}),get:async k=>store.has(k)?{etag:'v1',text:async()=>store.get(k)}:null,
    put:async(k,v)=>{store.set(k,v);return {etag:'v1'}}};
  store.set(FACTORY_GROUP_PREFIX+'/'+old+'.json',JSON.stringify({request_id:old,children:[
    {profile_id:profileId,request_id:requestId,records:[{id,output_id:11832}]}]}));
  store.set(factoryBatchKey(profileId,requestId),JSON.stringify({profile_id:profileId,request_id:requestId,
    group_request_id:old,status:'failed',created_at:created,items:[{id,output_id:11832,status:'failed',error:'ownership transferred'}]}));
  return bucket;
}
test('verified replacement resolves only old bookkeeping, with no repeated reads',async()=>{
  const b=fixture();let reads=0;
  const run=previous=>factoryResolvePreviousFailure(b,profileId,previous,owner,id,async()=>{reads++;return [row]});
  assert.equal(await run(null),false);assert.equal(reads,0);
  assert.equal(await run(old),true);
  const job=await factoryBatchRead(b,profileId,requestId);
  assert.equal(job.items[0].previous_failure_error,'ownership transferred');
  assert.equal(job.items[0].status,'already_satisfied');
  assert.equal(factoryBatchNeedsAttention(job),false);
  assert.equal(await run(old),false);assert.equal(reads,1);
});
test('unverified, stale, held and mismatched receipts cannot hide failures',()=>{
  for(const patch of [{approval:null},{do_not_publish:true},{scheduled_post_date:null},
    {profile:null},{review_status:null},{approval:{...row.approval,request_id:old}},
    {approval:{...row.approval,approved_at:'2025-01-01'}},{output_number:11831}])
    assert.equal(factoryCurrentApprovalProof({...row,...patch},profileId,id,11832,created,owner),false);
});
test('terminal sweep repairs pre-deploy failures using the existing single read',async()=>{
  const b=fixture();let reads=0;
  const result=await factoryBatchRecoverExactRetirement(b,{profileId,requestId,recordId:id,outputId:11832,
    owner:'test',loadCanonical:async()=>{reads++;return [row]},
    verifyApproval:(value,job)=>factoryCurrentApprovalProof(value,profileId,id,11832,job.created_at)});
  assert.equal(result,'already_authoritative_success');assert.equal(reads,1);
  assert.equal(factoryBatchNeedsAttention(await factoryBatchRead(b,profileId,requestId)),false);
});
