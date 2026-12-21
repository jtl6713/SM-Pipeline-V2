/**
 * Past-due Facebook Reels can park on FB_Slideshow_Status=Ready to Render
 * (or blank / Not Required) after a finished CDN MP4 is already on the row.
 * FBS3 create reconcile only admits Video Ready + public URL, so Home Past Due
 * stalls forever without a Graph session.
 *
 * Proven: Chicago 11422 / recZ7rLt6PsMYd5YB — finished-video preview MP4 present,
 * Ready to Render, facebook_not_ready_for_assets / no FBS3 pulse until Video Ready.
 *
 * Schedule-only: promote status to Video Ready and clear soft skip noise so the
 * existing FBS3 reconcile can create. Never call Graph from this heal.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";

export const FB_REEL_READY_PUBLIC_HEAL_RECEIPT = "Studio_Fb_Reel_Ready_Public_Heal_v1";
export const FB_REEL_PROMOTE_FROM = Object.freeze(["", "Ready to Render", "Not Required"]);

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

const CDN_HOST = /^https:\/\/media\.chicagoshining\.com\//i;
const CDN_STILL = /\.(jpe?g|png|webp)(\?|$)/i;
const CDN_MP4 = /^https:\/\/media\.chicagoshining\.com\/.+\.mp4(\?|$)/i;

export function publicUrlOf(row) {
  const bag = bagOf(row);
  return String(
    bag.FB_Slideshow_Public_URL
    || row?.fb_slideshow_public_url
    || bag.Publish_Asset_URL
    || row?.publish_asset_url
    || bag.Studio_Preview_URL
    || row?.studio_preview_url
    || row?.final_file_url
    || bag.Final_File_URL
    || "",
  ).trim();
}

/** CDN video Graph can fetch. Finished-video previews often omit .mp4. Drive links and lettered stills do not count. */
export function cdnMp4Of(row) {
  const bag = bagOf(row);
  const values = [
    row?.studio_preview_url,
    bag.Studio_Preview_URL,
    row?.publish_asset_url,
    bag.Publish_Asset_URL,
    bag.FB_Slideshow_Public_URL,
    row?.fb_slideshow_public_url,
  ];
  let fallback = "";
  for (const value of values) {
    const url = String(value || "").trim();
    if (!CDN_HOST.test(url) || CDN_STILL.test(url)) continue;
    if (CDN_MP4.test(url)) return url;
    if (!fallback) fallback = url;
  }
  return fallback;
}

function storedSlideshowPublic(row) {
  const bag = bagOf(row);
  return String(bag.FB_Slideshow_Public_URL || row?.fb_slideshow_public_url || "").trim();
}

/** FBS3 ignores a blank public URL and Graph rejects a Drive link. */
export function slideshowPublicNeedsCdn(row) {
  const stored = storedSlideshowPublic(row);
  if (!stored) return true;
  if (/drive\.google\.com/i.test(stored)) return true;
  if (!/^https:\/\/media\.chicagoshining\.com\//i.test(stored)) return true;
  return false;
}

export function slideshowStatusOf(row) {
  return String(
    bagOf(row).FB_Slideshow_Status
    || row?.fb_slideshow_status
    || "",
  ).trim();
}

export function fbReelReadyPublicHealCandidate(row, nowMs = Date.now()) {
  if (!row || row.platform !== "Facebook") return false;
  if (String(row.platform_output_type || "").trim() !== "Facebook Reel") return false;
  if (row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  const bag = bagOf(row);
  if (String(bag.Platform_Post_ID || bag.FB_Slideshow_Meta_Video_ID || "").trim()) return false;
  const status = slideshowStatusOf(row);
  const cdn = cdnMp4Of(row);
  // Predue can stamp Video Ready without copying the CDN preview onto
  // FB_Slideshow_Public_URL. FBS3 then never matches. A Drive public URL
  // matches the formula and Graph rejects it.
  if (status === "Video Ready") return Boolean(cdn) && slideshowPublicNeedsCdn(row);
  if (!FB_REEL_PROMOTE_FROM.includes(status)) return false;
  return /^https:\/\/media\.chicagoshining\.com\//i.test(publicUrlOf(row));
}

export function fbReelReadyPublicHealPatch(row, nowMs = Date.now()) {
  if (!fbReelReadyPublicHealCandidate(row, nowMs)) return null;
  const bag = bagOf(row);
  const url = cdnMp4Of(row) || publicUrlOf(row);
  const nextBag = {
    ...bag,
    FB_Slideshow_Status: "Video Ready",
    FB_Slideshow_Public_URL: url,
    Publish_Asset_URL: url,
    Publish_Error_Stage: "",
    Publish_Error_Message: "",
    Studio_Publish_Dispatch_Note: "fb-reel-ready-public: Video Ready",
    [FB_REEL_READY_PUBLIC_HEAL_RECEIPT]: {
      at: new Date(nowMs).toISOString(),
      from: slideshowStatusOf(row) || "(blank)",
      output_number: row.output_number ?? null,
      airtable_record_id: row.airtable_record_id,
      public_url: url.slice(0, 180),
    },
  };
  return {
    body: {
      publish_status: "Ready to Publish",
      publish_asset_url: url,
      auto_publish_enabled: true,
      publish_retry_eligible: true,
      error_messages: nextBag,
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

export async function studioHealFbReelReadyPublic(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [], dirtyIds: [] };
  }
  const limit = Math.max(1, Math.min(8, Number(options.limit || 4)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "review_status", "output_status", "publish_status", "do_not_publish", "test_run_id",
    "published_at", "platform_post_url", "publish_hold_reason", "scheduled_post_date", "publish_asset_url",
    "auto_publish_enabled", "publish_retry_eligible", "final_file_url", "studio_preview_url",
    "error_messages:studio_home_overview_error_messages",
  ].join(",");
  const rows = await supabaseRest(env,
    "platform_outputs?platform=eq.Facebook&platform_output_type=eq.Facebook%20Reel"
    + "&test_run_id=is.null&do_not_publish=eq.false"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&or=("
    + "error_messages->>FB_Slideshow_Status.is.null,"
    + "error_messages->>FB_Slideshow_Status.eq.,"
    + "error_messages->>FB_Slideshow_Status.eq.Ready%20to%20Render,"
    + "error_messages->>FB_Slideshow_Status.eq.Not%20Required,"
    + "and(error_messages->>FB_Slideshow_Status.eq.Video%20Ready,or(error_messages->>FB_Slideshow_Public_URL.is.null,error_messages->>FB_Slideshow_Public_URL.eq.,error_messages->>FB_Slideshow_Public_URL.ilike.*drive.google.com*))"
    + ")"
    + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=" + limit);
  if (!Array.isArray(rows)) throw new Error("fb_reel_ready_public_inventory_unavailable");

  const healed = [];
  const dirtyIds = [];
  for (const row of rows) {
    const patch = fbReelReadyPublicHealPatch(row, nowMs);
    if (!patch) continue;
    const updated = await patchOutputReceipts(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id),
      { method: "PATCH", body: patch.body, scannedBag: row.error_messages, scannedRow: row });
    if (updated == null) continue;
    dirtyIds.push(row.airtable_record_id);
    healed.push({
      key: "FB_REEL_READY_PUBLIC",
      id: row.airtable_record_id,
      output_id: row.output_number ?? null,
    });
  }
  if (healed.length) {
    console.info("Studio FB Reel Ready-to-Render→Video Ready heal", JSON.stringify({ count: healed.length, healed }));
  }
  return { healed, dirtyIds: [...new Set(dirtyIds)] };
}
