import {validHandoffClock} from "./idea-production-handoff-sla.mjs";
import {freshUnboundArmedWake} from "./ready-production-armed-hints.mjs";
// #4874: existing durable jobs must receive turns independently of discovery.
// Retain the original two discovery/backfill minutes. On the other three, an
// queue pass can reach the ordinary canonical claim path with no new
// broad database discovery; only the scoped temporary batch probe runs. This is not a new owner or capacity reservation.
export function guardedReadyDispatchOptions(minute) {
  const valid=Number.isInteger(minute)&&minute>=0&&minute<60;
  return { queueOnly:valid&&minute%5>=2, maxScan:100, restoreDiscovery:valid };
}

// Temporary exact first-claim recovery, verified by protected run 51121363338.
// Two already-enqueued NYC Ideas, not a discovery list, never revived or
// resubmitted; the usual profile, retry, eligibility and workload fences win.
const FIRST_CLAIM_IDS=["recISFzyS4luhOLYO","recjO4PHCzDh6qtIC"];
const FIRST_CLAIM_UNTIL=Date.parse("2026-12-23T00:00:00Z");
export async function boundedFirstClaimRecovery(read, now=Date.now()) {
  if(typeof read!=="function"||!Number.isFinite(now)||now>=FIRST_CLAIM_UNTIL)return [];
  const jobs=await Promise.all(FIRST_CLAIM_IDS.map(async ideaId=>{
    try {
      const job=await read(ideaId);
      if(job?.idea_id===ideaId&&/^rec[A-Za-z0-9]{14}$/.test(String(job.profile_id||""))&&
        job.status==="queued"&&job.stage==="discovered"&&job.attempts===0&&job.owner===null&&
        job.lease_expires_ms===0&&Number.isSafeInteger(job.next_attempt_ms)&&job.next_attempt_ms<=now)return job;
    }catch{/* Unknown receipt is not admission. */}
    return null;
  }));
  return jobs.filter(Boolean);
}

// An exact, fresh accepted selected-photo revision can request one immediate
// native queue turn after its intake lease has been released. This is a
// selector only: actual admission and current canonical gates still apply.
export function freshAcceptedWakeJob(job, identity, now = Date.now(), hint=null) {
  const clock=job?.handoff_clock;
  if(!identity || !job || job.idea_id!==identity.idea_id ||
      job.status!=="queued" || !["discovered","rediscovered"].includes(job.stage) ||
      job.owner!==null || job.lease_expires_ms!==0 || job.last_error ||
      job.consecutive_admission_deferrals || !Number.isSafeInteger(job.next_attempt_ms) ||
      job.next_attempt_ms>now) return null;
  // An older unbound discovery job can still receive one exact wake. The
  // claim must independently validate the revision before binding it.
  if(freshUnboundArmedWake(job,identity,hint,now))return job;
  if(job.production_request_id!==identity.request_id ||
      job.selected_photo_revision!==identity.selection_revision ||
      clock?.source!=="selected_vo_acceptance" || !validHandoffClock(clock,job))return null;
  const armed=Date.parse(clock.armed_at);
  return Number.isFinite(now)&&armed<=now&&now-armed<60000?job:null;
}
