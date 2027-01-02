import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readFileSync} from "node:fs";
globalThis.crypto ??= webcrypto;
const source=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const key="studio/previews/recABCDEFGHIJKLMN/jobs/job-20261206060000-12345678-"+"a".repeat(32)+".mp4";
function fixture(){
 const objects=new Map(),calls=[];
 const bucket={async put(k,body,opts){
  const bytes=await new Response(body).text();
  calls.push({key:k,conditional:opts.onlyIf?.get("If-None-Match")??null});
  // Model the provider's commit-time atomic condition, not a Worker HEAD.
  if(opts.onlyIf?.get("If-None-Match")==="*"&&objects.has(k))return null;
  if(opts.sha256){
   const checksum=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(bytes));
   if(Buffer.from(checksum).toString("hex")!==opts.sha256)throw Error("provider checksum mismatch");
   objects.set(k,bytes);
   return {key:k,size:bytes.length,version:"fixture-version",checksums:{sha256:checksum}};
  }
  objects.set(k,bytes);
  return {key:k,size:bytes.length};
 }};
 return {objects,calls,env:{PUBLISH_BUCKET:bucket,R2_UPLOAD_WORKER_SECRET:"fixture-secret"}};
}
function put(env,k,data,auth=true,extra={}){
 return worker.fetch(new Request("https://fixture.invalid/?"+new URLSearchParams({key:k}),
  {method:"PUT",body:data,headers:{"Content-Type":"video/mp4",...extra,...(auth?{"x-pipeline-secret":"fixture-secret"}:{})}}),env);
}
test("managed direct PUT atomically preserves existing bytes",async()=>{
 const {env,objects,calls}=fixture();
 assert.equal((await put(env,key,"first")).status,200);
 const conflict=await put(env,key,"different");
 assert.equal(conflict.status,412);
 assert.deepEqual(await conflict.json(),{ok:false,error:"Render preview already exists",key});
 assert.equal(objects.get(key),"first");
 assert.deepEqual(calls,[{key,conditional:"*"},{key,conditional:"*"}]);
});
test("concurrent managed PUTs permit exactly one committed object",async()=>{
 const {env,objects}=fixture();
 const responses=await Promise.all([put(env,key,"one"),put(env,key,"two")]);
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,412]);
 assert.equal(objects.get(key),responses[0].status===200?"one":"two");
});
test("normalized aliases cannot bypass managed direct PUT condition",async()=>{
 const {env,objects}=fixture();
 assert.equal((await put(env,key,"first")).status,200);
 assert.equal((await put(env,"/"+key.replace("/jobs/","//jobs//"),"other")).status,412);
 assert.equal(objects.get(key),"first");
});
test("legacy and non-render uploads retain existing behavior",async()=>{
 const {env,objects,calls}=fixture();
 for(const k of ["publish/platform-output-123/file.mp4","studio/previews/branding/image.png","studio/previews/recABCDEFGHIJKLMN/jobs/job-legacy.mp4"]){
  assert.equal((await put(env,k,"first")).status,200);
  assert.equal((await put(env,k,"second")).status,200);
  assert.equal(objects.get(k),"second");
 }
 assert.ok(calls.every(c=>c.conditional===null));
});
test("unauthorized request cannot reach storage and health reports narrow capability",async()=>{
 const {env,calls}=fixture();
 assert.equal((await put(env,key,"no",false)).status,403);
 assert.deepEqual(calls,[]);
 const health=await worker.fetch(new Request("https://fixture.invalid/health"),env);
 const h=await health.json();
 assert.equal(h.managed_render_preview_conditional_put_v1,true);
 assert.equal(h.exact_render_preview_read_v1,true);
 assert.equal(h.historical_write_fence_3498.deletion_authority,false);
});

test("managed PUT stores native provider checksum and version only for matching exact bytes",async()=>{
 const {env,objects,calls}=fixture(),data="native video";
 const sha=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data))).toString("hex");
 const headers={"x-render-preview-sha256":sha,"Content-Length":String(data.length)};
 const malformed=await put(env,key,data,true,{...headers,"x-render-preview-sha256":"bad"});
 assert.equal(malformed.status,400);assert.equal(calls.length,0);
 assert.equal((await put(env,key,data,true,{...headers,"x-render-preview-sha256":"a".repeat(64)})).status,500);
 assert.equal(objects.size,0);
 const response=await put(env,key,data,true,headers);
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).native_preview_receipt,{schema:"studio.r2-native-preview.1",key,version:"fixture-version",sha256:sha,size_bytes:data.length});
 assert.equal((await put(env,key,"changed",true,{...headers,"Content-Length":"7"})).status,412);
 assert.equal(objects.get(key),data);
});
test("missing native provider return is ambiguous, not a successful receipt",async()=>{
 const env={PUBLISH_BUCKET:{put:async()=>({key,size:1,version:"v1",customMetadata:{sha256:"a".repeat(64)}})},R2_UPLOAD_WORKER_SECRET:"fixture-secret"};
 const res=await put(env,key,"x",true,{"Content-Length":"1","x-render-preview-sha256":"a".repeat(64)});
 assert.equal(res.status,400);assert.equal((await res.json()).error,"Render preview native receipt unverified");
});
