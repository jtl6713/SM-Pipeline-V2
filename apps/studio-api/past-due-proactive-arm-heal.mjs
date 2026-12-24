import {withOverdueExecutionFence,overdueNativeFenceEnabled,INTERRUPTED_AFTER_MS} from './recovery-overdue-execution-fence.mjs';
import {readHistoricalPastDuePriority,historicalPastDueRank} from "./recovery-past-due-handoff.mjs";
import {fbPhotoRequiresReconciliation} from "./fb-photo-reconciliation.mjs";
import { scanDashboardOutputs, makeDashboardRowCache } from "./home-dashboard-delta-scan.mjs";
import {withSupabaseEgressLane} from "./supabase-egress-sample.mjs";
/**
 * Past-due schedule-only arming for shapes predue weed could not finish before tip.
 *
 * 1) ready_to_schedule_armed — Approved + due + CDN/media still Ready to Schedule
 *    → Ready to Publish (LA 6835/6839 class after MAE rebook).
 * 2) ig_reel_container_poll — Publishing + RESCUE_SKIP + container_in_progress WITH
 *    Platform_Media_ID → clear RESCUE_SKIP so IG orch can poll (11419/11458/11476).
 * 3) ig_carousel_ap1c_not_due — due carousel Assets Ready / Retry Pending with a
 *    future typed/bag IG_Carousel_Next_Retry_At → clear so AP1C can run (Home 16).
 * 4) tiktok_photo_video_misroute — TikTok Photo Set/Slideshow stamped Draft_Type=Video
 *    (duration_check Failed) → rearm Photo Carousel and clear failed draft publish id.
 * 5) ig_story_media_publish_fatal — Story container FINISHED then media_publish Fatal
 *    (often asset >60s, CHI 11148) → clear container, rebook +24h, stop storming AP1-IGS.
 * 6) fb_photo_render_clip_list_object — typed render_clip_list is {clips:[…]} not an
 *    array → FB0 native preflight parks Ready for Assets forever (NYC 10066).
 * 7) tiktok_video_drive_pub_cdn_preview — TT Video with Drive publish_asset_url but
 *    CDN studio_preview_url → arm publish_asset_url to CDN + Ready for Assets.
 * 8) fb_photo_pending_finalize — Published Pending Finalize + Platform_Post_ID →
 *    mark eligible so FB3 cron/pulse can finalize (CHI/NYC 10847 class).
 * 9) fb_reel_video_ready_cdn — FB Reel past due with CDN/public MP4 still on
 *    Ready to Render / blank / Not Required → Video Ready (PD12 overnight reels).
 * 10) tiktok_email_handoff_manual — TT draft email already sent → park Manual Publish
 *     Required + Draft Delivered (Home excludes via email; NEVER stamp Published before
 *     operator pastes the live URL — premature Published blocks Studio URL entry).
 * 11) ig_story_container_poll_arm — IG Story past due with container id still Ready
 *     to Publish / Publishing → arm Publishing + retry so AP1-IGS-POLL can finish.
 * 12) FB Story with a saved media or post identity → preserve canonical status
 *     and defer to exact native remote verification; an upload is not publication.
 * 13) fb_story_cdn_preview_arm — FB Story past due with CDN studio_preview_url but
 *     blank/non-CDN Publish_Asset_URL → copy preview so FB-STORY-GRAPH admits (11463).
 * 14) fb_story_ready_to_schedule_cdn_arm — FB Story past due still Ready to Schedule
 *     with CDN on publish or preview and no Graph media id → Ready to Publish +
 *     auto_publish + Ready for Assets so FB-STORY-GRAPH can dispatch (10386).
 * 15) fb_photo_image_output_selected — FB Photo Set Ready for Assets missing typed
 *     Image_Output_Selected → set true so FB0 admits (10931).
 * 16) youtube_video_id_stage_catchup — YT Short with YouTube_Video_ID but stage still
 *     YT0/YT1 → advance to YT2 so YTS2/YTS3 can finalize (4947/7591).
 * 17) asset_hold_rebook — TikTok Needs Asset Repair / 9:16, blank FB Story media,
 *     FB Photo source_location_mismatch, native_gallery / facebook_not_ready,
 *     or IG_Carousel_Error_Message missing slides / RETRY-FENCED
 *     → rebook +24h (also sets studio_scheduled_at) (7878 / 9777 / 5437).
 * 18) fb_story_rtp_cdn_graph_arm — FB Story already Ready to Publish with CDN but
 *     blank/non-Ready-for-Assets FB status and no media id → auto_publish + Ready
 *     for Assets so FB-STORY-GRAPH admits (8025).
 * 19) tiktok_waiting_schedule_cdn_advance — TT Video Waiting for Schedule + CDN
 *     or Drive final → Ready for Assets (TTD0+; NEVER stamp Published)
 *     (8410 CDN; 10841 Drive-only). Runs before generic ready_to_schedule so
 *     RTP-only arms cannot strand Waiting-for-Schedule drafts.
 * 20) ig_reel_media_id_poll_arm — IG Reel past due with Platform_Media_ID still
 *     Ready to Publish → Publishing so orch polls (11614).
 * 21) youtube_package_ready_yt0_arm — YT Short past due with CDN/Drive package but
 *     blank YouTube_Video_ID → force YT0 + CDN publish URL for YTS dispatch
 *     (11207 / 7570).
 * 22) ig_carousel_ap0c_rearm — IG Carousel past due with children_ready=0 /
 *     Retry Pending / Not Created parent → Ready for Asset Prep so AP0C can run
 *     (10052 / 11047). Skipped when the carousel error is a hard slide hold.
 * 23) fb_photo_publishing_no_post — FB Photo Publishing (or FB status Publishing)
 *     with no Platform_Post_ID → Ready for Assets so FB0 can create.
 *     A photo that already has a post id stays on FB3.
 * 26) fb_photo_ids_ready — FB Photo past due with FB_Photo_IDs_JSON (complete distinct set) and
 *     no Platform_Post_ID, still on Ready for Assets / Ready for Photo Media →
 *     Photo Media Ready so FB2 publishes existing Meta photo objects (Miami 11043).
 *     Do not rewind to FB0 (that clears the id JSON).
 * 27) ig_story_still_only_hold — IG Story past due with only JPG/PNG CDN (no
 *     rendered teaser mp4) → rebook +24h. Create/poll of stills loops ERROR
 *     containers (9889/9639). Never stamp Published.
 * 28) IG Reel saved identity + ambiguous notes is owned by the exact provider
 *     reconciliation path. Never discard the identity or lift a safety hold
 *     merely because a note mentions ERROR or a preview is available.
 * 24) fb_story_counted_no_media — FB Story with a prior dispatch and no media id
 *     → Failed + remote verification pending. Do not replay Graph (7518/8256/8710/8815).
 *     Dispatch count 0 still takes a first send. A saved media id is not this arm.
 * 25) safety_hold_manual — a publish_hold_reason cannot auto-publish. Turn
 *     auto_publish off and leave the hold text. Home then treats it as a manual
 *     hold, not Past Due (11811 / 10835 / 11880). Never stamp Published.
 *     Saved Reel ambiguity is excluded from generic arming entirely.
 * 23) ig_story_rtp_cdn_create_arm — IG Story RTP/RTS + CDN, no container → copy
 *     CDN onto Publish_Asset_URL + auto_publish so AP1-IGS create admits
 *     (8269 / 10622). Also accepts Selected_Clip_1_URL CDN when preview blank
 *     (9889 overnight Story stills).
 * 24) fb_photo_blank_status_arm — FB Photo Set past due with clips but blank /
 *     non-Ready FB status → Ready for Assets + Image_Output_Selected (10927).
 * 25) tiktok_draft_delivered_manual — Draft Delivered + inbox draft id even when
 *     TikTok_Draft_Email_Sent_At lagged → Manual Publish Required (11615).
 * 29) ig_reel_cdn_preview_arm — IG Reel past due, Ready to Publish, no media id,
 *     blank/non-CDN Publish_Asset_URL, but a CDN video preview → copy that
 *     preview onto Publish_Asset_URL so AP1-IG create admits (12873). Never
 *     invent a URL and never stamp Published.
 *
 * Asset-hold rebook also covers native_ig_gallery_manifest_incomplete and
 * approved_manifest_source_invalid (claimed rebook without schedule move).
 *
 * Never calls Graph / Make. Never invents media.
 * Cron harden: raise scan/limit, prefer rows without receipts, isolate per-row
 * PATCH failures so one bad tip cannot starve the rest (zero-receipt class).
 * Must run on the guarded minute path — legacy light/heavy is unreachable while
 * WINDOWS_OUTAGE_GUARDED_SCHEDULER remains true.
 */
import { igStoryContainerIsDead } from "./past-due-guarded-finish.mjs";
import { supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";
import { FB_STORY_OWNER_RESEND_RECEIPT, releaseFbStoryOwnerResend } from "./fb-story-owner-resend.mjs";
import { predueRecoverableMediaUrl } from "./predue-hygiene.mjs";
import {
  normalizeTikTokDraftStatus,
  TIKTOK_EMAILED_DRAFT_STATUSES,
  tiktokOwnerHandoffSettled,
} from "./tiktok-emailed-handoff.mjs";

const TT_HANDOFF_DELIVERED = TIKTOK_EMAILED_DRAFT_STATUSES[0];
const TT_HANDOFF_STATUS_KEYS = Object.freeze(
  TIKTOK_EMAILED_DRAFT_STATUSES.map((status) => normalizeTikTokDraftStatus(status)),
);

export const PAST_DUE_PROACTIVE_ARM_RECEIPT = "Studio_Past_Due_Proactive_Arm_Heal_v1";

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

// Issue #5098: the minute scan used to transfer the whole error_messages bag
// (every historical receipt, ~15 KB per row) for ~125 rows to heal 0-3 of
// them. Transfer only the bag keys this heal and its imported helpers
// (igStoryContainerIsDead, predueRecoverableMediaUrl) read or write. Writes
// stay delta-only (pastDueArmErrorMessageDelta), so receipts that were not
// transferred are never erased. past-due-proactive-arm-heal.test.mjs fails if
// a bag key is read here without being listed.
export const PAST_DUE_ARM_BAG_KEYS = Object.freeze([
  "Clip_1_URL", "FB_Photo_IDs", "FB_Photo_IDs_JSON", "FB_Publish_Status",
  "FB_Slideshow_Meta_Video_ID", "FB_Slideshow_Public_URL", "FB_Slideshow_Status",
  "Final_File_ID", "Final_File_URL", "IG_Carousel_Children_JSON",
  "IG_Carousel_Children_Ready", "IG_Carousel_Children_Ready_Count",
  "IG_Carousel_Error_Message", "IG_Carousel_Next_Retry_At",
  "IG_Carousel_Parent_Container_ID", "IG_Carousel_Parent_ID",
  "IG_Carousel_Published_Media_ID", "IG_Carousel_Status", "IG_Story_Container_ID",
  "IG_Story_Error_Message", "IG_Story_Post_ID", "IG_Story_Response_JSON",
  "IG_Story_Status", "Image_Output_Selected", "Output_Notes", "Output_URL",
  "Platform_Media_ID", "Platform_Post_ID", "Public_MP4_URL", "Publish_Asset_URL",
  "Publish_Error_Message", "Publish_Error_Stage", "Publish_Locked_At",
  "Publish_Locked_By", "Publish_Next_Retry_At", "Publish_Started_At",
  "Selected_Clip_1_URL", "Selected_Clip_Count", "Staged_Public_MP4_URL",
  "Studio_Overdue_Evidence_Audit_20261120", "Studio_Past_Due_IG_Carousel_Stale_Children_v1",
  "Studio_Past_Due_Proactive_Arm_Heal_v1", "Studio_Preview_R2_Key",
  "Studio_Preview_URL", "Studio_Publish_Dispatch_At", "Studio_Publish_Dispatch_Count",
  "Studio_Publish_Dispatch_Note", "TikTok_Draft_Delivered_At",
  "TikTok_Draft_Email_Sent_At", "TikTok_Draft_Publish_ID", "TikTok_Draft_Response_JSON",
  "TikTok_Draft_Status", "TikTok_Draft_Type", "YouTube_Stage", "YouTube_Upload_Job_ID",
  "YouTube_Upload_Status", "YouTube_Video_ID", "Publish_Retry_Eligible",
  FB_STORY_OWNER_RESEND_RECEIPT,
]);

/** PostgREST projection of exactly PAST_DUE_ARM_BAG_KEYS, aliased b0..bN. */
export function pastDueArmBagSelect() {
  return PAST_DUE_ARM_BAG_KEYS.map((key, i) => `b${i}:error_messages->${key}`).join(",");
}

/** Rebuild the lean error_messages bag from the projected b0..bN columns. */
export function pastDueArmRowFromProjection(row) {
  if (!row || typeof row !== "object") return row;
  const out = { ...row };
  const bag = {};
  PAST_DUE_ARM_BAG_KEYS.forEach((key, i) => {
    const alias = `b${i}`;
    const value = out[alias];
    delete out[alias];
    // A missing key and a stored JSON null both arrive as null; every reader
    // here treats them alike, and the delta write never sees either.
    if (value !== null && value !== undefined) bag[key] = value;
  });
  out.error_messages = bag;
  return out;
}

/** Keys the arm changed on the lean scan bag. Unchanged historical receipts stay stored. */
export function pastDueArmErrorMessageDelta(before, after) {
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

function hasMedia(row, bag) {
  return Boolean(predueRecoverableMediaUrl(row, bag)
    || String(row.publish_asset_url || row.final_file_url || row.studio_preview_url || "").trim()
    || (row.selected_assets && typeof row.selected_assets === "object"
      && Object.keys(row.selected_assets).length));
}

function pastDueApprovedBase(row, nowMs) {
  if (!row || row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  return Number.isFinite(due) && due <= nowMs;
}

function futureRetryMs(row, bag) {
  const typed = Date.parse(String(row.ig_carousel_next_retry_at || ""));
  const bagRetry = Date.parse(String(bag.IG_Carousel_Next_Retry_At || bag.Publish_Next_Retry_At || ""));
  const pub = Date.parse(String(row.publish_next_retry_at || ""));
  return [typed, bagRetry, pub].filter((ms) => Number.isFinite(ms));
}

export function pastDueReadyToScheduleArmCandidate(row, nowMs = Date.now()) {
  if (fbPhotoRequiresReconciliation(row)) return false;
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_status || "").trim() !== "Ready to Schedule") return false;
  return hasMedia(row, bagOf(row));
}

export function pastDueIgReelContainerPollCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (!row || row.platform !== "Instagram") return false;
  if (!/Reel/i.test(String(row.platform_output_type || ""))) return false;
  if (String(row.publish_status || "").trim() !== "Publishing") return false;
  const bag = bagOf(row);
  if (!String(bag.Platform_Media_ID || row.platform_media_id || "").trim()) return false;
  const stage = String(bag.Publish_Error_Stage || row.publish_error_stage || "").trim();
  const msg = String(bag.Publish_Error_Message || row.publish_error_message || "").trim();
  const note = String(bag.Studio_Publish_Dispatch_Note || "").trim();
  // Live 11716/11668: orch wrote note "skipped: container_in_progress" with a
  // blank Publish_Error_Stage (no RESCUE_SKIP), so the old stage gate starved.
  if (/RESCUE_SKIP/i.test(stage) && /container_in_progress/i.test(msg)) return true;
  return /container_in_progress/i.test(`${msg} ${note}`);
}

/** AP1C is_due() trusts IG_Carousel_Next_Retry_At; a future stamp parks Assets Ready forever. */
export function pastDueIgCarouselAp1cNotDueCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Carousel/i.test(String(row.platform_output_type || row.format || ""))) return false;
  // Missing canonical slides stay a hard hold. Clearing next_retry just restarts AP1C.
  if (pastDueAssetHoldRebookCandidate(row, nowMs)) return false;
  const status = String(row.ig_carousel_status || bagOf(row).IG_Carousel_Status || "").trim();
  if (!/^(Assets Ready|Retry Pending)$/i.test(status)) return false;
  const retries = futureRetryMs(row, bagOf(row));
  return retries.some((ms) => ms > nowMs);
}

/** TikTok slideshow/photo package wrongly routed as Video → duration_check Failed. */
export function pastDueTikTokPhotoVideoMisrouteCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "TikTok") return false;
  const pot = String(row.platform_output_type || "");
  const format = String(row.format || "");
  const studio = String(row.studio_output_type || "");
  const photoShape = /Slideshow|Photo Set|Multi-Photo|Carousel/i.test(`${pot} ${format} ${studio}`);
  if (!photoShape) return false;
  const bag = bagOf(row);
  const draftType = String(row.tiktok_draft_type || bag.TikTok_Draft_Type || "").trim();
  if (!/^Video$/i.test(draftType)) return false;
  const err = `${bag.Publish_Error_Message || ""} ${bag.TikTok_Draft_Response_JSON || ""}`;
  const failed = String(row.publish_status || "") === "Failed"
    || /duration_check/i.test(err)
    || String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "") === "Retry Pending";
  return failed;
}

/**
 * IG Story uploaded FINISHED then media_publish returned Fatal — Meta rejected the
 * asset (duration/codec). Storming AP1-IGS recreates the same failure.
 */
export function pastDueIgStoryMediaPublishFatalCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Story/i.test(String(row.platform_output_type || ""))) return false;
  const bag = bagOf(row);
  const status = String(bag.IG_Story_Status || "").trim();
  if (!/^Failed$/i.test(status)) return false;
  const blob = `${bag.IG_Story_Error_Message || ""} ${bag.IG_Story_Response_JSON || ""} ${bag.Publish_Error_Message || ""}`;
  if (!/media_publish/i.test(blob) || !/Fatal/i.test(blob)) return false;
  return /FINISHED|Finished:\s*Media has been uploaded/i.test(blob)
    || Boolean(String(bag.IG_Story_Container_ID || "").trim());
}

/** Typed render_clip_list must be a clip array for FB0 native preflight. */
export function pastDueFbPhotoRenderClipListObjectCandidate(row, nowMs = Date.now()) {
  if (fbPhotoRequiresReconciliation(row)) return false;
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Photo Set|Multi-Image/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) {
    return false;
  }
  const fbStatus = String(row.fb_publish_status || bagOf(row).FB_Publish_Status || "").trim();
  if (!/^Ready for Assets$/i.test(fbStatus)) return false;
  const rcl = row.render_clip_list;
  if (!rcl || typeof rcl !== "object" || Array.isArray(rcl)) return false;
  const clips = rcl.clips || rcl.selected_clips;
  return Array.isArray(clips) && clips.length >= 2;
}

/** TikTok Video past due with Drive publish URL but usable CDN preview. */
export function pastDueTikTokVideoDrivePubCdnPreviewCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "TikTok") return false;
  if (!/Video/i.test(String(row.platform_output_type || row.studio_output_type || ""))) return false;
  const bag = bagOf(row);
  if (String(bag.TikTok_Draft_Email_Sent_At || "").trim()) return false;
  const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
  const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
  if (!/drive\.google\.com/i.test(pub)) return false;
  if (!/^https:\/\/media\.chicagoshining\.com\/.+\.mp4(\?|$)/i.test(preview)) return false;
  const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
  return !draft || /^(Ready for Assets|Retry Pending|Failed)?$/i.test(draft);
}

/** FB photo post already exists; finalize stuck Pending Finalize. */
export function pastDueFbPhotoPendingFinalizeCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  const bag = bagOf(row);
  const fbStatus = String(row.fb_publish_status || bag.FB_Publish_Status || "").trim();
  if (!/Published Pending Finalize/i.test(fbStatus)) return false;
  return Boolean(String(bag.Platform_Post_ID || bag.Platform_Media_ID || "").trim());
}

const FB_REEL_PROMOTE_FROM = new Set(["", "Ready to Render", "Not Required"]);

function fbReelPublicUrl(row, bag) {
  return String(
    bag.FB_Slideshow_Public_URL
    || row.publish_asset_url
    || bag.Publish_Asset_URL
    || row.studio_preview_url
    || bag.Studio_Preview_URL
    || row.final_file_url
    || "",
  ).trim();
}

/** FB Reel past due with hosted MP4 still parked before Video Ready. */
export function pastDueFbReelVideoReadyCdnCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Facebook Reel|Vertical Short Video/i.test(
    `${row.platform_output_type || ""} ${row.format || ""}`,
  )) return false;
  if (!/Reel/i.test(String(row.platform_output_type || "Facebook Reel"))) return false;
  const bag = bagOf(row);
  if (String(bag.Platform_Post_ID || bag.FB_Slideshow_Meta_Video_ID || "").trim()) return false;
  const status = String(bag.FB_Slideshow_Status || row.fb_slideshow_status || "").trim();
  if (!FB_REEL_PROMOTE_FROM.has(status)) return false;
  return /^https:\/\/media\.chicagoshining\.com\//i.test(fbReelPublicUrl(row, bag));
}

/**
 * TikTok inbox handoff already delivered — Home Past Due excludes via email
 * receipt or Draft Delivered + inbox draft id (11615 lagged email stamp).
 * Candidate for Manual Needed park only; never for premature Published.
 */
export function pastDueTikTokEmailHandoffPublishedCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "TikTok") return false;
  const bag = bagOf(row);
  const email = String(bag.TikTok_Draft_Email_Sent_At || "").trim();
  const draftId = String(bag.TikTok_Draft_Publish_ID || row.tiktok_draft_publish_id || "").trim();
  const draft = normalizeTikTokDraftStatus(
    row.tiktok_draft_status || bag.TikTok_Draft_Status || "",
  );
  const delivered = TT_HANDOFF_STATUS_KEYS.includes(draft);
  // Prefer email receipt; also admit Draft Delivered + inbox draft id when the
  // email timestamp lagged (Home still counted Past Due overnight).
  if (!email && !(delivered && draftId)) return false;
  // Already Published (even without published_at) must not be rewritten here.
  if (/^Published$/i.test(String(row.publish_status || "").trim())) return false;
  return true;
}

function tiktokEmailedHandoffAlreadyManualNeeded(row) {
  const pub = String(row.publish_status || "").trim();
  if (!/^Manual Publish Required$/i.test(pub)) return false;
  const draft = normalizeTikTokDraftStatus(
    row.tiktok_draft_status || bagOf(row).TikTok_Draft_Status || "",
  );
  return TT_HANDOFF_STATUS_KEYS.includes(draft);
}

/** IG Story container exists; needs AP1-IGS-POLL rather than another create. */
/** Graph said PUBLISHED but the durable stage was wiped by a later poll arm. */
export function pastDueIgStoryPublishedUnverifiedRestoreCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  const bag = bagOf(row);
  if (!String(bag.IG_Story_Container_ID || "").trim()) return false;
  if (String(bag.IG_Story_Post_ID || bag.Platform_Post_ID || "").trim()) return false;
  const stage = String(bag.Publish_Error_Stage || row.publish_error_stage || "").trim();
  if (stage === "AP1_IGS_PUBLISHED_UNVERIFIED") return false;
  const text = `${bag.IG_Story_Error_Message || ""} ${bag.Publish_Error_Message || ""} ${bag.IG_Story_Response_JSON || ""}`;
  return /status_code['"]?\s*[:=]\s*['"]PUBLISHED['"]/i.test(text)
    || /reports PUBLISHED[\s\S]*not confirmed/i.test(text);
}

const CDN_STILL_RE = /^https:\/\/media\.chicagoshining\.com\/.+\.(jpe?g|png|webp)(\?|$)/i;
const CDN_ANY_RE = /^https:\/\/media\.chicagoshining\.com\//i;

function igStoryAssetUrls(row, bag = bagOf(row)) {
  return [
    row.publish_asset_url, bag.Publish_Asset_URL,
    row.studio_preview_url, bag.Studio_Preview_URL,
    bag.Selected_Clip_1_URL, bag.Clip_1_URL,
  ].map((value) => String(value || "").trim()).filter(Boolean);
}

/** True when the Story has only still CDN URLs and no rendered teaser mp4. */
export function pastDueIgStoryStillOnly(row) {
  const urls = igStoryAssetUrls(row);
  if (!urls.length) return false;
  const hasVideo = urls.some((url) => CDN_ANY_RE.test(url) && !CDN_STILL_RE.test(url));
  if (hasVideo) return false;
  return urls.some((url) => CDN_STILL_RE.test(url));
}

/**
 * Companion Story teasers that never got an R3/R4 mp4 keep creating ERROR
 * containers from JPG stills (9889/9639). Rebook +24h; do not stamp Published.
 */
export function pastDueIgStoryStillOnlyHoldCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  const bag = bagOf(row);
  if (String(bag.IG_Story_Post_ID || bag.Platform_Post_ID || "").trim()) return false;
  return pastDueIgStoryStillOnly(row);
}

/**
 * The legacy overdue scanner cannot authenticate a terminal provider state.
 * A saved identity plus a historical error/reconciliation note is not
 * authorization for another create. Preserve both the old identity and all
 * holds, including an already-denied retry. The native saved-ID path owns
 * any later authenticated outcome; do not fall through to another arm.
 */
export function pastDueIgReelSavedIdentityRequiresReconciliation(row) {
  if (row?.platform !== "Instagram" ||
      !/Reel/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) return false;
  const bag = bagOf(row);
  if (!String(bag.Platform_Media_ID || row.platform_media_id || "").trim()) return false;
  if (row.publish_hold_reason || row.publish_hold_set_at ||
      row.auto_publish_enabled === false || row.publish_retry_eligible === false ||
      bag.Publish_Retry_Eligible === false ||
      String(bag.Publish_Retry_Eligible || "").toLowerCase() === "false" ||
      row.platform_post_id || String(bag.Platform_Post_ID || "").trim()) return true;
  const note = [
    bag.Studio_Publish_Dispatch_Note,
    bag.Output_Notes,
    bag.Publish_Error_Message,
    row.publish_error_message,
  ].map(value => String(value || "")).join("\n");
  return /2207076|2207082|media upload has failed|status(?:_|\s+)code:\s*ERROR|ambiguous Graph|IG_REEL_AMBIGUOUS_(?:RECONCILE|REQUEUE)/i.test(note);
}

export function pastDueIgStoryContainerPollArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  const bag = bagOf(row);
  if (!String(bag.IG_Story_Container_ID || "").trim()) return false;
  if (String(bag.IG_Story_Post_ID || "").trim()) return false;
  // A failed upload must be cleared, not re-armed. Re-arming restores the container.
  if (igStoryContainerIsDead(row)) return false;
  // JPG-only Stories need a remotion teaser, not another poll/create loop.
  if (pastDueIgStoryStillOnly(row)) return false;
  const stage = String(bag.Publish_Error_Stage || row.publish_error_stage || "").trim();
  const igErr = String(bag.IG_Story_Error_Message || bag.Publish_Error_Message || "");
  // Graph already said PUBLISHED with no public id. Clearing the stage (11012)
  // puts the tip back into Home Past Due and invites another useless poll arm.
  if (stage === "AP1_IGS_PUBLISHED_UNVERIFIED"
    || /reports PUBLISHED[\s\S]*not confirmed/i.test(igErr)) {
    return false;
  }
  const status = String(bag.IG_Story_Status || "").trim();
  if (/^Failed$/i.test(status) && /Fatal/i.test(String(bag.IG_Story_Error_Message || ""))) {
    return false; // fatal path has its own rebook arm
  }
  const pub = String(row.publish_status || "").trim();
  return /^(Ready to Publish|Publishing|Ready to Schedule)$/i.test(pub);
}

/**
 * IG Story past due with CDN package but no container yet — arm publish URL so
 * AP1-IGS create can dispatch (8269/10622; container-poll arm cannot match).
 */
export function pastDueIgStoryRtpCdnCreateArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  const bag = bagOf(row);
  if (String(bag.IG_Story_Container_ID || "").trim()) return false;
  if (String(bag.IG_Story_Post_ID || "").trim()) return false;
  if (/^Failed$/i.test(String(bag.IG_Story_Status || "").trim())
    && /Fatal/i.test(String(bag.IG_Story_Error_Message || ""))) {
    return false;
  }
  if (pastDueIgStoryStillOnly(row)) return false;
  const pub = String(row.publish_status || "").trim();
  if (!/^(Ready to Publish|Ready to Schedule)$/i.test(pub)) return false;
  const asset = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
  const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
  const selected = String(bag.Selected_Clip_1_URL || bag.Clip_1_URL || "").trim();
  return /^https:\/\/media\.chicagoshining\.com\//i.test(asset)
    || /^https:\/\/media\.chicagoshining\.com\//i.test(preview)
    || /^https:\/\/media\.chicagoshining\.com\//i.test(selected);
}

/** A saved upload or post ID is reconciliation evidence, not proof of publication. */
export function pastDueFbStorySavedIdentityRequiresVerification(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  const bag = bagOf(row);
  return [bag.Platform_Media_ID, bag.Platform_Post_ID, row.platform_post_id]
    .some(value => String(value || "").trim() !== "");
}

/** FB Story has CDN preview but blank/non-CDN Publish_Asset_URL — Graph skips missing-cdn. */
export function pastDueFbStoryCdnPreviewArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  const bag = bagOf(row);
  if (/^[0-9]{6,}$/.test(String(bag.Platform_Media_ID || "").trim())) return false;
  const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
  if (!/^https:\/\/media\.chicagoshining\.com\//i.test(preview)) return false;
  const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
  if (/^https:\/\/media\.chicagoshining\.com\//i.test(pub)) return false;
  const status = String(row.publish_status || "").trim();
  return /^(Ready to Publish|Ready to Schedule|Publishing)$/i.test(status);
}

/**
 * FB Story already has CDN on publish or preview but is still Ready to Schedule.
 * Generic ready_to_schedule arm does not set auto_publish / FB Ready for Assets,
 * so Graph never dispatches (10386 overnight).
 */
export function pastDueFbStoryReadyToScheduleCdnArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  if (String(row.publish_status || "").trim() !== "Ready to Schedule") return false;
  const bag = bagOf(row);
  if (/^[0-9]{6,}$/.test(String(bag.Platform_Media_ID || "").trim())) return false;
  const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
  const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
  return /^https:\/\/media\.chicagoshining\.com\//i.test(pub)
    || /^https:\/\/media\.chicagoshining\.com\//i.test(preview);
}

/** FB Photo Set past due missing Image_Output_Selected blocks FB0. */
export function pastDueFbPhotoImageOutputSelectedCandidate(row, nowMs = Date.now()) {
  if (fbPhotoRequiresReconciliation(row)) return false;
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Photo Set|Multi-Image/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) {
    return false;
  }
  const bag = bagOf(row);
  const fbStatus = String(row.fb_publish_status || bag.FB_Publish_Status || "").trim();
  // Overnight 10927: predue armed RTP but left FB status blank — still FB0-ready.
  if (fbStatus && !/^Ready for Assets$/i.test(fbStatus) && !/^Not Required$/i.test(fbStatus)) {
    return false;
  }
  if (row.image_output_selected === true || bag.Image_Output_Selected === true) {
    if (/^Ready for Assets$/i.test(fbStatus)) return false;
  }
  const clips = unwrapRenderClipList(row);
  const hasSelected = Boolean(String(bag.Selected_Clip_1_URL || "").trim())
    || (Array.isArray(clips) && clips.length >= 2);
  return hasSelected;
}

/**
 * Facebook Photo left on Publishing (or FB status Publishing) with no post id.
 * FB3 only finalizes an existing post. FB0 only starts from Ready for Assets.
 */
export function pastDueFbPhotoPublishingNoPostCandidate(row, nowMs = Date.now()) {
  if (fbPhotoRequiresReconciliation(row)) return false;
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Photo Set|Multi-Image/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) {
    return false;
  }
  const bag = bagOf(row);
  if (String(bag.Platform_Post_ID || bag.Platform_Media_ID || "").trim()) return false;
  const fbStatus = String(row.fb_publish_status || bag.FB_Publish_Status || "").trim();
  const pub = String(row.publish_status || "").trim();
  return /^Publishing$/i.test(pub) || /^Publishing$/i.test(fbStatus);
}

/**
 * Counted Facebook Story with no saved media id. The publisher refuses a replay
 * and parks Failed. Do that here so the minute loop does not keep the row on
 * Ready to Publish, and do not call Graph.
 */
export function pastDueFbStoryCountedNoMediaCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  const bag = bagOf(row);
  if (String(bag.Platform_Media_ID || "").trim()) return false;
  if (String(bag.Platform_Post_ID || "").trim()) return false;
  const count = Number(bag.Studio_Publish_Dispatch_Count || 0);
  const dispatchedAt = String(bag.Studio_Publish_Dispatch_At || "").trim();
  if (!(count > 0 || dispatchedAt)) return false;
  if (/^Failed$/i.test(String(row.publish_status || ""))
    && /FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING/i.test(String(bag.Publish_Error_Stage || ""))) {
    return false;
  }
  return true;
}

/** YouTube Short already has video id but stage stuck before YTS2/YTS3. */
export function pastDueYoutubeVideoIdStageCatchupCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "YouTube") return false;
  const bag = bagOf(row);
  const videoId = String(bag.YouTube_Video_ID || row.youtube_video_id || "").trim();
  if (!videoId) return false;
  const stage = String(bag.YouTube_Stage || "").trim().toUpperCase();
  return !stage || stage === "YT0" || stage === "YT1";
}

/** Hard asset holds that must leave Past Due via rebook, not storming. */
export function pastDueAssetHoldRebookCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  const bag = bagOf(row);
  const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
  const stage = String(bag.Publish_Error_Stage || row.publish_error_stage || "").trim();
  const errMsg = String(bag.Publish_Error_Message || row.publish_error_message || "").trim();
  const carouselErr = String(bag.IG_Carousel_Error_Message || "").trim();
  if (row.platform === "TikTok" && /Needs Asset Repair/i.test(draft)) return true;
  // native_ig_gallery_manifest_incomplete / approved_manifest_source_invalid are
  // overnight gallery holds that claimed "+24h" without moving scheduled_post_date.
  // The live carousel fence writes IG_Carousel_Error_Message, not Publish_Error_Stage.
  const holdText = `${stage}\n${errMsg}\n${carouselErr}`;
  if (/TIKTOK_9X16|ASSET_DURATION|FB_STORY_NO_MEDIA|source_location_mismatch|native_gallery|native_ig_gallery|approved_manifest_source_invalid|canonical_slides_missing|RETRY-FENCED|no C9 final slides/i.test(holdText)) {
    return true;
  }
  if (/native_gallery|native_ig_gallery|approved_manifest_source_invalid|facebook_not_ready_for_photo_media/i.test(errMsg)) {
    return true;
  }
  if (row.platform === "Facebook"
    && /Photo Set|Multi-Image/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)
    && /source_location_mismatch|native_gallery|approved_manifest_source_invalid|facebook_not_ready_for_photo_media/i.test(errMsg)) {
    return true;
  }
  if (row.platform === "Facebook"
    && /Story/i.test(String(row.platform_output_type || row.format || ""))
    && !String(bag.Platform_Media_ID || "").trim()
    && !String(row.studio_preview_url || row.publish_asset_url || row.final_file_url || "").trim()) {
    return true;
  }
  return false;
}

/** FB Story already RTP + CDN but Graph never armed (Ready for Assets missing). */
export function pastDueFbStoryRtpCdnGraphArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Story/i.test(String(row.platform_output_type || row.format || ""))) return false;
  if (String(row.publish_status || "").trim() !== "Ready to Publish") return false;
  const bag = bagOf(row);
  if (/^[0-9]{6,}$/.test(String(bag.Platform_Media_ID || "").trim())) return false;
  const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
  const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
  if (!/^https:\/\/media\.chicagoshining\.com\//i.test(pub)
    && !/^https:\/\/media\.chicagoshining\.com\//i.test(preview)) {
    return false;
  }
  const fbStatus = String(row.fb_publish_status || bag.FB_Publish_Status || "").trim();
  if (/^Ready for Assets$/i.test(fbStatus) && row.auto_publish_enabled === true) return false;
  return true;
}

const CDN_MP4_RE = /^https:\/\/media\.chicagoshining\.com\/.+\.mp4(\?|$)/i;
const DRIVE_FILE_RE = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?.*id=)([A-Za-z0-9_-]+)/i;

function cdnMp4Url(value) {
  const url = String(value || "").trim();
  return CDN_MP4_RE.test(url) ? url : "";
}

function driveFileIdFromUrl(value) {
  const url = String(value || "").trim();
  const match = url.match(DRIVE_FILE_RE);
  return match ? match[1] : "";
}

/**
 * Resolve a usable TT Video asset for Waiting-for-Schedule advance.
 * Prefer live CDN publish/preview; else Drive Final_File (TTD0 stages public MP4);
 * else reconstruct CDN from Studio_Preview_R2_Key when no Drive master exists.
 */
export function resolveTikTokWaitingScheduleAsset(row, bag = bagOf(row)) {
  const cdnPub = cdnMp4Url(row.publish_asset_url || bag.Publish_Asset_URL);
  if (cdnPub) return { url: cdnPub, kind: "cdn", driveId: "" };
  const cdnPreview = cdnMp4Url(row.studio_preview_url || bag.Studio_Preview_URL);
  if (cdnPreview) return { url: cdnPreview, kind: "cdn", driveId: "" };

  const driveId = String(bag.Final_File_ID || "").trim()
    || driveFileIdFromUrl(row.final_file_url)
    || driveFileIdFromUrl(bag.Output_URL)
    || driveFileIdFromUrl(bag.Publish_Asset_URL)
    || driveFileIdFromUrl(row.publish_asset_url);
  const driveUrl = String(row.final_file_url || "").trim()
    || String(bag.Output_URL || "").trim()
    || (driveId ? `https://drive.google.com/file/d/${driveId}/view` : "");
  if (driveId || /drive\.google\.com/i.test(driveUrl)) {
    return {
      url: driveUrl || `https://drive.google.com/file/d/${driveId}/view`,
      kind: "drive",
      driveId: driveId || driveFileIdFromUrl(driveUrl),
    };
  }

  const r2Key = String(bag.Studio_Preview_R2_Key || "").trim().replace(/^\/+/, "");
  if (r2Key && /\.mp4$/i.test(r2Key)) {
    return { url: `https://media.chicagoshining.com/${r2Key}`, kind: "cdn", driveId: "" };
  }
  return null;
}

/** TikTok Video Waiting for Schedule with CDN or Drive final → Ready for Assets. */
export function pastDueTikTokWaitingScheduleCdnAdvanceCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "TikTok") return false;
  if (!/Video/i.test(String(row.platform_output_type || row.studio_output_type || ""))) return false;
  const bag = bagOf(row);
  if (String(bag.TikTok_Draft_Email_Sent_At || "").trim()) return false;
  const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
  if (!/^Waiting for Schedule$/i.test(draft)) return false;
  return Boolean(resolveTikTokWaitingScheduleAsset(row, bag));
}

/** Alias kept for call sites / docs that name the Drive gap explicitly. */
export function pastDueTikTokWaitingScheduleDriveAdvanceCandidate(row, nowMs = Date.now()) {
  if (!pastDueTikTokWaitingScheduleCdnAdvanceCandidate(row, nowMs)) return false;
  const asset = resolveTikTokWaitingScheduleAsset(row, bagOf(row));
  return asset?.kind === "drive";
}

/** IG Reel has container media id but is still Ready to Publish — needs poll. */
export function pastDueIgReelMediaIdPollArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Reel/i.test(String(row.platform_output_type || ""))) return false;
  if (String(row.publish_status || "").trim() !== "Ready to Publish") return false;
  const bag = bagOf(row);
  return Boolean(String(bag.Platform_Media_ID || row.platform_media_id || "").trim());
}

/** YT Short past due with package media but no video id — force YT0. */
export function pastDueYoutubePackageReadyYt0ArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "YouTube") return false;
  if (!/Short/i.test(String(row.platform_output_type || row.format || "YouTube Short"))) return false;
  const bag = bagOf(row);
  if (String(bag.YouTube_Video_ID || row.youtube_video_id || "").trim()) return false;
  if (String(bag.YouTube_Upload_Job_ID || row.youtube_upload_job_id || "").trim()) return false;
  const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
  const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
  const finalUrl = String(row.final_file_url || "").trim();
  return Boolean(pub || preview || finalUrl);
}

export const PAST_DUE_IG_CAROUSEL_STALE_CHILDREN_RECEIPT = "Studio_Past_Due_IG_Carousel_Stale_Children_v1";
const IG_CAROUSEL_CHILD_TTL_MS = 24 * 60 * 60 * 1000;
const IG_CAROUSEL_LOCK_STALE_MS = 10 * 60 * 1000;

function carouselChildrenVerifiedMs(bag) {
  const raw = bag?.IG_Carousel_Children_JSON;
  let verified = "";
  if (raw && typeof raw === "object" && !Array.isArray(raw)) verified = raw.verified_at || "";
  else {
    try { verified = JSON.parse(String(raw || "{}")).verified_at || ""; } catch { verified = ""; }
  }
  const parsed = Date.parse(String(verified || ""));
  return Number.isFinite(parsed) ? parsed : NaN;
}

function carouselHasRemoteIdentity(bag) {
  return Boolean(String(
    bag.Platform_Post_ID || bag.Platform_Media_ID || bag.IG_Carousel_Published_Media_ID
    || bag.IG_Carousel_Parent_Container_ID || "",
  ).trim());
}

/**
 * Past-due Instagram carousel still Children Ready, with no parent or post,
 * whose saved child containers are older than Meta's 24-hour container life.
 * AP3C would create a parent from those expired children and park an ambiguous
 * failure. Return the row to Assets Ready and stamp the existing AP4C expired-
 * media authority so AP1C recreates children from the staged public images.
 * A stale publish lock is cleared in the same write. No Graph call here.
 */
export function pastDueIgCarouselExpiredChildrenCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Carousel/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""} ${row.format || ""}`)) return false;
  if (row.auto_publish_enabled === false) return false;
  const bag = bagOf(row);
  if (bag[PAST_DUE_IG_CAROUSEL_STALE_CHILDREN_RECEIPT]) return false;
  if (carouselHasRemoteIdentity(bag)) return false;
  const status = String(row.ig_carousel_status || bag.IG_Carousel_Status || "").trim();
  if (status !== "Children Ready") return false;
  const ready = Number(row.ig_carousel_children_ready_count ?? bag.IG_Carousel_Children_Ready_Count ?? 0);
  if (!Number.isFinite(ready) || ready < 2) return false;
  const verified = carouselChildrenVerifiedMs(bag);
  return Number.isFinite(verified) && verified <= nowMs - IG_CAROUSEL_CHILD_TTL_MS;
}

/**
 * Past-due Instagram carousel Children Ready with no parent, blocked because
 * AP3C rejects any Publish_Locked_At. A lock older than 10 minutes is stale.
 * Fresh child containers stay in place; only the lock is cleared.
 */
export function pastDueIgCarouselStaleLockCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Carousel/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""} ${row.format || ""}`)) return false;
  if (row.auto_publish_enabled === false) return false;
  if (pastDueIgCarouselExpiredChildrenCandidate(row, nowMs)) return false;
  const bag = bagOf(row);
  if (carouselHasRemoteIdentity(bag)) return false;
  const status = String(row.ig_carousel_status || bag.IG_Carousel_Status || "").trim();
  if (status !== "Children Ready") return false;
  const lockAt = Date.parse(String(bag.Publish_Locked_At || ""));
  const startedAt = Date.parse(String(bag.Publish_Started_At || ""));
  const stamp = Math.max(Number.isFinite(lockAt) ? lockAt : 0, Number.isFinite(startedAt) ? startedAt : 0);
  if (!stamp) return false;
  return stamp <= nowMs - IG_CAROUSEL_LOCK_STALE_MS;
}

/** IG Carousel stuck pre-AP0C (Retry Pending / Not Created, children_ready=0). */
export function pastDueIgCarouselAp0cRearmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Carousel/i.test(String(row.platform_output_type || row.format || ""))) return false;
  // Hard gallery/manifest holds must rebook +24h, not re-storm AP0C.
  if (pastDueAssetHoldRebookCandidate(row, nowMs)) return false;
  const bag = bagOf(row);
  if (String(bag.IG_Carousel_Parent_ID || "").trim()) return false;
  const childrenReady = Number(row.ig_carousel_children_ready_count
    ?? bag.IG_Carousel_Children_Ready
    ?? bag.IG_Carousel_Children_Ready_Count
    ?? 0);
  if (Number.isFinite(childrenReady) && childrenReady > 0) return false;
  const status = String(row.ig_carousel_status || bag.IG_Carousel_Status || "").trim();
  if (/^Ready for Asset Prep$/i.test(status)) return false;
  if (/^(Retry Pending|Not Created|Assets Ready|Failed)?$/i.test(status) || !status) {
    const clips = unwrapRenderClipList(row);
    const hasSelected = Boolean(String(bag.Selected_Clip_1_URL || "").trim())
      || (Array.isArray(clips) && clips.length >= 2);
    return hasSelected;
  }
  return false;
}

function unwrapRenderClipList(row) {
  const rcl = row.render_clip_list;
  if (Array.isArray(rcl)) return rcl;
  if (rcl && typeof rcl === "object") {
    const clips = rcl.clips || rcl.selected_clips;
    if (Array.isArray(clips)) return clips;
  }
  return null;
}

function igReelCdnVideoUrl(value) {
  const url = String(value || "").trim();
  if (!/^https:\/\/media\.chicagoshining\.com\//i.test(url)) return "";
  if (/\.(jpe?g|png|webp)(\?|$)/i.test(url)) return "";
  return url;
}

/**
 * IG Reel past due with a CDN video preview but blank Publish_Asset_URL.
 * Guarded create pulses AP1-IG, which skips missing_publish_asset_url and
 * leaves Home Past Due (12873). Copy the existing preview; do not invent media.
 */
export function pastDueIgReelCdnPreviewArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Reel/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) return false;
  const bag = bagOf(row);
  if (String(bag.Platform_Media_ID || bag.Platform_Post_ID || row.platform_media_id || "").trim()) return false;
  const pub = String(row.publish_status || "").trim();
  if (!/^(Ready to Publish|Ready to Schedule)$/i.test(pub)) return false;
  if (igReelCdnVideoUrl(row.publish_asset_url || bag.Publish_Asset_URL)) return false;
  return Boolean(igReelCdnVideoUrl(row.studio_preview_url || bag.Studio_Preview_URL));
}

/**
 * Past-due Instagram Reel still Ready to Publish or Publishing with no media
 * id, but a stale Publish_Started_At / Publish_Locked_* from a prior AP1-IG
 * attempt. Prelock verify then returns publication_lock_already_owned and the
 * create pulse skips forever (NYC 11095). Publishing with no media id is the
 * same stall: guarded create only admits Ready to Publish / Ready to Schedule
 * (5612).
 */
export function pastDueIgReelStaleLockCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Reel/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) return false;
  const bag = bagOf(row);
  if (String(bag.Platform_Media_ID || bag.Platform_Post_ID || "").trim()) return false;
  const pub = String(row.publish_status || "").trim();
  if (!/^(Ready to Publish|Publishing)$/i.test(pub)) return false;
  const startedAt = Date.parse(String(bag.Publish_Started_At || ""));
  const lockAt = Date.parse(String(bag.Publish_Locked_At || ""));
  const lockedBy = String(bag.Publish_Locked_By || "").trim();
  if (!Number.isFinite(startedAt) && !Number.isFinite(lockAt) && !lockedBy) return false;
  const stamp = Math.max(
    Number.isFinite(startedAt) ? startedAt : 0,
    Number.isFinite(lockAt) ? lockAt : 0,
  );
  // Leave a live attempt alone for 10 minutes. A future stamp is bad data.
  if (stamp && stamp <= nowMs && stamp > nowMs - 10 * 60 * 1000) return false;
  return true;
}

/**
 * Parse FB_Photo_IDs_JSON (or a plain array) into Meta photo id strings.
 * @returns {string[]}
 */
export function parseFbPhotoIdsJson(value) {
  if (Array.isArray(value)) {
    return value.map((id) => String(id || "").trim()).filter((id) => /^[0-9]{6,}$/.test(id));
  }
  const raw = String(value || "").trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((id) => String(id || "").trim()).filter((id) => /^[0-9]{6,}$/.test(id));
    }
  } catch {
    /* fall through to comma-split */
  }
  return raw.split(/[,\s]+/).map((id) => id.trim()).filter((id) => /^[0-9]{6,}$/.test(id));
}

/**
 * A nonempty saved FB photo ID set is not proof of complete approved media.
 * The canonical selected/image count (or the exact FB2 count diagnostic) must
 * agree with distinct saved IDs. FB_Photo_Count is a mutable receipt written
 * by this very arm, so it cannot establish expected approved cardinality.
 * No post/media receipt is removed, and the existing provider/QA lane owns
 * reconciliation of the incomplete set.
 */
export function pastDueFbPhotoSavedSetIncomplete(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs) || row.platform !== "Facebook"
    || !/Photo Set|Multi-Image/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) return false;
  const bag = bagOf(row);
  if (String(bag.Platform_Post_ID || bag.Platform_Media_ID || "").trim()) return false;
  const ids = parseFbPhotoIdsJson(bag.FB_Photo_IDs_JSON || bag.FB_Photo_IDs);
  const err = String(bag.Publish_Error_Message || row.publish_error_message || "");
  const diagnostic = /^FB2 expected (\d+) ready Facebook photo IDs; found (\d+)\.?$/i.exec(err.trim());
  // Saved object count does not establish remote readiness. #9777 had eight
  // distinct saved IDs while FB2's live preflight still found only seven ready.
  // A persisted mismatch must be resolved by the existing native repair path,
  // which owns readiness evidence and clearing the error. Never infer that
  // the mismatch is fixed solely from a matching saved-ID count.
  if (diagnostic && Number(diagnostic[1]) !== Number(diagnostic[2])) return true;
  // No saved objects and no exact FB2 diagnostic: preserve ordinary FB0 intake.
  if (!ids.length && !diagnostic) return false;
  const counts = [row.selected_clip_count, row.image_count, bag.Selected_Clip_Count, diagnostic?.[1]]
    .map(Number).filter(n => Number.isSafeInteger(n) && n >= 2);
  return !counts.length || new Set(ids).size !== ids.length || counts.some(n => n !== ids.length);
}

/**
 * FB Photo already has Graph photo objects (FB1 done) but the parent was
 * rewound to Ready for Assets / Ready for Photo Media. FB0 would clear the
 * id JSON. Arm Photo Media Ready so FB2 publishes (Miami 11043).
 *
 * Do not treat Meta ids ending in 000 as corrupt — NYC Page photo ids often
 * look like that. Only refuse after Graph Invalid parameter / FB2_INVALID_MEDIA.
 */
export function pastDueFbPhotoIdsReadyCandidate(row, nowMs = Date.now()) {
  if (fbPhotoRequiresReconciliation(row)) return false;
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Photo Set|Multi-Image/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) {
    return false;
  }
  const bag = bagOf(row);
  if (String(bag.Platform_Post_ID || bag.Platform_Media_ID || "").trim()) return false;
  const stage = String(bag.Publish_Error_Stage || "").trim();
  const err = String(bag.Publish_Error_Message || "").trim();
  if (/^FB2_INVALID_MEDIA$/i.test(stage) || /invalid parameter/i.test(err)) return false;
  const ids = parseFbPhotoIdsJson(bag.FB_Photo_IDs_JSON || bag.FB_Photo_IDs);
  if (ids.length < 2 || pastDueFbPhotoSavedSetIncomplete(row, nowMs)) return false;
  const fb = String(row.fb_publish_status || bag.FB_Publish_Status || "").trim();
  if (/^Photo Media Ready$/i.test(fb)) return false;
  if (/^Published Pending Finalize$/i.test(fb)) return false;
  const pub = String(row.publish_status || "").trim();
  return /^(Ready to Publish|Ready to Schedule|Publishing)$/i.test(pub)
    || /^(Ready for Assets|Ready for Photo Media|Preparing|Retry Pending)$/i.test(fb);
}

/**
 * Facebook Photo already at Ready for Assets with no post id, blocked by a
 * publish lock or Publish_Started_At older than 10 minutes (Miami 11043).
 * FB0 inventory admits Ready for Assets, but a stale start stamp can strand
 * the tip after a heal rewound status without clearing the start.
 */
export function pastDueFbPhotoStaleLockCandidate(row, nowMs = Date.now()) {
  if (fbPhotoRequiresReconciliation(row)) return false;
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "Facebook") return false;
  if (!/Photo Set|Multi-Image/i.test(`${row.platform_output_type || ""} ${row.studio_output_type || ""}`)) {
    return false;
  }
  const bag = bagOf(row);
  if (String(bag.Platform_Post_ID || bag.Platform_Media_ID || "").trim()) return false;
  // Prefer the photo-ids arm when Meta objects already exist.
  if (parseFbPhotoIdsJson(bag.FB_Photo_IDs_JSON || bag.FB_Photo_IDs).length >= 2) return false;
  const lockedBy = String(bag.Publish_Locked_By || "").trim();
  const lockAt = Date.parse(String(bag.Publish_Locked_At || ""));
  const startedAt = Date.parse(String(bag.Publish_Started_At || ""));
  if (!lockedBy && !Number.isFinite(startedAt) && !Number.isFinite(lockAt)) return false;
  const stamp = Math.max(
    Number.isFinite(startedAt) ? startedAt : 0,
    Number.isFinite(lockAt) ? lockAt : 0,
  );
  if (stamp && stamp <= nowMs && stamp > nowMs - 10 * 60 * 1000) return false;
  if (!stamp && lockedBy) {
    // Locked_By with no timestamp — treat as stale.
  } else if (!stamp) {
    return false;
  }
  const pub = String(row.publish_status || "").trim();
  const fb = String(row.fb_publish_status || bag.FB_Publish_Status || "").trim();
  // Publishing belongs to the no-post arm, which also clears a stale lock.
  if (/^Publishing$/i.test(pub) || /^Publishing$/i.test(fb)) return false;
  return /^Ready for Assets$/i.test(fb) || /^Ready to Publish$/i.test(pub);
}

/**
 * TikTok Video past due with a CDN mp4 and no draft status, or stuck on
 * Initializing / Preparing Assets with no inbox id (12780, 8842, 12994, 13120).
 * TTD0 admits Ready for Assets. TTD1 admits Ready for Delivery. A lock older
 * than 10 minutes is cleared; a fresh lock is left to the pulse that holds it.
 * Preparing Assets used to be excluded, which stranded RTP tips with a live
 * CDN while TTD0 held a stale lock.
 */
export function pastDueTikTokCdnBlankDraftCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "TikTok") return false;
  if (!/Video/i.test(String(row.platform_output_type || row.studio_output_type || ""))) return false;
  const bag = bagOf(row);
  if (String(bag.TikTok_Draft_Email_Sent_At || "").trim()) return false;
  if (String(bag.TikTok_Draft_Publish_ID || "").trim()) return false;
  const publishedAsset = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
  // A Drive publish URL has its own arm that copies the CDN preview over it.
  if (/drive\.google\.com/i.test(publishedAsset)) return false;
  const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
  if (draft && !/^(Initializing|Preparing Assets)$/i.test(draft)) return false;
  const lockedBy = String(bag.Publish_Locked_By || "").trim();
  const lockAt = Date.parse(String(bag.Publish_Locked_At || ""));
  if (lockedBy && Number.isFinite(lockAt) && lockAt > nowMs - 10 * 60 * 1000) return false;
  return Boolean(tiktokCdnMp4(row, bag));
}

function tiktokCdnMp4(row, bag) {
  const urls = [
    row.publish_asset_url, bag.Publish_Asset_URL,
    row.studio_preview_url, bag.Studio_Preview_URL,
    row.final_file_url, bag.Final_File_URL,
  ];
  for (const value of urls) {
    const text = String(value || "").trim();
    if (/^https:\/\/media\.chicagoshining\.com\/.+\.mp4(\?|$)/i.test(text)) return text;
  }
  return "";
}

/**
 * Inbox draft id already exists but the status is still Ready for Assets
 * (8982). TTD2 only polls Processing. Move it there so the email can send.
 * Never stamp Published.
 */
export function pastDueTikTokInboxIdProcessingCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.platform !== "TikTok") return false;
  const bag = bagOf(row);
  if (String(bag.TikTok_Draft_Email_Sent_At || "").trim()) return false;
  const draftId = String(bag.TikTok_Draft_Publish_ID || row.tiktok_draft_publish_id || "").trim();
  if (!draftId) return false;
  const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
  return /^Ready for Assets$/i.test(draft) || draft === "";
}

export const PAST_DUE_UNVERIFIED_RETRY_FENCE_HOLD =
  "Prior provider dispatch is unverified; automatic retry is not authorized.";

/**
 * A 2099 retry stamp parks the publisher. Home still counts the overdue row
 * unless a typed hold is present. Fence only an unverified prior dispatch
 * with no saved remote id. Do not clear the retry stamp or call the provider.
 */
export function pastDueUnverifiedRetryFenceCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  const retry = Date.parse(String(row.publish_next_retry_at || ""));
  if (!Number.isFinite(retry) || retry < Date.parse("2099-01-01T00:00:00.000Z")) return false;
  const bag = bagOf(row);
  if (String(bag.Platform_Post_ID || bag.Platform_Media_ID || "").trim()) return false;
  const attempts = Number(bag.Studio_Publish_Dispatch_Count || 0);
  const audit = bag.Studio_Overdue_Evidence_Audit_20261120;
  const retryUnauthorized = Boolean(audit && typeof audit === "object"
    && audit.automatic_provider_retry_authorized === false);
  return attempts > 0 || retryUnauthorized;
}

export function pastDueSafetyHoldManualCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (!String(row.publish_hold_reason || "").trim()) return false;
  if (row.auto_publish_enabled === false) return false;
  if (row.published_at || row.platform_post_url) return false;
  return true;
}

export function pastDueProactiveArmPatch(row, nowMs = Date.now()) {
  const bag = bagOf(row);
  // #4874/#5415: a local note is not a terminal provider receipt. Keep the
  // original ID and approval/hold state; native saved-ID reconciliation is
  // the only owner. Do not fall through to any generic clock/status arm.
  if (pastDueIgReelSavedIdentityRequiresReconciliation(row)) return null;
  // A Facebook upload ID is not a Story post ID. Preserve all local evidence
  // and let the native remote verifier own any terminal state transition.
  if (pastDueFbStorySavedIdentityRequiresVerification(row, nowMs)) return null;
  if (pastDueUnverifiedRetryFenceCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Auto_Publish_Enabled: false,
      Publish_Retry_Eligible: false,
      Publish_Hold_Reason: PAST_DUE_UNVERIFIED_RETRY_FENCE_HOLD,
      Studio_Publish_Dispatch_Note: "past-due-arm: unverified prior dispatch stays fenced",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "unverified_retry_fence",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_hold_reason: PAST_DUE_UNVERIFIED_RETRY_FENCE_HOLD,
        publish_hold_source: "pipeline",
        auto_publish_enabled: false,
        publish_retry_eligible: false,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_UNVERIFIED_RETRY_FENCE",
    };
  }
  // A safety hold is not a late job. Stop auto-publish and keep the hold text.
  if (pastDueSafetyHoldManualCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Auto_Publish_Enabled: false,
      Publish_Retry_Eligible: false,
      Studio_Publish_Dispatch_Note: "past-due-arm: safety hold stays unpublished",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "safety_hold_manual",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        auto_publish_enabled: false,
        publish_retry_eligible: false,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_SAFETY_HOLD_MANUAL",
    };
  }
  // A partial FB2 saved set must remain visible for guarded repair, rather
  // than being repeatedly moved from Failed to Past Due by any generic arm.
  // Keep the existing safety arms above and saved-ID FB3 finalization below.
  if (fbPhotoRequiresReconciliation(row) && !pastDueFbPhotoPendingFinalizeCandidate(row, nowMs)) return null;
  if (pastDueFbPhotoSavedSetIncomplete(row, nowMs)) return null;
  if (pastDueIgStoryPublishedUnverifiedRestoreCandidate(row, nowMs)) {
    const message = String(bag.IG_Story_Error_Message || bag.Publish_Error_Message || "").trim()
      || ("IG Story container reports PUBLISHED. Public Story ID is not confirmed. "
        + "Verify existing Story receipt before updating Published or issuing any new media_publish.");
    const nextBag = {
      ...bag,
      Publish_Error_Stage: "AP1_IGS_PUBLISHED_UNVERIFIED",
      Publish_Error_Message: message,
      Publish_Retry_Eligible: false,
      Studio_Publish_Dispatch_Note: "past-due-arm: restore AP1_IGS_PUBLISHED_UNVERIFIED (no Published stamp)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_story_published_unverified_restore",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_retry_eligible: false,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_STORY_PUBLISHED_UNVERIFIED_RESTORE",
    };
  }
  if (pastDueIgStoryStillOnlyHoldCandidate(row, nowMs)) {
    const rebookIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
    const nextBag = {
      ...bag,
      IG_Story_Status: "",
      IG_Story_Container_ID: "",
      IG_Story_Post_ID: "",
      IG_Story_Error_Message: "",
      IG_Story_Response_JSON: "",
      Publish_Error_Stage: "ASSET_DURATION",
      Publish_Error_Message:
        "IG Story CDN is a still only — Remotion teaser mp4 required before AP1-IGS. Rebooked +24h.",
      Studio_Publish_Dispatch_Note: "past-due-arm: IG Story JPG-only → rebook +24h (await teaser render)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_story_still_only_hold",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Ready to Schedule",
        publish_retry_eligible: false,
        scheduled_post_date: rebookIso,
        studio_scheduled_at: rebookIso,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_STORY_STILL_ONLY_HOLD",
    };
  }
  if (pastDueIgReelCdnPreviewArmCandidate(row, nowMs)) {
    const cdn = igReelCdnVideoUrl(row.studio_preview_url || bag.Studio_Preview_URL);
    const nextBag = {
      ...bag,
      Publish_Asset_URL: cdn,
      Studio_Preview_URL: bag.Studio_Preview_URL || cdn,
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: IG Reel CDN preview → Publish_Asset_URL for AP1-IG",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_reel_cdn_preview_arm",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_asset_url: cdn,
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        publish_next_retry_at: null,
        auto_publish_enabled: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_REEL_CDN_PREVIEW_ARM",
    };
  }
  if (pastDueIgReelStaleLockCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Publish_Locked_By: "",
      Publish_Locked_At: null,
      Publish_Started_At: null,
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: stale IG Reel start/lock cleared for AP1-IG",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_reel_stale_lock",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_REEL_STALE_LOCK",
    };
  }
  if (pastDueFbPhotoIdsReadyCandidate(row, nowMs)) {
    const ids = parseFbPhotoIdsJson(bag.FB_Photo_IDs_JSON || bag.FB_Photo_IDs);
    const nextBag = {
      ...bag,
      FB_Photo_IDs_JSON: JSON.stringify(ids),
      FB_Photo_Count: ids.length,
      FB_Publish_Status: "Photo Media Ready",
      Publish_Locked_By: "",
      Publish_Locked_At: null,
      Publish_Started_At: null,
      Auto_Publish_Enabled: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: FB_Photo_IDs present → Photo Media Ready for FB2",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_photo_ids_ready",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        fb_publish_status: "Photo Media Ready",
        publish_status: "Ready to Publish",
        auto_publish_enabled: true,
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_PHOTO_IDS_READY",
    };
  }
  if (pastDueFbPhotoStaleLockCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Publish_Locked_By: "",
      Publish_Locked_At: null,
      Publish_Started_At: null,
      FB_Publish_Status: "Ready for Assets",
      Auto_Publish_Enabled: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: stale FB photo start/lock cleared for FB0",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_photo_stale_lock",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        fb_publish_status: "Ready for Assets",
        publish_status: "Ready to Publish",
        auto_publish_enabled: true,
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_PHOTO_STALE_LOCK",
    };
  }
  if (pastDueTikTokInboxIdProcessingCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      TikTok_Draft_Status: "Processing",
      Auto_Publish_Enabled: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: TikTok inbox id present → Processing for TTD2 (no Published stamp)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "tiktok_inbox_id_processing",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        tiktok_draft_status: "Processing",
        auto_publish_enabled: true,
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_TIKTOK_INBOX_ID_PROCESSING",
    };
  }
  if (pastDueTikTokCdnBlankDraftCandidate(row, nowMs)) {
    const draftNow = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
    const nextStatus = /^Initializing$/i.test(draftNow) ? "Ready for Delivery" : "Ready for Assets";
    const cdn = tiktokCdnMp4(row, bag);
    const nextBag = {
      ...bag,
      TikTok_Draft_Status: nextStatus,
      Publish_Asset_URL: cdn || bag.Publish_Asset_URL || "",
      Publish_Locked_By: "",
      Publish_Locked_At: null,
      Auto_Publish_Enabled: true,
      Studio_Publish_Dispatch_Note: nextStatus === "Ready for Delivery"
        ? "past-due-arm: TikTok Initializing with no inbox id → Ready for Delivery for TTD1"
        : "past-due-arm: TikTok CDN video with blank draft → Ready for Assets for TTD0",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "tiktok_cdn_blank_draft",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        tiktok_draft_status: nextStatus,
        publish_asset_url: cdn || row.publish_asset_url || null,
        publish_status: "Ready to Publish",
        auto_publish_enabled: true,
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_TIKTOK_CDN_BLANK_DRAFT",
    };
  }
  // A counted Story with no media id must not stay Ready to Publish. Park the
  // same Failed state the publisher uses, without a second Graph create.
  if (pastDueFbStoryCountedNoMediaCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Publish_Error_Stage: "FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING",
      Publish_Error_Message: "Prior Story dispatch has no saved media ID; publication absence cannot be proven.",
      Publish_Retry_Eligible: false,
      Auto_Publish_Enabled: false,
      Studio_Publish_Dispatch_Note: "past-due-arm: counted FB Story with no media id stays unpublished (no replay)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_story_counted_no_media",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Failed",
        auto_publish_enabled: false,
        publish_retry_eligible: false,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_STORY_COUNTED_NO_MEDIA",
    };
  }
  // Hold text stays. A later arm must not turn auto-publish back on (11830, 11838).
  if (String(row.publish_hold_reason || "").trim()) return null;
  // Emailed TikTok handoffs: Home excludes via email; park Manual Needed for URL
  // entry. Never stamp Published here — that locks Studio tiktok-complete.
  if (pastDueTikTokEmailHandoffPublishedCandidate(row, nowMs)) {
    if (tiktokEmailedHandoffAlreadyManualNeeded(row)) return null;
    const email = String(bag.TikTok_Draft_Email_Sent_At || "").trim()
      || String(bag.TikTok_Draft_Delivered_At || "").trim()
      || new Date(nowMs).toISOString();
    const nextBag = {
      ...bag,
      TikTok_Draft_Email_Sent_At: email,
      TikTok_Draft_Publish_ID: bag.TikTok_Draft_Publish_ID || row.tiktok_draft_publish_id || "",
      TikTok_Draft_Status: TT_HANDOFF_DELIVERED,
      Manual_Completion_Status: "Required",
      Studio_Publish_Dispatch_Note: bag.TikTok_Draft_Email_Sent_At
        ? "past-due-arm: TT handoff email present → Manual Publish Required (await URL)"
        : "past-due-arm: TT Draft Delivered + inbox id → Manual Publish Required (await URL)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "tiktok_email_handoff_manual",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Manual Publish Required",
        tiktok_draft_status: TT_HANDOFF_DELIVERED,
        publish_retry_eligible: false,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_TIKTOK_EMAIL_HANDOFF_MANUAL",
    };
  }
  // Before generic Ready to Schedule arm — FB Story needs auto_publish + Ready for Assets.
  if (pastDueFbStoryReadyToScheduleCdnArmCandidate(row, nowMs)) {
    const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
    const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
    const cdn = /^https:\/\/media\.chicagoshining\.com\//i.test(pub) ? pub : preview;
    const nextBag = {
      ...bag,
      Publish_Asset_URL: cdn,
      Studio_Preview_URL: bag.Studio_Preview_URL || preview || cdn,
      FB_Publish_Status: "Ready for Assets",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: "past-due-arm: FB Story Ready to Schedule + CDN → Ready to Publish for FB-STORY-GRAPH",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_story_ready_to_schedule_cdn_arm",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_asset_url: cdn,
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        auto_publish_enabled: true,
        fb_publish_status: "Ready for Assets",
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_STORY_READY_TO_SCHEDULE_CDN_ARM",
    };
  }
  // Before generic RTS — TT Waiting for Schedule needs Ready for Assets + usable asset
  // (CDN or Drive). Generic RTS alone strands Waiting drafts; TTD0 stages Drive masters.
  // NEVER stamp Published (blocks Studio URL entry after inbox email).
  if (pastDueTikTokWaitingScheduleCdnAdvanceCandidate(row, nowMs)) {
    const asset = resolveTikTokWaitingScheduleAsset(row, bag);
    const pubUrl = asset?.url || "";
    const nextBag = {
      ...bag,
      Publish_Asset_URL: pubUrl || bag.Publish_Asset_URL || "",
      TikTok_Draft_Type: "Video",
      TikTok_Draft_Status: "Ready for Assets",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: asset?.kind === "drive"
        ? "past-due-arm: TT Waiting for Schedule + Drive final → Ready for Assets (no premature Published)"
        : "past-due-arm: TT Waiting for Schedule + CDN → Ready for Assets (no premature Published)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: asset?.kind === "drive"
          ? "tiktok_waiting_schedule_drive_advance"
          : "tiktok_waiting_schedule_cdn_advance",
        asset_kind: asset?.kind || null,
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    if (asset?.driveId) nextBag.Final_File_ID = asset.driveId;
    return {
      body: {
        ...(pubUrl ? { publish_asset_url: pubUrl } : {}),
        ...(asset?.kind === "drive" && pubUrl ? { final_file_url: pubUrl } : {}),
        tiktok_draft_type: "Video",
        tiktok_draft_status: "Ready for Assets",
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        auto_publish_enabled: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: asset?.kind === "drive"
        ? "PAST_DUE_TIKTOK_WAITING_SCHEDULE_DRIVE_ADVANCE"
        : "PAST_DUE_TIKTOK_WAITING_SCHEDULE_CDN_ADVANCE",
    };
  }
  if (pastDueReadyToScheduleArmCandidate(row, nowMs)) {
    const media = predueRecoverableMediaUrl(row, bag);
    const nextBag = {
      ...bag,
      Studio_Publish_Dispatch_Note: "past-due-arm: Ready to Publish",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ready_to_schedule",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    if (String(row.platform_output_type || "") === "Facebook Reel" && media) {
      nextBag.FB_Slideshow_Status = "Video Ready";
      nextBag.FB_Slideshow_Public_URL = media;
    }
    return {
      body: {
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        ...(media && !row.publish_asset_url ? { publish_asset_url: media } : {}),
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_READY_TO_SCHEDULE_ARM",
    };
  }
  if (pastDueIgReelContainerPollCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Publish_Next_Retry_At: null,
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note:
        "past-due-arm: clear container_in_progress (poll; RESCUE_SKIP or note)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_reel_container_poll",
        media_id: String(bag.Platform_Media_ID || "").slice(0, 40),
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Publishing",
        publish_retry_eligible: true,
        publish_next_retry_at: null,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_REEL_CONTAINER_POLL",
    };
  }
  if (pastDueIgCarouselAp1cNotDueCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      IG_Carousel_Next_Retry_At: null,
      Publish_Next_Retry_At: null,
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: clear IG carousel next_retry for AP1C",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_carousel_ap1c_not_due",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    delete nextBag.IG_Carousel_Next_Retry_At;
    delete nextBag.Publish_Next_Retry_At;
    const status = String(row.ig_carousel_status || bag.IG_Carousel_Status || "").trim();
    return {
      body: {
        ...(status === "Retry Pending" ? { ig_carousel_status: "Assets Ready" } : {}),
        ig_carousel_next_retry_at: null,
        publish_next_retry_at: null,
        publish_retry_eligible: true,
        publish_status: "Ready to Publish",
        error_messages: { ...nextBag, IG_Carousel_Status: status === "Retry Pending" ? "Assets Ready" : status },
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_CAROUSEL_AP1C_NOT_DUE",
    };
  }
  if (pastDueTikTokPhotoVideoMisrouteCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      TikTok_Draft_Type: "Photo Carousel",
      TikTok_Draft_Status: "Ready for Assets",
      TikTok_Draft_Publish_ID: "",
      TikTok_Publish_ID: "",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: "past-due-arm: TikTok Photo Set was Video draft; rearm Photo Carousel",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "tiktok_photo_video_misroute",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        tiktok_draft_type: "Photo Carousel",
        tiktok_draft_status: "Ready for Assets",
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        publish_next_retry_at: null,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_TIKTOK_PHOTO_VIDEO_MISROUTE",
    };
  }
  if (pastDueIgStoryMediaPublishFatalCandidate(row, nowMs)) {
    const rebookIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
    const nextBag = {
      ...bag,
      IG_Story_Status: "",
      IG_Story_Container_ID: "",
      IG_Story_Post_ID: "",
      IG_Story_Error_Message: "",
      Publish_Error_Stage: "ASSET_DURATION",
      Publish_Error_Message:
        "IG Story media_publish Fatal after FINISHED container — likely asset over Story duration/codec limits. Rebooked +24h; remotion re-render required before republish.",
      Studio_Publish_Dispatch_Note: "past-due-arm: IG Story Fatal after FINISHED → rebook +24h",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_story_media_publish_fatal",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Ready to Schedule",
        publish_retry_eligible: false,
        scheduled_post_date: rebookIso,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_STORY_MEDIA_PUBLISH_FATAL",
    };
  }
  if (pastDueFbPhotoRenderClipListObjectCandidate(row, nowMs)) {
    const clips = unwrapRenderClipList(row);
    const nextBag = {
      ...bag,
      Render_Clip_List_JSON: JSON.stringify(clips),
      Studio_Publish_Dispatch_Note: "past-due-arm: unwrap render_clip_list.clips for FB0 preflight",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_photo_render_clip_list_object",
        clip_count: clips.length,
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        render_clip_list: clips,
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        fb_publish_status: "Ready for Assets",
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_PHOTO_RENDER_CLIP_LIST_OBJECT",
    };
  }
  if (pastDueTikTokVideoDrivePubCdnPreviewCandidate(row, nowMs)) {
    const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
    const nextBag = {
      ...bag,
      Publish_Asset_URL: preview,
      TikTok_Draft_Type: "Video",
      TikTok_Draft_Status: "Ready for Assets",
      Studio_Publish_Dispatch_Note: "past-due-arm: TT Video arm CDN preview over Drive publish URL",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "tiktok_video_drive_pub_cdn_preview",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_asset_url: preview,
        tiktok_draft_type: "Video",
        tiktok_draft_status: "Ready for Assets",
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_TIKTOK_VIDEO_DRIVE_PUB_CDN_PREVIEW",
    };
  }
  if (pastDueFbPhotoPendingFinalizeCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      FB_Photo_IDs: bag.FB_Photo_IDs || bag.FB_Photo_IDs_JSON || "",
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: FB Pending Finalize armed for FB3",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_photo_pending_finalize",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Publishing",
        publish_retry_eligible: true,
        fb_publish_status: "Published Pending Finalize",
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_PHOTO_PENDING_FINALIZE",
    };
  }
  if (pastDueFbReelVideoReadyCdnCandidate(row, nowMs)) {
    const url = fbReelPublicUrl(row, bag);
    const nextBag = {
      ...bag,
      FB_Slideshow_Status: "Video Ready",
      FB_Slideshow_Public_URL: url,
      Publish_Asset_URL: bag.Publish_Asset_URL || url,
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: "past-due-arm: FB Reel CDN → Video Ready",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_reel_video_ready_cdn",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        auto_publish_enabled: true,
        ...(row.publish_asset_url ? {} : { publish_asset_url: url }),
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_REEL_VIDEO_READY_CDN",
    };
  }
  if (pastDueIgStoryContainerPollArmCandidate(row, nowMs)) {
    // This is only the existing-container poll arm. Do not override a
    // disabled publisher, an explicit retry prohibition, saved post evidence,
    // a lock, or a provider cooldown to repair an instruction marker.
    const audit = bag.Studio_Overdue_Evidence_Audit_20261120;
    if (row.auto_publish_enabled === false || String(bag.Platform_Post_ID || "").trim()
        || audit?.automatic_provider_retry_authorized === false
        || String(bag.Publish_Locked_By || "").trim() || String(bag.Publish_Locked_At || "").trim()
        || [row.publish_next_retry_at, bag.Publish_Next_Retry_At].some(value => {
          const text = String(value || "").trim();
          return text && (!Number.isFinite(Date.parse(text)) || Date.parse(text) > nowMs);
        })) return null;
    // A saved-container identity and the exact due schedule are the
    // instruction generation. Legacy unbound receipts can be rebound once;
    // a replacement container or a changed retry flag must not look unchanged.
    const containerId = String(bag.IG_Story_Container_ID).trim();
    const scheduledAt = new Date(Date.parse(row.scheduled_post_date)).toISOString();
    const priorArm = bag[PAST_DUE_PROACTIVE_ARM_RECEIPT];
    if (priorArm?.arm === "ig_story_container_poll_arm"
        && priorArm.airtable_record_id === row.airtable_record_id
        && priorArm.ig_story_container_id === containerId
        && priorArm.scheduled_at === scheduledAt
        && row.publish_status === "Publishing" && bag.IG_Story_Status === "Publishing"
        && row.publish_retry_eligible === true && bag.Publish_Retry_Eligible === true
        && Date.parse(row.scheduled_post_date) === Date.parse(row.studio_scheduled_at)) return null;
    const priorStage = String(bag.Publish_Error_Stage || "").trim();
    // Never wipe AP1_IGS_PUBLISHED_UNVERIFIED or other receipt-hold stages.
    const nextBag = {
      ...bag,
      IG_Story_Status: "Publishing",
      ...(priorStage ? {} : { Publish_Error_Stage: "", Publish_Error_Message: "" }),
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: IG Story container → AP1-IGS-POLL",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_story_container_poll_arm",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
        ig_story_container_id: containerId,
        scheduled_at: scheduledAt,
      },
    };
    return {
      body: {
        publish_status: "Publishing",
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_STORY_CONTAINER_POLL_ARM",
    };
  }
  if (pastDueIgStoryRtpCdnCreateArmCandidate(row, nowMs)) {
    const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
    const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
    const selected = String(bag.Selected_Clip_1_URL || bag.Clip_1_URL || "").trim();
    const cdn = /^https:\/\/media\.chicagoshining\.com\//i.test(pub) ? pub
      : (/^https:\/\/media\.chicagoshining\.com\//i.test(preview) ? preview : selected);
    // AP1-IGS create rejects IG_Story_Status=Failed even with a CDN package.
    const nextBag = {
      ...bag,
      Publish_Asset_URL: cdn,
      Studio_Preview_URL: bag.Studio_Preview_URL || preview || cdn,
      IG_Story_Status: "Ready",
      IG_Story_Error_Message: "",
      IG_Story_Response_JSON: "",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: /^https:\/\/media\.chicagoshining\.com\//i.test(pub) || /^https:\/\/media\.chicagoshining\.com\//i.test(preview)
        ? "past-due-arm: IG Story RTP + CDN → AP1-IGS create"
        : "past-due-arm: IG Story RTP + Selected_Clip CDN → AP1-IGS create",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_story_rtp_cdn_create_arm",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_asset_url: cdn,
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        publish_next_retry_at: null,
        auto_publish_enabled: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_STORY_RTP_CDN_CREATE_ARM",
    };
  }
  if (pastDueFbStoryCdnPreviewArmCandidate(row, nowMs)) {
    const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
    const nextBag = {
      ...bag,
      Publish_Asset_URL: preview,
      Studio_Preview_URL: bag.Studio_Preview_URL || preview,
      FB_Publish_Status: bag.FB_Publish_Status || "Ready for Assets",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: "past-due-arm: FB Story CDN preview → Publish_Asset_URL for FB-STORY-GRAPH",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_story_cdn_preview_arm",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_asset_url: preview,
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        auto_publish_enabled: true,
        fb_publish_status: row.fb_publish_status || "Ready for Assets",
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_STORY_CDN_PREVIEW_ARM",
    };
  }
  if (pastDueFbPhotoImageOutputSelectedCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Image_Output_Selected: true,
      Auto_Publish_Enabled: true,
      FB_Publish_Status: "Ready for Assets",
      Studio_Publish_Dispatch_Note: "past-due-arm: FB Photo Image_Output_Selected for FB0",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_photo_image_output_selected",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        image_output_selected: true,
        auto_publish_enabled: true,
        fb_publish_status: "Ready for Assets",
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_PHOTO_IMAGE_OUTPUT_SELECTED",
    };
  }
  if (pastDueFbPhotoPublishingNoPostCandidate(row, nowMs)) {
    const lockAt = Date.parse(String(bag.Publish_Locked_At || ""));
    const staleLock = !String(bag.Publish_Locked_By || "").trim()
      || !Number.isFinite(lockAt)
      || lockAt <= nowMs - 10 * 60 * 1000;
    const nextBag = {
      ...bag,
      FB_Publish_Status: "Ready for Assets",
      Auto_Publish_Enabled: true,
      ...(staleLock ? { Publish_Locked_By: "", Publish_Locked_At: null } : {}),
      Studio_Publish_Dispatch_Note: "past-due-arm: FB Photo Publishing with no post id → Ready for Assets for FB0",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_photo_publishing_no_post",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        fb_publish_status: "Ready for Assets",
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        auto_publish_enabled: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_PHOTO_PUBLISHING_NO_POST",
    };
  }
  if (pastDueYoutubeVideoIdStageCatchupCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      YouTube_Stage: "YT2",
      YouTube_Upload_Status: bag.YouTube_Upload_Status || "Uploaded",
      Studio_Publish_Dispatch_Note: "past-due-arm: YT video id present → YT2",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "youtube_video_id_stage_catchup",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Publishing",
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_YOUTUBE_VIDEO_ID_STAGE_CATCHUP",
    };
  }
  if (pastDueFbStoryRtpCdnGraphArmCandidate(row, nowMs)) {
    const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
    const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
    const cdn = /^https:\/\/media\.chicagoshining\.com\//i.test(pub) ? pub : preview;
    const nextBag = {
      ...bag,
      Publish_Asset_URL: cdn,
      Studio_Preview_URL: bag.Studio_Preview_URL || preview || cdn,
      FB_Publish_Status: "Ready for Assets",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note:
        "past-due-arm: FB Story RTP + CDN → Ready for Assets for FB-STORY-GRAPH",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "fb_story_rtp_cdn_graph_arm",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_asset_url: cdn,
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        auto_publish_enabled: true,
        fb_publish_status: "Ready for Assets",
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_FB_STORY_RTP_CDN_GRAPH_ARM",
    };
  }
  if (pastDueIgReelMediaIdPollArmCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note:
        "past-due-arm: IG Reel Platform_Media_ID + RTP → Publishing for poll",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_reel_media_id_poll_arm",
        media_id: String(bag.Platform_Media_ID || "").slice(0, 40),
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Publishing",
        publish_retry_eligible: true,
        publish_next_retry_at: null,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_REEL_MEDIA_ID_POLL_ARM",
    };
  }
  if (pastDueYoutubePackageReadyYt0ArmCandidate(row, nowMs)) {
    const pub = String(row.publish_asset_url || bag.Publish_Asset_URL || "").trim();
    const preview = String(row.studio_preview_url || bag.Studio_Preview_URL || "").trim();
    const cdn = /^https:\/\/media\.chicagoshining\.com\//i.test(pub)
      ? pub
      : (/^https:\/\/media\.chicagoshining\.com\//i.test(preview) ? preview : pub);
    const nextBag = {
      ...bag,
      YouTube_Stage: "YT0",
      YouTube_Video_ID: "",
      Publish_Asset_URL: cdn || bag.Publish_Asset_URL || "",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: "past-due-arm: YT Short no video id → YT0 for YTS",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "youtube_package_ready_yt0_arm",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        ...(cdn ? { publish_asset_url: cdn } : {}),
        youtube_stage: "YT0",
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        auto_publish_enabled: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_YOUTUBE_PACKAGE_READY_YT0_ARM",
    };
  }
  if (pastDueIgCarouselExpiredChildrenCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      IG_Carousel_Status: "Assets Ready",
      IG_Carousel_Parent_Status: "Not Created",
      IG_Carousel_Children_Ready_Count: 0,
      IG_Carousel_Error_Stage: "AP4C Parent Publishing",
      IG_Carousel_Error_Message: "expired media: Instagram carousel child containers are older than 24 hours; recreate from staged public assets",
      IG_Carousel_Next_Retry_At: null,
      Publish_Next_Retry_At: null,
      Publish_Locked_At: null,
      Publish_Locked_By: "",
      Publish_Started_At: null,
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: expired IG carousel children → Assets Ready for AP1C recreate",
      [PAST_DUE_IG_CAROUSEL_STALE_CHILDREN_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
        children_verified_at: bag.IG_Carousel_Children_JSON || null,
      },
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_carousel_expired_children",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    delete nextBag.IG_Carousel_Next_Retry_At;
    delete nextBag.Publish_Next_Retry_At;
    return {
      body: {
        ig_carousel_status: "Assets Ready",
        ig_carousel_children_ready_count: 0,
        ig_carousel_next_retry_at: null,
        publish_next_retry_at: null,
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        auto_publish_enabled: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_CAROUSEL_EXPIRED_CHILDREN",
    };
  }
  if (pastDueIgCarouselStaleLockCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Publish_Locked_At: null,
      Publish_Locked_By: "",
      Publish_Started_At: null,
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: stale IG carousel lock cleared for AP3C",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_carousel_stale_lock",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_CAROUSEL_STALE_LOCK",
    };
  }
  if (pastDueIgCarouselAp0cRearmCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      IG_Carousel_Status: "Ready for Asset Prep",
      IG_Carousel_Error_Stage: "",
      IG_Carousel_Error_Message: "",
      IG_Carousel_Next_Retry_At: null,
      Publish_Next_Retry_At: null,
      Studio_Publish_Dispatch_Note:
        "past-due-arm: IG Carousel children_ready=0 → Ready for Asset Prep (AP0C)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_carousel_ap0c_rearm",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    delete nextBag.IG_Carousel_Next_Retry_At;
    delete nextBag.Publish_Next_Retry_At;
    return {
      body: {
        ig_carousel_status: "Ready for Asset Prep",
        ig_carousel_children_ready_count: 0,
        ig_carousel_next_retry_at: null,
        publish_next_retry_at: null,
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_CAROUSEL_AP0C_REARM",
    };
  }
  if (pastDueAssetHoldRebookCandidate(row, nowMs)) {
    const rebookIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
    const priorStage = String(bag.Publish_Error_Stage || "").trim();
    const errMsg = String(bag.Publish_Error_Message || "").trim();
    const stage = priorStage
      || (row.platform === "TikTok" ? "TIKTOK_9X16_REQUIRED"
        : /approved_manifest_source_invalid/i.test(errMsg) ? "approved_manifest_source_invalid"
          : /native_ig_gallery|native_gallery|facebook_not_ready_for_photo_media/i.test(errMsg)
            ? "native_gallery_hold"
            : "FB_STORY_NO_MEDIA");
    const nextBag = {
      ...bag,
      Publish_Error_Stage: stage,
      Studio_Publish_Dispatch_Note: "past-due-arm: asset hold rebook +24h",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "asset_hold_rebook",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Ready to Schedule",
        publish_retry_eligible: false,
        scheduled_post_date: rebookIso,
        studio_scheduled_at: rebookIso,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_ASSET_HOLD_REBOOK",
    };
  }
  return null;
}

// #4874: a local proactive-arm patch is not a scheduling reservation.
// #1023 demonstrated why: asset_hold_rebook advanced both canonical clocks
// while an earlier fenced move was quarantined. Never use this metadata RPC
// to establish a new calendar booking, even if reservation authority is
// disabled/unavailable. Ordinary MAE/QA retains ownership of a real move.
export function pastDueArmMovesSchedule(row, patch) {
  if (!patch?.body || !Object.hasOwn(patch.body, "scheduled_post_date")) return false;
  const before = Date.parse(String(row?.scheduled_post_date || ""));
  const after = Date.parse(String(patch.body.scheduled_post_date || ""));
  return !Number.isFinite(before) || !Number.isFinite(after) || before !== after;
}

export async function studioHealPastDueProactiveArm(env, options = {}) {
  if (!overdueNativeFenceEnabled(env)) return healPastDueProactiveArm(env, options);
  const result = await withOverdueExecutionFence(env.STUDIO_MEDIA, "legacy",
    () => healPastDueProactiveArm(env, options), { scope: "arm", interruptedAfterMs: INTERRUPTED_AFTER_MS });
  return result.status === "returned" ? result.result :
    {dirtyIds:[], healed:[], failed:[], scanned:0, matched:0, skipped:result.status};
}
async function healPastDueProactiveArm(env, options = {}) {
  env=withSupabaseEgressLane(env,'past_due_legacy');
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [], dirtyIds: [], scanned: 0, matched: 0, failed: [] };
  }
  // Overnight tip waves (~30) exceed the old limit-16 / scan-180 window; raise both.
  const limit = Math.max(1, Math.min(32, Number(options.limit || 24)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type", "format",
    "studio_output_type", "review_status", "output_status", "publish_status",
    "do_not_publish", "test_run_id", "published_at", "platform_post_url",
    "scheduled_post_date", "studio_scheduled_at", "publish_hold_reason", "publish_hold_set_at",
    "publish_asset_url", "final_file_url", "studio_preview_url",
    "selected_assets", "render_clip_list", "selected_clip_count", "image_count",
    pastDueArmBagSelect(), "ig_carousel_status",
    "ig_carousel_next_retry_at", "ig_carousel_children_ready_count",
    "publish_next_retry_at", "publish_retry_eligible", "tiktok_draft_type",
    "tiktok_draft_status", "fb_publish_status", "image_output_selected",
    "auto_publish_enabled", "content_profile_id",
  ].join(",");
  const scanLimit = Math.max(limit * 16, 320);
  const scope = "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&or=("
    + "publish_status.eq." + encodeURIComponent("\"Ready to Schedule\"") + ","
    + "publish_status.eq.Failed,"
    + "publish_status.eq." + encodeURIComponent("\"Ready to Publish\"") + ","
    + "publish_status.eq.Publishing,"
    + "publish_status.eq." + encodeURIComponent("\"Package Ready\"") + ","
    + "publish_status.eq." + encodeURIComponent("\"Waiting for Schedule\"")
    + ")";
  // #5098: this runs every minute over ~130 overdue rows (~11 KB each). With an
  // R2 cache, read only id/version for the same scope and fetch full columns for
  // changed rows; identical rows, full rescan hourly or on any doubt.
  const deltaCache = options.deltaCache === undefined ? makeDashboardRowCache(env, "past-due-heal") : options.deltaCache;
  const projected = deltaCache
    ? (await scanDashboardOutputs({
        get: (path) => supabaseRest(env, path),
        scan: async (get, path) => {
          const page = await get(path + "&order=scheduled_post_date.asc,airtable_record_id.asc&limit=" + scanLimit);
          if (!Array.isArray(page) || page.length > scanLimit) throw new Error("past_due_proactive_arm_inventory_unavailable");
          return page;
        },
        basePath: scope, select, ownerPart: "", profileUuid: null, cacheKey: "latest", cache: deltaCache, now: nowMs,
      })).rows
    : await supabaseRest(env, scope + "&select=" + select + "&order=scheduled_post_date.asc&limit=" + scanLimit);
  if (!Array.isArray(projected)) throw new Error("past_due_proactive_arm_inventory_unavailable");
  const rows = projected.map(pastDueArmRowFromProjection);
  const historical = await readHistoricalPastDuePriority(env.STUDIO_MEDIA, nowMs);

  // Prefer Failed tips (Home Failed hangers) before receipt-less Ready rows, then
  // tips that never received a receipt so a prior partial wave cannot starve new shapes.
  const ordered = [...rows].sort((a, b) => {
    const aFailed = String(a.publish_status || "").trim() === "Failed" ? 0 : 1;
    const bFailed = String(b.publish_status || "").trim() === "Failed" ? 0 : 1;
    if (aFailed !== bFailed) return aFailed - bFailed;
    const historicalRank=historicalPastDueRank(historical,a)-historicalPastDueRank(historical,b);
    if(historicalRank) return historicalRank;
    const aHas = Boolean(bagOf(a)[PAST_DUE_PROACTIVE_ARM_RECEIPT]);
    const bHas = Boolean(bagOf(b)[PAST_DUE_PROACTIVE_ARM_RECEIPT]);
    if (aHas !== bHas) return aHas ? 1 : -1;
    return Date.parse(String(a.scheduled_post_date || "")) - Date.parse(String(b.scheduled_post_date || ""));
  });

  const healed = [];
  const dirtyIds = [];
  const failed = [];
  const deferredScheduleMoves = [];
  let deferredScheduleMoveCount = 0;
  const deferredRemoteVerification = [];
  let deferredRemoteVerificationCount = 0;
  let matched = 0;
  const writePatch = async (row, patch) => {
    // Lean scan bags omit bulky Home receipts. Merge only changed keys so a
    // PATCH of the lean bag cannot erase the stored error_messages document.
    const columns = { ...(patch.body || {}) };
    const nextBag = columns.error_messages;
    delete columns.error_messages;
    const delta = nextBag
      ? pastDueArmErrorMessageDelta(bagOf(row), nextBag)
      : { set: {}, remove: [] };
    await supabaseRest(env, "rpc/studio_past_due_arm_write", {
      method: "POST",
      body: {
        p_record_id: row.airtable_record_id,
        p_columns: columns,
        p_error_set: delta.set,
        p_error_remove: delta.remove,
      },
    });
  };
  // Owner-approved one-time resend, at most one Story per run. A failure here
  // leaves the row to the ordinary no-replay arm below.
  let ownerResend = null;
  try {
    ownerResend = await releaseFbStoryOwnerResend(env, rows, { nowMs, write: writePatch });
    if (ownerResend) {
      dirtyIds.push(ownerResend.id);
      healed.push({ key: "FB_STORY_OWNER_RESEND", id: ownerResend.id, output_id: ownerResend.output_id });
    }
  } catch (error) {
    console.warn("Facebook Story owner resend not released", String(error?.message || error).slice(0, 180));
  }
  for (const row of ordered) {
    if (row.airtable_record_id === ownerResend?.id) continue;
    if (tiktokOwnerHandoffSettled(row)) continue; // The owner finishes this one.
    if (healed.length >= limit) break;
    let patch = null;
    try {
      if (pastDueFbStorySavedIdentityRequiresVerification(row, nowMs)) {
        deferredRemoteVerificationCount += 1;
        if (deferredRemoteVerification.length < limit) deferredRemoteVerification.push({
          id: row.airtable_record_id, output_id: row.output_number ?? null,
          reason: "facebook_story_saved_identity_requires_remote_verification",
        });
        continue;
      }
      patch = pastDueProactiveArmPatch(row, nowMs);
    } catch (error) {
      failed.push({
        id: row.airtable_record_id,
        output_id: row.output_number ?? null,
        error: String(error?.message || error).slice(0, 180),
        phase: "patch",
      });
      continue;
    }
    if (!patch) continue;
    matched += 1;
    // Do not partially apply a schedule-changing patch: status, provider
    // receipts, holds and both clocks must remain intact until the existing
    // reservation owner can perform a fenced operation. This adds no read,
    // write, scheduler or retry. Report the true blocker, not a healed row.
    if (pastDueArmMovesSchedule(row, patch)) {
      deferredScheduleMoveCount += 1;
      if (deferredScheduleMoves.length < limit) deferredScheduleMoves.push({
        key: patch.key, id: row.airtable_record_id, output_id: row.output_number ?? null,
        reason: "schedule_reservation_required",
      });
      continue;
    }
    // A missing or stale studio clock keeps fresh video from listing the tip.
    // The arm already rewrites these rows; copy the due time onto the clock
    // without moving scheduled_post_date. Holds stay untouched.
    if (patch.body && row.scheduled_post_date && !String(row.publish_hold_reason || "").trim()
        && !patch.body.studio_scheduled_at) {
      const dueMs = Date.parse(String(row.scheduled_post_date));
      const clockMs = Date.parse(String(row.studio_scheduled_at || ""));
      if (Number.isFinite(dueMs) && clockMs !== dueMs) {
        patch.body.studio_scheduled_at = row.scheduled_post_date;
      }
    }
    try {
      await writePatch(row, patch);
      dirtyIds.push(row.airtable_record_id);
      healed.push({
        key: patch.key,
        id: row.airtable_record_id,
        output_id: row.output_number ?? null,
      });
    } catch (error) {
      // One bad PATCH must not abort the rest of the wave (zero-receipt class).
      failed.push({
        id: row.airtable_record_id,
        output_id: row.output_number ?? null,
        key: patch.key,
        error: String(error?.message || error).slice(0, 180),
        phase: "write",
      });
    }
  }
  const deferred = {
    ...(deferredScheduleMoveCount ? {
      deferred_schedule_move_count: deferredScheduleMoveCount,
      deferred_schedule_moves: deferredScheduleMoves,
    } : {}),
    ...(deferredRemoteVerificationCount ? {
      deferred_remote_verification_count: deferredRemoteVerificationCount,
      deferred_remote_verification: deferredRemoteVerification,
    } : {}),
  };
  console.info("Studio Past Due proactive arm heal", JSON.stringify({
    count: healed.length,
    scanned: rows.length,
    matched,
    failed: failed.length,
    healed,
    failed_rows: failed.slice(0, 8),
    ...deferred,
  }));
  return { healed, dirtyIds: [...new Set(dirtyIds)], scanned: rows.length, matched, failed, ...deferred };
}
