import test from "node:test";
import assert from "node:assert/strict";
import {productionPressureConfig,evaluateProductionPressure,readProductionPressure,ordinaryDraftPressureCandidate,evaluateCommittedPressure} from "./production-intake-pressure.mjs";
const rows=(a,b=0)=>[...Array.from({length:a},()=>({content_profile_id:"p1"})),...Array.from({length:b},()=>({content_profile_id:"p2"}))];
const enforce=productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"enforce"});
test("pressure is configurable and enforces by default",()=>{
  assert.equal(productionPressureConfig().mode,"enforce");
  assert.equal(productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"invalid"}).mode,"enforce");
  assert.equal(evaluateProductionPressure(rows(21),"p1",productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"observe"})).defer,false);
  assert.equal(evaluateProductionPressure(rows(5),"p1",enforce).reason,"profile_production_pressure");
  assert.equal(evaluateProductionPressure(rows(21),"p1",enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(21),"p2",enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(20,20),"p1",enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(20,21),"p1",enforce).reason,"global_production_pressure");
  assert.equal(evaluateProductionPressure(rows(4,10),"p1",enforce).defer,false);
  assert.equal(evaluateProductionPressure(rows(4,11),"p1",enforce).reason,"global_production_pressure");
  assert.equal(evaluateProductionPressure(rows(5,9),"p1",enforce).reason,"profile_production_pressure");
  assert.equal(evaluateProductionPressure(rows(0,0),"p1",enforce).defer,false);
  assert.equal(evaluateProductionPressure(rows(4,10),"p1",enforce).projectedGlobal,20);
  assert.equal(productionPressureConfig({STUDIO_4632_GLOBAL_UNFINISHED_LIMIT:"55"}).globalLimit,55);
});
test("pressure is bounded and reopens when active inventory drains",async()=>{
  const queries=[];let n=21;
  const read=async path=>{queries.push(path);return path.startsWith("content_profiles?")?[{id:"p1"}]:path.startsWith("production_requests?")?[]:rows(n);};
  const env={STUDIO_4632_BACKPRESSURE_MODE:"enforce"};
  assert.equal((await readProductionPressure(env,"recProfile",read)).defer,true);
  assert.match(queries[1],/limit=21/);
  assert.match(queries[1],/do_not_publish=is.false/);
  assert.match(queries[1],/output_caption.is.null/);
  assert.doesNotMatch(queries[1],/render_status\.not\.in/);
  n=4;
  assert.equal((await readProductionPressure(env,"recProfile",read)).defer,false);
});
test("unknown inventory is never an all-clear, off avoids reads",async()=>{
  const bad=async()=>{throw Error("unavailable");};
  assert.equal((await readProductionPressure({STUDIO_4632_BACKPRESSURE_MODE:"enforce"},"recProfile",bad)).defer,true);
  assert.equal((await readProductionPressure({},"recProfile",bad)).defer,true);
  const observed=await readProductionPressure({STUDIO_4632_BACKPRESSURE_MODE:"observe"},"recProfile",bad);
  assert.equal(observed.known,false);assert.equal(observed.defer,false);
  let calls=0;await readProductionPressure({STUDIO_4632_BACKPRESSURE_MODE:"off"},"recProfile",async()=>{calls++;});
  assert.equal(calls,0);
});

test("submitted families consume headroom before physical fanout exists",()=>{
  const pressure=evaluateProductionPressure(rows(0),"p1",enforce);
  const pending=[{id:"a"},{id:"b"},{id:"c"}];
  const result=evaluateCommittedPressure(pressure,pending,enforce);
  assert.equal(result.reason,"committed_production_pressure");
  assert.equal(result.defer,true);
  assert.equal(result.committedBudget,18);
  assert.equal(evaluateCommittedPressure(pressure,pending.slice(0,2),enforce).defer,false);
  assert.equal(evaluateCommittedPressure(pressure,null,enforce).defer,true);
  assert.equal(evaluateCommittedPressure(pressure,[{id:"a"},{id:"a"}],enforce).known,false);
});
test("only untouched scheduled ordinary drafts require new promotion admission",()=>{
  const draft={scheduled:true,status:"Draft",mode:"automatic",source:"idea",notes:"origin=autonomous"};
  assert.equal(ordinaryDraftPressureCandidate(draft),true);
  assert.equal(ordinaryDraftPressureCandidate({...draft,status:"Ready"}),true);
  for(const patch of [{scheduled:false},{status:"Submitted"},{status:"Promoted"},{mode:"manual"},{source:"script_a_short"},{notes:"origin=prepare-to-review"},{promoted:true},{producerStep:"themes"},{ownerAccepted:true}]){
    assert.equal(ordinaryDraftPressureCandidate({...draft,...patch}),false);
  }
});
test("unlinked submitted census uses bounded canonical reads and reopens after drain",async()=>{
  let pending=[{id:"a"},{id:"b"},{id:"c"}],paths=[];
  const read=async path=>{paths.push(path);return path.startsWith("content_profiles?")?[{id:"p1"}]:path.startsWith("production_requests?")?pending:[];};
  assert.equal((await readProductionPressure({},"recProfile",read)).reason,"committed_production_pressure");
  assert.match(paths[2],/request_status=eq.Submitted/);
  assert.match(paths[2],/promoted_content_item_id=is.null/);
  assert.match(paths[2],/limit=4/);
  pending=[];
  assert.equal((await readProductionPressure({},"recProfile",read)).defer,false);
});
