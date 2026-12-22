// #4874 exact five receipt-only recovery turns. Fixed snapshots; no recurring
// canonical query on unchanged/ineligible keys. Expire after a two-hour window
// beginning at planned 0.10.1415 release; normal dispatcher remains authoritative.
// Only the existing local/global admission and R2 claim/settlement may write.
import {READY_PRODUCTION_SCHEMA,readyProductionClaimDue,readyProductionPlanCoverage,readyProductionOutputsAwaitingFinalApproval} from './ready-production-queue.mjs';
const scope=Object.freeze({
 rec0JwTbQupVBbqYE:Object.freeze({request:'rect4GblXOw1gRmUv',updated:1797866781205,status:'queued',stage:'discovered',attempts:0,first:13644}),
 recdWzVvxfpa9ouaA:Object.freeze({request:'recXR1vaZNa6Mq3Am',updated:1797867079776,status:'awaiting_review',stage:'production_render_qa',attempts:1,first:13620}),
 reckspFJA3LPb7OWH:Object.freeze({request:'recBSIjQKHpOIYsMr',updated:1797866928661,status:'queued',stage:'discovered',attempts:0,first:13638}),
 recP4Q3Dwo8Th6AJ5:Object.freeze({request:'rec4TGxFtg2UCRBpr',updated:1797868011494,status:'awaiting_review',stage:'production_render_qa',attempts:1,first:13632}),
 recWVGyxJFTiB55FD:Object.freeze({request:'recKMzTBLAlwKfosB',updated:1797867789629,status:'awaiting_review',stage:'production_render_qa',attempts:1,first:13626}),
});
// No automatic renewal. If release misses this window, a new reviewed
// snapshot is required rather than silently widening a historical repair.
const NOT_AFTER=Date.parse('2026-12-22T04:00:00Z');
export function eligibleSnapshot(job,now=Date.now()){
 const p=scope[job?.idea_id];
 return job?.schema===READY_PRODUCTION_SCHEMA&&!!p&&now<NOT_AFTER&&!job.owner&&job.lease_expires_ms===0&&
  job.status===p.status&&job.stage===p.stage&&job.attempts===p.attempts&&
  Date.parse(job.updated_at)===p.updated&&(!job.production_request_id||job.production_request_id===p.request)&&
  readyProductionClaimDue(job,now);
}
export async function exactCompletionCandidate(read,now=Date.now()){
 if(now>=NOT_AFTER)return null;
 // At most five small R2 GETs, zero database calls. At most one extra
 // priority turn per minute, within existing concurrency/profile slots.
 for(const id of Object.keys(scope)){
  const job=await read(id);if(job?.idea_id===id&&eligibleSnapshot(job,now))return job;
 }
 return null;
}
export function prioritizeCompletionCandidate(selected,candidate,cap=2){
 if(!candidate||cap<1)return selected;
 return [candidate,...selected.filter(j=>j.idea_id!==candidate.idea_id&&String(j.profile_id||'unscoped')!==String(candidate.profile_id||'unscoped'))].slice(0,cap);
}
export async function reconcileExactCompletion(lease,{idea,delivery,outputs,f,revisionOpen,finish}){
 const p=scope[lease?.job?.idea_id];
 // Lease must be a newly acquired claim replacing the exact preflight
 // snapshot (normal CAS and owner fences are still enforced at settlement).
 if(!p||lease.job.prior_stage!==p.stage||lease.job.attempts!==p.attempts+1||lease.job.status!=='running'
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
