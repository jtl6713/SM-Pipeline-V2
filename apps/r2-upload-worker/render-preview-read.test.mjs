import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readFileSync} from "node:fs";
globalThis.crypto ??= webcrypto;
const source=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const key="studio/previews/recABCDEFGHIJKLMN/jobs/job-20261206060000-12345678-"+"a".repeat(32)+".mp4";
const data=new TextEncoder().encode("exact fixture video bytes");
const meta={key,size:data.length,etag:"fixture-etag",httpMetadata:{contentType:"video/mp4"}};
const req=(k=key,size=String(data.length),auth=true)=>new Request("https://fixture.invalid/internal/render-preview?"+new URLSearchParams({key:k,size}),{headers:auth?{"x-pipeline-secret":"fixture-secret"}:{}});
function fixture(overrides={}){
 const calls=[];
 const bucket={
  head:async k=>{calls.push(["head",k]);return meta},
  get:async(k,opts)=>{calls.push(["get",k,opts]);return {...meta,body:new Response(data).body}},
  ...overrides
 };
 return {calls,env:{PUBLISH_BUCKET:bucket,R2_UPLOAD_WORKER_SECRET:"fixture-secret"}};
}
test("authenticated exact conditional stream preserves bytes",async()=>{
 const {env,calls}=fixture();
 const response=await worker.fetch(req(),env);
 assert.equal(response.status,200);
 assert.equal(response.headers.get("Cache-Control"),"private, no-store");
 assert.equal(response.headers.get("Content-Length"),String(data.length));
 assert.deepEqual(new Uint8Array(await response.arrayBuffer()),data);
 assert.deepEqual(calls,[["head",key],["get",key,{onlyIf:{etagMatches:meta.etag}}]]);
});
test("reject untrusted requests before storage access",async()=>{
 const {env,calls}=fixture();
 assert.equal((await worker.fetch(req(key,String(data.length),false),env)).status,403);
 for(const k of ["publish/private.mp4","studio/previews/branding/x.mp4",key.replace("/jobs/","/../jobs/"),key.replace(".mp4",".jpg"),key+"\n"]){
  assert.equal((await worker.fetch(req(k),env)).status,400);
 }
 for(const size of ["0","-1","1.5","2147483649","1e2"]){
  assert.equal((await worker.fetch(req(key,size),env)).status,400);
 }
 const duplicate=new Request(req().url+"&size=1",{headers:{"x-pipeline-secret":"fixture-secret"}});
 assert.equal((await worker.fetch(duplicate,env)).status,400);
 assert.deepEqual(calls,[]);
});
test("exact absence receipt; conflicting metadata or concurrent mutation rejected",async()=>{
 const missing=await worker.fetch(req(),fixture({head:async()=>null}).env);
 assert.equal(missing.status,404);
 assert.deepEqual(await missing.json(),{ok:false,error:"Not found",key});
 for(const changed of [{size:1},{key:"other"},{etag:""},{httpMetadata:{contentType:"text/plain"}}]){
  const {env,calls}=fixture({head:async()=>({...meta,...changed})});
  assert.equal((await worker.fetch(req(),env)).status,409);
  assert.equal(calls.length,0);
 }
 for(const changed of [{body:null},{etag:"new"},{size:1},{key:"other"}]){
  const {env}=fixture({get:async()=>({...meta,body:new Response(data).body,...changed})});
  assert.equal((await worker.fetch(req(),env)).status,409);
 }
});
test("health advertises read capability without changing cleanup fence",async()=>{
 const {env}=fixture();
 const r=await worker.fetch(new Request("https://fixture.invalid/health"),env);
 const h=await r.json();
 assert.equal(h.exact_render_preview_read_v1,true);
 assert.equal(h.historical_write_fence_3498.deletion_authority,false);
});
