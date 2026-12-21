// Independent Quality Agent media route. Only the signed, existing protected
// workflow reaches this module. No arbitrary URL, approval or publication calls.
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {readQualityFactoryPreview} from "./quality-factory-handoff-cron.mjs";
const REC=/^rec[A-Za-z0-9]{14}$/;
const JOB=/^job-[0-9]{14}-[a-f0-9]{8}(?:-[a-f0-9]{32})?$/;
const SHA=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const BASELINES=Object.freeze({recXlCf1u9NOY5TRK:"job-20261122034621-5ec6d85a",rec41qXdPgUTOF3p9:"job-20261122042645-03be763f",rec85K1JEs728lA8s:"job-20261122042808-14781746"});
// Independently decoded original bytes, protected run 48914495636.
// These are historical baseline proofs only, never corrective render receipts.
const BASELINE_PROOF=Object.freeze({
 recXlCf1u9NOY5TRK:{size_bytes:11081477,sha256:"9cca467903c02d4f7fd36496b0d4129c9ff2aab51c5fd12f522002558d4269b2"},
 rec41qXdPgUTOF3p9:{size_bytes:9625979,sha256:"9a5b71dbe7b900d3f854fbc93e7b5fe6dd605d0760ca2129cca3d02a0e72b860"},
 rec85K1JEs728lA8s:{size_bytes:9625979,sha256:"9a5b71dbe7b900d3f854fbc93e7b5fe6dd605d0760ca2129cca3d02a0e72b860"},
});
const MAX=32*1024*1024;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const one=(rows)=>{if(!Array.isArray(rows)||rows.length!==1)fail(409,"Exact corrective media authority unavailable");return rows[0];};
const parse=v=>{try{return typeof v==="string"?JSON.parse(v):v;}catch{return null;}};
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
export function correctiveAgentPath(method,path){
 const m=/^corrective-media\/(rec[A-Za-z0-9]{14})\/(identity|preview|observation|creative-observation)$/.exec(path);
 return !!m&&((method==="GET"&&["identity","preview"].includes(m[2]))||(method==="POST"&&["observation","creative-observation"].includes(m[2])));
}
export async function correctiveMediaIdentity(env,id,read=supabaseRest){
 if(!REC.test(id))fail(400,"Exact output ID required");
 const row=one(await read(env,"platform_outputs?airtable_record_id=eq."+id+"&select=*&limit=2"));
 const b=row.error_messages||{},m=parse(b.Studio_Scoped_Mix_4324),job=row.remotion_job_id;
 if(row.airtable_record_id!==id||!JOB.test(job||"")||row.render_status!=="Rendered"||!row.final_file_url)
   fail(409,"Rendered output identity unverified");
 const key="studio/previews/"+id+"/jobs/"+job+".mp4",drive=b.Final_File_ID;
 if(b.Studio_Preview_R2_Key!==key||row.studio_preview_url!=="https://media.chicagoshining.com/"+key||
    !/^[A-Za-z0-9_-]{10,200}$/.test(drive||"")||row.final_file_url!=="https://drive.google.com/file/d/"+drive+"/view")
   fail(409,"Exact canonical preview binding missing");
 let revision=null,proof=null;
 if(m?.corrective===true){
   if(!UUID.test(m.revision_id||"")||m.state!=="attached"||m.job_id!==job||row.do_not_publish!==true||
      row.auto_publish_enabled===true||row.publish_status!=="Not Ready"||row.studio_scheduled_at||row.published_at)
     fail(409,"Corrective revision is not awaiting QA");
   revision=one(await read(env,"factory_scoped_mix_4324?revision_id=eq."+m.revision_id+"&select=*&limit=2"));
   proof=parse(b.Studio_Media_Contract_Receipt_JSON);
   const reservation=revision.artifact_reservation,terminal=proof?.renderer_terminal_proof,r2=proof?.r2_preview_proof;
   if(revision.output_id!==row.id||revision.output_record_id!==id||revision.state!=="attached"||revision.job_id!==job||
      !revision.mix?.corrective||revision.previous_job===job||!same(revision.payload,row.remotion_props)||
      !same(revision.mix.corrective.plan.payload,row.remotion_props)||
      !reservation||reservation.job_id!==job||reservation.drive_id!==drive||
      proof?.version!==1||proof.job_id!==job||proof.drive_file_id!==drive||proof.preview_url!==row.studio_preview_url||
      !SHA.test(proof.sha256||"")||!Number.isSafeInteger(proof.size_bytes)||proof.size_bytes<=1000||proof.size_bytes>MAX||
      reservation.sha256!==proof.sha256||reservation.size_bytes!==proof.size_bytes||
      terminal?.ok!==true||terminal.status!=="completed"||terminal.claim_id!==m.revision_id||terminal.job_id!==job||
      terminal.artifact?.sha256!==proof.sha256||terminal.artifact?.size_bytes!==proof.size_bytes||
      r2?.key!==key||r2.sha256!==proof.sha256||r2.size_bytes!==proof.size_bytes)
     fail(409,"Corrective renderer, artifact or R2 identity unverified");
 }else if(BASELINES[id]!==job){
   fail(403,"Only exact historical incident or active corrective revisions may be inspected");
 }else{
   proof=BASELINE_PROOF[id];
 }
 const identity={schema:"studio.corrective-media-identity.1",output_record_id:id,output_number:row.output_number,
   revision_id:revision?.revision_id||null,job_id:job,drive_file_id:drive,preview_key:key,
   sha256:proof?.sha256||null,size_bytes:proof?.size_bytes||null,baseline:!revision,
   required_audio:revision?.mix.corrective.plan.required_audio||null,
   technical_qa:revision?.corrective_technical_qa||null,creative_qa:revision?.corrective_creative_qa||null,
   publishing_authorized:false};
 return {row,revision,identity};
}
// Historical files may have been removed from the private R2 binding even
// though their exact canonical CDN/Drive preview remains available. Accept
// only independently pinned original bytes, never arbitrary URLs or redirects
// to user-supplied media. Current corrective revisions must still use R2.
export async function verifyHistoricalPreviewResponse(response,proof){
 if(!response||response.status!==200||!response.body||!/^video\/mp4(?:;|$)/i.test(response.headers.get("Content-Type")||"")){
   await response?.body?.cancel();return null;
 }
 const length=response.headers.get("Content-Length");
 if(length!==null&&length!==String(proof.size_bytes)){await response.body.cancel();fail(409,"Exact historical preview size conflict");}
 const reader=response.body.getReader(),bytes=new Uint8Array(proof.size_bytes);
 let offset=0;
 try{
   while(true){
     const {done,value}=await reader.read();if(done)break;
     if(offset+value.byteLength>bytes.length){await reader.cancel();fail(409,"Exact historical preview size conflict");}
     bytes.set(value,offset);offset+=value.byteLength;
   }
 }finally{reader.releaseLock();}
 if(offset!==bytes.length)fail(409,"Exact historical preview size conflict");
 if(await digest(bytes)!==proof.sha256)fail(409,"Exact historical preview digest conflict");
 return bytes.buffer;
}
export async function serveCorrectiveAgentMedia({request,url,env,authorization,respond,read=supabaseRest,readBytes=readQualityFactoryPreview,readCorrectiveBytes=readBytes,fetchHistorical=(...args)=>fetch(...args),fetchHistoricalDrive}){
 if(authorization?.qaAgent!==true||authorization?.user?.record_id!=="service:studio-quality-agent")fail(403,"Signed Quality Agent required");
 if(url.search||url.hash)fail(400,"Exact QA route required");
 const [_,id,kind]=/^corrective-media\/(rec[A-Za-z0-9]{14})\/(identity|preview|observation|creative-observation)$/.exec(url.pathname.slice("/api/internal/qa-agent/".length))||[];
 if(!id||!correctiveAgentPath(request.method,"corrective-media/"+id+"/"+kind))fail(403,"QA operation denied");
 const before=await correctiveMediaIdentity(env,id,read);
 if(kind==="identity")return respond(request,env,{ok:true,identity:before.identity});
 const {identity}=before;
 if(identity.baseline&&kind!=="preview")fail(409,"Historical baseline cannot create a corrective observation");
 const size=identity.size_bytes;
 if(!Number.isSafeInteger(size)||size<=1000||size>MAX)fail(409,"Exact preview size unverified");
 let bytes;
 if(identity.baseline){
   const head=await env.STUDIO_MEDIA?.head(identity.preview_key);
   if(head){
     if(head.size!==size)fail(409,"Exact historical preview size conflict");
     bytes=await readBytes(env.STUDIO_MEDIA,identity.preview_key,size);
   }else{
     let response=null;
     try{response=await fetchHistorical("https://media.chicagoshining.com/"+identity.preview_key,{method:"GET",redirect:"manual",headers:{Accept:"video/mp4"},signal:AbortSignal.timeout(45000)});}catch{}
     bytes=await verifyHistoricalPreviewResponse(response,identity);
     if(!bytes&&fetchHistoricalDrive){
       // The signed route supplies only this row's independently verified
       // Drive identity. The existing server-side Drive reader owns credentials.
       try{response=await fetchHistoricalDrive(identity.drive_file_id,before.row.final_file_url,new Request(request.url,{method:"GET"}),env);}catch{response=null;}
       bytes=await verifyHistoricalPreviewResponse(response,identity);
     }
   }
 }else{
   // Use the same authenticated R2 transport as ordinary claim QA. The
   // signed route still pins exact revision, size and SHA, then rereads identity.
   bytes=await readCorrectiveBytes(env.STUDIO_MEDIA,identity.preview_key,size);
 }
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==size)fail(409,"Exact preview bytes unavailable");
 const hash=await digest(bytes);
 if(identity.sha256&&identity.sha256!==hash)fail(409,"Preview hash does not match render receipt");
 const after=await correctiveMediaIdentity(env,id,read);
 if(!same(before.identity,after.identity))fail(409,"Preview revision changed during verification");
 if(kind==="preview"){
   return new Response(bytes,{status:200,headers:{"Content-Type":"video/mp4","Content-Length":String(size),
     "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Studio-QA-SHA256":hash}});
 }
 // Observation is a bounded technical receipt, never a creative decision.
 if(!before.revision)fail(409,"Historical baseline cannot create a corrective observation");
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))fail(415,"JSON required");
 const raw=await request.text();if(raw.length>4000)fail(413,"Observation exceeds budget");
 let x;try{x=JSON.parse(raw);}catch{fail(400,"Invalid observation JSON");}
 if(kind==="creative-observation"){
   const t=identity.technical_qa;
   const keys="assessment_method,audio_notes,audio_verified,evidence_reference,job_id,revision_id,sha256,source_order_verified,technical_run_id,visual_notes,visual_verified,watermark_verified";
   if(!x||Object.keys(x).sort().join(",")!==keys||!t||
      x.revision_id!==identity.revision_id||x.job_id!==identity.job_id||x.sha256!==hash||x.sha256!==t.sha256||
      x.technical_run_id!==t.github_run_id||authorization.githubRunId===t.github_run_id||
      x.assessment_method!=="reviewed_actual_audio_visual_inspection"||
      !["audio_verified","visual_verified","source_order_verified","watermark_verified"].every(k=>x[k]===true)||
      !["audio_notes","visual_notes"].every(k=>typeof x[k]==="string"&&x[k].trim().length>=20&&x[k].length<=1500)||
      x.evidence_reference!=="https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/"+t.github_run_id)
     fail(409,"Independent reviewed creative observation is missing or stale");
   const evidence={schema:"studio.corrective-creative-observation.1",...x,actor:authorization.user.record_id,
     github_run_id:authorization.githubRunId,github_sha:authorization.githubSha,publishing_authorized:false};
   const result=await read(env,"rpc/studio_2593_record_creative_qa",{method:"POST",headers:{Prefer:"return=representation"},
      body:{p_expected:after.row,p_revision:identity.revision_id,p_evidence:evidence}});
   if(result?.accepted!==true||result.revision_id!==identity.revision_id)fail(409,"Creative observation commit unverified");
   return respond(request,env,{ok:true,receipt:result.receipt,human_review_required:true,publishing_authorized:false});
 }
 if(!x||Object.keys(x).sort().join(",")!=="audio_streams,decode_ok,duration_seconds,height,integrated_lufs,job_id,revision_id,sha256,size_bytes,true_peak_db,width"||
    x.revision_id!==identity.revision_id||x.job_id!==identity.job_id||x.sha256!==hash||x.size_bytes!==size||
    x.decode_ok!==true||x.audio_streams!==1||x.width!==1080||x.height!==1920||
    !Number.isFinite(x.integrated_lufs)||x.integrated_lufs < -24||!Number.isFinite(x.true_peak_db)||x.true_peak_db>0||
    !Number.isFinite(x.duration_seconds)||Math.abs(x.duration_seconds-before.row.render_total_frames/before.row.remotion_props.fps)>.08)
   fail(409,"Technical observation does not match exact decoded media contract");
 const evidence={schema:"studio.corrective-technical-qa.1",...x,actor:authorization.user.record_id,
   github_run_id:authorization.githubRunId,github_sha:authorization.githubSha,creative_approval:false,publishing_authorized:false};
 const result=await read(env,"rpc/studio_2593_record_technical_qa",{method:"POST",headers:{Prefer:"return=representation"},
   body:{p_expected:after.row,p_revision:identity.revision_id,p_evidence:evidence}});
 if(result?.accepted!==true||result.revision_id!==identity.revision_id)fail(409,"Technical QA receipt commit unverified");
 return respond(request,env,{ok:true,receipt:result.receipt,creative_approval:false,publishing_authorized:false});
}
