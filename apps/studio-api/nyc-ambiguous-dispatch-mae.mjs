/**
 * Exact NYC Past Due videos that match triage group T
 * (historical_hold_note_missing_candidate / ambiguous_dispatch):
 * kick=1, blank note, Dispatch_At within 30s of Review_Decision_At, no remotes.
 *
 * Owner chat on 2026-12-05 directed resolve of the four Home Past Due rows.
 * This path only MAE-reschedules and clears the ambiguous dispatch stamp.
 * It never calls a provider and never fabricates a Factory approval receipt.
 */
export const NYC_AMBIGUOUS_DISPATCH_RECEIPT = "Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1";
export const NYC_AMBIGUOUS_DISPATCH_IDS = Object.freeze([
  "recZ4N4wlmbX4AIOa",
  "recb8w8x9xnZSeSIp",
  "reckQsaFvpCaYssCC",
  "reckGYeM93u3vGchi",
]);

const PROFILE = "recgtK8Z7eNADNtVy";
const EXACT = Object.freeze(new Map([
  [7841, Object.freeze({
    rid: "recZ4N4wlmbX4AIOa", platform: "Instagram", type: "Instagram Reel",
    content: "recERUh2cykIOpXrY", due: "2026-12-04T16:30:00.000Z",
    dispatch: "2026-10-20T17:20:08.419Z", review: "2026-10-20T17:20:03.476Z",
    final: "https://drive.google.com/file/d/1QFchjA2EFeq5rIEf6biVTlDLMue1Ls3w/view",
  })],
  [7849, Object.freeze({
    rid: "recb8w8x9xnZSeSIp", platform: "Instagram", type: "Instagram Reel",
    content: "rec9WOj2HBB0WSE5A", due: "2026-12-03T21:30:00.000Z",
    dispatch: "2026-10-20T17:17:17.972Z", review: "2026-10-20T17:17:14.073Z",
    final: "https://drive.google.com/file/d/1rb1DpaHZQOSANzyLiANFTV-24czm5HHV/view",
  })],
  [7851, Object.freeze({
    rid: "reckQsaFvpCaYssCC", platform: "YouTube", type: "YouTube Short",
    content: "rec9WOj2HBB0WSE5A", due: "2026-12-02T10:30:00.000Z",
    dispatch: "2026-10-20T17:20:00.756Z", review: "2026-10-20T17:19:44.128Z",
    final: "https://drive.google.com/file/d/1rb1DpaHZQOSANzyLiANFTV-24czm5HHV/view",
  })],
  [7869, Object.freeze({
    rid: "reckGYeM93u3vGchi", platform: "Facebook", type: "Facebook Reel",
    content: "recBy944iD464It3Q", due: "2026-12-03T16:30:00.000Z",
    dispatch: "2026-10-20T17:21:05.138Z", review: "2026-10-20T17:21:00.938Z",
    final: "https://drive.google.com/file/d/1Nk2yo9lMOlWStGSMo1sIk9xfLJdsC3nl/view",
  })],
]));

const REMOTE = [
  "Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
  "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID",
  "IG_Story_Container_ID", "IG_Story_Post_ID", "Instagram_Reel_Container_ID",
  "TikTok_Draft_Publish_ID", "FB_Slideshow_Meta_Video_ID",
];

const ms = (value) => Date.parse(String(value || ""));
const same = (a, b) => Number.isFinite(ms(a)) && ms(a) === ms(b);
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

export function nycAmbiguousDispatchQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const ids = NYC_AMBIGUOUS_DISPATCH_IDS.map(encodeURIComponent).join(",");
  return "platform_outputs?airtable_record_id=in.(" + ids + ")"
    + "&test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
    + "&scheduled_post_date=lte." + due
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=4";
}

/** Live fingerprint gate for the four owner-directed NYC Past Due videos. */
export function nycAmbiguousDispatchEvidence(entry, nowMs = Date.now()) {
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
  if (!["Ready to Schedule", "Ready to Publish"].includes(String(row.publish_status || ""))) return null;
  if (row.published_at || row.platform_post_url || row.publish_hold_reason || row.test_run_id) return null;
  if (bag.SM_Factory_Supabase_Approval_Receipt || bag[NYC_AMBIGUOUS_DISPATCH_RECEIPT]) return null;
  if (REMOTE.some((name) => has(fields[name]) || has(bag[name]))) return null;
  if (response(row.platform_publish_response) || response(row.platform_publish_response_text)) return null;
  if (has(bag.Publish_Error_Stage) || has(bag.Publish_Error_Message) || has(fields.Publish_Error_Stage) || has(fields.Publish_Error_Message)) return null;
  if (Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) !== 0) return null;
  if (Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0) !== 1) return null;
  if (has(fields.Studio_Publish_Dispatch_Note) || has(bag.Studio_Publish_Dispatch_Note)) return null;
  if (!same(row.scheduled_post_date, exact.due)) return null;
  if (!Number.isFinite(nowMs) || ms(row.scheduled_post_date) > nowMs) return null;
  if (!same(bag.Studio_Publish_Dispatch_At || fields.Studio_Publish_Dispatch_At, exact.dispatch)) return null;
  if (!same(bag.Review_Decision_At || fields.Review_Decision_At, exact.review)) return null;
  const dispatch = ms(exact.dispatch);
  const review = ms(exact.review);
  if (!(dispatch >= review && dispatch - review <= 30000)) return null;
  if (has(row.studio_scheduled_at) && !same(row.studio_scheduled_at, exact.due)) return null;
  if (row.platform === "YouTube" && has(row.youtube_scheduled_publish_at)
      && !same(row.youtube_scheduled_publish_at, exact.due)) return null;
  return {
    kind: "allowlisted",
    receipt: {
      version: "nyc-ambiguous-dispatch-mae-v1",
      state: "seed",
      owner_directive: "owner_chat_resolve_2026-12-05",
      output_record_id: exact.rid,
      output_number: Number(row.output_number),
      profile_record_id: PROFILE,
      platform: exact.platform,
      output_type: exact.type,
      content_item_id: exact.content,
      original_scheduled_at: exact.due,
      original_approval_at: exact.review,
      original_dispatch_at: exact.dispatch,
      final_file_url: exact.final,
      historical_nonpublication_proved: false,
      provider_disposition: "no_saved_remote_or_native_response",
    },
  };
}
