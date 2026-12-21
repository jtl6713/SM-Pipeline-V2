import test from "node:test";
import assert from "node:assert/strict";
import {narrationAgentPath,serveNarrationAgentMedia} from "./quality-narration-4891.mjs";
const rid="recnRiEibzoPjGorD",revision="cccccccc-cccc-4ccc-8ccc-cccccccccccc",job="job-20261219000000-aabbccdd-1234567890abcdef1234567890abcdef";
const bytes=new Uint8Array(12345).fill(42),sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
const route="narration-4891/"+rid+"/"+revision+"/";
const auth={qaAgent:true,user:{record_id:"service:studio-quality-agent"},githubRunId:"456",githubSha:"a".repeat(40)};
function fixture(){
 let state="awaiting_qa",technical=null,creative=null; const calls=[];
 const intent={caption:"Little Tokyo in Los Angeles",hashtags:"#LosAngeles",narration:"Walk through Little Tokyo."};
 const identity=()=>({verified:true,revision_id:revision,output_record_id:rid,output_number:12977,state,frames:300,fps:30,intent,
 publishing_authorized:false,binding:{job_id:job,claim_id:revision},reservation:{sha256:sha,size_bytes:bytes.length,drive_id:"drive_example_123"},
 artifact:{drive_id:"drive_example_123",drive_verified:true,r2:{key:"studio/previews/"+rid+"/jobs/"+job+".mp4",sha256:sha,size_bytes:bytes.length},
 terminal:{job_id:job,claim_id:revision}},technical_qa:technical,creative_qa:creative});
 async function read(env,path,options){calls.push(path);
  if(path.endsWith("render_receipt"))return identity();
  if(path.endsWith("advance_render")){
   const {p_phase,p_evidence}=options.body;state=p_phase;
   if(state==="technical_verified")technical=p_evidence;else creative=p_evidence;
   return {accepted:true,receipt:p_evidence};
  }
  if(path.endsWith("complete_render")){state="completed";return {accepted:true,state,publishing_authorized:false};}
  assert.fail("unexpected canonical query");
 }
 const serve=(kind,body,authorization=auth,readBytes=async()=>bytes.buffer)=>{
  const url=new URL("https://studio.example/api/internal/qa-agent/"+route+kind);
  return serveNarrationAgentMedia({request:new Request(url,{method:body?"POST":"GET",headers:{ "Content-Type":"application/json"},body:body?JSON.stringify(body):undefined}),
   url,env:{STUDIO_MEDIA:{}},authorization,respond:(rq,e,x)=>x,read,readBytes});
 };
 return {serve,calls,intent};
}
const technical={revision_id:revision,job_id:job,sha256:sha,size_bytes:12345,decode_ok:true,audio_streams:1,width:1080,height:1920,duration_seconds:10,integrated_lufs:-16,true_peak_db:-1};
test("exact signed QA route; no arbitrary record or method",async()=>{
 assert.equal(narrationAgentPath("GET",route+"preview"),true);
 assert.equal(narrationAgentPath("GET","narration-4891/rec00000000000000/"+revision+"/preview"),false);
 assert.equal(narrationAgentPath("POST",route+"preview"),false);
 const f=fixture();
 await assert.rejects(()=>f.serve("identity",null,{}),/Signed/);
 const r=await f.serve("preview");assert.equal(r.headers.get("X-Studio-QA-SHA256"),sha);
 assert.equal(f.calls.length,1);
 await assert.rejects(()=>f.serve("preview",null,auth,async()=>new Uint8Array(12345).buffer),/bytes conflict/);
});
test("technical evidence alone cannot finalize; separate reviewed creative/caption run does",async()=>{
 const f=fixture();
 await assert.rejects(()=>f.serve("observation",{...technical,duration_seconds:11}),/invalid/);
 const tech=await f.serve("observation",technical);assert.equal(tech.creative_approval,false);
 assert.equal(f.calls.some(x=>x.endsWith("complete_render")),false);
 const intent_sha256=Object.fromEntries(await Promise.all(Object.entries(f.intent).map(async ([k,v])=>[k,Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,"0")).join("")])));
 const review={revision_id:revision,job_id:job,sha256:sha,technical_run_id:"456",assessment_method:"reviewed_actual_audio_visual_and_copy_inspection",
 intent_sha256,audio_verified:true,visual_verified:true,source_order_verified:true,watermark_verified:true,caption_verified:true,location_verified:true,
 audio_notes:"Exact Los Angeles narration confirmed.",visual_notes:"Exact Little Tokyo photos and watermark confirmed.",caption_notes:"Exact caption and hashtags align with location.",evidence_reference:"https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/456"};
 await assert.rejects(()=>f.serve("creative-observation",review),/independent/);
 await assert.rejects(()=>f.serve("creative-observation",{...review,intent_sha256:{...intent_sha256,caption:"0".repeat(64)}},{...auth,githubRunId:"789"}),/copy identity/);
 const done=await f.serve("creative-observation",review,{...auth,githubRunId:"789"});
 assert.equal(done.factory_verified,true);assert.equal(done.publishing_authorized,false);
});
