import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {guardedReadyDispatchOptions,boundedFirstClaimRecovery} from "./ready-production-dispatch-budget.mjs";
const now=Date.parse("2026-12-22T17:20:52Z");
const profile_id="rec00000000000001";
const job=idea_id=>({idea_id,profile_id,status:"queued",stage:"discovered",attempts:0,owner:null,lease_expires_ms:0,next_attempt_ms:0});
test("guarded minute cadence retains discovery twice and drains R2 without broad discovery three times",()=>{
  for(let i=0;i<60;i++)assert.deepEqual(guardedReadyDispatchOptions(i),{queueOnly:i%5>=2,maxScan:100,restoreDiscovery:true});
  assert.equal(guardedReadyDispatchOptions(undefined).queueOnly,false);
});
test("incident recovery only reads the two protected, existing, unclaimed due NYC queue keys",async()=>{
  const calls=[];
  const rows=await boundedFirstClaimRecovery(async id=>{calls.push(id);return job(id);},now);
  assert.deepEqual(calls,["recISFzyS4luhOLYO","recjO4PHCzDh6qtIC"]);
  assert.deepEqual(rows.map(x=>x.idea_id),calls);
  assert.equal((await boundedFirstClaimRecovery(()=>assert.fail("expired recovery must have no reads"),Date.parse("2026-12-23T00:00:00Z"))).length,0);
});
test("exact recovery never overrides backoff, ownership, prior attempts, status, revision path or bad identity",async()=>{
  for(const patch of [{next_attempt_ms:now+1},{owner:"live"},{lease_expires_ms:now+1},{attempts:1},{status:"completed"},{stage:"rediscovered"},{profile_id:null},{idea_id:"rec00000000000002"}]){
    assert.deepEqual(await boundedFirstClaimRecovery(async id=>({...job(id),...patch}),now),[]);
  }
  assert.deepEqual(await boundedFirstClaimRecovery(async()=>{throw Error("R2 unavailable")},now),[]);
});
test("queue-only dispatch remains on original canonical claim path and skips idle discovery and authorization",async()=>{
  const worker=await readFile(new URL("./worker.js",import.meta.url),"utf8");
  const source=await readFile(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const dispatcher=source.slice(source.indexOf("async function studioReadyProductionCronResume("),source.indexOf("export { studioReadyProductionCronResume };"));
  assert.match(worker,/studioReadyProductionCronResume\(env, ctx, guardedReadyDispatchOptions\(collectorMinute\)\)/);
  assert.match(dispatcher,/exactWake \|\| \(queueOnly && options.restoreDiscovery!==true\)/);
  assert.match(dispatcher,/canonicalAdmissionLease\(e,action,id,token/);
  assert.match(dispatcher,/const discovered = queueOnly \? \[\] : await discoverReadyProductionIdeas/);
  assert.match(dispatcher,/const draftDiscovered = queueOnly \? \[\] : await Promise\.allSettled/);
  assert.match(dispatcher,/if\(selected.length&&!authorization\)\{[\s\S]*?authorization=await resolveStudioCronAuthorization\(env\)/);
  assert.ok(dispatcher.indexOf("authorization=await resolveStudioCronAuthorization(env)",dispatcher.indexOf("if(selected.length"))<dispatcher.indexOf('runnerWorkerLease(env, "claim"'));
  assert.match(dispatcher,/maxPerProfile: 1/);
  assert.match(dispatcher,/readyProductionClaim\(env.STUDIO_MEDIA, job.idea_id, owner/);
  assert.match(dispatcher,/processReadyProductionClaim\(env, authorization, ctx, lease/);
  assert.match(dispatcher,/onlyIf:prior\?\{etagMatches:prior.etag\}:\{etagDoesNotMatch:"\*"\}/);
  assert.match(dispatcher,/stage = "process";\s*await recordRun\("running"/);
  assert.match(dispatcher,/final_approval: "human_only"/);
});
