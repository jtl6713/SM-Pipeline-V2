// #4874: exact last receipt readback 51038350343 and native approval verification, Dec 22.
// One key, one initial turn and one exact transient canonical-read retry.
// Expiry is not permission to revert to production. No historical scan.
import {READY_PRODUCTION_SCHEMA,readyProductionClaimDue,readyProductionPlanCoverage,readyProductionOutputsAwaitingFinalApproval} from './ready-production-queue.mjs';
const ID='reckspFJA3LPb7OWH';
const p=Object.freeze({request:'recBSIjQKHpOIYsMr',updated:1797936177693,status:'retry_wait',stage:'completion_receipt_reconciliation_required',attempts:2,first:13638});
const GENERATION=String(p.updated);
const PREVIOUS_GENERATION="1797904043965";
const NOT_AFTER=Date.parse('2026-12-22T14:00:00Z');
const CANONICAL_READ='Canonical Supabase read unavailable; no legacy archive fallback.';
function initial(job){
 return job?.schema===READY_PRODUCTION_SCHEMA&&job.idea_id===ID&&
  job.status===p.status&&job.stage===p.stage&&job.attempts===p.attempts&&
  job.completion_receipt_only_4874===PREVIOUS_GENERATION&&job.last_error==="exact_completion_coverage_unverified"&&Date.parse(job.updated_at)===p.updated&&(!job.production_request_id||job.production_request_id===p.request);
}
// Even after scope expiry or an interrupted claim, the durable intent cannot
// become ordinary production. A reviewed changed scope is required to repair it.
export function completionReceiptRestricted(job){
 return !!job?.completion_receipt_only_4874||initial(job);
}
export function eligibleSnapshot(job,now=Date.now()){
 if(now>=NOT_AFTER||job?.schema!==READY_PRODUCTION_SCHEMA||job.idea_id!==ID||job.owner||
    job.lease_expires_ms!==0||job.status!=='retry_wait'||(job.production_request_id&&job.production_request_id!==p.request)||
    !readyProductionClaimDue(job,now))return false;
 if(initial(job))return true;
 // Existing governor-denial journals may move timestamps without consuming
 // an attempt. Only a marker written under the exact original CAS is trusted.
 return job.completion_receipt_only_4874===GENERATION&&
  ((job.attempts===p.attempts&&job.stage===p.stage&&job.last_error==="exact_completion_coverage_unverified")||
   (job.attempts===p.attempts+1&&job.stage==='completion_receipt_retry'&&job.last_error===CANONICAL_READ));
}
export const completionClaimGeneration=(job,now=Date.now())=>eligibleSnapshot(job,now)?GENERATION:null;
export async function exactCompletionCandidate(read,now=Date.now()){
 if(now>=NOT_AFTER)return null;
 const job=await read(ID);
 return eligibleSnapshot(job,now)?job:null;
}
export function completionReceiptFailure(lease,failure){
 return {status:'retry_wait',stage:lease?.job?.attempts===p.attempts+1&&failure.message===CANONICAL_READ?
  'completion_receipt_retry':'completion_receipt_reconciliation_required',
  last_error:failure.message,retry_delay_ms:2*60_000};
}
export function prioritizeCompletionCandidate(selected,candidate,cap=2){
 if(!candidate||cap<1)return selected;
 return [candidate,...selected.filter(j=>j.idea_id!==candidate.idea_id&&String(j.profile_id||'unscoped')!==String(candidate.profile_id||'unscoped'))].slice(0,cap);
}
export async function reconcileExactCompletion(lease,{idea,delivery,outputs,f,revisionOpen,finish}){

 // Lease must be a newly acquired claim replacing the exact preflight
 // snapshot (normal CAS and owner fences are still enforced at settlement).
 if(lease?.job?.idea_id!==ID||lease.job.completion_receipt_only_4874!==GENERATION||lease.job.status!=='running'||
    !((lease.job.prior_stage===p.stage&&lease.job.attempts===p.attempts+1)||
      (lease.job.prior_stage==='completion_receipt_retry'&&lease.job.attempts===p.attempts+2&&lease.job.last_error===CANONICAL_READ))
    || (lease.job.production_request_id&&lease.job.production_request_id!==p.request))
   throw Error('exact_completion_claim_changed');
 const fresh=await idea(lease.job.idea_id);
 if(fresh?.id!==lease.job.idea_id||f(fresh,'Candidate_Status')!=='Promoted')
   throw Error('exact_completion_idea_unverified');
 const linked=await delivery(fresh,lease);
 if(linked.blocked)return linked.result;
 const request=linked.requestRecord;
 if(request?.id!==p.request||f(request,'Request_Status')!=='Promoted'||revisionOpen(f(request,'Production_Notes')))
   throw Error('exact_completion_request_unverified');
 const rows=await outputs(p.request);
 const numbers=rows.map(row=>Number(f(row,'Output_ID'))).sort((a,b)=>a-b);
 const exact=numbers.length===6&&numbers.every((n,i)=>n===p.first+i);
 const coverage=readyProductionPlanCoverage(request,rows,f,readyProductionOutputsAwaitingFinalApproval);
 if(!exact||!coverage.complete||coverage.output_count!==6||coverage.expected_output_count!==6)
   throw Error('exact_completion_coverage_unverified');
 return finish(lease,{status:'completed',stage:'awaiting_final_approval',completed_reason:'awaiting_final_approval',
   production_request_id:p.request,output_count:6,expected_output_count:6,plan_check_reason:coverage.plan_check_reason,
   missing_output_routes:[],pending_output_routes:[],exact_completion_receipt_4874:true});
}
