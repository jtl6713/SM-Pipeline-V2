import test from "node:test";
import assert from "node:assert/strict";
import {
  factoryBatchEnqueue, factoryBatchRead, factoryBatchList,
  factoryBatchSummary, factoryBatchCounts, factoryBatchDrain,
  factoryBatchRetry, factoryBatchLockKey, factoryBatchCronScan,
  factoryBatchCronSelectJobs, factoryBatchListGlobal, factoryBatchNeedsAttention,
  factoryBatchBuild, factoryBatchQualitySignals, factoryBatchMarkRemoved, factoryBatchMarkDiscarded, factoryBatchRecoverExactRetirement,
  factoryBatchMarkExceptionRouted, factoryBatchFailureRouted, factoryBatchRetryEligible,
  factoryBatchRetryTransientOnce, factoryBatchRetrySupabaseOutageOnce, factoryBatchMarkAlreadySatisfied, factoryBatchRetryOriginalIntentOnce,
  factoryBatchItemProgress, factoryBatchActiveIndexProfiles, factoryBatchActiveIndexCandidates, factoryBatchIndexRemember,
  factoryBatchReconcileSupabaseApprovalReceipts, factoryBatchCronReceiptCandidates, factoryBatchTerminalRecoveryCandidates,
  factoryBatchSelectTerminalFailure, factoryBatchClaimTerminalProbe, factoryBatchFinishTerminalProbe, factoryBatchRecordTerminalActivity, readFactoryTerminalActivity, recordFactoryRecoveryInvocation,
} from "./factory-approval-queue.mjs";

class FakeR2 {
  constructor() { this.objects = new Map(); this.version = 0; }
  async get(key) {
    const obj = this.objects.get(key);
    return obj ? { etag: obj.etag, text: async () => JSON.stringify(obj.value) } : null;
  }
  async put(key, body, options = {}) {
    const old = this.objects.get(key);
    const headers = options.onlyIf;
    if (headers instanceof Headers && headers.get("If-None-Match") === "*" && old) return null;
    if (headers?.etagMatches && old?.etag !== headers.etagMatches) return null;
    const next = { value: JSON.parse(body), etag: String(++this.version), customMetadata: options.customMetadata || {} };
    this.objects.set(key, next);
    return { etag: next.etag };
  }
  async list({ prefix, limit = 100, cursor }) {
    const keys = [...this.objects.keys()].filter(key => key.startsWith(prefix)).sort();
    const start = cursor ? keys.findIndex(key => key > cursor) : 0;
    const from = start < 0 ? keys.length : start;
    const page = keys.slice(from, from + limit);
    const truncated = from + limit < keys.length;
    return { truncated, cursor: truncated ? page.at(-1) : undefined,
      objects: page.map(key => ({ key, customMetadata: this.objects.get(key).customMetadata })) };
  }
}
const profileId = "recProfileTest";
const requestId = "factory_test_request_20";
const records = Array.from({ length: 20 }, (_, i) => ({
  id: "recBatch" + (300 + i), output_id: i + 100,
  platform: "Instagram", format: i % 2 ? "Story" : "Reel",
}));
const opts = { profileId, requestId, records, note: "test" };

test("20 requests survive browser close, process via two independent workers, and show authoritative counts", async () => {
  const bucket = new FakeR2();
  const first = await factoryBatchEnqueue(bucket, opts);
  assert.equal(first.already_submitted, false);
  const retrySubmit = await factoryBatchEnqueue(bucket, opts);
  assert.equal(retrySubmit.already_submitted, true);
  assert.equal([...bucket.objects.keys()].filter(key => key.includes("/jobs/")).length, 1);
  assert.equal((await factoryBatchActiveIndexCandidates(bucket, profileId)).candidates.length, 1);
  let committed = 0;
  const approve = async () => { committed++; };
  const workerA = await factoryBatchDrain(bucket, { profileId, requestId, approve, maxItems: 8, makeOwner: () => "worker-a" });
  assert.equal(workerA.processed, 8);
  // A distinct worker/isolate owns subsequent work; no browser/global UI state.
  const workerB = await factoryBatchDrain(bucket, { profileId, requestId, approve, maxItems: 12, makeOwner: () => "worker-b" });
  assert.equal(workerB.processed, 12);
  const readBack = await factoryBatchRead(bucket, profileId, requestId);
  const status = factoryBatchSummary(readBack);
  assert.equal(status.status, "completed");
  assert.equal(status.approved_count, 20);
  assert.equal(status.done_count, 20);
  assert.equal(committed, 20);
  assert.equal(status.items.length, 20);
  assert.equal(factoryBatchCounts(readBack).pending_count, 0);
  assert.equal((await factoryBatchList(bucket, profileId))[0].id, readBack.id);
  const third = await factoryBatchDrain(bucket, { profileId, requestId, approve });
  assert.equal(third.processed, 0);
  assert.equal(committed, 20);
});

test("Atomic profile lock prevents concurrent submissions and prevents item overlap", async () => {
  const bucket = new FakeR2();
  await factoryBatchEnqueue(bucket, opts);
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  let entered = 0;
  const first = factoryBatchDrain(bucket, {
    profileId, requestId, maxItems: 1, makeOwner: () => "first",
    approve: async () => { entered++; await blocked; },
  });
  // Force the approve callback to enter before attempting second claimant.
  while (entered === 0) await Promise.resolve();
  const second = await factoryBatchDrain(bucket, {
    profileId, requestId, maxItems: 1, makeOwner: () => "second",
    approve: async () => { entered++; },
  });
  assert.equal(second.claimed, false);
  assert.equal(entered, 1);
  release();
  const finished = await first;
  assert.equal(finished.processed, 1);
  assert.equal(factoryBatchCounts(finished.job).approved_count, 1);
});

test("Stale worker lease is reclaimed; canonical state check makes crash recovery idempotent", async () => {
  const bucket = new FakeR2();
  const old = await factoryBatchEnqueue(bucket, {
    profileId, requestId: "factory_reclaim_request",
    records: [records[0]],
  });
  // Simulate a crash after setting 'processing' and canonical commit.
  const jobKey = "studio/state/factory-approvals/v2/jobs/" + profileId + "/factory_reclaim_request.json";
  bucket.objects.get(jobKey).value.items[0].status = "processing";
  bucket.objects.get(jobKey).value.items[0].attempts = 1;
  const lock = factoryBatchLockKey(profileId);
  await bucket.put(lock, JSON.stringify({ owner: "dead-worker", expires_ms: 1000 }));
  let commits = 0;
  const recovered = await factoryBatchDrain(bucket, {
    profileId, requestId: "factory_reclaim_request", now: () => 2000000,
    makeOwner: () => "new-worker", approve: async () => {
      // The canonical approval endpoint discovers this output is already approved.
      return { already_approved: true };
    },
  });
  assert.equal(recovered.claimed, true);
  assert.equal(recovered.job.items[0].status, "already_satisfied");
  assert.equal(commits, 0);
  assert.equal(recovered.job.status, "completed");
});

test("Retry Failed never resets already-approved or already-satisfied items", async () => {
  const bucket = new FakeR2();
  const job = (await factoryBatchEnqueue(bucket, {
    profileId, requestId: "factory_retry_request",
    records: records.slice(0, 3),
  })).job;
  const key = "studio/state/factory-approvals/v2/jobs/" + profileId + "/factory_retry_request.json";
  const stored = bucket.objects.get(key);
  stored.value.items[0].status = "approved";
  stored.value.items[1].status = "already_satisfied";
  stored.value.items[2].status = "failed";
  stored.value.status = "completed";
  const retried = await factoryBatchRetry(bucket, profileId, "factory_retry_request");
  assert.deepEqual(retried.items.map(x => x.status), ["approved", "already_satisfied", "pending"]);
  assert.equal(retried.status, "queued");
});

test("cron recovery rotates across old R2 history beyond 200 jobs without starving new profiles", async () => {
  const bucket = new FakeR2();
  const base = "studio/state/factory-approvals/v2/jobs/";
  for (let i = 0; i < 307; i++) {
    const key = base + "rec" + String(i).padStart(5, "0") + "/factory_cron_" + String(i).padStart(5, "0") + ".json";
    await bucket.put(key, JSON.stringify({ status: i === 306 ? "queued" : "completed", items: [] }));
  }
  let foundLast = false;
  const pages = [];
  for (let scan = 0; scan < 3; scan++) {
    const result = await factoryBatchCronScan(bucket, { maxScan: 120, pageSize: 60 });
    pages.push(result);
    if (result.objects.some(row => row.key.includes("/rec00306/"))) foundLast = true;
  }
  assert.equal(foundLast, true, "Queued work behind first 200 keys must be seen");
  assert.equal(pages[0].scanned, 120);
  assert.equal(pages[1].scanned, 120);
  assert.equal(pages[2].scanned, 67);
  assert.equal(pages[2].wrapped, true);
  const wrapped = await factoryBatchCronScan(bucket, { maxScan: 120 });
  assert.ok(wrapped.objects.some(row => row.key.includes("/rec00000/")), "Full pass must restart to catch newly inserted keys");
});

test("bounded drain executes a useful chunk then safely leaves the remainder for cron", async () => {
  const bucket = new FakeR2();
  const rid = "bounded_factory_drain_20";
  await factoryBatchEnqueue(bucket, { profileId, requestId: rid, records });
  let clockMs = 100000;
  let calls = 0;
  const result = await factoryBatchDrain(bucket, {
    profileId, requestId: rid, maxItems: 20, maxElapsedMs: 15000,
    now: () => clockMs, makeOwner: () => "bounded-worker",
    approve: async () => { calls++; clockMs += 6000; },
  });
  assert.equal(result.processed, 3);
  assert.equal(result.job.status, "running");
  assert.equal(factoryBatchCounts(result.job).pending_count, 17);
  assert.equal(calls, 3);
  const resumed = await factoryBatchDrain(bucket, {
    profileId, requestId: rid, maxItems: 20, now: () => clockMs,
    makeOwner: () => "cron-worker", approve: async () => { calls++; },
  });
  assert.equal(resumed.job.status, "completed");
  assert.equal(resumed.job.items.filter(item => item.status === "approved").length, 20);
  assert.equal(calls, 20);
});

test("independent batch IDs for same outputs must use canonical state to skip duplicates", async () => {
  const bucket = new FakeR2();
  const firstRequest = "cross_job_first_20261016";
  const secondRequest = "cross_job_second_20261016";
  const selected = records.slice(0, 4);
  await factoryBatchEnqueue(bucket, { profileId, requestId: firstRequest, records: selected });
  await factoryBatchEnqueue(bucket, { profileId, requestId: secondRequest, records: selected });
  const previouslyApproved = new Set();
  let canonicalCommits = 0;
  const canonicalApproval = async id => {
    if (previouslyApproved.has(id)) return { already_approved: true };
    previouslyApproved.add(id);
    canonicalCommits++;
    return { id };
  };
  const initial = await factoryBatchDrain(bucket, {
    profileId, requestId: firstRequest, approve: canonicalApproval,
    maxItems: 10, makeOwner: () => "job-one",
  });
  const duplicate = await factoryBatchDrain(bucket, {
    profileId, requestId: secondRequest, approve: canonicalApproval,
    maxItems: 10, makeOwner: () => "job-two",
  });
  assert.equal(initial.job.items.filter(x => x.status === "approved").length, 4);
  assert.equal(duplicate.job.items.filter(x => x.status === "already_satisfied").length, 4);
  assert.equal(canonicalCommits, 4);
});

test("minute recovery chooses the oldest eligible child once per profile", () => {
  const now = Date.parse("2026-10-17T22:35:00Z");
  const child = (profileId, requestId, iso, status="pending", next_attempt_ms=0) => ({
    profileId, requestId,
    job: {
      status: "running", updated_at: iso,
      items: [{status, next_attempt_ms}],
    },
  });
  const rows = [
    child("recMiami", "miami_new", "2026-10-17T22:30:00Z"),
    child("recMiami", "miami_stale", "2026-10-17T21:45:00Z"),
    child("recMiami", "miami_backoff", "2026-10-17T21:30:00Z", "pending", now+120000),
    child("recMiami", "miami_complete", "2026-10-17T21:00:00Z", "approved"),
    child("recChicago", "chicago_ready", "2026-10-17T22:25:00Z"),
    child("recNewYork", "newyork_ready", "2026-10-17T22:33:00Z"),
  ];
  const chosen = factoryBatchCronSelectJobs(rows, {maxProfiles:5, nowMs:now});
  assert.deepEqual(chosen.map(x=>x.requestId), ["miami_stale","chicago_ready","newyork_ready"]);
  assert.equal(new Set(chosen.map(x=>x.profileId)).size, chosen.length);
  const after = rows.find(x=>x.requestId === "miami_stale");
  after.job.updated_at = "2026-10-17T22:34:00Z";
  assert.equal(factoryBatchCronSelectJobs(rows, {nowMs:now})[0].requestId,"chicago_ready");
  assert.ok(factoryBatchCronSelectJobs(rows, {nowMs:now}).some(x=>x.requestId==="miami_new"));
  assert.equal(factoryBatchCronSelectJobs(rows,{maxProfiles:1,nowMs:now}).length,1);
});

test("durable Factory timing measures queue, preflight, lease, schedule write and 60-second budget", async () => {
  const bucket = new FakeR2();
  const rid = "factory_latency_instrumented";
  let clockMs = 100000;
  await factoryBatchEnqueue(bucket, {
    profileId, requestId: rid, records: records.slice(0, 1),
    now: new Date(clockMs).toISOString(),
  });
  clockMs += 250;
  const finished = await factoryBatchDrain(bucket, {
    profileId, requestId: rid, now: () => clockMs, makeOwner: () => "timed",
    approve: async (_id, _job, checkpoint) => {
      checkpoint("preflight_fetch_started");
      clockMs += 40;
      checkpoint("preflight_fetch_finished");
      checkpoint("ownership_check_started");
      clockMs += 60;
      checkpoint("ownership_check_finished");
      checkpoint("approval_started");
      checkpoint("approval_lease_wait_started");
      clockMs += 15;
      checkpoint("approval_lease_acquired");
      checkpoint("slot_search_started");
      clockMs += 120;
      checkpoint("slot_search_finished");
      checkpoint("schedule_write_started");
      clockMs += 80;
      checkpoint("schedule_write_finished");
      checkpoint("schedule_verify_started");
      clockMs += 30;
      checkpoint("schedule_verify_finished");
      checkpoint("supabase_sync_started");
      clockMs += 20;
      checkpoint("supabase_sync_finished");
      checkpoint("approval_finished");
    },
  });
  const summary = factoryBatchSummary(finished.job);
  const metrics = summary.timing_report.metrics;
  assert.equal(metrics.queue_wait.p50_ms, 250);
  assert.equal(metrics.preflight_airtable_fetch.p50_ms, 40);
  assert.equal(metrics.profile_ownership_check.p50_ms, 60);
  assert.equal(metrics.approval_lease_wait.p50_ms, 15);
  assert.equal(metrics.schedule_slot_selection.p50_ms, 120);
  assert.equal(metrics.airtable_schedule_commit.p50_ms, 80);
  assert.equal(metrics.schedule_verification.p50_ms, 30);
  assert.equal(metrics.canonical_approval.p50_ms, 265);
  assert.equal(metrics.max_single_attempt_processing.p99_ms, 365);
  assert.equal(metrics.enqueue_to_terminal.p95_ms, 615);
  assert.equal(metrics.enqueue_to_terminal.over_target_count, 0);
  assert.equal(summary.timing_report.performance_budget.target_ms, 60000);
  assert.equal(summary.items[0].timing.events.at(-1).state, "approved");
});

test("older Factory batches show missing timings rather than invented history", async () => {
  const bucket = new FakeR2();
  const rid = "factory_latency_legacy_job";
  const job = (await factoryBatchEnqueue(bucket, {
    profileId, requestId: rid, records: records.slice(0, 1),
  })).job;
  delete job.items[0].timeline;
  const summary = factoryBatchSummary(job);
  assert.equal(summary.timing_report.instrumented, 0);
  assert.deepEqual(summary.timing_report.metrics, {});
  assert.equal(summary.items[0].timing, null);
});

test("Factory timing retains distinct attempt history after failed-only retry", async () => {
  const bucket = new FakeR2();
  const rid = "factory_latency_retry_cycle";
  await factoryBatchEnqueue(bucket, {profileId, requestId: rid, records: records.slice(0, 1)});
  let nowMs = 100000;
  const first = await factoryBatchDrain(bucket, {
    profileId,requestId:rid,now:()=>nowMs,makeOwner:()=>"first",
    approve:async ()=>{nowMs+=80;throw new Error("persistent test failure");},
  });
  assert.equal(first.job.items[0].status, "failed");
  const reset = await factoryBatchRetry(bucket,profileId,rid);
  assert.equal(reset.items[0].attempts,0);
  const second = await factoryBatchDrain(bucket,{
    profileId,requestId:rid,now:()=>nowMs+120,
    makeOwner:()=>"second",approve:async ()=>{nowMs+=20;},
  });
  assert.equal(second.job.items[0].total_attempts,2);
  const timeline = factoryBatchSummary(second.job).items[0].timing;
  const starts = timeline.events.filter(x=>x.state==="processing").map(x=>x.attempt);
  assert.deepEqual(starts,[1,2]);
});

test("Factory activity separates actionable, failed, and completed jobs on the server", async () => {
  const bucket = new FakeR2();
  const jobs = ["factory_activity_running_0001", "factory_activity_completed_0002", "factory_activity_failed_0003"];
  for (const requestId of jobs) await factoryBatchEnqueue(bucket, {
    ...opts, requestId, records: [records[0]],
  });
  await factoryBatchDrain(bucket, {profileId, requestId: jobs[1], approve: async () => {}});
  await factoryBatchDrain(bucket, {profileId, requestId: jobs[2],
    approve: async () => { throw Error("requires manual review"); },
    maxItems: 1, now: () => 1700000000000,
  });
  const active = await factoryBatchListGlobal(bucket, {mode: "active"});
  const completed = await factoryBatchListGlobal(bucket, {mode: "completed"});
  assert.deepEqual(new Set(active.jobs.map(j => j.request_id)),
    new Set([jobs[0], jobs[2]]), "failed items must remain actionable");
  assert.deepEqual(completed.jobs.map(j => j.request_id), [jobs[1]]);
  assert.equal(factoryBatchNeedsAttention(active.jobs.find(j => j.request_id === jobs[2])), true);
  assert.equal(factoryBatchNeedsAttention(completed.jobs[0]), false);
  assert.equal(active.jobs.some(j => j.request_id === jobs[1]), false);
  assert.equal(completed.jobs.some(j => j.request_id === jobs[0]), false);
});

test("Factory completed history is page-scoped and does not appear in active list", async () => {
  const bucket = new FakeR2();
  const ids = Array.from({length: 5}, (_,i) => "factory_page_approval_" + String(i).padStart(4, "0"));
  for (const requestId of ids) {
    await factoryBatchEnqueue(bucket, {...opts, requestId, records: [records[0]]});
    await factoryBatchDrain(bucket, {profileId, requestId, approve: async () => {}});
  }
  assert.equal((await factoryBatchListGlobal(bucket,{mode:"active"})).jobs.length,0);
  const first = await factoryBatchListGlobal(bucket,{mode:"completed",limit:2,offset:0});
  const second = await factoryBatchListGlobal(bucket,{mode:"completed",limit:2,offset:2});
  assert.equal(first.jobs.length,2);
  assert.equal(second.jobs.length,2);
  assert.equal(first.has_more,true);
  assert.equal(second.has_more,true);
  assert.equal(new Set([...first.jobs,...second.jobs].map(x=>x.request_id)).size,4);
});

test("profile handoff chooses oldest eligible sibling after first child completes", async () => {
  const bucket = new FakeR2();
  const firstId = "handoff_first_child_20261018";
  const secondId = "handoff_second_child_20261018";
  await factoryBatchEnqueue(bucket, { profileId, requestId: firstId, records: records.slice(0, 6),
    now: "2026-10-18T10:00:00.000Z" });
  await factoryBatchEnqueue(bucket, { profileId, requestId: secondId, records: records.slice(6, 10),
    now: "2026-10-18T10:01:00.000Z" });
  const calls = new Map();
  const approve = async id => { calls.set(id, (calls.get(id) || 0) + 1); };
  const first = await factoryBatchDrain(bucket, { profileId, requestId: firstId, approve,
    maxItems: 25, makeOwner: () => "first-drain" });
  assert.equal(first.job.status, "completed");
  const siblings = await factoryBatchList(bucket, profileId, { limit: 40 });
  const next = factoryBatchCronSelectJobs(siblings.map(job => ({
    profileId, requestId: job.request_id, job,
  })), { maxProfiles: 1 })[0];
  assert.equal(next.requestId, secondId, "completed first child must hand off to pending sibling");
  const second = await factoryBatchDrain(bucket, { profileId, requestId: next.requestId, approve,
    maxItems: 25, makeOwner: () => "second-drain" });
  assert.equal(second.job.status, "completed");
  assert.equal(calls.size, 10);
  assert.ok([...calls.values()].every(n => n === 1));
});

test("Quality Agent measures successful approval silence, not retry heartbeats", () => {
  const now = Date.parse("2026-10-20T12:30:00Z");
  const job = factoryBatchBuild({profileId,requestId:"quality_stall_20261020",records:records.slice(0,2),now:"2026-10-20T12:00:00Z"});
  job.updated_at = "2026-10-20T12:29:00Z";
  job.items[0].status = "approved";
  job.items[0].timeline.push({state:"approved",at:"2026-10-20T12:14:00Z"});
  assert.ok(factoryBatchQualitySignals(job,now).some(s => s.code === "QA-FACTORY-BATCH-STALLED"));
  assert.ok(!factoryBatchQualitySignals(job,now).some(s => s.code === "QA-FACTORY-BATCH-RECOVERY-FAILED"));
  assert.ok(factoryBatchQualitySignals(job,now + 15*60*1000).some(s => s.code === "QA-FACTORY-BATCH-RECOVERY-FAILED"));
  job.items[1].timeline.push({state:"approved",at:"2026-10-20T12:28:00Z"});
  assert.ok(!factoryBatchQualitySignals(job,now).some(s => s.code === "QA-FACTORY-BATCH-STALLED"));
});


test("Factory Quality Agent identifies missing approval source from the durable item error only", () => {
  const job = factoryBatchBuild({
    profileId: "recChicago123456", requestId: "repair_7932_7934_20261021",
    records: [{ id: "recOutput1234567", output_id: 7932 },
              { id: "recOutput1234568", output_id: 7934 }],
  });
  job.status = "failed";
  job.items[0].status = "failed";
  job.items[0].error = "404 Record not found";
  job.items[1].status = "failed";
  job.items[1].error = "Approval rejected because schedule lane remains locked";
  const source = factoryBatchQualitySignals(job).find(
    row => row.code === "QA-FACTORY-APPROVAL-SOURCE-NOT-FOUND",
  );
  assert.ok(source);
  assert.deepEqual(source.output_ids, [7932]);
  assert.equal(source.safe_auto_recover, false);
  assert.match(source.detail, /Reread authoritative Airtable by record ID/);
  assert.ok(factoryBatchQualitySignals(job).some(
    row => row.code === "QA-FACTORY-BATCH-FAILED-ITEM",
  ));
});


test("Deleted Factory approval is reconciled by exact output identity without approval", async () => {
  const bucket = new FakeR2();
  const profileId = "recT2rbKX3MF7cVFU";
  const requestId = "factory_removed_7932_7934";
  const output1 = "recDeletedApproval01";
  const output2 = "recDeletedApproval02";
  await factoryBatchEnqueue(bucket, {
    profileId, requestId,
    records: [{id:output1,output_id:7932},{id:output2,output_id:7934}],
  });
  const key = "studio/state/factory-approvals/v2/jobs/"+profileId+"/"+requestId+".json";
  const payload = bucket.objects.get(key).value;
  payload.status = "failed";
  for (const item of payload.items) { item.status = "failed"; item.error = "404 Record not found"; }
  let verifications = 0;
  const verifyAbsent = async (id, n) => {
    verifications++;
    return (id === output1 && n === 7932) || (id === output2 && n === 7934);
  };
  const opts = {profileId,requestId,verifyAbsent,reason:"Airtable verified removed; original row not restored"};
  const first = await factoryBatchMarkRemoved(bucket,{...opts,recordId:output1,outputId:7932});
  assert.equal(first.items[0].status,"skipped_removed");
  assert.equal(first.items[1].status,"failed");
  assert.equal(factoryBatchCounts(first).skipped_count,1);
  assert.equal(factoryBatchNeedsAttention(first),true);
  assert.match(first.items[0].removed_reason,/Airtable verified/);
  const repeated = await factoryBatchMarkRemoved(bucket,{...opts,recordId:output1,outputId:7932});
  assert.equal(verifications,1);
  assert.equal(repeated.items[0].timeline.length,first.items[0].timeline.length);
  const done = await factoryBatchMarkRemoved(bucket,{...opts,recordId:output2,outputId:7934});
  assert.equal(done.status,"completed");
  assert.equal(factoryBatchNeedsAttention(done),false);
  assert.equal(factoryBatchCounts(done).skipped_count,2);
  assert.equal(factoryBatchCounts(done).approved_count,0);
  assert.equal(factoryBatchCounts(done).failed_count,0);
  assert.equal(factoryBatchSummary(done).can_retry,false);
  const retry = await factoryBatchRetry(bucket,profileId,requestId);
  assert.deepEqual(retry,done); // no removed item is ever re-approved
});

test("Deleted Factory reconciliation refuses ambiguous or unverified records", async () => {
  const bucket = new FakeR2();
  const profileId = "recT2rbKX3MF7cVFU", requestId="factory_no_unsafe_delete";
  const id="recDeletedApproval01";
  await factoryBatchEnqueue(bucket,{profileId,requestId,records:[{id,output_id:7932}]});
  const key="studio/state/factory-approvals/v2/jobs/"+profileId+"/"+requestId+".json";
  const state=bucket.objects.get(key).value;state.status="failed";state.items[0].status="failed";
  const base={profileId,requestId,recordId:id,outputId:7932,reason:"Missing in Airtable"};
  await assert.rejects(() => factoryBatchMarkRemoved(bucket,{...base,verifyAbsent:async()=>false}),/absence not confirmed/);
  await assert.rejects(() => factoryBatchMarkRemoved(bucket,{...base,outputId:7934,verifyAbsent:async()=>true}),/Exact Factory ledger item not found/);
  await assert.rejects(() => factoryBatchMarkRemoved(bucket,{...base,verifyAbsent:async()=>{throw Error("Airtable unavailable")}}),/Airtable unavailable/);
  state.items[0].status="approved";
  await assert.rejects(() => factoryBatchMarkRemoved(bucket,{...base,verifyAbsent:async()=>true}),/Only failed/);
  assert.equal(factoryBatchCounts(state).approved_count,1);
});


test("verified exception routing clears a mixed 42-success Factory batch without changing errors", async () => {
  const bucket = new FakeR2();
  const rid = "factory_verified_exception_42";
  const selected = Array.from({length:44},(_,i)=>({
    id: "recMix" + String(i).padStart(12,"0"), output_id:9000+i,
    platform:"Instagram",format:"Reel",
  }));
  await factoryBatchEnqueue(bucket,{profileId,requestId:rid,records:selected});
  const key = "studio/state/factory-approvals/v2/jobs/"+profileId+"/"+rid+".json";
  const stored = bucket.objects.get(key).value;
  stored.status = "completed";
  stored.items.forEach((item,i)=>{
    item.status = i < 42 ? "approved" : "failed";
    item.error = i < 42 ? null : "Nontransient scheduling conflict";
  });
  assert.equal(factoryBatchNeedsAttention(stored),true);
  let calls=0;
  const verifyRouted=async proof=>{
    calls++;
    assert.ok([9042,9043].includes(proof.outputId));
    assert.match(proof.error,/Nontransient/);
    return true;
  };
  const values={profileId,requestId:rid,reason:"Confirmed persisted Quality Agent exception",verifyRouted};
  const first=await factoryBatchMarkExceptionRouted(bucket,{
    ...values,recordId:selected[42].id,outputId:9042,eventKey:"factory-failed:event-9042",
  });
  assert.equal(factoryBatchNeedsAttention(first),true);
  const final=await factoryBatchMarkExceptionRouted(bucket,{
    ...values,recordId:selected[43].id,outputId:9043,eventKey:"factory-failed:event-9043",
  });
  assert.equal(factoryBatchNeedsAttention(final),false);
  assert.equal(factoryBatchCounts(final).approved_count,42);
  assert.equal(factoryBatchCounts(final).failed_count,2);
  assert.equal(final.items[42].status,"failed");
  assert.equal(final.items[42].error,"Nontransient scheduling conflict");
  assert.equal(factoryBatchSummary(final).can_retry,false);
  assert.equal(factoryBatchFailureRouted(final.items[42]),true);
  assert.equal((await factoryBatchListGlobal(bucket,{mode:"active"})).jobs.length,0);
  assert.equal((await factoryBatchListGlobal(bucket,{mode:"completed"})).jobs.length,1);
  const again=await factoryBatchMarkExceptionRouted(bucket,{
    ...values,recordId:selected[42].id,outputId:9042,eventKey:"factory-failed:event-9042",
  });
  assert.equal(calls,2,"idempotent replay must not issue another external audit check");
  assert.equal(again.items[42].timeline.length,first.items[42].timeline.length);
  assert.deepEqual(await factoryBatchRetry(bucket,profileId,rid),again,
    "resolved exceptions cannot be accidentally re-approved");
});

test("exception routing rejects absent, ambiguous, mismatched and unverified audit evidence", async()=>{
  const bucket=new FakeR2();
  const rid="factory_exception_failclosed_1";
  await factoryBatchEnqueue(bucket,{profileId,requestId:rid,records:[records[0]]});
  const key="studio/state/factory-approvals/v2/jobs/"+profileId+"/"+rid+".json";
  const stored=bucket.objects.get(key).value;
  stored.status="failed";
  stored.items[0].status="failed";
  stored.items[0].error="persistent error";
  const args={profileId,requestId:rid,recordId:records[0].id,
    outputId:records[0].output_id,eventKey:"factory-failed:case-1",reason:"Escalated"};
  await assert.rejects(()=>factoryBatchMarkExceptionRouted(bucket,{
    ...args,verifyRouted:async()=>false,
  }),/not verified/);
  await assert.rejects(()=>factoryBatchMarkExceptionRouted(bucket,{
    ...args,outputId:999999,verifyRouted:async()=>true,
  }),/not found/);
  await assert.rejects(()=>factoryBatchMarkExceptionRouted(bucket,{
    ...args,verifyRouted:async()=>{throw Error("Airtable unavailable");},
  }),/Airtable unavailable/);
  assert.equal(factoryBatchNeedsAttention(stored),true);
  assert.equal(factoryBatchFailureRouted(stored.items[0]),false);
  assert.equal(factoryBatchRetryEligible(stored.items[0]),true);
});

test("manual Retry Failed is a single bounded attempt with original error history",async()=>{
  const bucket=new FakeR2(),rid="factory_single_recovery_once";
  await factoryBatchEnqueue(bucket,{profileId,requestId:rid,records:[records[0]]});
  const key="studio/state/factory-approvals/v2/jobs/"+profileId+"/"+rid+".json";
  const stored=bucket.objects.get(key).value;
  stored.status="failed";stored.items[0].status="failed";stored.items[0].error="original-failure";
  const retry=await factoryBatchRetry(bucket,profileId,rid);
  assert.equal(retry.items[0].manual_retry_count,1);
  assert.equal(retry.items[0].failure_history[0].error,"original-failure");
  const secondFailure=await factoryBatchDrain(bucket,{profileId,requestId:rid,
    approve:async()=>{throw Error("unfixed failure")},maxItems:1});
  assert.equal(secondFailure.job.status,"failed");
  assert.equal(factoryBatchRetryEligible(secondFailure.job.items[0]),false);
  const noRetry=await factoryBatchRetry(bucket,profileId,rid);
  assert.deepEqual(noRetry,secondFailure.job);
  assert.equal(noRetry.items[0].failure_history[0].error,"original-failure");
});


test("automatic transient failure recovery permits one bounded retry, then escalates",async()=>{
  const bucket=new FakeR2(),rid="factory_auto_retry_once_1";
  await factoryBatchEnqueue(bucket,{profileId,requestId:rid,records:[records[0]]});
  const key="studio/state/factory-approvals/v2/jobs/"+profileId+"/"+rid+".json";
  const stored=bucket.objects.get(key).value;
  stored.status="failed";stored.items[0].status="failed";
  stored.items[0].error="503 temporarily unavailable";
  stored.items[0].total_attempts=5;
  const first=await factoryBatchRetryTransientOnce(bucket,{profileId,requestId:rid,
    recordId:records[0].id,outputId:records[0].output_id});
  assert.equal(first.status,"queued");
  assert.equal(first.items[0].auto_retry_count,1);
  assert.equal(first.items[0].failure_history[0].error,"503 temporarily unavailable");
  let attempted=0;
  const failedAgain=await factoryBatchDrain(bucket,{profileId,requestId:rid,
    approve:async()=>{attempted++;throw Error("503 temporarily unavailable");},maxItems:1});
  assert.equal(attempted,1);
  assert.equal(failedAgain.job.items[0].status,"failed",
    "second transient error must not launch five additional retries");
  const reread=await factoryBatchRetryTransientOnce(bucket,{profileId,requestId:rid,
    recordId:records[0].id,outputId:records[0].output_id});
  assert.deepEqual(reread,failedAgain.job);
  assert.equal(factoryBatchNeedsAttention(reread),true,
    "not yet routed to recovery history, so error remains actionable");
});


test("independently confirmed Airtable approval corrects failed bookkeeping without re-approving",async()=>{
  const bucket = new FakeR2();
  const rid="factory_approved_readback_1";
  await factoryBatchEnqueue(bucket,{profileId,requestId:rid,records:[records[0]]});
  const key="studio/state/factory-approvals/v2/jobs/"+profileId+"/"+rid+".json";
  const stored=bucket.objects.get(key).value;
  stored.status="failed";stored.items[0].status="failed";
  stored.items[0].error="Airtable write confirmed, postflight timed out";
  let checks=0;
  const opts={profileId,requestId:rid,recordId:records[0].id,
    outputId:records[0].output_id,verifySatisfied:async()=>{checks++;return true;}};
  const repaired=await factoryBatchMarkAlreadySatisfied(bucket,opts);
  assert.equal(repaired.items[0].status,"already_satisfied");
  assert.equal(repaired.items[0].previous_failure_error,"Airtable write confirmed, postflight timed out");
  assert.equal(repaired.status,"completed");
  assert.equal(factoryBatchNeedsAttention(repaired),false);
  const repeated=await factoryBatchMarkAlreadySatisfied(bucket,opts);
  assert.equal(checks,1,"replay must not call Airtable or approval again");
  assert.deepEqual(repeated,repaired);
  assert.equal((await factoryBatchListGlobal(bucket,{mode:"completed"})).jobs.length,1);
});
test("failed bookkeeping stays active when authoritative approval cannot be confirmed",async()=>{
  const bucket=new FakeR2(),rid="factory_approved_unverified_1";
  await factoryBatchEnqueue(bucket,{profileId,requestId:rid,records:[records[0]]});
  const key="studio/state/factory-approvals/v2/jobs/"+profileId+"/"+rid+".json";
  const item=bucket.objects.get(key).value;
  item.status="failed";item.items[0].status="failed";
  await assert.rejects(()=>factoryBatchMarkAlreadySatisfied(bucket,{
    profileId,requestId:rid,recordId:records[0].id,outputId:records[0].output_id,
    verifySatisfied:async()=>false,
  }),/not verified/);
  assert.equal(factoryBatchNeedsAttention(item),true);
});


test("Supabase original-request receipts repair aged global R2 pending progress without reapproval", async () => {
  const bucket = new FakeR2();
  const group = "a0490b3a-52f8-499d-91b8-9771db2ef11a";
  const child = "fgc_receipt_test_global_20261120";
  const outputs = records.slice(0, 3);
  await factoryBatchEnqueue(bucket, {
    profileId, requestId: child, groupRequestId: group, records: outputs,
  });
  const canonical = new Map(outputs.map((item, index) => [item.id, {
    profileId,
    row: {
      airtable_record_id: item.id, output_number: item.output_id,
      review_status: "Approved", output_status: "Approved for Publishing",
      error_messages: { SM_Factory_Supabase_Approval_Receipt: {
        authority: "supabase", request_id: index === 2 ? "another-request" : group,
        profile_record_id: profileId, output_record_id: item.id,
        output_number: item.output_id, approved_at: "2026-11-21T04:11:15.137Z",
      } },
    },
  }]));
  let reads = 0;
  const loadRecords = async ids => {
    reads++;
    return new Map(ids.map(id => [id, canonical.get(id)]));
  };
  const nowMs = Date.now() + 120000;
  const result = await factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
    profileId, requestId: child, loadRecords, nowMs, minAgeMs: 0,
  });
  assert.equal(reads, 1);
  assert.deepEqual(result.items.map(item => item.status), ["approved", "approved", "pending"]);
  assert.equal(factoryBatchCounts(result).approved_count, 2);
  assert.equal(factoryBatchCounts(result).pending_count, 1);
  assert.equal(result.status, "running");
  assert.equal(result.items[0].timeline.at(-1).reason, "exact_supabase_original_request_receipt");

  // A second pass must not reapprove, count duplicate success, or accept a
  // receipt issued to another request. Clearing that mismatch is authoritative.
  const again = await factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
    profileId, requestId: child, loadRecords, nowMs: nowMs + 30000, minAgeMs: 0,
  });
  assert.equal(factoryBatchCounts(again).approved_count, 2);
  canonical.get(outputs[2].id).row.error_messages.SM_Factory_Supabase_Approval_Receipt.request_id = group;
  const done = await factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
    profileId, requestId: child, loadRecords, nowMs: nowMs + 60000, minAgeMs: 0,
  });
  assert.equal(done.status, "completed");
  assert.equal(factoryBatchCounts(done).approved_count, 3);
  assert.equal(factoryBatchNeedsAttention(done), false);
});

test("Supabase receipt repair fails closed on wrong output, profile, current status, or missing reader", async () => {
  const bucket = new FakeR2();
  const group = "factory_original_request_test";
  const child = "fgc_receipt_protection_test_20261120";
  const item = records[0];
  await factoryBatchEnqueue(bucket, {
    profileId, requestId: child, groupRequestId: group, records: [item],
  });
  const sample = {
    profileId, row: {
      airtable_record_id: item.id, output_number: item.output_id,
      review_status: "Approved", output_status: "Approved for Publishing",
      error_messages: { SM_Factory_Supabase_Approval_Receipt: {
        authority: "supabase", request_id: group, profile_record_id: profileId,
        output_record_id: item.id, output_number: item.output_id,
        approved_at: "2026-11-21T04:11:15.137Z",
      } },
    },
  };
  const nowMs = Date.now() + 120000;
  for (const change of [
    { profileId: "recOtherProfile" },
    { row: { ...sample.row, output_number: 999 } },
    { row: { ...sample.row, review_status: "Changes Requested" } },
    { row: { ...sample.row, error_messages: {} } },
  ]) {
    const proof = { ...sample, ...change };
    const job = await factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
      profileId, requestId: child, nowMs, minAgeMs: 0,
      loadRecords: async () => new Map([[item.id, proof]]),
    });
    assert.equal(job.items[0].status, "pending");
  }
  await assert.rejects(
    factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
      profileId, requestId: child, nowMs, minAgeMs: 0,
    }), /reader required/);
  const unchanged = await factoryBatchRead(bucket, profileId, child);
  assert.equal(unchanged.items[0].status, "pending");
});

test("Supabase receipt repair ignores fresh R2 jobs and never changes terminal failed approvals", async () => {
  const bucket = new FakeR2();
  const group = "factory_original_request_test";
  const child = "fgc_receipt_aged_test_20261120";
  const item = records[0];
  await factoryBatchEnqueue(bucket, {
    profileId, requestId: child, groupRequestId: group, records: [item],
  });
  let read = 0;
  const younger = await factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
    profileId, requestId: child, nowMs: Date.now(), minAgeMs: 600000,
    loadRecords: async () => { read++; return new Map(); },
  });
  assert.equal(read, 0);
  assert.equal(younger.items[0].status, "pending");
  await factoryBatchDrain(bucket, {
    profileId, requestId: child, approve: async () => {
      throw Error("permanent denial");
    },
  });
  const failed = await factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
    profileId, requestId: child, nowMs: Date.now() + 120000, minAgeMs: 0,
    loadRecords: async () => { read++; return new Map(); },
  });
  assert.equal(read, 0);
  assert.equal(failed.items[0].status, "failed");
});

test("Factory live stages are durable during processing and terminally reconciled", async () => {
  const bucket = new FakeR2();
  const id = "factory_live_stages_20261120";
  const ids = records.slice(0, 2);
  await factoryBatchEnqueue(bucket, { profileId, requestId: id, records: ids });
  const snapshots = [];
  const result = await factoryBatchDrain(bucket, {
    profileId, requestId: id,
    approve: async (recordId, job, checkpoint) => {
      for (const phase of ["validating", "approving", "verifying"]) {
        await checkpoint(phase);
        const live = await factoryBatchRead(bucket, profileId, id);
        const current = live.items.find(row => row.id === recordId);
        assert.equal(current.status, "processing");
        assert.equal(factoryBatchItemProgress(current).phase, phase);
        assert.equal(typeof current.stage_started_at, "string");
        assert.equal(typeof current.last_progress_at, "string");
        assert.equal(current.total_attempts, 1);
        snapshots.push(phase);
      }
      return { id: recordId };
    },
  });
  assert.equal(result.processed, 2);
  assert.deepEqual(snapshots, [
    "validating", "approving", "verifying", "validating", "approving", "verifying",
  ]);
  assert.equal(result.status, undefined);
  const final = await factoryBatchRead(bucket, profileId, id);
  assert.equal(final.status, "completed");
  for (const item of final.items) {
    assert.equal(factoryBatchItemProgress(item).phase, "completed");
    assert.equal(item.status, "approved");
    assert.ok(Date.parse(item.completed_at));
    assert.ok(Date.parse(item.last_progress_at));
  }
});

test("Factory live stage never invents progress for legacy items, failed or waiting retries", async () => {
  const now = Date.now();
  assert.equal(factoryBatchItemProgress({status:"processing"}).phase, "processing");
  assert.equal(factoryBatchItemProgress({status:"pending",next_attempt_ms:now+30000}).phase, "queued");
  assert.equal(factoryBatchItemProgress({status:"failed"}).phase, "failed");
  assert.equal(factoryBatchItemProgress({status:"already_satisfied"}).phase, "completed");
  const bucket = new FakeR2();
  const requestId = "factory_live_stage_failed_20261120";
  await factoryBatchEnqueue(bucket, {
    profileId, requestId, records:[records[0]],
  });
  await factoryBatchDrain(bucket, {
    profileId, requestId,
    approve: async (recordId, job, checkpoint) => {
      await checkpoint("validating");
      throw Error("Invalid permission - permanent failure");
    },
  });
  const final = await factoryBatchRead(bucket, profileId, requestId);
  assert.equal(factoryBatchItemProgress(final.items[0]).phase, "failed");
  assert.ok(Date.parse(final.items[0].last_progress_at));
  assert.equal(final.items[0].status, "failed");
});

test("NYC five-output original Supabase receipts repair an R2 0/5 batch, with no approval replay", async () => {
  const bucket = new FakeR2();
  const group = "a350556c-2b1b-4dbe-8c4f-3994b2a91523";
  const request = "fgc_nyc_five_20261121";
  const outputs = records.slice(0, 5);
  await factoryBatchEnqueue(bucket, {
    profileId, requestId: request, groupRequestId: group, records: outputs,
  });
  assert.equal(factoryBatchCounts(await factoryBatchRead(bucket, profileId, request)).pending_count, 5);
  const receipts = new Map(outputs.map(item => [item.id, {
    profileId,
    row: {
      airtable_record_id: item.id, output_number: item.output_id,
      review_status: "Approved", output_status: "Approved for Publishing",
      error_messages: { SM_Factory_Supabase_Approval_Receipt: {
        authority: "supabase", request_id: group, output_record_id: item.id,
        profile_record_id: profileId, output_number: item.output_id,
        approved_at: "2026-11-21T08:45:21.723Z",
      } },
    },
  }]));
  let reads = 0;
  const loadRecords = async ids => {
    reads++;
    return new Map(ids.map(id => [id, receipts.get(id)]));
  };
  const nowMs = Date.now() + 180000;
  const repaired = await factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
    profileId, requestId: request, loadRecords, nowMs,
  });
  assert.equal(repaired.status, "completed");
  assert.deepEqual(factoryBatchCounts(repaired), {
    total: 5, approved_count: 5, skipped_count: 0, failed_count: 0, pending_count: 0,
    done_count: 5,
  });
  assert.equal(reads, 1);
  assert.ok(repaired.items.every(item =>
    item.status === "approved" &&
    item.timeline.at(-1)?.reason === "exact_supabase_original_request_receipt"));
  const again = await factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
    profileId, requestId: request, loadRecords, nowMs: nowMs + 60000,
  });
  assert.equal(again.status, "completed");
  assert.equal(reads, 1, "completed original request must not be reprocessed");
});

test("Factory receipt cron selector rotates fairly; newer jobs cannot indefinitely hide old approvals", () => {
  const jobs = Array.from({ length: 20 }, (_, i) => ({
    profileId, requestId: "fgc_rotate_" + i.toString().padStart(2, "0"),
    job: {
      group_request_id: "factory_group_fair_test",
      status: "queued",
      created_at: new Date(1700000000000 + i * 1000).toISOString(),
      items: [{ status: "pending", id: records[i].id }],
    },
  }));
  const selected = [0, 60000, 120000].flatMap(nowMs =>
    factoryBatchCronReceiptCandidates(jobs, { nowMs }));
  assert.equal(selected.length, 24);
  assert.equal(new Set(selected.map(row => row.requestId)).size, 20,
    "every one of 20 pending groups must be reached within three cron minutes");
  assert.ok(selected.every(row => jobs.includes(row)));
  const noPending = [{ ...jobs[0], job: { ...jobs[0].job, status: "completed" } }];
  assert.deepEqual(factoryBatchCronReceiptCandidates(noPending, { nowMs: 0 }), []);
});

test("#2618: exact submitter persists on Factory batch and cannot be rewritten on retry", async () => {
  const bucket = new FakeR2();
  const original = await factoryBatchEnqueue(bucket, {
    ...opts, submittedBy:"recAuthUser123456",
  });
  assert.equal(original.job.submitted_by, "recAuthUser123456");
  const retry = await factoryBatchEnqueue(bucket, { ...opts, submittedBy:"recAnotherUser999" });
  assert.equal(retry.already_submitted, true);
  assert.equal(retry.job.submitted_by, "recAuthUser123456");
  const legacy = factoryBatchBuild({...opts, requestId:"new_legacy_batch_id"});
  assert.equal(legacy.submitted_by, null);
});

test("#2915 original intent retry is exact, bounded and preserves terminal error evidence",async()=>{
 const bucket=new FakeR2();
 await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,2),submittedBy:"recAuthUser123456"});
 const message="Native gallery final approval requires a new authenticated Factory submitter and request AFTER the owner hold release";
 await factoryBatchDrain(bucket,{profileId,requestId,approve:async(id)=>{if(id===records[0].id)throw Error(message);}});
 const retry={profileId,requestId,recordId:records[0].id,outputId:records[0].output_id};
 const denied=await factoryBatchRetryOriginalIntentOnce(bucket,{...retry,verifyOriginalIntent:async()=>false});
 assert.equal(denied.items[0].status,"failed");
 const allowed=await factoryBatchRetryOriginalIntentOnce(bucket,{...retry,verifyOriginalIntent:async()=>true});
 assert.equal(allowed.items[0].status,"pending");
 assert.equal(allowed.items[0].auto_retry_count,1);
 assert.equal(allowed.items[0].failure_history.at(-1).error,message);
 assert.equal(allowed.items[1].status,"approved");
 assert.equal(allowed.submitted_by,"recAuthUser123456");
 await factoryBatchDrain(bucket,{profileId,requestId,approve:async()=>{throw Error(message);}});
 const again=await factoryBatchRetryOriginalIntentOnce(bucket,{...retry,verifyOriginalIntent:async()=>true});
 assert.equal(again.items[0].status,"failed");
 assert.equal(again.items[0].auto_retry_count,1);
});

test("#2915 Union Station legacy failed item missing output number recovers only after authoritative confirmation",async()=>{
 const bucket=new FakeR2(), recordId="rechlV1l1L3vKhiFA", outputId=10735;
 await factoryBatchEnqueue(bucket,{...opts,records:[{id:recordId,platform:"YouTube",format:"Short"}]});
 await factoryBatchDrain(bucket,{profileId,requestId,approve:async()=>{throw Error("Output approval already in progress; check its current status before retrying");}});
 const base={profileId,requestId,recordId,outputId,allowMissingOutputId:true};
 await assert.rejects(factoryBatchMarkAlreadySatisfied(bucket,{...base,verifySatisfied:async()=>false}),/not verified/);
 assert.equal((await factoryBatchRead(bucket,profileId,requestId)).items[0].output_id,null);
 const result=await factoryBatchMarkAlreadySatisfied(bucket,{...base,verifySatisfied:async(id,n)=>id===recordId&&n===outputId});
 assert.equal(result.items[0].output_id,10735);
 assert.equal(result.items[0].status,"already_satisfied");
 assert.equal(result.items[0].previous_output_id,null);
 assert.equal(result.items[0].output_id_recovered_from_authority,true);
 assert.match(result.items[0].previous_failure_error,/already in progress/);
});
test("#2915 missing-number recovery cannot overwrite a different numeric identity",async()=>{
 const bucket=new FakeR2(), recordId="rechlV1l1L3vKhiFA";
 await factoryBatchEnqueue(bucket,{...opts,records:[{id:recordId,output_id:10736}]});
 await factoryBatchDrain(bucket,{profileId,requestId,approve:async()=>{throw Error("blocked");}});
 await assert.rejects(factoryBatchMarkAlreadySatisfied(bucket,{profileId,requestId,recordId,
 outputId:10735,allowMissingOutputId:true,verifySatisfied:async()=>true}),/number mismatch/);
});


test("#2959 three budget slices 4/4/1 preserve exactly-once output attempts and immediate eligibility", async () => {
  const bucket = new FakeR2();
  let clock = Date.parse("2026-11-24T21:32:00Z");
  await factoryBatchEnqueue(bucket, { ...opts, records: records.slice(0, 9), now: new Date(clock).toISOString() });
  const attempts = [];
  const slices = [];
  for (let slice = 0; slice < 3; slice++) {
    const result = await factoryBatchDrain(bucket, {
      profileId, requestId, now: () => clock, maxItems: 25, maxElapsedMs: 20000,
      makeOwner: () => "worker-" + slice,
      approve: async id => { attempts.push(id); clock += 5500; },
    });
    assert.equal(result.claimed, true);
    slices.push(result.processed);
    const next = factoryBatchCronSelectJobs([{ profileId, requestId, job: result.job }], { nowMs: clock });
    assert.equal(next.length, slice === 2 ? 0 : 1);
    // A subsequent immediate claim must succeed; no cron advance needed.
  }
  assert.deepEqual(slices, [4, 4, 1]);
  assert.equal(new Set(attempts).size, 9);
  assert.equal(attempts.length, 9);
  const job = await factoryBatchRead(bucket, profileId, requestId);
  assert.equal(job.status, "completed");
  assert.ok(job.items.every(i => i.total_attempts === 1 && i.status === "approved"));
});


test("#2959 active index discovers exact retry and pending tail without historical listing", async () => {
  const bucket = new FakeR2();
  const old = "factory_index_old_history", live = "factory_index_active_tail";
  await factoryBatchEnqueue(bucket, { ...opts, requestId: old, records: records.slice(0,1) });
  await factoryBatchDrain(bucket, { profileId, requestId: old, approve: async () => { throw Error("blocked"); } });
  await factoryBatchEnqueue(bucket, { ...opts, requestId: live, records: records.slice(1,3) });
  await factoryBatchDrain(bucket, { profileId, requestId: live, approve: async () => {}, maxItems: 1 });
  assert.deepEqual((await factoryBatchActiveIndexProfiles(bucket)).profileIds, [profileId]);
  bucket.list = async () => { throw Error("history unavailable"); };
  const active = await factoryBatchActiveIndexCandidates(bucket, profileId, { nowMs: Date.now()+360000 });
  assert.deepEqual(active.candidates.map(x => x.requestId), [live]);
  assert.equal(active.complete, true);
  assert.equal(active.candidates[0].job.items.filter(i => i.status === "pending").length, 1);
  await factoryBatchRetry(bucket, profileId, old);
  const reopened = await factoryBatchActiveIndexCandidates(bucket, profileId);
  assert.deepEqual(new Set(reopened.candidates.map(x=>x.requestId)), new Set([old,live]));
});

test("#2959 orphan index cannot authorize work and future retry stays ineligible", async () => {
  const bucket = new FakeR2();
  const orphan = factoryBatchBuild({ ...opts, requestId: "factory_index_orphan_01", records: records.slice(0,1) });
  await factoryBatchIndexRemember(bucket, orphan, { nowMs: 1 });
  const retryId = "factory_index_future_01";
  await factoryBatchEnqueue(bucket, { ...opts, requestId: retryId, records: records.slice(1,2) });
  await factoryBatchDrain(bucket, {
    profileId, requestId: retryId, now: () => 100000,
    approve: async () => { throw Object.assign(Error("timeout"), { status: 503 }); },
  });
  const found = await factoryBatchActiveIndexCandidates(bucket, profileId, { nowMs: 100001 });
  assert.deepEqual(found.candidates.map(x => x.requestId), [retryId]);
  assert.equal(factoryBatchCronSelectJobs(found.candidates, { nowMs: 100001 }).length, 0);
  assert.equal(factoryBatchCronSelectJobs(found.candidates, { nowMs: 160001 }).length, 1);
});


test("#2959 output engineering targets are strict, independent, and retry waits are measured separately", () => {
  const job = factoryBatchBuild({ profileId, requestId:"factory_2959_targets", records: records.slice(0,1), now:"2026-11-24T12:00:00Z" });
  const item = job.items[0];
  const e = (state, ms, attempt) => ({state, at:new Date(Date.parse("2026-11-24T12:00:00Z")+ms).toISOString(), attempt});
  item.timeline = [e("queued",0,0),e("processing",500,1),e("pending",1500,1),e("processing",61500,2),e("review_media_started",61500,2),e("review_media_finished",62500,2),e("mae_occupancy_started",62500,2),e("mae_occupancy_finished",63200,2),e("mae_slot_calculation_started",63200,2),e("mae_slot_calculation_finished",63300,2),e("approved",65500,2)];
  item.status="approved";
  const summary=factoryBatchSummary(job);
  const timing=summary.items[0].timing;
  assert.equal(timing.durations_ms.retry_wait,60000);
  assert.equal(timing.durations_ms.worker_processing,5000);
  assert.equal(timing.engineering_targets.worker_processing.pass,false);
  assert.equal(timing.engineering_targets.review_media_validation.pass,false);
  assert.equal(timing.engineering_targets.mae_occupancy_and_slot.pass,true);
  assert.equal(timing.engineering_targets.supabase_commit_readback.pass,null);
  assert.equal(summary.timing_report.metrics.worker_processing.engineering_target_miss_count,1);
});

test("#2959 pending reasons distinguish backoff, active claim, expired claim and unobserved capacity", () => {
  const now=Date.parse("2026-11-24T12:02:00Z");
  const job=factoryBatchBuild({profileId,requestId:"factory_2959_pending",records:records.slice(0,2),now:"2026-11-24T12:00:00Z"});
  const [first,second]=job.items;
  second.next_attempt_ms=now+10000;
  assert.equal(factoryBatchItemProgress(first,{nowMs:now}).pending_reason,"awaiting_dispatch_claim_unobserved");
  assert.equal(factoryBatchItemProgress(first,{nowMs:now,claim:{state:"active"}}).pending_reason,"profile_claim_active");
  assert.equal(factoryBatchItemProgress(second,{nowMs:now,claim:{state:"expired"}}).pending_reason,"retry_backoff");
  const signals=factoryBatchQualitySignals(job,now,{state:"expired"}).filter(s=>s.code==="QA-FACTORY-OUTPUT-ELIGIBLE-UNCLAIMED");
  assert.equal(signals.length,1);
  assert.equal(signals[0].record_id,first.id);
  assert.equal(signals[0].safe_auto_recover,false);
  assert.ok(!factoryBatchQualitySignals(job,now,{state:"active"}).some(s=>s.code==="QA-FACTORY-OUTPUT-ELIGIBLE-UNCLAIMED"));
});

test("#2959 live phase checkpoints are not duplicated at terminal CAS; legacy reports preserve execution order", async () => {
  const bucket=new FakeR2(), requestId="factory_2959_phase_order";
  const base=Date.parse("2026-11-25T00:36:12.033Z");
  let clock=base;
  await factoryBatchEnqueue(bucket,{profileId,requestId,records:records.slice(0,1),now:new Date(base).toISOString()});
  const result=await factoryBatchDrain(bucket,{profileId,requestId,now:()=>clock,
    approve:async (_id,_job,checkpoint)=>{
      for(const [state,elapsed] of [["approval_lease_wait_started",10],["validating",20],["canonical_read_started",30],["canonical_read_finished",40],["approving",50],["supabase_commit_started",2311],["supabase_commit_finished",2402],["verifying",2402],["supabase_readback_started",2839],["supabase_readback_finished",2994]]) {
        clock=base+elapsed;
        await checkpoint(state);
      }
      clock=base+3300;
      return {};
    }});
  assert.equal(result.job.status,"completed");
  const item=result.job.items[0];
  for(const state of ["validating","approving","verifying"])
    assert.equal(item.timeline.filter(e=>e.state===state).length,1);
  const timing=factoryBatchSummary(result.job).items[0].timing;
  assert.equal(timing.durations_ms.approving_to_commit_start,2261);
  assert.equal(timing.durations_ms.supabase_approval_commit,91);
  assert.equal(timing.durations_ms.verifying_to_readback_start,437);
  assert.ok(timing.events.slice(1).every(e=>e.since_previous_ms!==null));
  // Reproduce the duplicate, nonchronological live Getty ledger on read.
  const live=item.timeline.filter(e=>["validating","approving","verifying"].includes(e.state));
  item.timeline=[...item.timeline.slice(0,2),...live,...item.timeline.slice(2)];
  const legacy=factoryBatchSummary(result.job).items[0].timing;
  assert.deepEqual(legacy,timing);
});

test("2959: absolute drain deadline prevents even the first late approval and survives a resumed slice",async()=>{
  const bucket=new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,3)});
  let clock=1000,calls=0;
  const approve=async()=>{calls++;clock+=5000;};
  const expired=await factoryBatchDrain(bucket,{profileId,requestId,now:()=>clock,startDeadlineMs:1000,approve});
  assert.equal(expired.claimed,false);
  assert.equal(calls,0);
  const first=await factoryBatchDrain(bucket,{profileId,requestId,now:()=>clock,startDeadlineMs:7000,approve});
  assert.equal(first.processed,2);
  assert.equal(factoryBatchCounts(first.job).pending_count,1);
  const resumed=await factoryBatchDrain(bucket,{profileId,requestId,now:()=>clock,startDeadlineMs:7000,approve});
  assert.equal(resumed.claimed,false);
  assert.equal(calls,2);
  const independent=await factoryBatchDrain(bucket,{profileId,requestId,now:()=>clock,startDeadlineMs:30000,approve});
  assert.equal(independent.job.status,"completed");
  assert.equal(calls,3);
});
test("2959: unexpired canonical output mutex waits until exact expiry, not terminal failure or duplicate commit",async()=>{
  const bucket=new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,2)});
  let clock=1000;
  const busy=records[0].id, expiry=900000, commits=[];
  const first=await factoryBatchDrain(bucket,{profileId,requestId,now:()=>clock,approve:async id=>{
    if(id===busy)throw Object.assign(Error("Output approval already in progress"),{status:409,code:"OUTPUT_APPROVAL_LOCK_BUSY",retry_at_ms:expiry});
    commits.push(id);
  }});
  assert.equal(first.job.items.find(i=>i.id===busy).status,"pending");
  assert.equal(first.job.items.find(i=>i.id===busy).next_attempt_ms,expiry+1000);
  assert.equal(commits.length,1);
  const early=await factoryBatchDrain(bucket,{profileId,requestId,now:()=>clock,approve:async id=>commits.push(id)});
  assert.equal(early.processed,0);
  clock=expiry+1001;
  const last=await factoryBatchDrain(bucket,{profileId,requestId,now:()=>clock,approve:async id=>commits.push(id)});
  assert.equal(last.job.status,"completed");
  assert.equal(new Set(commits).size,2);
  assert.equal(commits.length,2);
});
test("2959: other 409 errors stay terminal, not lock contention",async()=>{
  const bucket=new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,1)});
  const result=await factoryBatchDrain(bucket,{profileId,requestId,approve:async()=>{throw Object.assign(Error("Fresh review required"),{status:409});}});
  assert.equal(result.job.items[0].status,"failed");
});

test("#2959 Supabase circuit outage freezes 11 pending siblings without spending attempts, then resumes original 20", async () => {
  const bucket = new FakeR2();
  await factoryBatchEnqueue(bucket, opts);
  let clock = Date.now();
  const calls = new Map();
  const committed = new Set();
  let healthy = true;
  const approve = async id => {
    calls.set(id, (calls.get(id) || 0) + 1);
    if (!healthy) throw Error("Supabase circuit open (The operation was aborted due to timeout); try again later");
    assert.ok(!committed.has(id), "successful sibling must never replay");
    committed.add(id);
  };
  const drain = maxItems => factoryBatchDrain(bucket, {profileId,requestId,maxItems,approve,
    supabaseOutageRecovery:true,now:()=>clock,makeOwner:()=>crypto.randomUUID()});
  await drain(9);
  healthy = false;
  let result = await drain(20);
  assert.equal(result.processed,1);
  assert.equal(result.job.status,"running");
  assert.equal(factoryBatchCounts(result.job).approved_count,9);
  assert.equal(factoryBatchCounts(result.job).pending_count,11);
  assert.equal(factoryBatchCounts(result.job).failed_count,0);
  for(let i=0;i<8;i++){
    const before = [...result.job.items].find(row=>row.status==="pending");
    assert.equal(factoryBatchItemProgress(before,{nowMs:clock}).pending_reason,"supabase_outage_wait");
    assert.ok(result.job.items.filter(row=>row.status==="pending").every(row=>row.attempts===0 || !row.attempts));
    assert.equal(factoryBatchCronSelectJobs([{profileId,requestId,job:result.job}],{nowMs:clock}).length,0);
    assert.equal((await drain(20)).processed,0);
    clock = Math.max(...result.job.items.map(row=>row.next_attempt_ms||0))+1;
    result = await drain(20);
    assert.equal(result.processed,1);
  }
  healthy = true;
  clock = Math.max(...result.job.items.map(row=>row.next_attempt_ms||0))+1;
  result = await drain(20);
  assert.equal(result.job.status,"completed");
  assert.equal(committed.size,20);
  assert.equal(factoryBatchCounts(result.job).approved_count,20);
  assert.equal(factoryBatchCounts(result.job).failed_count,0);
  assert.equal((await drain(20)).processed,0);
});

test("#2959 historical outage recovery requires exact independent intent proof and preserves retry counters", async()=>{
  const bucket = new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,2)});
  const key = "studio/state/factory-approvals/v2/jobs/"+profileId+"/"+requestId+".json";
  const job = bucket.objects.get(key).value;
  job.status="completed";
  Object.assign(job.items[0],{status:"approved"});
  Object.assign(job.items[1],{status:"failed",error:"Supabase circuit open (timeout); try again later",attempts:5,auto_retry_count:1,total_attempts:6});
  const exact={profileId,requestId,recordId:records[1].id,outputId:records[1].output_id};
  const bad=await factoryBatchRetrySupabaseOutageOnce(bucket,{...exact,verifyOriginalIntent:async()=>false});
  assert.equal(bad.items[1].status,"failed");
  const good=await factoryBatchRetrySupabaseOutageOnce(bucket,{...exact,verifyOriginalIntent:async()=>true});
  assert.equal(good.items[0].status,"approved");
  assert.equal(good.items[1].status,"pending");
  assert.equal(good.items[1].auto_retry_count,1);
  assert.equal(good.items[1].total_attempts,6);
  assert.equal(good.items[1].supabase_outage_recovered,true);
  assert.match(good.items[1].failure_history[0].error,/circuit open/);
});

test("#2959 non-outage authorization and generic failures keep existing terminal/bounded behavior", async()=>{
  const bucket = new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,1)});
  const result=await factoryBatchDrain(bucket,{profileId,requestId,supabaseOutageRecovery:true,
    approve:async()=>{throw Error("Cannot approve: publishing hold is active")}});
  assert.equal(result.job.items[0].status,"failed");
  const exact={profileId,requestId,recordId:records[0].id,outputId:records[0].output_id};
  const denied=await factoryBatchRetrySupabaseOutageOnce(bucket,{...exact,verifyOriginalIntent:async()=>true});
  assert.equal(denied.items[0].status,"failed");
});

test("#2959 exact request timeout pauses the queue and does not consume recovery attempts", async()=>{
  const bucket=new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,2)});
  const result=await factoryBatchDrain(bucket,{profileId,requestId,supabaseOutageRecovery:true,
    approve:async()=>{throw Error("Supabase request timed out")}});
  assert.equal(result.processed,1);
  assert.equal(factoryBatchCounts(result.job).pending_count,2);
  assert.equal(result.job.items[0].attempts,0);
  assert.equal(result.job.items[0].supabase_outage_wait,true);
});
test("#2959 one guarded reclassification of a stranded previously recovered request timeout; never manual",async()=>{
  const bucket=new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,2)});
  const key="studio/state/factory-approvals/v2/jobs/"+profileId+"/"+requestId+".json";
  const job=bucket.objects.get(key).value;
  job.status="completed";
  Object.assign(job.items[0],{status:"approved"});
  Object.assign(job.items[1],{status:"failed",error:"Supabase request timed out",supabase_outage_recovered:true,total_attempts:6});
  const exact={profileId,requestId,recordId:records[1].id,outputId:records[1].output_id};
  assert.equal(factoryBatchRetryEligible(job.items[1]),false);
  assert.equal((await factoryBatchRetrySupabaseOutageOnce(bucket,{...exact,verifyOriginalIntent:async()=>false})).items[1].status,"failed");
  const recovered=await factoryBatchRetrySupabaseOutageOnce(bucket,{...exact,verifyOriginalIntent:async()=>true});
  assert.equal(recovered.items[0].status,"approved");
  assert.equal(recovered.items[1].status,"pending");
  assert.equal(recovered.items[1].supabase_outage_timeout_reclassified,true);
  assert.equal(recovered.items[1].total_attempts,6);
  const current=bucket.objects.get(key).value;
  current.status="completed";
  Object.assign(current.items[1],{status:"failed",error:"Supabase request timed out"});
  assert.equal((await factoryBatchRetrySupabaseOutageOnce(bucket,{...exact,verifyOriginalIntent:async()=>true})).items[1].status,"failed");
});
test("#2959 terminal recovery gives recent outage ledgers a fair bounded window without expanding probes",()=>{
  const now=Date.parse("2026-12-18T15:00:00Z");
  const make=(requestId,error,age)=>({requestId,job:{status:"completed",created_at:new Date(now-age).toISOString(),items:[{status:"failed",error}]}});
  const old=Array.from({length:12},(_,i)=>make("old"+i,"validation failure",3*86400000));
  const recent=["la","chicago","ny"].map(i=>make(i,"Supabase request timed out",3600000));
  const selection=factoryBatchTerminalRecoveryCandidates([...old,...recent],now);
  assert.equal(selection.length,4);
  assert.equal(selection.filter(x=>recent.includes(x)).length,3);
  assert.equal(selection.filter(x=>old.includes(x)).length,1);
  assert.deepEqual(factoryBatchTerminalRecoveryCandidates([],now),[]);
});

test("exact owner discard retains failed attempt, leaves sibling approval unchanged, is idempotent", async () => {
  const bucket = new FakeR2();
  const target = records[0], sibling = records[1];
  await factoryBatchEnqueue(bucket, {...opts, records:[target,sibling]});
  await factoryBatchDrain(bucket, {profileId,requestId,approve:async item=>{
    if(item===target.id)throw new Error("wrong market");
  },maxItems:2,makeOwner:()=>"retirement-fixture"});
  const before = await factoryBatchRead(bucket,profileId,requestId);
  assert.equal(before.items[0].status,"failed");
  assert.equal(before.items[1].status,"approved");
  const canonical = {
    id:"output-uuid",airtable_record_id:target.id,output_number:target.output_id,
    content_profile_id:"profile-uuid",content_item_id:"parent-uuid",
    output_status:"Skipped",review_status:"Skipped",publish_status:"Not Ready",
    do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,
    scheduled_post_date:null,studio_scheduled_at:null,youtube_scheduled_publish_at:null,
    published_at:null,platform_post_url:null,
    retirement:{schema:"studio.factory-exact-retirement.1",reason:"owner_discard_wrong_market_20261219",
      output_id:"output-uuid",record_id:target.id,output_number:target.output_id,profile_id:"profile-uuid",
      content_item_id:"parent-uuid",publishing_authorized:false,at:"2026-12-19T16:00:00Z"}
  };
  const args={profileId,requestId,recordId:target.id,outputId:target.output_id};
  for (const bad of [null,{...canonical,output_status:"Published"},{...canonical,scheduled_post_date:"2026-12-20"},
      {...canonical,retirement:{...canonical.retirement,output_number:999}}])
    await assert.rejects(factoryBatchMarkDiscarded(bucket,{...args,verifyDiscarded:async()=>bad}),/not confirmed/);
  assert.deepEqual(await factoryBatchRead(bucket,profileId,requestId),before);
  const joined={...canonical,profile:{airtable_record_id:profileId},content:{content_profile_id:canonical.content_profile_id}};
  let projectedReads=0;
  const recover=async rows=>factoryBatchRecoverExactRetirement(bucket,{...args,owner:"receipt-only-test",
    loadCanonical:async(id,number)=>{projectedReads++;assert.equal(id,target.id);assert.equal(number,target.output_id);return rows;}});
  assert.equal(await recover([{...joined,profile:{airtable_record_id:"different-profile"}}]),"supabase_retirement_readback_unverified");
  assert.equal(await recover([{...joined,content:{content_profile_id:"different-parent-profile"}}]),"supabase_retirement_readback_unverified");
  assert.equal(await recover([{...joined,retirement:null}]),"supabase_failure_requires_manual_review");
  assert.equal(await recover([{...joined,retirement:null,output_status:"Ready for Review"}]),"ordinary");
  assert.equal(await recover([joined,joined]),"supabase_retirement_readback_unverified");
  assert.deepEqual(await factoryBatchRead(bucket,profileId,requestId),before);
  projectedReads=0;
  assert.equal(await recover([joined]),"authoritative_output_removed");
  assert.equal(projectedReads,1);
  const result=await factoryBatchRead(bucket,profileId,requestId);
  assert.equal(result.items[0].status,"skipped_removed");
  assert.match(result.items[0].removed_original_error,/wrong market/);
  assert.deepEqual(result.items[1],before.items[1]);
  assert.deepEqual(factoryBatchCounts(result),{total:2,approved_count:1,skipped_count:1,failed_count:0,pending_count:0,done_count:2});
  assert.equal(factoryBatchSummary(result).items[0].discard_receipt.reason,"owner_discard_wrong_market_20261219");
  assert.deepEqual(await factoryBatchMarkDiscarded(bucket,{...args,verifyDiscarded:async()=>{throw Error("unnecessary read");}}),result);
  await assert.rejects(factoryBatchMarkDiscarded(bucket,{...args,recordId:sibling.id,outputId:sibling.output_id,verifyDiscarded:async()=>canonical}),/Only a failed item/);
});

test("terminal recovery keeps unresolved failures visible, fences concurrent probes, and rotates to other due failures", async () => {
  const bucket = new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,2)});
  await factoryBatchDrain(bucket,{profileId,requestId,approve:async()=>{throw Error("deterministic validation failure");},maxItems:2,makeOwner:()=>"terminal-probe"});
  const job=await factoryBatchRead(bucket,profileId,requestId);
  const now=Date.parse("2026-12-28T07:00:00Z");
  const item=factoryBatchSelectTerminalFailure(job,now);
  assert.ok(item);
  const args={profileId,requestId,item,nowMs:now};
  const claims=await Promise.all([factoryBatchClaimTerminalProbe(bucket,args),factoryBatchClaimTerminalProbe(bucket,args)]);
  assert.equal(claims.filter(Boolean).length,1);
  const probe=claims.find(Boolean);
  const during=await factoryBatchRead(bucket,profileId,requestId);
  assert.notEqual(factoryBatchSelectTerminalFailure(during,now).id,item.id);
  assert.equal(await factoryBatchClaimTerminalProbe(bucket,{...args,nowMs:now+15*60000}),null);
  await factoryBatchFinishTerminalProbe(bucket,{...args,probe,outcome:"supabase_failure_awaiting_schedule_reconciliation",nowMs:now+1000});
  const after=await factoryBatchRead(bucket,profileId,requestId);
  const observed=factoryBatchSummary(after).items.find(row=>row.id===item.id);
  assert.equal(observed.status,"failed");
  assert.equal(observed.terminal_recovery.outcome,"supabase_failure_awaiting_schedule_reconciliation");
  assert.equal(observed.terminal_recovery.next_check_at,new Date(now+121000).toISOString());
  assert.equal(observed.terminal_recovery.token,undefined);
  assert.equal(await factoryBatchClaimTerminalProbe(bucket,{...args,nowMs:now+119000}),null);
  const next=await factoryBatchClaimTerminalProbe(bucket,{...args,nowMs:now+122000});
  assert.equal(next.checks,2);
  await factoryBatchFinishTerminalProbe(bucket,{...args,probe,outcome:"stale",nowMs:now+123000});
  assert.equal((await factoryBatchRead(bucket,profileId,requestId)).items.find(row=>row.id===item.id).terminal_recovery.token,next.token);
  await factoryBatchFinishTerminalProbe(bucket,{...args,probe:next,outcome:"supabase_failure_awaiting_system_repair",nowMs:now+124000});
  assert.equal(factoryBatchSummary(await factoryBatchRead(bucket,profileId,requestId)).items.find(row=>row.id===item.id).terminal_recovery.next_check_at,new Date(now+424000).toISOString());
});
test("terminal probe cannot overwrite independently reconciled success or newly failed generations",async()=>{
  const bucket=new FakeR2();
  await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,1)});
  await factoryBatchDrain(bucket,{profileId,requestId,approve:async()=>{throw Error("deterministic failure");},maxItems:1,makeOwner:()=>"terminal-success"});
  const before=await factoryBatchRead(bucket,profileId,requestId),item=before.items[0];
  const args={profileId,requestId,item,nowMs:Date.now()};
  const probe=await factoryBatchClaimTerminalProbe(bucket,args);
  await factoryBatchMarkAlreadySatisfied(bucket,{profileId,requestId,recordId:item.id,outputId:item.output_id,verifySatisfied:async()=>true});
  await factoryBatchFinishTerminalProbe(bucket,{...args,probe,outcome:"supabase_failure_requires_manual_review"});
  const after=await factoryBatchRead(bucket,profileId,requestId);
  assert.equal(after.items[0].status,"already_satisfied");
  assert.equal(factoryBatchSummary(after).items[0].terminal_recovery,null);
  assert.equal(await factoryBatchClaimTerminalProbe(bucket,args),null);
});

test("native Factory terminal activity retains unique output IDs, not attempts; older writes never replace newer evidence",async()=>{
 const bucket=new FakeR2(),now=Date.parse("2026-12-28T07:30:00Z");
 assert.equal(await readFactoryTerminalActivity(bucket,now),null);
 const item=records[0];
 await factoryBatchRecordTerminalActivity(bucket,{item,outcome:"terminal_probe_unavailable",nowMs:now-3000});
 await factoryBatchRecordTerminalActivity(bucket,{item,outcome:"already_authoritative_success",nowMs:now-2000});
 assert.equal(await factoryBatchRecordTerminalActivity(bucket,{item,outcome:"terminal_probe_unavailable",nowMs:now-2500}),false);
 await factoryBatchRecordTerminalActivity(bucket,{item:records[1],outcome:"verified_original_intent_retry_queued",nowMs:now-1000});
 await factoryBatchRecordTerminalActivity(bucket,{item:records[2],outcome:"supabase_failure_awaiting_system_repair",nowMs:now-500});
 assert.deepEqual(await readFactoryTerminalActivity(bucket,now),{latestAt:now-500,fresh:true,uniqueOutputIds:3,verifiedPriorDisposition:1,retryQueued:1,unresolvedOrRouted:1,historyLimit:24});
});

test("Factory natural invocation preserves terminal history and rejects stale invocation",async()=>{
 const b=new FakeR2(),now=Date.parse("2026-12-31T18:00:00Z");
 const invocation={source:"natural_factory_cron",startedAt:now-1000,settledAt:now,status:"returned",
  indexedJobs:0,historicalJobs:0,dispatchedProfiles:0,receiptChecks:0,terminalAttempts:0,terminalReturns:0,errors:0};
 assert.equal(await recordFactoryRecoveryInvocation(b,invocation,now),"recorded");
 assert.equal(await recordFactoryRecoveryInvocation(b,invocation,now),"stale");
 await factoryBatchRecordTerminalActivity(b,{item:records[0],outcome:"terminal_probe_unavailable",nowMs:now+1});
 let d=await readFactoryTerminalActivity(b,now+2);
 assert.equal(d.invocation.settledAt,now);assert.equal(d.unresolvedOrRouted,1);
 assert.equal(await recordFactoryRecoveryInvocation(b,{...invocation,startedAt:now+2,settledAt:now+3},now+3),"recorded");
 d=await readFactoryTerminalActivity(b,now+4);assert.equal(d.invocation.settledAt,now+3);assert.equal(d.unresolvedOrRouted,1);
});


test("Quality native gallery repair is exact, one-shot and preserves all other outcomes",async()=>{
 const bucket=new FakeR2(), message="Native gallery readiness count disagrees with verified final slides";
 await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,3),submittedBy:"recAuthUser123456"});
 await factoryBatchDrain(bucket,{profileId,requestId,approve:async id=>{if(id===records[0].id)throw Error(message);if(id===records[1].id)throw Error("other failure");}});
 const retry={profileId,requestId,recordId:records[0].id,outputId:records[0].output_id,galleryCountRepair:true};
 const denied=await factoryBatchRetryOriginalIntentOnce(bucket,{...retry,verifyOriginalIntent:async()=>false});
 assert.equal(denied.items[0].status,"failed");
 const queued=await factoryBatchRetryOriginalIntentOnce(bucket,{...retry,verifyOriginalIntent:async()=>true});
 assert.equal(queued.items[0].gallery_count_repair,true);
 assert.equal(queued.items[0].failure_history.at(-1).error,message);
 assert.equal(queued.items[1].status,"failed");
 assert.equal(queued.items[2].status,"approved");
 assert.equal(queued.submitted_by,"recAuthUser123456");
 await factoryBatchDrain(bucket,{profileId,requestId,approve:async()=>{throw Error(message);}});
 const again=await factoryBatchRetryOriginalIntentOnce(bucket,{...retry,verifyOriginalIntent:async()=>true});
 assert.equal(again.items[0].status,"failed");
 assert.equal(again.items[0].auto_retry_count,1);
});
test("manual Repair & Retry queues only count failures in a mixed original batch",async()=>{
 const bucket=new FakeR2(), message="Native gallery readiness count disagrees with verified final slides";
 await factoryBatchEnqueue(bucket,{...opts,records:records.slice(0,3)});
 await factoryBatchDrain(bucket,{profileId,requestId,approve:async id=>{if(id===records[0].id)throw Error(message);if(id===records[1].id)throw Error("other failure");}});
 const queued=await factoryBatchRetry(bucket,profileId,requestId,{repairOnly:true});
 assert.equal(queued.items[0].gallery_count_repair,true);
 assert.equal(queued.items[0].status,"pending");
 assert.equal(queued.items[1].status,"failed");
 assert.equal(queued.items[2].status,"approved");
});
