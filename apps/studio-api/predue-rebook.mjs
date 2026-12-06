/**
 * #4038 pre-due prevention: repair clock-only risks before Home Past Due tips.
 * Schedule/clock sync when the due slot is still reachable; schedule-only MAE
 * rebook only inside the MAE lead window. Caption/media/TikTok/hold risks are
 * desk-ticketed only — never auto-allowlisted.
 *
 * True-prevention hardening (0.10.1120):
 * - Sync every eligible clock-only row in-lease (bounded), not just the first.
 * - At most one MAE lead-window rebook per tick.
 * - Soft-scratch scrub: zero soft attempt/dispatch stamps with no remote IDs
 *   so publishers can still fire before tip (IG Story attempt=1 tips).
 * - Desk gated/failed clock repairs once per fingerprint (R2 desk-sent receipt).
 * - Desk ticket-only risks once per fingerprint (no minute spam).
 */
import { MAE_SUGGEST_LEAD_MS } from "./mae-schedule.mjs";
import { commitPreDueClockRepair } from "./ordinary-missing-reservation.mjs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { supabaseRest, studioWriteSource, studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import { readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";

export const PRE_DUE_CLOCK_REASONS = Object.freeze([
  "missing_studio_clock",
  "schedule_clock_mismatch",
]);

export const PRE_DUE_TICKET_REASONS = Object.freeze([
  "historical_dispatch_without_native_attempt",
  "attempt_history_requires_reconciliation",
  "existing_hold",
  "approved_caption_missing",
  "missing_video_pointer",
  "tiktok_handoff_reconciliation",
]);
// Gallery manifest + wrong FB/YT stage + TikTok typed handoff desk from
// runPreDueWeedRepair after schedule-only repair attempts (not here).

/** Soft stamps we may clear when no remote/provider hard evidence exists. */
export const PRE_DUE_SOFT_SCRATCH_REASONS = Object.freeze([
  "historical_dispatch_without_native_attempt",
  "attempt_history_requires_reconciliation",
]);

export const PREDUE_CLOCK_RECEIPT = "Studio_4038_PreDue_Clock_Repair_Receipt";
export const PREDUE_SOFT_SCRATCH_RECEIPT = "Studio_4038_PreDue_Soft_Scratch_Scrub_Receipt";
export const PREDUE_CLOCK_OP_PREFIX = "predue-clock:";
/** Cheap Supabase clock syncs per predue minute (no provider calls). */
export const PREDUE_CLOCK_SYNC_LIMIT = 12;
/** Soft-scratch scrubs per minute (no provider calls). */
export const PREDUE_SOFT_SCRATCH_LIMIT = 8;
/** MAE rebooks are heavier; keep one per minute. */
export const PREDUE_CLOCK_REBOOK_LIMIT = 1;
export const PREDUE_DESK_SENT_KEY = "studio/state/predue-readiness-v1/desk-sent.json";
const DESK_SENT_TTL_MS = 36 * 60 * 60 * 1000;
const DESK_SENT_MAX = 400;
const LOCK_FIELDS = [
  "Publish_Locked_By", "Publish_Locked_At", "IG_Story_Locked_By", "IG_Story_Locked_At",
];

const RECORD = /^rec[A-Za-z0-9]{14}$/;
const REMOTE_FIELDS = [
  "Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
  "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID",
  "IG_Story_Container_ID", "IG_Story_Post_ID", "Instagram_Reel_Container_ID",
  "TikTok_Draft_Publish_ID", "FB_Slideshow_Meta_Video_ID",
];

function bagOf(entry) {
  const bag = entry?.row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? bag : {};
}

function present(value) {
  return value != null && String(value).trim() !== "";
}

/** Hard evidence that must never be auto-scrubbed (live/remote/error/lock). */
function hardRemoteEvidence(entry) {
  const row = entry?.row || {};
  const fields = entry?.record?.fields || {};
  const bag = bagOf(entry);
  if (REMOTE_FIELDS.some((name) => present(fields[name]) || present(bag[name]))) return true;
  if (row.published_at || row.platform_post_url || fields.Published_At || fields.Platform_Post_URL) return true;
  if (row.platform_publish_response && Object.keys(row.platform_publish_response).length) return true;
  if (present(fields.Publish_Error_Stage) || present(bag.Publish_Error_Stage)) return true;
  if (present(fields.Publish_Error_Message) || present(bag.Publish_Error_Message)) return true;
  if (LOCK_FIELDS.some((name) => present(fields[name]) || present(bag[name]))) return true;
  const status = String(row.publish_status || fields.Publish_Status || "");
  if (/published|posted|failed|publishing/i.test(status)) return true;
  return false;
}

function providerEvidence(entry) {
  const fields = entry?.record?.fields || {};
  const bag = bagOf(entry);
  if (hardRemoteEvidence(entry)) return true;
  if (Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) !== 0) return true;
  if (Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0) !== 0) return true;
  if (String(fields.Studio_Publish_Dispatch_Note || bag.Studio_Publish_Dispatch_Note || "").trim()) return true;
  return false;
}

function softAttemptCount(entry) {
  const fields = entry?.record?.fields || {};
  const bag = bagOf(entry);
  return Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) || 0;
}

export function preDueClockRepairEligible(item, nowMs = Date.now()) {
  if (!item || item.window !== "2h") return false;
  if (!RECORD.test(String(item.id || ""))) return false;
  if (!Array.isArray(item.reasons) || !item.reasons.length) return false;
  if (!item.reasons.every((r) => PRE_DUE_CLOCK_REASONS.includes(r))) return false;
  if (item.reasons.some((r) => PRE_DUE_TICKET_REASONS.includes(r))) return false;
  const due = Date.parse(item.due);
  return Number.isFinite(due) && due > nowMs;
}

export function preDueTicketOnlyEligible(item) {
  if (!item || item.window !== "2h") return false;
  if (!RECORD.test(String(item.id || ""))) return false;
  if (!Array.isArray(item.reasons) || !item.reasons.length) return false;
  return item.reasons.some((r) => PRE_DUE_TICKET_REASONS.includes(r));
}

/**
 * Soft attempt/dispatch scratch with no remote IDs — clear so the publisher
 * can still fire before tip. Compatible with clock drift (scrub then sync).
 * Holds / caption / media / TikTok handoff stay ticket-only.
 */
export function preDueSoftScratchEligible(item, nowMs = Date.now()) {
  if (!item || item.window !== "2h") return false;
  if (!RECORD.test(String(item.id || ""))) return false;
  if (!Array.isArray(item.reasons) || !item.reasons.length) return false;
  if (!item.reasons.some((r) => PRE_DUE_SOFT_SCRATCH_REASONS.includes(r))) return false;
  const allowed = new Set([...PRE_DUE_SOFT_SCRATCH_REASONS, ...PRE_DUE_CLOCK_REASONS]);
  if (!item.reasons.every((r) => allowed.has(r))) return false;
  const due = Date.parse(item.due);
  return Number.isFinite(due) && due > nowMs;
}

export function preDueDeskFingerprint(item) {
  const reasons = [...new Set(item?.reasons || [])].sort().join("+") || "unknown";
  const due = String(item?.due || "unknown").replace(/[^0-9TZ:.-]/g, "").slice(0, 32) || "unknown";
  return `predue_risk:${item?.id || "unknown"}:${reasons}:${due}`;
}

export function preDueRepairBlockedFingerprint(item, reason) {
  const due = String(item?.due || "unknown").replace(/[^0-9TZ:.-]/g, "").slice(0, 32) || "unknown";
  const code = String(reason || "unknown").replace(/[^a-z0-9_:-]/gi, "").slice(0, 80) || "unknown";
  return `predue_risk:${item?.id || "unknown"}:clock_repair_blocked:${code}:${due}`;
}

export function preDueDeskPayload(item, { nowMs = Date.now() } = {}) {
  return {
    task_id: 1,
    agent_id: 3,
    type: "desk_incident",
    payload: {
      status: "open",
      fingerprint: preDueDeskFingerprint(item),
      class: "transient",
      kind: "predue_risk",
      record_id: item?.id || "",
      diagnosis: `#4038 pre-due 2h risk before tip. output=${item?.output || "?"} platform=${item?.platform || "?"} due=${item?.due || "?"} reasons=${(item?.reasons || []).join(",") || "none"} observed=${new Date(nowMs).toISOString()}. Clock-only risks auto-repair; this row needs human/heal reconciliation — do not fingerprint-allowlist by default.`,
    },
  };
}

export function preDueRepairBlockedDeskPayload(item, reason, { nowMs = Date.now() } = {}) {
  const code = String(reason || "unknown");
  return {
    task_id: 1,
    agent_id: 3,
    type: "desk_incident",
    payload: {
      status: "open",
      fingerprint: preDueRepairBlockedFingerprint(item, code),
      class: "transient",
      kind: "predue_risk",
      record_id: item?.id || "",
      diagnosis: `#4038 pre-due clock repair blocked before tip. output=${item?.output || "?"} platform=${item?.platform || "?"} due=${item?.due || "?"} reasons=${(item?.reasons || []).join(",") || "none"} gate=${code} observed=${new Date(nowMs).toISOString()}. Fix the gate (approval/provider evidence/CAS) so sync/rebook can keep the due; do not fingerprint-allowlist by default.`,
    },
  };
}

export async function postPreDueDeskIncident(env, item, { fetchImpl = fetch, nowMs = Date.now() } = {}) {
  const endpoint = String(env?.TASKS_ACTIVITY_URL || "https://tasks.chicagoshining.com/agent-activity/log-event").replace(/\/$/, "");
  const body = preDueDeskPayload(item, { nowMs });
  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: !!res?.ok, status: res?.status || 0, fingerprint: body.payload.fingerprint };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      fingerprint: body.payload.fingerprint,
      error: String(error?.message || error).slice(0, 160),
    };
  }
}

export async function postPreDueRepairBlockedDeskIncident(env, item, reason, {
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const endpoint = String(env?.TASKS_ACTIVITY_URL || "https://tasks.chicagoshining.com/agent-activity/log-event").replace(/\/$/, "");
  const body = preDueRepairBlockedDeskPayload(item, reason, { nowMs });
  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: !!res?.ok, status: res?.status || 0, fingerprint: body.payload.fingerprint };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      fingerprint: body.payload.fingerprint,
      error: String(error?.message || error).slice(0, 160),
    };
  }
}

/** Durable once-per-fingerprint desk posts so every-minute ticks do not escalate. */
export async function loadPredueDeskSent(bucket, nowMs = Date.now()) {
  if (!bucket?.get) return { fingerprints: {} };
  try {
    const obj = await bucket.get(PREDUE_DESK_SENT_KEY);
    if (!obj) return { fingerprints: {} };
    const data = JSON.parse(await obj.text());
    const raw = data?.fingerprints && typeof data.fingerprints === "object" ? data.fingerprints : {};
    const fingerprints = {};
    for (const [fp, iso] of Object.entries(raw)) {
      const at = Date.parse(String(iso || ""));
      if (!Number.isFinite(at) || nowMs - at > DESK_SENT_TTL_MS) continue;
      if (typeof fp !== "string" || fp.length > 220) continue;
      fingerprints[fp] = new Date(at).toISOString();
    }
    return { fingerprints };
  } catch {
    return { fingerprints: {} };
  }
}

export async function rememberPredueDeskSent(bucket, prior, fingerprint, nowMs = Date.now()) {
  if (!bucket?.put || typeof fingerprint !== "string" || !fingerprint) return false;
  const fingerprints = { ...(prior?.fingerprints || {}) };
  fingerprints[fingerprint] = new Date(nowMs).toISOString();
  const ranked = Object.entries(fingerprints)
    .sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]))
    .slice(0, DESK_SENT_MAX);
  const body = {
    version: 1,
    updated_at: new Date(nowMs).toISOString(),
    fingerprints: Object.fromEntries(ranked),
  };
  return !!await bucket.put(PREDUE_DESK_SENT_KEY, JSON.stringify(body), {
    httpMetadata: { contentType: "application/json" },
  });
}

function factoryApproval(entry) {
  const receipt = entry?.record?.fields?.SM_Factory_Supabase_Approval_Receipt || bagOf(entry).SM_Factory_Supabase_Approval_Receipt;
  if (!receipt || typeof receipt !== "object") return null;
  return { kind: "factory", receipt };
}

export function preDueEntryRepairable(entry, nowMs = Date.now()) {
  const row = entry?.row;
  if (!row || !RECORD.test(String(row.airtable_record_id || ""))) return { ok: false, reason: "identity_unverified" };
  if (row.publish_method !== "Automated") return { ok: false, reason: "not_automated" };
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") {
    return { ok: false, reason: "not_approved_for_publishing" };
  }
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true) return { ok: false, reason: "publish_gates" };
  if (row.published_at || row.platform_post_url || row.publish_hold_reason) return { ok: false, reason: "provider_or_hold" };
  if (providerEvidence(entry)) return { ok: false, reason: "provider_evidence" };
  if (!factoryApproval(entry)) return { ok: false, reason: "approval_unverified" };
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due <= nowMs) return { ok: false, reason: "not_pre_due" };
  return { ok: true, due, mode: due > nowMs + MAE_SUGGEST_LEAD_MS ? "sync_clock" : "rebook" };
}

export function preDueSoftScratchRepairable(entry, nowMs = Date.now()) {
  const row = entry?.row;
  if (!row || !RECORD.test(String(row.airtable_record_id || ""))) return { ok: false, reason: "identity_unverified" };
  if (row.publish_method !== "Automated") return { ok: false, reason: "not_automated" };
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") {
    return { ok: false, reason: "not_approved_for_publishing" };
  }
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true) return { ok: false, reason: "publish_gates" };
  if (row.published_at || row.platform_post_url || row.publish_hold_reason) return { ok: false, reason: "provider_or_hold" };
  if (hardRemoteEvidence(entry)) return { ok: false, reason: "hard_provider_evidence" };
  if (!factoryApproval(entry)) return { ok: false, reason: "approval_unverified" };
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due <= nowMs) return { ok: false, reason: "not_pre_due" };
  const attempts = softAttemptCount(entry);
  if (attempts < 0 || attempts > 3) return { ok: false, reason: "attempt_count_out_of_soft_range" };
  const bag = bagOf(entry);
  const fields = entry?.record?.fields || {};
  const dispatchCount = Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0) || 0;
  const dispatchNote = String(fields.Studio_Publish_Dispatch_Note || bag.Studio_Publish_Dispatch_Note || "").trim();
  const dispatchAt = fields.Studio_Publish_Dispatch_At || bag.Studio_Publish_Dispatch_At || row.dispatch_at;
  const hasSoft = attempts > 0 || dispatchCount !== 0 || !!dispatchNote || present(dispatchAt);
  if (!hasSoft) return { ok: false, reason: "no_soft_scratch" };
  return { ok: true, due, attempts, dispatchCount };
}

async function scrubSoftScratch(entry, { nowMs, rest }) {
  const row = entry.row;
  const dueIso = new Date(Date.parse(row.scheduled_post_date)).toISOString();
  const priorFactory = bagOf(entry).SM_Factory_Supabase_Approval_Receipt;
  const receipt = {
    state: "committed",
    action: "scrub_soft_scratch",
    output_record_id: row.airtable_record_id,
    profile_record_id: entry.profileId,
    platform: row.platform,
    output_type: row.platform_output_type,
    scheduled_for: dueIso,
    planned_at: new Date(nowMs).toISOString(),
    prior_attempt_count: softAttemptCount(entry),
    owner_directive: "issue_4038_predue_soft_scratch_scrub",
  };
  const clock = Date.parse(String(row.studio_scheduled_at || ""));
  const needClock = !Number.isFinite(clock) || clock !== Date.parse(dueIso);
  const bag = {
    ...bagOf(entry),
    [PREDUE_SOFT_SCRATCH_RECEIPT]: receipt,
    Publish_Attempt_Count: 0,
    Last_Publish_Attempt_At: "",
    Publish_Started_At: "",
    Studio_Publish_Dispatch_Count: 0,
    Studio_Publish_Dispatch_Note: "",
    Studio_Publish_Dispatch_At: "",
    IG_Story_Attempt_Count: 0,
    IG_Story_Last_Attempt_At: "",
    IG_Story_Status: "",
    IG_Story_Response_JSON: "",
    ...(priorFactory && typeof priorFactory === "object"
      ? {
        SM_Factory_Supabase_Approval_Receipt: {
          ...priorFactory,
          ...(needClock ? { scheduled_for: dueIso, scheduled_timezone: priorFactory.scheduled_timezone || entry.profileTimeZone || null } : {}),
        },
      }
      : {}),
  };
  const body = {
    updated_at: new Date().toISOString(),
    error_messages: bag,
    // Same PATCH: soft scrub + clock sync so the row can still publish before tip.
    ...(needClock ? {
      studio_scheduled_at: dueIso,
      ...(row.platform === "YouTube" ? { youtube_scheduled_publish_at: dueIso } : {}),
    } : {}),
  };
  const selector = "platform_outputs?id=eq." + encodeURIComponent(row.id)
    + "&airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
    + "&updated_at=eq." + encodeURIComponent(row.updated_at)
    + "&scheduled_post_date=eq." + encodeURIComponent(row.scheduled_post_date)
    + "&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true&publish_method=eq.Automated"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&publish_hold_set_at=is.null&test_run_id=is.null";
  const updated = await rest(selector, {
    method: "PATCH",
    body,
    headers: { Prefer: "return=representation" },
  });
  if (!Array.isArray(updated) || updated.length !== 1) {
    return { ok: false, reason: "soft_scratch_cas_miss", provider_calls: 0, writes: 0 };
  }
  const source = updated[0];
  const cleared = source?.error_messages || {};
  if (Number(cleared.Publish_Attempt_Count || 0) !== 0) {
    return { ok: false, reason: "soft_scratch_readback", provider_calls: 0, writes: 0 };
  }
  if (Number(cleared.Studio_Publish_Dispatch_Count || 0) !== 0) {
    return { ok: false, reason: "soft_scratch_readback", provider_calls: 0, writes: 0 };
  }
  return {
    ok: true,
    scheduled_for: dueIso,
    provider_calls: 0,
    writes: 1,
    kind: "predue_soft_scratch_scrub",
    action: "scrub_soft_scratch",
  };
}

async function syncStudioClock(entry, { nowMs, rest }) {
  const row = entry.row;
  const dueIso = new Date(Date.parse(row.scheduled_post_date)).toISOString();
  const priorFactory = bagOf(entry).SM_Factory_Supabase_Approval_Receipt;
  const receipt = {
    state: "committed",
    action: "sync_clock",
    output_record_id: row.airtable_record_id,
    profile_record_id: entry.profileId,
    platform: row.platform,
    output_type: row.platform_output_type,
    scheduled_for: dueIso,
    planned_at: new Date(nowMs).toISOString(),
    owner_directive: "issue_4038_predue_clock_repair",
  };
  const bag = {
    ...bagOf(entry),
    [PREDUE_CLOCK_RECEIPT]: receipt,
    ...(priorFactory && typeof priorFactory === "object"
      ? {
        SM_Factory_Supabase_Approval_Receipt: {
          ...priorFactory,
          scheduled_for: dueIso,
          scheduled_timezone: priorFactory.scheduled_timezone || entry.profileTimeZone || null,
        },
      }
      : {}),
  };
  const body = {
    studio_scheduled_at: dueIso,
    updated_at: new Date().toISOString(),
    error_messages: bag,
    ...(row.platform === "YouTube" ? { youtube_scheduled_publish_at: dueIso } : {}),
  };
  const selector = "platform_outputs?id=eq." + encodeURIComponent(row.id)
    + "&airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
    + "&updated_at=eq." + encodeURIComponent(row.updated_at)
    + "&scheduled_post_date=eq." + encodeURIComponent(row.scheduled_post_date)
    + "&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true&publish_method=eq.Automated"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&publish_hold_set_at=is.null&test_run_id=is.null";
  const updated = await rest(selector, {
    method: "PATCH",
    body,
    headers: { Prefer: "return=representation" },
  });
  if (!Array.isArray(updated) || updated.length !== 1) {
    return { ok: false, reason: "clock_sync_cas_miss", provider_calls: 0, writes: 0 };
  }
  const source = updated[0];
  if (Date.parse(source.studio_scheduled_at) !== Date.parse(dueIso)) {
    return { ok: false, reason: "clock_sync_readback", provider_calls: 0, writes: 0 };
  }
  if (row.platform === "YouTube"
      && Date.parse(source.youtube_scheduled_publish_at) !== Date.parse(dueIso)) {
    return { ok: false, reason: "clock_sync_readback", provider_calls: 0, writes: 0 };
  }
  return {
    ok: true,
    scheduled_for: dueIso,
    provider_calls: 0,
    writes: 1,
    kind: "predue_clock_sync",
    action: "sync_clock",
  };
}

export function preDueCommittedIds(result) {
  if (!result) return [];
  if (Array.isArray(result.repaired) && result.repaired.length) {
    return [...new Set(result.repaired
      .map((row) => String(row?.output_record_id || ""))
      .filter((id) => RECORD.test(id)))];
  }
  if (result.status !== "repaired") return [];
  return RECORD.test(String(result.output_record_id || "")) ? [result.output_record_id] : [];
}

async function ticketOnce(env, {
  fingerprint,
  deskSent,
  nowMs,
  ticket,
  bucket,
}) {
  if (deskSent.fingerprints[fingerprint]) {
    return { ok: true, fingerprint, skipped: true };
  }
  const desk = await ticket();
  if (desk?.ok) {
    await rememberPredueDeskSent(bucket, deskSent, fingerprint, nowMs);
    deskSent.fingerprints[fingerprint] = new Date(nowMs).toISOString();
  }
  return { ...desk, skipped: false };
}

export async function runPreDueClockRebook(env, {
  readiness,
  now = Date.now,
  rest = (query, options) => supabaseRest(env, query, options),
  read = async (id) => (await factorySupabaseApprovalRows(env, [id])).get(id),
  lock = (id, fn) => withOutputApprovalLock(env.STUDIO_MEDIA, id, fn),
  reservation = (entry) => readScheduleReservationLane(env, {
    content_profile_id: entry.profileId,
    platform: entry.row.platform,
  }),
  atomic = runAtomicScheduleTransaction,
  sourceOk = () => studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env),
  healthy = () => true,
  ticket = (item, opts) => postPreDueDeskIncident(env, item, opts),
  ticketBlocked = (item, reason, opts) => postPreDueRepairBlockedDeskIncident(env, item, reason, opts),
  loadDeskSent = (bucket, nowMs) => loadPredueDeskSent(bucket, nowMs),
} = {}) {
  if (!sourceOk() || !env?.STUDIO_MEDIA || !healthy()) {
    return { status: "unavailable", reason: "canonical_source_required", provider_calls: 0, output_writes: 0 };
  }
  if (readiness?.status !== "structural_scan_only" || !Array.isArray(readiness.items)) {
    return { status: "unavailable", reason: "readiness_required", provider_calls: 0, output_writes: 0 };
  }
  const nowMs = now();
  const deskSent = await loadDeskSent(env.STUDIO_MEDIA, nowMs);
  const ticketed = [];
  const repaired = [];
  let syncs = 0;
  let rebooks = 0;
  let scrubs = 0;
  let outputWrites = 0;
  const blocked = [];
  const scrubbedIds = new Set();

  // Soft-scratch first: clear attempt/dispatch stamps with no remotes so the
  // publisher can still fire (IG Story attempt=1 tips). Then ticket leftovers.
  const softCandidates = readiness.items
    .filter((item) => preDueSoftScratchEligible(item, nowMs))
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due) || String(a.id).localeCompare(String(b.id)));

  for (const item of softCandidates) {
    if (scrubs >= PREDUE_SOFT_SCRATCH_LIMIT) break;
    try {
      const booked = await lock(item.id, async () => {
        const entry = await read(item.id);
        const gate = preDueSoftScratchRepairable(entry, nowMs);
        if (!gate.ok) return { ok: false, reason: gate.reason, stage: "gate" };
        return scrubSoftScratch(entry, { nowMs, rest });
      });
      if (booked?.ok) {
        scrubs += 1;
        outputWrites += booked.writes || 1;
        scrubbedIds.add(item.id);
        repaired.push({
          output_record_id: item.id,
          scheduled_for: booked.scheduled_for,
          action: "scrub_soft_scratch",
          kind: "predue_soft_scratch_scrub",
        });
        continue;
      }
      const reason = booked?.reason || "soft_scratch_failed";
      if (reason === "not_pre_due" || reason === "no_soft_scratch") continue;
      const fingerprint = preDueRepairBlockedFingerprint(item, reason);
      const desk = await ticketOnce(env, {
        fingerprint,
        deskSent,
        nowMs,
        bucket: env.STUDIO_MEDIA,
        ticket: () => ticketBlocked(item, reason, { nowMs }),
      });
      blocked.push({
        id: item.id,
        reason,
        fingerprint: desk.fingerprint || fingerprint,
        ok: desk.ok,
        skipped: !!desk.skipped,
      });
      ticketed.push(blocked[blocked.length - 1]);
    } catch {
      // try next soft-scratch candidate
    }
  }

  const blockedIds = new Set(blocked.map((row) => row.id));
  for (const item of readiness.items) {
    if (!preDueTicketOnlyEligible(item)) continue;
    if (preDueClockRepairEligible(item, nowMs)) continue;
    if (scrubbedIds.has(item.id) || blockedIds.has(item.id)) continue;
    // Soft-eligible but not scrubbed this tick still desks once (desk-sent).
    const fingerprint = preDueDeskFingerprint(item);
    const desk = await ticketOnce(env, {
      fingerprint,
      deskSent,
      nowMs,
      bucket: env.STUDIO_MEDIA,
      ticket: () => ticket(item, { nowMs }),
    });
    ticketed.push({
      id: item.id,
      fingerprint: desk.fingerprint || fingerprint,
      ok: desk.ok,
      skipped: !!desk.skipped,
    });
  }

  const candidates = readiness.items
    .filter((item) => preDueClockRepairEligible(item, nowMs))
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due) || String(a.id).localeCompare(String(b.id)));

  for (const item of candidates) {
    if (syncs >= PREDUE_CLOCK_SYNC_LIMIT && rebooks >= PREDUE_CLOCK_REBOOK_LIMIT) break;
    try {
      const booked = await lock(item.id, async () => {
        const entry = await read(item.id);
        const gate = preDueEntryRepairable(entry, nowMs);
        if (!gate.ok) return { ok: false, reason: gate.reason, stage: "gate" };
        if (gate.mode === "sync_clock") {
          if (syncs >= PREDUE_CLOCK_SYNC_LIMIT) return { ok: false, reason: "sync_budget", stage: "budget" };
          return syncStudioClock(entry, { nowMs, rest });
        }
        if (rebooks >= PREDUE_CLOCK_REBOOK_LIMIT) return { ok: false, reason: "rebook_budget", stage: "budget" };
        const lane = await reservation(entry);
        return commitPreDueClockRepair(env, entry, lane, {
          nowMs, rest, atomic, timeZone: entry.profileTimeZone,
        });
      });

      if (booked?.ok) {
        const action = booked.action || (booked.kind === "predue_clock_sync" ? "sync_clock" : "rebook");
        if (action === "sync_clock") syncs += 1;
        else rebooks += 1;
        outputWrites += booked.writes || 1;
        repaired.push({
          output_record_id: item.id,
          scheduled_for: booked.scheduled_for,
          action,
          kind: booked.kind || (action === "sync_clock" ? "predue_clock_sync" : "predue_clock_rebook"),
        });
        continue;
      }

      const reason = booked?.reason || "repair_failed";
      if (booked?.stage === "budget" || reason === "not_pre_due") continue;
      const fingerprint = preDueRepairBlockedFingerprint(item, reason);
      const desk = await ticketOnce(env, {
        fingerprint,
        deskSent,
        nowMs,
        bucket: env.STUDIO_MEDIA,
        ticket: () => ticketBlocked(item, reason, { nowMs }),
      });
      blocked.push({
        id: item.id,
        reason,
        fingerprint: desk.fingerprint || fingerprint,
        ok: desk.ok,
        skipped: !!desk.skipped,
      });
      ticketed.push(blocked[blocked.length - 1]);
    } catch {
      // try next candidate
    }
  }

  if (repaired.length) {
    const first = repaired[0];
    return {
      status: "repaired",
      output_record_id: first.output_record_id,
      scheduled_for: first.scheduled_for,
      action: first.action,
      kind: first.kind,
      repaired,
      syncs,
      rebooks,
      scrubs,
      provider_calls: 0,
      output_writes: outputWrites,
      ticketed,
      blocked,
      inspected: candidates.length + softCandidates.length,
    };
  }

  return {
    status: ticketed.length ? "ticketed_only" : "no_predue_clock_repair",
    provider_calls: 0,
    output_writes: 0,
    ticketed,
    blocked,
    repaired: [],
    syncs: 0,
    rebooks: 0,
    scrubs: 0,
    inspected: candidates.length + softCandidates.length,
  };
}
