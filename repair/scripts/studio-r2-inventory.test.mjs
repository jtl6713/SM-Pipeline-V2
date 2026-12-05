import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import worker from "./studio-r2-inventory.mjs";
globalThis.crypto??=webcrypto;
const token="fixture-token-012345678901234567890123456789";
const request=(cursor="",auth=true,method="GET")=>new Request("https://fixture.invalid/inventory?"+new URLSearchParams({cursor}),{method,headers:auth?{Authorization:"Bearer "+token}:{}});
test("metadata only, authenticated pagination, no key exposure",async()=>{
 const key="studio/previews/item4/private.jpg";
 const calls=[];
 const bucket={list:async o=>{calls.push(o);return o.cursor?{objects:[],truncated:false}:{objects:[{key,size:123,uploaded:new Date()}],truncated:true,cursor:"opaque"};},get:async()=>assert.fail("get"),delete:async()=>assert.fail("delete"),put:async()=>assert.fail("put")};
 const env={AUDIT_TOKEN:token,AUDIT_EXPIRES_AT:String(Date.now()+60000),AUDIT_BUCKET:bucket};
 assert.equal((await worker.fetch(request("",false),env)).status,403);
 assert.equal((await worker.fetch(request("",true,"DELETE"),env)).status,405);
 assert.equal((await worker.fetch(request(),{...env,AUDIT_EXPIRES_AT:String(Date.now()-1)})).status,403);
 assert.equal(calls.length,0);
 const first=await(await worker.fetch(request(),env)).json();
 assert.equal(first.rows[0].size,123);assert.match(first.rows[0].id,/^[a-f0-9]{64}$/);
 assert.equal(first.rows[0].role,"item4_protected");assert.equal(JSON.stringify(first).includes(key),false);
 assert.equal(first.next_cursor,"opaque");assert.equal(calls[0].limit,500);
 const second=await(await worker.fetch(request(first.next_cursor),env)).json();
 assert.equal(second.truncated,false);assert.equal(second.next_cursor,null);
});
test("missing or repeated continuation fails closed",async()=>{
 const env={AUDIT_TOKEN:token,AUDIT_EXPIRES_AT:String(Date.now()+60000),AUDIT_BUCKET:{list:async()=>({objects:[],truncated:true,cursor:"same"})}};
 assert.equal((await worker.fetch(request("same"),env)).status,502);
 assert.equal((await worker.fetch(request("x".repeat(8193)),env)).status,400);
});

test("health is authenticated, read-only and independent of bucket listing",async()=>{
 const env={AUDIT_TOKEN:token,AUDIT_EXPIRES_AT:String(Date.now()+60000),AUDIT_BUCKET:{list:async()=>assert.fail("health must not list")}};
 const health=(auth=true,method="GET")=>new Request("https://fixture.invalid/health",{method,headers:auth?{Authorization:"Bearer "+token}:{}});
 assert.equal((await worker.fetch(health(false),env)).status,403);
 assert.equal((await worker.fetch(health(true,"POST"),env)).status,405);
 assert.equal((await worker.fetch(health(),{...env,AUDIT_EXPIRES_AT:String(Date.now()-1)})).status,403);
 assert.deepEqual(await(await worker.fetch(health(),env)).json(),{ok:true,read_only:true,binding_available:true});
 assert.equal((await(await worker.fetch(health(),{...env,AUDIT_BUCKET:undefined})).json()).binding_available,false);
});
