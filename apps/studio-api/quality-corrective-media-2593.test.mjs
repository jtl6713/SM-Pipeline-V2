import test from "node:test";
import assert from "node:assert/strict";
import {correctiveMediaIdentity,serveCorrectiveAgentMedia,verifyHistoricalPreviewResponse} from "./quality-corrective-media-2593.mjs";
const id="recXlCf1u9NOY5TRK",job="job-20261122034621-5ec6d85a",key="studio/previews/"+id+"/jobs/"+job+".mp4";
const baseline={id:"output-uuid",airtable_record_id:id,output_number:11032,remotion_job_id:job,render_status:"Rendered",
 final_file_url:"https://drive.google.com/file/d/oldDriveID123/view",studio_preview_url:"https://media.chicagoshining.com/"+key,
 error_messages:{Final_File_ID:"oldDriveID123",Studio_Preview_R2_Key:key}};
const auth={qaAgent:true,user:{record_id:"service:studio-quality-agent"},githubRunId:"123",githubSha:"a".repeat(40)};
const route=kind=>new URL("https://studio.chicagoshining.com/api/internal/qa-agent/corrective-media/"+id+"/"+kind);
const env={STUDIO_MEDIA:{head:async()=>({size:11081477})}};
const respond=(_req,_env,body)=>Response.json(body);
test("canonical baseline can be independently read but never create a corrective QA observation",async()=>{
 const read=async()=>[baseline];const bytes=new Uint8Array(2000).buffer;
 const run=(kind,method="GET",authorization=auth)=>serveCorrectiveAgentMedia({request:new Request(route(kind),{method}),url:route(kind),env,authorization,respond,read,readBytes:async()=>bytes});
 const identity=await (await run("identity")).json();
 assert.equal(identity.identity.job_id,job);assert.equal(identity.identity.baseline,true);
 assert.equal(identity.identity.size_bytes,11081477);assert.equal(identity.identity.sha256,"9cca467903c02d4f7fd36496b0d4129c9ff2aab51c5fd12f522002558d4269b2");
 await assert.rejects(run("preview"),/Exact preview bytes unavailable/);
 await assert.rejects(run("observation","POST"),/Historical baseline/);
 await assert.rejects(run("identity","GET",{}),/Signed Quality Agent required/);
});
test("unknown historical, wrong R2 key, and changed revision fail closed",async()=>{
 await assert.rejects(correctiveMediaIdentity({},id,async()=>[{...baseline,remotion_job_id:"job-20261122034621-aaaaaaaa"}]),/binding/);
 await assert.rejects(correctiveMediaIdentity({},id,async()=>[{...baseline,error_messages:{...baseline.error_messages,Studio_Preview_R2_Key:"other"}}]),/binding/);
 let count=0;
 await assert.rejects(serveCorrectiveAgentMedia({request:new Request(route("preview")),url:route("preview"),env,authorization:auth,respond,
 read:async()=>[{...baseline,output_number:++count===1?11032:999}],readBytes:async()=>new Uint8Array(11081477).buffer}),/hash/);
});

test("historical fallback pins exact URL, size and hash; no receipt or fallback to a conflicting source",async()=>{
 let calls=0,driveCalls=0;
 const params={request:new Request(route("preview")),url:route("preview"),env:{STUDIO_MEDIA:{head:async()=>null}},authorization:auth,respond,read:async()=>[baseline],
  fetchHistorical:async(url,init)=>{calls++;assert.equal(url,"https://media.chicagoshining.com/"+key);assert.equal(init.redirect,"manual");return new Response(new Uint8Array(2000),{headers:{"Content-Type":"video/mp4","Content-Length":"2000"}});},
  fetchHistoricalDrive:async()=>{driveCalls++;throw Error("unexpected");}};
 await assert.rejects(serveCorrectiveAgentMedia(params),/size conflict/);
 assert.equal(calls,1);assert.equal(driveCalls,0);
 await assert.rejects(serveCorrectiveAgentMedia({...params,request:new Request(route("observation"),{method:"POST"}),url:route("observation")}),/Historical baseline/);
 assert.equal(calls,1);
});
test("bounded historical response verifies actual bytes, rejects short and corrupt media",async()=>{
 const data=new Uint8Array(2000).fill(17);
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),x=>x.toString(16).padStart(2,"0")).join("");
 const proof={size_bytes:2000,sha256:sha};
 const response=body=>new Response(body,{headers:{"Content-Type":"video/mp4"}});
 assert.deepEqual(new Uint8Array(await verifyHistoricalPreviewResponse(response(data),proof)),data);
 await assert.rejects(verifyHistoricalPreviewResponse(response(new Uint8Array(1999)),proof),/size conflict/);
 await assert.rejects(verifyHistoricalPreviewResponse(response(new Uint8Array(2001)),proof),/size conflict/);
 await assert.rejects(verifyHistoricalPreviewResponse(response(new Uint8Array(2000)),proof),/digest conflict/);
 assert.equal(await verifyHistoricalPreviewResponse(new Response(null,{status:404}),proof),null);
});

test("current signed corrective preview uses authenticated exact transport, rejects wrong bytes and stale identity",async()=>{
 const data=new Uint8Array(2000).fill(19);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),x=>x.toString(16).padStart(2,"0")).join("");
 const revision_id="95e073e5-08bc-4c4a-a46c-110350012593",newJob="job-20261212052921-67111f0d-9c5da83de9950ca0556c2a73f34811c1";
 const newKey="studio/previews/"+id+"/jobs/"+newJob+".mp4",preview="https://media.chicagoshining.com/"+newKey;
 const props={fps:30,durationInFrames:900};
 const terminal={ok:true,status:"completed",claim_id:revision_id,job_id:newJob,artifact:{sha256:hash,size_bytes:2000}};
 const row={...baseline,remotion_job_id:newJob,studio_preview_url:preview,do_not_publish:true,auto_publish_enabled:false,publish_status:"Not Ready",remotion_props:props,
  error_messages:{...baseline.error_messages,Studio_Preview_R2_Key:newKey,Studio_Scoped_Mix_4324:{corrective:true,state:"attached",revision_id,job_id:newJob},
   Studio_Media_Contract_Receipt_JSON:{version:1,job_id:newJob,drive_file_id:"oldDriveID123",preview_url:preview,sha256:hash,size_bytes:2000,
    renderer_terminal_proof:terminal,r2_preview_proof:{key:newKey,sha256:hash,size_bytes:2000}}}};
 const revision={revision_id,output_id:row.id,output_record_id:id,state:"attached",job_id:newJob,previous_job:job,payload:props,
  mix:{corrective:{plan:{payload:props,required_audio:{voiceover:true}}}},artifact_reservation:{job_id:newJob,drive_id:"oldDriveID123",sha256:hash,size_bytes:2000}};
 let calls=0;
 const args={request:new Request(route("preview")),url:route("preview"),env,authorization:auth,respond,
  read:async (_env,path)=>path.startsWith("platform_outputs?")?[row]:[revision],
  readBytes:async()=>{throw Error("direct historical reader must not be used");},
  readCorrectiveBytes:async(media,k,size)=>{calls++;assert.equal(media,env.STUDIO_MEDIA);assert.equal(k,newKey);assert.equal(size,2000);return data.buffer;}};
 const response=await serveCorrectiveAgentMedia(args);
 assert.equal(response.status,200);assert.equal(response.headers.get("X-Studio-QA-SHA256"),hash);
 assert.deepEqual(new Uint8Array(await response.arrayBuffer()),data);assert.equal(calls,1);
 await assert.rejects(serveCorrectiveAgentMedia({...args,readCorrectiveBytes:async()=>new Uint8Array(2000).buffer}),/hash/);
 let reads=0;
 await assert.rejects(serveCorrectiveAgentMedia({...args,read:async (_env,path)=>path.startsWith("platform_outputs?")?[{...row,output_number:++reads===1?11035:999}]:[revision]}),/revision changed/);
});
