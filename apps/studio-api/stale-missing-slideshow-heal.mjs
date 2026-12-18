/**
 * FB Reel Past Due can park forever on a stale overdue-rescue skip of
 * missing_slideshow_public_url AFTER FB_Slideshow_Public_URL is present and
 * Video Ready. FBS3 reconcile already admits Video Ready + public URL, but
 * Home hides the tip via skipped: and operators see silent stalls when
 * Airtable/Supabase drift or soft-scratch blocks the due-time lane.
 *
 * Schedule-only / receipt clear: wipe the stale skip note + RESCUE_SKIP stage
 * when the public CDN URL is present. Never create a new slideshow or pulse
 * Graph from this heal — studioReconcileFacebookReels owns FBS3.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";

export const STALE_MISSING_SLIDESHOW_HEAL_RECEIPT = "Studio_Stale_Missing_Slideshow_Heal_v1";
export const STALE_MISSING_SLIDESHOW_NOTE_RE =
  /missing_slideshow_public_url/i;

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

function publicUrlOf(row) {
  const bag = bagOf(row);
  return String(
    bag.FB_Slideshow_Public_URL
    || row?.fb_slideshow_public_url
    || bag.Publish_Asset_URL
    || row?.publish_asset_url
    || "",
  ).trim();
}

function slideshowStatusOf(row) {
  return String(
    bagOf(row).FB_Slideshow_Status
    || row?.fb_slideshow_status
    || "",
  ).trim();
}

function noteOf(row) {
  return String(bagOf(row).Studio_Publish_Dispatch_Note || "").trim();
}

export function staleMissingSlideshowHealCandidate(row, nowMs = Date.now()) {
  if (!row || row.platform !== "Facebook") return false;
  if (String(row.platform_output_type || "").trim() !== "Facebook Reel") return false;
  if (row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  if (slideshowStatusOf(row) !== "Video Ready") return false;
  if (!/^https:\/\/media\.chicagoshining\.com\//i.test(publicUrlOf(row))) return false;
  if (!STALE_MISSING_SLIDESHOW_NOTE_RE.test(noteOf(row))) return false;
  return true;
}

export function staleMissingSlideshowHealPatch(row, nowMs = Date.now()) {
  if (!staleMissingSlideshowHealCandidate(row, nowMs)) return null;
  const bag = bagOf(row);
  const url = publicUrlOf(row);
  const nextBag = {
    ...bag,
    FB_Slideshow_Status: "Video Ready",
    FB_Slideshow_Public_URL: url,
    Studio_Publish_Dispatch_Note: "stale-missing-slideshow-cleared: public_url_present",
    Publish_Error_Stage: "",
    Publish_Error_Message: "",
    [STALE_MISSING_SLIDESHOW_HEAL_RECEIPT]: {
      at: new Date(nowMs).toISOString(),
      output_number: row.output_number ?? null,
      airtable_record_id: row.airtable_record_id,
      public_url: url.slice(0, 180),
    },
  };
  return {
    body: {
      publish_status: "Ready to Publish",
      error_messages: nextBag,
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

export async function studioHealStaleMissingSlideshowSkip(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [], dirtyIds: [] };
  }
  const limit = Math.max(1, Math.min(8, Number(options.limit || 4)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "review_status", "output_status", "publish_status", "do_not_publish", "test_run_id",
    "published_at", "platform_post_url", "scheduled_post_date", "publish_hold_reason",
    "auto_publish_enabled", "error_messages:studio_home_overview_error_messages",
  ].join(",");
  const rows = await supabaseRest(env,
    "platform_outputs?platform=eq.Facebook&platform_output_type=eq.Facebook%20Reel"
    + "&test_run_id=is.null&do_not_publish=eq.false"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&error_messages->>Studio_Publish_Dispatch_Note=ilike.*missing_slideshow_public_url*"
    + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=" + limit);
  if (!Array.isArray(rows)) throw new Error("stale_missing_slideshow_inventory_unavailable");

  const healed = [];
  const dirtyIds = [];
  for (const row of rows) {
    const patch = staleMissingSlideshowHealPatch(row, nowMs);
    if (!patch) continue;
    const updated = await patchOutputReceipts(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id),
      { method: "PATCH", body: patch.body, scannedBag: row.error_messages, scannedRow: row });
    if (updated == null) continue;
    dirtyIds.push(row.airtable_record_id);
    healed.push({
      key: "STALE_MISSING_SLIDESHOW_CLEARED",
      id: row.airtable_record_id,
      output_id: row.output_number ?? null,
    });
  }
  if (healed.length) {
    console.info("Studio stale missing_slideshow skip heal", JSON.stringify({ count: healed.length, healed }));
  }
  return { healed, dirtyIds: [...new Set(dirtyIds)] };
}
