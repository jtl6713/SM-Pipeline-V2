import test from "node:test";
import assert from "node:assert/strict";
import { resolveReadyProductionRequest } from "./ready-production-delivery.mjs";
import { listSupabaseOpenProductionRequestsForIdea, resetSupabaseCircuitForTests } from "./supabase-pipeline-reads.mjs";

const ideaId="rec00000000000001", requestId="rec00000000000002";
const idea={id:ideaId,fields:{Studio_Production_Mode:"automatic",Studio_Production_Source:"idea"}};
const request={id:requestId,fields:{Active:true,Idea_Candidate:[ideaId],Request_Status:"Submitted"}};
class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
const run=(canonical,{candidate=idea,read=async()=>request}={})=>resolveReadyProductionRequest({},candidate,{
  f:(row,key)=>row?.fields?.[key],linkedRecordIds:v=>Array.isArray(v)?v:[],
  listSupabaseOpenProductionRequestsForIdea:canonical,HttpError,automaticEzIdeaKind:()=>false,
  airtableFetch:read,PRODUCTION_REQUEST_TABLE:"requests",
});

test("ordinary automatic admission requires a successful canonical ownership lookup",async()=>{
  for(const lookup of [async()=>null,async()=>{throw Error("unavailable");}]){
    await assert.rejects(run(lookup),e=>e.status===503);
    await assert.rejects(run(lookup,{candidate:{...idea,fields:{...idea.fields,"Production Requests":[requestId]}}}),e=>e.status===503);
  }
});
test("ordinary automatic admission accepts only verified absence",async()=>{
  assert.equal(await run(async()=>[]),null);
  await assert.rejects(run(async()=>[],{candidate:{...idea,fields:{...idea.fields,"Production Requests":[requestId]}}}),e=>e.status===409);
});
test("existing canonical owner is reused; ambiguous or invalid readback is not absence",async()=>{
  assert.equal(await run(async()=>[request]),request);
  await assert.rejects(run(async()=>[request,{id:"rec00000000000003"}]),e=>e.status===409);
  await assert.rejects(run(async()=>[request],{read:async()=>null}),e=>e.status===409);
  await assert.rejects(run(async()=>[request],{read:async()=>({...request,fields:{...request.fields,Idea_Candidate:[]}})}),e=>e.status===409);
});
test("canonical linked identity missing or unavailable is not an empty request list",async()=>{
  const original=globalThis.fetch;
  const env={STUDIO_WRITE_SOURCE:"supabase",STUDIO_PHASE6_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"sb_secret_test"};
  try{
    resetSupabaseCircuitForTests();
    globalThis.fetch=async()=>new Response("[]",{status:200,headers:{"content-type":"application/json"}});
    assert.equal(await listSupabaseOpenProductionRequestsForIdea(env,ideaId),null);
    globalThis.fetch=async()=>{throw Error("network unavailable");};
    assert.equal(await listSupabaseOpenProductionRequestsForIdea(env,ideaId),null);
  }finally{globalThis.fetch=original;resetSupabaseCircuitForTests();}
});
