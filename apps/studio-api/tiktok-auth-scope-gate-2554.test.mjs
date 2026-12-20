import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
import test from "node:test";

globalThis.crypto ||= webcrypto;
const POSTING = ["user.info.basic", "video.publish", "video.upload"];
const FULL = [...POSTING, "video.list"];

async function workerFor(city) {
  const source = await readFile(new URL(`../tiktok-auth-${city}/worker.js`, import.meta.url), "utf8");
  return (await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))).default;
}

function fixture(scopes = POSTING, flag) {
  const kv = new Map([
    ["tiktok:tokens", JSON.stringify({access_token:"fixture-old-access",refresh_token:"fixture-old-refresh",scope:scopes.join(","),open_id:"old-id"})],
    ["tiktok:creator", JSON.stringify({creator_username:"existing_creator"})],
  ]);
  const env = {
    TIKTOK_CLIENT_KEY:"fixture-key", TIKTOK_CLIENT_SECRET:"fixture-client-secret",
    TIKTOK_MAKE_SHARED_SECRET:"fixture-pipeline-secret", TIKTOK_OAUTH_STATE_SECRET:"fixture-state-secret",
    ...(flag === undefined ? {} : {TIKTOK_ANALYTICS_SCOPE_APPROVED:flag}),
    TIKTOK_AUTH: {
      get:async (k)=>kv.get(k)??null,
      put:async (k,v)=>{kv.set(k,v);},
      delete:async (k)=>{kv.delete(k);},
    },
  };
  return {env,kv};
}

function request(city,path) {
  return new Request(`https://auth-${city}.chicagoshining.com${path}`);
}

async function redirect(worker, city, env) {
  const result=await worker.fetch(request(city,"/tiktok/connect"),env);
  assert.equal(result.status,302);
  const url=new URL(result.headers.get("location"));
  assert.equal(url.origin,"https://www.tiktok.com");
  assert.ok(url.searchParams.get("state"));
  return url;
}

async function callback(worker,city,env,newScopes,omitRefresh=false) {
  const state=(await redirect(worker,city,env)).searchParams.get("state");
  const orig=globalThis.fetch;
  let creatorCalls=0, tokenCalls=0;
  try {
    globalThis.fetch=async (url)=>{
      if(String(url).endsWith("/v2/oauth/token/")){
        tokenCalls++;
        return Response.json({access_token:"fixture-new-access",...(omitRefresh?{}:{refresh_token:"fixture-new-refresh"}),scope:newScopes.join(","),open_id:"fixture-new-id",expires_in:86400,refresh_expires_in:86400});
      }
      if(String(url).endsWith("/v2/post/publish/creator_info/query/")){
        creatorCalls++;
        return Response.json({error:{code:"ok"},data:{creator_username:"new_creator"}});
      }
      throw Error("Unexpected external request");
    };
    const result=await worker.fetch(request(city,`/tiktok/callback?code=fixture&state=${encodeURIComponent(state)}`),env);
    assert.equal(tokenCalls,1);
    return {result,creatorCalls};
  } finally {globalThis.fetch=orig;}
}

for(const city of ["la","nyc","miami"]){
  test(`${city}: default scope skips unapproved analytics; existing grants and explicit approval retain analytics`,async()=>{
    const worker=await workerFor(city);
    for(const [scopes,flag,expected] of [[POSTING,undefined,POSTING],[POSTING,"false",POSTING],[POSTING,"true",FULL],[FULL,undefined,FULL]]){
      const {env}=fixture(scopes,flag);
      const url=await redirect(worker,city,env);
      assert.deepEqual(url.searchParams.get("scope").split(","),expected);
    }
  });
  test(`${city}: status preserves posting, inbox, and full analytics distinctions`,async()=>{
    const worker=await workerFor(city);
    for(const [scope,posting,inbox,analytics] of [[POSTING,true,true,false],[FULL,true,true,true],[["user.info.basic","video.upload"],false,true,false]]){
      const {env}=fixture(scope);
      const response=await worker.fetch(request(city,"/tiktok/status"),env);
      const body=await response.json();
      assert.equal(response.status,200);
      assert.equal(body.authorized,true);
      assert.equal(body.posting_scopes_granted,posting);
      assert.equal(body.inbox_draft_scopes_granted,inbox);
      assert.equal(body.analytics_scope_granted,analytics);
      assert.equal(body.required_scopes_granted,posting&&analytics);
      assert.equal(body.analytics_scope_request_enabled,analytics);
      assert.ok(!JSON.stringify(body).includes("fixture-old-access"));
    }
  });
  test(`${city}: publishing-only OAuth succeeds without falsely granting analytics`,async()=>{
    const worker=await workerFor(city);
    const {env,kv}=fixture();
    const {result,creatorCalls}=await callback(worker,city,env,POSTING);
    assert.equal(result.status,302);
    assert.equal(creatorCalls,1);
    assert.equal(JSON.parse(kv.get("tiktok:tokens")).scope,POSTING.join(","));
    assert.equal(JSON.parse(kv.get("tiktok:creator")).creator_username,"new_creator");
    const body=await (await worker.fetch(request(city,"/tiktok/status"),env)).json();
    assert.equal(body.posting_scopes_granted,true);
    assert.equal(body.required_scopes_granted,false);
  });
  test(`${city}: incomplete posting, missing refresh token, or analytics downgrade cannot overwrite a stored grant`,async()=>{
    const worker=await workerFor(city);
    for(const [oldScopes,newScopes,omitRefresh] of [[POSTING,["user.info.basic"],false],[POSTING,POSTING,true],[FULL,POSTING,false]]){
      const {env,kv}=fixture(oldScopes);
      const before=kv.get("tiktok:tokens"), creator=kv.get("tiktok:creator");
      const {result,creatorCalls}=await callback(worker,city,env,newScopes,omitRefresh);
      assert.equal(result.status,400);
      assert.equal(creatorCalls,0);
      assert.equal(kv.get("tiktok:tokens"),before);
      assert.equal(kv.get("tiktok:creator"),creator);
    }
  });
  test(`${city}: explicitly approved full consent earns full-grant status only through returned scope`,async()=>{
    const worker=await workerFor(city);
    const {env}=fixture(POSTING,"true");
    const {result}=await callback(worker,city,env,FULL);
    assert.equal(result.status,302);
    const body=await (await worker.fetch(request(city,"/tiktok/status"),env)).json();
    assert.equal(body.required_scopes_granted,true);
    assert.equal(body.analytics_scope_granted,true);
  });
}
