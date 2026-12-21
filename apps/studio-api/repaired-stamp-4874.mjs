import {postIncidentProductionRequest} from './recovery-priority-admission.mjs';
import {PRODUCTION_AGENT_PROFILE_IDS,sanitizeProductionAgentEvaluation} from './recovery-priority-production-contract.mjs';

function valid(row){
 return postIncidentProductionRequest(row)&&PRODUCTION_AGENT_PROFILE_IDS.includes(row.profile_id)
  &&/^rec[a-zA-Z0-9]{14}$/.test(row.request_id)&&/^spj-[0-9a-f]{12}$/.test(row.job_id)
  &&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(row.revision)
  &&Array.isArray(row.outputs)&&row.outputs.length===6
  &&row.outputs.every((id,i)=>Number.isSafeInteger(id)&&id>0&&(!i||id>row.outputs[i-1]));
}

// Only after an empty, verified Submitted scan inside epoch-2 admission.
// One reservation per logical job, including on timeout or lost acknowledgement.
export async function resumeRepairedStamp(result,deps){
 // Read errors cannot strand the epoch owner. After a send, the immutable
 // reservation remains authoritative even if its acknowledgement is lost.
 try{return await evaluate(result,deps);}
 catch{return {status:'scan_unavailable'};}
}
async function evaluate(result,{bucket,read,healthy,resume}){
 const base=sanitizeProductionAgentEvaluation(result);
 if(base.status!=='adapter_evaluated'||base.scanned||base.healthDeferred||!healthy())return result;
 const rows=await read();
 if(!Array.isArray(rows)||rows.length>4||!rows.every(valid))return {status:'scan_unavailable'};
 const report={...base,scanned:rows.length};
 for(const row of rows){
  report.examined++;
  const key='recovery/4874/stamp-resume/v1/'+row.request_id+'/'+row.job_id;
  if(await bucket.head(key)){report.deferred++;continue;}
  if(!healthy())return {...report,healthDeferred:true};
  const current=await read();
  if(!Array.isArray(current)||current.length>4||!current.every(valid)||
     current.filter(v=>v.request_id===row.request_id&&v.job_id===row.job_id&&
      v.profile_id===row.profile_id&&v.revision===row.revision&&v.created_at===row.created_at&&
      v.outputs.join()===row.outputs.join()).length!==1)return {...report,deferred:report.deferred+1};
  const record={...row,claimedAt:Date.now(),state:'reserved'};
  const claim=await bucket.put(key,JSON.stringify(record),{onlyIf:{etagDoesNotMatch:'*'}});
  if(!claim?.etag||!healthy())return {...report,deferred:report.deferred+1};
  report.attempted=1;
  let state='unconfirmed';
  try{
   const {response,payload}=await resume(row.request_id);
   if(response?.status===202&&payload?.ok===true&&payload.accepted===true&&
      payload.production_request_record_id===row.request_id&&payload.queued===true&&
      !payload.deferred_due_to_database_circuit&&payload.job?.job_id===row.job_id)state='accepted';
  }catch{/* Ambiguous delivery stays reserved. Never repeat a resume. */}
  if(state!=='accepted')report.deferred++;
  try{
   await bucket.put(key,JSON.stringify({...record,state,observedAt:Date.now()}),{onlyIf:{etagMatches:claim.etag}});
  }catch{console.warn('4874 stamp receipt unavailable; reservation retained');}
  console.info('4874 committed stamp resume',row.job_id,state);
  return report;
 }
 return report;
}
