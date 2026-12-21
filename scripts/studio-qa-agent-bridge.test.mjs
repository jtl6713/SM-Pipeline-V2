import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import bridge from "./studio-qa-agent-bridge.mjs";
const nonce="a".repeat(64),path="/api/internal/qa-agent/corrective-media/recXlCf1u9NOY5TRK/preview";
const bytes=new Uint8Array(2048).fill(17);
const sha=createHash("sha256").update(bytes).digest("hex");
const request=()=>new Request("https://qa.example/"+nonce+path,{headers:{"X-Studio-QA-OIDC":"signed-fixture"}});
function env(headers,body=bytes,status=200){
 return {QA_TRANSPORT_NONCE:nonce,STUDIO_API:{fetch:async r=>{
   assert.equal(r.headers.get("Authorization"),"Bearer signed-fixture");
   assert.equal(new URL(r.url).pathname,path);
   return new Response(body,{status,headers});
 }}};
}
test("verified bytes without service-binding length produce exact framed response",async()=>{
 const res=await bridge.fetch(request(),env({"Content-Type":"video/mp4","X-Studio-QA-SHA256":sha}));
 assert.equal(res.status,200);assert.equal(res.headers.get("Content-Length"),"2048");
 assert.equal(res.headers.get("X-Studio-QA-SHA256"),sha);
 assert.deepEqual(new Uint8Array(await res.arrayBuffer()),bytes);
});
test("declared length conflict or digest mismatch fails closed",async()=>{
 for(const [headers,reason] of [
  [{"Content-Type":"video/mp4","X-Studio-QA-SHA256":sha,"Content-Length":"4096"},"qa_preview_length_invalid"],
  [{"Content-Type":"video/mp4","X-Studio-QA-SHA256":"b".repeat(64)},"qa_preview_digest_mismatch"],
  [{"Content-Type":"video/mp4"},"qa_preview_identity_missing"],
  [{"Content-Type":"video/mp4","X-Studio-QA-SHA256":sha,"Content-Length":"33554433"},"qa_preview_length_invalid"]]){
  const res=await bridge.fetch(request(),env(headers));assert.equal(res.status,502);assert.equal((await res.json()).error,reason);
 }
});
test("backend denial remains denial; absent signed token never reaches backend",async()=>{
 const res=await bridge.fetch(request(),env({"Content-Type":"application/json"},'{"ok":false}',403));
 assert.equal(res.status,403);
 const deny=await bridge.fetch(new Request("https://qa.example/"+nonce+path),{QA_TRANSPORT_NONCE:nonce,STUDIO_API:{fetch(){throw Error("unexpected backend call");}}});
 assert.equal(deny.status,403);
});
