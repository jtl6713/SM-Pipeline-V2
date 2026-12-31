import test from "node:test";
import assert from "node:assert/strict";
import {validateWriterMap,writerFixturePlan} from "./efficiency-6091-writer-projection-plan.mjs";
test("24 exact canonical table projections, including composite keys, are generated only into fixture schema",()=>{
 const m=validateWriterMap(),s=writerFixturePlan();
 assert.equal(m.length,24);assert.equal(m.reduce((n,x)=>n+x.columns.length,0),222);
 assert.deepEqual(m.find(x=>x.scope==="studio_media_transfer_targets").primaryKey,["transfer_id","production_request_output_id"]);
 assert.ok(m.find(x=>x.scope==="platform_outputs").columns.includes("remotion_props_text"));
 assert.equal((s.match(/CREATE TRIGGER candidate_writer_capture/g)||[]).length,24);
 assert.ok(!s.includes('ON "public"'));assert.ok(s.includes("ROLLBACK;"));
});
