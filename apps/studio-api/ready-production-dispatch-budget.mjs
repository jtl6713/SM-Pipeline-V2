// #4874: existing durable jobs must receive turns independently of discovery.
// Retain the original two discovery/backfill minutes. On the other three, an
// R2-only queue pass can reach the ordinary canonical claim path with no new
// broad database discovery. This is not a new owner or capacity reservation.
export function guardedReadyDispatchOptions(minute) {
  const valid=Number.isInteger(minute)&&minute>=0&&minute<60;
  return { queueOnly:valid&&minute%5>=2, maxScan:100 };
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
