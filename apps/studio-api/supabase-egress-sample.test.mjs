import test from "node:test";
import assert from "node:assert/strict";
import {buildSupabaseEgressSample,makeSupabaseEgressSampler} from "./supabase-egress-sample.mjs";
const input={url:"https://private.example/rest/v1/platform_outputs?select=id,error_messages&output_title=eq.secret-value&limit=2",
 method:"GET",response:new Response(null,{status:200,headers:{"content-length":"3"}}),
 text:"[\"é\"]",parsed:["é"]};
test("sample reports decoded bytes separately from header, no raw filters/body/hostname",()=>{
 const item=buildSupabaseEgressSample(input);
 assert.equal(item.endpoint,"platform_outputs");
 assert.equal(item.rows,1);
 assert.equal(item.decoded_utf8_bytes,6);
 assert.equal(item.decoded_utf16_units,5);
 assert.equal(item.reported_content_length,3);
 assert.equal(item.limit,2);
 assert.match(item.projection,/^projected:[0-9a-f]{8}$/);
 const encoded=JSON.stringify(item);
 for(const secret of ["secret-value","private.example","output_title","error_messages","é"])assert.ok(!encoded.includes(secret));
 assert.equal(buildSupabaseEgressSample({...input,url:"https://private.example/rest/v1/unknown_sensitive_table?select=*"}).endpoint,"other");
 assert.equal(buildSupabaseEgressSample({...input,url:"https://private.example/auth/v1/token"}),null);
});
test("large responses avoid a duplicate allocation; unknown byte count is not zero",()=>{
 const large="x".repeat(1024*1024+1);
 const item=buildSupabaseEgressSample({...input,text:large,response:new Response(null)});
 assert.equal(item.decoded_utf8_bytes,null);
 assert.equal(item.decoded_utf16_units,large.length);
 assert.equal(item.reported_content_length,null);
});
test("sampling cap and opt-out are bounded; no timer, I/O, or throwing logger affects caller",()=>{
 let clock=0,r=0.5;const entries=[];
 const observe=makeSupabaseEgressSampler({random:()=>r,now:()=>clock,log:x=>entries.push(x)});
 observe({},input);assert.equal(entries.length,0);
 r=0;
 observe({STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED:"false"},input);assert.equal(entries.length,0);
 for(let i=0;i<100;i++)observe({},input);
 assert.equal(entries.length,20);
 clock=60000;observe({},input);assert.equal(entries.length,21);
 const bad=makeSupabaseEgressSampler({random:()=>0,log:()=>{throw Error("log unavailable");}});
 assert.doesNotThrow(()=>bad({},input));assert.doesNotThrow(()=>bad({},null));
});
