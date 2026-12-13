import test from "node:test";import assert from "node:assert/strict";import {completeOwnerFeedback4324} from "./owner-feedback-completion-4324.mjs";
test("owner feedback continuation cannot act without protected Runner and exact receipt",async()=>{
 const calls=[];const deps={read:async p=>{calls.push(p);return []},write:async()=>{throw Error("unexpected mutation")},bucket:{put:async()=>{throw Error("unexpected claim")}},finalizeLa:async()=>{throw Error("unexpected promotion")},verifyLa:async()=>{throw Error("unexpected QA")},runnerReady:async()=>false};
 assert.deepEqual(await completeOwnerFeedback4324(deps),{skipped:"protected_runner_not_ready"});assert.equal(calls.length,0);
 deps.runnerReady=async()=>true;const r=await completeOwnerFeedback4324(deps);assert.equal(r.la,"exact_revision_not_available");assert.equal(r.mixes.length,2);
});
test("exact continuation uses bounded pre-guard lane and exact producer QA",async()=>{
 const {readFile}=await import("node:fs/promises");
 const s=await readFile(new URL("./worker.js",import.meta.url),"utf8");
 const i=s.indexOf("// #4324: exact already-accepted owner corrections.");const j=s.indexOf("if (windowsOutageGuardedScheduler()) {",i);
 assert.ok(i>0&&j>i);const lane=s.slice(i,j);
 assert.ok(lane.includes("completeOwnerFeedback4324"));assert.ok(lane.includes('factoryVerifyProducerRevisions(env,{onlyRequestId:"recb8pbWzuM6ZA3Zm"})'));assert.ok(lane.includes("recoveryHold:true"));assert.ok(lane.includes("renderClaimQaHealthy()"));
});
