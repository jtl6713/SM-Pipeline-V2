import test from 'node:test';
import assert from 'node:assert/strict';
import {readReadyProductionReleaseEvidence} from './ready-production-release-readback.mjs';
import {readyProductionJobKey} from './ready-production-queue.mjs';
const baseline=['recnviDYIh1G5o4ba','rec4k3Jevbal4GphK','recDRsvCYnlpGNPZc','recjeoGFgKv5GnUrQ'];
const heartbeat='studio/state/ready-production/v1/last-run.json';
function fixture({failKey=null}={}){
 const keys=[];
 const bucket={async get(key){keys.push(key);if(key===failKey)throw Error('fixture R2 unavailable');
   const data=key===heartbeat?{status:'running'}:key===readyProductionJobKey(baseline[0])?{status:'completed',stage:'awaiting_final_approval',attempts:2}:null;
   return data?{text:async()=>JSON.stringify(data)}:null;
  },async put(){throw Error('must never write')},async list(){throw Error('must never list')}};
 return {bucket,keys};
}
test('exact baseline receipt projection works with zero Supabase access and fixed R2 reads',async()=>{
 const {bucket,keys}=fixture();
 const r=await readReadyProductionReleaseEvidence(bucket,'baseline');
 assert.equal(r.release_group,'baseline');assert.equal(r.source,'worker_r2_binding');
 assert.deepEqual(r.jobs.map(x=>x.idea_id),baseline);
 assert.equal(r.jobs[0].status,'completed');assert.equal(r.jobs[1].found,false);
 assert.deepEqual(keys,[heartbeat,...baseline.map(readyProductionJobKey)]);
});
test('scope is fixed; an arbitrary ID or inherited group causes zero reads',async()=>{
 const {bucket,keys}=fixture();
 for(const input of [undefined,'__proto__','constructor',baseline[0],['baseline'],{group:'baseline'}])
  await assert.rejects(readReadyProductionReleaseEvidence(bucket,input),/scope_invalid/);
 assert.deepEqual(keys,[]);
});
test('missing job is distinct from read failure; failed storage cannot pass release',async()=>{
 for(const failKey of [heartbeat,readyProductionJobKey(baseline[2])]){
  const {bucket}=fixture({failKey});await assert.rejects(readReadyProductionReleaseEvidence(bucket,'baseline'),/evidence_unavailable/);
 }
});
test('all fixed release cohorts retain the existing exact read budgets',async()=>{
 for(const [group,count] of [['multi_profile',5],['ordinary',2],['canaries',6]]){
  const {bucket,keys}=fixture();const r=await readReadyProductionReleaseEvidence(bucket,group);
  assert.equal(r.jobs.length,count);assert.equal(keys.length,count+1);assert.equal(new Set(keys).size,count+1);
 }
});

test('armed cohort readback is exactly nine named jobs plus one heartbeat, with no mutation',async()=>{
 const ids=["recV1GIQuGdS8ou8A", "recJ1YcjutbVYgbrZ", "recqReNgdxyOjEYVH", "reczwi0lTvkBKebjZ", "rectaT5EarJm5Hf26", "rec7Xt7VsMcJA6IGh", "reccGhTShDzQuVDTn", "recpnpaMnBxoDEwaB", "recgEiH7XA1cRj1im"];
 const {bucket,keys}=fixture();
 const r=await readReadyProductionReleaseEvidence(bucket,'armed_cohort');
 assert.equal(r.release_group,'armed_cohort');assert.deepEqual(r.jobs.map(x=>x.idea_id),ids);
 assert.deepEqual(keys,[heartbeat,...ids.map(readyProductionJobKey)]);
 assert.equal(r.handoff_summary.requested,9);
});
