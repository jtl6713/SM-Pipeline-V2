/**
 * Exact All-Profiles Home Past Due rows (owner chat 2026-12-05):
 *   LA Instagram Reel 6686 @ 16:30Z
 *   LA YouTube Short 6777 @ 19:30Z
 *   LA Instagram Story 6325 @ 19:40Z (active AP1-IGS Publishing scratch — scrub then MAE)
 *   Miami Facebook Story 5988 @ 16:30Z
 *   Miami Instagram Story 7265 @ 21:40Z (AP1-IGS Publishing scratch — same class as 6325)
 *   NYC Instagram Story 7697 @ 21:40Z (AP1-IGS Publishing scratch — same class as 6325)
 *
 * Soft-scratch MAE correctly refuses 7265/7697 (live IG_Story_Container_ID +
 * target=AP1-IGS-POLL note). This allowlist scrubs that stale Publishing
 * scratch and books the next slot — schedule-only, no provider replay.
 *
 * Schedule-only MAE. No provider calls. No fabricated Factory receipts.
 * 6686/5988 sit behind the initial-publish fence; allowlisted evidence may
 * book through that fence because this path never starts a provider send.
 */
export const LA_MIAMI_PAST_DUE_RECEIPT = "Studio_LA_Miami_Past_Due_MAE_Receipt_v1";
export const LA_MIAMI_PAST_DUE_IDS = Object.freeze([
  "recOYtHNRakWOu8ZT", // LA 6686
  "recCoWqBGxvTPvZfm", // LA 6777
  "reczrPYhxyLKkip6k", // LA 6325
  "recLKGQq64tzMfpEb", // Miami 5988
  "recneirvKhrqDRtiZ", // Miami 7265
  "receHiNiRHqlZkGK6", // NYC 7697
]);

const LA = "recF7UAn0LkMZZrWZ";
const MIAMI = "recpNlNn6U6eq0M9r";
const NYC = "recgtK8Z7eNADNtVy";

const EXACT = Object.freeze(new Map([
  [6686, Object.freeze({
    rid: "recOYtHNRakWOu8ZT", profile: LA, platform: "Instagram", type: "Instagram Reel",
    content: "recSqxmusuixEohFk", due: "2026-12-05T16:30:00.000Z",
    dispatch: null, review: null, note: "", kick: 0, attempts: 0, ig_story: "", ig_status: "",
    final: "https://drive.google.com/file/d/11C4hbr2-OimmaBKUe_HQRsv1eLlMIH8d/view",
    statuses: Object.freeze(["Ready to Schedule"]),
    studio_scheduled: true, clear_remotes: false, reset_status: false,
  })],
  [6777, Object.freeze({
    rid: "recCoWqBGxvTPvZfm", profile: LA, platform: "YouTube", type: "YouTube Short",
    content: "recPkjvUJWKH6uQZr", due: "2026-12-05T19:30:00.000Z",
    dispatch: "2026-10-19T23:18:13.699Z", review: "2026-10-19T23:18:02.409Z", note: "",
    kick: 1, attempts: 0, ig_story: "", ig_status: "",
    final: "https://drive.google.com/file/d/13PxkiLrSM0UThGF-lMu-M_PiYSujTj4D/view",
    statuses: Object.freeze(["Ready to Schedule"]),
    studio_scheduled: false, clear_remotes: false, reset_status: false,
  })],
  [6325, Object.freeze({
    rid: "reczrPYhxyLKkip6k", profile: LA, platform: "Instagram", type: "Instagram Story",
    content: "rec3AMY7MAQS5a9ai", due: "2026-12-05T19:40:00.000Z",
    dispatch: "2026-12-05T19:43:25.723Z", review: "2026-10-19T20:08:21.144Z",
    note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
    kick: 2, attempts: 1, ig_story: "18130229137917943", ig_status: "Publishing",
    final: "https://drive.google.com/file/d/1G3BomwYsALwUXE5oVaaxKL09HGb_h4XM/view",
    statuses: Object.freeze(["Ready to Publish"]),
    studio_scheduled: true, clear_remotes: true, reset_status: true,
  })],
  [5988, Object.freeze({
    rid: "recLKGQq64tzMfpEb", profile: MIAMI, platform: "Facebook", type: "Facebook Story",
    content: "recv3vjgrbPFIqdLL", due: "2026-12-05T16:30:00.000Z",
    dispatch: null, review: null, note: "", kick: 0, attempts: 0, ig_story: "", ig_status: "",
    final: "https://drive.google.com/file/d/1g6XsCbBn3Rs0NPxWnJs2iJaBHa4kjyY5/view",
    statuses: Object.freeze(["Ready to Schedule"]),
    studio_scheduled: true, clear_remotes: false, reset_status: false,
  })],
  [7265, Object.freeze({
    rid: "recneirvKhrqDRtiZ", profile: MIAMI, platform: "Instagram", type: "Instagram Story",
    content: "rec96EbVxIuK1ECwc", due: "2026-12-05T21:40:00.000Z",
    dispatch: "2026-12-05T21:44:24.954Z", review: "2026-10-20T14:27:11.163Z",
    note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
    kick: 2, attempts: 1, ig_story: "18119889413139610", ig_status: "Publishing",
    final: "https://drive.google.com/file/d/1cEtOYtKx4hGQvcxdyTushzugXEfRwkZE/view",
    statuses: Object.freeze(["Ready to Publish"]),
    studio_scheduled: true, clear_remotes: true, reset_status: true,
  })],
  [7697, Object.freeze({
    rid: "receHiNiRHqlZkGK6", profile: NYC, platform: "Instagram", type: "Instagram Story",
    content: "recaTl3LJCJJKG0Fw", due: "2026-12-05T21:40:00.000Z",
    dispatch: "2026-12-05T21:42:33.662Z", review: "2026-10-20T21:05:52.712Z",
    note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
    kick: 2, attempts: 1, ig_story: "18137435632783117", ig_status: "Publishing",
    final: "https://drive.google.com/file/d/1S1XF4K-zVco60Umnxpzwo4vRFGinOCOj/view",
    statuses: Object.freeze(["Ready to Publish"]),
    studio_scheduled: true, clear_remotes: true, reset_status: true,
  })],
]));

const FOREIGN_REMOTE = [
  "Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
  "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID",
  "IG_Story_Post_ID", "Instagram_Reel_Container_ID",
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

export function laMiamiPastDueMaeQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const ids = LA_MIAMI_PAST_DUE_IDS.map(encodeURIComponent).join(",");
  return "platform_outputs?airtable_record_id=in.(" + ids + ")"
    + "&test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
    + "&scheduled_post_date=lte." + due
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=6";
}

export function laMiamiPastDueMaeEvidence(entry, nowMs = Date.now()) {
  const row = entry?.row;
  const bag = bagOf(entry);
  const fields = entry?.record?.fields || {};
  const exact = EXACT.get(Number(row?.output_number));
  if (!row || !exact || entry?.profileId !== exact.profile) return null;
  if (row.airtable_record_id !== exact.rid || entry?.record?.id !== exact.rid) return null;
  if (row.platform !== exact.platform || row.platform_output_type !== exact.type) return null;
  if (row.content_item_airtable_id !== exact.content) return null;
  if (row.render_status !== "Rendered" || row.final_file_url !== exact.final) return null;
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true || row.publish_method !== "Automated") return null;
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") return null;
  if (!exact.statuses.includes(String(row.publish_status || "")) &&
      !(Number(row.output_number)===6325 && bag[LA_MIAMI_PAST_DUE_RECEIPT] &&
        row.publish_status==="Ready to Schedule")) return null;
  if (row.published_at || row.platform_post_url || row.test_run_id || row.publish_hold_reason) return null;
  if (bag[LA_MIAMI_PAST_DUE_RECEIPT]) {
    // #4038: the first 6325 move missed again because its main Reel moved to
    // February. Only the exact committed prior move may be rebooked; archive
    // all prior attempt evidence, never erase another remote or approve media.
    const prior=bag[LA_MIAMI_PAST_DUE_RECEIPT], q=bag.Studio_3096_Historical_Qualification;
    const due="2026-12-05T20:03:00.000Z";
    if (Number(row.output_number)!==6325 || row.publish_status!=="Ready to Schedule" ||
        prior.state!=="committed" || prior.output_record_id!==exact.rid || prior.profile_record_id!==LA ||
        prior.original_ig_story_container_id!=="18130229137917943" ||
        !same(prior.scheduled_for,due) || !same(row.scheduled_post_date,due) || !same(row.studio_scheduled_at,due) ||
        nowMs<ms(due) || !Number.isFinite(nowMs) || row.publish_hold_set_at || row.publish_hold_released_at ||
        bag.SM_Factory_Supabase_Approval_Receipt ||
        FOREIGN_REMOTE.some(k=>has(fields[k])||has(bag[k])) ||
        ["IG_Story_Container_ID","IG_Story_Status","Publish_Locked_By","Publish_Locked_At","IG_Story_Locked_By","IG_Story_Locked_At","Publish_Error_Stage","Publish_Error_Message","Studio_Publish_Dispatch_Note","Studio_Publish_Dispatch_At"].some(k=>has(fields[k])||has(bag[k])) ||
        Number(fields.Publish_Attempt_Count??bag.Publish_Attempt_Count??0)!==0 ||
        Number(fields.Studio_Publish_Dispatch_Count??bag.Studio_Publish_Dispatch_Count??0)!==0 ||
        response(row.platform_publish_response)||response(row.platform_publish_response_text) ||
        !same(bag.Review_Decision_At||fields.Review_Decision_At,exact.review) ||
        q?.output_record_id!==exact.rid || q?.profile_record_id!==LA ||
        q?.workflow_run!=="47390733184" || q?.media?.final_file_url!==exact.final ||
        q?.media?.studio_preview_url!==row.studio_preview_url ||
        q?.technical?.full_decode!==true || q?.technical?.source_ownership!==true ||
        q?.technical?.geometry_duration_audio!==true || q?.technical?.original_approved_revision!==true) return null;
    return {kind:"la_miami_allowlisted",repeat_companion:true,
      receipt:{...prior,state:"seed",original_scheduled_at:due,prior_mae_receipt:prior,
        owner_directive:"owner_chat_resolve_4038_2026-12-05",companion_record_id:"rechL1SjXCqTUQRzT",
        provider_disposition:"calendar_move_only_prior_container_preserved_in_receipt",
        provider_retry_authorized:false}};
  }
  if (FOREIGN_REMOTE.some((name) => has(fields[name]) || has(bag[name]))) return null;
  const igStory = String(fields.IG_Story_Container_ID ?? bag.IG_Story_Container_ID ?? "").trim();
  if ((exact.ig_story || "") !== igStory) return null;
  const igStatus = String(fields.IG_Story_Status ?? bag.IG_Story_Status ?? "").trim();
  if ((exact.ig_status || "") !== igStatus) return null;
  if (response(row.platform_publish_response) || response(row.platform_publish_response_text)) return null;
  if (has(bag.Publish_Error_Stage) || has(bag.Publish_Error_Message)
      || has(fields.Publish_Error_Stage) || has(fields.Publish_Error_Message)) return null;
  if (Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) !== exact.attempts) return null;
  const kick = Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0) || 0;
  if (kick !== exact.kick) return null;
  const note = String(fields.Studio_Publish_Dispatch_Note ?? bag.Studio_Publish_Dispatch_Note ?? "").trim();
  if ((exact.note || "") !== note) return null;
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
  if (exact.studio_scheduled) {
    if (!same(row.studio_scheduled_at, exact.due)) return null;
  } else if (has(row.studio_scheduled_at)) {
    return null;
  }
  if (bag.SM_Factory_Supabase_Approval_Receipt || fields.SM_Factory_Supabase_Approval_Receipt) return null;

  return {
    kind: "la_miami_allowlisted",
    clear_stale_hold: false,
    clear_stale_remotes: exact.clear_remotes === true,
    reset_publish_status: exact.reset_status === true,
    factory_request_id: null,
    receipt: {
      version: "la-miami-past-due-mae-v1",
      state: "seed",
      owner_directive: "owner_chat_resolve_all_profiles_past_due_2026-12-05",
      output_record_id: exact.rid,
      output_number: Number(row.output_number),
      profile_record_id: exact.profile,
      platform: exact.platform,
      output_type: exact.type,
      content_item_id: exact.content,
      original_scheduled_at: exact.due,
      original_approval_at: exact.review,
      original_dispatch_at: exact.dispatch,
      original_dispatch_count: exact.kick,
      original_dispatch_note: exact.note || "",
      original_ig_story_container_id: exact.ig_story || "",
      original_ig_story_status: exact.ig_status || "",
      final_file_url: exact.final,
      historical_nonpublication_proved: false,
      provider_disposition: exact.clear_remotes
        ? "stale_provider_scratch_cleared_without_confirmed_publication"
        : "no_saved_remote_or_native_response",
    },
  };
}
