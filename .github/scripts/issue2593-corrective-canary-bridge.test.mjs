import test from "node:test";import assert from "node:assert/strict";
import {handle} from "./issue2593-corrective-canary-bridge.mjs";
const token="a".repeat(64),canary="rec41qXdPgUTOF3p9",revision="95e073e5-08bc-4c4a-a46c-110350002593",job="job-20261122042645-03be763f",music="979d3a4d-6b3c-4bf1-a2a1-b8ebf069eab9";
const request=(path,method="GET",body,auth=token)=>new Request("https://bridge.example"+path,{method,body,headers:{Authorization:"Bearer "+auth}});
function fixture({gate=true,safe=true,existing=false}={}){
 const calls=[];let saved=existing;
 const env={QA_TOKEN:token,QA_EXPIRES:"2000",QA_ACTOR:"fixed@example.invalid",STUDIO_API:{fetch:async req=>{
  assert.equal(req.headers.get("Cf-Access-Authenticated-User-Email"),"fixed@example.invalid");
  assert.equal(req.headers.get("Authorization"),null);
  const path=new URL(req.url).pathname;
  if(path==="/api/factory/desk")return Response.json({ok:true,read_source:"supabase",lanes:{manual:[{id:canary,output_id:11035,creative_qa_hold:true,can_preview:true,can_approve:!safe,can_retry:false,can_publish:false,review_package_ready:false,do_not_publish:true,output_status:"Approved for Publishing"}]}});
  assert.equal(path,"/api/outputs/"+canary+"/creative/review");
  const body=await req.json();calls.push(body);
  const base={ok:true,output_record_id:canary,revision_id:revision};
  if(body.action==="check_audio_mix_single")return Response.json({ok:true,receipt:saved?{output_record_id:canary,revision_id:revision,state:"accepted"}:null});
  if(body.action==="corrective_remix_options")return Response.json({...base,eligible:true,expected_job_id:job,expected_updated_at:"2026-12-11T16:40:11Z",narration_available:true,music:[{id:music,rights:"Licensed",duration_seconds:129}],clips:[],release_enabled:gate});
  if(body.action==="plan_corrective_remix_single")return Response.json({...base,expected_job_id:job,source_corrections:[],required_audio:{music:true,voiceover:true},fresh_human_review_required:true,publication_authorized:false,release_enabled:gate});
  assert.equal(body.action,"apply_corrective_remix_single");assert.equal(body.revision_id,revision);assert.equal(body.expected_job_id,job);assert.equal(body.music_asset_id,music);assert.deepEqual(body.restore_original_clip_ids,[]);
  saved=true;return Response.json({...base,accepted:true});
 }}};
 return {env,calls};
}
test("exact canary accepts once only after options, safe Factory card, plan and receipt",async()=>{
 const {env,calls}=fixture();
 const r=await handle(request("/accept","POST"),env,1000);assert.equal(r.status,200);const d=await r.json();assert.equal(d.state,"accepted");assert.equal(d.publication_authorized,false);assert.equal(d.existing,false);
 assert.equal(calls.filter(c=>c.action==="apply_corrective_remix_single").length,1);
 const replay=await(await handle(request("/accept","POST"),env,1000)).json();assert.equal(replay.existing,true);assert.equal(calls.filter(c=>c.action==="apply_corrective_remix_single").length,1);
});
test("denied token, supplied body, arbitrary route, stale gate and unsafe card never write",async()=>{
 for(const [f,r,now] of [[fixture(),request("/accept","POST",undefined,"wrong"),1000],[fixture(),request("/accept","POST","{}"),1000],[fixture(),request("/accept","POST"),2000],[fixture(),request("/accept?output=11036","POST"),1000],[fixture({gate:false}),request("/accept","POST"),1000],[fixture({safe:false}),request("/accept","POST"),1000]]){
 const result=await handle(r,f.env,now);assert.notEqual(result.status,200);assert.equal(f.calls.filter(c=>c.action==="apply_corrective_remix_single").length,0);
 }
});

test("Cloudflare zero-byte non-null POST stream is not a caller payload",async()=>{
 const {env,calls}=fixture();
 const empty=new Request("https://bridge.example/accept",{method:"POST",body:new Uint8Array(0),headers:{Authorization:"Bearer "+token,"Content-Length":"0"}});
 assert.notEqual(empty.body,null);
 const r=await handle(empty,env,1000);assert.equal(r.status,200);
 assert.equal(calls.filter(x=>x.action==="apply_corrective_remix_single").length,1);
 const other=fixture(),bad=new Request("https://bridge.example/accept",{method:"POST",body:new Uint8Array([1]),headers:{Authorization:"Bearer "+token,"Content-Length":"0"}});
 assert.equal((await handle(bad,other.env,1000)).status,405);
 assert.equal(other.calls.length,0);
});

test("RPC rejection diagnostic returns SQLSTATE only, never raw private details",async()=>{
 const {env}=fixture(),upstream=env.STUDIO_API.fetch;
 env.STUDIO_API.fetch=async req=>{
  if(req.method==="POST"&&(await req.clone().json()).action==="apply_corrective_remix_single")
   return Response.json({ok:false,error:'Supabase POST https://example.supabase.co/rest/v1/rpc/studio_2593_accept_corrective_remix failed 400: {"code":"P0001","message":"corrective admission readback failed","details":"PRIVATE raw metadata"}'},{status:400});
  return upstream(req);
 };
 const r=await handle(request("/accept","POST"),env,1000),d=await r.json();
 assert.equal(r.status,502);assert.equal(d.reason,"studio_http_400_sqlstate_P0001_admission_readback");
 assert.doesNotMatch(JSON.stringify(d),/PRIVATE|example.supabase/);
});
