import test from "node:test";
import assert from "node:assert/strict";
import {inspectSettledRenderClaim,inspectNextSettledRender,inspectNextSharedRender,sharedRenderQaPreferred} from "./quality-render-claim-4403.mjs";
const claim_id="30000000-0000-4000-8000-000000000001",output_id="10000000-0000-4000-8000-000000000001";
const job_id="job-20261209200000-12345678-1234567890abcdef1234567890abcdef";
const status_url="http://127.0.0.1:3333/status/"+job_id;
const filename="managed-v1-"+job_id+"-1234567890abcdef1234567890abcdef.mp4";
const render_url="http://127.0.0.1:3333/out/"+filename;
const bytes=new Uint8Array(5000).buffer;
const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
function sample(){
 const rec="rec00000000000001", key="studio/previews/"+rec+"/jobs/"+job_id+".mp4",preview="https://media.chicagoshining.com/"+key;
 const artifact={sha256:hash,size_bytes:5000};
 const terminal_proof={ok:true,schema:"studio.selected-photo-terminal.1",claim_id,job_id,filename,status:"completed",artifact};
 const c={claim_id,output_id,job_id,status_url,render_url,state:"settled",terminal_proof,artifact_reservation:{...artifact,drive_id:"drive123456789"}};
 const proof={version:1,job_id,...artifact,drive_file_id:c.artifact_reservation.drive_id,preview_url:preview,
  renderer_terminal_proof:terminal_proof,r2_preview_proof:{schema:"studio.r2-render-preview.1",key,...artifact},
  contract:{frames:300,fps:30,seconds:10,width:1080,height:1920,required_audio:{voiceover:false,music:false}},
  encoded:{width:1080,height:1920,duration_seconds:10,encoded_frames:300}};
 const o={id:output_id,airtable_record_id:rec,remotion_job_id:job_id,render_status:"Rendered",render_total_frames:300,
  remotion_props:{durationInFrames:300,fps:30,width:1080,height:1920},studio_preview_url:preview,
  final_file_url:"https://drive.google.com/file/d/"+c.artifact_reservation.drive_id+"/view",
  error_messages:{Studio_R4_Render_Claim_4403:{state:"settled",claim_id,job_id,status_url},Remotion_Status_URL:status_url,
  Render_Server_URL:render_url,Final_File_ID:c.artifact_reservation.drive_id,Studio_Preview_R2_Key:key,Studio_Media_Contract_Receipt_JSON:proof}};
 return {c,o,proof};
}
test("exact independent bytes verified, never creative approval",async()=>{
 const {c,o}=sample();const r=await inspectSettledRenderClaim(c,o,async()=>bytes);
 assert.equal(r.status,"technical_verified");assert.equal(r.publishing_authorized,false);assert.equal(r.creative_approval,false);
});
test("silent required audio, wrong source and modified bytes fail",async()=>{
 let {c,o,proof}=sample();proof.contract.required_audio.music=true;
 assert.equal((await inspectSettledRenderClaim(c,o,async()=>bytes)).reason,"encoded_receipt_conflict");
 ({c,o,proof}=sample());assert.equal((await inspectSettledRenderClaim(c,o,async()=>new Uint8Array(5000).fill(1).buffer)).reason,"preview_bytes_conflict");
});
test("missing bytes, superseded and terminal failures are not technical success",async()=>{
 let {c,o}=sample();assert.equal((await inspectSettledRenderClaim(c,o,async()=>null)).reason,"preview_verification_unavailable");
 o.remotion_job_id="new-job";assert.equal((await inspectSettledRenderClaim(c,o)).status,"superseded");
 ({c,o}=sample());c.terminal_proof.status="failed";c.terminal_proof.artifact=null;o.render_status="Failed";
 assert.equal((await inspectSettledRenderClaim(c,o)).status,"failure_observed");
});
test("bounded scanner uses exact CAS and honors governance",async()=>{
 const {c,o}=sample();let reads=[],writes=[];
 const read=async p=>{reads.push(p);return reads.length===1?[c]:[o]};
 const write=async(p,b)=>{writes.push({p,b});return {accepted:true,receipt:b.p_receipt}};
 assert.equal((await inspectNextSettledRender({read,write,readPreview:async()=>bytes})).status,"technical_verified");
 assert.equal(reads.length,2);assert.equal(writes.length,1);assert.deepEqual(writes[0].b.p_expected_output,o);
 assert.equal((await inspectNextSettledRender({read,write,healthy:()=>false})).status,"deferred");
 assert.equal(reads.length,2);
});

test("guarded and legacy scheduling both reach independent render QA under the same health fence",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
 const define=src.indexOf("const renderClaimQaHealthy=");
 const guarded=src.indexOf("if (windowsOutageGuardedScheduler()) {",define);
 const qa=src.indexOf("const receipt=await inspectNextSettledRender(",guarded);
 const recovery=src.indexOf("const result=await studioRecoverEmptyPlatformOutputCron(env,ctx);",qa);
 const legacy=src.indexOf("renderClaimQa: renderClaimQaHealthy() ? renderClaimQaOptions : null",recovery);
 assert.ok(define>=0&&guarded>define&&qa>guarded&&recovery>qa&&legacy>recovery);
 assert.match(src.slice(define,guarded),/STUDIO_CONCURRENT_RENDER_QA_ENABLED/);
 assert.match(src.slice(define,guarded),/!recoverySupabaseCircuitOpen\(\)/);
 assert.match(src.slice(guarded,qa),/if\(renderClaimQaHealthy\(\)\)/);
});

test("shared recipient QA independently reads exact bytes and never approves",async()=>{
 const {c,o,proof}=sample(),target_id="10000000-0000-4000-8000-000000000009";
 const d={...o,id:target_id,remotion_job_id:null,error_messages:{...o.error_messages,
  Studio_Shared_Render_Receipt_4403:{source_output_id:c.output_id,source_claim_id:c.claim_id,
    source_job_id:c.job_id,sha256:hash,preview_key:proof.r2_preview_proof.key,publishing_authorized:false}}};
 c.qa_checked_at="2026-12-09T00:00:00Z";c.qa_receipt={status:"technical_verified",preview_bytes_verified:true,sha256:hash,job_id:c.job_id};
 const q={target_id,source_claim_id:c.claim_id,source_id:c.output_id,target_snapshot:structuredClone(d)};
 let writes=[];
 const read=async path=>path.startsWith("studio_shared")?[q]:path.startsWith("studio_render_claims")?[c]:[d];
 const write=async(path,b)=>{writes.push(b);return {accepted:true,receipt:b.p_receipt}};
 let result=await inspectNextSharedRender({read,write,readPreview:async()=>bytes});
 assert.equal(result.status,"technical_verified");assert.equal(writes[0].p_receipt.creative_approval,false);
 assert.deepEqual(writes[0].p_expected_target,d);
 result=await inspectNextSharedRender({read,write,readPreview:async()=>new Uint8Array(5000).fill(1).buffer});
 assert.equal(result.reason,"shared_preview_bytes_conflict");
 d.music_url="https://example.invalid/new-audio.mp3";
 assert.equal((await inspectNextSharedRender({read,write,readPreview:async()=>bytes})).reason,"shared_target_changed");
 delete d.music_url;
 d.studio_preview_url="https://example.invalid/changed";
 assert.equal((await inspectNextSharedRender({read,write,readPreview:async()=>bytes})).reason,"shared_target_changed");
});

test("QA alternates shared and ordinary lanes, borrows an empty lane",async()=>{
 const {c,o}=sample();
 let reads=[];
 const read=async path=>{reads.push(path);return path.startsWith("studio_shared")?[]:path.startsWith("studio_render_claims")?[c]:[o]};
 const write=async(path,b)=>({accepted:true,receipt:b.p_receipt});
 assert.equal(sharedRenderQaPreferred(0),false);
 assert.equal(sharedRenderQaPreferred(300000),true);
 assert.equal(sharedRenderQaPreferred(600000),false);
 assert.equal((await inspectNextSettledRender({read,write,readPreview:async()=>bytes,preferShared:true})).status,"technical_verified");
 assert.match(reads[0],/^studio_shared/);assert.match(reads[1],/^studio_render_claims/);
 reads=[];
 assert.equal((await inspectNextSettledRender({read,write,readPreview:async()=>bytes})).status,"technical_verified");
 assert.match(reads[0],/^studio_render_claims/);
 assert.equal(reads.length,2);
});
test("lost marker is unverified, not proof of a superseding revision",async()=>{
 const {c,o}=sample();delete o.error_messages.Studio_R4_Render_Claim_4403;
 assert.equal((await inspectSettledRenderClaim(c,o)).reason,"terminal_receipt_conflict");
});

test('explicit memory failure is an actionable QA reason, not an automatic retry',async()=>{
 const {c,o}=sample();
 c.terminal_proof.status="failed";c.terminal_proof.artifact=null;c.terminal_proof.recovery_class="memory_exhausted";
 o.render_status="Failed";
 const q=await inspectSettledRenderClaim(c,o,async()=>{throw Error("failed jobs have no artifact")});
 assert.equal(q.status,"failure_observed");assert.equal(q.reason,"renderer_memory_exhausted");
 assert.equal(q.publishing_authorized,false);
});

test("3094 rechecks historical transient receipt, preserves exact old evidence in retry RPC",async()=>{
 const {c,o}=sample();c.qa_checked_at="2026-12-09T00:00:00Z";
 c.qa_receipt=await inspectSettledRenderClaim(c,o,async()=>null);
 const writes=[];
 const read=async path=>{assert.match(path,/^platform_outputs/);return [o]};
 const write=async(path,body)=>{
   writes.push({path,body});
   if(path.endsWith("qa_retry_candidate"))return c;
   return {accepted:true,receipt:body.p_receipt};
 };
 const r=await inspectNextSettledRender({read,write,readPreview:async()=>bytes,recovery:{enabled:true,mode:"retry"}});
 assert.equal(r.status,"technical_verified");
 assert.equal(writes.length,2);assert.equal(writes[1].path,"rpc/studio_3094_retry_qa");
 assert.deepEqual(writes[1].body.p_expected_qa,c.qa_receipt);
 assert.deepEqual(writes[1].body.p_expected_terminal,c.terminal_proof);
 assert.deepEqual(writes[1].body.p_expected_output,o);
 assert.equal(writes[1].body.p_receipt.creative_approval,false);
});
test("3094 releases only exact independently verified system recovery output after cover check and readback",async()=>{
 const {c,o}=sample();
 Object.assign(o,{do_not_publish:true,publish_hold_source:"pipeline",publish_hold_actor:"system",
 publish_hold_reason:"Recovery fanout requires separate safety verification before publishing.",
 output_status:"Ready for Review",publish_status:"Not Ready",auto_publish_enabled:false,
 thumbnail_url:"https://media.chicagoshining.com/cover.jpg",output_caption:"A caption"});
 const receipt=await inspectSettledRenderClaim(c,o,async()=>bytes);
 const {releaseVerifiedRecoveryReview}=await import("./quality-render-claim-4403.mjs");
 let calls=0;
 const read=async()=>[{id:o.id,do_not_publish:false,publish_hold_release_actor:"quality-agent-3094",publish_hold_released_at:"2026-12-13T00:00:00Z",
 error_messages:{SM_3094_Verified_Review_Release:{claim_id:c.claim_id}}}];
 const write=async(path,body)=>{calls++;assert.equal(path,"rpc/studio_3094_release_verified_review");assert.deepEqual(body.p_expected_output,o);return {accepted:true,output_id:o.id}};
 const fetcher=async()=>new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"image/jpeg"}});
 const opts={read,write,row:o,receipt,claimId:c.claim_id,fetcher};
 assert.equal((await releaseVerifiedRecoveryReview({...opts,row:{...o,publish_hold_source:"operator"}})).status,"not_eligible");
 assert.equal((await releaseVerifiedRecoveryReview({...opts,receipt:{...receipt,preview_bytes_verified:false}})).status,"not_eligible");
 assert.equal((await releaseVerifiedRecoveryReview({...opts,fetcher:async()=>new Response(null,{status:404})})).status,"cover_unverified");
 assert.equal(calls,0);
 assert.equal((await releaseVerifiedRecoveryReview(opts)).status,"released_for_review");assert.equal(calls,1);
});
test("3094 independently rechecks existing positive QA without rewriting the receipt",async()=>{
 const {c,o}=sample();c.qa_receipt=await inspectSettledRenderClaim(c,o,async()=>bytes);
 const writes=[];
 const result=await inspectNextSettledRender({read:async()=>[o],write:async(path,body)=>{writes.push(path);return c},
  readPreview:async()=>bytes,recovery:{enabled:true,mode:"verified"}});
 assert.equal(result.status,"technical_verified");
 assert.deepEqual(writes,["rpc/studio_3094_verified_review_candidate"]);
});

test("missing legacy narration URL alone cannot invalidate exact finished narration media",async()=>{
 const {c,o,proof}=sample();
 const url="https://fixture.invalid/narration.mp3";
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(url))),b=>b.toString(16).padStart(2,"0")).join("");
 o.remotion_props.voiceover={url,volume:1};
 delete o.error_messages.Voiceover_URL;
 o.do_not_publish=true;o.publish_hold_reason="Voiceover URL missing; repair before rendering.";
 proof.contract.required_audio.voiceover=true;
 proof.contract.input_source_hashes={voiceover:sha};
 Object.assign(proof.encoded,{audio_streams:1,peak_db:-2,mean_db:-16});
 assert.equal((await inspectSettledRenderClaim(c,o,async()=>bytes)).status,"technical_verified");
 proof.encoded.mean_db=-60;
 assert.equal((await inspectSettledRenderClaim(c,o,async()=>bytes)).reason,"encoded_receipt_conflict");
 proof.encoded.mean_db=-16;
 o.remotion_props.voiceover.url="https://fixture.invalid/wrong.mp3";
 assert.equal((await inspectSettledRenderClaim(c,o,async()=>bytes)).reason,"encoded_receipt_conflict");
});
