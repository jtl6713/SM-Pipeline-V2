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
  "recO9rgm7IHHqVVZx",
  "rec99SXAXwxbqT7Mz",
  "recLKGQq64tzMfpEb",
  "recOYtHNRakWOu8ZT",
  "recNodOWl46u3DttX",
  "rec2ZkAwEZgbu1OrK",
]);

const PROFILE = "recgtK8Z7eNADNtVy";
const EXACT = Object.freeze(new Map([
  [5988, Object.freeze({
  "rid": "recLKGQq64tzMfpEb",
  "profile": "recpNlNn6U6eq0M9r",
  "platform": "Facebook",
  "type": "Facebook Story",
  "content": "recv3vjgrbPFIqdLL",
  "due": "2026-12-05T16:30:00.000Z",
  "dispatch": null,
  "review": null,
  "final": "https://drive.google.com/file/d/1g6XsCbBn3Rs0NPxWnJs2iJaBHa4kjyY5/view",
  "preview": "https://media.chicagoshining.com/studio/previews/recuGIs7y4EvrrFXj/jobs/job-20261018103435-24a6dd40.mp4",
  "scheduleMiss": "zero_dispatch"
})],
  [6686, Object.freeze({
  "rid": "recOYtHNRakWOu8ZT",
  "profile": "recF7UAn0LkMZZrWZ",
  "platform": "Instagram",
  "type": "Instagram Reel",
  "content": "recSqxmusuixEohFk",
  "due": "2026-12-05T16:30:00.000Z",
  "dispatch": null,
  "review": null,
  "final": "https://drive.google.com/file/d/11C4hbr2-OimmaBKUe_HQRsv1eLlMIH8d/view",
  "preview": "https://media.chicagoshining.com/studio/previews/rec0Xrok8VFFhgup1/jobs/job-20261019214056-6f32ab52.mp4",
  "scheduleMiss": "zero_dispatch"
})],
  [7234, Object.freeze({
  "rid": "recNodOWl46u3DttX",
  "profile": "recpNlNn6U6eq0M9r",
  "platform": "YouTube",
  "type": "YouTube Short",
  "content": "recBoQuomXt7Y2C9L",
  "due": "2026-12-05T16:30:00.000Z",
  "dispatch": "2026-10-20T14:29:02.846Z",
  "review": "2026-10-20T14:28:36.445Z",
  "prep": "2026-10-20T14:28:49.000Z",
  "final": "https://drive.google.com/file/d/1AgkinsKx62c2ZTCBHR_rQMBuQTkDTDjO/view",
  "preview": "https://media.chicagoshining.com/studio/previews/recxKZx9DEk7iHFBF/jobs/job-20261020015128-4662535d.mp4",
  "scheduleMiss": "yt0_handoff_not_due"
})],
  [8029, Object.freeze({
  "rid": "rec2ZkAwEZgbu1OrK",
  "profile": "recT2rbKX3MF7cVFU",
  "platform": "YouTube",
  "type": "YouTube Short",
  "content": "recx2Js7iICHdDOaK",
  "due": "2026-12-05T17:30:00.000Z",
  "dispatch": "2026-10-22T02:02:54.477Z",
  "review": "2026-10-22T02:02:42.032Z",
  "prep": "2026-10-22T02:02:48.000Z",
  "final": "https://drive.google.com/file/d/1iBkUIqgQnUz9djPsR9qv1j_ScSoq-Lol/view",
  "preview": "https://media.chicagoshining.com/studio/previews/recHHPdClKLmVesFE/jobs/job-20261021071432-0cc67ac1.mp4",
  "scheduleMiss": "yt0_handoff_not_due"
})],
  [1768, Object.freeze({
    rid: "recO9rgm7IHHqVVZx", platform: "Instagram", type: "Instagram Reel",
    content: "recQToNQy4CcfFq5l", due: "2026-12-05T16:30:00.000Z",
    dispatch: null, review: "2026-10-06T12:44:00.000Z",
    final: "https://drive.google.com/file/d/1_wt4iX8qD3l_nGXyXuSMBkWDPcgwUtrB/view",
    preview: "https://media.chicagoshining.com/studio/previews/recO9rgm7IHHqVVZx/current.mp4",
    scheduleMiss: "zero_dispatch",
  })],
  [7592, Object.freeze({
    rid: "rec99SXAXwxbqT7Mz", platform: "YouTube", type: "YouTube Short",
    content: "recCCGDX5BGH8KoGB", due: "2026-12-05T16:30:00.000Z",
    dispatch: "2026-10-20T20:59:14.662Z", review: "2026-10-20T20:59:02.688Z",
    final: "https://drive.google.com/file/d/1EYQwEf7EKzmmAjlCbdPlP05K1lmD3j6T/view",
    preview: "https://media.chicagoshining.com/studio/previews/rec9Aimwz4BrUcC0c/jobs/job-20261020035457-12398606.mp4",
    scheduleMiss: "yt0_handoff_not_due",
  })],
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
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=10";
}

/** Live fingerprint gate for the four owner-directed NYC Past Due videos. */
export function nycAmbiguousDispatchEvidence(entry, nowMs = Date.now()) {
  const row = entry?.row;
  const bag = bagOf(entry);
  const fields = entry?.record?.fields || {};
  const exact = EXACT.get(Number(row?.output_number));
  if (!row || !exact || entry?.profileId !== (exact.profile || PROFILE)) return null;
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
  const attempts = Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0);
  const kick = Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0);
  const note = String(fields.Studio_Publish_Dispatch_Note || bag.Studio_Publish_Dispatch_Note || "").trim();
  if (exact.scheduleMiss) {
    if (row.publish_hold_set_at || row.publish_hold_released_at || row.studio_preview_url !== exact.preview) return null;
    for (const name of ["Publish_Locked_At","Publish_Locked_By","YouTube_Upload_Started_At","YouTube_Upload_Completed_At","YouTube_Published_At","YouTube_Error_Message","YouTube_Processing_Failure_Reason","YouTube_Rejection_Reason","YouTube_Processing_Status","YouTube_Upload_Progress_Percent","YouTube_Processing_Progress_Percent","Platform_Publish_Status_URL","Manual_Published_URL"])
      if (has(fields[name]) || has(bag[name])) return null;
    if (exact.scheduleMiss === "zero_dispatch") {
      if (attempts !== 0 || kick !== 0 || note || has(fields.Studio_Publish_Dispatch_At) || has(bag.Studio_Publish_Dispatch_At) || has(row.publish_asset_url)) return null;
    } else {
      // Exact Oct 20 preparation / not-due skip, not a native YouTube upload.
      // Preserve the original counters and disposition in the receipt; never
      // erase a saved provider job or response, or authorize a provider retry.
      if (![0,2].includes(attempts) || kick !== 1 || !["","skipped: youtube_handoff_not_due"].includes(note)) return null;
      if (row.publish_asset_url !== exact.preview || row.youtube_stage !== "YT1"
          || (fields.YouTube_Upload_Status || bag.YouTube_Upload_Status) !== "Ready"
          || (fields.YouTube_Package_Status || bag.YouTube_Package_Status) !== "Ready"
          || !same(fields.Publish_Started_At || bag.Publish_Started_At,(exact.prep || "2026-10-20T20:59:08.000Z"))
          || !same(fields.Last_Publish_Attempt_At || bag.Last_Publish_Attempt_At,(exact.prep || "2026-10-20T20:59:08.000Z"))) return null;
      if (response(fields.YouTube_Response_JSON) || response(bag.YouTube_Response_JSON)) {
        let raw=fields.YouTube_Response_JSON || bag.YouTube_Response_JSON;
        try { if (typeof raw==="string") raw=JSON.parse(raw); } catch { return null; }
        if (!raw || raw.prepared_by!=="YT0" || raw.source_url!==exact.final || !same(raw.prepared_at,(exact.prep || "2026-10-20T20:59:08.000Z")) || Object.keys(raw).some(k=>!["prepared_by","source_url","prepared_at"].includes(k))) return null;
      }
    }
  } else if (attempts !== 0 || kick !== 1 || note) return null;
  if (!same(row.scheduled_post_date, exact.due)) return null;
  if (!Number.isFinite(nowMs) || ms(row.scheduled_post_date) > nowMs) return null;
  if (exact.dispatch !== null && !same(bag.Studio_Publish_Dispatch_At || fields.Studio_Publish_Dispatch_At, exact.dispatch)) return null;
  if (exact.profile) {
    const q=bag.Studio_3096_Historical_Qualification;
    const t=q?.technical;
    if (q?.version !== "3096-historical-qualification-v1" || q.output_record_id !== exact.rid ||
        q.profile_record_id !== exact.profile || !same(q.original_scheduled_at,exact.due) ||
        q.media?.final_file_url !== exact.final || q.media?.studio_preview_url !== exact.preview ||
        t?.full_decode !== true || t?.source_ownership !== true || t?.geometry_duration_audio !== true ||
        t?.original_approved_revision !== true || !Array.isArray(t.sha256) || !t.sha256.length ||
        t.sha256.some(h=>!/^[a-f0-9]{64}$/.test(h)) ||
        !Number.isFinite(ms(q.original_approval_at)) ||
        (exact.review && !same(q.original_approval_at,exact.review)) ||
        (has(bag.Review_Decision_At || fields.Review_Decision_At) && !same(bag.Review_Decision_At || fields.Review_Decision_At,q.original_approval_at))) return null;
  } else if (!same(bag.Review_Decision_At || fields.Review_Decision_At, exact.review)) return null;
  const dispatch = ms(exact.dispatch);
  const review = ms(exact.review);
  if (exact.dispatch !== null && !(dispatch >= review && dispatch - review <= 30000)) return null;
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
      profile_record_id: exact.profile || PROFILE,
      platform: exact.platform,
      output_type: exact.type,
      content_item_id: exact.content,
      original_scheduled_at: exact.due,
      original_approval_at: exact.review || bag.Studio_3096_Historical_Qualification?.original_approval_at,
      original_dispatch_at: exact.dispatch,
      final_file_url: exact.final,
      historical_nonpublication_proved: false,
      provider_disposition: exact.scheduleMiss || "no_saved_remote_or_native_response",
      ...(exact.scheduleMiss ? { original_dispatch_count: kick, original_native_attempt_count: attempts,
        original_dispatch_note: note, ...(exact.profile ? { home_census_run:"47531040898", home_census_job:"145769082423", qualification_run:bag.Studio_3096_Historical_Qualification?.workflow_run } : {lane_fence_audit_run:"47545030645"}),
        provider_retry_authorized: false,
        ...(!exact.profile && exact.scheduleMiss === "yt0_handoff_not_due" ? { archive_preparation_attempt_count: 2,
          archive_dispatch_note: "skipped: youtube_handoff_not_due" } : {}) } : {}),
    },
  };
}
