/**
 * Exact Chicago Home Past Due videos under owner chat direction after the
 * 11129/11130/9698 gallery trio cleared (2026-12-05).
 *
 * First schedule-only batch: six rendered videos with no saved remotes and
 * overdue-rescue skip notes (not webhook successes/failures). MAE-moves each
 * to the next open slot, clears the stale dispatch stamp, and resets Publishing
 * when stuck. Never calls a provider. Never fabricates a Factory receipt.
 *
 * Deferred (not in this allowlist): longform 2885, YT 5201 with Video_ID,
 * Graph webhook rows 3541/10152, IG Publishing with Platform_Media_ID
 * 7759/7817, TikTok inbox draft 7767, native galleries needing package proof.
 */
export const CHICAGO_PAST_DUE_RECEIPT = "Studio_Chicago_Past_Due_MAE_Receipt_v1";
export const CHICAGO_PAST_DUE_IDS = Object.freeze([
  "recTaV6Xg4MkJCqwK",
  "recaTOH5IlXi9xdbh",
  "recHCEthuFv2vyqvu",
  "recxkfrJVk9S0ueaA",
  "recKVaCmYRozKBrx9",
  "reca3M6smtxmq5oO3",
]);

const PROFILE = "recT2rbKX3MF7cVFU";
const EXACT = Object.freeze(new Map([
  [2485, Object.freeze({
    rid: "recTaV6Xg4MkJCqwK", platform: "Instagram", type: "Instagram Reel",
    content: "recdVc94z0qkDcMmp", due: "2026-11-26T04:25:00.000Z",
    dispatch: "2026-11-13T00:41:23.587Z", review: null,
    final: "https://drive.google.com/file/d/1yzbAiVZ8wc-8ecvS31D-DErJS7WqqigG/view",
    kick: 1, note: "overdue-rescue: skipped: publish_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [2059, Object.freeze({
    rid: "recaTOH5IlXi9xdbh", platform: "Instagram", type: "Instagram Story",
    content: "recOpA3EJldubRVE0", due: "2026-11-28T09:31:00.000Z",
    dispatch: "2026-11-13T01:50:36.269Z", review: null,
    final: "https://drive.google.com/file/d/1gwQPxhYCOOoIugA9qK-8jTrH5R-EOZ25/view",
    kick: 1, note: "overdue-rescue: skipped: publish_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [4869, Object.freeze({
    rid: "recHCEthuFv2vyqvu", platform: "YouTube", type: "YouTube Short",
    content: "reccuHpJ8PKC2pQDp", due: "2026-11-29T09:31:00.000Z",
    dispatch: "2026-11-13T00:41:04.322Z", review: null,
    final: "https://drive.google.com/file/d/1VPVzm-yucryfq2iGAlv8zefiIpwbS9Wm/view",
    kick: 2, note: "overdue-rescue: skipped: youtube_stage_not_yt2",
    statuses: Object.freeze(["Publishing"]),
  })],
  [5414, Object.freeze({
    rid: "recxkfrJVk9S0ueaA", platform: "Instagram", type: "Instagram Reel",
    content: "recjWl0Ez3Ooysjpv", due: "2026-11-29T09:31:00.000Z",
    dispatch: "2026-11-13T01:50:41.002Z", review: null,
    final: "https://drive.google.com/file/d/1EmJGIsEE-wQ83i31Da5FOQtLgXWcT8-p/view",
    kick: 2, note: "overdue-rescue: skipped: publish_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [3519, Object.freeze({
    rid: "recKVaCmYRozKBrx9", platform: "Facebook", type: "Facebook Reel",
    content: "recCNTO8EXkzdDzLR", due: "2026-11-30T04:06:00.000Z",
    dispatch: "2026-11-13T00:43:36.709Z", review: null,
    final: "https://drive.google.com/file/d/1Hv0BgFlJTp4qP4xDKA-4AEmUIq_sHs2K/view",
    kick: 2, note: "overdue-rescue: skipped: slideshow_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
  [5415, Object.freeze({
    rid: "reca3M6smtxmq5oO3", platform: "Instagram", type: "Instagram Story",
    content: "recjWl0Ez3Ooysjpv", due: "2026-12-04T09:31:00.000Z",
    dispatch: "2026-11-13T01:56:17.508Z", review: null,
    final: "https://drive.google.com/file/d/1lktupqh-TF-EMOG2Diim5k-wfx-Q9DrQ/view",
    kick: 2, note: "overdue-rescue: skipped: publish_status_not_ready",
    statuses: Object.freeze(["Ready to Publish"]),
  })],
]));

const REMOTE = [
  "Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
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
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=6";
}

/** Live fingerprint gate for the six owner-directed Chicago Past Due videos. */
export function chicagoPastDueMaeEvidence(entry, nowMs = Date.now()) {
  const row = entry?.row;
  const bag = bagOf(entry);
  const fields = entry?.record?.fields || {};
  const exact = EXACT.get(Number(row?.output_number));
  if (!row || !exact || entry?.profileId !== PROFILE) return null;
  if (row.airtable_record_id !== exact.rid || entry?.record?.id !== exact.rid) return null;
  if (row.platform !== exact.platform || row.platform_output_type !== exact.type) return null;
  if (row.content_item_airtable_id !== exact.content) return null;
  if (row.render_status !== "Rendered" || row.final_file_url !== exact.final) return null;
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true || row.publish_method !== "Automated") return null;
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") return null;
  if (!exact.statuses.includes(String(row.publish_status || ""))) return null;
  if (row.published_at || row.platform_post_url || row.test_run_id || row.publish_hold_reason) return null;
  if (bag[CHICAGO_PAST_DUE_RECEIPT]) return null;
  if (REMOTE.some((name) => has(fields[name]) || has(bag[name]))) return null;
  if (response(row.platform_publish_response) || response(row.platform_publish_response_text)) return null;
  if (has(bag.Publish_Error_Stage) || has(bag.Publish_Error_Message) || has(fields.Publish_Error_Stage) || has(fields.Publish_Error_Message)) return null;
  if (Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) !== 0) return null;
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
