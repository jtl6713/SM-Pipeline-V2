import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readFileSync} from "node:fs";
globalThis.crypto ??= webcrypto;
const source=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const key="studio/previews/fixture.jpg";
const object={key,size:123,uploaded:new Date("2026-01-01"),etag:"fixture",customMetadata:{}};
const call=async(bucket,params={},auth=true)=>worker.fetch(new Request("https://fixture.invalid/lifecycle/report?"+new URLSearchParams({prefix:"studio/previews/",...params}),{headers:auth?{"x-pipeline-secret":"fixture-secret"}:{}}),{PUBLISH_BUCKET:bucket,R2_UPLOAD_WORKER_SECRET:"fixture-secret"});
test("authorized pagination is bounded and GET only",async()=>{
  const calls=[];
  const bucket={list:async opts=>{calls.push(opts);return opts.cursor?{objects:[],truncated:false}:{objects:[object],truncated:true,cursor:"opaque/+==="};},delete:async()=>assert.fail("delete called"),put:async()=>assert.fail("put called")};
  const first=await (await call(bucket)).json();
  assert.equal(first.count,1);assert.equal(first.objects[0].size,123);assert.equal(first.next_cursor,"opaque/+===");
  const second=await (await call(bucket,{cursor:first.next_cursor})).json();
  assert.equal(second.truncated,false);assert.equal(second.next_cursor,null);
  assert.equal(calls.length,2);assert.equal(calls[0].limit,100);assert.equal(calls[1].cursor,first.next_cursor);
  assert.equal(calls[1].prefix,"studio/previews/");
});
test("auth, prefix and cursor fail closed",async()=>{
  let calls=0;
  const bucket={list:async()=>{calls++;return {objects:[],truncated:true,cursor:"same"};}};
  assert.equal((await call(bucket,{},false)).status,403);
  assert.equal((await call(bucket,{prefix:"unapproved/"})).status,400);
  assert.equal((await call(bucket,{cursor:"x".repeat(4097)})).status,400);
  assert.equal(calls,0);
  assert.equal((await call(bucket,{cursor:"same"})).status,400);
  assert.equal((await call({list:async()=>({objects:[],truncated:true})})).status,400);
});


for (const fencedHash of ["05b7cc036881e25fdf5470a960bee0ea858f04b812371a8fa14cfd03b3995fe8","27f8b20651d5b60f9ccbe7a7d8873eb20266b2e62c97efd7bdd753f61f0b3235","0173cb75e31402fac7ec70c43afd5ca784de4d2937f624db31be181e9a9d7c77","01bd4622dfaa70415575dba5893f6e73b0b124583b35142056d932eff5d7f88d","2e749542a50d5f692e2dafa5c9fd30b32bf2781940f2a929c5cad8b161a0c034"]) test("exact historical fence denies mutation and mixed delete "+fencedHash.slice(0,8),async()=>{
  const fixture="studio/previews/recFixture/jobs/old.mp4";
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(fixture))).toString("hex");
  // Replace only one production hash in synthetic source. No production IO.
  const fixtureSource=source.replace(fencedHash,hash);
  assert.notEqual(fixtureSource,source);
  const {default:w}=await import("data:text/javascript;base64,"+Buffer.from(fixtureSource).toString("base64"));
  const calls=[];
  const bucket={put:async()=>calls.push("put"),delete:async k=>calls.push(k),createMultipartUpload:async()=>assert.fail("multipart create"),resumeMultipartUpload:()=>assert.fail("multipart resume"),head:async k=>({...object,key:k})};
  const invoke=(method,pathname,params={},body)=>w.fetch(new Request("https://fixture.invalid"+pathname+"?"+new URLSearchParams(params),{method,headers:{"x-pipeline-secret":"fixture-secret","x-lifecycle-confirm":"DELETE"},...(body===undefined?{}:{body})}),{PUBLISH_BUCKET:bucket,R2_UPLOAD_WORKER_SECRET:"fixture-secret"});
  const health=await (await invoke("GET","/health")).json();
  assert.deepEqual(health.historical_write_fence_3498,{version:1,key_count:3,deletion_authority:false});
  assert.deepEqual(health.historical_write_fence_6124,{version:1,key_count:2,deletion_authority:false});
  assert.deepEqual(health.historical_write_fence_6124_twenty,{version:1,key_count:20,deletion_authority:false});
  assert.deepEqual(health.historical_write_fence_6124_standing,{version:1,key_count:47,deletion_authority:false});
  for(const [method,action] of [["PUT",""],["POST","mpu-create"],["PUT","mpu-part"],["POST","mpu-complete"],["POST","mpu-abort"]]){
    assert.equal((await invoke(method,"/",{key:fixture,action})).status,409);
    assert.equal((await invoke(method,"/",{key:"/"+fixture,action})).status,409);
  }
  const mixed=await (await invoke("DELETE","/lifecycle/objects",{},JSON.stringify({keys:["studio/previews/other.mp4",fixture]}))).json();
  assert.equal(mixed.ok,false);assert.deepEqual(mixed.deleted,[]);assert.equal(calls.length,0);
  const dry=await (await invoke("DELETE","/lifecycle/object",{key:fixture,dry_run:"true"})).json();
  assert.equal(dry.ok,true);assert.deepEqual(dry.would_delete,[fixture]);assert.equal(calls.length,0);
  assert.equal((await invoke("GET","/lifecycle/object",{key:fixture})).status,200);
  assert.equal((await invoke("PUT","/",{key:"studio/previews/other.mp4"},"test")).status,200);
  assert.deepEqual(calls,["put"]);
});
