import test from "node:test";import assert from "node:assert/strict";
import {factoryCreativeQaState} from "./factory-creative-qa-2593.mjs";
const run=fields=>factoryCreativeQaState(fields,(r,k)=>r[k]);
test("historical held and pending corrective revisions cannot appear review-ready",()=>{
 for(const fields of [{SM_Creative_QA_Hold_2593:{status:"failed"}},{SM_Creative_QA_Hold:"{\"status\":\"failed\"}"},{Studio_Scoped_Mix_4324:{corrective:true,state:"attached"}}])assert.equal(run({...fields,Do_Not_Publish:false}).creativeQa,true);
 assert.equal(run({Studio_Scoped_Mix_4324:{corrective:true,state:"completed"}}).creativeQa,false);
 assert.equal(run({SM_Creative_QA_Hold:"false"}).creativeQa,false);
 assert.equal(run({SM_2618_Creative_QA_Hold:{publishing_permitted:false},Do_Not_Publish:true}).creativeQa,true);
});
