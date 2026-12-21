// Exact independently signed #4891 replacement-artifact QA.
// No arbitrary URL, discovery query, publish/approval action or raw render payload.
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {readQualityFactoryPreview} from "./quality-factory-handoff-cron.mjs";
const RECORDS=new Set(["recnRiEibzoPjGorD","reclzyAJvjBppnBeQ","recHsXbr3d6Hf9XBH","recCVgxxVgphRfGED",
 "recd8QxtBZwt8BI6F","recyvYL3VEw8h7BIT","recAmnTDNQLWrGXIQ","recvrFCBp7mEiwP6k","recjgrQMUF6hq7vQU"]);
const PATH=/^narration-4891\/(rec[A-Za-z0-9]{14})\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\/(identity|preview|observation|creative-observation)$/;
const SHA=/^[a-f0-9]{64}$/;
const JOB=/^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
const MAX=32*1024*1024;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
export function narrationAgentPath(method,path){
 const m=PATH.exec(path);
 return !!m&&RECORDS.has(m[1])&&((method==="GET"&&["identity","preview"].includes(m[3]))||
 (method==="POST"&&["observation","creative-observation"].includes(m[3])));
}
const post=(read,env,name,body)=>read(env,"rpc/"+name,{method:"POST",headers:{Prefer:"return=representation"},body});
async function identity(read,env,record,revision){
 const r=await post(read,env,"studio_4891_render_receipt",{p_revision:revision});
 const b=r?.binding,a=r?.artifact,res=r?.reservation,job=b?.job_id,key="studio/previews/"+record+"/jobs/"+job+".mp4";
 if(r?.verified!==true||r.output_record_id!==record||r.revision_id!==revision||
 !["awaiting_qa","technical_verified","creative_verified","completed"].includes(r.state)||
 r.publishing_authorized!==false||!JOB.test(job||"")||b.claim_id!==revision||
 !SHA.test(res?.sha256||"")||!Number.isSafeInteger(res?.size_bytes)||res.size_bytes<=1000||res.size_bytes>MAX||
 a?.r2?.key!==key||a.r2.sha256!==res.sha256||a.r2.size_bytes!==res.size_bytes||
 a.drive_id!==res.drive_id||a.drive_verified!==true||a.terminal?.job_id!==job||a.terminal?.claim_id!==revision||
 !Number.isSafeInteger(r.frames)||!Number.isSafeInteger(r.fps)||r.frames<=0||r.fps<=0||
 !["caption","hashtags","narration"].every(k=>typeof r.intent?.[k]==="string"&&r.intent[k].length>0))
   fail(409,"Exact narration correction media identity unverified");
 return {revision_id:revision,output_record_id:record,output_number:r.output_number,job_id:job,
   sha256:res.sha256,size_bytes:res.size_bytes,preview_key:key,expected_duration:r.frames/r.fps,
   intent:r.intent,state:r.state,technical_qa:r.technical_qa,creative_qa:r.creative_qa,publishing_authorized:false};
}
const technicalKeys="audio_streams,decode_ok,duration_seconds,height,integrated_lufs,job_id,revision_id,sha256,size_bytes,true_peak_db,width";
const creativeKeys="assessment_method,audio_notes,audio_verified,caption_notes,caption_verified,evidence_reference,intent_sha256,job_id,location_verified,revision_id,sha256,source_order_verified,technical_run_id,visual_notes,visual_verified,watermark_verified";
const sameFields=(actual,expected)=>Object.keys(expected).every(k=>typeof expected[k]==='object'&&expected[k]!==null?actual?.[k]&&sameFields(actual[k],expected[k]):actual?.[k]===expected[k]);
export async function serveNarrationAgentMedia({request,url,env,authorization,respond,read=supabaseRest,readBytes=readQualityFactoryPreview}){
 if(authorization?.qaAgent!==true||authorization?.user?.record_id!=="service:studio-quality-agent"||
 !/^\d{1,20}$/.test(authorization.githubRunId||"")||! /^[a-f0-9]{40}$/.test(authorization.githubSha||""))
   fail(403,"Signed Quality Agent required");
 if(url.search||url.hash)fail(400,"Exact QA route required");
 const path=url.pathname.slice("/api/internal/qa-agent/".length),m=PATH.exec(path);
 if(!m||!narrationAgentPath(request.method,path))fail(403,"QA operation denied");
 const [,record,revision,kind]=m;
 const i=await identity(read,env,record,revision);
 if(kind==="identity")return respond(request,env,{ok:true,identity:i});
 if(kind==="preview"){
   // This independently hashes the exact R2 bytes. No general CDN URL or
   // caller-controlled Drive ID; no additional database query is necessary.
   const bytes=await readBytes(env.STUDIO_MEDIA,i.preview_key,i.size_bytes);
   if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==i.size_bytes||await digest(bytes)!==i.sha256)
     fail(409,"Exact narration preview bytes conflict");
   return new Response(bytes,{headers:{"Content-Type":"video/mp4","Content-Length":String(i.size_bytes),
     "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Studio-QA-SHA256":i.sha256}});
 }
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))fail(415,"JSON required");
 const raw=await request.text();if(raw.length>8000)fail(413,"Observation exceeds budget");
 let x;try{x=JSON.parse(raw);}catch{fail(400,"Invalid observation");}
 if(!x||x.revision_id!==revision||x.job_id!==i.job_id||x.sha256!==i.sha256)fail(409,"Observation identity changed");
 const creative=kind==="creative-observation";
 if(creative){
   const t=i.technical_qa;
   const intentHashes=Object.fromEntries(await Promise.all(["caption","hashtags","narration"].map(async k=>[k,await digest(new TextEncoder().encode(i.intent[k]))])));
   if(!x.intent_sha256||Object.keys(x.intent_sha256).length!==3||!sameFields(x.intent_sha256,intentHashes))fail(409,"Reviewed copy identity changed");
   if(Object.keys(x).sort().join(",")!==creativeKeys||!t||x.technical_run_id!==t.github_run_id||
    authorization.githubRunId===t.github_run_id||x.assessment_method!=="reviewed_actual_audio_visual_and_copy_inspection"||
    !["audio_verified","visual_verified","source_order_verified","watermark_verified","caption_verified","location_verified"].every(k=>x[k]===true)||
    !["audio_notes","visual_notes","caption_notes"].every(k=>typeof x[k]==="string"&&x[k].trim().length>=20&&x[k].length<=1500)||
    x.evidence_reference!=="https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/"+t.github_run_id)
      fail(409,"Reviewed independent creative and caption observation required");
 }else if(Object.keys(x).sort().join(",")!==technicalKeys||x.decode_ok!==true||x.audio_streams!==1||x.width!==1080||x.height!==1920||
   x.size_bytes!==i.size_bytes||!Number.isFinite(x.duration_seconds)||Math.abs(x.duration_seconds-i.expected_duration)>.08||
   !Number.isFinite(x.integrated_lufs)||x.integrated_lufs < -24||x.integrated_lufs>0||
   !Number.isFinite(x.true_peak_db)||x.true_peak_db < -100||x.true_peak_db>0)
     fail(409,"Independent technical observation invalid");
 const prior=creative?i.creative_qa:i.technical_qa;
 const evidence={...x,actor:authorization.user.record_id,github_run_id:authorization.githubRunId,github_sha:authorization.githubSha,publishing_authorized:false};
 let receipt=prior;
 if(prior){
   if(!sameFields(prior,x))fail(409,"Existing independent observation differs");
 }else{
   const advanced=await post(read,env,"studio_4891_advance_render",{p_revision:revision,
     p_phase:creative?"creative_verified":"technical_verified",p_evidence:evidence});
   // A lost acknowledgement is never treated as proof. The next exact run
   // reads the immutable prior receipt and does not create a new observation.
   if(advanced?.accepted!==true)fail(409,"Independent observation commit unverified");
   receipt=advanced.receipt;
   if(!sameFields(receipt,evidence))fail(409,"Independent observation readback unverified");
 }
 if(!creative)return respond(request,env,{ok:true,receipt,creative_approval:false,publishing_authorized:false});
 const complete=await post(read,env,"studio_4891_complete_render",{p_revision:revision});
 if(complete?.accepted!==true||complete.state!=="completed"||complete.publishing_authorized!==false)
   fail(409,"Factory correction finalization unverified");
 const final=await identity(read,env,record,revision);
 if(final.state!=="completed"||final.sha256!==i.sha256||final.job_id!==i.job_id)fail(409,"Factory readback unverified");
 return respond(request,env,{ok:true,receipt,factory_verified:true,human_review_required:true,publishing_authorized:false});
}
