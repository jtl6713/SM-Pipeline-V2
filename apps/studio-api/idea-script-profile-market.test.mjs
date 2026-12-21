import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readStudioWorkerSource} from "./worker-source-reader.mjs";
const source=readStudioWorkerSource();
function writer(profile) {
  const start=source.indexOf("async function pulseIdeaTimedScriptWriter");
  const end=source.indexOf("function scriptedShortUnassignedMessage",start);
  const calls=[];
  class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
  const globals={HttpError, console,
    f:(r,k)=>r?.fields?.[k],firstLinkedRecordId:v=>Array.isArray(v)?v[0]:v,
    airtableFetch:async (_env,_table,id)=>{calls.push(["profile",id]);return profile;},
    loadOwnerGenerationForProfile:async()=>({}),studioSettingsByName:async()=>({fields:{}}),
    creativeSettingName:()=>"setting",parseCreativeGuidance:()=>({}),
    item4PulsePipelineStage:async (_env,stage,body)=>{calls.push([stage,body.market]);return {response:{ok:false},payload:{}};},
  };
  return {fn:vm.runInNewContext(`(${source.slice(start,end).trim()}\n)`,globals),calls};
}
test("idea script uses the canonical selected profile instead of stale Chicago lookup",async()=>{
  const {fn,calls}=writer({fields:{Market_Name:"Los Angeles"}});
  await fn({}, {fields:{Content_Profile:["recF7UAn0LkMZZrWZ"],Candidate_Title:"Broadway",Market_Name:"Chicago"}}, [], {creativeFirst:true});
  assert.deepEqual(calls,[["profile","recF7UAn0LkMZZrWZ"],["its1","Los Angeles"]]);
});
test("missing selected profile or its market cannot default to Chicago",async()=>{
  const {fn,calls}=writer({fields:{}});
  await assert.rejects(fn({}, {fields:{Candidate_Title:"Broadway"}}, [], {}),/select a content profile/);
  await assert.rejects(fn({}, {fields:{Content_Profile:["recF7UAn0LkMZZrWZ"]}}, [], {}),/profile has no market/);
  assert.deepEqual(calls,[["profile","recF7UAn0LkMZZrWZ"]]);
});
