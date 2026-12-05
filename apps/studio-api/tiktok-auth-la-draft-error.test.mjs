import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

const source = await readFile(new URL("../tiktok-auth-la/worker.js", import.meta.url), "utf8");
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const { default: worker } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const env = {
  TIKTOK_AUTH: { get: async () => JSON.stringify({access_token:"test-access",refresh_token:"test-refresh",access_token_expires_at:"2099-01-01T00:00:00Z"}), put: async () => {throw Error("unexpected token write");} },
  TIKTOK_CLIENT_KEY:"test", TIKTOK_CLIENT_SECRET:"test", TIKTOK_MAKE_SHARED_SECRET:"test-secret", TIKTOK_OAUTH_STATE_SECRET:"test",
};
const req = (path,body) => new Request("https://auth-la.chicagoshining.com"+path,{method:"POST",headers:{"X-Pipeline-Secret":"test-secret","Content-Type":"application/json"},body:JSON.stringify(body)});
const path="/tiktok/draft/video/init";
const media={source_url:"https://media.chicagoshining.com/test.mp4"};

test("LA draft worker catches asynchronous validation and upstream exceptions, never retries ambiguous init", async () => {
  const orig=globalThis.fetch;
  let calls=0;
  try {
    globalThis.fetch=async()=>{calls++;throw Error("simulated provider network failure")};
    let res=await worker.fetch(req(path,{source_url:"https://example.com/test.mp4"}),env);
    assert.equal(res.status,400);assert.equal((await res.json()).ok,false);assert.equal(calls,0);
    res=await worker.fetch(req(path,media),env);
    assert.equal(res.status,502);assert.equal((await res.json()).ok,false);assert.equal(calls,1);
    globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{code:"spam_risk_too_many_pending_share",message:"pending limit"}}),{status:200})};
    res=await worker.fetch(req(path,media),env);
    assert.equal(res.status,400);assert.match((await res.json()).error,/spam_risk_too_many_pending_share/);assert.equal(calls,2);
    globalThis.fetch=async()=>{calls++;return new Response("<html>upstream failure</html>",{status:200})};
    res=await worker.fetch(req(path,media),env);
    assert.equal(res.status,502);assert.equal((await res.json()).ok,false);assert.equal(calls,3);
    globalThis.fetch=async(url,opts)=>{calls++;assert.match(String(url),/inbox\/video\/init/);assert.equal(JSON.parse(opts.body).source_info.video_url,media.source_url);return new Response(JSON.stringify({error:{code:"ok"},data:{publish_id:"test-provider-id"}}),{status:200})};
    res=await worker.fetch(req(path,media),env);
    assert.equal(res.status,200);assert.equal((await res.json()).publish_id,"test-provider-id");assert.equal(calls,4);
  } finally {globalThis.fetch=orig;}
});
