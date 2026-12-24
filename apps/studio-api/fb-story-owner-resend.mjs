/**
 * One-time owner-approved resend of Facebook Stories whose October/November
 * dispatch saved no Meta media ID.
 *
 * Owner decision 2026-12-24: each Story in the frozen cohort may be sent once
 * more, accepting that some viewers may see a repeat (any earlier copy left the
 * Page after 24 hours). This is a policy exception for those exact IDs, not
 * evidence that the first dispatch failed. Every other counted Story keeps the
 * existing no-replay fence.
 *
 * This module only releases a row to the existing guarded fb_story_create lane.
 * It never calls Meta, moves a schedule, lifts a hold or marks anything
 * Published. The publisher saves the Meta video ID before uploading, so a second
 * ambiguous result goes to exact remote verification, never to a third send.
 *
 * Pacing lives in one R2 object written by compare-and-swap before the row
 * changes; no extra database read is made.
 */
import { FB_STORY_OWNER_RESEND_IDS } from "./fb-story-owner-resend-cohort.mjs";

export const FB_STORY_OWNER_RESEND_RECEIPT = "Studio_FB_Story_Owner_Resend_20261224";
export const FB_STORY_OWNER_RESEND_STATE = "studio/state/fb-story-owner-resend-20261224/v1.json";
/** One slot per frozen Story plus the one proven-unsent correction below. */
export const FB_STORY_OWNER_RESEND_MAX = FB_STORY_OWNER_RESEND_IDS.size + 1;
/**
 * #7680 was released once, then refused locally at the 14:10:00Z tick rollover
 * (fresh_video_capability_unverified, before any Meta call) and wrongly counted
 * as a dispatch. Its approved send was never used. The exact stamp is required,
 * so any later dispatch closes this correction for good.
 */
export const FB_STORY_PROVEN_UNSENT = Object.freeze({
  id: "recRUT8GXgTHZU45l", dispatch_at: "2026-12-24T14:10:00.766Z",
});
const MIN = 60 * 1000;
const ON_TIME_MS = 90 * MIN;
const ON_TIME_GAP_MS = 60 * MIN;
const BACKLOG_GAP_MS = 180 * MIN;
const UNRESOLVED_PAUSE_MS = 24 * 60 * MIN;
const DISPATCH_CUTOFF = Date.parse("2026-11-20T00:00:00Z");
const CDN = /^https:\/\/media\.chicagoshining\.com\//i;
const STILL = /\.(jpe?g|png|webp)(\?|$)/i;
const RECORD = /^rec[A-Za-z0-9]{14}$/;

const text = (value) => String(value ?? "").trim();
const bagOf = (row) => (row?.error_messages && typeof row.error_messages === "object"
  && !Array.isArray(row.error_messages) ? row.error_messages : {});
const cdnVideo = (row, bag) => [row.publish_asset_url, bag.Publish_Asset_URL, row.studio_preview_url, bag.Studio_Preview_URL]
  .map(text).find((url) => CDN.test(url) && !STILL.test(url)) || "";

export const fbStoryOwnerResendEnabled = (env) => env?.STUDIO_FB_STORY_OWNER_RESEND !== "false";

export function fbStoryOwnerResendCandidate(row, nowMs = Date.now(), cohort = FB_STORY_OWNER_RESEND_IDS) {
  if (!row || !cohort.has(row.airtable_record_id)) return false;
  if (row.test_run_id || row.do_not_publish === true || row.published_at || row.platform_post_url) return false;
  if (text(row.publish_hold_reason)) return false;
  if (row.platform !== "Facebook" || row.platform_output_type !== "Facebook Story") return false;
  if (text(row.review_status) !== "Approved" || text(row.output_status) !== "Approved for Publishing") return false;
  if (!/^(Failed|Ready to Publish|Ready to Schedule)$/.test(text(row.publish_status))) return false;
  const due = Date.parse(text(row.scheduled_post_date));
  if (!Number.isFinite(due) || due > nowMs) return false;
  const retry = Date.parse(text(row.publish_next_retry_at));
  if (Number.isFinite(retry) && retry > nowMs) return false;
  const bag = bagOf(row);
  const provenUnsent = row.airtable_record_id === FB_STORY_PROVEN_UNSENT.id
    && bag.Studio_Publish_Dispatch_At === FB_STORY_PROVEN_UNSENT.dispatch_at
    && Number(bag.Studio_Publish_Dispatch_Count) === 1;
  if (bag[FB_STORY_OWNER_RESEND_RECEIPT] && !provenUnsent) return false;
  if (text(bag.Platform_Media_ID) || text(bag.Platform_Post_ID)) return false;
  if (text(bag.Publish_Locked_By) || text(bag.Publish_Locked_At)) return false;
  if (!/^(|RESCUE_SKIP|FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING)$/.test(text(bag.Publish_Error_Stage))) return false;
  if (![1, 2].includes(Number(bag.Studio_Publish_Dispatch_Count))) return false;
  const sent = Date.parse(text(bag.Studio_Publish_Dispatch_At));
  if (!provenUnsent && (!Number.isFinite(sent) || sent >= DISPATCH_CUTOFF)) return false;
  return Boolean(cdnVideo(row, bag));
}

export function fbStoryOwnerResendPatch(row, nowMs = Date.now()) {
  const bag = bagOf(row);
  const at = new Date(nowMs).toISOString();
  const url = cdnVideo(row, bag);
  const nextBag = {
    ...bag,
    Studio_Publish_Dispatch_Count: 0,
    Studio_Publish_Dispatch_Note: "owner-approved one-time Story resend 2026-12-24",
    Publish_Error_Stage: "",
    Publish_Error_Message: "",
    Publish_Retry_Eligible: true,
    Auto_Publish_Enabled: true,
    FB_Publish_Status: "Ready for Assets",
    Publish_Asset_URL: url,
    // The original dispatch evidence is kept here; it is never discarded.
    [FB_STORY_OWNER_RESEND_RECEIPT]: {
      at,
      approval: "owner 2026-12-24: resend once, repeat risk accepted",
      prior_dispatch_count: Number(bag.Studio_Publish_Dispatch_Count),
      prior_dispatch_at: bag.Studio_Publish_Dispatch_At,
      prior_dispatch_note: text(bag.Studio_Publish_Dispatch_Note).slice(0, 300),
      prior_error_stage: text(bag.Publish_Error_Stage),
      ...(bag[FB_STORY_OWNER_RESEND_RECEIPT] ? { proven_unsent_release: bag[FB_STORY_OWNER_RESEND_RECEIPT] } : {}),
    },
  };
  delete nextBag.Studio_Publish_Dispatch_At;
  return {
    key: "FB_STORY_OWNER_RESEND",
    body: {
      publish_status: "Ready to Publish",
      publish_asset_url: url,
      fb_publish_status: "Ready for Assets",
      auto_publish_enabled: true,
      publish_retry_eligible: true,
      publish_next_retry_at: null,
      error_messages: nextBag,
      updated_at: at,
    },
  };
}

function validState(state) {
  return state?.schema === 1 && Array.isArray(state.released) && state.released.length <= 1000
    && state.released.every((r) => RECORD.test(r?.id || "") && text(r.profile) && Number.isSafeInteger(r.at));
}

/** At most one row. Stories due now go before the backlog so they stay on time. */
export function selectFbStoryOwnerResend(rows, released, nowMs, {
  max = FB_STORY_OWNER_RESEND_MAX, cohort,
} = {}) {
  if (released.length >= max) return null;
  const paused = new Set();
  const openIds = new Map(rows.map((row) => [row.airtable_record_id, row]));
  for (const row of rows) {
    // Meta is limiting this Page: do not add to it.
    if (row.platform === "Facebook" && /RATE_LIMIT/.test(text(bagOf(row).Publish_Error_Stage))
        && Date.parse(text(row.publish_next_retry_at)) > nowMs) paused.add(row.content_profile_id);
  }
  // A released Story that is still open has not been confirmed yet. One that is
  // again a candidate was provably never sent, so it does not pause its Page.
  for (const r of released) {
    if (openIds.has(r.id) && nowMs - r.at < UNRESOLVED_PAUSE_MS
        && !fbStoryOwnerResendCandidate(openIds.get(r.id), nowMs, cohort)) paused.add(r.profile);
  }
  const last = new Map();
  for (const r of released) last.set(r.profile, Math.max(last.get(r.profile) || 0, r.at));
  const ranked = rows.filter((row) => fbStoryOwnerResendCandidate(row, nowMs, cohort)).map((row) => {
    const due = Date.parse(row.scheduled_post_date);
    return { row, due, onTime: nowMs - due <= ON_TIME_MS };
  }).sort((a, b) => Number(b.onTime) - Number(a.onTime) || a.due - b.due
    || a.row.airtable_record_id.localeCompare(b.row.airtable_record_id));
  for (const { row, onTime } of ranked) {
    const profile = text(row.content_profile_id);
    if (!profile || paused.has(profile)) continue;
    if (nowMs - (last.get(profile) || 0) < (onTime ? ON_TIME_GAP_MS : BACKLOG_GAP_MS)) continue;
    return row;
  }
  return null;
}

/**
 * Release at most one Story. `write(row, patch)` is the caller's existing
 * protected delta write. The pacing slot is claimed first, so a failed write
 * costs a slot, never a duplicate; the row receipt is the one-time guarantee.
 */
export async function releaseFbStoryOwnerResend(env, rows, { nowMs = Date.now(), write, ...limits } = {}) {
  const bucket = env?.STUDIO_MEDIA;
  if (!fbStoryOwnerResendEnabled(env) || !bucket?.get || !bucket?.put) return null;
  if (!rows.some((row) => fbStoryOwnerResendCandidate(row, nowMs, limits.cohort))) return null;
  const object = await bucket.get(FB_STORY_OWNER_RESEND_STATE);
  const state = object ? await object.json() : { schema: 1, released: [] };
  if (!validState(state) || (object && !object.etag)) throw new Error("fb_story_owner_resend_state_invalid");
  const row = selectFbStoryOwnerResend(rows, state.released, nowMs, limits);
  if (!row) return null;
  const next = { schema: 1, released: [...state.released,
    { id: row.airtable_record_id, profile: row.content_profile_id, at: nowMs }] };
  const claimed = await bucket.put(FB_STORY_OWNER_RESEND_STATE, JSON.stringify(next),
    { onlyIf: object ? { etagMatches: object.etag } : { etagDoesNotMatch: "*" } });
  if (!claimed) return null;
  await write(row, fbStoryOwnerResendPatch(row, nowMs));
  return { id: row.airtable_record_id, output_id: row.output_number ?? null, profile: row.content_profile_id };
}
