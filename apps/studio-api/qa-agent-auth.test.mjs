import test from "node:test";
import assert from "node:assert/strict";
import {allowedAgentPath,verifyAgentToken,AUDIENCE,AGENT_ID} from "./qa-agent-auth.mjs";
const now=1800000000;
const pair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const jwk={...await crypto.subtle.exportKey("jwk",pair.publicKey),kid:"test",alg:"RS256",use:"sig"};
const b64=v=>Buffer.from(v).toString("base64url");
const claims={iss:"https://token.actions.githubusercontent.com",aud:AUDIENCE,repository:"jtl6713/SM-Pipeline-V2",repository_id:"1335054031",repository_owner_id:"25847363",ref:"refs/heads/main",workflow_ref:"jtl6713/SM-Pipeline-V2/.github/workflows/studio-qa-agent.yml@refs/heads/main",event_name:"push",run_id:"123",sha:"a".repeat(40),iat:now-1,nbf:now-1,exp:now+299};
const make=async (patch={},header={})=>{
 const data=b64(JSON.stringify({alg:"RS256",kid:"test",...header}))+"."+b64(JSON.stringify({...claims,...patch}));
 return data+"."+b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",pair.privateKey,Buffer.from(data)));
};
const options={now,fetchKeys:async url=>{assert.equal(url,"https://token.actions.githubusercontent.com/.well-known/jwks");return Response.json({keys:[jwk]});}};
test("signed exact repository, main and workflow identity accepted",async()=>{
 const actor=await verifyAgentToken(await make(),options);
 assert.equal(actor.user.record_id,AGENT_ID);assert.equal(actor.githubRunId,"123");
});
test("all wrong identity, event, audience and expiry claims fail closed",async()=>{
 for(const patch of [{iss:"https://bad.example"},{aud:"wrong"},{repository_id:"1"},{repository_owner_id:"1"},{repository:"other/repo"},{ref:"refs/heads/feature"},{workflow_ref:"wrong"},{event_name:"pull_request"},{exp:now},{nbf:now+60},{iat:now-601},{exp:now+601}]){
  const token=await make(patch);await assert.rejects(()=>verifyAgentToken(token,options),e=>e.status===403);
 }
 for(const header of [{alg:"none"},{kid:"wrong"},{jku:"https://bad.example"}]){
  const token=await make({},header);await assert.rejects(()=>verifyAgentToken(token,options),e=>e.status===403);
 }
 const token=await make();const parts=token.split(".");parts[2]=b64(new Uint8Array(256));
 await assert.rejects(()=>verifyAgentToken(parts.join("."),options),e=>e.status===403);
});
test("exact route allowlist cannot approve, waive, finalize, repair or publish",()=>{
 const run="runs/qa-"+"a".repeat(36);
 for(const p of ["runs",run+"/results",run+"/execute/QA-DIAG-001"])assert.ok(allowedAgentPath("POST",p));
 for(const p of [run+"/approvals",run+"/waivers",run+"/finalize","quality-native-repair/run","../operations/publish",run+"/execute/QA-PUBLISH-001"])assert.equal(allowedAgentPath("POST",p),false);
 assert.equal(allowedAgentPath("DELETE",run),false);
});


test("native fetch retains the global receiver; signing-key outages fail closed",async()=>{
 const original=globalThis.fetch;
 const token=await make();
 try{
  globalThis.fetch=async function(url){
   assert.equal(this,globalThis);
   assert.equal(url,"https://token.actions.githubusercontent.com/.well-known/jwks");
   return Response.json({keys:[jwk]});
  };
  assert.equal((await verifyAgentToken(token,{now})).user.record_id,AGENT_ID);
  globalThis.fetch=async function(){throw new TypeError("transport unavailable");};
  await assert.rejects(()=>verifyAgentToken(token,{now}),e=>e.status===503);
  await assert.rejects(()=>verifyAgentToken("not-a-token",{now}),e=>e.status===403);
 }finally{globalThis.fetch=original;}
});
