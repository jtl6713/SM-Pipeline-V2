import test from "node:test";
import assert from "node:assert/strict";
import {correctiveMediaIdentity,serveCorrectiveAgentMedia} from "./quality-corrective-media-2593.mjs";
const id="recXlCf1u9NOY5TRK",job="job-20261122034621-5ec6d85a",key="studio/previews/"+id+"/jobs/"+job+".mp4";
const baseline={id:"output-uuid",airtable_record_id:id,output_number:11032,remotion_job_id:job,render_status:"Rendered",
 final_file_url:"https://drive.google.com/file/d/oldDriveID123/view",studio_preview_url:"https://media.chicagoshining.com/"+key,
 error_messages:{Final_File_ID:"oldDriveID123",Studio_Preview_R2_Key:key}};
const auth={qaAgent:true,user:{record_id:"service:studio-quality-agent"},githubRunId:"123",githubSha:"a".repeat(40)};
const route=kind=>new URL("https://studio.chicagoshining.com/api/internal/qa-agent/corrective-media/"+id+"/"+kind);
const env={STUDIO_MEDIA:{head:async()=>({size:2000})}};
const respond=(_req,_env,body)=>Response.json(body);
test("canonical baseline can be independently read but never create a corrective QA observation",async()=>{
 const read=async()=>[baseline];const bytes=new Uint8Array(2000).buffer;
 const run=(kind,method="GET",authorization=auth)=>serveCorrectiveAgentMedia({request:new Request(route(kind),{method}),url:route(kind),env,authorization,respond,read,readBytes:async()=>bytes});
 const identity=await (await run("identity")).json();
 assert.equal(identity.identity.job_id,job);assert.equal(identity.identity.baseline,true);
 const preview=await run("preview");assert.equal(preview.status,200);assert.equal((await preview.arrayBuffer()).byteLength,2000);assert.match(preview.headers.get("X-Studio-QA-SHA256"),/^[a-f0-9]{64}$/);
 await assert.rejects(run("observation","POST"),/Historical baseline/);
 await assert.rejects(run("identity","GET",{}),/Signed Quality Agent required/);
});
test("unknown historical, wrong R2 key, and changed revision fail closed",async()=>{
 await assert.rejects(correctiveMediaIdentity({},id,async()=>[{...baseline,remotion_job_id:"job-20261122034621-aaaaaaaa"}]),/binding/);
 await assert.rejects(correctiveMediaIdentity({},id,async()=>[{...baseline,error_messages:{...baseline.error_messages,Studio_Preview_R2_Key:"other"}}]),/binding/);
 let count=0;
 await assert.rejects(serveCorrectiveAgentMedia({request:new Request(route("preview")),url:route("preview"),env,authorization:auth,respond,
 read:async()=>[{...baseline,output_number:++count===1?11032:999}],readBytes:async()=>new Uint8Array(2000).buffer}),/changed/);
});
