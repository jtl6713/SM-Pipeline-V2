import test from "node:test";
import assert from "node:assert/strict";
import {productionPressureConfig,evaluateProductionPressure,readProductionPressure} from "./production-intake-pressure.mjs";
const rows=(a,b=0)=>[...Array.from({length:a},()=>({content_profile_id:"p1"})),...Array.from({length:b},()=>({content_profile_id:"p2"}))];
const enforce=productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"enforce"});
test("pressure is configurable and enforces by default",()=>{
  assert.equal(productionPressureConfig().mode,"enforce");
  assert.equal(productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"invalid"}).mode,"enforce");
  assert.equal(evaluateProductionPressure(rows(21),"p1",productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"observe"})).defer,false);
  assert.equal(evaluateProductionPressure(rows(21),"p1",enforce).reason,"profile_production_pressure");
  assert.equal(evaluateProductionPressure(rows(21),"p1",enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(21),"p2",enforce).defer,false);
  assert.equal(evaluateProductionPressure(rows(20,20),"p1",enforce).defer,false);
  assert.equal(evaluateProductionPressure(rows(20,21),"p1",enforce).reason,"global_production_pressure");
  assert.equal(evaluateProductionPressure(rows(10,10),"p1",enforce).defer,false);
  assert.equal(productionPressureConfig({STUDIO_4632_GLOBAL_UNFINISHED_LIMIT:"55"}).globalLimit,55);
});
test("pressure is bounded and reopens when active inventory drains",async()=>{
  const queries=[];let n=41;
  const read=async path=>{queries.push(path);return path.startsWith("content_profiles?")?[{id:"p1"}]:rows(n);};
  const env={STUDIO_4632_BACKPRESSURE_MODE:"enforce"};
  assert.equal((await readProductionPressure(env,"recProfile",read)).defer,true);
  assert.match(queries[1],/limit=41/);
  assert.match(queries[1],/do_not_publish=is.false/);
  assert.match(queries[1],/output_caption.is.null/);
  n=10;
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
