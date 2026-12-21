import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {normalCapacityMaintenancePlan,normalCapacityQualityPlan,runNormalCapacityMaintenance} from "./normal-capacity-maintenance.mjs";
const at=Date.parse("2026-12-01T18:00:00Z");
const plan=(minute,cron="* * * * *",overrides={})=>normalCapacityMaintenancePlan({cron,scheduledMs:at+minute*60000,nowMs:at+minute*60000+1000,active:false,paused:false,canonical:true,circuitOpen:false,...overrides});
test("3159 batch one independent five-minute maintenance owners; only hourly refill",()=>{
  for(let minute=0;minute<60;minute++){
    assert.deepEqual(plan(minute),minute%5===1?[{lane:"assets"}]:minute%5===3?[{lane:"matching"}]:[]);
    assert.deepEqual(plan(minute,"*/5 * * * *"),minute%5===0?[{lane:"ideas",refill:minute===0}]:[]);
    assert.deepEqual(plan(minute,"0 6 * * *"),[]);
  }
  for(const bad of [{active:true},{active:undefined},{paused:true},{canonical:false},{circuitOpen:true},{disabled:true},{scheduledMs:NaN},{nowMs:at+60000},{nowMs:at-1}]){
    assert.deepEqual(plan(0,"*/5 * * * *",bad),[]);
  }
});
function bucket(){
  const store=new Map();let version=0;
  return {store,get:async key=>{const v=store.get(key);return v?{etag:v.etag,text:async()=>v.body}:null;},
    put:async(key,body,{onlyIf})=>{
      const old=store.get(key);
      if(onlyIf instanceof Headers?!!old:old?.etag!==onlyIf.etagMatches)return null;
      const next={body,etag:String(++version)};store.set(key,next);return next;
    }};
}
test("3159 same-lane concurrency denied, distinct lanes independent, completed work releases",async()=>{
  const b=bucket(),options={now:()=>at,owner:()=>"owner-a"};
  let finish,started;
  const ready=new Promise(resolve=>{started=resolve});
  const gate=new Promise(resolve=>{finish=resolve});
  const first=runNormalCapacityMaintenance(b,"ideas",async()=>{started();await gate;return 1;},options);
  await ready;
  let calls=0;
  const other={...options,owner:()=>"owner-b"};
  assert.equal((await runNormalCapacityMaintenance(b,"ideas",async()=>++calls,other)).status,"busy");
  assert.equal((await runNormalCapacityMaintenance(b,"assets",async()=>++calls,other)).status,"returned");
  finish();assert.equal((await first).result,1);
  assert.equal((await runNormalCapacityMaintenance(b,"ideas",async()=>++calls,other)).status,"returned");
  assert.equal(calls,2);
});
test("3159 lease failures and ambiguous exceptions never authorize immediate replay",async()=>{
  const b=bucket(),options={now:()=>at,owner:()=>"first"};
  let calls=0;
  assert.equal((await runNormalCapacityMaintenance(b,"unknown",async()=>++calls,options)).status,"unavailable");
  assert.equal((await runNormalCapacityMaintenance(b,"assets",async()=>++calls,{...options,healthy:()=>false})).status,"unavailable");
  await assert.rejects(runNormalCapacityMaintenance(b,"assets",async()=>{calls++;throw Error("ambiguous");},options));
  assert.equal((await runNormalCapacityMaintenance(b,"assets",async()=>++calls,{...options,owner:()=>"next"})).status,"busy");
  assert.equal(calls,1);
});
test("3159 new lane scheduler has no provider, approval, MAE or hold release calls and disables replaced owners",()=>{
  const w=readFileSync(new URL("worker.js",import.meta.url),"utf8");
  const block=w.split("const normalMaintenance = normalCapacityMaintenancePlan(")[1].split("// Stage 4 restores only")[0];
  assert.match(block,/runNormalCapacityMaintenance/);
  assert.match(block,/runStudioAutonomousProduce/);
  assert.match(block,/item4DrainAllPendingWork\(env,\{maxMs:20000\}\)/);
  assert.match(block,/runWaitingIdeaPhotoMatches\(env,\{limit:10\}\)/);
  assert.doesNotMatch(block,/studioDispatchApprovedPublish|runStagedFreshVideoPublish|runStagedGalleryRecovery|runOutageMaeRebookCron|factoryBatchCronResume/);
  for(const name of ["idea_refill","idea_resume","asset_transfer","asset_crops","idea_listen","idea_matching"])
    assert.ok(w.includes('if (!fastMaintenance) await task("'+name+'"'));
  assert.match(w,/STUDIO_NORMAL_CAPACITY_MAINTENANCE_DISABLED !== "true"/);
});

test("3159 quality and Factory preflight independent five-minute owners; never on active outage or unhealthy authority",()=>{
 const q=(minute,overrides={})=>normalCapacityQualityPlan({cron:"* * * * *",scheduledMs:at+minute*60000,nowMs:at+minute*60000+1000,active:false,paused:false,canonical:true,circuitOpen:false,...overrides});
 for(let i=0;i<60;i++)assert.deepEqual(q(i),i%5===2?["quality"]:i%5===4?["factory-preflight"]:[]);
 for(const bad of [{active:true},{paused:true},{canonical:false},{circuitOpen:true},{disabled:true},{cron:"*/5 * * * *"},{nowMs:at-1}])assert.deepEqual(q(2,bad),[]);
});
test("3159 quality repair and technical receipt remain independent and single-owner",async()=>{
 const b=bucket(),o={now:()=>at,owner:()=>"quality-test"};
 let done,start;
 const ready=new Promise(r=>start=r),gate=new Promise(r=>done=r);
 const a=runNormalCapacityMaintenance(b,"quality",async()=>{start();await gate;return {status:"verified"};},o);
 await ready;
 assert.equal((await runNormalCapacityMaintenance(b,"quality",async()=>assert.fail("duplicate"),o)).status,"busy");
 assert.equal((await runNormalCapacityMaintenance(b,"factory-preflight",async()=>({verified:8}),o)).result.verified,8);
 done();assert.equal((await a).status,"returned");
 const w=readFileSync(new URL("worker.js",import.meta.url),"utf8");
 const segment=w.split("const qualityLanes = normalCapacityQualityPlan(")[1].split("const normalMaintenance = normalCapacityMaintenancePlan(")[0];
 assert.match(segment,/studioRecoverEmptyPlatformOutputCron\(env,ctx\)/);
 assert.match(segment,/sweepSchedulingApprovalPreflight\(env,\{limit:8\}\)/);
 assert.match(segment,/QUALITY_FACTORY_HANDOFF_CRON_DISABLED/);
 assert.doesNotMatch(segment,/studioDispatchApprovedPublish|runStagedFreshVideoPublish|runStagedGalleryRecovery|runOutageMaeRebookCron|factoryBatchCronResume|release.*Hold/);
 assert.match(w,/if \(!fastQuality\) await sweepSchedulingApprovalPreflight\(env, \{ limit: 2 \}\)/);
});


test("4208 finished-video guarded continuation is a separate durable lease before the legacy return", async()=>{
 const b=bucket(),o={now:()=>at,owner:()=>"finished-test"};
 let done,start;
 const ready=new Promise(r=>start=r),gate=new Promise(r=>done=r);
 const a=runNormalCapacityMaintenance(b,"finished-video",async()=>{start();await gate;return {resumed:1};},o);
 await ready;
 assert.equal((await runNormalCapacityMaintenance(b,"finished-video",async()=>assert.fail("duplicate"),o)).status,"busy");
 assert.equal((await runNormalCapacityMaintenance(b,"quality",async()=>({verified:1}),o)).status,"returned");
 done();assert.equal((await a).result.resumed,1);
 const w=readFileSync(new URL("worker.js",import.meta.url),"utf8");
 const beforeReturn=w.split("// #3159: emergency scheduler containment.")[1].split("// #2853: verified independent Supabase production recovery")[0];
 assert.match(beforeReturn,/collectorCron === "\* \* \* \* \*" && fastMaintenance && capacityHealthy\(\)/);
 assert.match(beforeReturn,/runNormalCapacityMaintenance\(env\.STUDIO_MEDIA, "finished-video"/);
 assert.match(beforeReturn,/resumeAzFinishedVideoRequests\(env, ctx, \{ guarded: true, scheduledTime: scheduledAt \}\)/);
 assert.ok(beforeReturn.indexOf("4208_FINISHED_VIDEO_RESUME")<beforeReturn.lastIndexOf("return;"));
});

test("4874 candidate watcher releases only its own proven unstarted lease; ambiguous started work remains fenced",async()=>{
 const b=bucket(),options={now:()=>at,owner:()=>"first"};let checks=0,ran=0;
 assert.equal((await runNormalCapacityMaintenance(b,"candidate-media-watch",async()=>++ran,{...options,healthy:()=>++checks===1})).status,"unavailable");
 assert.equal(ran,0);
 assert.deepEqual(JSON.parse([...b.store.values()][0].body),{owner:null,expires_ms:0});
 assert.equal((await runNormalCapacityMaintenance(b,"candidate-media-watch",async()=>++ran,{...options,owner:()=>"second"})).status,"returned");
 assert.equal(ran,1);
 await assert.rejects(runNormalCapacityMaintenance(b,"candidate-media-watch",async()=>{ran++;throw Error("uncertain after start");},{...options,owner:()=>"third"}));
 assert.equal((await runNormalCapacityMaintenance(b,"candidate-media-watch",async()=>++ran,{...options,owner:()=>"fourth"})).status,"busy");
 assert.equal(ran,2);
});
test("4874 unstarted release cannot replace another native lease token",async()=>{
 const b=bucket(),orig=b.get;let gets=0;
 b.get=async key=>{gets++;if(gets===3){const cur=await orig(key);await b.put(key,JSON.stringify({owner:"unrelated",expires_ms:at+1800000}),{onlyIf:{etagMatches:cur.etag}});}return orig(key);};
 let checks=0;
 assert.equal((await runNormalCapacityMaintenance(b,"candidate-media-watch",async()=>assert.fail("must not execute"),{now:()=>at,owner:()=>"first",healthy:()=>++checks===1})).status,"unavailable");
 assert.equal(JSON.parse([...b.store.values()][0].body).owner,"unrelated");
});
