import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readFileSync} from "node:fs";
globalThis.crypto ??= webcrypto;
// Model known-length streaming and provider commit-time conditional PUT.
globalThis.FixedLengthStream ??= class extends TransformStream {
 constructor(size) {
  let bytes=0;
  super({transform(chunk,controller){bytes+=chunk.byteLength;assert.ok(bytes<=size);controller.enqueue(chunk);},
    flush(){assert.equal(bytes,size);}});
 }
};
const source=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const key="studio/previews/recABCDEFGHIJKLMN/jobs/job-20261206060000-12345678-"+"a".repeat(32)+".mp4";
const prefix="_studio-render-staging/v1/";
function fixture(){
 const objects=new Map(),uploads=new Map(),calls=[];
 let next=0;
 const bucket={
  async head(k){return objects.get(k)?.meta??null;},
  async get(k,opts){const x=objects.get(k);if(!x||opts.onlyIf.etagMatches!==x.meta.etag)return null;
   return {...x.meta,body:new Response(x.data).body};},
  async createMultipartUpload(k,opts){const id="opaque-provider-"+(++next);uploads.set(id,{k,opts,parts:new Map()});calls.push(["create",k]);return {uploadId:id};},
  resumeMultipartUpload(k,id){return {
   async uploadPart(n,body){const u=uploads.get(id);assert.equal(u?.k,k);const data=new Uint8Array(await new Response(body).arrayBuffer());
    u.parts.set(n,data);return {etag:"part-"+n};},
   async complete(parts){const u=uploads.get(id);assert.equal(u?.k,k);
    const data=new Uint8Array(parts.reduce((sum,p)=>sum+u.parts.get(p.partNumber).byteLength,0));let offset=0;
    for(const p of parts){const b=u.parts.get(p.partNumber);data.set(b,offset);offset+=b.byteLength;}
    objects.set(k,{data,meta:{key:k,size:data.byteLength,etag:"stage-"+id,...u.opts}});
    uploads.delete(id);calls.push(["complete",k]);},
   async abort(){calls.push(["abort",k]);uploads.delete(id);}
  };},
  async put(k,body,opts){calls.push(["put",k,opts.onlyIf?.get("If-None-Match")]);
   const data=new Uint8Array(await new Response(body).arrayBuffer());
   if(opts.onlyIf?.get("If-None-Match")==="*"&&objects.has(k))return null;
   let checksums;
   if(opts.sha256){
    const sha256=await crypto.subtle.digest("SHA-256",data);
    if(Buffer.from(sha256).toString("hex")!==opts.sha256)throw Error("provider checksum mismatch");
    checksums={sha256};
   }
   const meta={key:k,size:data.byteLength,etag:"final",version:"fixture-version",httpMetadata:opts.httpMetadata,...(checksums?{checksums}:{})};
   objects.set(k,{data,meta});
   return meta;},
  async delete(k){assert.ok(k.startsWith(prefix));calls.push(["delete",k]);objects.delete(k);}
 };
 return {env:{PUBLISH_BUCKET:bucket,R2_UPLOAD_WORKER_SECRET:"fixture-secret"},objects,uploads,calls};
}
async function request(env,action,method,uploadId="",body,extra={},k=key,auth=true){
 const params={key:k,action,...(uploadId?{uploadId}:{}),...extra};
 return worker.fetch(new Request("https://fixture.invalid/?"+new URLSearchParams(params),{
  method,body,headers:{"Content-Type":"video/mp4",...(auth?{"x-pipeline-secret":"fixture-secret"}:{})}
 }),env);
}
async function staged(env,data){
 const create=await request(env,"mpu-create","POST");
 assert.equal(create.status,200);
 const id=(await create.json()).uploadId;
 assert.match(id,/^stage-v1:/);
 const part=await request(env,"mpu-part","PUT",id,data,{partNumber:"1"});
 assert.equal(part.status,200);
 return {id,manifest:JSON.stringify({parts:[{partNumber:1,etag:(await part.json()).etag}]})};
}
const finish=(env,s)=>request(env,"mpu-complete","POST",s.id,s.manifest);
const text=(f,k)=>new TextDecoder().decode(f.objects.get(k).data);
test("managed multipart completes only stage then atomically creates final and removes own stage",async()=>{
 const f=fixture(),s=await staged(f.env,"original video");
 assert.equal((await finish(f.env,s)).status,200);
 assert.equal(text(f,key),"original video");
 assert.equal(f.objects.size,1);
 assert.ok(f.calls.filter(c=>c[0]==="complete").every(c=>c[1].startsWith(prefix)));
 assert.deepEqual(f.calls.filter(c=>c[0]==="put"),[["put",key,"*"]]);
});
test("concurrent distinct multipart uploads cannot replace final bytes",async()=>{
 const f=fixture(),a=await staged(f.env,"first video"),b=await staged(f.env,"second video");
 const results=await Promise.all([finish(f.env,a),finish(f.env,b)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,412]);
 assert.equal(text(f,key),results[0].status===200?"first video":"second video");
 assert.equal(f.objects.size,1);
 assert.equal((await request(f.env,"mpu-create","POST")).status,412);
});
test("old or malformed completion cannot bypass the atomic promotion",async()=>{
 const f=fixture();
 const manifest=JSON.stringify({parts:[{partNumber:1,etag:"part-1"}]});
 for(const id of ["legacy-id","stage-v1:invalid:opaque","stage-v1:10000000-0000-4000-8000-000000000001:opaque\n"])
  assert.equal((await request(f.env,"mpu-complete","POST",id,manifest)).status,409);
 assert.deepEqual(f.calls,[]);
});
test("staged completion retains final direct PUT winner",async()=>{
 const f=fixture(),s=await staged(f.env,"multipart video");
 const direct=await request(f.env,"","PUT","","direct winner");
 assert.equal(direct.status,200);
 assert.equal((await finish(f.env,s)).status,412);
 assert.equal(text(f,key),"direct winner");
 assert.equal(f.objects.size,1);
});
test("failed or denied operations do not authorize final-key completion",async()=>{
 const f=fixture();
 assert.equal((await request(f.env,"mpu-create","POST","",undefined,{},key,false)).status,403);
 const s=await staged(f.env,"video");
 assert.equal((await request(f.env,"mpu-complete","POST",s.id,JSON.stringify({parts:[{partNumber:2,etag:"x"}]}))).status,400);
 assert.ok(!f.objects.has(key));
 assert.equal((await request(f.env,"mpu-abort","POST",s.id)).status,200);
 assert.ok(f.calls.filter(c=>c[0]==="abort").every(c=>c[1].startsWith(prefix)));
});
test("legacy multipart namespace remains compatible",async()=>{
 const f=fixture(),legacy="publish/platform-output-123/video.mp4";
 const create=await request(f.env,"mpu-create","POST","",undefined,{},legacy);
 assert.equal(create.status,200);
 const id=(await create.json()).uploadId;
 assert.ok(!id.startsWith("stage-v1:"));
 const p=await request(f.env,"mpu-part","PUT",id,"legacy",{partNumber:"1"},legacy);
 assert.equal(p.status,200);
 const r=await request(f.env,"mpu-complete","POST",id,JSON.stringify({parts:[{partNumber:1,etag:(await p.json()).etag}]}),{},legacy);
 assert.equal(r.status,200);
 assert.equal(text(f,legacy),"legacy");
});

test("managed staged promotion validates native full-object SHA and preserves atomic create-only",async()=>{
 const f=fixture(),data="checksum video",s=await staged(f.env,data);
 const manifest=JSON.parse(s.manifest);
 const sha=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data))).toString("hex");
 const bad=await finish(f.env,{...s,manifest:JSON.stringify({...manifest,sha256:"bad"})});
 assert.equal(bad.status,400);assert.ok(!f.objects.has(key));
 const result=await finish(f.env,{...s,manifest:JSON.stringify({...manifest,sha256:sha})});
 assert.equal(result.status,200);
 assert.deepEqual((await result.json()).native_preview_receipt,{schema:"studio.r2-native-preview.1",key,version:"fixture-version",sha256:sha,size_bytes:data.length});
 assert.equal(text(f,key),data);assert.equal(f.objects.size,1);
 assert.deepEqual(f.calls.filter(c=>c[0]==="put"),[["put",key,"*"]]);
});
test("managed staged SHA mismatch leaves exact stage protected, no final object",async()=>{
 const f=fixture(),s=await staged(f.env,"wrong bytes");
 const result=await finish(f.env,{...s,manifest:JSON.stringify({...JSON.parse(s.manifest),sha256:"b".repeat(64)})});
 assert.equal(result.status,500);assert.ok(!f.objects.has(key));
 assert.equal(f.objects.size,1);assert.ok([...f.objects.keys()][0].startsWith(prefix));
 assert.equal(f.calls.filter(c=>c[0]==="delete").length,0);
});
