/**
 * Exact Miami Home Past Due videos under owner chat direction
 * (2026-12-05 screenshot: Metromover 11311/11303, Little Havana 5588,
 * Vizcaya 1810, Art Deco 1792).
 *
 * Schedule-only MAE: clear stale released authority holds, clear dispatch /
 * Publishing stuck state, stamp Studio_Miami_Past_Due_MAE_Receipt_v1, and
 * book the next slot. Never calls a provider. Never fabricates a Factory
 * approval — Metromover keeps its real Factory receipt and only updates
 * scheduled_for.
 */
export const MIAMI_PAST_DUE_RECEIPT = "Studio_Miami_Past_Due_MAE_Receipt_v1";
export const MIAMI_AUTHORITY_HOLD =
  "Studio exact source authority locked before R2; visuals may not be replaced or reordered.";
export const MIAMI_PAST_DUE_IDS = Object.freeze([
  "recNcPJ2XnzJq7Zo2",
  "rec7tq3Oi80e8EDv0",
  "recfY50nIzC5Kq4TZ",
  "recWAZYeW0AjXRzfU",
  "recCypRwiZF4xHMgE",
]);

const PROFILE = "recpNlNn6U6eq0M9r";
const EXACT = Object.freeze(new Map([
  [1792, Object.freeze({
    rid: "recNcPJ2XnzJq7Zo2", platform: "Instagram", type: "Instagram Reel",
    content: "recYT7gJ0O3Y8o8Af", due: "2026-12-02T00:55:00.000Z",
    dispatch: "2026-10-30T09:36:33.655Z", review: "2026-10-06T18:52:25.277Z",
    final: "https://drive.google.com/file/d/1iGC4sEJ5sWQxQsJpVbuw5GuTf51GxkY8/view",
    kick: 1, statuses: Object.freeze(["Ready to Schedule"]), factory: false, hold: false,
  })],
  [1810, Object.freeze({
    rid: "rec7tq3Oi80e8EDv0", platform: "Instagram", type: "Instagram Reel",
    content: "recKUvelgOckL3vwH", due: "2026-11-30T00:55:00.000Z",
    dispatch: "2026-10-31T15:32:03.466Z", review: "2026-10-06T18:56:39.863Z",
    final: "https://drive.google.com/file/d/1sx6MroKPWbFenLLFQVYIzDAo52CWcZbl/view",
    kick: 1, statuses: Object.freeze(["Ready to Schedule"]), factory: false, hold: false,
  })],
  [5588, Object.freeze({
    rid: "recfY50nIzC5Kq4TZ", platform: "Instagram", type: "Instagram Reel",
    content: "reccAzcmpeS65qLat", due: "2026-11-23T00:58:00.000Z",
    dispatch: "2026-10-28T23:55:24.057Z", review: "2026-10-18T03:34:06.567Z",
    final: "https://drive.google.com/file/d/1olscHU_LVfhhTJRWe7R2FgKNTpUQM7x_/view",
    kick: 2, statuses: Object.freeze(["Publishing"]), factory: false, hold: false,
  })],
  [11303, Object.freeze({
    rid: "recWAZYeW0AjXRzfU", platform: "Instagram", type: "Instagram Reel",
    content: "recKTD3ZnQpNxxvgH", due: "2026-12-02T03:25:00.000Z",
    dispatch: null, review: "2026-11-26T13:25:45.977Z",
    final: "https://drive.google.com/file/d/1aot32dcUKhOXRLXRfbPGkfV32nDLVlbX/view",
    kick: 0, statuses: Object.freeze(["Ready to Schedule"]), factory: true, hold: true,
    factory_request: "c926cf36-e993-42c9-816c-b0366265641f",
    hold_set: "2026-11-25T04:00:14.449Z", hold_released: "2026-11-25T20:18:31.170Z",
  })],
  [11311, Object.freeze({
    rid: "recCypRwiZF4xHMgE", platform: "Facebook", type: "Facebook Story",
    content: "recKTD3ZnQpNxxvgH", due: "2026-11-29T19:21:00.000Z",
    dispatch: null, review: "2026-11-29T17:01:59.202Z",
    final: "https://drive.google.com/file/d/1Qe9x1SMEcYA2tqiZSIQO6kQ-Z6NAlSHo/view",
    kick: 0, statuses: Object.freeze(["Ready to Schedule"]), factory: true, hold: true,
    factory_request: "45cd739a-9cdb-4e1a-bd04-6a96c2e1168e",
    hold_set: "2026-11-25T04:00:21.611Z", hold_released: "2026-11-29T16:58:19.650Z",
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

export function miamiPastDueMaeQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const ids = MIAMI_PAST_DUE_IDS.map(encodeURIComponent).join(",");
  // Hold reason may still be set on released Metromover rows; the evidence gate
  // accepts only the exact released authority fingerprint and the write clears it.
  return "platform_outputs?airtable_record_id=in.(" + ids + ")"
    + "&test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=5";
}

/** Live fingerprint gate for the five owner-directed Miami Past Due outputs. */
export function miamiPastDueMaeEvidence(entry, nowMs = Date.now()) {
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
  if (row.published_at || row.platform_post_url || row.test_run_id) return null;
  if (bag[MIAMI_PAST_DUE_RECEIPT]) return null;
  if (REMOTE.some((name) => has(fields[name]) || has(bag[name]))) return null;
  if (response(row.platform_publish_response) || response(row.platform_publish_response_text)) return null;
  if (has(bag.Publish_Error_Stage) || has(bag.Publish_Error_Message) || has(fields.Publish_Error_Stage) || has(fields.Publish_Error_Message)) return null;
  if (Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) !== 0) return null;
  const kick = Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0) || 0;
  if (kick !== exact.kick) return null;
  if (has(fields.Studio_Publish_Dispatch_Note) || has(bag.Studio_Publish_Dispatch_Note)) return null;
  if (!same(row.scheduled_post_date, exact.due)) return null;
  if (!Number.isFinite(nowMs) || ms(row.scheduled_post_date) > nowMs) return null;
  if (!same(bag.Review_Decision_At || fields.Review_Decision_At, exact.review)) return null;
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
    if (factory.authority !== "supabase" || factory.published !== false || factory.scheduled !== true) return null;
    if (!same(factory.approved_at, exact.review) || !same(factory.scheduled_for, exact.due)) return null;
  } else if (factory) {
    return null;
  }

  if (exact.hold) {
    if (row.publish_hold_reason !== MIAMI_AUTHORITY_HOLD) return null;
    if (!same(row.publish_hold_set_at, exact.hold_set)) return null;
    if (!same(row.publish_hold_released_at, exact.hold_released)) return null;
    if (!(ms(row.publish_hold_released_at) > ms(row.publish_hold_set_at))) return null;
  } else if (row.publish_hold_reason) {
    return null;
  }

  return {
    kind: "miami_allowlisted",
    clear_stale_hold: exact.hold === true,
    reset_publish_status: String(row.publish_status) === "Publishing",
    factory_request_id: exact.factory ? exact.factory_request : null,
    receipt: {
      version: "miami-past-due-mae-v1",
      state: "seed",
      owner_directive: "owner_chat_resolve_miami_past_due_2026-12-05",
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
      final_file_url: exact.final,
      factory_request_id: exact.factory ? exact.factory_request : null,
      historical_nonpublication_proved: false,
      provider_disposition: "no_saved_remote_or_native_response",
      prior_graph_audit: exact.kick === 2 ? "p1-2340-miami-ig-reels-2026-11-21-empty-candidates" : null,
    },
  };
}
