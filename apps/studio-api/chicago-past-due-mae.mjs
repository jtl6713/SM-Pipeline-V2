/**
 * Exact Chicago Home Past Due outputs under owner chat direction after the
 * 11129/11130/9698 gallery trio cleared (2026-12-05).
 *
 * Batch 1 (cleared): six rendered videos with overdue-rescue skip notes.
 * Batch 2: longform 2885, FB Reel 5199 (slideshow URL present, no Meta video
 * id), and IG Carousel 5437 with no parent container / no remote media.
 * Batch 3: carousel 1023 (QA attachment stage, no remotes) and FB Story 3541
 * (Graph rate-limit webhook FAILED, no remotes) — schedule-only so Past Due
 * clears without republishing into the cooldown.
 * Batch 4: the four Home Past Due rows still carrying stale provider scratch
 * (expired IG Reel containers 7759/7817, FB Photo Set 9954 with unpublished
 * photo IDs, FB Photo Set 10152 webhook=ok with no remotes). Scrub those
 * scratch fields, reset Publishing, and MAE-reschedule. Never calls a
 * provider. Never fabricates a Factory receipt.
 *
 * Still deferred: TikTok inbox draft 7767 (operator finishes cover in-app),
 * YT 5201 with Video_ID / Not Ready.
 */
export const CHICAGO_PAST_DUE_RECEIPT = "Studio_Chicago_Past_Due_MAE_Receipt_v1";
export const CHICAGO_PAST_DUE_IDS = Object.freeze([
  "recTaV6Xg4MkJCqwK",
  "recaTOH5IlXi9xdbh",
  "recHCEthuFv2vyqvu",
  "recxkfrJVk9S0ueaA",
  "recKVaCmYRozKBrx9",
  "reca3M6smtxmq5oO3",
  "recn2yRe9jK2pc3w9",
  "recsYpJIm13zGr5RD",
  "rec400MhnHObWREzn",
  "rec8okeb4bPKvt6FP",
  "recTzbN9jAcIgv7l8",
  "rec1FxdkMFliNYcK5",
  "recKdrUjP2KjjR7YR",
  "rec9UMOmPNzkwYk7A",
  "recUtsS6GMxN8wDs3",
]);

const PROFILE = "recT2rbKX3MF7cVFU";
const EXACT = Object.freeze(new Map([
  [2485, Object.freeze({
    rid: "recTaV6Xg4MkJCqwK", platform: "Instagram", type: "Instagram Reel",
    content: "recdVc94z0qkDcMmp", due: "2026-11-26T04:25:00.000Z",
    dispatch: "2026-11-13T00:41:23.587Z", review: null,
    render: "Rendered",
    final: "https://drive.google.com/file/d/1yzbAiVZ8wc-8ecvS31D-DErJS7WqqigG/view",
    kick: 1, attempts: 0, note: "overdue-rescue: skipped: publish_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [2059, Object.freeze({
    rid: "recaTOH5IlXi9xdbh", platform: "Instagram", type: "Instagram Story",
    content: "recOpA3EJldubRVE0", due: "2026-11-28T09:31:00.000Z",
    dispatch: "2026-11-13T01:50:36.269Z", review: null,
    render: "Rendered",
    final: "https://drive.google.com/file/d/1gwQPxhYCOOoIugA9qK-8jTrH5R-EOZ25/view",
    kick: 1, attempts: 0, note: "overdue-rescue: skipped: publish_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [4869, Object.freeze({
    rid: "recHCEthuFv2vyqvu", platform: "YouTube", type: "YouTube Short",
    content: "reccuHpJ8PKC2pQDp", due: "2026-11-29T09:31:00.000Z",
    dispatch: "2026-11-13T00:41:04.322Z", review: null,
    render: "Rendered",
    final: "https://drive.google.com/file/d/1VPVzm-yucryfq2iGAlv8zefiIpwbS9Wm/view",
    kick: 2, attempts: 0, note: "overdue-rescue: skipped: youtube_stage_not_yt2",
    statuses: Object.freeze(["Publishing"]),
  })],
  [5414, Object.freeze({
    rid: "recxkfrJVk9S0ueaA", platform: "Instagram", type: "Instagram Reel",
    content: "recjWl0Ez3Ooysjpv", due: "2026-11-29T09:31:00.000Z",
    dispatch: "2026-11-13T01:50:41.002Z", review: null,
    render: "Rendered",
    final: "https://drive.google.com/file/d/1EmJGIsEE-wQ83i31Da5FOQtLgXWcT8-p/view",
    kick: 2, attempts: 0, note: "overdue-rescue: skipped: publish_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [3519, Object.freeze({
    rid: "recKVaCmYRozKBrx9", platform: "Facebook", type: "Facebook Reel",
    content: "recCNTO8EXkzdDzLR", due: "2026-11-30T04:06:00.000Z",
    dispatch: "2026-11-13T00:43:36.709Z", review: null,
    render: "Rendered",
    final: "https://drive.google.com/file/d/1Hv0BgFlJTp4qP4xDKA-4AEmUIq_sHs2K/view",
    kick: 2, attempts: 0, note: "overdue-rescue: skipped: slideshow_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [5415, Object.freeze({
    rid: "reca3M6smtxmq5oO3", platform: "Instagram", type: "Instagram Story",
    content: "recjWl0Ez3Ooysjpv", due: "2026-12-04T09:31:00.000Z",
    dispatch: "2026-11-13T01:56:17.508Z", review: null,
    render: "Rendered",
    final: "https://drive.google.com/file/d/1lktupqh-TF-EMOG2Diim5k-wfx-Q9DrQ/view",
    kick: 2, attempts: 0, note: "overdue-rescue: skipped: publish_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [2885, Object.freeze({
    rid: "recn2yRe9jK2pc3w9", platform: "YouTube", type: "YouTube Longform",
    content: "recCAfMVMEdGZ74Vy", due: "2026-11-28T09:31:00.000Z",
    dispatch: "2026-11-10T12:45:49.957Z", review: "2026-10-13T05:47:28.035Z",
    render: "Rendered",
    final: "https://drive.google.com/file/d/16QcGVqOmLJxqiYaMCFVaNUzZidt7E7AG/view",
    kick: 8, attempts: 1, note: "reconcile: skipped: not_eligible_video_type",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [5199, Object.freeze({
    rid: "recsYpJIm13zGr5RD", platform: "Facebook", type: "Facebook Reel",
    content: "recFAtK6cHJFyOtpA", due: "2026-12-05T09:31:00.000Z",
    dispatch: "2026-11-15T11:31:24.092Z", review: "2026-10-18T05:45:25.137Z",
    render: "Rendered",
    final: "https://drive.google.com/file/d/17UhgACrOFKwrBnsgc93wnNbQMpVBM63_/view",
    kick: 2, attempts: 1, note: "overdue-rescue: skipped: missing_slideshow_public_url",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [5437, Object.freeze({
    rid: "rec400MhnHObWREzn", platform: "Instagram", type: "Instagram Carousel",
    content: "recmQOZ3Kx3barHRA", due: "2026-12-05T09:31:00.000Z",
    dispatch: "2026-11-16T01:40:22.017Z", review: "2026-10-17T14:49:22.712Z",
    render: "Native Photo Route",
    final: null,
    kick: 2, attempts: 0, note: "overdue-rescue: skipped: missing_parent_container",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [1023, Object.freeze({
    rid: "rec8okeb4bPKvt6FP", platform: "Instagram", type: "Instagram Carousel",
    content: "recKMSs8Po5dLmtoV", due: "2026-12-05T16:30:00.000Z",
    dispatch: "2026-09-30T12:08:52.492Z", review: "2026-09-27T12:31:34.394Z",
    render: "Native Photo Route",
    final: null,
    kick: 1, attempts: 0, note: "",
    err_stage: "QA_IG_AP3C_UNSUPPORTED_ATTACHMENTS", err_msg: "",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [3541, Object.freeze({
    rid: "recTzbN9jAcIgv7l8", platform: "Facebook", type: "Facebook Story",
    content: "recEkxdd68SeFhRT2", due: "2026-11-28T12:25:00.000Z",
    dispatch: "2026-11-13T14:30:36.091Z", review: "2026-10-15T04:34:57.075Z",
    render: "Rendered",
    final: "https://drive.google.com/file/d/10GAbsYBEcQqlJr4YRqvWfgF2WgtVt5qq/view",
    kick: 1, attempts: 0,
    note: "overdue-rescue: target=FB-STORY-GRAPH | webhook=FAILED (#4) Application request limit reached",
    err_stage: "FACEBOOK_STORY_RATE_LIMIT_368",
    err_msg: "Meta previously refused Story publishing due to platform request limit; defer once/day until cooldown window",
    statuses: Object.freeze(["Ready to Schedule"]),
  })],
  [9954, Object.freeze({
    rid: "rec1FxdkMFliNYcK5", platform: "Facebook", type: "Facebook Photo Set",
    content: "reco5T3TxBrGaR72D", due: "2026-12-01T09:31:00.000Z",
    dispatch: "2026-11-13T00:41:38.843Z", review: null,
    render: "Native Photo Route",
    final: null,
    kick: 2, attempts: 0,
    note: "overdue-rescue: skipped: facebook_not_ready_for_photo_media",
    fb_ids: '["122151612825022170","122151612873022170","122151612921022170","122151612969022170","122151613017022170","122151613065022170","122151613113022170"]',
    clear_remotes: true,
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [7759, Object.freeze({
    rid: "recKdrUjP2KjjR7YR", platform: "Instagram", type: "Instagram Reel",
    content: "recj6A77R7aSWXQkZ", due: "2026-12-03T09:31:00.000Z",
    dispatch: "2026-12-03T09:33:23.842Z", review: "2026-10-20T23:55:37.747Z",
    render: "Rendered",
    final: "https://drive.google.com/file/d/1JHiEQeFNlPYJkujkTDZ9dairLWKtjoCm/view",
    kick: 2, attempts: 2, note: "skipped: container_in_progress",
    err_stage: "RESCUE_SKIP", err_msg: "skipped: container_in_progress",
    media: "17913671943575604",
    clear_remotes: true,
    statuses: Object.freeze(["Publishing"]),
  })],
  [7817, Object.freeze({
    rid: "rec9UMOmPNzkwYk7A", platform: "Instagram", type: "Instagram Reel",
    content: "reczBmJv9oE7jj4AL", due: "2026-12-04T11:30:00.000Z",
    dispatch: "2026-12-04T11:32:27.312Z", review: "2026-10-20T23:58:03.854Z",
    render: "Rendered",
    final: "https://drive.google.com/file/d/1YKMczz8NA-acrKzsw02fAQzbJgaO8CDt/view",
    kick: 2, attempts: 2, note: "skipped: container_in_progress",
    err_stage: "RESCUE_SKIP", err_msg: "skipped: container_in_progress",
    media: "17913802263575604",
    clear_remotes: true,
    statuses: Object.freeze(["Publishing"]),
  })],
  [10152, Object.freeze({
    rid: "recUtsS6GMxN8wDs3", platform: "Facebook", type: "Facebook Photo Set",
    content: "rec68vHt7WwmfWxue", due: "2026-12-05T16:30:00.000Z",
    dispatch: null, review: "2026-11-18T20:21:20.739Z",
    render: "Native Photo Route",
    final: null,
    kick: 2, attempts: 1,
    note: "overdue-rescue: target=FB1 | webhook=ok",
    // Real Factory approval (unpublished / unscheduled). Keep it; do not fabricate.
    factory: true,
    factory_request: "b59cfd6e-18ec-489c-9ada-663f124f917c",
    clear_remotes: true,
    statuses: Object.freeze(["Ready to Publish"]),
  })],
]));

// Fingerprinted Platform_Media_ID / FB_Photo_IDs_JSON are allowed on batch 4.
const FOREIGN_REMOTE = [
  "Platform_Post_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
  "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID",
  "IG_Story_Container_ID", "IG_Story_Post_ID", "Instagram_Reel_Container_ID",
  "TikTok_Draft_Publish_ID", "FB_Slideshow_Meta_Video_ID",
];

const ms = (value) => Date.parse(String(value || ""));
const same = (a, b) => Number.isFinite(ms(a)) && Number.isFinite(ms(b)) && ms(a) === ms(b);
const has = (value) => value != null && String(value).trim() !== "";
const bagOf = (entry) => {
  const bag = entry?.row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? bag : {};
};
const response = (value) => {
  if (value == null || value === false) return false;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return !["", "null", "{}", "[]"].includes(String(value).trim());
};

export function chicagoPastDueMaeQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const ids = CHICAGO_PAST_DUE_IDS.map(encodeURIComponent).join(",");
  return "platform_outputs?airtable_record_id=in.(" + ids + ")"
    + "&test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
    + "&scheduled_post_date=lte." + due
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=15";
}

/** Live fingerprint gate for owner-directed Chicago Past Due outputs. */
export function chicagoPastDueMaeEvidence(entry, nowMs = Date.now()) {
  const row = entry?.row;
  const bag = bagOf(entry);
  const fields = entry?.record?.fields || {};
  const exact = EXACT.get(Number(row?.output_number));
  if (!row || !exact || entry?.profileId !== PROFILE) return null;
  if (row.airtable_record_id !== exact.rid || entry?.record?.id !== exact.rid) return null;
  if (row.platform !== exact.platform || row.platform_output_type !== exact.type) return null;
  if (row.content_item_airtable_id !== exact.content) return null;
  if (row.render_status !== exact.render || (row.final_file_url || null) !== exact.final) return null;
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true || row.publish_method !== "Automated") return null;
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") return null;
  if (!exact.statuses.includes(String(row.publish_status || ""))) return null;
  if (row.published_at || row.platform_post_url || row.test_run_id || row.publish_hold_reason) return null;
  if (bag[CHICAGO_PAST_DUE_RECEIPT]) return null;
  if (FOREIGN_REMOTE.some((name) => has(fields[name]) || has(bag[name]))) return null;
  const media = String(fields.Platform_Media_ID ?? bag.Platform_Media_ID ?? "").trim();
  const fbIds = String(fields.FB_Photo_IDs_JSON ?? bag.FB_Photo_IDs_JSON ?? "").trim();
  if ((exact.media || "") !== media) return null;
  if ((exact.fb_ids || "") !== fbIds) return null;
  if (response(row.platform_publish_response) || response(row.platform_publish_response_text)) return null;
  const errStage = String(fields.Publish_Error_Stage ?? bag.Publish_Error_Stage ?? "").trim();
  const errMsg = String(fields.Publish_Error_Message ?? bag.Publish_Error_Message ?? "").trim();
  if ((exact.err_stage || "") !== errStage || (exact.err_msg || "") !== errMsg) return null;
  if (Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) !== exact.attempts) return null;
  const kick = Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0) || 0;
  if (kick !== exact.kick) return null;
  const note = String(fields.Studio_Publish_Dispatch_Note ?? bag.Studio_Publish_Dispatch_Note ?? "").trim();
  if (note !== exact.note) return null;
  if (!same(row.scheduled_post_date, exact.due)) return null;
  if (!Number.isFinite(nowMs) || ms(row.scheduled_post_date) > nowMs) return null;
  if (exact.review == null) {
    if (has(bag.Review_Decision_At) || has(fields.Review_Decision_At)) return null;
  } else if (!same(bag.Review_Decision_At || fields.Review_Decision_At, exact.review)) {
    return null;
  }
  if (exact.dispatch == null) {
    if (has(bag.Studio_Publish_Dispatch_At) || has(fields.Studio_Publish_Dispatch_At)) return null;
  } else if (!same(bag.Studio_Publish_Dispatch_At || fields.Studio_Publish_Dispatch_At, exact.dispatch)) {
    return null;
  }
  if (has(row.studio_scheduled_at) && !same(row.studio_scheduled_at, exact.due)) return null;

  const factory = bag.SM_Factory_Supabase_Approval_Receipt || fields.SM_Factory_Supabase_Approval_Receipt;
  if (exact.factory) {
    if (!factory || typeof factory !== "object") return null;
    if (factory.request_id !== exact.factory_request) return null;
    if (factory.output_record_id !== exact.rid || factory.profile_record_id !== PROFILE) return null;
    if (factory.authority !== "supabase" || factory.published !== false || factory.scheduled !== false) return null;
    if (Number(factory.output_number) !== Number(row.output_number)) return null;
    if (!same(factory.approved_at, exact.review)) return null;
  } else if (factory) {
    return null;
  }

  return {
    kind: "chicago_allowlisted",
    clear_stale_hold: false,
    clear_stale_remotes: exact.clear_remotes === true,
    reset_publish_status: String(row.publish_status) === "Publishing",
    factory_request_id: exact.factory ? exact.factory_request : null,
    receipt: {
      version: "chicago-past-due-mae-v1",
      state: "seed",
      owner_directive: "owner_chat_resolve_chicago_past_due_2026-12-05",
      output_record_id: exact.rid,
      output_number: Number(row.output_number),
      profile_record_id: PROFILE,
      platform: exact.platform,
      output_type: exact.type,
      content_item_id: exact.content,
      original_scheduled_at: exact.due,
      original_approval_at: exact.review,
      original_dispatch_at: exact.dispatch,
      original_dispatch_count: exact.kick,
      original_dispatch_note: exact.note,
      original_platform_media_id: exact.media || "",
      original_fb_photo_ids_json: exact.fb_ids || "",
      final_file_url: exact.final,
      factory_request_id: exact.factory ? exact.factory_request : null,
      historical_nonpublication_proved: false,
      provider_disposition: exact.clear_remotes
        ? "stale_provider_scratch_cleared_without_confirmed_publication"
        : "prior_dispatch_without_confirmed_remote_publication",
    },
  };
}
