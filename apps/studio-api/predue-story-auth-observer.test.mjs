import {test} from "node:test";
import assert from "node:assert/strict";
import {recordStoryAuthSweep,readStoryAuthSweep} from "./predue-story-auth-observer.mjs";
const ids=["rec5X6C2s3CQy3SsV","recg9YjRRmuFEPzdk"];
const at=Date.parse("2027-01-02T03:30:00Z");
const bucket=()=>{const m=new Map();return{get:async k=>m.has(k)?{etag:"etag",text:async()=>m.get(k)}:null,put:async(k,v)=>{m.set(k,v);return true;}};};
test("scheduled receipt only contains the two explicit cases and sanitized verdict",async()=>{
 const b=bucket();assert.equal(await recordStoryAuthSweep(b,{status:"no_verified_repair",blocked:[{output_record_id:ids[0],reason:"story_schedule_target_missing_recent_index",secret:"token"},{output_record_id:"recXXXXXXXXXXXXXXXX",reason:"unrelated"}]},at),true);
 const r=await readStoryAuthSweep(b);assert.equal(r.cases[0].outcome,"story_schedule_target_missing_recent_index");assert.equal(r.cases[1].outcome,"not_selected");assert.equal(JSON.stringify(r).includes("token"),false);
 assert.equal(await recordStoryAuthSweep(b,{status:"old"},at-1),false);
});
test("successful canonical repair and maintenance busy are distinct observations",async()=>{
 const b=bucket();await recordStoryAuthSweep(b,{status:"busy"},at);
 assert.deepEqual((await readStoryAuthSweep(b)).cases.map(x=>x.outcome),["not_selected","not_selected"]);
 await recordStoryAuthSweep(b,{status:"repaired",repaired:[{output_record_id:ids[1]}]},at+1);
 assert.deepEqual((await readStoryAuthSweep(b)).cases.map(x=>x.outcome),["not_selected","repaired"]);
});
