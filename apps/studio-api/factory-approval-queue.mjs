import { factoryApprovalItemTiming, factoryApprovalTimingReport, normalizeFactoryApprovalTimeline } from "./factory-approval-timings.mjs";

/**
 * Durable Factory approval batches: R2 CAS per request + a CAS profile mutex.
 * Browser-independent: HTTP waitUntil starts work, cron reclaims pending jobs.
 */
export const FACTORY_BATCH_PREFIX = "studio/state/factory-approvals/v2";
export const FACTORY_BATCH_LEASE_MS = 12 * 60 * 1000;
const ID = /^rec[A-Za-z0-9]+$/;
const RID = /^[A-Za-z0-9_-]{12,128}$/;
const done = new Set(["approved", "already_satisfied", "skipped_removed", "superseded_duplicate", "failed"]);
const activeJob = job => ["queued", "running"].includes(job?.status);
const FACTORY_ACTIVE_INDEX_PREFIX = FACTORY_BATCH_PREFIX + "/active-profiles/";
const INDEX_RESERVATION_GRACE_MS = 5 * 60 * 1000;

function assertBucket(bucket) {
  if (!bucket?.put || !bucket?.get || !bucket?.list) throw Error("STUDIO_MEDIA R2 storage required");
}
export function factoryBatchKey(profileId, requestId) {
  if (!ID.test(String(profileId || "")) || !RID.test(String(requestId || ""))) throw Error("Invalid batch identity");
  return FACTORY_BATCH_PREFIX + "/jobs/" + profileId + "/" + requestId + ".json";
}
export function factoryBatchLockKey(profileId) {
  if (!ID.test(String(profileId || ""))) throw Error("Invalid profile");
  return FACTORY_BATCH_PREFIX + "/locks/" + profileId + ".json";
}
export function factoryBatchCounts(job) {
  const items = Array.isArray(job?.items) ? job.items : [];
  const result = { total: items.length, approved_count: 0, skipped_count: 0, failed_count: 0, pending_count: 0 };
  for (const item of items) {
    if (item.status === "approved") result.approved_count++;
    else if (item.status === "already_satisfied" || item.status === "skipped_removed" || item.status === "superseded_duplicate") result.skipped_count++;
    else if (item.status === "failed") result.failed_count++;
    else result.pending_count++;
  }
  return { ...result, done_count: result.approved_count + result.skipped_count + result.failed_count };
}
/** A failed row leaves the active desk only AFTER an external exception audit is
 * durably saved and independently verified. Failed status/error are retained. */
export function factoryBatchFailureRouted(item) {
  const audit = item?.exception_recovery;
  return item?.status === "failed" && audit?.state === "routed" &&
    typeof audit.event_key === "string" && audit.event_key.length > 0 &&
    typeof audit.reason === "string" && audit.reason.length > 0 &&
    Number.isFinite(Date.parse(audit.at));
}
export const isNativeGalleryCountFailure = error => String(error || "") === "Native gallery readiness count disagrees with verified final slides";
/** One explicitly requested retry of a terminal failed row; no broad replay. */
export function factoryBatchRetryEligible(item) {
  return item?.status === "failed" && !factoryBatchFailureRouted(item) &&
    !factoryBatchFailure(new Error(item.error || "")).supabaseOutage &&
    !item.supabase_outage_recovered && !item.supabase_outage_wait &&
    Number(item.manual_retry_count || 0) + Number(item.auto_retry_count || 0) < 1;
}
/** A superseded_duplicate item is a terminal batch-ledger bookkeeping state.
 * It never changes or removes the authoritative Platform Output; the older
 * matching approval batch retains full responsibility for remaining work.
 * Only write it through exact-set verified, profile-lock-protected recovery. */
/** Only unresolved failures and live work belong on the active Factory desk. */
export function factoryBatchNeedsAttention(job) {
  if (!job) return false;
  const counts = factoryBatchCounts(job);
  return counts.pending_count > 0 ||
    (job.items || []).some(item => item.status === "failed" && !factoryBatchFailureRouted(item)) ||
    !["completed", "failed"].includes(job.status);
}
/** Public, bounded progress projection shared by single and global R2 batches.
 * Unknown legacy checkpoints remain "Processing"; never invent an active phase. */
export function factoryBatchItemProgress(item, { nowMs = Date.now(), claim = null } = {}) {
  const status = String(item?.status || "pending");
  const phase = status === "failed" ? "failed"
    : ["approved","already_satisfied","skipped_removed","superseded_duplicate"].includes(status) ? "completed"
    : status === "pending" ? "queued"
    : ["validating","approving","verifying"].includes(item?.processing_stage)
      ? item.processing_stage : "processing";
  const events = Array.isArray(item?.timeline) ? item.timeline : [];
  const attemptStarted = item?.attempt_started_at ||
    [...events].reverse().find(row => row.state === "processing")?.at || null;
  const lastProgress = item?.last_progress_at || events.at(-1)?.at || null;
  const completedAt = item?.completed_at ||
    (phase === "completed" || phase === "failed" ? events.at(-1)?.at || null : null);
  const retryAt = Number(item?.next_attempt_ms || 0);
  const pendingReason = !item ? "missing_child_item" : status === "pending"
    ? item?.supabase_outage_wait ? "supabase_outage_wait"
      : retryAt > nowMs ? "retry_backoff"
      : claim?.state === "active" ? "profile_claim_active"
      : claim?.state === "expired" ? "profile_claim_expired"
      : claim?.state === "unclaimed" ? "eligible_unclaimed"
      : "awaiting_dispatch_claim_unobserved"
    : status === "processing" ? claim?.state === "expired" ? "processing_claim_expired"
      : claim?.state === "unclaimed" ? "processing_without_profile_claim"
      : claim?.state === "active" ? "processing_claim_active" : "processing_claim_unobserved"
    : null;
  return {
    phase, pending_reason: pendingReason,
    retry_not_before_at: retryAt > 0 ? new Date(retryAt).toISOString() : null,
    profile_claim_state: claim?.state || "unobserved",
    profile_claim_expires_at: claim?.expires_at || null,
    attempt_started_at: attemptStarted,
    stage_started_at: item?.stage_started_at || attemptStarted,
    last_progress_at: lastProgress,
    completed_at: completedAt,
    next_attempt_ms: Number(item?.next_attempt_ms || 0),
    total_attempts: Number(item?.total_attempts || item?.attempts || 0),
    auto_retry_count: Number(item?.auto_retry_count || 0),
    manual_retry_count: Number(item?.manual_retry_count || 0),
  };
}

export function factoryBatchSummary(job, options = {}) {
  if (!job) return { ok: true, batch: true, status: "idle", job_id: null, items: [] };
  const counts = factoryBatchCounts(job);
  const timing_report = factoryApprovalTimingReport(job.items || []);
  return {
    ok: true, batch: true, job_id: job.id, profile_id: job.profile_id,
    request_id: job.request_id, created_at: job.created_at, updated_at: job.updated_at,
    status: job.status, ...counts, timing_report,
    can_retry: ["completed", "failed"].includes(job.status) && job.items.some(factoryBatchRetryEligible),
    items: job.items.map(item => ({
      id: item.id, output_id: item.output_id, platform: item.platform,
      format: item.format, title: item.title || null, content_id: item.content_id || null,
      status: item.status, error: item.error || null,
      exception_recovery: item.exception_recovery || null,
      terminal_recovery: terminalProbeProjection(item),
      manual_retry_count: Number(item.manual_retry_count || 0),
      auto_retry_count: Number(item.auto_retry_count || 0),
      failure_history: item.failure_history || [],
      removed_original_error: item.removed_original_error || null,
      removed_reason: item.removed_reason || null,
      discard_receipt: item.discard_receipt || null,
      previous_failure_error: item.previous_failure_error || null,
      ...factoryBatchItemProgress(item, options),
      timing: factoryApprovalItemTiming(item),
    })),
  };
}
export function factoryBatchBuild({ profileId, requestId, records, note = "", groupRequestId = null, submittedBy = null, now = new Date().toISOString() }) {
  factoryBatchKey(profileId, requestId);
  if (groupRequestId !== null && !/^[A-Za-z0-9_-]{12,128}$/.test(String(groupRequestId))) throw Error("Invalid parent group request ID");
  if (!Array.isArray(records) || !records.length || records.length > 100) throw Error("Select 1–100 output records");
  const seen = new Set(), items = [];
  for (const record of records) {
    const id = String(record?.id || "").trim();
    if (!ID.test(id)) throw Error("Invalid output record ID");
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id, output_id: record.output_id || null, platform: record.platform || null,
      format: record.format || null,
      title: String(record.title || "").slice(0, 180) || null,
      content_id: record.content_id || null,
      status: "pending", error: null,
      attempts: 0, total_attempts: 0, next_attempt_ms: 0,
      timeline: [{ state: "queued", at: now, attempt: 0 }],
    });
  }
  return {
    schema: "studio.factory-batch.2", id: "fb_" + requestId, request_id: requestId,
    profile_id: profileId, group_request_id: groupRequestId,
    // Bound to the authenticated HTTP submitter, never a browser-provided name.
    // Old queued batches remain null rather than acquiring a fabricated actor.
    submitted_by: /^rec[A-Za-z0-9]{14}$/.test(String(submittedBy || "")) ? submittedBy : null,
    status: "queued", created_at: now, updated_at: now,
    notes: String(note || "").slice(0, 3000), items,
  };
}
async function get(bucket, key) {
  const obj = await bucket.get(key);
  return obj ? { value: JSON.parse(await obj.text()), etag: obj.etag } : null;
}
async function putAbsent(bucket, key, value) {
  return bucket.put(key, JSON.stringify(value), {
    onlyIf: new Headers({ "If-None-Match": "*" }),
    httpMetadata: { contentType: "application/json" },
    customMetadata: { factory_status: String(value.status || ""), factory_failed: String(factoryBatchCounts(value).failed_count), factory_active: String(factoryBatchNeedsAttention(value)), factory_group: String(value.group_request_id || "") },
  });
}
async function putMatch(bucket, key, value, etag) {
  return bucket.put(key, JSON.stringify(value), {
    onlyIf: { etagMatches: etag },
    httpMetadata: { contentType: "application/json" },
    customMetadata: { factory_status: String(value.status || ""), factory_failed: String(factoryBatchCounts(value).failed_count), factory_active: String(factoryBatchNeedsAttention(value)), factory_group: String(value.group_request_id || "") },
  });
}
async function cas(bucket, key, fn, max = 8) {
  for (let i = 0; i < max; i++) {
    const old = await get(bucket, key);
    if (!old) throw Error("Factory batch record disappeared");
    const next = fn(old.value);
    if (!next) return old.value;
    if (key.startsWith(FACTORY_BATCH_PREFIX + "/jobs/") && !activeJob(old.value) && activeJob(next)) {
      // Index reactivation before the authoritative ledger CAS. An orphan hint is harmless.
      await factoryBatchIndexRemember(bucket, next);
    }
    if (await putMatch(bucket, key, next, old.etag)) return next;
  }
  throw Error("Concurrent batch update; retry after reading current status");
}

/** Non-authoritative active-work hints. No new database writes, binding or approval authority. */
function factoryActiveIndexKey(profileId) {
  if (!ID.test(String(profileId || ""))) throw Error("Invalid active index profile");
  return FACTORY_ACTIVE_INDEX_PREFIX + profileId + ".json";
}
async function mutateFactoryActiveIndex(bucket, profileId, update) {
  const key = factoryActiveIndexKey(profileId);
  for (let attempt = 0; attempt < 8; attempt++) {
    const prior = await get(bucket, key);
    const old = prior?.value || { schema: "studio.factory-active-index.1", profile_id: profileId, entries: [] };
    if (old.schema !== "studio.factory-active-index.1" || old.profile_id !== profileId || !Array.isArray(old.entries)) {
      throw Error("Factory active index identity mismatch");
    }
    const entries = update(old.entries);
    if (!entries) return old;
    const next = { ...old, entries };
    const saved = prior ? await putMatch(bucket, key, next, prior.etag) : await putAbsent(bucket, key, next);
    if (saved) return next;
  }
  throw Error("Factory active index CAS contention");
}
export async function factoryBatchIndexRemember(bucket, job, { refresh = true, nowMs = Date.now() } = {}) {
  if (!activeJob(job)) return false;
  const profileId = job.profile_id, requestId = job.request_id;
  factoryBatchKey(profileId, requestId);
  try {
    const token = crypto.randomUUID();
    await mutateFactoryActiveIndex(bucket, profileId, entries => {
      if (!refresh && entries.some(row => row.request_id === requestId)) return null;
      return entries.filter(row => row.request_id !== requestId).concat({
        request_id: requestId, token, registered_ms: nowMs,
      });
    });
    return true;
  } catch (error) {
    // Preserve historical recovery if the secondary index is unavailable.
    console.warn("Factory active index registration deferred", requestId, String(error?.message || error).slice(0, 140));
    return false;
  }
}
export async function factoryBatchActiveIndexProfiles(bucket) {
  const page = await bucket.list({ prefix: FACTORY_ACTIVE_INDEX_PREFIX, limit: 100 });
  const profileIds = (page.objects || []).map(row =>
    String(row.key).slice(FACTORY_ACTIVE_INDEX_PREFIX.length).replace(/\.json$/, ""))
    .filter(id => ID.test(id));
  return { profileIds, complete: !page.truncated };
}
export async function factoryBatchActiveIndexCandidates(bucket, profileId, { nowMs = Date.now(), maxScan = 100 } = {}) {
  const index = (await get(bucket, factoryActiveIndexKey(profileId)))?.value;
  if (!index) return { found: false, complete: true, candidates: [] };
  if (index.schema !== "studio.factory-active-index.1" || index.profile_id !== profileId || !Array.isArray(index.entries)) {
    throw Error("Factory active index identity mismatch");
  }
  const limit = Math.max(1, Math.min(200, Math.trunc(maxScan) || 100));
  const entries = [...index.entries].sort((a,b) => a.registered_ms - b.registered_ms ||
    String(a.request_id).localeCompare(String(b.request_id))).slice(0, limit);
  const candidates = [], stale = new Map();
  for (let start = 0; start < entries.length; start += 12) {
    const rows = await Promise.all(entries.slice(start, start + 12).map(async entry => {
      if (!RID.test(String(entry.request_id || "")) || !entry.token) return null;
      const job = await factoryBatchRead(bucket, profileId, entry.request_id);
      if (!job || (!activeJob(job) && ["completed", "failed"].includes(job.status))) {
        // A new activation reserves a new token BEFORE its ledger CAS. Grace
        // protects that in-flight activation; token comparison fences pruning.
        if (nowMs - Number(entry.registered_ms || 0) >= INDEX_RESERVATION_GRACE_MS) stale.set(entry.request_id, entry.token);
        return null;
      }
      if (!activeJob(job) || job.profile_id !== profileId || job.request_id !== entry.request_id ||
          !Array.isArray(job.items) || new Set(job.items.map(item => item.id)).size !== job.items.length) return null;
      return { profileId, requestId: entry.request_id, job };
    }));
    candidates.push(...rows.filter(Boolean));
  }
  if (stale.size) {
    try {
      await mutateFactoryActiveIndex(bucket, profileId, rows => {
        const remaining = rows.filter(row => stale.get(row.request_id) !== row.token);
        return remaining.length === rows.length ? null : remaining;
      });
    } catch (error) {
      console.warn("Factory active index cleanup deferred", profileId, String(error?.message || error).slice(0, 140));
    }
  }
  return { found: true, complete: index.entries.length <= limit, candidates };
}

export async function factoryBatchEnqueue(bucket, options) {
  assertBucket(bucket);
  const job = factoryBatchBuild(options);
  const key = factoryBatchKey(job.profile_id, job.request_id);
  await factoryBatchIndexRemember(bucket, job);
  const written = await putAbsent(bucket, key, job);
  if (written) return { job, already_submitted: false };
  const prior = await get(bucket, key);
  if (!prior) throw Error("Submission still committing; inspect activity status");
  const previousIds = prior.value.items.map(x => x.id).join(",");
  if (previousIds !== job.items.map(x => x.id).join(",") ||
      (prior.value.group_request_id || null) !== (job.group_request_id || null)) {
    throw Error("request_id already bound to different outputs or parent group");
  }
  return { job: prior.value, already_submitted: true };
}
export async function factoryBatchRead(bucket, profileId, requestId) {
  assertBucket(bucket);
  return (await get(bucket, factoryBatchKey(profileId, requestId)))?.value || null;
}
export async function factoryBatchList(bucket, profileId, { limit = 40, maxScan = 2000 } = {}) {
  assertBucket(bucket);
  if (!ID.test(String(profileId || ""))) throw Error("Missing profile");
  const prefix = FACTORY_BATCH_PREFIX + "/jobs/" + profileId + "/";
  const meta = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    meta.push(...(page.objects || []));
    cursor = page.truncated ? page.cursor : null;
  } while (cursor && meta.length < maxScan);
  // R2 lists lexicographically by opaque request ID, NOT by recency.
  // Compare object upload dates first to avoid showing a random historic job
  // when more than one page of prior batches exists.
  meta.sort((a, b) => new Date(b.uploaded || 0) - new Date(a.uploaded || 0));
  const latest = meta.slice(0, Math.max(1, Math.min(limit, 40)));
  const rows = await Promise.all(latest.map(row => get(bucket, row.key)));
  return rows.filter(row => row?.value?.schema === "studio.factory-batch.2")
    .map(row => row.value)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}
/**
 * Read-only global Factory activity. Scan R2's canonical batch prefix (not the
 * selected Studio profile). Reads a bounded recent window, never rewrites jobs.
 * If the history is too large for the scan budget, explicitly mark it partial.
 * This is a recent-activity window; the number of old batches is not fabricated.
 */
export async function factoryBatchListGlobal(bucket, {
  profileId = "", limit = 30, maxScan = 2000, mode = "all", offset = 0,
} = {}) {
  assertBucket(bucket);
  if (profileId && !ID.test(String(profileId))) throw Error("Invalid Factory filter");
  if (!["all", "active", "completed"].includes(mode)) throw Error("Invalid Factory activity mode");
  const prefix = FACTORY_BATCH_PREFIX + "/jobs/";
  const budget = Math.max(1, Math.min(10000, Math.floor(Number(maxScan) || 2000)));
  const take = Math.max(1, Math.min(500, Math.floor(Number(limit) || 30)));
  const skip = Math.max(0, Math.min(1000, Math.floor(Number(offset) || 0)));
  const objects = [];
  let cursor;
  let complete = true;
  do {
    const remaining = budget - objects.length;
    if (remaining <= 0) { complete = false; break; }
    const page = await bucket.list({
      prefix, limit: Math.min(1000, remaining), include: ["customMetadata"],
      ...(cursor ? { cursor } : {}),
    });
    objects.push(...(page.objects || []));
    if (!page.truncated) { cursor = null; break; }
    if (!page.cursor || page.cursor === cursor) throw Error("Factory global batch cursor stalled");
    cursor = page.cursor;
  } while (cursor);
  if (cursor) complete = false;
  const match = /^studio\/state\/factory-approvals\/v2\/jobs\/(rec[A-Za-z0-9]+)\/([A-Za-z0-9_-]{12,128})\.json$/;
  const matching = objects.filter(row => {
    const parts = String(row.key || "").match(match);
    return parts && (!profileId || parts[1] === profileId);
  }).sort((a, b) => new Date(b.uploaded || 0) - new Date(a.uploaded || 0));
  const candidates = matching.filter(row => {
    const meta = row.customMetadata || {};
    if (mode !== "all" && meta.factory_group) return false;
    if (!meta.factory_status || mode === "all") return true; // legacy jobs require a read
    const attention = meta.factory_active === "true" ? true : meta.factory_active === "false" ? false
      : meta.factory_status !== "completed" || Number(meta.factory_failed || 0) > 0;
    return mode === "active" ? attention : !attention;
  });
  const qualified = [];
  const needed = skip + take + 1;
  // Read only metadata-matching jobs. The legacy metadata-less records are
  // examined for correctness, but never fetched on the usual fast path again.
  for (let index = 0; index < candidates.length && qualified.length < needed; index += 25) {
    const loaded = await Promise.all(candidates.slice(index, index + 25).map(row => get(bucket, row.key)));
    for (const entry of loaded) {
      const job = entry?.value;
      if (job?.schema !== "studio.factory-batch.2") continue;
      if (mode !== "all" && job.group_request_id) continue;
      if (mode === "active" && !factoryBatchNeedsAttention(job)) continue;
      if (mode === "completed" && factoryBatchNeedsAttention(job)) continue;
      qualified.push(job);
    }
  }
  return {
    jobs: qualified.slice(skip, skip + take),
    has_more: qualified.length > skip + take,
    complete: complete && matching.length <= take && mode === "all",
    scanned: objects.length, matched: matching.length,
  };
}

/**
 * Durable rolling cron cursor. R2 lists jobs lexicographically, so scanning
 * only the first 200 on every tick indefinitely starves later profile keys.
 * This checkpoint makes progress through ALL pages across cron invocations.
 * All writes use CAS so overlapping scheduled runs cannot corrupt the cursor.
 * A full scan resets to the beginning so newly enqueued keys are discovered.
 */
export const FACTORY_BATCH_CRON_CURSOR_KEY = FACTORY_BATCH_PREFIX + "/cron/scan-v1.json";
export async function factoryBatchCronScan(bucket, { maxScan = 200, pageSize = 100 } = {}) {
  assertBucket(bucket);
  const prefix = FACTORY_BATCH_PREFIX + "/jobs/";
  const size = Math.max(1, Math.min(1000, Math.floor(pageSize)));
  const budget = Math.max(1, Math.min(2000, Math.floor(maxScan)));
  let checkpoint = await get(bucket, FACTORY_BATCH_CRON_CURSOR_KEY);
  let cursor = checkpoint?.value?.cursor || undefined;
  let scanned = 0;
  const objects = [];
  while (scanned < budget) {
    const page = await bucket.list({
      prefix,
      limit: Math.min(size, budget - scanned),
      ...(cursor ? { cursor } : {}),
    });
    const entries = page.objects || [];
    objects.push(...entries);
    scanned += entries.length;
    if (!page.truncated) {
      cursor = undefined;
      break;
    }
    if (!page.cursor || page.cursor === cursor) {
      throw Error("R2 factory batch listing did not advance its cursor");
    }
    cursor = page.cursor;
  }
  const next = { cursor: cursor || null, updated_at: new Date().toISOString() };
  if (checkpoint) {
    await cas(bucket, FACTORY_BATCH_CRON_CURSOR_KEY, () => next);
  } else if (!await putAbsent(bucket, FACTORY_BATCH_CRON_CURSOR_KEY, next)) {
    await cas(bucket, FACTORY_BATCH_CRON_CURSOR_KEY, () => next);
  }
  return { objects, scanned, wrapped: !cursor, next_cursor: cursor || null };
}

/**
 * Schedule at most one child approval drain per Content Profile on each cron
 * tick. Multiple children of the same global Factory submission share the
 * per-profile R2 CAS lock: dispatching all of them simultaneously makes all
 * but one fail to claim and can starve an older child for many 5-minute ticks.
 * Oldest durable progress wins so active jobs rotate fairly between ticks.
 * Only jobs with an eligible nonterminal item consume a dispatch opportunity.
 */
export function factoryBatchCronSelectJobs(candidates = [], { maxProfiles = 5, nowMs = Date.now() } = {}) {
  const byProfile = new Map();
  for (const candidate of candidates) {
    const profileId = String(candidate?.profileId || "");
    const job = candidate?.job;
    if (!/^rec[A-Za-z0-9]+$/.test(profileId) || !job
      || !["queued", "running"].includes(job.status)) continue;
    const eligible = (job.items || []).some(item =>
      !done.has(item.status) && Number(item.next_attempt_ms || 0) <= nowMs
    );
    if (!eligible) continue;
    const timestamp = Date.parse(String(job.updated_at || job.created_at || ""));
    const orderMs = Number.isFinite(timestamp) ? timestamp : 0;
    const prior = byProfile.get(profileId);
    if (!prior || orderMs < prior.orderMs ||
        (orderMs === prior.orderMs && String(candidate.requestId) < String(prior.requestId))) {
      byProfile.set(profileId, { profileId, requestId: candidate.requestId, orderMs });
    }
  }
  return [...byProfile.values()]
    .sort((a, b) => a.orderMs - b.orderMs
      || a.profileId.localeCompare(b.profileId)
      || String(a.requestId).localeCompare(String(b.requestId)))
    .slice(0, Math.max(0, Math.min(5, Math.trunc(maxProfiles) || 0)));
}

// Read-only snapshot; never expose the owner token or claim that an active lease
// proves a live worker. A failed R2 read is unknown rather than idle.
export async function factoryBatchReadProfileClaim(bucket, profileId, nowMs = Date.now()) {
  try {
    const old = await get(bucket, factoryBatchLockKey(profileId));
    const value = old?.value;
    if (!value?.owner) return { state: "unclaimed", expires_at: null };
    const expiry = Number(value.expires_ms);
    if (!Number.isFinite(expiry) || expiry <= 0) return { state: "unobserved", expires_at: null };
    return { state: expiry > nowMs ? "active" : "expired", expires_at: new Date(expiry).toISOString() };
  } catch { return { state: "unobserved", expires_at: null }; }
}
export async function factoryBatchLock(bucket, profileId, owner, nowMs, leaseMs = FACTORY_BATCH_LEASE_MS) {
  const key = factoryBatchLockKey(profileId);
  for (let i = 0; i < 8; i++) {
    const old = await get(bucket, key);
    if (old?.value?.owner && old.value.expires_ms > nowMs) return false;
    const value = { owner, expires_ms: nowMs + leaseMs };
    const result = old ? await putMatch(bucket, key, value, old.etag) : await putAbsent(bucket, key, value);
    if (result) return true;
  }
  return false;
}
export async function factoryBatchUnlock(bucket, profileId, owner) {
  await cas(bucket, factoryBatchLockKey(profileId), old => old.owner === owner
    ? { owner: null, expires_ms: 0 } : null).catch(() => {});
}
export function factoryBatchFailure(error) {
  const code = Number(error?.status || error?.statusCode || 0);
  const message = String(error?.message || error || "Approval failed").slice(0, 450);
  const waitRender = /rendering is incomplete|waiting in render queue|still rendering/i.test(message);
  const waitApprovalLock = error?.code === "OUTPUT_APPROVAL_LOCK_BUSY" && Number.isFinite(Number(error.retry_at_ms));
  const transient = waitApprovalLock || waitRender || [408, 429].includes(code) || code >= 500
    || /timeout|rate limit|temporarily unavailable|network error/i.test(message);
  // Narrow signatures: do not turn arbitrary validation/authorization errors into retries.
  const supabaseRequestTimeout = /^Supabase request timed out$/i.test(message);
  const supabaseOutage = supabaseRequestTimeout || /^(?:Supabase circuit open\b|Supabase Content Profiles unavailable; Factory did not access Airtable\b)/i.test(message);
  return { message, transient, supabaseOutage, supabaseRequestTimeout, waitRender, waitApprovalLock, retryAtMs: waitApprovalLock ? Number(error.retry_at_ms) : null };
}
export async function factoryBatchDrain(bucket, options) {
  assertBucket(bucket);
  const { profileId, requestId, approve, maxItems = 6, maxElapsedMs = Infinity, startDeadlineMs = Infinity, supabaseOutageRecovery = false } = options;
  const now = options.now || (() => Date.now());
  const startedAt = now();
  if (startedAt >= startDeadlineMs) return { claimed: false, processed: 0, job: await factoryBatchRead(bucket, profileId, requestId) };
  const owner = (options.makeOwner || (() => crypto.randomUUID()))();
  const lock = await factoryBatchLock(bucket, profileId, owner, now());
  if (!lock) return { claimed: false, job: await factoryBatchRead(bucket, profileId, requestId) };
  let processed = 0, job;
  const key = factoryBatchKey(profileId, requestId);
  try {
    job = await factoryBatchRead(bucket, profileId, requestId);
    if (!job || ["completed", "failed"].includes(job.status)) return { claimed: true, processed, job };
    // A lock expires after an interrupted worker. Always reread canonical output
    // state in approve() before mutation on recovery.
    const sorted = job.items.filter(x => !/story/i.test(String(x.format || "")))
      .concat(job.items.filter(x => /story/i.test(String(x.format || ""))));
    for (const item of sorted) {
      // HTTP waitUntil has a bounded lifetime. Finish as many approvals as
      // the budget allows rather than hard-stopping after only five.
      // Remaining work stays durable for cron recovery after the client leaves.
      if (now() >= startDeadlineMs || processed >= maxItems || (processed > 0 && now() - startedAt >= maxElapsedMs)) break;
      if (done.has(item.status) || item.next_attempt_ms > now()) continue;
      const stamp = new Date(now()).toISOString();
      job = await cas(bucket, key, value => ({
        ...value, status: "running", updated_at: stamp,
        items: value.items.map(row => row.id === item.id
          ? { ...row, status: "processing", processing_stage: "processing",
            attempt_started_at: stamp, stage_started_at: stamp, last_progress_at: stamp,
            completed_at: null, attempts: (row.attempts || 0) + 1,
            total_attempts: (row.total_attempts || row.attempts || 0) + 1, error: null,
            timeline: [...(row.timeline || []), {
              state: "processing", at: stamp,
              attempt: (row.total_attempts || row.attempts || 0) + 1,
            }].slice(-180),
          }
          : row),
      }));
      processed++;
      const attempt = (item.total_attempts || item.attempts || 0) + 1;
      const events = [];
      const checkpoint = async state => {
        if (typeof state !== "string" || !/^[a-z_]{3,64}$/.test(state) || events.length >= 64) return;
        const at = new Date(now()).toISOString();
        events.push({ state, at, attempt });
        // Only actual observed phases are published live. Persist through
        // bounded R2 CAS so a slow provider/readback appears during the await.
        // Diagnostics must never become a prerequisite for approval writes.
        if (!["validating", "approving", "verifying"].includes(state)) return;
        try {
          await cas(bucket, key, value => {
            const current = value.items.find(row => row.id === item.id);
            if (current?.status !== "processing" || Number(current.total_attempts) !== attempt) return null;
            return { ...value, updated_at: at, items: value.items.map(row => row.id === item.id
              ? { ...row, processing_stage: state, stage_started_at: at, last_progress_at: at,
                  timeline: [...(row.timeline || []), { state, at, attempt }].slice(-180) }
              : row) };
          });
        } catch (error) {
          console.warn("Factory live phase checkpoint unavailable", requestId,
            String(error?.message || error).slice(0, 100));
        }
      };
      let outcome;
      let outage = false;
      try {
        const result = await approve(item.id, job, checkpoint);
        outcome = {
          status: result?.already_approved || result?.already_published ? "already_satisfied" : "approved",
          error: null, next_attempt_ms: 0, supabase_outage_wait: false, supabase_outage_checks: 0,
        };
      } catch (error) {
        const failure = factoryBatchFailure(error);
        const attempts = job.items.find(x => x.id === item.id)?.attempts || 1;
        outage = supabaseOutageRecovery && failure.supabaseOutage;
        const checks = Number(job.items.find(x => x.id === item.id)?.supabase_outage_checks || 0) + 1;
        outcome = outage ? {
          status: "pending", error: failure.message, supabase_outage_wait: true,
          supabase_outage_checks: checks, attempts: Math.max(0, attempts - 1),
          next_attempt_ms: now() + Math.min(600000, 60000 * Math.pow(2, Math.min(4, checks - 1))),
        } : {
          supabase_outage_wait: false, supabase_outage_checks: 0,
          status: failure.waitApprovalLock || (failure.transient && !job.items.find(x => x.id === item.id)?.auto_retry_count
             && (failure.waitRender || attempts < 5)) ? "pending" : "failed",
          error: failure.message,
          next_attempt_ms: failure.waitApprovalLock
            ? Math.max(now() + 1000, failure.retryAtMs + 1000)
            : failure.transient
              ? now() + (failure.waitRender ? 300000 : Math.min(600000, 30000 * Math.pow(2, attempts)))
              : 0,
        };
      }
      const completedAt = new Date(now()).toISOString();
      job = await cas(bucket, key, value => {
        const updated = {
          ...value, updated_at: completedAt,
          items: value.items.map(row => row.id === item.id ? {
            ...row, ...outcome,
            processing_stage: outcome.status === "pending" ? "queued" :
              outcome.status === "failed" ? "failed" : "completed",
            stage_started_at: completedAt, last_progress_at: completedAt,
            completed_at: outcome.status === "pending" ? null : completedAt,
            timeline: normalizeFactoryApprovalTimeline([...(row.timeline || []), ...events, {
              state: outcome.status, at: completedAt, attempt,
            }]),
          } : outage && !done.has(row.status) ? {
            ...row, status: "pending", processing_stage: "queued", completed_at: null,
            supabase_outage_wait: true, next_attempt_ms: Math.max(Number(row.next_attempt_ms || 0), outcome.next_attempt_ms),
          } : row),
        };
        const counts = factoryBatchCounts(updated);
        updated.status = counts.pending_count ? "running"
          : counts.failed_count && !counts.approved_count && !counts.skipped_count ? "failed" : "completed";
        return updated;
      });
      // CAS heartbeat prevents a second worker from claiming this profile
      // while the canonical approval function is running.
      await cas(bucket, factoryBatchLockKey(profileId), value => value.owner === owner
        ? { ...value, expires_ms: now() + FACTORY_BATCH_LEASE_MS }
        : null);
      // Stop processing siblings on the same failed dependency. Next cron probes
      // via the existing canonical approval callback, not by replaying a batch.
      if (outage) break;
    }
    return { claimed: true, processed, job };
  } finally {
    await factoryBatchUnlock(bucket, profileId, owner);
  }
}
export async function factoryBatchRetry(bucket, profileId, requestId, {repairOnly=false}={}) {
  assertBucket(bucket);
  const key = factoryBatchKey(profileId, requestId);
  return cas(bucket, key, job => {
    if (["queued", "running"].includes(job.status)) return null;
    const eligible = item => factoryBatchRetryEligible(item) && (!repairOnly || isNativeGalleryCountFailure(item.error));
    if (!job.items.some(eligible)) return null;
    return {
      ...job, status: "queued", updated_at: new Date().toISOString(),
      items: job.items.map(item => eligible(item)
        ? { ...item, status: "pending", error: null, attempts: 0,
          ...(isNativeGalleryCountFailure(item.error) ? {gallery_count_repair:true} : {}),
          manual_retry_count: Number(item.manual_retry_count || 0) + 1,
          failure_history: [...(item.failure_history || []), {
            at: new Date().toISOString(), error: item.error || null,
          }].slice(-10),
          next_attempt_ms: 0,
          timeline: [...(item.timeline || []), {
            state: "pending", at: new Date().toISOString(),
            attempt: item.total_attempts || 0, reason: "bounded_manual_retry",
          }].slice(-180),
        }
        : item),
    };
  });
}

/**
 * Recover one verified transient terminal failure with exactly ONE additional
 * approval attempt. No group-wide retry, no successful-item mutation, and the
 * original error remains in failure_history. Canonical approval still rereads
 * the Airtable record under the output lock; this does not publish.
 */
export async function factoryBatchRetryTransientOnce(bucket, {
  profileId, requestId, recordId, outputId,
} = {}) {
  assertBucket(bucket);
  if (!ID.test(String(recordId || "")) || !Number.isSafeInteger(Number(outputId)) ||
      Number(outputId) <= 0) throw Error("Exact retry identity required");
  return cas(bucket, factoryBatchKey(profileId, requestId), job => {
    if (!["completed", "failed"].includes(job.status) ||
        factoryBatchCounts(job).pending_count) return null;
    const found = job.items.filter(item =>
      item.id === recordId && Number(item.output_id) === Number(outputId));
    if (found.length !== 1) throw Error("Retry identity missing or ambiguous");
    const item = found[0];
    if (item.status !== "failed" || factoryBatchFailureRouted(item) ||
        Number(item.auto_retry_count || 0) >= 1 ||
        Number(item.manual_retry_count || 0) >= 1 ||
        !factoryBatchFailure(new Error(item.error || "")).transient) return null;
    const at = new Date().toISOString();
    return {...job, status: "queued", updated_at: at,
      items: job.items.map(row => row.id === recordId ? {
        ...row, status: "pending", error: null, attempts: 0,
        auto_retry_count: 1, next_attempt_ms: 0,
        failure_history: [...(row.failure_history || []), {
          at, error: row.error || null,
        }].slice(-10),
        timeline: [...(row.timeline || []), {
          state: "pending", at, attempt: row.total_attempts || 0,
          reason: "one_verified_transient_retry",
        }].slice(-180),
      } : row),
    };
  });
}


/** #2915: one recovery of an exact failed original authenticated intent.
 * Verification is supplied by the canonical server adapter, and repeated
 * under the approval lock by the drain. Never change the original actor,
 * request or accepted time. No human decision or provider action here.
 */
export async function factoryBatchRetryOriginalIntentOnce(bucket, {
  profileId, requestId, recordId, outputId, verifyOriginalIntent, galleryCountRepair=false,
} = {}) {
  assertBucket(bucket);
  if (!ID.test(String(recordId || "")) || !Number.isSafeInteger(Number(outputId)) ||
      Number(outputId) <= 0 || typeof verifyOriginalIntent !== "function") return null;
  const snapshot = await factoryBatchRead(bucket, profileId, requestId);
  const eligible = item => item?.status === "failed" && !factoryBatchFailureRouted(item) &&
    Number(item.auto_retry_count || 0) === 0 && Number(item.manual_retry_count || 0) === 0 &&
    (galleryCountRepair ? isNativeGalleryCountFailure(item.error) :
      String(item.error || "").includes("Native gallery final approval requires a new authenticated Factory submitter and request AFTER the owner hold release"));
  if (!["completed", "failed"].includes(snapshot?.status) ||
      factoryBatchCounts(snapshot).pending_count) return snapshot;
  const exact = snapshot.items.filter(i => i.id === recordId && Number(i.output_id) === Number(outputId));
  if (exact.length !== 1 || !eligible(exact[0])) return snapshot;
  if (await verifyOriginalIntent(snapshot, exact[0]) !== true) return snapshot;
  return cas(bucket, factoryBatchKey(profileId, requestId), job => {
    if (!["completed", "failed"].includes(job.status) || factoryBatchCounts(job).pending_count ||
        job.created_at !== snapshot.created_at || job.submitted_by !== snapshot.submitted_by ||
        job.group_request_id !== snapshot.group_request_id) return null;
    const found = job.items.filter(i => i.id === recordId && Number(i.output_id) === Number(outputId));
    if (found.length !== 1 || !eligible(found[0]) || found[0].error !== exact[0].error) return null;
    const at = new Date().toISOString();
    return {...job,status:"queued",updated_at:at,items:job.items.map(i=>i.id===recordId ? {
      ...i,status:"pending",error:null,attempts:0,auto_retry_count:1,next_attempt_ms:0,
      ...(galleryCountRepair ? {gallery_count_repair:true} : {original_intent_recovery:true}),
      failure_history:[...(i.failure_history||[]),{at,error:i.error}].slice(-10),
      timeline:[...(i.timeline||[]),{state:"pending",at,attempt:i.total_attempts||0,
        reason:galleryCountRepair ? "quality_verified_native_gallery_count_retry" : "verified_original_authenticated_intent_retry"}].slice(-180),
    }:i)};
  });
}

/**
 * Recover an exact terminal Supabase outage failure once after independent
 * current canonical eligibility and original authenticated intent verification.
 * The prior retry counters and error history are retained. No writer is called.
 */
export async function factoryBatchRetrySupabaseOutageOnce(bucket, {
  profileId, requestId, recordId, outputId, verifyOriginalIntent,
} = {}) {
  assertBucket(bucket);
  if (!ID.test(String(recordId || "")) || !Number.isSafeInteger(Number(outputId)) ||
      Number(outputId) <= 0 || typeof verifyOriginalIntent !== "function") return null;
  const snapshot = await factoryBatchRead(bucket, profileId, requestId);
  const eligible = item => {
    const failure = factoryBatchFailure(new Error(item?.error || ""));
    return item?.status === "failed" && !factoryBatchFailureRouted(item) && failure.supabaseOutage &&
      (!item.supabase_outage_recovered ||
        (failure.supabaseRequestTimeout && !item.supabase_outage_timeout_reclassified));
  };
  if (!["completed", "failed"].includes(snapshot?.status) ||
      factoryBatchCounts(snapshot).pending_count) return snapshot;
  const exact = snapshot.items.filter(i => i.id === recordId && Number(i.output_id) === Number(outputId));
  if (exact.length !== 1 || !eligible(exact[0]) ||
      await verifyOriginalIntent(snapshot, exact[0]) !== true) return snapshot;
  return cas(bucket, factoryBatchKey(profileId, requestId), job => {
    if (!["completed", "failed"].includes(job.status) || factoryBatchCounts(job).pending_count ||
        job.created_at !== snapshot.created_at || job.submitted_by !== snapshot.submitted_by ||
        job.group_request_id !== snapshot.group_request_id) return null;
    const found = job.items.filter(i => i.id === recordId && Number(i.output_id) === Number(outputId));
    if (found.length !== 1 || !eligible(found[0]) || found[0].error !== exact[0].error) return null;
    const at = new Date().toISOString();
    return {...job, status:"queued", updated_at:at, items:job.items.map(i=>i.id===recordId ? {
      ...i, status:"pending", error:null, attempts:0, next_attempt_ms:0,
      supabase_outage_recovered:true, supabase_outage_wait:true, supabase_outage_checks:0,
      supabase_outage_timeout_reclassified: i.supabase_outage_recovered === true || i.supabase_outage_timeout_reclassified === true,
      processing_stage:"queued", completed_at:null,
      failure_history:[...(i.failure_history||[]),{at,error:i.error}].slice(-10),
      timeline:[...(i.timeline||[]),{state:"pending",at,attempt:i.total_attempts||0,
        reason:"verified_supabase_outage_recovery"}].slice(-180),
    }:i)};
  });
}

/**
 * Explicit Quality Agent batch signatures. These classify the authoritative
 * stored item ledger; derived counters cannot disagree unless the stored
 * snapshot contains contradictory legacy metadata.
 */
export function factoryBatchQualitySignals(job, nowMs = Date.now(), claim = null) {
  if (!job) return [];
  const signals = [];
  const counts = factoryBatchCounts(job);
  // Observational per-output warnings. Existing guarded dispatch and exact
  // receipt reconciliation own recovery; a timing miss never authorizes a write.
  for (const item of job.items || []) {
    const progress = factoryBatchItemProgress(item, { nowMs, claim });
    const started = Date.parse(progress.attempt_started_at || "");
    const last = Date.parse(progress.last_progress_at || job.created_at || "");
    const detail = { output_ids: [item.output_id].filter(Boolean), record_id: item.id,
      pending_reason: progress.pending_reason, last_progress_at: progress.last_progress_at,
      retry_not_before_at: progress.retry_not_before_at, safe_auto_recover: false };
    if (item.status === "processing" && Number.isFinite(started) && nowMs - started >= 5000) {
      signals.push({ ...detail, code: "QA-FACTORY-OUTPUT-PROCESSING-TARGET", elapsed_ms: nowMs - started });
    }
    if (item.status === "processing" && ["expired","unclaimed"].includes(claim?.state)) {
      signals.push({ ...detail, code: "QA-FACTORY-OUTPUT-ABANDONED-CLAIM" });
    }
    const eligibleSince = Math.max(last || 0, Number(item.next_attempt_ms || 0));
    if (item.status === "pending" && ["expired","unclaimed"].includes(claim?.state)
        && eligibleSince > 0 && nowMs - eligibleSince >= 60000) {
      signals.push({ ...detail, code: "QA-FACTORY-OUTPUT-ELIGIBLE-UNCLAIMED", elapsed_ms: nowMs - eligibleSince });
    }
  }
  const ids = job.items.map(item => item.id);
  if (new Set(ids).size !== ids.length) {
    signals.push({ code: "QA-FACTORY-BATCH-DUPLICATE-ITEM", safe_auto_recover: false,
      detail: "Duplicate output IDs in batch ledger; prevent any further dispatch" });
  }
  if ((job.status === "completed" || job.status === "failed") && counts.pending_count) {
    signals.push({ code: "QA-FACTORY-BATCH-STATE-MISMATCH", safe_auto_recover: true,
      detail: "Terminal job still has pending/processing items" });
  }
  if ((job.status === "queued" || job.status === "running") && !counts.pending_count) {
    signals.push({ code: "QA-FACTORY-BATCH-STATE-MISMATCH", safe_auto_recover: true,
      detail: "Active job has only terminal items" });
  }
  // A transient retry or a lease heartbeat is not an approval. Watch actual
  // successful completions while work remains; existing cron safely reclaims
  // expired profile leases and resumes from the durable item ledger.
  const lastSuccess = Math.max(
    Date.parse(job.created_at || job.updated_at || "") || 0,
    ...(job.items || []).flatMap(item => (item.timeline || [])
      .filter(event => event.state === "approved" || event.state === "already_satisfied")
      .map(event => Date.parse(event.at || "") || 0)),
  );
  const approvalIdleMs = nowMs - lastSuccess;
  if (counts.pending_count && ["queued", "running"].includes(job.status) &&
      lastSuccess > 0 && approvalIdleMs >= 15 * 60 * 1000) {
    signals.push({ code: "QA-FACTORY-BATCH-STALLED", safe_auto_recover: true,
      detail: "Pending Factory approvals with no successful approval for 15 minutes; existing cron reclaims expired lease and resumes pending items" });
    if (approvalIdleMs >= 30 * 60 * 1000) {
      signals.push({ code: "QA-FACTORY-BATCH-RECOVERY-FAILED", safe_auto_recover: false,
        detail: "No successful Factory approval after an additional 15 minutes; operator attention required" });
    }
  }
  if (job.items.some(item => item.status === "pending" && Number(item.next_attempt_ms) > nowMs)) {
    signals.push({ code: "QA-FACTORY-BATCH-TRANSIENT-WAIT", safe_auto_recover: true,
      detail: "Transient item(s) are scheduled for bounded retry; do not dispatch before backoff expires" });
  }
  if ((job.items || []).some(item => item.status === "failed" && !factoryBatchFailureRouted(item))) {
    const intentFailures = job.items.filter(item => item.status === "failed" && !factoryBatchFailureRouted(item) && String(item.error || "").includes("Native gallery final approval requires a new authenticated Factory submitter and request AFTER the owner hold release"));
    if (intentFailures.length) signals.push({code:"QA-FACTORY-ORIGINAL-INTENT-2915",safe_auto_recover:true,detail:"Recover only original authenticated post-release consent when current gallery revision is independently unchanged; otherwise fresh human review",output_ids:intentFailures.map(i=>i.output_id)});
    const countFailures=job.items.filter(item=>factoryBatchRetryEligible(item)&&isNativeGalleryCountFailure(item.error));
    if(countFailures.length)signals.push({code:"QA-FACTORY-NATIVE-GALLERY-COUNT",safe_auto_recover:true,detail:"Repair only verified final gallery readiness counts and resume original authenticated intent; unchanged media required",output_ids:countFailures.map(i=>i.output_id)});
    signals.push({ code: "QA-FACTORY-BATCH-FAILED-ITEM", safe_auto_recover: false,
      detail: "Failed outputs require inspection or Retry Failed; never retry successful rows" });
    // A Factory item may fail before Airtable has any Platform Output row.
    // The exact R2 job ledger is authoritative for the approval error; do not
    // classify a missing record from a UI display number alone.
    const sourceMissing = (job.items || []).filter(item => item.status === "failed" && !factoryBatchFailureRouted(item) &&
      /(?:404|422|not found|missing output|unknown record|record does not exist|invalid record)/i.test(String(item.error || "")));
    if (sourceMissing.length) {
      signals.push({
        code: "QA-FACTORY-APPROVAL-SOURCE-NOT-FOUND",
        safe_auto_recover: false,
        detail: "One or more failed Factory approval items report missing/invalid authority. Reread authoritative Airtable by record ID, inspect stored item error and timeline, and quarantine ambiguous writes; do not create or approve a substitute.",
        output_ids: sourceMissing.map(item => item.output_id).filter(Boolean),
      });
    }
  }
  return signals;
}
/**
 * Mark one precise R2 Factory item terminal when its authoritative Platform
 * Output has been independently verified absent. This is ledger reconciliation,
 * never an approval, content recreation or publish. The validation callback
 * must obtain a fresh *authoritative* Airtable result; an unavailable/timeout
 * response is NOT proof of absence.
 */
export async function factoryBatchMarkRemoved(
  bucket, {profileId, requestId, recordId, outputId, verifyAbsent, reason, verifiedBy = "quality-agent"} = {},
) {
  assertBucket(bucket);
  if (!ID.test(String(recordId || "")) || !Number.isSafeInteger(Number(outputId)) ||
      Number(outputId) <= 0 || typeof verifyAbsent !== "function" ||
      !String(reason || "").trim()) {
    throw Error("Exact record identity, output ID, verifier and reason required");
  }
  const snapshot = await factoryBatchRead(bucket, profileId, requestId);
  const item = snapshot?.items?.find(row => row.id === recordId && Number(row.output_id) === Number(outputId));
  if (!item) throw Error("Exact Factory ledger item not found; no reconciliation");
  if (item.status === "skipped_removed") return snapshot; // idempotent
  if (item.status !== "failed") throw Error("Only failed approval items can be reconciled as removed");
  const absent = await verifyAbsent(recordId, Number(outputId));
  if (absent !== true) throw Error("Authoritative Airtable absence not confirmed");
  const key = factoryBatchKey(profileId, requestId);
  return cas(bucket, key, job => {
    const matching = (job.items || []).filter(row =>
      row.id === recordId && Number(row.output_id) === Number(outputId));
    if (matching.length !== 1) throw Error("Factory ledger changed or identity ambiguous");
    if (matching[0].status === "skipped_removed") return null;
    if (matching[0].status !== "failed") throw Error("Factory item changed after verification");
    const at = new Date().toISOString();
    const items = job.items.map(row => row.id === recordId ? {
      ...row,
      status: "skipped_removed",
      removed_original_error: row.error || null,
      error: null,
      next_attempt_ms: 0,
      removed_reason: String(reason).slice(0, 500),
      removed_verified_by: String(verifiedBy).slice(0, 120),
      removed_verified_at: at,
      timeline: [...(row.timeline || []), {
        state: "skipped_removed", at, attempt: row.total_attempts || 0,
        reason: String(reason).slice(0, 500),
      }].slice(-180),
    } : row);
    const counts = factoryBatchCounts({...job,items});
    return {...job, items, updated_at: at,
      status: counts.pending_count ? "running" :
        counts.failed_count && !counts.approved_count && !counts.skipped_count ? "failed" : "completed"};
  });
}


/** A distinct owner-authorized retirement is not authoritative absence or approval.
 * Only an exact canonical terminal receipt may close a failed R2 item.
 * The caller owns the existing profile mutex while proving the receipt and CAS.
 */
export function factoryExactRetirementVerified(row, recordId, outputId) {
  const r = row?.retirement || row?.error_messages?.Studio_Factory_Exact_Retirement_2959;
  return !!r && r.schema === "studio.factory-exact-retirement.1"
    && r.reason === "owner_discard_wrong_market_20261219"
    && r.output_id === row.id && r.record_id === recordId
    && r.record_id === row.airtable_record_id && r.output_number === Number(outputId)
    && r.output_number === Number(row.output_number)
    && r.profile_id === row.content_profile_id && r.content_item_id === row.content_item_id
    && r.publishing_authorized === false && Number.isFinite(Date.parse(r.at))
    && row.output_status === "Skipped" && row.review_status === "Skipped"
    && row.publish_status === "Not Ready" && row.do_not_publish === true
    && row.auto_publish_enabled === false && row.publish_retry_eligible === false
    && row.scheduled_post_date === null && row.studio_scheduled_at === null
    && row.youtube_scheduled_publish_at === null && row.published_at === null
    && !row.platform_post_url;
}

export async function factoryBatchMarkDiscarded(bucket, {
  profileId, requestId, recordId, outputId, verifyDiscarded,
} = {}) {
  assertBucket(bucket);
  if (!ID.test(String(recordId || "")) || !Number.isSafeInteger(Number(outputId))
      || Number(outputId) <= 0 || typeof verifyDiscarded !== "function")
    throw Error("Exact retirement identity and verifier required");
  const snapshot = await factoryBatchRead(bucket, profileId, requestId);
  const matches = (snapshot?.items || []).filter(row => row.id === recordId && Number(row.output_id) === Number(outputId));
  if (matches.length !== 1 || factoryBatchCounts(snapshot).pending_count)
    throw Error("Exact terminal failed item not verified");
  if (matches[0].status === "skipped_removed" && matches[0].discard_receipt) return snapshot;
  if (matches[0].status !== "failed") throw Error("Only a failed item can be discarded");
  const row = await verifyDiscarded(recordId, Number(outputId));
  if (!factoryExactRetirementVerified(row, recordId, outputId))
    throw Error("Canonical exact retirement not confirmed");
  const marker = row.retirement || row.error_messages.Studio_Factory_Exact_Retirement_2959;
  return cas(bucket, factoryBatchKey(profileId, requestId), job => {
    const current = (job.items || []).filter(item => item.id === recordId && Number(item.output_id) === Number(outputId));
    if (current.length !== 1 || factoryBatchCounts(job).pending_count)
      throw Error("Exact retirement ledger changed");
    if (current[0].status === "skipped_removed" && current[0].discard_receipt) return null;
    if (current[0].status !== "failed") throw Error("Failed item changed after retirement verification");
    const at = new Date().toISOString();
    const items = job.items.map(item => item === current[0] ? {
      ...item, status: "skipped_removed", error: null, next_attempt_ms: 0,
      removed_original_error: item.error || null,
      removed_reason: "Owner discarded defective unpublished output; canonical retirement verified",
      removed_verified_at: at, discard_receipt: { schema: marker.schema, output_id: marker.output_id,
        record_id: marker.record_id, output_number: marker.output_number, at: marker.at, reason: marker.reason },
      timeline: [...(item.timeline || []), { state:"skipped_removed", at,
        attempt:item.total_attempts || 0, reason:"owner_discard_verified" }].slice(-180),
    } : item);
    const counts = factoryBatchCounts({...job,items});
    return {...job, items, updated_at:at,
      status:counts.failed_count && !counts.approved_count && !counts.skipped_count ? "failed" : "completed"};
  });
}

/**
 * Close one terminal FAILED row on the active Factory desk only when a matching
 * exception-recovery event has already been persisted and independently read
 * back from Airtable. This does not change status, clear error, or approve.
 * verifyRouted must fail closed on missing, ambiguous or unavailable history.
 */
/** Verify an already-committed Airtable approval and repair only its failed
 * local R2 bookkeeping. No scheduling, publishing, or approval call is made. */
export async function factoryBatchMarkAlreadySatisfied(bucket, {
  profileId, requestId, recordId, outputId, verifySatisfied, allowMissingOutputId = false,
} = {}) {
  assertBucket(bucket);
  if (!ID.test(String(recordId || "")) || !Number.isSafeInteger(Number(outputId)) ||
      Number(outputId) <= 0 || typeof verifySatisfied !== "function") {
    throw Error("Exact approved output identity and verifier required");
  }
  const matchesNumber = item => Number(item.output_id) === Number(outputId) ||
    (allowMissingOutputId === true && item.output_id == null);
  const snapshot = await factoryBatchRead(bucket, profileId, requestId);
  const matches = (snapshot?.items || []).filter(item => item.id === recordId);
  if (matches.some(item => !matchesNumber(item))) throw Error("Approved bookkeeping output number mismatch");
  if (matches.length !== 1) throw Error("Already-approved Factory row not found or ambiguous");
  if (matches[0].status === "already_satisfied") return snapshot;
  if (matches[0].status !== "failed") throw Error("Only failed bookkeeping can be reconciled");
  if (await verifySatisfied(recordId, Number(outputId)) !== true) {
    throw Error("Authoritative approval not verified");
  }
  return cas(bucket, factoryBatchKey(profileId, requestId), job => {
    const current = (job.items || []).filter(item => item.id === recordId);
    if (current.some(item => !matchesNumber(item))) throw Error("Approved bookkeeping output number changed");
    if (current.length !== 1) throw Error("Approved bookkeeping identity changed");
    if (current[0].status === "already_satisfied") return null;
    if (current[0].status !== "failed") throw Error("Failed bookkeeping changed after verification");
    const at = new Date().toISOString();
    const items = job.items.map(item => item.id === recordId ? {
      ...item, status: "already_satisfied", error: null, next_attempt_ms: 0,
      ...(item.output_id == null ? {output_id:Number(outputId),previous_output_id:null,output_id_recovered_from_authority:true} : {}),
      previous_failure_error: item.error || null,
      approval_verified_at: at,
      timeline: [...(item.timeline || []), {
        state: "already_satisfied", at, attempt: item.total_attempts || 0,
        reason: "confirmed_authoritative_approval",
      }].slice(-180),
    } : item);
    const counts = factoryBatchCounts({...job,items});
    return {...job, items, updated_at: at,
      status: counts.pending_count ? "running" :
        counts.failed_count && !counts.approved_count && !counts.skipped_count ? "failed" : "completed"};
  });
}

export async function factoryBatchMarkExceptionRouted(bucket, {
  profileId, requestId, recordId, outputId, eventKey, reason,
  verifyRouted, verifiedBy = "quality-agent",
} = {}) {
  assertBucket(bucket);
  if (!ID.test(String(recordId || "")) || !Number.isSafeInteger(Number(outputId)) ||
      Number(outputId) <= 0 || typeof verifyRouted !== "function" ||
      !/^[a-zA-Z0-9:_-]{12,180}$/.test(String(eventKey || "")) ||
      !String(reason || "").trim()) {
    throw Error("Exact failed row, verified exception audit and reason required");
  }
  const snapshot = await factoryBatchRead(bucket, profileId, requestId);
  const rows = (snapshot?.items || []).filter(item =>
    item.id === recordId && Number(item.output_id) === Number(outputId));
  if (rows.length !== 1) throw Error("Exact Factory failed row not found or ambiguous");
  if (factoryBatchFailureRouted(rows[0])) {
    if (rows[0].exception_recovery.event_key !== eventKey) throw Error("Exception audit identity conflict");
    return snapshot;
  }
  if (rows[0].status !== "failed") throw Error("Only terminal failed rows may be routed");
  const verified = await verifyRouted({
    profileId, requestId, recordId, outputId: Number(outputId), eventKey,
    error: rows[0].error || null,
  });
  if (verified !== true) throw Error("Matching persisted Airtable exception audit not verified");
  return cas(bucket, factoryBatchKey(profileId, requestId), job => {
    const current = (job.items || []).filter(item =>
      item.id === recordId && Number(item.output_id) === Number(outputId));
    if (current.length !== 1) throw Error("Factory failed row changed or ambiguous");
    if (factoryBatchFailureRouted(current[0])) {
      if (current[0].exception_recovery.event_key !== eventKey) throw Error("Exception audit identity conflict");
      return null;
    }
    if (current[0].status !== "failed") throw Error("Factory failed row changed after verification");
    const at = new Date().toISOString();
    const items = job.items.map(item => item.id === recordId ? {
      ...item, exception_recovery: {
        state: "routed", event_key: eventKey, reason: String(reason).slice(0, 500),
        at, verified_by: String(verifiedBy).slice(0, 120),
      },
      timeline: [...(item.timeline || []), {
        state: "exception_routed", at, attempt: item.total_attempts || 0,
        event_key: eventKey,
      }].slice(-180),
    } : item);
    return {...job, items, updated_at: at};
  });
}

/**
 * Fair, bounded Factory receipt reconciliation window.
 * Stable age ordering plus a rotating eight-child window prevents a flood of
 * newer jobs or permanently mismatched receipts from hiding older requests.
 * The returned children are only candidates: exact Supabase receipts still
 * control every R2 bookkeeping write.
 */
export function factoryBatchCronReceiptCandidates(jobs, { nowMs = Date.now(), limit = 8 } = {}) {
  const take = Math.max(1, Math.min(8, Math.floor(Number(limit) || 8)));
  const eligible = (Array.isArray(jobs) ? jobs : []).filter(candidate =>
    candidate?.job?.group_request_id &&
    ["queued", "running"].includes(candidate.job.status) &&
    (candidate.job.items || []).some(item => ["pending", "processing"].includes(item.status))
  ).sort((a, b) =>
    (Date.parse(a.job.created_at || "") || 0) - (Date.parse(b.job.created_at || "") || 0) ||
    String(a.requestId || "").localeCompare(String(b.requestId || ""))
  );
  if (!eligible.length) return [];
  const minute = Math.floor(Math.max(0, Number(nowMs) || 0) / 60000);
  const first = ((minute % eligible.length) * take) % eligible.length;
  return Array.from({ length: Math.min(take, eligible.length) },
    (_, index) => eligible[(first + index) % eligible.length]);
}

/**
 * Repair R2 progress only after an exact, still-current Supabase approval receipt
 * from THIS Factory request has been read back. This never calls the approval
 * writer, MAE, or any publisher. The receipt is verified against immutable
 * record number, profile, and parent/child request identity before CAS.
 *
 * Intentionally limited to aged global-group pending/processing rows. Terminal
 * failures have a separate audited recovery path and are never rewritten here.
 */
export async function factoryBatchReconcileSupabaseApprovalReceipts(bucket, {
  profileId, requestId, loadRecords, nowMs = Date.now(), minAgeMs = 60000,
} = {}) {
  assertBucket(bucket);
  if (typeof loadRecords !== "function") throw Error("Canonical Supabase receipt reader required");
  const snapshot = await factoryBatchRead(bucket, profileId, requestId);
  if (!snapshot?.group_request_id || !["queued", "running"].includes(snapshot.status)) return snapshot;
  const createdMs = Date.parse(snapshot.created_at || "");
  if (!Number.isFinite(createdMs) || nowMs - createdMs < minAgeMs) return snapshot;
  if (new Set(snapshot.items.map(row => row.id)).size !== snapshot.items.length) {
    throw Error("Duplicate Factory ledger identities; receipt reconciliation denied");
  }
  const candidates = snapshot.items.filter(row =>
    row.status === "pending" || row.status === "processing");
  if (!candidates.length) return snapshot;
  // The source reader must make an authoritative exact-ID read, not use the
  // eventually-consistent Factory Desk or the browser's saved selection.
  const records = await loadRecords(candidates.map(row => row.id));
  if (!(records instanceof Map)) throw Error("Canonical Supabase receipt read unavailable");
  const verified = new Map();
  for (const item of candidates) {
    const entry = records.get(item.id);
    const row = entry?.row;
    const receipt = row?.error_messages?.SM_Factory_Supabase_Approval_Receipt;
    if (entry?.profileId !== profileId || row?.airtable_record_id !== item.id ||
        Number(row?.output_number) !== Number(item.output_id) ||
        row?.review_status !== "Approved" ||
        !["Approved for Publishing", "Scheduled", "Published"].includes(String(row?.output_status || "")) ||
        receipt?.authority !== "supabase" ||
        receipt?.request_id !== snapshot.group_request_id ||
        receipt?.profile_record_id !== profileId ||
        receipt?.output_record_id !== item.id ||
        Number(receipt?.output_number) !== Number(item.output_id) ||
        !Number.isFinite(Date.parse(String(receipt?.approved_at || "")))) continue;
    // Don't change an R2 row while the same active drain is still completing.
    const lastProcessing = [...(item.timeline || [])].reverse().find(event => event.state === "processing");
    if (item.status === "processing" && lastProcessing &&
        nowMs - Date.parse(lastProcessing.at || "") < minAgeMs) continue;
    verified.set(item.id, { output_id: Number(item.output_id), approved_at: receipt.approved_at });
  }
  if (!verified.size) return snapshot;
  const at = new Date(nowMs).toISOString();
  return cas(bucket, factoryBatchKey(profileId, requestId), current => {
    if (current?.group_request_id !== snapshot.group_request_id ||
        new Set((current.items || []).map(row => row.id)).size !== (current.items || []).length) {
      throw Error("Factory ledger identity changed; no receipt reconciliation");
    }
    let changed = 0;
    const items = current.items.map(item => {
      const proof = verified.get(item.id);
      if (!proof || Number(item.output_id) !== proof.output_id ||
          !["pending", "processing"].includes(item.status)) return item;
      changed++;
      return {
        ...item, status: "approved", error: null, next_attempt_ms: 0,
        approval_verified_at: at,
        timeline: [...(item.timeline || []), {
          state: "approved", at, attempt: item.total_attempts || 0,
          reason: "exact_supabase_original_request_receipt",
          canonical_approved_at: proof.approved_at,
        }].slice(-180),
      };
    });
    if (!changed) return null;
    const counts = factoryBatchCounts({ ...current, items });
    return {
      ...current, items, updated_at: at,
      status: counts.pending_count ? "running"
        : counts.failed_count && !counts.approved_count && !counts.skipped_count ? "failed" : "completed",
    };
  });
}

export async function factoryBatchReconcile(bucket, profileId, requestId) {
  assertBucket(bucket);
  const key = factoryBatchKey(profileId, requestId);
  return cas(bucket, key, job => {
    if (new Set(job.items.map(item => item.id)).size !== job.items.length) return null;
    const counts = factoryBatchCounts(job);
    const expected = counts.pending_count ? "running"
      : counts.failed_count && !counts.approved_count && !counts.skipped_count ? "failed" : "completed";
    if (job.status === expected || (job.status === "queued" && counts.pending_count)) return null;
    return { ...job, status: expected, updated_at: new Date().toISOString() };
  });
}


// Reorder only already-discovered R2 ledgers; no additional database scans.
// Reserve up to three of the existing four terminal probes for recent outages,
// leaving capacity for other terminal recovery. Rotate each lane independently.
// This is diagnostic ownership of an exact failed ledger generation, not an
// approval lease. Existing profile leases and canonical proofs remain mandatory.
function terminalProbeGeneration(item) {
  return { attempt: Number(item.total_attempts || item.attempts || 0),
    completed_at: item.completed_at || null, error: item.error || null };
}
function terminalProbeMatches(item, probe = item?.terminal_recovery) {
  if (!probe || item?.status !== "failed" || factoryBatchFailureRouted(item)) return false;
  const generation = terminalProbeGeneration(item);
  return probe.attempt === generation.attempt && probe.completed_at === generation.completed_at &&
    probe.error === generation.error;
}
export function factoryBatchTerminalProbeDue(item, nowMs = Date.now()) {
  return item?.status === "failed" && !factoryBatchFailureRouted(item) &&
    (!terminalProbeMatches(item) || !Number.isFinite(item.terminal_recovery.next_check_ms) ||
      item.terminal_recovery.next_check_ms <= nowMs);
}
export function factoryBatchSelectTerminalFailure(job, nowMs = Date.now()) {
  if (!["completed", "failed"].includes(job?.status) || factoryBatchCounts(job).pending_count) return null;
  const due = (job.items || []).filter(item => factoryBatchTerminalProbeDue(item, nowMs));
  const repairs = due.filter(i=>factoryBatchRetryEligible(i)&&isNativeGalleryCountFailure(i.error));
  const pool = repairs.length ? repairs : due;
  return pool.length ? pool[Math.floor(nowMs / 60000) % pool.length] : null;
}
const terminalProbeResultCodes = new Set([
  "invalid_identity", "profile_busy", "state_changed", "ordinary", "authoritative_output_removed",
  "already_authoritative_success", "verified_supabase_outage_retry_queued", "verified_original_intent_retry_queued", "verified_gallery_count_retry_queued",
  "supabase_retirement_readback_unverified", "supabase_failure_evidence_unavailable", "supabase_failure_identity_unverified",
  "supabase_legacy_failure_identity_unverified", "supabase_failure_requires_fresh_review",
  "supabase_failure_requires_manual_review", "supabase_failure_awaiting_schedule_reconciliation",
  "supabase_failure_publishing_hold", "supabase_failure_awaiting_system_repair",
  "identity_mismatch", "profile_ownership_unverified", "one_bounded_retry_queued", "retry_not_eligible",
  "exception_routed", "terminal_probe_unavailable",
]);
function terminalProbeProjection(item) {
  const probe = item?.terminal_recovery;
  if (!terminalProbeMatches(item, probe) || !Number.isFinite(probe.next_check_ms)) return null;
  return { state: probe.state, outcome: probe.outcome || null, checks: probe.checks,
    observed_at: probe.observed_at, next_check_at: new Date(probe.next_check_ms).toISOString() };
}
export async function factoryBatchClaimTerminalProbe(bucket, { profileId, requestId, item, nowMs = Date.now() }) {
  const token = crypto.randomUUID();
  const job = await cas(bucket, factoryBatchKey(profileId, requestId), current => {
    if (!["completed", "failed"].includes(current.status) || factoryBatchCounts(current).pending_count) return null;
    const exact = current.items.filter(row => row.id === item.id && row.output_id === item.output_id);
    if (exact.length !== 1 || !factoryBatchTerminalProbeDue(exact[0], nowMs) ||
        !terminalProbeMatches(exact[0], terminalProbeGeneration(item))) return null;
    const row = exact[0], prior = terminalProbeMatches(row) ? row.terminal_recovery : null;
    const probe = { ...terminalProbeGeneration(row), token, state: "probing",
      checks: Math.min(1000000, Number(prior?.checks || 0) + 1),
      // Cloudflare scheduled execution can run up to 15 minutes. Unknown
      // probes are not reconsidered while their original invocation can run.
      observed_at: new Date(nowMs).toISOString(), next_check_ms: nowMs + 16*60000 };
    return { ...current, items: current.items.map(entry => entry === row ? { ...row, terminal_recovery: probe } : entry) };
  });
  return job.items.find(row => row.id === item.id && row.output_id === item.output_id &&
    row.terminal_recovery?.token === token)?.terminal_recovery || null;
}
export async function factoryBatchFinishTerminalProbe(bucket, { profileId, requestId, item, probe, outcome, nowMs = Date.now() }) {
  const result = terminalProbeResultCodes.has(outcome) ? outcome : "terminal_probe_unavailable";
  await cas(bucket, factoryBatchKey(profileId, requestId), current => {
    const exact = current.items.filter(row => row.id === item.id && row.output_id === item.output_id);
    if (exact.length !== 1 || !terminalProbeMatches(exact[0]) ||
        exact[0].terminal_recovery.token !== probe.token ||
        exact[0].terminal_recovery.state !== "probing") return null;
    const row = exact[0], prior = row.terminal_recovery;
    const delay = [120000, 300000, 600000, 900000][Math.min(3, Math.max(0, prior.checks - 1))];
    const next = { ...prior, state: "unresolved", outcome: result,
      observed_at: new Date(nowMs).toISOString(), next_check_ms: nowMs + delay };
    return { ...current, items: current.items.map(entry => entry === row ? { ...row, terminal_recovery: next } : entry) };
  });
}

// Latest actual native terminal-probe outcomes, not a global Factory census,
 // independent QA clearance, or authority to approve. Fixed private R2 key.
export const FACTORY_TERMINAL_ACTIVITY_KEY = "studio/state/recovery-4874/factory-terminal-recovery-5787.v1.json";
const TERMINAL_ACTIVITY_LIMIT = 24;
const terminalVerified = new Set(["already_authoritative_success", "authoritative_output_removed"]);
const terminalQueued = new Set(["one_bounded_retry_queued", "verified_supabase_outage_retry_queued", "verified_original_intent_retry_queued", "verified_gallery_count_retry_queued"]);
export async function factoryBatchRecordTerminalActivity(bucket, { item, outcome, nowMs = Date.now() }) {
  const outputId = Number(item?.output_id);
  if (!Number.isSafeInteger(outputId) || outputId <= 0 || !Number.isSafeInteger(nowMs) ||
      !terminalProbeResultCodes.has(outcome)) return false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const old = await get(bucket, FACTORY_TERMINAL_ACTIVITY_KEY);
    const prior = old?.value || { schema: 1, entries: [] };
    if (prior.schema !== 1 || !Array.isArray(prior.entries) || prior.entries.length > TERMINAL_ACTIVITY_LIMIT) return false;
    if (prior.entries.some(row => row.outputId === outputId && row.at >= nowMs)) return false;
    const entries = [...prior.entries.filter(row => row.outputId !== outputId), { outputId, outcome, at: nowMs }]
      .sort((a,b) => b.at-a.at || a.outputId-b.outputId).slice(0, TERMINAL_ACTIVITY_LIMIT);
    const next = { ...prior, schema: 1, entries };
    if (old ? await putMatch(bucket, FACTORY_TERMINAL_ACTIVITY_KEY, next, old.etag) :
      await putAbsent(bucket, FACTORY_TERMINAL_ACTIVITY_KEY, next)) return true;
  }
  return false;
}
// Natural Factory recovery settles even when it has no work. Record that
// invocation separately from terminal outcomes: idle cannot clear history.
const factoryInvocationCount=v=>Number.isSafeInteger(v)&&v>=0&&v<=2000;
const factoryInvocationTime=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const factoryInvocationValid=(v,now)=>v?.source==="natural_factory_cron"&&
  factoryInvocationTime(v.startedAt,v.settledAt)&&factoryInvocationTime(v.settledAt,now)&&
  ["returned","degraded","disabled","unavailable"].includes(v.status)&&
  ["indexedJobs","historicalJobs","dispatchedProfiles","receiptChecks","terminalAttempts","terminalReturns","errors"].every(k=>factoryInvocationCount(v[k]))&&
  v.dispatchedProfiles<=5&&v.terminalAttempts<=4&&v.terminalReturns<=v.terminalAttempts;
export async function recordFactoryRecoveryInvocation(bucket, invocation, now=Date.now()){
  if(!bucket?.get||!bucket?.put||!factoryInvocationValid(invocation,now))return "unavailable";
  for(let attempt=0;attempt<2;attempt++){
    const old=await get(bucket,FACTORY_TERMINAL_ACTIVITY_KEY);
    const prior=old?.value??{schema:1,entries:[]};
    if(prior.schema!==1||!Array.isArray(prior.entries)||prior.entries.length>TERMINAL_ACTIVITY_LIMIT||
      (prior.lastInvocation!==undefined&&!factoryInvocationValid(prior.lastInvocation,now)))return "invalid_prior";
    if(prior.lastInvocation?.startedAt>=invocation.startedAt)return "stale";
    const next={...prior,lastInvocation:invocation};
    if(old?await putMatch(bucket,FACTORY_TERMINAL_ACTIVITY_KEY,next,old.etag):await putAbsent(bucket,FACTORY_TERMINAL_ACTIVITY_KEY,next))return "recorded";
  }
  return "contended";
}
export async function readFactoryTerminalActivity(bucket, nowMs = Date.now()) {
  const state = (await get(bucket, FACTORY_TERMINAL_ACTIVITY_KEY))?.value;
  if (state?.schema !== 1 || !Array.isArray(state.entries) || state.entries.length > TERMINAL_ACTIVITY_LIMIT) return null;
  const entries = state.entries.filter(row => Number.isSafeInteger(row.outputId) && row.outputId > 0 &&
    Number.isSafeInteger(row.at) && row.at > 0 && row.at <= nowMs && terminalProbeResultCodes.has(row.outcome));
  if (entries.length!==state.entries.length || new Set(entries.map(row=>row.outputId)).size !== entries.length) return null;
  const invocation=state.lastInvocation;
  if(invocation!==undefined&&!factoryInvocationValid(invocation,nowMs))return null;
  if(!entries.length&&!invocation)return null;
  const latestAt = entries.length?Math.max(...entries.map(row=>row.at)):null;
  return { latestAt, fresh: latestAt!==null&&nowMs-latestAt < 10*60000, uniqueOutputIds: entries.length,
    ...(invocation?{invocation:{...invocation,fresh:nowMs-invocation.settledAt<10*60000}}:{}),
    verifiedPriorDisposition: entries.filter(row=>terminalVerified.has(row.outcome)).length,
    retryQueued: entries.filter(row=>terminalQueued.has(row.outcome)).length,
    unresolvedOrRouted: entries.filter(row=>!terminalVerified.has(row.outcome)&&!terminalQueued.has(row.outcome)).length,
    historyLimit: TERMINAL_ACTIVITY_LIMIT };
}

export function factoryBatchTerminalRecoveryCandidates(jobs, nowMs = Date.now()) {
  const eligible=(jobs||[]).filter(c=>["completed","failed"].includes(c?.job?.status) &&
    !!factoryBatchSelectTerminalFailure(c.job, nowMs));
  const recent=c=> {
    const age=nowMs-Date.parse(c.job.created_at||"");
    return age>=0&&age<=48*3600000&&(c.job.items||[]).some(i=>factoryBatchTerminalProbeDue(i,nowMs)&&factoryBatchFailure(new Error(i.error||"")).supabaseOutage);
  };
  const rotate=list=>{
    const sorted=[...list].sort((a,b)=>String(a.requestId).localeCompare(String(b.requestId)));
    if(!sorted.length)return sorted;
    const offset=Math.floor(nowMs/60000)%sorted.length;
    return [...sorted.slice(offset),...sorted.slice(0,offset)];
  };
  const repair=c=>factoryBatchSelectTerminalFailure(c.job,nowMs) && isNativeGalleryCountFailure(factoryBatchSelectTerminalFailure(c.job,nowMs).error) && factoryBatchRetryEligible(factoryBatchSelectTerminalFailure(c.job,nowMs));
  const repairs=rotate(eligible.filter(repair));
  const ordinary=rotate(eligible.filter(c=>!recent(c)&&!repair(c)));
  const outage=rotate(eligible.filter(c=>recent(c)&&!repair(c)));
  return [...outage.slice(0,3),...repairs.slice(0,1),...ordinary,...repairs.slice(1),...outage.slice(3)].slice(0,4);
}


/**
 * Reconcile only an exact durable retirement, before ordinary approval-family
 * admission. A skipped destination is intentionally not an approvable family
 * member. The one projected read happens inside the existing profile lease
 * and ledger verifier; no family/audio/full error bag is required.
 */
export async function factoryBatchRecoverExactRetirement(bucket, {
  profileId, requestId, recordId, outputId, loadCanonical, verifyApproval, owner = "factory-exact-retirement-" + crypto.randomUUID(),
} = {}) {
  if (!await factoryBatchLock(bucket, profileId, owner, Date.now())) return "profile_busy";
  let disposition = "supabase_retirement_readback_unverified";
  let approvalRow;
  try {
    await factoryBatchMarkDiscarded(bucket, {
      profileId, requestId, recordId, outputId,
      verifyDiscarded: async () => {
        const rows = await loadCanonical(recordId, outputId);
        if (!Array.isArray(rows) || rows.length !== 1) return null;
        const row = rows[0];
        if (row.airtable_record_id !== recordId || Number(row.output_number) !== Number(outputId)) return null;
        if (!row.retirement) {
          approvalRow = row;
          disposition = ["Skipped", "Cancelled"].includes(row.output_status)
            ? "supabase_failure_requires_manual_review" : "ordinary";
          return null;
        }
        if (row.profile?.airtable_record_id !== profileId
            || !row.content_profile_id || row.content?.content_profile_id !== row.content_profile_id) return null;
        return row;
      },
    });
    return "authoritative_output_removed";
  } catch {
    if (disposition === "ordinary" && approvalRow && verifyApproval) {
      const job = await factoryBatchRead(bucket, profileId, requestId);
      if (job && verifyApproval(approvalRow, job) === true) {
        await factoryBatchMarkAlreadySatisfied(bucket, {
          profileId, requestId, recordId, outputId,
          verifySatisfied: () => verifyApproval(approvalRow, job),
        });
        return "already_authoritative_success";
      }
    }
    return disposition;
  } finally {
    await factoryBatchUnlock(bucket, profileId, owner);
  }
}
