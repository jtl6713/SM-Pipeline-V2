/**
 * #4038 general Home Past Due calendar recovery.
 *
 * Exact allowlists and soft-scratch tip MAE still miss the common wave:
 * virgin Stories with no Factory receipt, galleries with soft kick/attempts,
 * stale Publish_Error_Stage / webhook notes with no confirmed remotes.
 * Soft-scratch requires Factory/Historical approval; those tips have neither.
 *
 * Healthy tips (rendered + media, no remotes) must NOT be parked on a far MAE
 * slot — that is how LA 6783/6543 cleared Past Due while never publishing.
 * Book due ≈ now (90s ago) so the guarded fresh-video lane can publish on the
 * next minute tick. Broken media / rate-limit parks stay out of this path.
 * Never fabricates a Factory receipt. Confirmed remotes stay out.
 */
export const CALENDAR_PAST_DUE_RECEIPT = "Studio_Calendar_Past_Due_MAE_Receipt_v1";
/** Kept for occupancy fallbacks / allowlist peers; healthy tips ignore it. */
export const CALENDAR_PAST_DUE_HORIZON_DAYS = 90;
export const CALENDAR_PAST_DUE_LEAD_MS = 2 * 60 * 60 * 1000;
/** Immediate retry books slightly in the past so fresh-video due window admits it. */
export const CALENDAR_PAST_DUE_IMMEDIATE_OFFSET_MS = 90 * 1000;
/** Home Past Due has no age cap; keep recovery aligned so Oct/Nov tips (5378/2485/8926) are not stranded past a 72h window. */
export const CALENDAR_PAST_DUE_LOOKBACK_MS = 90 * 24 * 60 * 60 * 1000;
/** Discover a wider Past Due window, but never commit the whole scan in one tick. */
export const CALENDAR_PAST_DUE_BATCH_LIMIT = 20;
/**
 * #4038 1148: schedule-miss used to commit every healthy calendar hit (up to 20)
 * to due≈now each :00/:05 tick. Publish can clear only a few tips per window, so
 * Home Approved · Past Due spiked (6→8→12) while tips waited on fresh-video /
 * carousel. Cap real schedule moves to match publish capacity.
 */
export const CALENDAR_PAST_DUE_COMMIT_LIMIT = 2;

const TYPES = Object.freeze([
  "Facebook Reel", "Facebook Story", "Facebook Photo Set",
  "Instagram Reel", "Instagram Story", "Instagram Carousel",
  "YouTube Short", "YouTube Longform",
]);

/**
 * Any saved provider identity blocks this general path. Exact allowlists may
 * still scrub a known stale container fingerprint; calendar MAE must not.
 */
const CONFIRMED_REMOTES = Object.freeze([
  "Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
  "IG_Story_Post_ID", "IG_Story_Container_ID", "Instagram_Reel_Container_ID",
  "IG_Carousel_Published_Media_ID", "IG_Carousel_Parent_Container_ID",
  "TikTok_Draft_Publish_ID", "FB_Slideshow_Meta_Video_ID", "FB_Photo_IDs_JSON",
]);

/** Soft schedule/error scratch cleared on commit when no confirmed remotes. */
const SOFT_SCRATCH = Object.freeze([
  "Publish_Error_Stage", "Publish_Error_Message",
  "IG_Story_Status", "IG_Story_Response_JSON",
  "IG_Story_Locked_By", "IG_Story_Locked_At",
  "IG_Story_Attempt_Count", "IG_Story_Last_Attempt_At", "IG_Story_Container_ID", "IG_Story_Post_ID",
  "IG_Carousel_Error_Stage", "IG_Carousel_Error_Message",
  "Publish_Locked_By", "Publish_Locked_At",
  "FB_Last_Checked_At", "FB_Slideshow_Attempt_Count", "FB_Slideshow_Error_Message",
  "Platform_Media_ID",
]);

const STATUSES = Object.freeze(["Ready to Schedule", "Ready to Publish", "Publishing"]);

/** #3096 audited gallery reconciliation owns these expired alias bookings. */
const EXACT_GALLERY_RECOVERY_OWNER_IDS = Object.freeze([
  "recbzkRN1wyWoBjOn",
  "recpycdsTXLBTD5s6",
]);

const present = (value) => value != null && String(value).trim() !== "";
const bagOf = (entry) => {
  const bag = entry?.row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? bag : {};
};
const response = (value) => {
  if (value == null || value === false) return false;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return !["", "null", "{}", "[]"].includes(String(value).trim());
};

/** Finished Video Publish Now is immutable intent, not an ordinary MAE booking. */
export function finishedVideoPublishNow(entry) {
  const notes = String(bagOf(entry).Output_Notes || entry?.record?.fields?.Output_Notes || "");
  return /\borigin=az-finished-video\b/i.test(notes)
    && /\bez-input=finished-video\b/i.test(notes)
    && /\baz-publish-mode=immediate\b/i.test(notes);
}

function hasConfirmedRemote(entry) {
  const row = entry?.row || {};
  const fields = entry?.record?.fields || {};
  const bag = bagOf(entry);
  if (row.published_at || row.platform_post_url || fields.Published_At || fields.Platform_Post_URL) return true;
  if (CONFIRMED_REMOTES.some((name) => present(fields[name]) || present(bag[name]))) return true;
  if (response(row.platform_publish_response) || response(row.platform_publish_response_text)) return true;
  return false;
}

function hasSoftScratch(entry) {
  const fields = entry?.record?.fields || {};
  const bag = bagOf(entry);
  // Cleared provider attempt counters are not residual error state. All other
  // scratch (including malformed counter values) still requires reconciliation.
  const scratchPresent = (name, value) => {
    if ((name === "IG_Story_Attempt_Count" || name === "FB_Slideshow_Attempt_Count")
        && (value === 0 || (typeof value === "string" && value.trim() === "0"))) return false;
    return present(value);
  };
  if (SOFT_SCRATCH.some((name) => scratchPresent(name, fields[name]) || scratchPresent(name, bag[name]))) return true;
  if (Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) > 0) return true;
  if (Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0) > 0) return true;
  if (present(fields.Studio_Publish_Dispatch_Note ?? bag.Studio_Publish_Dispatch_Note)) return true;
  if (present(fields.Studio_Publish_Dispatch_At ?? bag.Studio_Publish_Dispatch_At)) return true;
  if (Number(fields.FB_Photo_Count ?? bag.FB_Photo_Count ?? 0) > 0) return true;
  return false;
}

/**
 * Media is ready for an immediate provider retry. Rate-limit / remote-verify
 * parks are not "healthy" — they need cooldown or exact identity recovery.
 */
export function calendarPastDueHealthyForImmediate(entry) {
  const row = entry?.row || {};
  const fields = entry?.record?.fields || {};
  const bag = bagOf(entry);
  const render = String(row.render_status || fields.Render_Status || "");
  if (render && render !== "Rendered" && render !== "Native Photo Route") return false;
  const stage = String(fields.Publish_Error_Stage || bag.Publish_Error_Stage || "");
  if (/RATE_LIMIT|368|REMOTE_VERIFICATION/i.test(stage)) return false;
  const finalUrl = row.final_file_url || fields.Final_File_URL || bag.Final_File_URL;
  const assetUrl = row.publish_asset_url || fields.Publish_Asset_URL || bag.Publish_Asset_URL
    || row.studio_preview_url || fields.Studio_Preview_URL || bag.Studio_Preview_URL;
  const type = String(row.platform_output_type || "");
  // Facebook Graph Stories need a public CDN preview at dispatch; Instagram
  // Stories can still be healthy with a Drive final (AP0 stages the CDN).
  if (type === "Facebook Story") {
    const preview = String(assetUrl || "");
    if (!preview.startsWith("https://media.chicagoshining.com/")) return false;
    return true;
  }
  if (type === "Instagram Story") {
    return present(finalUrl) || present(assetUrl);
  }
  // Native stills/carousels are publishable without a Final_File_URL once the
  // Native Photo Route render status is stamped.
  if (render === "Native Photo Route") return true;
  if (type.includes("Carousel") || type.includes("Photo Set") || type.includes("Feed Post")
      || type === "Single Image" || type === "Multi-Image Post") {
    if (!present(finalUrl) && !present(assetUrl)
        && !(Number(row.assets_ready_count || fields.Assets_Ready_Count || 0) > 0)) {
      return false;
    }
    return true;
  }
  return present(finalUrl) || present(assetUrl);
}

export function calendarPastDueMaeQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const from = encodeURIComponent(new Date(nowMs - CALENDAR_PAST_DUE_LOOKBACK_MS).toISOString());
  const types = TYPES.map((type) => encodeURIComponent(type)).join(",");
  return "platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
    + "&scheduled_post_date=gt." + from
    + "&scheduled_post_date=lte." + due
    + "&platform_output_type=in.(" + types + ")"
    + "&publish_status=in.(Ready%20to%20Schedule,Ready%20to%20Publish,Publishing)"
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=" + CALENDAR_PAST_DUE_BATCH_LIMIT;
}

/**
 * Evidence for schedule recovery. Returns null when a confirmed remote exists
 * or the tip is outside the autonomous Past Due window. Healthy tips request
 * an immediate due-slot so publish can fire on the next fresh-video tick.
 */
export function calendarPastDueMaeEvidence(entry, nowMs = Date.now()) {
  const row = entry?.row;
  if (!row || !TYPES.includes(String(row.platform_output_type || ""))) return null;
  if (!/^rec[A-Za-z0-9]{14}$/.test(String(row.airtable_record_id || ""))) return null;
  if (!/^rec[A-Za-z0-9]{14}$/.test(String(entry?.profileId || ""))) return null;
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true) return null;
  if (row.publish_method !== "Automated" || row.review_status !== "Approved") return null;
  if (row.output_status !== "Approved for Publishing" || row.publish_hold_reason) return null;
  if (row.published_at || row.platform_post_url || row.test_run_id) return null;
  if (!STATUSES.includes(String(row.publish_status || ""))) return null;
  if (EXACT_GALLERY_RECOVERY_OWNER_IDS.includes(row.airtable_record_id)) return null;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || !Number.isFinite(nowMs) || due > nowMs) return null;
  if (nowMs - due > CALENDAR_PAST_DUE_LOOKBACK_MS) return null;
  if (hasConfirmedRemote(entry)) return null;
  const finishedNow = finishedVideoPublishNow(entry);
  // Publish Now never enters future MAE or clears an in-flight provider attempt.
  // A committed, already armed row belongs to native dispatch, not calendar repair.
  if (finishedNow && (row.publish_status === "Publishing"
      || ["Publish_Locked_By", "Publish_Locked_At", "FB_Slideshow_Meta_Upload_URL"].some(
        key => present(entry?.record?.fields?.[key]) || present(bagOf(entry)[key]))
      || !calendarPastDueHealthyForImmediate(entry))) return null;
  // Already committed on this path for the current due — do not thrash
  // unless soft scratch remains (noop MAE left IG/FB stage keys that still
  // block assessFresh / gallery AP0C readiness).
  const prior = bagOf(entry)[CALENDAR_PAST_DUE_RECEIPT];
  const soft = hasSoftScratch(entry);
  if (prior?.state === "committed"
      && Date.parse(String(prior.scheduled_for || "")) === due
      && prior.output_record_id === row.airtable_record_id
      && (finishedNow ? row.publish_status !== "Ready to Schedule" : !soft)) {
    return null;
  }
  const render = String(row.render_status || "");
  if (render && render !== "Rendered" && render !== "Native Photo Route") return null;

  const healthy = calendarPastDueHealthyForImmediate(entry);
  return {
    kind: "calendar_allowlisted",
    clear_stale_hold: false,
    clear_stale_remotes: true,
    reset_publish_status: true,
    immediate_publish: healthy,
    horizonDays: healthy ? 1 : CALENDAR_PAST_DUE_HORIZON_DAYS,
    leadMs: healthy ? 0 : CALENDAR_PAST_DUE_LEAD_MS,
    factory_request_id: null,
    receipt: {
      version: "calendar-past-due-mae-v1",
      state: "seed",
      owner_directive: "issue_4038_autonomous_calendar_past_due_mae",
      output_record_id: row.airtable_record_id,
      output_number: Number(row.output_number) || null,
      profile_record_id: entry.profileId,
      platform: row.platform,
      output_type: row.platform_output_type,
      content_item_id: row.content_item_airtable_id || null,
      original_scheduled_at: new Date(due).toISOString(),
      soft_scratch_present: soft,
      immediate_publish: healthy,
      provider_disposition: healthy
        ? "healthy_immediate_publish_retry"
        : (soft
          ? "stale_scratch_cleared_without_confirmed_publication"
          : "virgin_or_blank_tip_calendar_move_only"),
      provider_retry_authorized: healthy,
      historical_nonpublication_proved: false,
    },
  };
}
