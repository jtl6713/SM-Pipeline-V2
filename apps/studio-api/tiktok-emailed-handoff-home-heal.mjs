/**
 * Home Past Due can keep counting emailed TikTok inbox drafts when the typed
 * TikTok_Draft_Status column lags the bag, or when the V6 profile-summary
 * ledger still holds an approved_future_at stamp after a direct Supabase
 * status write. Manual Needed owns these rows; Past Due must not.
 *
 * Exact 2026-12-05 All-Profiles 1/1/1 cohort (LA / Miami / NYC):
 * 6305, 7245, 7731 — inbox draft + email present, blank typed status until heal.
 *
 * Also scan ANY past-due TikTok with durable email + draft id (2026-12-06
 * 7629/7257 class). Allowlist stays preferred, but cannot be the only path.
 *
 * Schedule-only / provider-free: stamp the typed handoff status when needed,
 * dirty the Home ledger for those record IDs, never publish or fabricate receipts.
 */
import {
  normalizeTikTokDraftStatus,
  TIKTOK_EMAILED_DRAFT_STATUSES,
} from "./tiktok-emailed-handoff.mjs";
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";

export const TIKTOK_HANDOFF_HOME_HEAL_RECEIPT = "Studio_TikTok_Handoff_Home_Heal_v1";
export const TIKTOK_HANDOFF_HOME_PAST_DUE_IDS = Object.freeze([
  "recy41joHL5enUn3H", // LA 6305
  "recT4W9doHsBnKJaq", // Miami 7245
  "recHPhtzbEP1GXHYR", // NYC 7731
  "reczA3N29efE1nfyt", // Miami 7227 — emailed handoff mojibake dash
  "recs8l0MvYBsEhmn8", // NYC 7590 — emailed handoff mojibake dash
]);

const DELIVERED = TIKTOK_EMAILED_DRAFT_STATUSES[0];
const DELIVERED_ASCII = normalizeTikTokDraftStatus(DELIVERED);
const DELIVERED_KEYS = Object.freeze(
  TIKTOK_EMAILED_DRAFT_STATUSES.map((status) => normalizeTikTokDraftStatus(status)),
);

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

function emailOf(row) {
  return String(bagOf(row).TikTok_Draft_Email_Sent_At || "").trim();
}

function draftIdOf(row) {
  return String(bagOf(row).TikTok_Draft_Publish_ID || row?.tiktok_draft_publish_id || "").trim();
}

function typedStatus(row) {
  return String(row?.tiktok_draft_status || "").trim();
}

function handoffStatus(status) {
  return DELIVERED_KEYS.includes(normalizeTikTokDraftStatus(status));
}

/** True when an overdue TikTok has durable inbox email proof but is not yet a Home handoff. */
export function tiktokHandoffHomeHealCandidate(row, nowMs = Date.now()) {
  if (!row || row.platform !== "TikTok") return false;
  if (row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  if (!emailOf(row) || !draftIdOf(row)) return false;
  const status = typedStatus(row);
  if (handoffStatus(status)) {
    // Already stamped — still dirty the Home ledger so Past Due drops.
    return true;
  }
  return status === "";
}

export function tiktokHandoffHomeHealPatch(row, nowMs = Date.now()) {
  if (!tiktokHandoffHomeHealCandidate(row, nowMs)) return null;
  const bag = bagOf(row);
  const email = emailOf(row);
  const status = typedStatus(row);
  const needsStamp = !handoffStatus(status);
  const nextBag = {
    ...bag,
    TikTok_Draft_Email_Sent_At: email,
    TikTok_Draft_Publish_ID: draftIdOf(row),
    ...(needsStamp ? {
      TikTok_Draft_Status: DELIVERED,
      TikTok_Draft_Delivered_At: bag.TikTok_Draft_Delivered_At || email,
    } : {}),
    [TIKTOK_HANDOFF_HOME_HEAL_RECEIPT]: {
      at: new Date(nowMs).toISOString(),
      stamped: needsStamp,
      output_number: row.output_number ?? null,
      airtable_record_id: row.airtable_record_id,
    },
  };
  return {
    needsStamp,
    body: {
      ...(needsStamp ? { tiktok_draft_status: DELIVERED } : {}),
      error_messages: nextBag,
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

async function loadHandoffRows(env, { due, select, limit, allow }) {
  const exact = await supabaseRest(env,
    "platform_outputs?airtable_record_id=in.(" + allow + ")"
    + "&platform=eq.TikTok&test_run_id=is.null&do_not_publish=eq.false"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&select=" + select + "&limit=" + limit);
  if (!Array.isArray(exact)) throw new Error("tiktok_handoff_home_heal_inventory_unavailable");

  // Broaden beyond the exact cohort so new emailed drafts leave Past Due.
  const open = Math.max(0, limit - exact.length);
  let discovered = [];
  if (open > 0) {
    discovered = await supabaseRest(env,
      "platform_outputs?platform=eq.TikTok&test_run_id=is.null&do_not_publish=eq.false"
      + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
      + "&published_at=is.null&platform_post_url=is.null"
      + "&scheduled_post_date=lte." + due
      + "&error_messages->>TikTok_Draft_Email_Sent_At=not.is.null"
      + "&error_messages->>TikTok_Draft_Publish_ID=not.is.null"
      + "&or=(tiktok_draft_status.is.null,tiktok_draft_status.eq.,"
      + "tiktok_draft_status.eq." + encodeURIComponent(DELIVERED) + ","
      + "tiktok_draft_status.eq." + encodeURIComponent(DELIVERED_ASCII) + ")"
      + "&select=" + select
      + "&order=scheduled_post_date.asc&limit=" + open);
    if (!Array.isArray(discovered)) throw new Error("tiktok_handoff_home_heal_discovery_unavailable");
  }

  const seen = new Set();
  const merged = [];
  for (const row of [...exact, ...discovered]) {
    const id = String(row?.airtable_record_id || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(row);
  }
  return merged;
}

export async function studioHealTikTokEmailedHandoffPastDue(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [], dirtyIds: [] };
  }
  const limit = Math.max(1, Math.min(12, Number(options.limit || 6)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const allow = TIKTOK_HANDOFF_HOME_PAST_DUE_IDS.map(encodeURIComponent).join(",");
  const select = [
    "airtable_record_id", "output_number", "platform", "tiktok_draft_status",
    "review_status", "output_status", "do_not_publish", "test_run_id",
    "published_at", "platform_post_url", "scheduled_post_date", "publish_status",
    "publish_hold_reason", "auto_publish_enabled", "error_messages:studio_home_overview_error_messages",
  ].join(",");
  const rows = await loadHandoffRows(env, { due, select, limit, allow });

  const healed = [];
  const dirtyIds = [];
  for (const row of rows) {
    const patch = tiktokHandoffHomeHealPatch(row, nowMs);
    if (!patch) continue;
    const already = Boolean(bagOf(row)[TIKTOK_HANDOFF_HOME_HEAL_RECEIPT]) && !patch.needsStamp;
    if (!already) {
      const updated = await patchOutputReceipts(env,
        "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id),
        { method: "PATCH", body: patch.body, scannedBag: row.error_messages, scannedRow: row });
      if (updated == null) continue;
    }
    dirtyIds.push(row.airtable_record_id);
    healed.push({
      key: already ? "TIKTOK_HANDOFF_HOME_DIRTY" : "TIKTOK_HANDOFF_HOME_HEAL",
      id: row.airtable_record_id,
      output_id: row.output_number ?? null,
      stamped: !already && patch.needsStamp,
    });
  }

  if (healed.length) {
    console.info("Studio TikTok handoff Home Past Due heal", JSON.stringify({ count: healed.length, healed }));
  }
  return { healed, dirtyIds: [...new Set(dirtyIds)] };
}
