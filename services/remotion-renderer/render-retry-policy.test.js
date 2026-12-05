"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {classifyRenderFailure,runRenderAttempts,RETRY_DELAYS_MS}=require("./render-retry-policy");
const failure=(diagnostic="",exitCode=1,spawnError=false)=>{
 const e=Error("synthetic failure");e.renderFailure=classifyRenderFailure({diagnostic,exitCode,spawnError});return e;
};
test("transient and generic exit are bounded and classified",()=>{
 assert.equal(classifyRenderFailure({exitCode:1,diagnostic:"read ECONNRESET"}).code,"transient");
 assert.equal(classifyRenderFailure({exitCode:1}).code,"unclassified_exit");
 for(const d of ["file too large","ENOSPC","out of memory","unsupported codec","HTTP status code: 403","corrupt image"]){
  assert.equal(classifyRenderFailure({exitCode:1,diagnostic:d+" then timeout"}).retryable,false);
 }
 assert.equal(classifyRenderFailure({exitCode:null}).retryable,false);
 assert.equal(classifyRenderFailure({exitCode:1,spawnError:true}).retryable,false);
});
test("retry succeeds without another logical job or overlapping attempts",async()=>{
 let calls=0,active=0,max=0;const waits=[],receipts=[];
 const result=await runRenderAttempts({attempt:async n=>{
  calls++;active++;max=Math.max(max,active);active--;
  if(n<3)throw failure("ECONNRESET");return "original job";
 },sleep:async ms=>waits.push(ms),onRetry:r=>receipts.push(r)});
 assert.equal(result,"original job");assert.equal(calls,3);assert.equal(max,1);
 assert.deepEqual(waits,[...RETRY_DELAYS_MS]);assert.equal(receipts.length,2);
});
test("permanent failure does not retry; generic failure exhausts",async()=>{
 let attempts=0;
 await assert.rejects(runRenderAttempts({attempt:async()=>{attempts++;throw failure("file too large")},sleep:async()=>assert.fail("must not sleep")}),/attempts=1/);
 assert.equal(attempts,1);
 attempts=0;
 await assert.rejects(runRenderAttempts({attempt:async()=>{attempts++;throw failure()},sleep:async()=>{}}),/attempts=3/);
 assert.equal(attempts,3);
});
test("operator cancellation during backoff prevents next attempt",async()=>{
 let cancelled=false,calls=0;
 await assert.rejects(runRenderAttempts({canContinue:()=>!cancelled,attempt:async()=>{calls++;throw failure("ECONNRESET")},sleep:async()=>{cancelled=true}}),/cancelled/);
 assert.equal(calls,1);
});
test("unverified process close and first-frame integrity failures fail closed",async()=>{
 let calls=0;
 await assert.rejects(runRenderAttempts({attempt:async()=>{calls++;throw failure("",null)},sleep:async()=>assert.fail("no retry")}),/attempts=1/);
 await assert.rejects(runRenderAttempts({attempt:async()=>{calls++;throw Error("first frame mismatch")},sleep:async()=>assert.fail("no retry")}),/first frame mismatch/);
 assert.equal(calls,2);
});
