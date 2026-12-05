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
 * Schedule-only MAE moves each to the next open slot and clears the stale
 * dispatch stamp. Never calls a provider. Never fabricates a Factory receipt.
 *
 * Still deferred: YT 5201 with Video_ID, webhook=ok 10152,
 * IG Publishing with Platform_Media_ID 7759/7817, TikTok draft 7767,
 * FB Photo Set 9954 with FB_Photo_IDs_JSON.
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
]));

const REMOTE = [
  "Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
  "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID",
  "IG_Story_Container_ID", "IG_Story_Post_ID", "Instagram_Reel_Container_ID",
  "TikTok_Draft_Publish_ID", "FB_Slideshow_Meta_Video_ID", "FB_Photo_IDs_JSON",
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
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=11";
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
  if (REMOTE.some((name) => has(fields[name]) || has(bag[name]))) return null;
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
  if (!same(bag.Studio_Publish_Dispatch_At || fields.Studio_Publish_Dispatch_At, exact.dispatch)) return null;
  if (has(row.studio_scheduled_at) && !same(row.studio_scheduled_at, exact.due)) return null;
  if (bag.SM_Factory_Supabase_Approval_Receipt || fields.SM_Factory_Supabase_Approval_Receipt) return null;

  return {
    kind: "chicago_allowlisted",
    clear_stale_hold: false,
    reset_publish_status: String(row.publish_status) === "Publishing",
    factory_request_id: null,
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
      final_file_url: exact.final,
      historical_nonpublication_proved: false,
      provider_disposition: "prior_dispatch_without_confirmed_remote_publication",
    },
  };
}
