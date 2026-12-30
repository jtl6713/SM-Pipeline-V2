import {withOverdueExecutionFence,overdueFenceEnabled,overdueAgentExecutionEnabled,readLastOverdueCreateActor,INTERRUPTED_AFTER_MS} from './recovery-overdue-execution-fence.mjs';
import {readHistoricalPastDuePriority,orderHistoricalPastDueRows} from './recovery-past-due-handoff.mjs';
/**
 * The guarded minute scheduler returns before the legacy light/heavy
 * publishers. The past-due arm only rewrites notes, so approved tips with a
 * CDN package and no provider id stay Home Past Due.
 *
 * This finish admits two Instagram Story creates, one first-send Facebook
 * Story (dispatch count 0, no media id, no prior dispatch time), one TikTok
 * asset prep (TTD0), and one Ready-for-Delivery inbox send (TTD1) per minute.
 * Reels stay on fresh video. It does not stamp Published, does not email a
 * TikTok draft, and does not touch a safety hold, a rate-limit park, or a
 * row that already has a container, media id, or inbox draft. A counted
 * Facebook Story stays unpublished.
 */
import { readSupabaseShapedOutput, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";
import { isTikTokEmailedManualHandoff } from "./tiktok-emailed-handoff.mjs";
import { withSupabaseEgressLane } from "./supabase-egress-sample.mjs";
import { instagramStoryReplyAllowsContinuation } from "./instagram-story-reconcile-reply.mjs";

// #5098: these scans run every minute and error_messages is ~25 KB per row, so
// each reads only the receipt keys its decisions and writes use. Writes merge
// only the keys this finish changed, so a lean scan cannot erase stored
// receipts. A new bag key read below must be added to its scan's list
// (past-due-guarded-finish-receipt-keys-5098.test.mjs enforces this).
export const DEAD_STORY_RECEIPT_KEYS = Object.freeze([
  "IG_Story_Container_ID", "IG_Story_Post_ID", "Platform_Post_ID",
  "IG_Story_Response_JSON", "IG_Story_Error_Message", "IG_Story_Status",
  "IG_Story_Last_Attempt_At", "Publish_Attempt_Count", "Studio_Publish_Dispatch_Note",
]);
export const CLOCK_ALIGN_RECEIPT_KEYS = Object.freeze([
  "TikTok_Draft_Email_Sent_At", "TikTok_Draft_Status", "TikTok_Draft_Publish_ID", "TikTok_Draft_Delivered_At",
  "YouTube_Upload_Job_ID", "YouTube_Video_ID", "YouTube_Stage",
  "Platform_Post_ID", "Platform_Media_ID", "Publish_Error_Stage", "Publish_Error_Message",
  "IG_Story_Container_ID", "IG_Story_Post_ID", "IG_Story_Error_Message",
  "IG_Story_Response_JSON", "IG_Story_Status",
]);
export const GUARDED_CREATE_RECEIPT_KEYS = Object.freeze([
  ...DEAD_STORY_RECEIPT_KEYS,
  "Platform_Media_ID", "Publish_Error_Stage", "Publish_Asset_URL", "Studio_Preview_URL",
  "Selected_Clip_1_URL", "Clip_1_URL",
  "TikTok_Draft_Email_Sent_At", "TikTok_Draft_Publish_ID", "TikTok_Draft_Status",
  "Studio_Publish_Dispatch_Count", "Studio_Publish_Dispatch_At",
  "Publish_Started_At", "Publish_Locked_By", "Publish_Locked_At",
  "Last_Publish_Attempt_At", "TikTok_Draft_Delivered_At", "TikTok_Publish_ID", "Manual_Published_URL",
  "Final_File_ID",
  "Studio_Story_Video_Stage_v1",
]);

export function receiptKeySelect(keys) {
  return keys.map((key) => `${key}:error_messages->${key}`).join(",");
}

/** Rebuild row.error_messages from the selected keys. Null and absent read alike. */
export function foldReceiptKeys(rows, keys) {
  if (!Array.isArray(rows)) return rows;
  return rows.map((row) => {
    const out = { ...row }, bag = {};
    for (const key of keys) {
      // PostgREST returns every selected key; a missing one is not a receipt fact.
      if (!Object.hasOwn(out, key)) throw new Error("past_due_receipt_projection_incomplete");
      if (out[key] !== null) bag[key] = out[key];
      delete out[key];
    }
    out.error_messages = bag;
    return out;
  });
}

function leanBagDelta(before, after) {
  const prior = before && typeof before === "object" && !Array.isArray(before) ? before : {};
  const next = after && typeof after === "object" && !Array.isArray(after) ? after : {};
  const set = {};
  const remove = [];
  for (const key of Object.keys(next)) {
    if (!Object.prototype.hasOwnProperty.call(prior, key)
        || JSON.stringify(prior[key]) !== JSON.stringify(next[key])) {
      set[key] = next[key];
    }
  }
  for (const key of Object.keys(prior)) {
    if (!Object.prototype.hasOwnProperty.call(next, key)) remove.push(key);
  }
  return { set, remove };
}

async function writePastDueLeanPatch(env, recordId, beforeBag, body) {
  const columns = { ...(body || {}) };
  const nextBag = columns.error_messages;
  delete columns.error_messages;
  const delta = nextBag ? leanBagDelta(beforeBag, nextBag) : { set: {}, remove: [] };
  await supabaseRest(env, "rpc/studio_past_due_arm_write", {
    method: "POST",
    body: {
      p_record_id: recordId,
      p_columns: columns,
      p_error_set: delta.set,
      p_error_remove: delta.remove,
    },
  });
}

const CDN = /^https:\/\/media\.chicagoshining\.com\//i;
const CDN_STILL = /^https:\/\/media\.chicagoshining\.com\/.+\.(jpe?g|png|webp)(\?|$)/i;
const RATE_LIMIT = /FACEBOOK_STORY_RATE_LIMIT_368|FBS3_RATE_LIMIT|FB_GRAPH_RATE_LIMIT|FACEBOOK_STORY_REMOTE_VERIFICATION/i;

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? bag : {};
}

function approvedDue(row, nowMs) {
  if (!row || row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.auto_publish_enabled !== true) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  const pub = String(row.publish_status || "").trim();
  if (!/^(Ready to Publish|Ready to Schedule)$/i.test(pub)) return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  const retry = Date.parse(String(row.publish_next_retry_at || ""));
  if (Number.isFinite(retry) && retry > nowMs) return false;
  if (RATE_LIMIT.test(String(bagOf(row).Publish_Error_Stage || ""))) return false;
  return true;
}

function cdnOf(row, bag) {
  return [
    row.publish_asset_url,
    bag.Publish_Asset_URL,
    row.studio_preview_url,
    bag.Studio_Preview_URL,
  ].map((value) => String(value || "").trim()).find((value) => CDN.test(value)) || "";
}

/** Finished-video previews on the CDN often omit the .mp4 suffix. Stills do not count. */
function cdnVideo(url) {
  const value = String(url || "").trim();
  return CDN.test(value) && !CDN_STILL.test(value);
}

// A lost first TTD0 attempt can leave an otherwise approved output in
// Preparing Assets forever. TTD0 only prepares media; TTD1 is the separate
// provider-init operation. Re-arm only a provably old first TTD0 lock, never
// an ambiguous dispatch or a delivery, and keep its attempt/lock evidence.
const TTD0_STALE_MS = 60 * 60 * 1000;
const TIKTOK_RECEIPT_KEYS = ["TikTok_Draft_Publish_ID", "TikTok_Publish_ID", "TikTok_Draft_Email_Sent_At", "TikTok_Draft_Delivered_At",
  "Platform_Post_ID", "Platform_Media_ID", "Manual_Published_URL"];
const TTD0_CAS_KEYS = ["Publish_Locked_By", "Publish_Locked_At", "Publish_Started_At", "Last_Publish_Attempt_At", "Publish_Attempt_Count",
  "Publish_Error_Stage", "Studio_Publish_Dispatch_Count", "Studio_Publish_Dispatch_At", "TikTok_Draft_Status", ...TIKTOK_RECEIPT_KEYS,
  "Final_File_ID", "Publish_Asset_URL", "Studio_Preview_URL"];
const textValue = value => String(value ?? "").trim();
const hasTikTokReceipt = bag => TIKTOK_RECEIPT_KEYS.some(key => textValue(bag[key]));

/** TTD0 can stage an exact existing Drive final; TTD1 cannot send Drive. */
export function exactTikTokDriveFinal(row, bag = bagOf(row)) {
  if (row.render_status !== "Rendered") return false;
  const id = textValue(bag.Final_File_ID);
  if (!/^[A-Za-z0-9_-]{12,160}$/.test(id)) return false;
  try {
    const url = new URL(row.final_file_url);
    return url.protocol === "https:" && url.hostname === "drive.google.com" && !url.username && !url.password && !url.port
      && new RegExp("^/file/d/" + id + "(?:/view)?/?$").test(url.pathname);
  } catch { return false; }
}

/** Only the definite native video-asset preparation retry, never an inbox send.
 * The Runner owns its attempt counter and retry deadline; a guarded pass must
 * not promote or reset them. Require the exact rendered Drive source and no
 * saved provider/dispatch identity, not merely a Retry Pending label.
 */
export function dueTikTokVideoPrepRetry(row, nowMs = Date.now()) {
  if (!approvedDue(row, nowMs) || row.do_not_publish !== false || row.platform !== "TikTok"
      || row.publish_status !== "Ready to Publish" || row.tiktok_draft_status !== "Retry Pending"
      || row.publish_retry_eligible !== true) return false;
  const type = `${row.platform_output_type || ""} ${row.studio_output_type || ""}`;
  if (!/Video/i.test(type) || /Slideshow|Photo/i.test(type) || !exactTikTokDriveFinal(row)) return false;
  const b = bagOf(row);
  if (textValue(b.TikTok_Draft_Status) && textValue(b.TikTok_Draft_Status) !== "Retry Pending") return false;
  if (textValue(b.Publish_Error_Stage) !== "TTD0_VIDEO_ASSET" || hasTikTokReceipt(b)
      || [b.Publish_Locked_By, b.Publish_Locked_At, b.Publish_Started_At, b.Studio_Publish_Dispatch_At].some(textValue)
      || !["", "0"].includes(textValue(b.Studio_Publish_Dispatch_Count))
      || !/^[1-4]$/.test(textValue(b.Publish_Attempt_Count))) return false;
  const tried = Date.parse(textValue(b.Last_Publish_Attempt_At));
  const retry = Date.parse(textValue(row.publish_next_retry_at));
  return Number.isFinite(tried) && Number.isFinite(retry) && retry >= tried + 10*60*1000 && retry <= nowMs;
}

/** The existing shaped point-read is the pre-dispatch fence for the retry. */
export function tikTokVideoRetryStillCurrent(row, shaped, nowMs = Date.now()) {
  if (!dueTikTokVideoPrepRetry(row, nowMs) || shaped?.id !== row.airtable_record_id) return false;
  const f = shaped.fields || {}, b = bagOf(row);
  const at = v => Date.parse(textValue(v));
  return f.Platform === "TikTok" && f.Output_Status === "Approved for Publishing"
    && f.Review_Status === "Approved" && f.Publish_Status === row.publish_status
    && f.Auto_Publish_Enabled === true && f.Do_Not_Publish === false && !textValue(f.Test_Run_ID)
    && !textValue(f.Publish_Hold_Reason) && !textValue(f.Published_At) && !textValue(f.Platform_Post_URL)
    && f.TikTok_Draft_Status === "Retry Pending" && f.Publish_Error_Stage === b.Publish_Error_Stage
    && f.Publish_Retry_Eligible === true && f.Render_Status === "Rendered"
    && textValue(f.Publish_Attempt_Count) === textValue(b.Publish_Attempt_Count)
    && at(f.Last_Publish_Attempt_At) === at(b.Last_Publish_Attempt_At)
    && at(f.Publish_Next_Retry_At) === at(row.publish_next_retry_at)
    && at(f.Scheduled_Post_Date) === at(row.scheduled_post_date)
    && f.Final_File_URL === row.final_file_url && f.Final_File_ID === b.Final_File_ID
    && textValue(f.Publish_Asset_URL) === textValue(row.publish_asset_url)
    && textValue(f.Studio_Preview_URL) === textValue(row.studio_preview_url)
    && !hasTikTokReceipt(f)
    && ![f.Publish_Locked_By,f.Publish_Locked_At,f.Publish_Started_At,f.Studio_Publish_Dispatch_At].some(textValue)
    && ["","0"].includes(textValue(f.Studio_Publish_Dispatch_Count));
}

export function staleTikTokPrepCandidate(row, nowMs = Date.now()) {
  if (!approvedDue(row, nowMs) || row.do_not_publish !== false || row.platform !== "TikTok"
      || row.publish_status !== "Ready to Publish" || row.tiktok_draft_status !== "Preparing Assets"
      || !/^rec[A-Za-z0-9]{14}$/.test(row.airtable_record_id || "")) return false;
  const bag = bagOf(row);
  const text = value => String(value ?? "").trim();
  if (text(bag.TikTok_Draft_Status) && text(bag.TikTok_Draft_Status) !== "Preparing Assets") return false;
  if (text(bag.Publish_Locked_By) !== "TTD0" || text(bag.Publish_Error_Stage)
      || text(bag.Publish_Attempt_Count) !== "1"
      || (text(bag.Studio_Publish_Dispatch_Count) && text(bag.Studio_Publish_Dispatch_Count) !== "0")
      || [bag.Studio_Publish_Dispatch_At, bag.TikTok_Draft_Publish_ID, bag.TikTok_Publish_ID,
          bag.TikTok_Draft_Email_Sent_At, bag.TikTok_Draft_Delivered_At, bag.Platform_Post_ID,
          bag.Platform_Media_ID, bag.Manual_Published_URL].some(value => text(value))) return false;
  const stamps = [row.updated_at, bag.Publish_Started_At, bag.Publish_Locked_At, bag.Last_Publish_Attempt_At]
    .map(value => Date.parse(text(value)));
  if (stamps.some(at => !Number.isFinite(at) || at > nowMs - TTD0_STALE_MS)) return false;
  // Native Runner lock writes may leave the generic row clock earlier than
  // the actual attempt (#10835). The write below compares each authoritative
  // lock/receipt field, so do not invent a relationship between the clocks.
  if (stamps[1] !== stamps[2] || stamps[1] !== stamps[3]) return false;
  const type = `${row.platform_output_type || ""} ${row.studio_output_type || ""}`;
  const cdn = cdnOf(row, bag);
  const photo = /Slideshow|Photo/i.test(type);
  return photo ? CDN_STILL.test(cdn) || row.image_output_selected === true : /Video/i.test(type) && (cdnVideo(cdn) || exactTikTokDriveFinal(row, bag));
}

function exactFilter(name, value) {
  return "&" + name + (value === null || value === undefined ? "=is.null" : "=eq." + encodeURIComponent(String(value)));
}

export async function rearmStaleTikTokPrep(env, row, nowMs, rest = supabaseRest) {
  if (!staleTikTokPrepCandidate(row, nowMs)) return false;
  // Revision AND exact lock/receipt CAS: Runner bag mutations do not always
  // advance updated_at. A concurrent completion, claim, receipt or hold wins.
  // Only the typed status and revision change; do not erase the bag,
  // recreate a provider object, change schedule, or reset the attempt count.
  const query = "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
    + "&updated_at=eq." + encodeURIComponent(row.updated_at)
    + "&tiktok_draft_status=eq.Preparing%20Assets&platform=eq.TikTok"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&publish_status=eq.Ready%20to%20Publish&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&test_run_id=is.null&published_at=is.null&platform_post_url=is.null"
    + "&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)"
    + ["scheduled_post_date", "publish_next_retry_at", "platform_output_type", "studio_output_type", "render_status", "final_file_url",
        "publish_asset_url", "studio_preview_url", "image_output_selected"].map(key => exactFilter(key, row[key])).join("")
    + TTD0_CAS_KEYS.map(key => exactFilter("error_messages->>" + key, bagOf(row)[key])).join("")
    + "&select=airtable_record_id,tiktok_draft_status,updated_at";
  const at = new Date(nowMs).toISOString();
  const changed = await rest(env, query, { method: "PATCH", headers: { Prefer: "return=representation" },
    body: { tiktok_draft_status: "Ready for Assets", updated_at: at } });
  return Array.isArray(changed) && changed.length === 1 && changed[0].airtable_record_id === row.airtable_record_id
    && changed[0].tiktok_draft_status === "Ready for Assets" && Date.parse(changed[0].updated_at) === nowMs;
}

/** Saved container whose upload already failed. Polling it again cannot publish. */
export function igStoryContainerIsDead(row) {
  const bag = bagOf(row);
  if (!String(bag.IG_Story_Container_ID || "").trim()) return false;
  if (String(bag.IG_Story_Post_ID || bag.Platform_Post_ID || "").trim()) return false;
  const reply = `${bag.IG_Story_Response_JSON || ""} ${bag.IG_Story_Error_Message || ""}`;
  if (instagramStoryReplyAllowsContinuation(reply)) return false;
  // Live Graph wording is "Status HTTP ERROR" and "processing failed or expired",
  // not "HTTP status: ERROR". A PUBLISHED-but-unconfirmed reply must stay in poll.
  return /upload has failed|error code 22070|HTTP status:\s*ERROR|Status HTTP ERROR|processing failed or expired/i.test(reply);
}

/**
 * @returns {"ig_story_create"|"ig_reel_create"|"tiktok_ttd0"|"tiktok_ttd1"|"fb_story_create"|null}
 */
export function pastDueGuardedCreateLane(row, nowMs = Date.now()) {
  if (!approvedDue(row, nowMs)) return null;
  const bag = bagOf(row);
  const type = `${row.platform_output_type || ""} ${row.studio_output_type || ""}`;
  const cdn = cdnOf(row, bag);
  if (row.platform === "Instagram" && /Story/i.test(type)) {
    if (String(bag.IG_Story_Container_ID || "").trim()) return null;
    if (String(bag.IG_Story_Post_ID || bag.Platform_Post_ID || "").trim()) return null;
    // JPG/PNG-only packages need a Remotion teaser; creating another container
    // just ERROR-loops (9889/9639). The arm rebooks those +24h.
    if (cdn && CDN_STILL.test(cdn)) {
      const urls = [
        row.publish_asset_url, bag.Publish_Asset_URL,
        row.studio_preview_url, bag.Studio_Preview_URL,
        bag.Selected_Clip_1_URL, bag.Clip_1_URL,
      ].map((value) => String(value || "").trim()).filter(Boolean);
      const hasVideo = urls.some((url) => CDN.test(url) && !CDN_STILL.test(url));
      if (!hasVideo) return null;
    }
    return cdn ? "ig_story_create" : null;
  }
  if (row.platform === "Instagram" && /Reel/i.test(type)) {
    if (String(bag.Platform_Media_ID || row.platform_media_id || "").trim()) return null;
    if (String(bag.Platform_Post_ID || "").trim()) return null;
    return cdnVideo(cdn) ? "ig_reel_create" : null;
  }
  if (row.platform === "TikTok") {
    if (hasTikTokReceipt(bag)) return null;
    if (String(bag.TikTok_Draft_Publish_ID || row.tiktok_draft_publish_id || "").trim()) return null;
    const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
    if (draft === "Retry Pending") return dueTikTokVideoPrepRetry(row, nowMs) ? "tiktok_ttd0" : null;
    if (draft && !/^(Waiting for Schedule|Ready for Assets|Ready for Delivery)$/i.test(draft)) return null;
    const delivery = /^Ready for Delivery$/i.test(draft);
    const slideshow = /Slideshow|Photo/i.test(type);
    const video = /Video/i.test(type) && !slideshow;
    if (slideshow) {
      const still = CDN_STILL.test(cdn) || row.image_output_selected === true;
      if (!still) return null;
      return delivery ? "tiktok_ttd1" : "tiktok_ttd0";
    }
    if (video && cdnVideo(cdn)) return delivery ? "tiktok_ttd1" : "tiktok_ttd0";
    // Only original-media prep; native TTD0 checks source and stages the
    // exact Drive final to R2. Delivery still requires a valid CDN video.
    if (video && !delivery && exactTikTokDriveFinal(row, bag)) return "tiktok_ttd0";
  }
  if (row.platform === "Facebook" && /Story/i.test(type)) {
    // A counted dispatch with no media id is an ambiguous prior create. Do not replay it.
    const count = Number(bag.Studio_Publish_Dispatch_Count || 0);
    if (!Number.isFinite(count) || count !== 0) return null;
    if (String(bag.Platform_Media_ID || "").trim()) return null;
    if (String(bag.Platform_Post_ID || "").trim()) return null;
    if (String(bag.Studio_Publish_Dispatch_At || "").trim()) return null;
    return cdn ? "fb_story_create" : null;
  }
  return null;
}

export const STORY_VIDEO_STAGE_RECEIPT = "Studio_Story_Video_Stage_v1";
const STORY_STAGE_RETRY_MS = 30 * 60 * 1000;
const STORY_MAX_FRAMES = 1800; // Instagram Stories stop at 60 seconds (30 fps).

/**
 * An approved Instagram Story whose finished video is on Drive while a photo is
 * attached as its publish asset (9639, 9889). Instagram rejects that photo as a
 * video on every attempt. AP0 only copies the finished file to public storage;
 * the ordinary create lane sends it afterwards. Longer renders are left alone.
 */
export function pastDueStoryVideoStageCandidate(row, nowMs = Date.now()) {
  if (!approvedDue(row, nowMs)) return false;
  const type = `${row.platform_output_type || ""}`;
  const isStory = /Story/i.test(type);
  const isReel = /Reel/i.test(type);
  if (row.platform !== "Instagram" || (!isStory && !isReel)) return false;
  const bag = bagOf(row);
  if (["IG_Story_Container_ID", "IG_Story_Post_ID", "Platform_Post_ID", "Platform_Media_ID"]
    .some((key) => String(bag[key] || "").trim())) return false;
  const pubUrl = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
  if (isStory) {
    if (!CDN_STILL.test(pubUrl)) return false;
    const frames = Number(row.render_total_frames);
    if (!(frames > 0 && frames <= STORY_MAX_FRAMES)) return false;
  } else if (cdnVideo(pubUrl)) {
    return false;
  }
  if (cdnVideo(row.studio_preview_url || bag.Studio_Preview_URL)) return false;
  if (!/^https:\/\/drive\.google\.com\//i.test(String(row.final_file_url || "").trim())) return false;
  const last = Date.parse(String(bag[STORY_VIDEO_STAGE_RECEIPT]?.at || ""));
  return !(Number.isFinite(last) && nowMs - last < STORY_STAGE_RETRY_MS);
}

async function stagePastDueStoryVideo(env, row, pulse, nowMs) {
  const isReel = /Reel/i.test(String(row.platform_output_type || ""));
  const base = { lane: "ig_story_stage", id: row.airtable_record_id, output_number: row.output_number ?? null };
  try {
    // The receipt is written first, so a slow or failed copy cannot loop.
    await supabaseRest(env, "rpc/studio_past_due_arm_write", { method: "POST", body: {
      p_record_id: row.airtable_record_id,
      p_columns: { updated_at: new Date(nowMs).toISOString() },
      p_error_set: { [STORY_VIDEO_STAGE_RECEIPT]: { at: new Date(nowMs).toISOString(), replaced: row.publish_asset_url || null } },
      p_error_remove: [],
    } });
    const shaped = await readSupabaseShapedOutput(env, row.airtable_record_id);
    if (!shaped || shapedBlocked(shaped, isReel ? "ig_reel_create" : "ig_story_create")) return { ...base, skipped: "reread" };
    const result = await pulse(env, shaped);
    return { ...base, ok: result?.ok !== false, skipped: result?.skipped || null,
      message: result?.message ? String(result.message).slice(0, 120) : null };
  } catch (error) {
    return { ...base, ok: false, error: String(error?.message || error).slice(0, 160) };
  }
}

function shapedBlocked(record, lane) {
  const fields = record?.fields || {};
  if (fields.Do_Not_Publish === true || fields.Published_At || fields.Platform_Post_URL) return true;
  if (String(fields.Publish_Hold_Reason || "").trim()) return true;
  if (RATE_LIMIT.test(String(fields.Publish_Error_Stage || ""))) return true;
  if (String(fields.Review_Status || "") !== "Approved") return true;
  if (fields.Auto_Publish_Enabled !== true) return true;
  if (lane === "ig_story_create") {
    return Boolean(String(fields.IG_Story_Container_ID || "").trim()
      || String(fields.IG_Story_Post_ID || fields.Platform_Post_ID || "").trim());
  }
  if (lane === "ig_reel_create") {
    return Boolean(String(fields.Platform_Media_ID || "").trim()
      || String(fields.Platform_Post_ID || "").trim());
  }
  if (lane === "tiktok_ttd0" || lane === "tiktok_ttd1") {
    return hasTikTokReceipt(fields);
  }
  if (lane === "fb_story_create") {
    const count = Number(fields.Studio_Publish_Dispatch_Count || 0);
    return !Number.isFinite(count) || count !== 0
      || Boolean(String(fields.Platform_Media_ID || "").trim())
      || Boolean(String(fields.Platform_Post_ID || "").trim())
      || Boolean(String(fields.Studio_Publish_Dispatch_At || "").trim());
  }
  return true;
}

async function clearDeadInstagramStoryContainer(env, row) {
  const bag = bagOf(row);
  const nextBag = { ...bag };
  delete nextBag.IG_Story_Container_ID;
  delete nextBag.IG_Story_Last_Attempt_At;
  nextBag.IG_Story_Status = "Ready";
  nextBag.IG_Story_Error_Message = "";
  nextBag.IG_Story_Response_JSON = "";
  nextBag.Publish_Attempt_Count = 0;
  nextBag.Studio_Publish_Dispatch_Note = "past-due-arm: dead IG Story container cleared for a new create";
  await writePastDueLeanPatch(env, row.airtable_record_id, bag, {
    publish_status: "Ready to Publish",
    error_messages: nextBag,
    updated_at: new Date().toISOString(),
  });
}

/**
 * AP1-IGS create only admits blank or Ready IG_Story_Status. A prior HTTP 500
 * leaves Failed on the bag, so the minute create pulse keeps skipping while the
 * arm rewrites the same CDN note (11214).
 */
function igReelCdnVideoUrl(value) {
  const url = String(value || "").trim();
  return cdnVideo(url) ? url : "";
}

/** Drop a stale Publish_Started_At so AP1-IG prelock verify can admit the Reel.
 * Also copy an existing CDN preview onto Publish_Asset_URL. AP1-IG skips a
 * blank asset even when the guarded lane already saw the preview (12873). */
async function preparePastDueInstagramReelCreate(env, row) {
  const bag = bagOf(row);
  if (String(bag.Platform_Media_ID || bag.Platform_Post_ID || "").trim()) return false;
  const asset = igReelCdnVideoUrl(row.publish_asset_url || bag.Publish_Asset_URL);
  const preview = igReelCdnVideoUrl(row.studio_preview_url || bag.Studio_Preview_URL);
  const needsAsset = !asset && Boolean(preview);
  const started = String(bag.Publish_Started_At || "").trim();
  const lockedBy = String(bag.Publish_Locked_By || "").trim();
  const lockedAt = String(bag.Publish_Locked_At || "").trim();
  const nowMs = Date.now();
  const stamp = Math.max(
    Date.parse(started) || 0,
    Date.parse(lockedAt) || 0,
  );
  const staleLock = Boolean(started || lockedBy || lockedAt)
    && !(stamp && stamp <= nowMs && stamp > nowMs - 10 * 60 * 1000);
  if (!needsAsset && !staleLock) return false;
  const nextBag = {
    ...bag,
    ...(needsAsset ? {
      Publish_Asset_URL: preview,
      Studio_Preview_URL: bag.Studio_Preview_URL || preview,
    } : {}),
    ...(staleLock ? {
      Publish_Locked_By: "",
      Publish_Locked_At: null,
      Publish_Started_At: null,
    } : {}),
    Studio_Publish_Dispatch_Note: needsAsset
      ? "past-due-create:ig_reel_create:CDN preview copied to Publish_Asset_URL"
      : "past-due-create:ig_reel_create:cleared stale start/lock",
  };
  await writePastDueLeanPatch(env, row.airtable_record_id, bag, {
    ...(needsAsset ? { publish_asset_url: preview } : {}),
    publish_status: "Ready to Publish",
    error_messages: nextBag,
    updated_at: new Date().toISOString(),
  });
  return true;
}

async function preparePastDueInstagramStoryCreate(env, row) {
  const bag = bagOf(row);
  if (String(bag.IG_Story_Container_ID || "").trim()) return false;
  if (String(bag.IG_Story_Post_ID || bag.Platform_Post_ID || "").trim()) return false;
  const status = String(bag.IG_Story_Status || "").trim();
  const err = String(bag.IG_Story_Error_Message || bag.IG_Story_Response_JSON || "");
  const needsReset = /^Failed$/i.test(status)
    || /container create failed|HTTP status:\s*500|unexpected error has occurred/i.test(err)
    || (/^Publishing$/i.test(status) && !String(bag.IG_Story_Container_ID || "").trim());
  if (!needsReset && (!status || /^Ready$/i.test(status))) return false;
  const nextBag = { ...bag };
  nextBag.IG_Story_Status = "Ready";
  nextBag.IG_Story_Error_Message = "";
  nextBag.IG_Story_Response_JSON = "";
  nextBag.Publish_Attempt_Count = 0;
  nextBag.Studio_Publish_Dispatch_Note = "past-due-arm: IG Story Failed/empty create reset → Ready for AP1-IGS";
  await writePastDueLeanPatch(env, row.airtable_record_id, bag, {
    publish_status: "Ready to Publish",
    publish_next_retry_at: null,
    error_messages: nextBag,
    updated_at: new Date().toISOString(),
  });
  return true;
}

async function prepareTikTokCreate(env, row, shaped) {
  const fields = shaped.fields || (shaped.fields = {});
  const type = `${row.platform_output_type || ""} ${fields.Platform_Output_Type || ""}`;
  const body = {};
  if (/Slideshow|Photo/i.test(type) && !String(fields.TikTok_Draft_Type || row.tiktok_draft_type || "").trim()) {
    const count = Number(row.image_count || 0);
    const draftType = count === 1 ? "Single Photo" : "Photo Carousel";
    body.tiktok_draft_type = draftType;
    fields.TikTok_Draft_Type = draftType;
  }
  const draft = String(fields.TikTok_Draft_Status || row.tiktok_draft_status || "").trim();
  if (/^Waiting for Schedule$/i.test(draft)) {
    body.tiktok_draft_status = "Ready for Assets";
    fields.TikTok_Draft_Status = "Ready for Assets";
  }
  if (Object.keys(body).length) {
    await supabaseRest(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id),
      { method: "PATCH", body });
  }
  const prep = await import("./worker-functions-01.mjs");
  return await prep.studioPromoteDuePublishStatus(env, shaped);
}

async function loadPulses(options) {
  if (options.pulses) return options.pulses;
  const mod = await import("./worker-functions-03.mjs");
  return {
    ig_story_create: mod.studioPulseAp1Igs,
    ig_reel_create: mod.studioPulseAp1IgReel,
    tiktok_ttd0: mod.studioPulseTtd0,
    tiktok_ttd1: mod.studioPulseTtd1,
    ig_story_stage: mod.studioPulseAp0PublicAsset,
    fb_story_create: (env, record) => mod.studioPublishFacebookPageStory(env, record, { requireVerifiedOwner: true }),
  };
}

/** Drop a Story container whose upload already failed so a new create can run. */
export async function studioClearDeadInstagramStoryContainers(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { cleared: [], skipped: "supabase_unavailable" };
  }
  const limit = Math.max(1, Math.min(4, Number(options.limit || 2)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const rows = foldReceiptKeys(await supabaseRest(withSupabaseEgressLane(env, "past_due_dead_story"),
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&platform=eq.Instagram&platform_output_type=eq.Instagram%20Story"
    + "&publish_status=in.(Publishing," + quotedFilterValue("Ready to Publish") + ")"
    + "&scheduled_post_date=lte." + due
    + "&select=airtable_record_id,output_number,publish_status," + receiptKeySelect(DEAD_STORY_RECEIPT_KEYS)
    + "&order=scheduled_post_date.asc&limit=24"), DEAD_STORY_RECEIPT_KEYS);
  if (!Array.isArray(rows)) throw new Error("dead_ig_story_container_inventory_unavailable");
  const cleared = [];
  for (const row of rows) {
    if (cleared.length >= limit) break;
    if (!igStoryContainerIsDead(row)) continue;
    await clearDeadInstagramStoryContainer(env, row);
    cleared.push({ id: row.airtable_record_id, output_number: row.output_number ?? null });
  }
  return { cleared };
}

/** PostgREST splits unquoted spaces inside or=() / in.(). Quote the value. */
function quotedFilterValue(value) {
  return encodeURIComponent(`"${String(value)}"`);
}

/**
 * A missing or stale Studio_Scheduled_At keeps fresh video from listing the tip.
 * A YouTube job left on YT0/YT1 never reaches the upload poll. A TikTok
 * slideshow left on Waiting for Schedule never reaches TTD0. A due Ready to
 * Schedule row never enters the publishers that require Ready to Publish.
 * Does not move the due time, does not stamp Published, and skips holds.
 */
export function pastDueClockAlignPatch(row, nowMs = Date.now()) {
  if (!row || row.do_not_publish === true || row.published_at || row.platform_post_url) return null;
  if (String(row.publish_hold_reason || "").trim()) return null;
  if (row.auto_publish_enabled !== true) return null;
  if (String(row.review_status || "").trim() !== "Approved") return null;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return null;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return null;
  const bag = bagOf(row);
  const emailed = String(bag.TikTok_Draft_Email_Sent_At || "").trim();
  const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
  if (row.platform === "TikTok" && emailed && /Draft Delivered|Manual Completion/i.test(draft)) return null;
  if (isTikTokEmailedManualHandoff(row)) return null;
  const body = {};
  const nextBag = { ...bag };
  let bagDirty = false;
  const clock = Date.parse(String(row.studio_scheduled_at || ""));
  if (!row.studio_scheduled_at || clock !== due) body.studio_scheduled_at = row.scheduled_post_date;
  if (String(row.publish_status || "").trim() === "Ready to Schedule") {
    body.publish_status = "Ready to Publish";
  }
  if (row.platform === "TikTok") {
    const publishId = String(bag.TikTok_Draft_Publish_ID || row.tiktok_draft_publish_id || "").trim();
    if (!emailed && !publishId && /^Waiting for Schedule$/i.test(draft)) {
      body.tiktok_draft_status = "Ready for Assets";
      nextBag.TikTok_Draft_Status = "Ready for Assets";
      bagDirty = true;
    }
  }
  if (row.platform === "YouTube") {
    const job = String(bag.YouTube_Upload_Job_ID || row.youtube_upload_job_id || "").trim();
    const video = String(bag.YouTube_Video_ID || row.youtube_video_id || "").trim();
    const stage = String(row.youtube_stage || bag.YouTube_Stage || "").trim();
    if (job && !video && (stage === "" || stage === "YT0" || stage === "YT1")) {
      body.youtube_stage = "YT2";
      nextBag.YouTube_Stage = "YT2";
      bagDirty = true;
    }
  }
  const remote = [
    bag.Platform_Post_ID, bag.Platform_Media_ID, bag.TikTok_Draft_Publish_ID,
    bag.YouTube_Video_ID, bag.IG_Story_Container_ID, bag.IG_Story_Post_ID,
  ].some((value) => String(value || "").trim());
  const skipStage = String(bag.Publish_Error_Stage || "").trim();
  const skipMessage = String(bag.Publish_Error_Message || "");
  if (!remote && skipStage === "RESCUE_SKIP" && /fresh_tiktok_video_arm_changed|container_in_progress/i.test(skipMessage)) {
    // Publish_Error_* live in error_messages. Those names are not columns.
    nextBag.Publish_Error_Stage = "";
    nextBag.Publish_Error_Message = "";
    bagDirty = true;
  }
  if (row.platform === "Instagram" && /Story/i.test(String(row.platform_output_type || ""))) {
    const container = String(bag.IG_Story_Container_ID || "").trim();
    const post = String(bag.IG_Story_Post_ID || bag.Platform_Post_ID || "").trim();
    const igErr = String(bag.IG_Story_Error_Message || "");
    if (!container && !post && /container processing failed or expired|Status HTTP ERROR/i.test(igErr)) {
      nextBag.IG_Story_Error_Message = "";
      nextBag.IG_Story_Response_JSON = "";
      nextBag.IG_Story_Status = "Ready";
      bagDirty = true;
    }
  }
  if (bagDirty) body.error_messages = nextBag;
  if (!Object.keys(body).length) return null;
  body.updated_at = new Date(nowMs).toISOString();
  return body;
}

export async function studioAlignPastDueClocks(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { patched: [], skipped: "supabase_unavailable" };
  }
  const limit = Math.max(1, Math.min(16, Number(options.limit || 16)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const rows = foldReceiptKeys(await supabaseRest(withSupabaseEgressLane(env, "past_due_clock_align"),
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&or=(publish_status.eq." + quotedFilterValue("Ready to Publish")
    + ",publish_status.eq." + quotedFilterValue("Ready to Schedule") + ")"
    + "&select=airtable_record_id,output_number,platform,platform_output_type,publish_status,review_status,output_status,"
    + "do_not_publish,published_at,platform_post_url,publish_hold_reason,auto_publish_enabled,"
    + "scheduled_post_date,studio_scheduled_at,tiktok_draft_status,youtube_stage," + receiptKeySelect(CLOCK_ALIGN_RECEIPT_KEYS)
    + "&order=publish_status.desc,studio_scheduled_at.asc.nullsfirst,scheduled_post_date.asc&limit=40"), CLOCK_ALIGN_RECEIPT_KEYS);
  if (!Array.isArray(rows)) throw new Error("past_due_clock_align_inventory_unavailable");
  const patched = [];
  const failed = [];
  for (const row of rows) {
    if (patched.length >= limit) break;
    const body = pastDueClockAlignPatch(row, nowMs);
    if (!body) continue;
    try {
      await writePastDueLeanPatch(env, row.airtable_record_id, bagOf(row), body);
      patched.push({ id: row.airtable_record_id, output_number: row.output_number ?? null });
    } catch (error) {
      failed.push({
        id: row.airtable_record_id,
        output_number: row.output_number ?? null,
        error: String(error?.message || error).slice(0, 160),
      });
    }
  }
  return { patched, failed };
}

/** One executor, two disjoint cohorts. The Past Due agent hands over its exact
 * sealed membership through its settled ownership receipt. Its turn runs that
 * cohort (16 at a time, rotating, so blocked rows cannot hide later ones); the
 * other turn runs every other due row. Turns follow who ran last: with clock
 * parity, runs longer than a minute would always block the same cohort. Without a fresh agent receipt nothing is
 * excluded, so a stopped agent never stops publishing. */
export function overdueCreateTurn(handoff, nowMs, lastActor = null) {
  const ids = [...(handoff?.rows ?? [])].sort((a, b) => a.dueAt - b.dueAt || a.id.localeCompare(b.id)).map((row) => row.id);
  if (!ids.length) return { actor: "legacy" };
  const minute = Math.floor(nowMs / 60000);
  if (lastActor ? lastActor === "agent" : minute % 2 === 0) return { actor: "legacy", excludeRecordIds: ids };
  const page = Math.floor(minute / 2) % Math.ceil(ids.length / 16);
  return { actor: "agent", exactRecordIds: ids.slice(page * 16, page * 16 + 16) };
}

function assertExactScope(ids) {
  if (ids !== undefined && (!Array.isArray(ids) || ids.length > 16 ||
      new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== "string" || !/^rec[A-Za-z0-9]{14}$/.test(id)))) {
    throw new Error("past_due_exact_scope_invalid");
  }
}

export async function studioFinishPastDueGuardedCreates(env, options = {}) {
  // Invalid, empty or unconfigured calls do no work, so they take no claim.
  assertExactScope(options.exactRecordIds);
  const idle = options.exactRecordIds?.length === 0
    || studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env);
  if (idle || !overdueFenceEnabled(env)) return finishPastDueGuardedCreates(env, options);
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const turn = overdueAgentExecutionEnabled(env) && options.exactRecordIds === undefined
    ? overdueCreateTurn(await readHistoricalPastDuePriority(env.STUDIO_MEDIA, nowMs), nowMs,
      await readLastOverdueCreateActor(env.STUDIO_MEDIA))
    : { actor: "legacy" };
  const { actor, ...scope } = turn;
  const result = await withOverdueExecutionFence(env.STUDIO_MEDIA, actor,
    ({ journal, held }) => finishPastDueGuardedCreates(env, { ...options, ...scope, journal, held }),
    { scope: "create", interruptedAfterMs: INTERRUPTED_AFTER_MS, journaled: true });
  if (result.result?.status === "failed_before_execution") throw new Error("past_due_guarded_create_failed_before_execution");
  return result.status === "returned" ? { ...result.result, actor } : { pulsed: [], skipped: result.status, actor };
}

async function finishPastDueGuardedCreates(env, options = {}) {
  // Exact-cohort mode is a prerequisite for a fenced agent caller. It must
  // never widen into the legacy maintenance scans or touch unrelated outputs.
  const scoped = options.exactRecordIds !== undefined;
  const ids = options.exactRecordIds;
  assertExactScope(ids);
  if (scoped && !ids.length) return { pulsed: [], clearedDead: [], alignedClocks: [] };
  // Held: an interrupted create whose provider outcome is still unknown.
  const excluded = new Set([...(options.excludeRecordIds ?? []), ...(options.held ?? [])]);
  // Excluded rows are filtered in the query: they are the oldest, so dropping
  // them after the row limit would hide every ordinary due output behind them.
  const exactFilter = scoped ? "&airtable_record_id=in.(" + ids.join(",") + ")"
    : excluded.size ? "&airtable_record_id=not.in.(" + [...excluded].join(",") + ")" : "";
  const exactIds = scoped ? new Set(ids) : null;

  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { pulsed: [], skipped: "supabase_unavailable" };
  }
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  // Always-on: clear dead Story containers and align clocks before create
  // picks. The WINDOWS_OUTAGE-only waitUntil races the arm/create paths and
  // can leave a dead tip poll-armed while create never sees a blank container.
  let clearedDead = [];
  let alignedClocks = [];
  if (!scoped) try {
    const cleared = await studioClearDeadInstagramStoryContainers(env, { limit: 2, nowMs });
    clearedDead = Array.isArray(cleared?.cleared) ? cleared.cleared : [];
  } catch (error) {
    console.warn("past-due create finish dead Story clear failed", String(error?.message || error));
  }
  if (!scoped) try {
    const aligned = await studioAlignPastDueClocks(env, { limit: 8, nowMs });
    alignedClocks = Array.isArray(aligned?.patched) ? aligned.patched : [];
  } catch (error) {
    console.warn("past-due create finish clock align failed", String(error?.message || error));
  }
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "studio_output_type", "review_status", "output_status", "publish_status",
    "do_not_publish", "test_run_id", "published_at", "platform_post_url",
    "publish_hold_reason", "auto_publish_enabled", "scheduled_post_date",
    "publish_next_retry_at", "publish_retry_eligible", "publish_asset_url", "studio_preview_url",
    "tiktok_draft_status", "tiktok_draft_type",
    "image_output_selected", "image_count", "final_file_url", "render_status", "render_total_frames", "updated_at",
    receiptKeySelect(GUARDED_CREATE_RECEIPT_KEYS),
  ].join(",");
  const createEnv = withSupabaseEgressLane(env, "past_due_guarded_create");
  const readCreateRows = async (path) => foldReceiptKeys(await supabaseRest(createEnv, path), GUARDED_CREATE_RECEIPT_KEYS);
  const tiktokRows = await readCreateRows(
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)"
    + "&scheduled_post_date=lte." + due
    + "&publish_status=eq." + encodeURIComponent("Ready to Publish")
    + "&platform=eq.TikTok"
    + exactFilter + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=8");
  const facebookStoryRows = await readCreateRows(
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)"
    + "&scheduled_post_date=lte." + due
    + "&publish_status=in.(" + quotedFilterValue("Ready to Publish") + ","
    + quotedFilterValue("Ready to Schedule") + ")"
    + "&platform=eq.Facebook&platform_output_type=eq.Facebook%20Story"
    + exactFilter + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=8");
  const rows = await readCreateRows(
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)"
    + "&scheduled_post_date=lte." + due
    + "&publish_status=in.(" + quotedFilterValue("Ready to Publish") + ","
    + quotedFilterValue("Ready to Schedule") + ",Publishing)"
    + "&platform=in.(Instagram,TikTok)"
    + exactFilter + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=48");
  if (!Array.isArray(rows) || !Array.isArray(tiktokRows) || !Array.isArray(facebookStoryRows)) {
    throw new Error("past_due_guarded_create_inventory_unavailable");
  }
  // Two IG Story creates, one first-send Facebook Story, one TTD0 prep, and
  // one TTD1 send per minute. A counted Facebook Story stays out of this lane.
  const caps = { ig_story_create: 2, ig_reel_create: 1, tiktok_ttd0: 1, tiktok_ttd1: 1, fb_story_create: 1, tiktok_ttd0_rearm: 1 };
  const counts = { ig_story_create: 0, ig_reel_create: 0, tiktok_ttd0: 0, tiktok_ttd1: 0, fb_story_create: 0, tiktok_ttd0_rearm: 0 };
  const picked = [];
  const seen = new Set();
  let stageRow = null;
  const historical=await readHistoricalPastDuePriority(env.STUDIO_MEDIA,nowMs);
  for (const row of orderHistoricalPastDueRows([...tiktokRows, ...facebookStoryRows, ...rows],historical)) {
    if (!row?.airtable_record_id || seen.has(row.airtable_record_id) ||
        (exactIds && !exactIds.has(row.airtable_record_id)) || excluded.has(row.airtable_record_id)) continue;
    const lane = pastDueGuardedCreateLane(row, nowMs) || (staleTikTokPrepCandidate(row, nowMs) ? "tiktok_ttd0_rearm" : null);
    if (!lane && !stageRow && pastDueStoryVideoStageCandidate(row, nowMs)) stageRow = row;
    if (!Object.hasOwn(caps, lane || "")) continue;
    if (counts[lane] >= caps[lane]) continue;
    seen.add(row.airtable_record_id);
    counts[lane] += 1;
    picked.push({ lane, row });
  }
  const pulses = await loadPulses(options);
  const pulsed = [];
  // Only uncertain native/provider calls go in the interruption journal. A
  // metadata-only revision CAS cannot have sent a draft; journaling it would
  // create a false provider-reconciliation hold after a dead invocation.
  const providerPicks = picked.filter(item => item.lane !== "tiktok_ttd0_rearm");
  if (options.journal && providerPicks.length && !await options.journal(providerPicks.map((item) => item.row.airtable_record_id))) {
    return { pulsed, clearedDead, alignedClocks, skipped: "create_journal_unconfirmed" };
  }
  // Reel first: Story Graph creates can burn the waitUntil budget and leave
  // past-due Reels (11095) never pulsed even when they were in the pick list.
  const laneRank = { ig_reel_create: 0, tiktok_ttd0: 1, tiktok_ttd1: 2, ig_story_create: 3, fb_story_create: 4, tiktok_ttd0_rearm: 5 };
  picked.sort((a, b) => (laneRank[a.lane] ?? 9) - (laneRank[b.lane] ?? 9));
  for (const item of picked) {
    const { lane, row } = item;
    try {
      if (lane === "tiktok_ttd0_rearm") {
        const rearmed = await rearmStaleTikTokPrep(createEnv, row, nowMs);
        pulsed.push({ lane, id: row.airtable_record_id, output_number: row.output_number ?? null,
          ok: rearmed, skipped: rearmed ? null : "revision_changed_or_unconfirmed" });
        // The next normal scheduler turn claims the ready status; no provider
        // pulse is made during the re-arm turn.
        continue;
      }
      // Fresh-video fences block first-send collisions on the ordinary lane.
      // Past-due tips already missed their slot; skipping them forever keeps
      // Home Past Due stuck after a prior failed create claim.
      let shaped = await readSupabaseShapedOutput(env, row.airtable_record_id);
      if (row.clearDeadContainer) await clearDeadInstagramStoryContainer(env, row);
      if (lane === "ig_story_create") await preparePastDueInstagramStoryCreate(env, row);
      if (lane === "ig_reel_create") await preparePastDueInstagramReelCreate(env, row);
      if (row.clearDeadContainer || lane === "ig_story_create" || lane === "ig_reel_create") {
        shaped = await readSupabaseShapedOutput(env, row.airtable_record_id);
      }
      if (!shaped || shapedBlocked(shaped, lane)) {
        pulsed.push({ lane, id: row.airtable_record_id, output_number: row.output_number ?? null, skipped: "reread" });
        continue;
      }
      if (lane === "tiktok_ttd0" && row.tiktok_draft_status === "Retry Pending") {
        // Do not convert to fresh prep or clear native retry evidence. TTD0
        // rechecks due/ceiling and prepares only; TTD1 remains separately fenced.
        if (!tikTokVideoRetryStillCurrent(row, shaped, nowMs)) {
          pulsed.push({ lane, id: row.airtable_record_id, output_number: row.output_number ?? null, skipped: "native_retry_changed" });
          continue;
        }
      } else if (lane === "tiktok_ttd0") {
        // The exact source of a Drive-only video must survive the existing
        // authoritative shaped reread before native media preparation starts.
        if (!cdnVideo(cdnOf(row, bagOf(row))) && exactTikTokDriveFinal(row)) {
          const f = shaped.fields || {};
          if (f.Final_File_URL !== row.final_file_url || f.Final_File_ID !== bagOf(row).Final_File_ID
              || f.Render_Status !== "Rendered" || !/^(Waiting for Schedule|Ready for Assets)$/i.test(textValue(f.TikTok_Draft_Status))) {
            pulsed.push({ lane, id: row.airtable_record_id, output_number: row.output_number ?? null, skipped: "drive_source_changed" });
            continue;
          }
        }
        shaped = await prepareTikTokCreate(env, row, shaped);
      }
      const result = await pulses[lane](env, shaped);
      const note = result?.ok === false
        ? `past-due-create:${lane}:fail:${String(result?.message || result?.skipped || "error").slice(0, 80)}`
        : (result?.skipped
          ? `past-due-create:${lane}:skip:${String(result.skipped).slice(0, 80)}`
          : `past-due-create:${lane}:ok`);
      try {
        await supabaseRest(env, "rpc/studio_past_due_arm_write", {
          method: "POST",
          body: {
            p_record_id: row.airtable_record_id,
            p_columns: { updated_at: new Date().toISOString() },
            p_error_set: { Studio_Publish_Dispatch_Note: note },
            p_error_remove: [],
          },
        });
      } catch {
        /* note is best-effort; create/poll state is authoritative */
      }
      pulsed.push({
        lane,
        id: row.airtable_record_id,
        output_number: row.output_number ?? null,
        ok: result?.ok !== false,
        skipped: result?.skipped || null,
        message: result?.message ? String(result.message).slice(0, 120) : null,
      });
    } catch (error) {
      pulsed.push({
        lane,
        id: row.airtable_record_id,
        output_number: row.output_number ?? null,
        ok: false,
        error: String(error?.message || error).slice(0, 160),
      });
    }
  }
  // Last, so a file copy never delays a real send. One per run.
  if (stageRow && pulses.ig_story_stage) pulsed.push(await stagePastDueStoryVideo(env, stageRow, pulses.ig_story_stage, nowMs));
  if (pulsed.length || clearedDead.length || alignedClocks.length) {
    console.info("3159 guarded past-due create", JSON.stringify({
      pulsed, clearedDead, alignedClocks,
    }));
  }
  return { pulsed, clearedDead, alignedClocks };
}
