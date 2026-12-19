import test from "node:test";
import assert from "node:assert/strict";
import { listSupabaseEscalatedRecoveryCandidateHints, readSupabaseContentProfile, listSupabaseOpenProductionRequestIdsForIdea, resetSupabaseCircuitForTests } from "./supabase-pipeline-reads.mjs";
const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test",STUDIO_WRITE_SOURCE:"supabase",STUDIO_PHASE6_WRITE_SOURCE:"supabase"};
const id="rec12345678901234", uuid="11111111-1111-4111-8111-111111111111";
function fixture(t,respond){
  resetSupabaseCircuitForTests();
  const prior=globalThis.fetch,calls=[];
  t.after(()=>{globalThis.fetch=prior;resetSupabaseCircuitForTests();});
  globalThis.fetch=async(raw,init={})=>{
    const url=new URL(raw);calls.push({url,method:init.method||"GET"});
    return Response.json(respond(url));
  };
  return calls;
}
test("quality escalated discovery reads only scalar hints, preserves predicates/limit/order, and makes one GET",async t=>{
  const calls=fixture(t,()=>[{airtable_record_id:id,request_status:"Submitted",production_notes:"origin=autonomous",job_step:"escalated",job_error:"No Platform Outputs found for this Production Request",test_run_id:null}]);
  const rows=await listSupabaseEscalatedRecoveryCandidateHints(env);
  assert.equal(calls.length,1);
  const {url,method}=calls[0];
  assert.equal(method,"GET");
  assert.equal(url.pathname,"/rest/v1/production_requests");
  assert.equal(url.searchParams.get("or"),"(publish_status->>Test_Run_ID.is.null,publish_status->>Test_Run_ID.eq.)");
  assert.equal(url.searchParams.get("request_status"),"neq.Cancelled");
  assert.equal(url.searchParams.get("production_job->>step"),"eq.escalated");
  assert.equal(url.searchParams.get("order"),"updated_at.desc.nullslast");
  assert.equal(url.searchParams.get("limit"),"100");
  assert.equal(url.searchParams.get("select"),"airtable_record_id,request_status,production_notes,job_step:production_job->>step,job_error:production_job->>error,test_run_id:publish_status->>Test_Run_ID");
  assert.deepEqual(rows,[{id,fields:{Request_Status:"Submitted",Production_Notes:"origin=autonomous",Studio_Production_Job_JSON:JSON.stringify({step:"escalated",error:"No Platform Outputs found for this Production Request"}),Test_Run_ID:null}}]);
});
test("quality discovery never counts malformed scope as empty success",async t=>{
  fixture(t,()=>[{airtable_record_id:id,request_status:"Submitted",job_step:"done",test_run_id:null}]);
  await assert.rejects(()=>listSupabaseEscalatedRecoveryCandidateHints(env),/scope mismatch/);
});
test("Ideas profile discovery validates both identities in a single exact GET",async t=>{
  const calls=fixture(t,()=>[{id:uuid,airtable_record_id:id,active:true,platform_setup:{Default_Platforms:["Instagram"]}}]);
  const profile=await readSupabaseContentProfile(env,id,{expectedUuid:uuid});
  assert.equal(profile.id,id);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url.searchParams.get("id"),"eq."+uuid);
  assert.equal(calls[0].url.searchParams.get("airtable_record_id"),"eq."+id);
  assert.equal(calls[0].url.searchParams.get("limit"),"1");
  assert.equal(await readSupabaseContentProfile(env,id,{expectedUuid:"not-a-uuid"}),null);
  assert.equal(calls.length,1);
});
test("Ideas mismatch is withheld even if the remote response ignores the filter",async t=>{
  const calls=fixture(t,()=>[{id:"22222222-2222-4222-8222-222222222222",airtable_record_id:id,active:true}]);
  assert.equal(await readSupabaseContentProfile(env,id,{expectedUuid:uuid}),null);
  assert.equal(calls.length,1);
});
test("Ideas ownership discovery returns only IDs, not request documents",async t=>{
  const calls=fixture(t,u=>u.pathname.endsWith("/idea_candidates")?[{id:uuid,airtable_record_id:id}]:[{airtable_record_id:id}]);
  assert.deepEqual(await listSupabaseOpenProductionRequestIdsForIdea(env,id),[id]);
  assert.equal(calls.length,2);
  assert.equal(calls[1].url.searchParams.get("select"),"airtable_record_id");
  assert.equal(calls[1].url.searchParams.get("idea_candidate_id"),"eq."+uuid);
  assert.equal(calls[1].url.searchParams.get("request_status"),"in.(Draft,Ready,Submitted,Promoted)");
});
