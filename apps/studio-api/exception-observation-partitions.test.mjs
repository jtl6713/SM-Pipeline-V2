import { FROZEN_OBSERVATION_MAX_ROWS } from "./exception-observation-limits.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {FROZEN_CENSUS_PARTITION_ROWS as SIZE,FROZEN_CENSUS_CLASSIFICATION_VERSION as VERSION,FROZEN_OBSERVATION_SCHEMA_VERSION as SCHEMA,mergeFrozenCensusPartitions,buildFrozenCensusPartition,buildFrozenQaPartition,mergeFrozenQaPartitions} from "./exception-observation-partitions.mjs";
const at=Date.parse("2026-11-29T19:00:00Z"), observedAt=new Date(at).toISOString(), observationId="fixture-observation",rowCount=SIZE+4;
const id=n=>"rec"+String(n).padStart(14,"0");
const profiles=Array.from({length:4},(_,i)=>id(9000+i));
const counters=n=>({outputs:n,approved_past_due:0,approved_missing_date:0,failed:0,manual_action_required:0,held_deferred:0});
const home_snapshot={complete:true,schemaVersion:6,generation:"fixture",at,observation_id:observationId,rows:profiles.map(id=>({id,...counters(0),exception_ids:{approved_past_due:[],approved_missing_date:[],failed:[]}}))};
function part(start, count=rowCount){
 const coverage=Array.from({length:Math.min(SIZE,count-start)},(_,i)=>({ordinal:start+i+1,record_id:id(start+i+1),profile_id:profiles[(start+i)%4],updated_at:observedAt}));
 const by_profile={};
 for(const row of coverage){by_profile[row.profile_id]??=counters(0);by_profile[row.profile_id].outputs++;}
 return {status:"complete_partition",observation_id:observationId,schema_version:SCHEMA,classification_version:VERSION,scan_completed_at:observedAt,partition_start:start,observation_row_count:count,source:"supabase",read_only:true,coverage,source_row_count:coverage.length,retired_source_rows:[],retired_source_count:0,totals:counters(coverage.length),by_profile,by_platform:{YouTube:counters(coverage.length)},exception_items:[],exception_items_count:0,exception_items_truncated:false,overdue_provider_evidence_cases:[],overdue_provider_evidence_count:0,overdue_provider_evidence_cases_truncated:false,overdue_recovery_lanes:{},overdue_provider_evidence_lanes:{},unverified_remote_ids:0,home_snapshot};
}
const opts={observationId,observedAt,rowCount};
test("complete disjoint frozen partitions prove four-profile coverage",()=>{
 const c=mergeFrozenCensusPartitions([part(0),part(SIZE)],opts);
 assert.equal(c.source_row_count,rowCount);
 assert.equal(c.totals.outputs,rowCount);
 assert.equal(c.home_snapshot_comparison.status,"counts_match_stable_generation");
});
test("missing or duplicate source partition cannot prove completeness",()=>{
 assert.throws(()=>mergeFrozenCensusPartitions([part(0)],opts),/coverage incomplete/);
 assert.throws(()=>mergeFrozenCensusPartitions([part(0),part(0)],opts),/conflicting partition/);
});
test("same count with duplicate record ID fails",()=>{
 const a=part(0),b=part(SIZE);b.coverage[0].record_id=a.coverage[0].record_id;
 assert.throws(()=>mergeFrozenCensusPartitions([a,b],opts),/duplicate source revision/);
});
test("wrong profile and missing revision evidence fail",()=>{
 const a=part(0),b=part(SIZE);b.coverage[0].profile_id=profiles[1];
 assert.throws(()=>mergeFrozenCensusPartitions([a,b],opts),/profile identity coverage/);
 b.coverage[0].updated_at=null;
 assert.throws(()=>mergeFrozenCensusPartitions([a,b],opts),/source revision/);
});
test("mixed observation and classification version fail",()=>{
 const a=part(0),b=part(SIZE);
 for(const patch of [{observation_id:"different"},{classification_version:"different"},{schema_version:"different"},{scan_completed_at:new Date(at+1000).toISOString()}])
   assert.throws(()=>mergeFrozenCensusPartitions([a,{...b,...patch}],opts),/conflicting partition/);
});
test("a genuine Home difference is not treated as parity",()=>{
 const a=part(0),b=part(SIZE),h=structuredClone(home_snapshot);h.rows[0].approved_past_due=1;h.rows[0].exception_ids.approved_past_due=[id(1)];
 const c=mergeFrozenCensusPartitions([{...a,home_snapshot:h},{...b,home_snapshot:h}],opts);
 assert.equal(c.home_snapshot_comparison.status,"mismatch");
});

test("inconsistent aggregate counters cannot yield a complete census",()=>{
 const a=part(0),b=part(SIZE);
 a.by_platform.YouTube.outputs--;
 assert.throws(()=>mergeFrozenCensusPartitions([a,b],opts),/grouped total mismatch/);
});
test("equal global counts do not conceal missing category IDs",()=>{
 const a=part(0),b=part(SIZE),profile=a.coverage[0].profile_id;
 a.totals.approved_past_due=1;
 a.by_profile[profile].approved_past_due=1;
 a.by_platform.YouTube.approved_past_due=1;
 assert.throws(()=>mergeFrozenCensusPartitions([a,b],opts),/case count mismatch/);
});
test("a case cannot claim another profile even with valid source ID",()=>{
 const a=part(0),b=part(SIZE);
 a.exception_items=[{record_id:a.coverage[0].record_id,profile_id:profiles[1],categories:["approved_past_due"]}];
 a.exception_items_count=1;
 assert.throws(()=>mergeFrozenCensusPartitions([a,b],opts),/case profile identity mismatch/);
});
test("remote identity evidence cannot silently disappear",()=>{
 const a=part(0),b=part(SIZE);
 a.unverified_remote_ids=1;
 assert.throws(()=>mergeFrozenCensusPartitions([a,b],opts),/remote evidence count mismatch/);
});
test("valid overdue case preserves exact ID and profile across partitions",()=>{
 const a=part(0),b=part(SIZE),{record_id,profile_id}=a.coverage[0];
 a.totals.approved_past_due=1;
 a.by_profile[profile_id].approved_past_due=1;
 a.by_platform.YouTube.approved_past_due=1;
 a.exception_items=[{record_id,profile_id,categories:["approved_past_due"]}];
 a.exception_items_count=1;
 const c=mergeFrozenCensusPartitions([a,b],opts);
 assert.equal(c.totals.approved_past_due,1);
 assert.deepEqual(c.exception_items,a.exception_items);
 assert.equal(c.home_snapshot_comparison.status,"mismatch");
});

const observation={id:observationId,observed_at:observedAt,row_count:rowCount,home_snapshot};
const mapOutput=row=>({id:row.id,platform:"YouTube",studio_state:"Published",output_status:"Published",published_at:observedAt});
function fakePage({offset,limit}){
 const coverage=Array.from({length:limit},(_,i)=>({ordinal:offset+i+1,record_id:id(offset+i+1),profile_id:profiles[(offset+i)%4],updated_at:observedAt}));
 return {coverage,records:coverage.map(x=>({id:x.record_id,fields:{Content_Profile:[x.profile_id],Platform:"YouTube",Output_Status:"Published",Published_At:observedAt}})),offset:offset+limit<rowCount?String(offset+limit):null};
}
test("partition producer never requests more than 100 records or crosses its interval",async()=>{
 const calls=[];
 const pageOutputs=async opts=>{calls.push(opts);return fakePage(opts);};
 const a=await buildFrozenCensusPartition({observation,partitionStart:0,pageOutputs,mapOutput});
 assert.equal(a.coverage.length,SIZE);
 assert.deepEqual(calls.map(x=>x.offset),[0,100,200,300,400]);
 assert.ok(calls.every(x=>x.limit<=100&&x.scope==="all"));
 const b=await buildFrozenCensusPartition({observation,partitionStart:SIZE,pageOutputs,mapOutput});
 assert.equal(b.coverage.length,4);
 assert.equal(mergeFrozenCensusPartitions([a,b],opts).source_row_count,rowCount);
});
test("partition producer fails closed on a truncated page, bad cursor or wrong profile",async()=>{
 for(const mutate of [
  p=>p.coverage.pop(),
  p=>{p.offset="999";},
  p=>{p.records[0].fields.Content_Profile=[profiles[1]];},
  p=>{p.coverage[0].updated_at=null;},
 ]){
  await assert.rejects(buildFrozenCensusPartition({observation,partitionStart:0,mapOutput,pageOutputs:async opts=>{const p=fakePage(opts);mutate(p);return p;}}),/Frozen census partition/);
 }
});
test("partition producer does not substitute live rows on database timeout",async()=>{
 await assert.rejects(buildFrozenCensusPartition({observation,partitionStart:0,mapOutput,pageOutputs:async()=>{throw new Error("database timeout");}}),/database timeout/);
});

test("independent QA partition scan matches exact source revision coverage",async()=>{
 const pageOutputs=async opts=>fakePage(opts);
 const a=await buildFrozenCensusPartition({observation,partitionStart:0,pageOutputs,mapOutput});
 const b=await buildFrozenCensusPartition({observation,partitionStart:SIZE,pageOutputs,mapOutput});
 const c=mergeFrozenCensusPartitions([a,b],opts);
 const qaA=await buildFrozenQaPartition({observation,partitionStart:0,pageOutputs,mapOutput});
 const qaB=await buildFrozenQaPartition({observation,partitionStart:SIZE,pageOutputs,mapOutput});
 const q=mergeFrozenQaPartitions([a,b],[qaA,qaB],opts);
 assert.equal(q.metrics.failed.observed,0);
 assert.equal(q.metrics.approved_past_due.observed,0);
 assert.equal(q.observation_id,c.observation_id);
 assert.throws(()=>mergeFrozenQaPartitions([a,b],[qaA],opts),/incomplete independent QA partition set/);
 const altered=structuredClone(qaB);
 altered.coverage[0].updated_at=new Date(at+1000).toISOString();
 assert.throws(()=>mergeFrozenQaPartitions([a,b],[qaA,altered],opts),/independent QA source coverage mismatch/);
 altered.coverage[0].updated_at=qaB.coverage[0].updated_at;
 altered.coverage[0].profile_id=profiles[1];
 assert.throws(()=>mergeFrozenQaPartitions([a,b],[qaA,altered],opts),/independent QA source coverage mismatch/);
});
test("QA classifications are independently derived and preserve mismatch IDs",async()=>{
 const pageOutputs=async opts=>fakePage(opts);
 const a=await buildFrozenCensusPartition({observation,partitionStart:0,pageOutputs,mapOutput});
 const b=await buildFrozenCensusPartition({observation,partitionStart:SIZE,pageOutputs,mapOutput});
 const c=mergeFrozenCensusPartitions([a,b],opts);
 const qaMap=row=>row.id===id(1)?{id:row.id,platform:"YouTube",output_status:"Failed",studio_state:"Failed"}:mapOutput(row);
 const qaA=await buildFrozenQaPartition({observation,partitionStart:0,pageOutputs,mapOutput:qaMap});
 const qaB=await buildFrozenQaPartition({observation,partitionStart:SIZE,pageOutputs,mapOutput:qaMap});
 const q=mergeFrozenQaPartitions([a,b],[qaA,qaB],opts);
 assert.equal(q.metrics.failed.observed,1);
 assert.equal(q.items[0].record_id,id(1));
 assert.equal(c.totals.failed,0);
});
test("four arbitrary profile IDs cannot substitute for exact Home membership",()=>{
 const a=part(0),b=part(SIZE),h=structuredClone(home_snapshot);
 h.rows[0].id=id(9999);
 assert.throws(()=>mergeFrozenCensusPartitions([{...a,home_snapshot:h},{...b,home_snapshot:h}],opts),/Home profile membership mismatch/);
});

test("independent QA classification verifies complete exact source revision coverage",async()=>{
 const pageOutputs=async opts=>fakePage(opts);
 const sourceParts=await Promise.all([0,SIZE].map(partitionStart=>buildFrozenCensusPartition({observation,partitionStart,mapOutput,pageOutputs})));
 const qaParts=await Promise.all([0,SIZE].map(partitionStart=>buildFrozenQaPartition({observation,partitionStart,mapOutput,pageOutputs})));
 const q=mergeFrozenQaPartitions(sourceParts,qaParts,opts);
 assert.equal(q.source_row_count,rowCount);
 assert.equal(q.metrics.approved_past_due.observed,0);
 assert.equal(q.metrics.failed.observed,0);
 for(const patch of [{record_id:id(998)},{updated_at:new Date(at+1000).toISOString()},{profile_id:profiles[2]},{ordinal:2}]){
   const altered=structuredClone(qaParts);Object.assign(altered[0].coverage[0],patch);
   assert.throws(()=>mergeFrozenQaPartitions(sourceParts,altered,opts),/coverage mismatch/);
 }
 assert.throws(()=>mergeFrozenQaPartitions(sourceParts,qaParts.slice(0,1),opts),/partition set/);
});
test("independent QA failure cannot become an empty successful scan",async()=>{
 await assert.rejects(buildFrozenQaPartition({observation,partitionStart:0,mapOutput,pageOutputs:async()=>{throw new Error("QA database timeout");}}),/QA database timeout/);
});
test("independent QA classification returns the exact overdue ID at the frozen threshold",async()=>{
 const mapper=row=>row.id===id(1)?{id:row.id,platform:"YouTube",studio_state:"Scheduled",review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Schedule",scheduled_post_date:observedAt,auto_publish_enabled:true}:mapOutput(row);
 const pageOutputs=async opts=>fakePage(opts);
 const p=await buildFrozenQaPartition({observation,partitionStart:0,mapOutput:mapper,pageOutputs});
 assert.deepEqual(p.items,[{record_id:id(1),profile_id:profiles[0],output_id:null,platform:"YouTube",categories:["approved_past_due"],actions_enabled:false}]);
});

test("complete unique source coverage beyond former 12000 ceiling",()=>{
 const count=13108;
 const options={...opts,rowCount:count};
 const parts=[];
 for(let start=0;start<count;start+=SIZE)parts.push(part(start,count));
 const c=mergeFrozenCensusPartitions(parts,options);
 assert.equal(c.source_row_count,count);
 assert.equal(c.coverage.at(-1).ordinal,count);
 assert.equal(c.totals.outputs,count);
 assert.throws(()=>mergeFrozenCensusPartitions(parts.slice(0,-1),options),/coverage incomplete/);
 assert.throws(()=>mergeFrozenCensusPartitions(parts,{...options,rowCount:FROZEN_OBSERVATION_MAX_ROWS+1}),/invalid observation manifest/);
});
