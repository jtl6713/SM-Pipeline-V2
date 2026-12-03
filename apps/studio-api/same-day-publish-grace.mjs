import { maeCivilKey, maeZonedDateTimeParts, maeZonedWallToUtcMs } from "./mae-schedule.mjs";

/** Home and the publishers share Chicago. A slot is late only after that calendar day ends. */
export const SAME_DAY_PUBLISH_ZONE = "America/Chicago";

const REMOTE_KEYS = [
  "platform_post_id", "Platform_Post_ID",
  "youtube_video_id", "YouTube_Video_ID",
  "tiktok_draft_publish_id", "TikTok_Draft_Publish_ID",
  "ig_carousel_parent_container_id", "IG_Carousel_Parent_Container_ID",
  "ig_carousel_published_media_id", "IG_Carousel_Published_Media_ID",
  "platform_media_id", "Platform_Media_ID",
  "fb_slideshow_meta_video_id", "FB_Slideshow_Meta_Video_ID",
  "ig_story_container_id", "IG_Story_Container_ID",
];

function bag(row) {
  const extra = row?.error_messages;
  return extra && typeof extra === "object" ? extra : {};
}

function read(row, ...keys) {
  const sources = [row, row?.fields, bag(row)];
  for (const source of sources) {
    if (!source) continue;
    for (const key of keys) {
      const value = source[key];
      if (value != null && String(value).trim() !== "") return value;
    }
  }
  return "";
}

export function chicagoCivilDay(ms) {
  if (!Number.isFinite(ms)) return "";
  const parts = maeZonedDateTimeParts(new Date(ms), SAME_DAY_PUBLISH_ZONE);
  if (!parts.year || !parts.month || !parts.day) return "";
  return maeCivilKey(parts.year, parts.month, parts.day);
}

export function chicagoDayStartMs(nowMs = Date.now()) {
  const parts = maeZonedDateTimeParts(new Date(nowMs), SAME_DAY_PUBLISH_ZONE);
  return maeZonedWallToUtcMs(parts.year, parts.month, parts.day, 0, 0, SAME_DAY_PUBLISH_ZONE);
}

/** The scheduled instant has passed and its Chicago calendar day has not. */
export function scheduledDayStillOpen(dueMs, nowMs = Date.now()) {
  if (!Number.isFinite(dueMs) || !Number.isFinite(nowMs) || dueMs > nowMs) return false;
  const day = chicagoCivilDay(dueMs);
  return Boolean(day) && day === chicagoCivilDay(nowMs);
}

function hasRemote(row) {
  return REMOTE_KEYS.some((key) => String(read(row, key) || "").trim());
}

const BLOCKING_RECEIPTS = [
  "Studio_3096_Historical_MAE_Receipt",
  "Studio_3096_Historical_Qualification",
  "Studio_Overdue_MAE_Recovery_Receipt",
  "SM_3159_Outage_MAE_Receipt",
  "Studio_3096_Reviewed_Repair_Candidate_v1",
  "Studio_Archived_Hold_Evidence_3096",
  "Studio_Early_Hold_Recovery_Proof",
];

/** Fresh video admission on main is five minutes. Do not call a later row retryable. */
const FRESH_DISPATCH_WINDOW_MS = 5 * 60 * 1000;

/**
 * A missed slot the fresh publisher will still send.
 * Past Due stays on the row. This subset is the live five-minute window only:
 * untouched, no provider id, no prior dispatch, no error, no historical receipt.
 * Committed historical videos are #3829's dispatcher, not this count.
 * Duration mismatches, unreadied galleries, holds, and prior attempts stay
 * in the census because this publisher still refuses them.
 */
export function sameDayMissSignature(row, now = Date.now()) {
  const due = Date.parse(String(read(row, "scheduled_post_date", "Scheduled_Post_Date") || ""));
  if (!scheduledDayStillOpen(due, now) || now - due >= FRESH_DISPATCH_WINDOW_MS || hasRemote(row)) return "";
  const stage = String(read(row, "publish_error_stage", "Publish_Error_Stage") || "");
  const message = String(read(row, "publish_error_message", "Publish_Error_Message") || "");
  const note = String(read(row, "studio_publish_dispatch_note", "Studio_Publish_Dispatch_Note") || "").trim();
  if (stage || message || note) return "";
  const count = Number(read(row, "studio_publish_dispatch_count", "Studio_Publish_Dispatch_Count") || 0);
  const attempts = Number(read(row, "publish_attempt_count", "Publish_Attempt_Count") || 0);
  const dispatchAt = Date.parse(String(read(row, "studio_publish_dispatch_at", "Studio_Publish_Dispatch_At") || ""));
  if (count > 0 || attempts > 0 || Number.isFinite(dispatchAt)) return "";
  if (BLOCKING_RECEIPTS.some((key) => read(row, key))) return "";
  const type = String(read(row, "platform_output_type", "Platform_Output_Type") || "");
  const readyRaw = read(row, "assets_ready_count", "Assets_Ready_Count");
  const ready = readyRaw === "" ? null : Number(readyRaw);
  const images = Number(read(row, "image_count", "Image_Count") || 0);
  if ((type === "Instagram Carousel" || type === "Facebook Photo Set")
      && (ready == null || !Number.isFinite(ready) || ready <= 0 || (images > 0 && ready < images))) return "";
  const approval = read(row, "SM_Factory_Supabase_Approval_Receipt", "sm_factory_supabase_approval_receipt");
  const approvedAt = Date.parse(String(approval?.approved_at || ""));
  if (Number.isFinite(approvedAt) && approvedAt > due) return "media_ready_after_slot";
  return "same_day_slot_miss";
}

export function retryableToday(row, now = Date.now()) {
  return Boolean(sameDayMissSignature(row, now));
}
