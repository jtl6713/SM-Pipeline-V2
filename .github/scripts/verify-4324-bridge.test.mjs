import test from "node:test";
import assert from "node:assert/strict";
import {makeVerifier} from "./verify-4324-bridge.mjs";
const token="test-secret",bridge=makeVerifier(token);
test("only fixed authenticated GET routes can use the internal service binding",async()=>{
 const calls=[];const env={STUDIO_API:{fetch:async request=>{calls.push(request);return Response.json({ok:true,version:"0.10.1197-scoped-mix-source-4324",scoped_mix_4324_enabled:true});}}};
 for(const [path,method] of [["/bad/health","GET"],["/test-secret/health","POST"],["/test-secret/preview/recNotAllowed1234","GET"],["/test-secret/health?path=/api/admin","GET"],["/test-secret/approve","GET"]]){
  assert.equal((await bridge.fetch(new Request("https://test.invalid"+path,{method}),env)).status,404);
 }
 assert.equal(calls.length,0);
 const res=await bridge.fetch(new Request("https://test.invalid/test-secret/health"),env);
 assert.equal((await res.json()).ok,true);
 assert.equal(calls.length,1);
 assert.equal(new URL(calls[0].url).pathname,"/api/health");
 assert.equal(calls[0].method,"GET");
 assert.ok(calls[0].headers.get("Cf-Access-Authenticated-User-Email"));
});
test("preview range is exact and never proxies another output",async()=>{
 let got;const env={STUDIO_API:{fetch:async req=>{got=req;return new Response(new Uint8Array([0]),{status:206,headers:{"Content-Type":"video/mp4","Content-Range":"bytes 0-0/100","Content-Length":"1"}});}}};
 const url="https://test.invalid/test-secret/preview/recdDD9VgzDof19in";
 assert.equal((await bridge.fetch(new Request(url,{headers:{Range:"bytes=1-2"}}),env)).status,400);
 assert.equal(got,undefined);
 const res=await bridge.fetch(new Request(url,{headers:{Range:"bytes=0-0"}}),env);
 assert.equal(res.status,206);
 assert.equal(res.headers.get("Content-Range"),"bytes 0-0/100");
 assert.equal(new URL(got.url).pathname,"/api/factory/outputs/recdDD9VgzDof19in/preview");
 assert.equal(got.method,"GET");
});

import {readFileSync} from "node:fs";
test("live acceptance installs both decoders before provisioning the temporary service and fails explicitly if absent",()=>{
 const workflow=readFileSync(new URL("../workflows/issue4324-factory-profile-acceptance.yml",import.meta.url),"utf8");
 assert.ok(workflow.indexOf("Install and verify required media decoders")>=0);
 assert.ok(workflow.indexOf("Install and verify required media decoders")<workflow.indexOf("Create isolated temporary verification service"));
 assert.match(workflow,/apt-get install -y --no-install-recommends ffmpeg/);
 assert.match(workflow,/4324_MEDIA_DECODER_UNAVAILABLE=ffprobe/);
 assert.match(workflow,/4324_MEDIA_DECODER_UNAVAILABLE=ffmpeg/);
});
