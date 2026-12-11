'use strict';
// Minimal authenticated receipt projection. Never expose raw journal data,
// logs, private filesystem paths, or cleanup authority.
const {CLAIM}=require('./selected-photo-render-admission');
const JOB=/^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
function terminalProof(journal,lifecycle,jobId,claim){
 if(typeof jobId!=='string'||jobId.length!==60||!JOB.test(jobId)||
    typeof claim!=='string'||claim.length!==36||!CLAIM.test(claim))
  return {status:400,body:{ok:false,error:'terminal_proof_identity_invalid'}};
 if(lifecycle.isPending(jobId))
  return {status:409,body:{ok:false,error:'terminal_proof_unsettled'}};
 try{
  const r=journal.read(jobId);
  if(!r||r.claim!==claim||r.jobId!==jobId)
   return {status:409,body:{ok:false,error:'terminal_proof_unverified'}};
  const artifact=r.status==='completed'?{sha256:r.artifact.sha256,size_bytes:r.artifact.bytes}:null;
  return {status:200,body:{ok:true,schema:'studio.selected-photo-terminal.1',
   claim_id:claim,job_id:jobId,filename:r.filename,status:r.status,artifact,
   ...(r.recoveryClass?{recovery_class:r.recoveryClass}:{})}};
 }catch{
  return {status:409,body:{ok:false,error:'terminal_proof_unverified'}};
 }
}
module.exports={terminalProof};
