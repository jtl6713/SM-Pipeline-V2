import test from "node:test";
import assert from "node:assert/strict";
import {handle} from "./issue2593-qa-bridge.mjs";
const token="a".repeat(64),id="recXlCf1u9NOY5TRK",route="/api/factory/outputs/"+id+"/preview";
const req=(path=route,options={})=>new Request("https://bridge.example"+path,{...options,headers:{Authorization:"Bearer "+token,...options.headers}});
function fixture(response){const requests=[];return {requests,env:{QA_TOKEN:token,QA_EXPIRES:"2000",QA_ACTOR:"fixed-owner@example.invalid",STUDIO_API:{fetch:async r=>{requests.push(r);return response();}}}};}
test("fixed identity, read-only exact route, expiry and unauthorized requests",async()=>{
 const f=fixture(()=>new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"video/mp4","Content-Length":"3"}}));
 assert.equal((await handle(req(route,{headers:{"Cf-Access-Authenticated-User-Email":"untrusted"}}),f.env,1000)).status,200);
 assert.equal(f.requests[0].headers.get("Cf-Access-Authenticated-User-Email"),f.env.QA_ACTOR);
 assert.equal(f.requests[0].headers.get("Authorization"),null);
 for(const [r,t,status] of [[req(route,{headers:{Authorization:"Bearer wrong"}}),1000,403],[req(),2000,403],[req(route,{method:"POST"}),1000,405],[req("/api/factory/outputs/recZZZZZZZZZZZZZZ/preview"),1000,404],[req(route+"?foo=1"),1000,404],[req(route,{headers:{Range:"bytes=1-2"}}),1000,400]])assert.equal((await handle(r,f.env,t)).status,status);
 assert.equal(f.requests.length,1);
});
test("rejects upstream redirects and HTML, verifies range shape",async()=>{
 for(const response of [()=>new Response(null,{status:302,headers:{Location:"https://other.example"}}),()=>new Response("HTML",{headers:{"Content-Type":"text/html","Content-Length":"4"}}),()=>new Response(null,{status:403})]){
  const f=fixture(response);assert.equal((await handle(req(),f.env,1000)).status,502);
 }
 const f=fixture(()=>new Response(new Uint8Array([1]),{status:206,headers:{"Content-Type":"video/mp4","Content-Length":"1","Content-Range":"bytes 0-0/3000"}}));
 const r=await handle(req(route,{headers:{Range:"bytes=0-0"}}),f.env,1000);assert.equal(r.status,206);assert.equal(r.headers.get("Content-Range"),"bytes 0-0/3000");
});
test("desk verifies canonical Supabase and redacts every unrelated output",async()=>{
 const f=fixture(()=>Response.json({ok:true,read_source:"supabase",lanes:{needs_eyes:[{id,output_id:11032,profile_id:"recT2rbKX3MF7cVFU",can_preview:true,can_approve:false,can_retry:false,can_publish:false,creative_qa_hold:true,review_package_ready:false,secret:"do not return"},{id:"recZZZZZZZZZZZZZZ",output_id:3}]}}));
 const r=await handle(req("/api/factory/desk"),f.env,1000);const d=await r.json();assert.equal(d.lanes.needs_eyes.length,1);assert.equal(d.lanes.needs_eyes[0].secret,undefined);assert.equal(d.lanes.needs_eyes[0].can_approve,false);assert.equal(d.lanes.needs_eyes[0].creative_qa_hold,true);
 const bad=fixture(()=>Response.json({ok:true,read_source:"airtable"}));assert.equal((await handle(req("/api/factory/desk"),bad.env,1000)).status,502);
});
