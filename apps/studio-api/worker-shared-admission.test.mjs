import {pendingVariantAdmissionEnabled} from "./canonical-admission-batch.mjs";
import {summarizeSelectedHandoffTurn} from "./idea-production-handoff-sla.mjs";
import {recordReadyCapacityRetryHint} from "./ready-production-queue.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runnerWorkerLease, startRunnerWorkerLeaseHeartbeat, withIdeaDraftAdmissionLease } from "./worker-shared-admission.mjs";

const idea = "recAAAAAAAAAAAAAA";
const token = "9c495032-b392-4ac1-a098-03289c530e88";
const env = { PIPELINE_RUNNER_URL: "https://runner.example.test", PIPELINE_RUNNER_SHARED_SECRET: "unit-test-secret" };
const response = (status, json) => ({ ok: status >= 200 && status < 300, status, json: async () => json });

test("fail closed if runner endpoint, secret or idea identity is absent", async () => {
  let called = false;
  const transport = async () => { called = true; return response(200, { ok: true, admitted: true }); };
  assert.equal((await runnerWorkerLease({}, "claim", idea, token, { transport })).admitted, false);
  assert.equal((await runnerWorkerLease(env, "claim", "invalid", token, { transport })).admitted, false);
  assert.equal((await runnerWorkerLease(env, "claim", idea, "wrong", { transport })).admitted, false);
  assert.equal(called, false);
});

test("remote claim requires exact server admission, retains idempotent owner payload", async () => {
  let count = 0;
  const result = await runnerWorkerLease(env, "claim", idea, token, {
    transport: async (url, options) => {
      count++;
      assert.equal(url, "https://runner.example.test/internal/workload/worker-lease");
      assert.equal(options.method, "POST");
      assert.equal(options.redirect, "manual");
      assert.equal(options.headers["X-Pipeline-Secret"], "unit-test-secret");
      assert.deepEqual(JSON.parse(options.body), { action: "claim", idea_id: idea, token });
      return response(200, { ok: true, admitted: true });
    },
  });
  assert.deepEqual(result, { admitted: true });
  assert.equal(count, 1);
});

test("429, 5xx, invalid receipt and network errors never admit heavy work", async () => {
  const failures = [
    async () => response(429, { ok: true, admitted: false }),
    async () => response(503, { ok: false, error: "unavailable" }),
    async () => response(200, { ok: true }),
    async () => { throw Error("connection lost"); },
  ];
  for (const transport of failures) {
    const lease = await runnerWorkerLease(env, "claim", idea, token, { transport });
    assert.equal(lease.admitted, false);
  }
});

test("runner lease heartbeat renews only same owner and detects lost ownership", async () => {
  let renewals = 0;
  const healthy = startRunnerWorkerLeaseHeartbeat(env, idea, token, {
    heartbeatMs: 10,
    transport: async (_url, options) => {
      assert.equal(JSON.parse(options.body).token, token);
      renewals++;
      return response(200, { ok: true, admitted: true });
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 45));
  healthy.assertOwned();
  await healthy.stop();
  assert.ok(renewals >= 1);
  const lost = startRunnerWorkerLeaseHeartbeat(env, idea, token, {
    heartbeatMs: 10,
    transport: async () => response(429, { ok: true, admitted: false }),
  });
  await new Promise((resolve) => setTimeout(resolve, 35));
  assert.throws(() => lost.assertOwned(), /shared_workload_lease_lost/);
  await lost.stop();
});

test("Worker claims shared broker BEFORE durable R2 job; releases token in finally", () => {
  const source = readFileSync(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  const start = source.indexOf('stage = "claim";');
  const stop = source.indexOf("const outcome =", start);
  const block = source.slice(start, stop);
  assert.ok(start > 0 && stop > start);
  assert.ok(block.indexOf('runnerWorkerLease(env, "claim"') < block.indexOf("readyProductionClaim(env.STUDIO_MEDIA"));
  assert.match(block, /if \(!admission\.admitted\) \{/);
  assert.match(block, /await runnerWorkerLease\(env, "release", lease\.job\.idea_id, owner\)/);
  assert.match(block, /startRunnerWorkerLeaseHeartbeat\(/);
});


test("broker diagnostics distinguish explicit capacity refusal from unsafe or uncertain results",async()=>{
  for(const [status,body,reason] of [
    [429,{ok:true,admitted:false},"capacity_or_circuit"],
    [429,{},"broker_unavailable"],
    [302,{},"broker_redirect_rejected"],
    [401,{},"broker_auth_denied"],
    [403,{},"broker_auth_denied"],
    [422,{},"broker_request_rejected"],
    [503,{},"broker_http_unavailable"],
    [200,{ok:true},"broker_receipt_invalid"]
  ]){
    const out=await runnerWorkerLease(env,"claim",idea,token,{transport:async(_url,opts)=>{
      assert.equal(opts.redirect,"manual");
      return response(status,body);
    }});
    assert.deepEqual(out,{admitted:false,reason,http_status:status});
  }
  const timeout=await runnerWorkerLease(env,"claim",idea,token,{transport:async()=>{const e=new Error("private");e.name="TimeoutError";throw e;}});
  assert.deepEqual(timeout,{admitted:false,reason:"broker_timeout"});
});


test("only explicit selected-photo claim carries recovery checkpoint receipt",async()=>{
 for(const action of ["claim_selected_vo","confirm_selected_vo"]){
  const result=await runnerWorkerLease(env,action,idea,token,{transport:async(_url,opts)=>{
   assert.equal(JSON.parse(opts.body).action,action);
   return response(200,{ok:true,admitted:true,recovery_probe:action==="claim_selected_vo"});
  }});
  assert.deepEqual(result,action==="claim_selected_vo"?{admitted:true,recovery_probe:true}:{admitted:true});
 }
});


test("native automatic draft borrows the dispatcher owner without a second claim or early release", async () => {
  const job = {idea_id:idea, owner:token, status:"running", lease_expires_ms:2000};
  const calls=[];
  let saved=0;
  const broker=async (_env,action,id,owner)=>{
    calls.push(action);
    assert.equal(id,idea);assert.equal(owner,token);
    // A second claim of the already occupied key would be denied.
    return {admitted:action==="renew"};
  };
  const result=await withIdeaDraftAdmissionLease(env,idea,{
    existingClaim:{owner:token,job},readClaim:async()=>job,broker,now:()=>1000,
    uuid:()=>{throw Error("must not mint second token")},
    work:async assertOwned=>{await assertOwned();saved++;return "request";},
  });
  assert.equal(result,"request");assert.equal(saved,1);
  assert.deepEqual(calls,["renew","renew"]);
});

test("borrowed native draft fails closed on wrong, expired, changed or lost owner",async()=>{
  const job={idea_id:idea,owner:token,status:"running",lease_expires_ms:2000};
  for(const fixture of [
    {existingClaim:{owner:token,job:{...job,idea_id:"recBBBBBBBBBBBBBB"}}},
    {existingClaim:{owner:token,job:{...job,lease_expires_ms:999}}},
    {readClaim:async()=>({...job,status:"completed"})},
    {readClaim:async()=>({...job,owner:"00000000-0000-4000-8000-000000000000"})},
    {broker:async()=>({admitted:false})},
  ]){
    let saved=0;
    await assert.rejects(withIdeaDraftAdmissionLease(env,idea,{
      existingClaim:{owner:token,job},readClaim:async()=>job,
      broker:async()=>({admitted:true}),now:()=>1000,
      work:async assertOwned=>{await assertOwned();saved++;},...fixture,
    }));
    assert.equal(saved,0);
  }
});

test("lease loss between validation and save stops borrowed native draft without releasing caller",async()=>{
  const job={idea_id:idea,owner:token,status:"running",lease_expires_ms:2000};
  let reads=0,saved=0;
  const actions=[];
  await assert.rejects(withIdeaDraftAdmissionLease(env,idea,{
    existingClaim:{owner:token,job},now:()=>1000,
    readClaim:async()=>++reads===1?job:{...job,owner:null},
    broker:async(_env,action)=>{actions.push(action);return {admitted:true}},
    work:async assertOwned=>{await assertOwned();saved++;},
  }),/claim lost/);
  assert.equal(saved,0);assert.deepEqual(actions,["renew"]);
});

test("standalone direct draft still claims, renews and releases its own token",async()=>{
  const actions=[];
  const options={uuid:()=>token,
    broker:async(_env,action,id,owner)=>{assert.equal(id,idea);assert.equal(owner,token);actions.push(action);return {admitted:true}},
    work:async assertOwned=>{await assertOwned();return "request"},
  };
  assert.equal(await withIdeaDraftAdmissionLease(env,idea,options),"request");
  assert.deepEqual(actions,["claim","renew","release"]);
  actions.length=0;
  await assert.rejects(withIdeaDraftAdmissionLease(env,idea,{...options,work:async()=>{throw Error("read failed")}}),/read failed/);
  assert.deepEqual(actions,["claim","release"]);
});

test("native dispatcher wires its existing R2 claim into the guarded draft path",()=>{
  const dispatcher=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const draft=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  assert.match(dispatcher,/expectedAutomaticSelection:selectedAdmission,existingReadyClaim:lease/);
  assert.match(draft,/existingClaim: existingReadyClaim/);
  const start=draft.indexOf("export async function createDraftForIdea(");
  const end=draft.indexOf("/*__STUDIO_WORKER_END:createDraftForIdea__*/",start);
  const block=draft.slice(start,end);
  assert.ok(block.includes("listSupabaseOpenProductionRequestIdsForIdea"));
  assert.ok(block.indexOf("await assertOwned();")<block.lastIndexOf("return await save();"));
});

test("only allowlisted ordinary 429 claim denials refine the journal reason",async()=>{
  for(const [action,status,detail,expected] of [
    ["claim",429,"lease_conflict","lease_conflict"],
    ["claim",429,"fanout_turn_reserved","fanout_turn_reserved"],
    ["claim",429,"private text",undefined],
    ["claim",429,"fanout_turn_created",undefined],
    ["claim_autonomous_library_fanout",429,"fanout_turn_created","fanout_turn_created"],
    ["claim_autonomous_library_fanout",429,"database_circuit","database_circuit"],
    ["claim_autonomous_library_fanout",429,"private text",undefined],
    ["claim_autonomous_library_fanout",503,"fanout_turn_created",undefined],
    ["claim",503,"lease_conflict",undefined],
    ["renew",429,"worker_capacity",undefined],
  ]){
    const out=await runnerWorkerLease(env,action,idea,token,{transport:async()=>response(status,{ok:true,admitted:false,denial_reason:detail})});
    assert.equal(out.admitted,false);
    assert.equal(out.denial_reason,expected);
    if(status===429)assert.equal(out.reason,"capacity_or_circuit");
  }
});

test("#4874 a single Worker slot serves two selected jobs sequentially with independent fences",async()=>{
  const src=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const start=src.indexOf('stage = "claim";',src.indexOf("async function studioReadyProductionCronResume"));
  const block=src.slice(start,src.indexOf("const outcome =",start));
  async function run({jobs=["a","b"],initialResult=null,slow=false,fail=false,release=true,globalRelease=true,deny=false,exactWake=null,returnedSnapshot=null,metadataEnabled=true}={}){
    const events=[];
    let busy=false;
    const deps={
      env:{STUDIO_PENDING_VARIANT_ADMISSION_ENABLED:String(metadataEnabled)},authorization:{},ctx:{},selected:jobs.map(idea_id=>({idea_id})),exactCompletion:null,
      capacityRetryCandidate:null,exactWake,exactArmedWake:null,options:{exactAcceptedWake:exactWake},canonicalReturned:new Map(returnedSnapshot?[[returnedSnapshot.idea_id,returnedSnapshot]]:[]),summarizeSelectedHandoffTurn,recordReadyCapacityRetryHint,
      pendingVariantAdmissionEnabled,canonicalBatch:null,
      readyProductionRead:async(_,idea_id)=>{assert.equal(busy,false);events.push("read"+idea_id);return {idea_id,status:"retry_wait",admission_turn_yield:"verified_master_plan_pending_variants"};},
      runExactCanonicalAdmissions:async(rows)=>{assert.equal(busy,false);events.push("metadata"+rows.map(r=>r.idea_id).join(","));return {selected:rows.length,results:[],stopped:false};},
      startedAt:new Date(Date.now()-(slow?46000:0)).toISOString(),
      recordRun:async(status,detail)=>{
        assert.equal(status,"running");
        assert.deepEqual(detail.selected,jobs);
        assert.equal(detail.selected_handoff_sla.scope,"selected_queue_snapshots_only");
        assert.equal(detail.capacity_retry_candidate,null);
        if(detail.claimed!==undefined)assert.ok(detail.claimed>=1&&detail.claimed<=jobs.length);
      },
      createProductionPressureReadCoalescer:fn=>fn,
      runnerWorkerLease:async(_,op,id)=>{
        events.push(op+id);
        if(op==="release"){busy=false;return {released:release};}
        assert.equal(busy,false);
        if(deny)return {admitted:false,reason:"global_capacity"};
        busy=true;return {admitted:true};
      },
      readyProductionRecordAdmissionDeferral:async(_,job)=>events.push("denied"+job.idea_id),
      globalWorkloadEnabled:()=>true,globalWorkloadAdmission:async()=>({accepted:true}),
      globalWorkloadRpc:async()=>({accepted:globalRelease}),
      readyProductionClaim:async(_,idea_id,owner,now,leaseMs,expectedSnapshot)=>{assert.equal(expectedSnapshot,returnedSnapshot?.idea_id===idea_id?returnedSnapshot:null);return {job:{idea_id}};},
      startRunnerWorkerLeaseHeartbeat:()=>({assertOwned(){},stop(){}}),
      startGlobalWorkloadHeartbeat:()=>({assertOwned(){},stop(){}}),
      processReadyProductionClaim:async(_e,_a,_c,lease,options)=>{
        events.push("work"+lease.job.idea_id+options.deferProduce);
        if(fail)throw Error("read unavailable");
        if(lease.job.idea_id==="a" && initialResult)return initialResult;
        return {status:"awaiting_review"};
      },
      readyProductionFailure:()=>({message:"read unavailable",transient:true}),
      readyProductionFinishClaim:async()=>({status:"retry_wait"}),
      console:{warn(){}}
    };
    const dispatch=new Function(...Object.keys(deps),'return (async()=>{let stage;'+block+'})();');
    await dispatch(...Object.values(deps));
    return events;
  }
  assert.deepEqual(await run({jobs:[]}),[]);
  const first=["claima","workafalse","releasea"];
  const yieldResult={idea_id:"a",status:"retry_wait",stage:"waiting_variants",admission_turn_yield:"verified_master_plan_pending_variants"};
  assert.deepEqual(await run({jobs:["a"],initialResult:yieldResult}),[...first,"reada","metadataa"]);
  assert.deepEqual(await run({jobs:["a","b"],initialResult:yieldResult}),[...first,"reada","metadataa","claimb","workbfalse","releaseb"]);
  assert.deepEqual(await run({jobs:["a","b"],initialResult:yieldResult,release:false}),first);
  assert.deepEqual(await run({jobs:["a"],initialResult:yieldResult,release:false}),first);
  assert.deepEqual(await run({jobs:["a"],initialResult:yieldResult,globalRelease:false}),first);
  assert.deepEqual(await run({jobs:["a"],initialResult:yieldResult,metadataEnabled:false}),first);
  assert.deepEqual(await run(),[...first,"claimb","workbtrue","releaseb"]);
  assert.deepEqual(await run({returnedSnapshot:{idea_id:"a",status:"queued",canonical_preparation_required:true}}),[...first,"claimb","workbtrue","releaseb"]);
  for(const stage of ["awaiting_i4_parent","waiting_assets","waiting_variants","production_backpressure"]){
    const initialResult={status:"retry_wait",stage};
    assert.deepEqual(await run({jobs:["a","b","c"],initialResult}),
      [...first,"claimb","workbfalse","releaseb","claimc","workctrue","releasec"]);
    assert.deepEqual(await run({initialResult,release:false}),first);
  }
  for(const initialResult of [{status:"unknown"},{status:"retry_wait",stage:"awaiting_i4"},
      {status:"awaiting_review",stage:"waiting_variants"}])
    assert.deepEqual(await run({initialResult}),[...first,"claimb","workbtrue","releaseb"]);
  for(const opts of [{slow:true},{fail:true},{release:false},{globalRelease:false}])
    assert.deepEqual(await run(opts),first);
  assert.deepEqual(await run({deny:true}),["claima","denieda","claimb","deniedb"]);
  assert.deepEqual(await run({jobs:["a"],deny:true,exactWake:{idea_id:"a"}}),["claima"]);
});

