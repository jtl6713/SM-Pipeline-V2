import test from "node:test";
import assert from "node:assert/strict";
import {readyProductionSelectJobs} from "./ready-production-queue.mjs";

test("#4874 overdue request-bound schedule reconciliation gets its ordinary turn, not a new admission",()=>{
  const nowMs=Date.parse("2026-12-23T15:16:00Z");
  const fresh={idea_id:"fresh",profile_id:"CHI",status:"queued",stage:"discovered",
    attempts:0,owner:null,lease_expires_ms:0,next_attempt_ms:nowMs-60000};
  const stale={idea_id:"schedule-wait",profile_id:"CHI",status:"retry_wait",
    stage:"awaiting_schedule_reconciliation",production_request_id:"recSchedWait00001",
    attempts:24,owner:null,lease_expires_ms:0,next_attempt_ms:nowMs-60*60000};
  const monitor={idea_id:"qa-monitor",profile_id:"NY",status:"awaiting_review",next_attempt_ms:nowMs-60000};
  const opts={nowMs,maxConcurrency:2,maxPerProfile:1,priorityIdeaIds:["fresh"]};
  const pick=(patch={},extra=[],other={})=>readyProductionSelectJobs([fresh,{...stale,...patch},monitor,...extra],{...opts,...other}).map(j=>j.idea_id);
  assert.deepEqual(pick(),["schedule-wait","qa-monitor"]);
  assert.deepEqual(pick({next_attempt_ms:nowMs-30*60000}),["schedule-wait","qa-monitor"]);
  for(const patch of [{next_attempt_ms:nowMs-30*60000+1},{next_attempt_ms:nowMs+1},{next_attempt_ms:0},
    {owner:"active"},{lease_expires_ms:nowMs+1},{lease_expires_ms:nowMs-1},
    {attempts:0},{production_request_id:null},{production_request_id:"bad"},{status:"blocked"},{status:"completed"},
    {stage:"waiting_assets"},{stage:"awaiting_i4_parent"}])
    assert.deepEqual(pick(patch),["fresh","qa-monitor"]);
  const committed={...stale,idea_id:"committed",stage:"awaiting_i4",next_attempt_ms:nowMs-1};
  assert.deepEqual(pick({},[committed]),["committed","qa-monitor"]);
  assert.deepEqual(pick({},[],{maxConcurrency:1}),["schedule-wait"]);
  assert.deepEqual(pick({},[],{maxConcurrency:0}),[]);
  assert.deepEqual(readyProductionSelectJobs([],{nowMs}),[]);
});
