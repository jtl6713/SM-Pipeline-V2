/**
 * #4038 predue stamp hygiene — schedule-only, no provider pulse.
 *
 * Covers rows classifyPreDue cannot see (Failed / Publishing):
 * 1) live_failed_stamp — Failed but Platform_Post_ID / URL / Published_At / YT video prove live
 * 2) yt_video_stuck_publishing — YouTube Publishing (or Failed) with YouTube_Video_ID → Published
 *
 * Also exports helpers for bag caption/media recovery used by predue-weed.
 */
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { supabaseRest, studioWriteSource, studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import {
  loadPredueDeskSent,
  rememberPredueDeskSent,
  preDueRepairBlockedFingerprint,
  postPreDueRepairBlockedDeskIncident,
} from "./predue-rebook.mjs";

export const PREDUE_HYGIENE_RECEIPT = "Studio_4038_PreDue_Stamp_Hygiene_Receipt";
export const PREDUE_HYGIENE_LIMIT = 4;
export const PRE_DUE_HYGIENE_KINDS = Object.freeze([
  "live_failed_stamp",
  "yt_video_stuck_publishing",
]);

const RECORD = /^rec[A-Za-z0-9]{14}$/;
const HOUR = 3600000;
const present = (v) => v != null && String(v).trim() !== "";

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

/** Recoverable public media URL from bag when columns are blank. */
export function predueRecoverableMediaUrl(row = {}, bag = {}) {
  const fromRow = String(
    row.publish_asset_url
    || row.final_file_url
    || row.studio_preview_url
    || "",
  ).trim();
  if (fromRow) return fromRow;
  for (const key of [
    "Publish_Asset_URL", "Final_File_URL", "FB_Slideshow_Public_URL",
    "Studio_Preview_URL", "Public_MP4_URL", "Staged_Public_MP4_URL",
  ]) {
    const v = String(bag[key] || "").trim();
    if (/^https?:\/\//i.test(v)) return v;
  }
  return "";
}

/** Recoverable approved caption text from bag when output_caption is blank. */
export function predueRecoverableCaption(row = {}, bag = {}) {
  const fromRow = typeof row.output_caption === "string" ? row.output_caption.trim() : "";
  if (fromRow) return fromRow;
  for (const key of [
    "Output_Caption", "Caption", "Approved_Caption", "Platform_Caption", "Post_Caption",
  ]) {
    const v = String(bag[key] || "").trim();
    if (v) return v;
  }
  return "";
}

export function predueLiveEvidence(row = {}, bag = {}) {
  const postId = String(row.platform_post_id || bag.Platform_Post_ID || "").trim();
  const yt = String(row.youtube_video_id || bag.YouTube_Video_ID || "").trim();
  const url = String(row.platform_post_url || bag.Platform_Post_URL || "").trim();
  const publishedAt = String(row.published_at || bag.Published_At || "").trim();
  return {
    postId,
    yt,
    url,
    publishedAt,
    live: Boolean(postId || yt || url || publishedAt),
  };
}

export function classifyPreDueHygieneRow(row, nowMs = Date.now()) {
  if (!row || !RECORD.test(String(row.airtable_record_id || ""))) return null;
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") return null;
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true) return null;
  if (row.publish_hold_reason || row.test_run_id) return null;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due <= nowMs || due > nowMs + 48 * HOUR) return null;
  const status = String(row.publish_status || "").trim();
  const bag = bagOf(row);
  const ev = predueLiveEvidence(row, bag);
  const platform = String(row.platform || "");
  const hours = (due - nowMs) / HOUR;
  const window = hours <= 2 ? "2h" : hours <= 24 ? "24h" : "48h";

  if (status === "Failed" && ev.live) {
    return {
      id: row.airtable_record_id,
      output: row.output_number,
      profile: row.content_profile_id,
      platform,
      due: row.scheduled_post_date,
      window,
      kind: "live_failed_stamp",
      reasons: ["live_failed_stamp"],
    };
  }
  if (platform === "YouTube" && ev.yt
      && /^(Publishing|Failed)$/i.test(status)) {
    return {
      id: row.airtable_record_id,
      output: row.output_number,
      profile: row.content_profile_id,
      platform,
      due: row.scheduled_post_date,
      window,
      kind: "yt_video_stuck_publishing",
      reasons: ["yt_video_stuck_publishing"],
    };
  }
  return null;
}

export function preDueHygieneRepairable(entry, item, nowMs = Date.now()) {
  const row = entry?.row;
  if (!row || !RECORD.test(String(row.airtable_record_id || ""))) {
    return { ok: false, reason: "identity_unverified" };
  }
  if (row.publish_method !== "Automated") return { ok: false, reason: "not_automated" };
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") {
    return { ok: false, reason: "not_approved_for_publishing" };
  }
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true) {
    return { ok: false, reason: "publish_gates" };
  }
  if (row.publish_hold_reason) return { ok: false, reason: "provider_or_hold" };
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due <= nowMs) return { ok: false, reason: "not_pre_due" };
  const bag = bagOf(row);
  const ev = predueLiveEvidence(row, bag);
  const kind = item?.kind || (item?.reasons || [])[0];
  const status = String(row.publish_status || "").trim();

  if (kind === "live_failed_stamp") {
    if (status !== "Failed") return { ok: false, reason: "not_failed" };
    if (!ev.live) return { ok: false, reason: "no_live_evidence" };
    return { ok: true, due, actions: ["stamp_live_published"], evidence: ev };
  }
  if (kind === "yt_video_stuck_publishing") {
    if (String(row.platform || "") !== "YouTube") return { ok: false, reason: "not_youtube" };
    if (!ev.yt) return { ok: false, reason: "no_youtube_video" };
    if (!/^(Publishing|Failed)$/i.test(status)) return { ok: false, reason: "yt_status_not_stuck" };
    return { ok: true, due, actions: ["stamp_yt_published"], evidence: ev };
  }
  return { ok: false, reason: "no_hygiene_action" };
}

export function buildPreDueHygienePatch(entry, item, nowMs = Date.now()) {
  const gate = preDueHygieneRepairable(entry, item, nowMs);
  if (!gate.ok) return null;
  const row = entry.row;
  const bag = bagOf(row);
  const ev = gate.evidence;
  const actions = gate.actions;
  const body = {
    updated_at: new Date(nowMs).toISOString(),
    publish_status: "Published",
    publish_retry_eligible: false,
  };
  const nextBag = { ...bag };
  nextBag.Publish_Error_Stage = "";
  nextBag.Publish_Error_Message = "";
  nextBag.FB_Slideshow_Last_Error = "";
  if (ev.yt) nextBag.YouTube_Video_ID = ev.yt;
  if (ev.postId) nextBag.Platform_Post_ID = ev.postId;
  if (String(row.platform || "") === "Facebook") {
    nextBag.FB_Slideshow_Status = "Published";
    nextBag.FB_Publish_Status = "Published";
  }
  if (String(row.platform || "") === "YouTube") {
    nextBag.YouTube_Stage = "Complete";
  }
  nextBag[PREDUE_HYGIENE_RECEIPT] = {
    state: "committed",
    actions,
    kind: item.kind,
    output_record_id: row.airtable_record_id,
    platform: row.platform,
    planned_at: new Date(nowMs).toISOString(),
    owner_directive: "issue_4038_predue_hygiene",
  };
  body.error_messages = nextBag;
  return { actions, body };
}

async function applyHygienePatch(entry, item, { nowMs, rest }) {
  const built = buildPreDueHygienePatch(entry, item, nowMs);
  if (!built) return { ok: false, reason: "hygiene_patch_unavailable", provider_calls: 0, writes: 0 };
  const row = entry.row;
  // Allow published_at already set (live-Failed class); fence on identity + due + status.
  const status = encodeURIComponent(String(row.publish_status || ""));
  const selector = "platform_outputs?id=eq." + encodeURIComponent(row.id)
    + "&airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
    + "&updated_at=eq." + encodeURIComponent(row.updated_at)
    + "&scheduled_post_date=eq." + encodeURIComponent(row.scheduled_post_date)
    + "&publish_status=eq." + status
    + "&do_not_publish=eq.false&auto_publish_enabled=eq.true&publish_method=eq.Automated"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&publish_hold_set_at=is.null&test_run_id=is.null";
  const updated = await rest(selector, {
    method: "PATCH",
    body: built.body,
    headers: { Prefer: "return=representation" },
  });
  if (!Array.isArray(updated) || updated.length !== 1) {
    return { ok: false, reason: "hygiene_cas_miss", provider_calls: 0, writes: 0 };
  }
  return {
    ok: true,
    actions: built.actions,
    provider_calls: 0,
    writes: 1,
    kind: item.kind,
    action: built.actions.join("+"),
    scheduled_for: row.scheduled_post_date,
  };
}

export function preDueHygieneCommittedIds(result) {
  if (!result || !Array.isArray(result.repaired)) return [];
  return [...new Set(result.repaired
    .map((row) => String(row?.output_record_id || ""))
    .filter((id) => RECORD.test(id)))];
}

export async function runPreDueStampHygiene(env, {
  now = Date.now,
  rest = (query, options) => supabaseRest(env, query, options),
  read = async (id) => (await factorySupabaseApprovalRows(env, [id])).get(id),
  lock = (id, fn) => withOutputApprovalLock(env.STUDIO_MEDIA, id, fn),
  sourceOk = () => studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env),
  healthy = () => true,
  ticketBlocked = (item, reason, opts) => postPreDueRepairBlockedDeskIncident(env, item, reason, opts),
  loadDeskSent = (bucket, nowMs) => loadPredueDeskSent(bucket, nowMs),
  inventory = null,
} = {}) {
  if (!sourceOk() || !env?.STUDIO_MEDIA || !healthy()) {
    return { status: "unavailable", reason: "canonical_source_required", provider_calls: 0, output_writes: 0 };
  }
  const nowMs = now();
  const deskSent = await loadDeskSent(env.STUDIO_MEDIA, nowMs);
  const repaired = [];
  const blocked = [];
  let writes = 0;

  let rows = inventory;
  if (!Array.isArray(rows)) {
    const fields = [
      "id", "airtable_record_id", "output_number", "content_profile_id", "platform",
      "platform_output_type", "review_status", "output_status", "do_not_publish",
      "auto_publish_enabled", "publish_method", "publish_status", "scheduled_post_date",
      "published_at", "platform_post_url", "publish_hold_reason", "test_run_id", "updated_at",
      "error_messages:studio_home_overview_error_messages",
      "platform_post_id:error_messages->>Platform_Post_ID",
      "youtube_video_id:error_messages->>YouTube_Video_ID",
    ];
    const q = new URLSearchParams({
      select: fields.join(","),
      review_status: "eq.Approved",
      output_status: "eq.Approved for Publishing",
      do_not_publish: "eq.false",
      auto_publish_enabled: "eq.true",
      test_run_id: "is.null",
      publish_method: "eq.Automated",
      publish_status: "in.(Failed,Publishing)",
      scheduled_post_date: "gt." + new Date(nowMs).toISOString(),
      and: "(scheduled_post_date.lte." + new Date(nowMs + 48 * HOUR).toISOString() + ")",
      order: "scheduled_post_date.asc,airtable_record_id.asc",
      limit: "40",
    });
    rows = await rest("platform_outputs?" + q.toString());
  }
  if (!Array.isArray(rows) || !healthy()) {
    return { status: "unavailable", reason: "hygiene_inventory_unavailable", provider_calls: 0, output_writes: 0 };
  }

  const candidates = [];
  const seen = new Set();
  for (const row of rows) {
    const item = classifyPreDueHygieneRow(row, nowMs);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    candidates.push(item);
  }
  candidates.sort((a, b) => Date.parse(a.due) - Date.parse(b.due)
    || String(a.id).localeCompare(String(b.id)));

  for (const item of candidates) {
    if (repaired.length >= PREDUE_HYGIENE_LIMIT) break;
    try {
      const booked = await lock(item.id, async () => {
        const entry = await read(item.id);
        const gate = preDueHygieneRepairable(entry, item, nowMs);
        if (!gate.ok) return { ok: false, reason: gate.reason, stage: "gate" };
        return applyHygienePatch(entry, item, { nowMs, rest });
      });
      if (booked?.ok) {
        writes += booked.writes || 1;
        repaired.push({
          output_record_id: item.id,
          scheduled_for: booked.scheduled_for,
          action: booked.action,
          kind: item.kind,
          actions: booked.actions,
        });
        continue;
      }
      const reason = booked?.reason || "hygiene_failed";
      if (["not_failed", "no_live_evidence", "yt_status_not_stuck", "no_youtube_video",
        "not_pre_due", "no_hygiene_action"].includes(reason)) {
        continue;
      }
      if (item.window === "2h") {
        const fingerprint = preDueRepairBlockedFingerprint(item, reason);
        if (!deskSent.fingerprints[fingerprint]) {
          const desk = await ticketBlocked(item, reason, { nowMs });
          if (desk?.ok) {
            await rememberPredueDeskSent(env.STUDIO_MEDIA, deskSent, fingerprint, nowMs);
            deskSent.fingerprints[fingerprint] = new Date(nowMs).toISOString();
          }
          blocked.push({ id: item.id, reason, fingerprint, ok: !!desk?.ok });
        }
      }
    } catch {
      // next
    }
  }

  if (repaired.length) {
    return {
      status: "repaired",
      repaired,
      provider_calls: 0,
      output_writes: writes,
      blocked,
      inspected: candidates.length,
    };
  }
  return {
    status: blocked.length ? "ticketed_only" : "no_predue_hygiene_repair",
    repaired: [],
    provider_calls: 0,
    output_writes: 0,
    blocked,
    inspected: candidates.length,
  };
}
