import test from "node:test";
import assert from "node:assert/strict";
import {
  pastDueReadyToScheduleArmCandidate,
  pastDueIgReelContainerPollCandidate,
  pastDueIgCarouselAp1cNotDueCandidate,
  pastDueTikTokPhotoVideoMisrouteCandidate,
  pastDueIgStoryMediaPublishFatalCandidate,
  pastDueFbPhotoRenderClipListObjectCandidate,
  pastDueTikTokVideoDrivePubCdnPreviewCandidate,
  pastDueFbPhotoPendingFinalizeCandidate,
  pastDueFbReelVideoReadyCdnCandidate,
  pastDueTikTokEmailHandoffPublishedCandidate,
  pastDueIgStoryContainerPollArmCandidate,
  pastDueIgStoryPublishedUnverifiedRestoreCandidate,
  pastDueIgStoryRtpCdnCreateArmCandidate,
  pastDueFbStorySavedIdentityRequiresVerification,
  pastDueFbStoryCdnPreviewArmCandidate,
  pastDueFbStoryReadyToScheduleCdnArmCandidate,
  pastDueFbPhotoImageOutputSelectedCandidate,
  pastDueYoutubeVideoIdStageCatchupCandidate,
  pastDueAssetHoldRebookCandidate,
  pastDueFbStoryRtpCdnGraphArmCandidate,
  pastDueTikTokWaitingScheduleCdnAdvanceCandidate,
  pastDueTikTokWaitingScheduleDriveAdvanceCandidate,
  resolveTikTokWaitingScheduleAsset,
  pastDueIgReelMediaIdPollArmCandidate,
  pastDueYoutubePackageReadyYt0ArmCandidate,
  pastDueIgCarouselAp0cRearmCandidate,
  pastDueIgCarouselExpiredChildrenCandidate,
  pastDueIgCarouselStaleLockCandidate,
  pastDueFbStoryCountedNoMediaCandidate,
  pastDueSafetyHoldManualCandidate,
  pastDueUnverifiedRetryFenceCandidate,
  PAST_DUE_UNVERIFIED_RETRY_FENCE_HOLD,
  pastDueIgReelStaleLockCandidate,
  pastDueIgReelCdnPreviewArmCandidate,
  pastDueFbPhotoStaleLockCandidate,
  pastDueFbPhotoPublishingNoPostCandidate,
  pastDueFbPhotoIdsReadyCandidate,
  pastDueFbPhotoSavedSetIncomplete,
  parseFbPhotoIdsJson,
  pastDueIgStoryStillOnlyHoldCandidate,
  pastDueIgStoryStillOnly,
  pastDueIgReelSavedIdentityRequiresReconciliation,
  pastDueTikTokCdnBlankDraftCandidate,
  pastDueTikTokInboxIdProcessingCandidate,
  pastDueProactiveArmPatch,
  pastDueArmErrorMessageDelta,
  pastDueArmMovesSchedule,
  studioHealPastDueProactiveArm,
  PAST_DUE_PROACTIVE_ARM_RECEIPT,
  PAST_DUE_ARM_BAG_KEYS,
  pastDueArmBagSelect,
  pastDueArmRowFromProjection,
} from "./past-due-proactive-arm-heal.mjs";
import { igStoryContainerIsDead } from "./past-due-guarded-finish.mjs";
import { predueRecoverableMediaUrl } from "./predue-hygiene.mjs";
import { readFileSync } from "node:fs";

const NOW = Date.parse("2026-12-08T02:00:00.000Z");
const URL = "https://media.chicagoshining.com/studio/previews/rec0oZrahg6RoTtP3/jobs/job.mp4";

function projectedBag(bag) {
  const out = {};
  PAST_DUE_ARM_BAG_KEYS.forEach((key, i) => { out[`b${i}`] = key in bag ? bag[key] : null; });
  return out;
}

function row(overrides = {}) {
  return {
    airtable_record_id: "rec0oZrahg6RoTtP3",
    output_number: 6835,
    platform: "Instagram",
    platform_output_type: "Instagram Reel",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    publish_status: "Ready to Schedule",
    do_not_publish: false,
    test_run_id: null,
    published_at: null,
    platform_post_url: null,
    scheduled_post_date: "2026-12-08T00:29:39.000Z",
    publish_asset_url: URL,
    studio_preview_url: URL,
    final_file_url: URL,
    error_messages: {},
    ...overrides,
  };
}

test("Ready to Schedule past due with CDN arms Ready to Publish", () => {
  assert.equal(pastDueReadyToScheduleArmCandidate(row(), NOW), true);
  const patch = pastDueProactiveArmPatch(row(), NOW);
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.ok(patch.body.error_messages[PAST_DUE_PROACTIVE_ARM_RECEIPT]);
});

test("FB Reel Ready to Schedule also stamps Video Ready from preview", () => {
  const patch = pastDueProactiveArmPatch(row({
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    publish_asset_url: null,
    final_file_url: null,
    studio_preview_url: URL,
  }), NOW);
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.equal(patch.body.error_messages.FB_Slideshow_Status, "Video Ready");
  assert.equal(patch.body.error_messages.FB_Slideshow_Public_URL, URL);
});

test("RESCUE_SKIP container_in_progress with media id clears for poll", () => {
  const r = row({
    publish_status: "Publishing",
    error_messages: {
      Publish_Error_Stage: "RESCUE_SKIP",
      Publish_Error_Message: "skipped: container_in_progress",
      Platform_Media_ID: "17914261023575604",
    },
  });
  assert.equal(pastDueIgReelContainerPollCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_REEL_CONTAINER_POLL");
  assert.equal(patch.body.error_messages.Publish_Error_Stage, "");
  assert.equal(patch.body.publish_status, "Publishing");
});

test("blank stage + container_in_progress note still arms IG Reel poll (11716)", () => {
  const r = row({
    publish_status: "Publishing",
    error_messages: {
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: "skipped: container_in_progress",
      Platform_Media_ID: "18131269531917943",
    },
  });
  assert.equal(pastDueIgReelContainerPollCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_REEL_CONTAINER_POLL");
  assert.equal(patch.body.publish_retry_eligible, true);
});

test("RESCUE_SKIP without media id is not healed here", () => {
  assert.equal(pastDueIgReelContainerPollCandidate(row({
    publish_status: "Publishing",
    error_messages: {
      Publish_Error_Stage: "RESCUE_SKIP",
      Publish_Error_Message: "skipped: container_in_progress",
    },
  }), NOW), false);
});

test("IG carousel future next_retry clears for AP1C", () => {
  const r = row({
    platform_output_type: "Instagram Carousel",
    publish_status: "Ready to Publish",
    ig_carousel_status: "Assets Ready",
    ig_carousel_next_retry_at: "2026-12-08T03:55:00.000Z",
  });
  assert.equal(pastDueIgCarouselAp1cNotDueCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_CAROUSEL_AP1C_NOT_DUE");
  assert.equal(patch.body.ig_carousel_next_retry_at, null);
  assert.equal(patch.body.publish_retry_eligible, true);
});

test("TikTok Photo Set Video draft misroute rearms Photo Carousel", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Slideshow",
    format: "Photo Set",
    publish_status: "Failed",
    tiktok_draft_type: "Video",
    tiktok_draft_status: "Retry Pending",
    error_messages: {
      Publish_Error_Message: "TikTok draft processing failed: duration_check",
      TikTok_Draft_Publish_ID: "v_inbox_url~v2.deadbeef",
    },
  });
  assert.equal(pastDueTikTokPhotoVideoMisrouteCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_PHOTO_VIDEO_MISROUTE");
  assert.equal(patch.body.tiktok_draft_type, "Photo Carousel");
  assert.equal(patch.body.error_messages.TikTok_Draft_Publish_ID, "");
});

test("IG Story FINISHED+Fatal media_publish rebooks +24h", () => {
  const r = row({
    platform_output_type: "Instagram Story",
    publish_status: "Ready to Publish",
    error_messages: {
      IG_Story_Status: "Failed",
      IG_Story_Container_ID: "17914386204575604",
      IG_Story_Error_Message:
        "IG Story media_publish failed. HTTP status: 400. Response: Fatal",
      IG_Story_Response_JSON:
        "Container status: {'status_code': 'FINISHED'} Publish response: Fatal",
    },
  });
  assert.equal(pastDueIgStoryMediaPublishFatalCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_STORY_MEDIA_PUBLISH_FATAL");
  assert.equal(patch.body.publish_status, "Ready to Schedule");
  assert.equal(patch.body.publish_retry_eligible, false);
  assert.equal(patch.body.error_messages.Publish_Error_Stage, "ASSET_DURATION");
  assert.equal(patch.body.error_messages.IG_Story_Container_ID, "");
  assert.ok(Date.parse(patch.body.scheduled_post_date) > NOW);
});

test("FB Photo render_clip_list object unwraps clips array", () => {
  const clips = [
    { order: 1, url: "https://media.chicagoshining.com/studio/previews/lettered/recU31pllksSHrbX9/0.jpg" },
    { order: 2, url: "https://media.chicagoshining.com/studio/previews/lettered/recU31pllksSHrbX9/1.jpg" },
  ];
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    render_clip_list: { clips },
  });
  assert.equal(pastDueFbPhotoRenderClipListObjectCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_PHOTO_RENDER_CLIP_LIST_OBJECT");
  assert.deepEqual(patch.body.render_clip_list, clips);
});

test("TikTok Video Drive publish URL arms CDN preview", () => {
  const preview = "https://media.chicagoshining.com/studio/previews/recEkLNH6kYcXKDVa/jobs/job.mp4";
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Publish",
    publish_asset_url: "https://drive.google.com/file/d/1abc/view",
    studio_preview_url: preview,
    tiktok_draft_status: null,
  });
  assert.equal(pastDueTikTokVideoDrivePubCdnPreviewCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_VIDEO_DRIVE_PUB_CDN_PREVIEW");
  assert.equal(patch.body.publish_asset_url, preview);
  assert.equal(patch.body.tiktok_draft_status, "Ready for Assets");
});

test("FB Photo Pending Finalize with post id arms FB3 eligibility", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Publishing",
    fb_publish_status: "Published Pending Finalize",
    error_messages: {
      Platform_Post_ID: "1344485802076021_122134823091474000",
      FB_Photo_IDs_JSON: "[\"1\",\"2\"]",
    },
  });
  assert.equal(pastDueFbPhotoPendingFinalizeCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_PHOTO_PENDING_FINALIZE");
  assert.equal(patch.body.publish_status, "Publishing");
  assert.equal(patch.body.publish_retry_eligible, true);
});

test("FB Reel Ready to Render + CDN arms Video Ready", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    publish_status: "Ready to Publish",
    publish_asset_url: URL,
    error_messages: { FB_Slideshow_Status: "Ready to Render" },
  });
  assert.equal(pastDueFbReelVideoReadyCdnCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_REEL_VIDEO_READY_CDN");
  assert.equal(patch.body.error_messages.FB_Slideshow_Status, "Video Ready");
});

test("TikTok emailed handoff parks Manual Needed — never premature Published", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Publish",
    error_messages: { TikTok_Draft_Email_Sent_At: "2026-12-09T12:00:00Z" },
  });
  assert.equal(pastDueTikTokEmailHandoffPublishedCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_EMAIL_HANDOFF_MANUAL");
  assert.equal(patch.body.publish_status, "Manual Publish Required");
  assert.match(patch.body.tiktok_draft_status, /Draft Delivered/);
  assert.equal(patch.body.published_at, undefined);
  assert.notEqual(patch.body.publish_status, "Published");
});

test("TikTok Draft Delivered + inbox id parks Manual Needed without email stamp (11615)", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Publish",
    tiktok_draft_status: "Draft Delivered — Manual Action Required",
    error_messages: { TikTok_Draft_Publish_ID: "v_inbox_url~v2.7718330597445404703" },
  });
  assert.equal(pastDueTikTokEmailHandoffPublishedCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_EMAIL_HANDOFF_MANUAL");
  assert.equal(patch.body.publish_status, "Manual Publish Required");
  assert.ok(patch.body.error_messages.TikTok_Draft_Email_Sent_At);
  assert.notEqual(patch.body.publish_status, "Published");
});

test("native_ig_gallery_manifest_incomplete rebooks +24h (not AP0C storm)", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    format: "Carousel",
    publish_status: "Ready to Publish",
    ig_carousel_status: "Retry Pending",
    ig_carousel_children_ready_count: 0,
    error_messages: {
      Publish_Error_Stage: "native_ig_gallery_manifest_incomplete",
      Publish_Error_Message: "IG Carousel AP1C native_ig_gallery_manifest_incomplete after AP0C; rebooked +24h",
      Selected_Clip_1_URL: "https://media.chicagoshining.com/a.jpg",
      Selected_Clip_2_URL: "https://media.chicagoshining.com/b.jpg",
    },
    render_clip_list: [
      { url: "https://media.chicagoshining.com/a.jpg" },
      { url: "https://media.chicagoshining.com/b.jpg" },
    ],
  });
  assert.equal(pastDueAssetHoldRebookCandidate(r, NOW), true);
  assert.equal(pastDueIgCarouselAp0cRearmCandidate(r, NOW), false);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_ASSET_HOLD_REBOOK");
  assert.ok(Date.parse(patch.body.scheduled_post_date) > NOW);
});

test("IG carousel slide-fence error rebooks +24h even when publish stage is blank", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    publish_status: "Ready to Publish",
    ig_carousel_status: "Assets Ready",
    ig_carousel_children_ready_count: 0,
    error_messages: {
      IG_Carousel_Error_Message: "QA-IG-AP1C-NATIVE-PREFLIGHT: native_ig_gallery_canonical_slides_missing_or_partial QA-IG-AP1C-RETRY-FENCED: inspect exact slide identities before rearming.",
      Selected_Clip_1_URL: "https://media.chicagoshining.com/a.jpg",
      Selected_Clip_2_URL: "https://media.chicagoshining.com/b.jpg",
      IG_Carousel_Next_Retry_At: "2099-01-01T00:00:00.000Z",
    },
  });
  assert.equal(pastDueAssetHoldRebookCandidate(r, NOW), true);
  assert.equal(pastDueIgCarouselAp0cRearmCandidate(r, NOW), false);
  assert.equal(pastDueIgCarouselAp1cNotDueCandidate(r, NOW), false);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_ASSET_HOLD_REBOOK");
  assert.ok(Date.parse(patch.body.scheduled_post_date) > NOW);
  assert.notEqual(patch.body.publish_status, "Published");
});

test("counted FB Story with no media id is parked Failed and is not replayed", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Story",
    publish_status: "Ready to Publish",
    publish_asset_url: URL,
    error_messages: {
      Studio_Publish_Dispatch_Count: 1,
      Studio_Publish_Dispatch_At: "2026-10-22T19:42:32.051Z",
      Studio_Publish_Dispatch_Note: "past-due-arm: FB Story RTP + CDN → Ready for Assets for FB-STORY-GRAPH",
    },
  });
  assert.equal(pastDueFbStoryCountedNoMediaCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_STORY_COUNTED_NO_MEDIA");
  assert.equal(patch.body.publish_status, "Failed");
  assert.equal(patch.body.auto_publish_enabled, false);
  assert.equal(patch.body.error_messages.Publish_Error_Stage, "FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING");
  assert.equal(patch.body.published_at, undefined);
  assert.equal(patch.body.platform_post_url, undefined);
  const firstSend = row({
    platform: "Facebook",
    platform_output_type: "Facebook Story",
    publish_status: "Ready to Publish",
    publish_asset_url: URL,
    error_messages: { Studio_Publish_Dispatch_Count: 0 },
  });
  assert.equal(pastDueFbStoryCountedNoMediaCandidate(firstSend, NOW), false);
});

test("an unverified 2099 retry fence becomes a Home hold and is not republished", () => {
  const r = row({
    output_number: 4999,
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    publish_status: "Ready to Publish",
    auto_publish_enabled: true,
    publish_next_retry_at: "2099-01-01T00:00:00.000Z",
    error_messages: {
      Studio_Publish_Dispatch_Count: 2,
      FB_Slideshow_Status: "Video Ready",
      Studio_Overdue_Evidence_Audit_20261120: {
        automatic_provider_retry_authorized: false,
        provider_verification: "NOT VERIFIED",
      },
    },
  });
  assert.equal(pastDueUnverifiedRetryFenceCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_UNVERIFIED_RETRY_FENCE");
  assert.equal(patch.body.publish_hold_reason, PAST_DUE_UNVERIFIED_RETRY_FENCE_HOLD);
  assert.equal(patch.body.auto_publish_enabled, false);
  assert.equal(patch.body.publish_retry_eligible, false);
  assert.equal(patch.body.publish_next_retry_at, undefined);
  assert.equal(patch.body.publish_status, undefined);
  assert.equal(patch.body.published_at, undefined);
  assert.equal(patch.body.scheduled_post_date, undefined);
  assert.equal(pastDueUnverifiedRetryFenceCandidate({ ...r, publish_hold_reason: PAST_DUE_UNVERIFIED_RETRY_FENCE_HOLD }, NOW), false);
  assert.equal(pastDueUnverifiedRetryFenceCandidate({ ...r, publish_next_retry_at: null }, NOW), false);
  assert.equal(pastDueUnverifiedRetryFenceCandidate({
    ...r,
    error_messages: { ...r.error_messages, Platform_Media_ID: "123" },
  }, NOW), false);
});

test("a safety hold turns auto publish off and is not stamped Published", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Ready to Publish",
    auto_publish_enabled: true,
    publish_hold_reason: "Recovery fanout requires separate safety verification before publishing.",
  });
  assert.equal(pastDueSafetyHoldManualCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_SAFETY_HOLD_MANUAL");
  assert.equal(patch.body.auto_publish_enabled, false);
  assert.equal(patch.body.publish_status, undefined);
  assert.equal(patch.body.published_at, undefined);
  assert.equal(patch.body.platform_post_url, undefined);
  assert.equal(pastDueSafetyHoldManualCandidate({ ...r, auto_publish_enabled: false }, NOW), false);
});

test("a dead IG Story container is not re-armed for poll", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Story",
    publish_status: "Publishing",
    error_messages: {
      IG_Story_Container_ID: "17915033532575604",
      IG_Story_Status: "Publishing",
      IG_Story_Error_Message: "IG Story container processing failed or expired. Status HTTP ERROR. Response: Error: Media upload has failed with error code 2207085",
    },
  });
  assert.equal(pastDueIgStoryContainerPollArmCandidate(r, NOW), false);
});

test("a stale IG Reel Publish_Started_At is cleared for AP1-IG create", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Reel",
    studio_output_type: "Reel",
    publish_status: "Ready to Publish",
    publish_asset_url: URL,
    error_messages: {
      Publish_Started_At: "2026-12-14T04:47:21Z",
    },
  });
  assert.equal(pastDueIgReelStaleLockCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_REEL_STALE_LOCK");
  assert.equal(patch.body.error_messages.Publish_Started_At, null);
  assert.equal(patch.body.error_messages.Publish_Locked_By, "");
  assert.equal(patch.body.published_at, undefined);
  assert.equal(pastDueIgReelStaleLockCandidate({
    ...r,
    error_messages: { Publish_Started_At: new Date(NOW - 60 * 1000).toISOString() },
  }, NOW), false);
});

test("a past-due IG Reel left Publishing with a stale lock returns to Ready to Publish", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Reel",
    studio_output_type: "Reel",
    publish_status: "Publishing",
    publish_asset_url: URL,
    error_messages: {
      Publish_Started_At: "2026-10-29T23:55:09.000Z",
      Publish_Locked_At: "2026-10-29T23:55:09.000Z",
      Publish_Locked_By: "AP1-IG",
    },
  });
  assert.equal(pastDueIgReelStaleLockCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_REEL_STALE_LOCK");
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.equal(patch.body.error_messages.Publish_Locked_By, "");
  assert.equal(patch.body.error_messages.Publish_Started_At, null);
  assert.equal(patch.body.published_at, undefined);
  assert.equal(pastDueIgReelStaleLockCandidate({
    ...r,
    error_messages: {
      ...r.error_messages,
      Platform_Media_ID: "18132625594917943",
    },
  }, NOW), false);
});

test("Graph-PUBLISHED Story without a public id is not re-armed and restores the stage", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Story",
    publish_status: "Publishing",
    error_messages: {
      IG_Story_Container_ID: "18138836587783117",
      IG_Story_Status: "Publishing",
      IG_Story_Error_Message: "IG Story container 18138836587783117 reports PUBLISHED. Public Story ID is not confirmed.",
      IG_Story_Response_JSON: "{'id': '18138836587783117', 'status_code': 'PUBLISHED'}",
    },
  });
  assert.equal(pastDueIgStoryContainerPollArmCandidate(r, NOW), false);
  assert.equal(pastDueIgStoryPublishedUnverifiedRestoreCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_STORY_PUBLISHED_UNVERIFIED_RESTORE");
  assert.equal(patch.body.error_messages.Publish_Error_Stage, "AP1_IGS_PUBLISHED_UNVERIFIED");
  assert.equal(patch.body.published_at, undefined);
});

test("FB Photo Publishing with no post id returns to Ready for Assets", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Ready to Publish",
    fb_publish_status: "Publishing",
    image_output_selected: true,
    error_messages: {
      FB_Publish_Status: "Ready for Assets",
      Publish_Locked_By: "FB2",
      Publish_Locked_At: "2026-12-07T08:32:39Z",
    },
  });
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_PHOTO_PUBLISHING_NO_POST");
  assert.equal(patch.body.fb_publish_status, "Ready for Assets");
  assert.equal(patch.body.error_messages.Publish_Locked_By, "");
  assert.equal(patch.body.error_messages.Publish_Locked_At, null);
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.notEqual(patch.body.publish_status, "Published");
  const withPost = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Publishing",
    fb_publish_status: "Published Pending Finalize",
    error_messages: { Platform_Post_ID: "1344485802076021_122135777931474000" },
  });
  const kept = pastDueProactiveArmPatch(withPost, NOW);
  assert.notEqual(kept?.key, "PAST_DUE_FB_PHOTO_PUBLISHING_NO_POST");
  const alreadyPosted = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Publishing",
    fb_publish_status: "Reconcile Pending",
    auto_publish_enabled: true,
    error_messages: {
      FB_Photo_IDs_JSON: '["122137296369474000","122137296417474000"]',
      Publish_Error_Stage: "FB2_ALREADY_POSTED",
      Publish_Error_Message: "These photos were already posted. subcode=1366051",
    },
  });
  assert.equal(pastDueFbPhotoPublishingNoPostCandidate(alreadyPosted, NOW), false);
  assert.notEqual(pastDueProactiveArmPatch(alreadyPosted, NOW)?.key, "PAST_DUE_FB_PHOTO_PUBLISHING_NO_POST");
});

test("approved_manifest_source_invalid FB Photo rebooks +24h", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Ready to Publish",
    error_messages: {
      Publish_Error_Stage: "approved_manifest_source_invalid",
      Publish_Error_Message: "FB0 approved_manifest_source_invalid; rebooked +24h for creative retarget",
    },
  });
  assert.equal(pastDueAssetHoldRebookCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_ASSET_HOLD_REBOOK");
});

test("IG Reel CDN preview with blank Publish_Asset_URL arms AP1-IG (12873)", () => {
  const preview = "https://media.chicagoshining.com/studio/previews/rec1IOVNqGDAAQM5P/jobs/job.mp4";
  const r = row({
    output_number: 12873,
    publish_status: "Ready to Publish",
    publish_asset_url: null,
    studio_preview_url: preview,
    final_file_url: "https://drive.google.com/file/d/1R_P5gb73et_6ovdtRpjxQABMH0Zpp9bP/view",
    error_messages: {},
  });
  assert.equal(pastDueIgReelCdnPreviewArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_REEL_CDN_PREVIEW_ARM");
  assert.equal(patch.body.publish_asset_url, preview);
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.equal(patch.body.error_messages.Publish_Asset_URL, preview);
  assert.equal(pastDueIgReelCdnPreviewArmCandidate({
    ...r,
    publish_asset_url: preview,
  }, NOW), false);
  assert.equal(pastDueIgReelCdnPreviewArmCandidate({
    ...r,
    studio_preview_url: "https://drive.google.com/file/d/1R_P5gb73et_6ovdtRpjxQABMH0Zpp9bP/view",
  }, NOW), false);
  assert.equal(pastDueIgReelCdnPreviewArmCandidate({
    ...r,
    error_messages: { Platform_Media_ID: "17914677609575604" },
  }, NOW), false);
});

test("IG Story Selected_Clip CDN arms AP1-IGS create when preview blank (9889)", () => {
  const clip = "https://media.chicagoshining.com/studio/previews/item4/recX/teaser.mp4";
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Story",
    format: "Story",
    publish_status: "Ready to Publish",
    publish_asset_url: null,
    studio_preview_url: null,
    final_file_url: "https://drive.google.com/file/d/1abc/view",
    error_messages: { Selected_Clip_1_URL: clip },
  });
  assert.equal(pastDueIgStoryRtpCdnCreateArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_STORY_RTP_CDN_CREATE_ARM");
  assert.equal(patch.body.publish_asset_url, clip);
});

test("FB Photo blank FB status + clips arms Ready for Assets (10927)", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Ready to Publish",
    fb_publish_status: null,
    image_output_selected: false,
    error_messages: { Selected_Clip_1_URL: "https://media.chicagoshining.com/a.jpg" },
    render_clip_list: [
      { url: "https://media.chicagoshining.com/a.jpg" },
      { url: "https://media.chicagoshining.com/b.jpg" },
    ],
  });
  assert.equal(pastDueFbPhotoImageOutputSelectedCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_PHOTO_IMAGE_OUTPUT_SELECTED");
  assert.equal(patch.body.fb_publish_status, "Ready for Assets");
  assert.equal(patch.body.image_output_selected, true);
});

test("TikTok emailed handoff already Manual Needed is a no-op (URL entry stays open)", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Manual Publish Required",
    tiktok_draft_status: "Draft Delivered — Manual Action Required",
    error_messages: { TikTok_Draft_Email_Sent_At: "2026-12-09T12:00:00Z" },
  });
  assert.equal(pastDueTikTokEmailHandoffPublishedCandidate(r, NOW), true);
  assert.equal(pastDueProactiveArmPatch(r, NOW), null);
});

test("IG Story with container arms Publishing for AP1-IGS-POLL", () => {
  const r = row({
    platform_output_type: "Instagram Story",
    publish_status: "Ready to Publish",
    error_messages: {
      IG_Story_Status: "Publishing",
      IG_Story_Container_ID: "18130803964917943",
    },
  });
  assert.equal(pastDueIgStoryContainerPollArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_STORY_CONTAINER_POLL_ARM");
  assert.equal(patch.body.publish_status, "Publishing");
});

test("IG Story RTP + CDN without container arms AP1-IGS create (8269)", () => {
  const r = row({
    platform_output_type: "Instagram Story",
    publish_status: "Ready to Publish",
    publish_asset_url: URL,
    studio_preview_url: URL,
    auto_publish_enabled: false,
    error_messages: {},
  });
  assert.equal(pastDueIgStoryRtpCdnCreateArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_STORY_RTP_CDN_CREATE_ARM");
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.equal(patch.body.auto_publish_enabled, true);
  assert.equal(patch.body.publish_asset_url, URL);
  assert.equal(pastDueIgStoryRtpCdnCreateArmCandidate({
    ...r,
    error_messages: { IG_Story_Container_ID: "18130803964917943" },
  }, NOW), false);
});

test("FB Story saved identity requires exact remote verification, never a local Published stamp", () => {
  for (const bag of [
    { Platform_Media_ID: "1185885197546046" },
    { Platform_Post_ID: "page_story_123" },
    { Platform_Media_ID: "1185885197546046", Platform_Post_ID: "page_story_123" },
  ]) {
    for (const asset of [URL, ""]) {
      const r = row({
        platform: "Facebook", platform_output_type: "Facebook Story",
        publish_status: "Ready to Publish", publish_asset_url: asset,
        studio_preview_url: asset, final_file_url: asset,
        error_messages: bag,
      });
      assert.equal(pastDueFbStorySavedIdentityRequiresVerification(r, NOW), true);
      assert.equal(pastDueProactiveArmPatch(r, NOW), null);
      assert.equal(pastDueProactiveArmPatch({...r, publish_hold_reason: "operator hold"}, NOW), null);
      assert.equal(pastDueProactiveArmPatch({...r, error_messages: {...bag,
        Publish_Locked_By:"existing-owner", Publish_Locked_At:new Date(NOW).toISOString()}}, NOW), null);
    }
  }
});

test("FB Story blank Publish_Asset_URL arms CDN preview for FB-STORY-GRAPH", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Story",
    publish_status: "Ready to Publish",
    publish_asset_url: "",
    studio_preview_url: URL,
    fb_publish_status: "Ready for Assets",
  });
  assert.equal(pastDueFbStoryCdnPreviewArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_STORY_CDN_PREVIEW_ARM");
  assert.equal(patch.body.publish_asset_url, URL);
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.equal(pastDueFbStoryCdnPreviewArmCandidate({
    ...r,
    publish_asset_url: URL,
  }, NOW), false);
});

test("FB Story Ready to Schedule with CDN arms auto_publish for FB-STORY-GRAPH", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Story",
    publish_status: "Ready to Schedule",
    publish_asset_url: URL,
    studio_preview_url: URL,
    fb_publish_status: "Ready for Assets",
    auto_publish_enabled: false,
  });
  assert.equal(pastDueFbStoryReadyToScheduleCdnArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_STORY_READY_TO_SCHEDULE_CDN_ARM");
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.equal(patch.body.auto_publish_enabled, true);
  assert.equal(patch.body.fb_publish_status, "Ready for Assets");
  assert.equal(patch.body.publish_asset_url, URL);
  assert.equal(pastDueFbStoryReadyToScheduleCdnArmCandidate({
    ...r,
    publish_status: "Ready to Publish",
  }, NOW), false);
});

test("FB Photo source_location_mismatch rebooks +24h", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    scheduled_post_date: "2026-12-08T01:00:00.000Z",
    error_messages: {
      Publish_Error_Stage: "source_location_mismatch",
      Publish_Error_Message: "FB0 source_location_mismatch",
    },
  });
  assert.equal(pastDueAssetHoldRebookCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_ASSET_HOLD_REBOOK");
  assert.match(String(patch.body.scheduled_post_date || ""), /^2026-12-09T/);
  assert.equal(patch.body.studio_scheduled_at, patch.body.scheduled_post_date);
});

test("FB Photo native_gallery hold rebooks +24h", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    scheduled_post_date: "2026-12-08T01:00:00.000Z",
    error_messages: {
      Publish_Error_Stage: "native_gallery_hold",
      Publish_Error_Message: "native_gallery_selected_render_manifest_missing_or_inconsistent",
    },
  });
  assert.equal(pastDueAssetHoldRebookCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_ASSET_HOLD_REBOOK");
  assert.equal(patch.body.error_messages.Publish_Error_Stage, "native_gallery_hold");
  assert.equal(patch.body.studio_scheduled_at, patch.body.scheduled_post_date);
});

test("FB Photo Set missing Image_Output_Selected arms FB0", () => {
  const clips = [
    { order: 1, url: "https://media.chicagoshining.com/a.jpg" },
    { order: 2, url: "https://media.chicagoshining.com/b.jpg" },
  ];
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    image_output_selected: false,
    render_clip_list: clips,
  });
  assert.equal(pastDueFbPhotoImageOutputSelectedCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_PHOTO_IMAGE_OUTPUT_SELECTED");
  assert.equal(patch.body.image_output_selected, true);
});

test("YouTube video id with YT1 stage advances to YT2", () => {
  const r = row({
    platform: "YouTube",
    platform_output_type: "YouTube Short",
    publish_status: "Publishing",
    error_messages: { YouTube_Video_ID: "HBs_ZOb17iU", YouTube_Stage: "YT1" },
  });
  assert.equal(pastDueYoutubeVideoIdStageCatchupCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_YOUTUBE_VIDEO_ID_STAGE_CATCHUP");
  assert.equal(patch.body.error_messages.YouTube_Stage, "YT2");
});

test("TikTok Needs Asset Repair rebooks +24h", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Slideshow",
    publish_status: "Ready to Publish",
    tiktok_draft_status: "Needs Asset Repair",
  });
  assert.equal(pastDueAssetHoldRebookCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_ASSET_HOLD_REBOOK");
  assert.equal(patch.body.publish_status, "Ready to Schedule");
  assert.ok(Date.parse(patch.body.scheduled_post_date) > NOW);
});

test("FB Story RTP + CDN arms Ready for Assets for Graph", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Story",
    publish_status: "Ready to Publish",
    publish_asset_url: URL,
    studio_preview_url: URL,
    auto_publish_enabled: true,
    fb_publish_status: null,
  });
  assert.equal(pastDueFbStoryRtpCdnGraphArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_STORY_RTP_CDN_GRAPH_ARM");
  assert.equal(patch.body.fb_publish_status, "Ready for Assets");
  assert.equal(patch.body.auto_publish_enabled, true);
});

test("TikTok Waiting for Schedule + CDN advances to Ready for Assets", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Publish",
    tiktok_draft_status: "Waiting for Schedule",
    publish_asset_url: URL,
    studio_preview_url: URL,
  });
  assert.equal(pastDueTikTokWaitingScheduleCdnAdvanceCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_WAITING_SCHEDULE_CDN_ADVANCE");
  assert.equal(patch.body.tiktok_draft_status, "Ready for Assets");
  assert.notEqual(patch.body.publish_status, "Published");
});

test("TikTok Waiting for Schedule + Drive-only advances before generic RTS", () => {
  const drive = "https://drive.google.com/file/d/1wXLbNj0ag143etMEiFXxH5uXeYaKersC/view";
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    studio_output_type: "Video Draft",
    publish_status: "Ready to Schedule",
    tiktok_draft_status: "Waiting for Schedule",
    publish_asset_url: null,
    studio_preview_url: null,
    final_file_url: drive,
    error_messages: { Final_File_ID: "1wXLbNj0ag143etMEiFXxH5uXeYaKersC" },
  });
  assert.equal(pastDueTikTokWaitingScheduleCdnAdvanceCandidate(r, NOW), true);
  assert.equal(pastDueTikTokWaitingScheduleDriveAdvanceCandidate(r, NOW), true);
  assert.equal(resolveTikTokWaitingScheduleAsset(r)?.kind, "drive");
  // Must win over generic Ready to Schedule arm (which would leave Waiting).
  assert.equal(pastDueReadyToScheduleArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_WAITING_SCHEDULE_DRIVE_ADVANCE");
  assert.equal(patch.body.tiktok_draft_status, "Ready for Assets");
  assert.equal(patch.body.tiktok_draft_type, "Video");
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.equal(patch.body.auto_publish_enabled, true);
  assert.equal(patch.body.publish_asset_url, drive);
  assert.equal(patch.body.error_messages.Final_File_ID, "1wXLbNj0ag143etMEiFXxH5uXeYaKersC");
  assert.notEqual(patch.body.publish_status, "Published");
  assert.match(patch.body.error_messages.Studio_Publish_Dispatch_Note, /Drive final/);
});

test("TikTok Waiting reconstructs CDN from Studio_Preview_R2_Key when no Drive", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Schedule",
    tiktok_draft_status: "Waiting for Schedule",
    publish_asset_url: null,
    studio_preview_url: null,
    final_file_url: null,
    error_messages: {
      Studio_Preview_R2_Key: "studio/previews/recM51TruD5yq6Wtr/jobs/job-20261121083135-9862b492.mp4",
    },
  });
  const asset = resolveTikTokWaitingScheduleAsset(r);
  assert.equal(asset?.kind, "cdn");
  assert.match(asset.url, /^https:\/\/media\.chicagoshining\.com\/studio\/previews\//);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_WAITING_SCHEDULE_CDN_ADVANCE");
  assert.equal(patch.body.tiktok_draft_status, "Ready for Assets");
});

test("IG Reel media id + RTP arms Publishing for poll", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Reel",
    publish_status: "Ready to Publish",
    error_messages: { Platform_Media_ID: "17914677609575604" },
  });
  assert.equal(pastDueIgReelMediaIdPollArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_REEL_MEDIA_ID_POLL_ARM");
  assert.equal(patch.body.publish_status, "Publishing");
});

test("YouTube Short package without video id forces YT0", () => {
  const r = row({
    platform: "YouTube",
    platform_output_type: "YouTube Short",
    publish_status: "Ready to Publish",
    publish_asset_url: URL,
    studio_preview_url: URL,
    error_messages: { YouTube_Stage: "YT1" },
  });
  assert.equal(pastDueYoutubePackageReadyYt0ArmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_YOUTUBE_PACKAGE_READY_YT0_ARM");
  assert.equal(patch.body.error_messages.YouTube_Stage, "YT0");
  assert.equal(patch.body.youtube_stage, "YT0");
  assert.equal(pastDueYoutubePackageReadyYt0ArmCandidate(row({
    platform: "YouTube",
    platform_output_type: "YouTube Short",
    publish_status: "Ready to Publish",
    publish_asset_url: URL,
    error_messages: { YouTube_Stage: "YT1", YouTube_Upload_Job_ID: "c57edc6b-ba15-4bb7-8c08" },
  }), NOW), false);
});

test("IG Carousel Children Ready with month-old children rearms AP1C and clears the stale lock", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    publish_status: "Ready to Publish",
    auto_publish_enabled: true,
    ig_carousel_status: "Children Ready",
    ig_carousel_children_ready_count: 4,
    scheduled_post_date: "2026-12-08T00:29:39.000Z",
    error_messages: {
      IG_Carousel_Status: "Children Ready",
      IG_Carousel_Parent_Status: "Not Created",
      IG_Carousel_Children_JSON: "{\"created_count\":4,\"verified_at\":\"2026-11-22T03:02:36Z\"}",
      Publish_Locked_At: "2026-11-22T03:02:37Z",
      Publish_Started_At: "2026-11-22T03:02:37Z",
    },
  });
  assert.equal(pastDueIgCarouselExpiredChildrenCandidate(r, NOW), true);
  assert.equal(pastDueIgCarouselStaleLockCandidate(r, NOW), false);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_CAROUSEL_EXPIRED_CHILDREN");
  assert.equal(patch.body.ig_carousel_status, "Assets Ready");
  assert.equal(patch.body.ig_carousel_children_ready_count, 0);
  assert.equal(patch.body.error_messages.IG_Carousel_Error_Stage, "AP4C Parent Publishing");
  assert.match(patch.body.error_messages.IG_Carousel_Error_Message, /expired media/);
  assert.equal(patch.body.error_messages.Publish_Locked_At, null);
  assert.equal(patch.body.error_messages.Platform_Post_ID, undefined);
});

test("IG Carousel Children Ready with fresh children only clears a stale lock", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    publish_status: "Ready to Publish",
    auto_publish_enabled: true,
    ig_carousel_status: "Children Ready",
    ig_carousel_children_ready_count: 4,
    error_messages: {
      IG_Carousel_Status: "Children Ready",
      IG_Carousel_Children_JSON: "{\"created_count\":4,\"verified_at\":\"2026-12-08T01:30:00.000Z\"}",
      Publish_Locked_At: "2026-12-08T01:30:00.000Z",
    },
  });
  assert.equal(pastDueIgCarouselExpiredChildrenCandidate(r, NOW), false);
  assert.equal(pastDueIgCarouselStaleLockCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_CAROUSEL_STALE_LOCK");
  assert.equal(patch.body.ig_carousel_status, undefined);
  assert.equal(patch.body.error_messages.Publish_Locked_At, null);
});

test("IG Carousel expired-children arm refuses a saved parent, a hold, and a fresh lock", () => {
  const base = {
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    publish_status: "Ready to Publish",
    auto_publish_enabled: true,
    ig_carousel_status: "Children Ready",
    ig_carousel_children_ready_count: 4,
    error_messages: {
      IG_Carousel_Children_JSON: "{\"created_count\":4,\"verified_at\":\"2026-11-22T03:02:36Z\"}",
      Publish_Locked_At: "2026-11-22T03:02:37Z",
    },
  };
  assert.equal(pastDueIgCarouselExpiredChildrenCandidate(row({
    ...base,
    error_messages: { ...base.error_messages, IG_Carousel_Parent_Container_ID: "1789" },
  }), NOW), false);
  assert.equal(pastDueIgCarouselExpiredChildrenCandidate(row({
    ...base,
    publish_hold_reason: "QA hold",
  }), NOW), false);
  assert.equal(pastDueIgCarouselStaleLockCandidate(row({
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    publish_status: "Ready to Publish",
    auto_publish_enabled: true,
    ig_carousel_status: "Children Ready",
    ig_carousel_children_ready_count: 4,
    error_messages: {
      IG_Carousel_Children_JSON: "{\"created_count\":4,\"verified_at\":\"2026-12-08T01:55:00.000Z\"}",
      Publish_Locked_At: "2026-12-08T01:55:00.000Z",
    },
  }), NOW), false);
});

test("IG Carousel Retry Pending children_ready=0 rearms AP0C", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    publish_status: "Ready to Publish",
    ig_carousel_status: "Retry Pending",
    ig_carousel_children_ready_count: 0,
    render_clip_list: [{ url: "https://a/0.jpg" }, { url: "https://a/1.jpg" }],
  });
  assert.equal(pastDueIgCarouselAp0cRearmCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_CAROUSEL_AP0C_REARM");
  assert.equal(patch.body.ig_carousel_status, "Ready for Asset Prep");
});

test("studio heal no-ops without Supabase", async () => {
  assert.deepEqual(await studioHealPastDueProactiveArm({}), {
    healed: [], dirtyIds: [], scanned: 0, matched: 0, failed: [],
  });
});

test("arm bag delta keeps unchanged receipts and records deleted retry keys", () => {
  const delta = pastDueArmErrorMessageDelta(
    {
      Studio_Publish_Dispatch_Count: 1,
      IG_Carousel_Next_Retry_At: "2026-12-18T22:00:00.000Z",
      Historical_Receipt: { keep: true },
    },
    {
      Studio_Publish_Dispatch_Count: 1,
      Historical_Receipt: { keep: true },
      Publish_Error_Stage: "FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING",
    },
  );
  assert.deepEqual(delta.remove, ["IG_Carousel_Next_Retry_At"]);
  assert.equal(delta.set.Publish_Error_Stage, "FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING");
  assert.equal(delta.set.Historical_Receipt, undefined);
  assert.equal(delta.set.Studio_Publish_Dispatch_Count, undefined);
});

test("arm scan uses lean receipts and merges changed keys instead of replacing the bag", async () => {
  const source = readFileSync(new globalThis.URL("./past-due-proactive-arm-heal.mjs", import.meta.url), "utf8");
  // #5098: the scan projects only the listed bag keys, not the whole lean bag.
  assert.match(source, /pastDueArmBagSelect\(\), "ig_carousel_status"/);
  assert.match(source, /projected\.map\(pastDueArmRowFromProjection\)/);
  assert.match(source, /rpc\/studio_past_due_arm_write/);
  assert.doesNotMatch(source, /method: "PATCH", body: patch\.body/);

  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body || null });
    if (String(url).includes("/platform_outputs?")) {
      return new Response(JSON.stringify([{
        airtable_record_id: "recVvL6fKZJmsKKlp",
        output_number: 7133,
        platform: "Facebook",
        platform_output_type: "Facebook Story",
        review_status: "Approved",
        output_status: "Approved for Publishing",
        publish_status: "Ready to Publish",
        do_not_publish: false,
        published_at: null,
        platform_post_url: null,
        scheduled_post_date: "2026-12-08T01:00:00.000Z",
        studio_scheduled_at: "2026-12-08T01:00:00.000Z",
        auto_publish_enabled: true,
        publish_asset_url: URL,
        studio_preview_url: URL,
        // PostgREST returns the projected bag keys as aliased columns b0..bN.
        ...projectedBag({
          Studio_Publish_Dispatch_Count: 1,
          Studio_Publish_Dispatch_At: "2026-10-20T02:24:29.807Z",
        }),
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(null, { status: 204 });
  };
  try {
    const result = await studioHealPastDueProactiveArm({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "test-key",
    }, { nowMs: NOW, limit: 1 });
    assert.equal(result.healed.length, 1);
    assert.equal(result.healed[0].key, "PAST_DUE_FB_STORY_COUNTED_NO_MEDIA");
    const scan = calls.find((call) => call.url.includes("/platform_outputs?"));
    assert.ok(scan);
    const scanSelect = decodeURIComponent(new globalThis.URL(scan.url).searchParams.get("select"));
    // Only the listed bag keys travel; never the whole receipt bag (#5098).
    assert.equal(scanSelect.includes("studio_home_overview_error_messages"), false);
    assert.equal(/(?:^|,)error_messages(?:,|$)/.test(scanSelect), false);
    assert.ok(scanSelect.includes(pastDueArmBagSelect()));
    const write = calls.find((call) => call.url.includes("/rpc/studio_past_due_arm_write"));
    assert.ok(write);
    const body = JSON.parse(write.body);
    assert.equal(body.p_record_id, "recVvL6fKZJmsKKlp");
    assert.equal(body.p_columns.publish_status, "Failed");
    assert.equal(body.p_columns.error_messages, undefined);
    assert.equal(body.p_error_set.Publish_Error_Stage, "FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING");
    assert.equal(body.p_error_set.Studio_Publish_Dispatch_Count, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("stale FB2 lock on a Ready for Assets photo is cleared for FB0", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    auto_publish_enabled: true,
    error_messages: {
      Publish_Locked_By: "FB2",
      Publish_Locked_At: "2026-12-07T14:32:00.000Z",
    },
  });
  assert.equal(pastDueFbPhotoStaleLockCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_PHOTO_STALE_LOCK");
  assert.equal(patch.body.error_messages.Publish_Locked_By, "");
  assert.equal(patch.body.error_messages.Publish_Started_At, null);
  assert.equal(patch.body.fb_publish_status, "Ready for Assets");
  assert.equal(patch.body.publish_status, "Ready to Publish");
});

test("a stale FB photo Publish_Started_At without Locked_By is cleared for FB0", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    auto_publish_enabled: true,
    image_output_selected: true,
    error_messages: {
      Publish_Started_At: "2026-12-13T08:32:39Z",
      Publish_Locked_By: "",
    },
  });
  assert.equal(pastDueFbPhotoStaleLockCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_PHOTO_STALE_LOCK");
  assert.equal(patch.body.error_messages.Publish_Started_At, null);
});

test("FB_Photo_IDs_JSON on Ready for Assets advances to Photo Media Ready for FB2", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    auto_publish_enabled: true,
    image_output_selected: true,
    selected_clip_count: 4,
    image_count: 4,
    error_messages: {
      FB_Photo_IDs_JSON: '["122136090741476558","122136090801476558","122136090849476558","122136090897476558"]',
      FB_Photo_Count: 4,
      Publish_Started_At: "2026-12-13T08:32:39Z",
    },
  });
  assert.equal(parseFbPhotoIdsJson(r.error_messages.FB_Photo_IDs_JSON).length, 4);
  assert.equal(pastDueFbPhotoIdsReadyCandidate(r, NOW), true);
  assert.equal(pastDueFbPhotoStaleLockCandidate(r, NOW), false);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_FB_PHOTO_IDS_READY");
  assert.equal(patch.body.fb_publish_status, "Photo Media Ready");
  assert.equal(patch.body.error_messages.Publish_Started_At, null);
  assert.equal(patch.body.error_messages.FB_Photo_Count, 4);
});

test("Invalid parameter / already-posted never arm Photo Media Ready", () => {
  const nycIds = '["122136253881474000","122136253935474000","122136253983474000","122136254043474000"]';
  // NYC Page photo ids often end in 000; that alone must still be armable.
  const nycOk = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    auto_publish_enabled: true,
    selected_clip_count: 4,
    error_messages: { FB_Photo_IDs_JSON: nycIds, FB_Photo_Count: 4 },
  });
  assert.equal(pastDueFbPhotoIdsReadyCandidate(nycOk, NOW), true);
  const invalid = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Ready to Publish",
    fb_publish_status: "Retry Pending",
    auto_publish_enabled: true,
    error_messages: {
      FB_Photo_IDs_JSON: '["122136090741476558","122136090801476558","122136090849476558","122136090897476558"]',
      Publish_Error_Stage: "FB2_PUBLISH",
      Publish_Error_Message: "FB2 Attached Media publish failed. HTTP 400: Invalid parameter",
    },
  });
  assert.equal(pastDueFbPhotoIdsReadyCandidate(invalid, NOW), false);
  const already = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Publishing",
    fb_publish_status: "Reconcile Pending",
    auto_publish_enabled: true,
    error_messages: {
      FB_Photo_IDs_JSON: '["122136090741476558","122136090801476558"]',
      Publish_Error_Stage: "FB2_ALREADY_POSTED",
      Publish_Error_Message: "These photos were already posted. subcode=1366051",
    },
  });
  assert.equal(pastDueFbPhotoIdsReadyCandidate(already, NOW), false);
  const reconciling = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Publishing",
    fb_publish_status: "Reconcile Pending",
    auto_publish_enabled: true,
    selected_clip_count: 2,
    image_count: 2,
    error_messages: {
      FB_Photo_IDs_JSON: '["122136090741476558","122136090801476558"]',
      Publish_Error_Stage: "FB2R_RECONCILE",
      Publish_Error_Message: "FB2R found no exact recent Page message match. Reconciliation attempt 1.",
    },
  });
  assert.equal(pastDueFbPhotoIdsReadyCandidate(reconciling, NOW), false);
  assert.notEqual(pastDueProactiveArmPatch(reconciling, NOW)?.key, "PAST_DUE_FB_PHOTO_IDS_READY");
  const providerReconcile = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    auto_publish_enabled: true,
    selected_clip_count: 2,
    image_count: 2,
    error_messages: {
      FB_Photo_IDs_JSON: '["122137296369474000","122137296417474000"]',
      Publish_Error_Stage: "native_gallery_existing_provider_media_requires_reconciliation",
      Publish_Error_Message: "native_gallery_existing_provider_media_requires_reconciliation",
    },
  });
  assert.equal(pastDueFbPhotoIdsReadyCandidate(providerReconcile, NOW), false);
  assert.notEqual(pastDueProactiveArmPatch(providerReconcile, NOW)?.key, "PAST_DUE_FB_PHOTO_IDS_READY");
});

test("IG Story with only JPG CDN rebooks +24h instead of create/poll", () => {
  const still = "https://media.chicagoshining.com/studio/previews/item4/x.jpg";
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Story",
    publish_status: "Publishing",
    auto_publish_enabled: true,
    publish_asset_url: still,
    studio_preview_url: null,
    final_file_url: "https://drive.google.com/file/d/1abc/view",
    error_messages: {
      IG_Story_Container_ID: "17915193873575604",
      IG_Story_Status: "Publishing",
      Studio_Preview_URL: still,
      Selected_Clip_1_URL: still,
    },
  });
  assert.equal(pastDueIgStoryStillOnly(r), true);
  assert.equal(pastDueIgStoryStillOnlyHoldCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_STORY_STILL_ONLY_HOLD");
  assert.equal(patch.body.publish_status, "Ready to Schedule");
  assert.equal(patch.body.error_messages.IG_Story_Container_ID, "");
  assert.match(String(patch.body.scheduled_post_date), /^2026-12-09/);
});

test("IG Reel ambiguous saved media id is preserved for exact provider reconciliation", () => {
  const r = row({
    publish_status: "Publishing", auto_publish_enabled: true,
    error_messages: {
      Platform_Media_ID: "18121736576139610",
      Studio_Publish_Dispatch_Note: "IG_REEL_AMBIGUOUS_RECONCILE: poll existing media_id (no Graph create)",
      Output_Notes: "Status code: ERROR\\nStatus: Error: Media upload has failed with error code 2207076",
    },
  });
  for (const status of ["Failed", "Publishing", "Ready to Publish", "Ready to Schedule"]) {
    const candidate = {...r, publish_status: status};
    assert.equal(pastDueIgReelSavedIdentityRequiresReconciliation(candidate), true);
    assert.equal(pastDueProactiveArmPatch(candidate, NOW), null);
    assert.equal(candidate.error_messages.Platform_Media_ID, "18121736576139610");
  }
  // An attempted poll note alone is NOT a terminal provider receipt.
  const noteOnly = {...r, error_messages: {...r.error_messages, Output_Notes: ""}};
  assert.equal(pastDueProactiveArmPatch(noteOnly, NOW), null);
  // No preview is required to protect a saved identity.
  assert.equal(pastDueProactiveArmPatch({...noteOnly, studio_preview_url: null, publish_asset_url: null, final_file_url: null}, NOW), null);
});

test("held or explicitly retry-denied saved IG Reel is never re-armed", () => {
  const r = row({
    publish_status: "Failed",
    error_messages: {
      Platform_Media_ID: "18132209932917943",
      Studio_Preview_R2_Key: "studio/previews/existing/jobs/job.mp4",
    },
  });
  for (const hold of [
    "Music duration not verified; repair before rendering.",
    "Voiceover URL missing",
    "Recovery fanout requires separate safety verification before publishing.",
    "QA rejected render",
  ]) {
    const held = {...r, auto_publish_enabled: false, publish_hold_reason: hold};
    assert.equal(pastDueIgReelSavedIdentityRequiresReconciliation(held), true);
    assert.equal(pastDueProactiveArmPatch(held, NOW), null);
    assert.equal(held.publish_hold_reason, hold);
  }
  for (const fence of [
    {auto_publish_enabled: false}, {publish_retry_eligible: false},
    {publish_hold_set_at: new Date(NOW).toISOString()}, {platform_post_id: "existing-post"},
    {error_messages: {...r.error_messages, Publish_Retry_Eligible: "false"}},
    {error_messages: {...r.error_messages, Platform_Post_ID: "existing-post"}},
  ]) {
    assert.equal(pastDueProactiveArmPatch({...r, publish_status: "Ready to Publish", ...fence}, NOW), null);
  }
  // Ordinary unheld, unambiguous existing-container continuation remains available.
  const ordinary = {...r, publish_status: "Ready to Publish", auto_publish_enabled: true};
  const patch = pastDueProactiveArmPatch(ordinary, NOW);
  assert.equal(patch.key, "PAST_DUE_IG_REEL_MEDIA_ID_POLL_ARM");
  assert.equal(patch.body.error_messages.Platform_Media_ID, r.error_messages.Platform_Media_ID);
  assert.equal(patch.body.publish_status, "Publishing");
});

test("a fresh FB photo lock is left in place", () => {
  const r = row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
    publish_status: "Ready to Publish",
    fb_publish_status: "Ready for Assets",
    error_messages: {
      Publish_Locked_By: "FB2",
      Publish_Locked_At: new Date(NOW - 60 * 1000).toISOString(),
    },
  });
  assert.equal(pastDueFbPhotoStaleLockCandidate(r, NOW), false);
});

test("TikTok video with a CDN mp4 and a blank draft becomes Ready for Assets", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Publish",
    tiktok_draft_status: "",
    auto_publish_enabled: true,
  });
  assert.equal(pastDueTikTokCdnBlankDraftCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_CDN_BLANK_DRAFT");
  assert.equal(patch.body.tiktok_draft_status, "Ready for Assets");
  assert.equal(patch.body.error_messages.TikTok_Draft_Status, "Ready for Assets");
});

test("TikTok Preparing Assets with CDN and a stale TTD0 lock advances to Ready for Assets", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Publish",
    tiktok_draft_status: "Preparing Assets",
    auto_publish_enabled: true,
    publish_asset_url: URL,
    error_messages: {
      Publish_Locked_By: "TTD0",
      Publish_Locked_At: "2026-12-07T04:01:52.000Z",
    },
  });
  assert.equal(pastDueTikTokCdnBlankDraftCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_CDN_BLANK_DRAFT");
  assert.equal(patch.body.tiktok_draft_status, "Ready for Assets");
  assert.equal(patch.body.error_messages.Publish_Locked_By, "");
  assert.notEqual(patch.body.publish_status, "Published");
  const fresh = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Publish",
    tiktok_draft_status: "Preparing Assets",
    publish_asset_url: URL,
    error_messages: {
      Publish_Locked_By: "TTD0",
      Publish_Locked_At: new Date(NOW - 60 * 1000).toISOString(),
    },
  });
  assert.equal(pastDueTikTokCdnBlankDraftCandidate(fresh, NOW), false);
});

test("TikTok Initializing with a stale TTD1 lock and no inbox id resumes at Ready for Delivery", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Publishing",
    tiktok_draft_status: "Initializing",
    auto_publish_enabled: true,
    error_messages: {
      Publish_Locked_By: "TTD1",
      Publish_Locked_At: "2026-12-07T14:19:00.000Z",
    },
  });
  assert.equal(pastDueTikTokCdnBlankDraftCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.body.tiktok_draft_status, "Ready for Delivery");
  assert.equal(patch.body.error_messages.Publish_Locked_By, "");
  const fresh = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Publishing",
    tiktok_draft_status: "Initializing",
    error_messages: {
      Publish_Locked_By: "TTD1",
      Publish_Locked_At: new Date(NOW - 60 * 1000).toISOString(),
    },
  });
  assert.equal(pastDueTikTokCdnBlankDraftCandidate(fresh, NOW), false);
});

test("TikTok CDN preview still arms when the final file is a Drive link", () => {
  const preview = "https://media.chicagoshining.com/studio/previews/recK4xhesLaGCT84i/jobs/job.mp4";
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Ready to Publish",
    tiktok_draft_status: "",
    publish_asset_url: "",
    final_file_url: "https://drive.google.com/file/d/1m75CqQllWfvH8pcWU8DYlkGn5XblG5EY/view",
    studio_preview_url: preview,
    auto_publish_enabled: true,
  });
  assert.equal(pastDueTikTokCdnBlankDraftCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_CDN_BLANK_DRAFT");
  assert.equal(patch.body.publish_asset_url, preview);
  assert.equal(patch.body.tiktok_draft_status, "Ready for Assets");
  assert.notEqual(patch.body.publish_status, "Published");
});

test("TikTok inbox id stuck on Ready for Assets moves to Processing", () => {
  const r = row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    publish_status: "Publishing",
    tiktok_draft_status: "Ready for Assets",
    auto_publish_enabled: true,
    error_messages: { TikTok_Draft_Publish_ID: "v_inbox_url~v2.7719213772346247198" },
  });
  assert.equal(pastDueTikTokInboxIdProcessingCandidate(r, NOW), true);
  const patch = pastDueProactiveArmPatch(r, NOW);
  assert.equal(patch.key, "PAST_DUE_TIKTOK_INBOX_ID_PROCESSING");
  assert.equal(patch.body.tiktok_draft_status, "Processing");
  assert.equal(patch.body.publish_status, undefined);
  assert.notEqual(patch.body.publish_status, "Published");
});

test("a publish hold is not re-armed for an IG Story create", () => {
  const r = row({
    platform: "Instagram",
    platform_output_type: "Instagram Story",
    publish_status: "Ready to Publish",
    auto_publish_enabled: true,
    publish_hold_reason: "Recovery fanout requires separate safety verification before publishing.",
    error_messages: { Selected_Clip_1_URL: URL },
  });
  assert.equal(pastDueIgStoryRtpCdnCreateArmCandidate(r, NOW), false);
  assert.equal(pastDueProactiveArmPatch(r, NOW).key, "PAST_DUE_SAFETY_HOLD_MANUAL");
  const parked = pastDueProactiveArmPatch({ ...r, auto_publish_enabled: false }, NOW);
  assert.equal(parked, null);
});

test("FB2 partial saved IDs never rearm #9777 or fall through to another proactive arm", () => {
  const ids = Array.from({length: 8}, (_, i) => String(123456780 + i));
  const failed = row({
    platform: "Facebook", platform_output_type: "Facebook Photo Set",
    studio_output_type: "Multi-Image Post", publish_status: "Failed",
    fb_publish_status: "Retry Pending", auto_publish_enabled: true,
    selected_clip_count: 8, image_count: 8,
    error_messages: {
      FB_Photo_IDs_JSON: JSON.stringify(ids.slice(0, 7)),
      FB_Photo_Count: 7, Selected_Clip_Count: 8,
      Publish_Error_Stage: "FB2_PUBLISH",
      Publish_Error_Message: "FB2 expected 8 ready Facebook photo IDs; found 7.",
    },
  });
  const prior = structuredClone(failed);
  assert.equal(pastDueFbPhotoSavedSetIncomplete(failed, NOW), true);
  assert.equal(pastDueFbPhotoIdsReadyCandidate(failed, NOW), false);
  assert.equal(pastDueProactiveArmPatch(failed, NOW), null);
  assert.equal(pastDueProactiveArmPatch({...failed, publish_status: "Ready to Schedule"}, NOW), null);
  assert.deepEqual(failed, prior);
  // Live after first release: eight saved objects, but seven ready. A
  // stale mismatch diagnostic cannot be overridden by cardinality alone.
  const completeSaved = {...failed, error_messages: {...failed.error_messages, FB_Photo_IDs_JSON: JSON.stringify(ids), FB_Photo_Count: 8}};
  assert.equal(pastDueFbPhotoSavedSetIncomplete(completeSaved, NOW), true);
  assert.equal(pastDueFbPhotoIdsReadyCandidate(completeSaved, NOW), false);
  assert.equal(pastDueProactiveArmPatch(completeSaved, NOW), null);
  // Only the native repair owner can reconcile readiness and clear the error.
  const complete = {...completeSaved, error_messages: {...completeSaved.error_messages, Publish_Error_Message: "", Publish_Error_Stage: ""}};
  assert.equal(pastDueFbPhotoSavedSetIncomplete(complete, NOW), false);
  assert.equal(pastDueFbPhotoIdsReadyCandidate(complete, NOW), true);
  assert.equal(pastDueProactiveArmPatch(complete, NOW).key, "PAST_DUE_FB_PHOTO_IDS_READY");
  const duplicate = {...complete, error_messages: {...complete.error_messages, FB_Photo_IDs_JSON: JSON.stringify([...ids.slice(0, 7), ids[0]])}};
  assert.equal(pastDueProactiveArmPatch(duplicate, NOW), null);
  // No typed/selected expectation: FB_Photo_Count alone is a mutable receipt.
  const unknown = {...complete, selected_clip_count: null, image_count: null,
    error_messages: {FB_Photo_IDs_JSON: JSON.stringify(ids), FB_Photo_Count: 8}};
  assert.equal(pastDueProactiveArmPatch(unknown, NOW), null);
  // A saved post still belongs to the existing finalize path, not this guard.
  const post = {...failed, publish_status: "Publishing", fb_publish_status: "Published Pending Finalize",
    error_messages: {...failed.error_messages, Platform_Post_ID: "123456_234567"}};
  assert.equal(pastDueFbPhotoSavedSetIncomplete(post, NOW), false);
  assert.equal(pastDueProactiveArmPatch(post, NOW).key, "PAST_DUE_FB_PHOTO_PENDING_FINALIZE");
});

test("#5098 bag projection lists every error_messages key the heal and its helpers read", () => {
  const listed = new Set(PAST_DUE_ARM_BAG_KEYS);
  assert.equal(listed.size, PAST_DUE_ARM_BAG_KEYS.length, "no duplicate keys");
  const src = readFileSync(new globalThis.URL("./past-due-proactive-arm-heal.mjs", import.meta.url), "utf8");
  const used = new Set();
  for (const m of src.matchAll(/\b(?:bag|nextBag)\.([A-Z][A-Za-z0-9_]*)/g)) used.add(m[1]);
  // Constant keys: every exported *_RECEIPT string used as bag[CONST].
  for (const m of src.matchAll(/\[([A-Z][A-Z0-9_]+)\]/g)) {
    const def = src.match(new RegExp(`const ${m[1]} = "([^"]+)"`));
    if (def) used.add(def[1]);
  }
  // Imported helpers that read the bag.
  for (const fn of [igStoryContainerIsDead, predueRecoverableMediaUrl]) {
    const body = String(fn);
    for (const m of body.matchAll(/\bbag\.([A-Z][A-Za-z0-9_]*)/g)) used.add(m[1]);
    for (const m of body.matchAll(/"([A-Z][A-Za-z0-9_]*_(?:URL|ID|JSON))"/g)) used.add(m[1]);
  }
  const missing = [...used].filter((key) => !listed.has(key)).sort();
  assert.deepEqual(missing, [], "add these keys to PAST_DUE_ARM_BAG_KEYS");
  // The lean Home projection strips these; they must stay out here too.
  for (const key of ["SM_Scheduling_Approval_Preflight_v1",
    "Studio_3466_Owner_Creative_Copy_Repair_v1", "Studio_3466_Grand_Central_Rights_Responsibility_v1"]) {
    assert.equal(listed.has(key), false);
  }
});

test("#5098 projected row rebuilds the lean bag without alias columns or nulls", () => {
  const row = pastDueArmRowFromProjection({
    airtable_record_id: "recA",
    ...projectedBag({ Publish_Locked_By: "FB2", IG_Carousel_Children_JSON: { n: 4 } }),
  });
  assert.deepEqual(row.error_messages, { Publish_Locked_By: "FB2", IG_Carousel_Children_JSON: { n: 4 } });
  assert.equal(Object.keys(row).some((key) => /^b\d+$/.test(key)), false);
  assert.deepEqual(pastDueArmRowFromProjection({ airtable_record_id: "recB", ...projectedBag({}) }).error_messages, {});
  assert.match(pastDueArmBagSelect(), /^b0:error_messages->Clip_1_URL,b1:error_messages->FB_Photo_IDs,/);
});

test("#5098 changes-only past-due scan heals exactly like the full read and skips unchanged rows", async () => {
  const rid = (n) => "recPD" + String(n).padStart(12, "0");
  const db = new Map();
  const put = (n, patch = {}) => {
    const prev = db.get(rid(n));
    db.set(rid(n), {
      airtable_record_id: rid(n), content_profile_id: "11111111-1111-4111-8111-111111111111", output_number: 7000 + n,
      platform: "Facebook", platform_output_type: "Facebook Story", review_status: "Approved",
      output_status: "Approved for Publishing", publish_status: "Ready to Publish", do_not_publish: false,
      published_at: null, platform_post_url: null,
      scheduled_post_date: new Date(NOW - (n + 1) * 3600000).toISOString(),
      studio_scheduled_at: new Date(NOW - (n + 1) * 3600000).toISOString(),
      auto_publish_enabled: true, publish_asset_url: URL, studio_preview_url: URL,
      ...projectedBag({ Studio_Publish_Dispatch_Count: 1, Studio_Publish_Dispatch_At: "2026-10-20T02:24:29.807Z" }),
      ...prev, ...patch, studio_row_version: (prev?.studio_row_version ?? 500 + n) + (prev ? 1 : 0),
    });
  };
  for (let n = 1; n <= 30; n++) put(n);
  let fullRows = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (!href.includes("/platform_outputs?")) return new Response(null, { status: 204 });
    const q = new globalThis.URL(href).searchParams;
    const fields = q.get("select").split(",").map((f) => f.split(":")[0]);
    let list = [...db.values()].sort((a, b) => a.scheduled_post_date.localeCompare(b.scheduled_post_date) || a.airtable_record_id.localeCompare(b.airtable_record_id));
    const ids = q.get("airtable_record_id");
    if (ids?.startsWith("in.(")) list = list.filter((r) => ids.slice(4, -1).split(",").includes(r.airtable_record_id));
    list = list.slice(0, Number(q.get("limit")));
    if (fields.includes("b0")) fullRows += list.length;
    return new Response(JSON.stringify(list.map((r) => Object.fromEntries(fields.map((f) => [f, structuredClone(r[f] ?? null)])))), { status: 200, headers: { "content-type": "application/json" } });
  };
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-key" };
  const store = new Map();
  const deltaCache = { load: async (k) => (store.has(k) ? JSON.parse(store.get(k)) : null), save: async (k, v) => { store.set(k, JSON.stringify(v)); return true; } };
  try {
    const plain = await studioHealPastDueProactiveArm(env, { nowMs: NOW, limit: 24, deltaCache: null });
    assert.ok(plain.healed.length > 0);
    assert.deepEqual(await studioHealPastDueProactiveArm(env, { nowMs: NOW, limit: 24, deltaCache }), plain);
    fullRows = 0;
    assert.deepEqual(await studioHealPastDueProactiveArm(env, { nowMs: NOW + 60000, limit: 24, deltaCache }),
      await (async () => { const n = fullRows; const r = await studioHealPastDueProactiveArm(env, { nowMs: NOW + 60000, limit: 24, deltaCache: null }); assert.equal(n, 0, "unchanged rows are not re-read in full"); return r; })());
    put(4, { publish_status: "Publishing" });
    db.delete(rid(9));
    fullRows = 0;
    const viaDelta = await studioHealPastDueProactiveArm(env, { nowMs: NOW + 120000, limit: 24, deltaCache });
    assert.equal(fullRows, 1, "only the changed row is read in full");
    assert.deepEqual(viaDelta, await studioHealPastDueProactiveArm(env, { nowMs: NOW + 120000, limit: 24, deltaCache: null }));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("#5098 past-due heal uses its own delta cache namespace", () => {
  const source = readFileSync(new globalThis.URL("./past-due-proactive-arm-heal.mjs", import.meta.url), "utf8");
  assert.match(source, /makeDashboardRowCache\(env, "past-due-heal"\)/);
  assert.match(source, /cacheKey: "latest"/);
});

test("4874 Facebook reconciliation survives every stale ready flag and the full dispatcher", () => {
  const base = { platform:"Facebook", platform_output_type:"Facebook Photo Set",
    studio_output_type:"Multi-Image Post", auto_publish_enabled:true, fb_publish_status:"Ready for Assets",
    selected_clip_count:2, image_count:2, image_output_selected:false,
    render_clip_list:{clips:[{url:URL},{url:URL}]}, selected_assets:[{url:URL},{url:URL}] };
  for (const evidence of [
    {FB_Publish_Status:"Reconcile Pending"}, {Publish_Error_Stage:"FB2R_RECONCILE"},
    {Publish_Error_Message:"native_gallery_existing_provider_media_requires_reconciliation"},
    {Publish_Error_Message:"Graph subcode=1366051"}, {Publish_Error_Stage:"FB2_ALREADY_POSTED"},
  ]) for (const publish_status of ["Ready to Schedule","Ready to Publish","Publishing"]) {
    const r=row({...base,publish_status,error_messages:{...evidence,Publish_Locked_By:"FB0",
      Publish_Locked_At:"2026-12-07T01:00:00.000Z"}});
    for (const candidate of [pastDueReadyToScheduleArmCandidate,pastDueFbPhotoImageOutputSelectedCandidate,
       pastDueFbPhotoStaleLockCandidate,pastDueFbPhotoRenderClipListObjectCandidate,
       pastDueFbPhotoPublishingNoPostCandidate,pastDueFbPhotoIdsReadyCandidate])
      assert.equal(candidate(r,NOW),false,candidate.name);
    assert.equal(pastDueProactiveArmPatch(r,NOW),null);
  }
  assert.equal(pastDueProactiveArmPatch(row({...base,publish_error_stage:"FB2R_MULTIPLE_MATCHES"}),NOW),null);
  const saved=row({...base,publish_status:"Publishing",fb_publish_status:"Published Pending Finalize",
    error_messages:{Platform_Post_ID:"12345678_87654321",Publish_Error_Stage:"FB2R_RECONCILE"}});
  assert.equal(pastDueProactiveArmPatch(saved,NOW)?.key,"PAST_DUE_FB_PHOTO_PENDING_FINALIZE");
});

test("4874 a saved Story awaiting a poll does not generate repeated writes",()=>{
  const original=row({platform_output_type:"Instagram Story",publish_status:"Ready to Publish",
    error_messages:{IG_Story_Status:"Publishing",IG_Story_Container_ID:"18130803964917943"}});
  const first=pastDueProactiveArmPatch(original,NOW);
  assert.equal(first.key,"PAST_DUE_IG_STORY_CONTAINER_POLL_ARM");
  const armed={...original,...first.body,studio_scheduled_at:original.scheduled_post_date};
  assert.equal(pastDueProactiveArmPatch(armed,NOW+60000),null);
  assert.equal(pastDueProactiveArmPatch(armed,NOW+3600000),null);
  assert.equal(pastDueProactiveArmPatch({...armed,studio_scheduled_at:null},NOW+60000)?.key,first.key);
  assert.equal(pastDueProactiveArmPatch({...armed,publish_status:"Ready to Publish"},NOW+60000)?.key,first.key);
  assert.equal(armed.error_messages.IG_Story_Container_ID,original.error_messages.IG_Story_Container_ID);
});

test("4874 Story poll instruction identity follows the exact saved container and schedule", () => {
  const original = row({platform_output_type:"Instagram Story",publish_status:"Ready to Publish",
    auto_publish_enabled:true, error_messages:{IG_Story_Status:"Publishing",IG_Story_Container_ID:"18130803964917943"}});
  const patch=pastDueProactiveArmPatch(original,NOW);
  const receipt=patch.body.error_messages[PAST_DUE_PROACTIVE_ARM_RECEIPT];
  assert.equal(receipt.ig_story_container_id,"18130803964917943");
  assert.equal(receipt.scheduled_at,new Date(original.scheduled_post_date).toISOString());
  const armed={...original,...patch.body,studio_scheduled_at:original.scheduled_post_date};
  assert.equal(pastDueProactiveArmPatch(armed,NOW+60000),null);
  const changed={...armed,error_messages:{...armed.error_messages,IG_Story_Container_ID:"18130803964917944"}};
  const next=pastDueProactiveArmPatch(changed,NOW+60000);
  assert.equal(next?.key,patch.key);
  assert.equal(next.body.error_messages.IG_Story_Container_ID,"18130803964917944");
  assert.equal(next.body.error_messages[PAST_DUE_PROACTIVE_ARM_RECEIPT].ig_story_container_id,"18130803964917944");
  assert.equal(pastDueProactiveArmPatch({...changed,...next.body},NOW+120000),null);
  const moved="2026-12-08T00:45:00.000Z";
  const rebook={...armed,scheduled_post_date:moved,studio_scheduled_at:moved};
  assert.equal(pastDueProactiveArmPatch(rebook,NOW+60000).body.error_messages[PAST_DUE_PROACTIVE_ARM_RECEIPT].scheduled_at,moved);
  const legacy={...armed,error_messages:{...armed.error_messages,[PAST_DUE_PROACTIVE_ARM_RECEIPT]:{
    arm:"ig_story_container_poll_arm",airtable_record_id:armed.airtable_record_id}}};
  const rebound=pastDueProactiveArmPatch(legacy,NOW+60000);
  assert.equal(rebound.key,patch.key);
  assert.equal(pastDueProactiveArmPatch({...legacy,...rebound.body},NOW+120000),null);
});

test("4874 an eligible Story whose retry metadata changed is repaired once, not hidden by a prior receipt", () => {
  const original=row({platform_output_type:"Instagram Story",publish_status:"Ready to Publish",auto_publish_enabled:true,
    error_messages:{IG_Story_Status:"Publishing",IG_Story_Container_ID:"18130803964917943"}});
  const first=pastDueProactiveArmPatch(original,NOW);
  const armed={...original,...first.body,studio_scheduled_at:original.scheduled_post_date};
  for(const changed of [
    {...armed,publish_retry_eligible:false},
    {...armed,error_messages:{...armed.error_messages,Publish_Retry_Eligible:false}},
    {...armed,error_messages:{...armed.error_messages,Publish_Retry_Eligible:undefined}},
  ]) {
    const repair=pastDueProactiveArmPatch(changed,NOW+60000);
    assert.equal(repair?.key,first.key);
    assert.equal(repair.body.publish_retry_eligible,true);
    assert.equal(repair.body.error_messages.Publish_Retry_Eligible,true);
    assert.equal(repair.body.error_messages.IG_Story_Container_ID,original.error_messages.IG_Story_Container_ID);
    assert.equal(pastDueProactiveArmPatch({...changed,...repair.body},NOW+120000),null);
  }
});

test("4874 changed Story instruction never overrides an active lock, cooldown, saved post or retry prohibition",()=>{
  const original=row({platform_output_type:"Instagram Story",publish_status:"Ready to Publish",auto_publish_enabled:true,
    error_messages:{IG_Story_Status:"Publishing",IG_Story_Container_ID:"18130803964917943"}});
  const first=pastDueProactiveArmPatch(original,NOW);
  const armed={...original,...first.body,studio_scheduled_at:original.scheduled_post_date};
  const changed={...armed,error_messages:{...armed.error_messages,IG_Story_Container_ID:"18130803964917944"}};
  const future=new Date(NOW+3600000).toISOString();
  for(const blocked of [
    {...changed,auto_publish_enabled:false},
    {...changed,do_not_publish:true},
    {...changed,publish_next_retry_at:future},
    {...changed,error_messages:{...changed.error_messages,Publish_Next_Retry_At:future}},
    {...changed,error_messages:{...changed.error_messages,Publish_Next_Retry_At:"unverified"}},
    {...changed,error_messages:{...changed.error_messages,Publish_Locked_By:"existing-owner",Publish_Locked_At:new Date(NOW).toISOString()}},
    {...changed,error_messages:{...changed.error_messages,Platform_Post_ID:"existing-post"}},
    {...changed,error_messages:{...changed.error_messages,Studio_Overdue_Evidence_Audit_20261120:{automatic_provider_retry_authorized:false}}},
  ]) assert.equal(pastDueProactiveArmPatch(blocked,NOW+60000),null);
  const held=pastDueProactiveArmPatch({...changed,publish_hold_reason:"operator hold"},NOW+60000);
  assert.equal(held?.key,"PAST_DUE_SAFETY_HOLD_MANUAL");
  assert.equal(held.body.auto_publish_enabled,false);
  assert.equal(held.body.publish_retry_eligible,false);
});

test("4874 Story poll arm delta cycle reads changed generations only and performs no repeated write", async()=>{
  let current=row({platform_output_type:"Instagram Story",publish_status:"Ready to Publish",
    auto_publish_enabled:true,studio_scheduled_at:"2026-12-08T00:29:39.000Z",
    error_messages:{IG_Story_Status:"Publishing",IG_Story_Container_ID:"18130803964917943"}});
  let version=100,fullRows=0,writes=0;
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{
    const href=String(url);
    if(href.includes("/platform_outputs?")){
      const fields=new globalThis.URL(href).searchParams.get("select").split(",").map(f=>f.split(":")[0]);
      if(fields.includes("b0"))fullRows++;
      const projected={...current,...projectedBag(current.error_messages),studio_row_version:version};
      return new Response(JSON.stringify([Object.fromEntries(fields.map(f=>[f,structuredClone(projected[f]??null)]))]),
        {status:200,headers:{"content-type":"application/json"}});
    }
    assert.match(href,/\/rpc\/studio_past_due_arm_write$/);
    assert.equal(options.method,"POST");
    const body=JSON.parse(options.body);
    assert.equal(body.p_record_id,current.airtable_record_id);
    assert.equal(body.p_error_set.IG_Story_Container_ID,undefined,"never replace the saved container");
    assert.deepEqual(body.p_error_remove,[]);
    current={...current,...body.p_columns,error_messages:{...current.error_messages,...body.p_error_set}};
    writes++;version++;
    return new Response(null,{status:204});
  };
  const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test-key"};
  const store=new Map();
  const deltaCache={load:async k=>store.has(k)?JSON.parse(store.get(k)):null,
    save:async(k,v)=>{store.set(k,JSON.stringify(v));return true}};
  const run=n=>studioHealPastDueProactiveArm(env,{nowMs:NOW+n*60000,limit:1,deltaCache});
  try{
    assert.equal((await run(0)).healed.length,1);assert.equal(writes,1);
    assert.equal((await run(1)).healed.length,0);assert.equal(writes,1);
    fullRows=0;
    const idle=await run(2);
    assert.equal(idle.healed.length,0);assert.deepEqual(idle.dirtyIds,[]);
    assert.equal(fullRows,0);assert.equal(writes,1);
    current={...current,error_messages:{...current.error_messages,IG_Story_Container_ID:"18130803964917944"}};
    version++;
    assert.equal((await run(3)).healed.length,1);
    assert.equal(fullRows,1);assert.equal(writes,2);
    assert.equal(current.error_messages.IG_Story_Container_ID,"18130803964917944");
    assert.equal((await run(4)).healed.length,0);assert.equal(writes,2);
  }finally{globalThis.fetch=originalFetch}
});

test("4874 overdue scanner preserves saved ambiguous Reel IDs without recurring writes", async()=>{
  const due = "2026-12-08T00:29:39.000Z";
  const originals = [
    row({airtable_record_id:"recIGReel00000001",publish_status:"Publishing", auto_publish_enabled:true,
      scheduled_post_date:due,studio_scheduled_at:due,
      error_messages:{Platform_Media_ID:"18121736576139610",Studio_Publish_Dispatch_Note:"IG_REEL_AMBIGUOUS_RECONCILE: poll existing media_id"}}),
    row({airtable_record_id:"recIGReel00000002",publish_status:"Failed",auto_publish_enabled:false,
      publish_hold_reason:"Recovery fanout requires separate safety verification before publishing.",
      scheduled_post_date:due,studio_scheduled_at:due,
      error_messages:{Platform_Media_ID:"18132209932917943",Output_Notes:"Meta status_code: ERROR"}}),
  ];
  let fullRows=0, requests=0;
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{
    const href=String(url);requests++;
    assert.match(href,/\/platform_outputs\?/,"no RPC/provider call permitted for ambiguous identities");
    assert.ok(!options.method||options.method==="GET");
    const params=new globalThis.URL(href).searchParams;
    const fields=params.get("select").split(",").map(f=>f.split(":")[0]);
    assert.ok(!fields.includes("error_messages"),"never retrieve full bag");
    if(fields.includes("b0"))fullRows+=originals.length;
    const projections=originals.map((r,index)=>({...r,...projectedBag(r.error_messages),studio_row_version:100+index}));
    return new Response(JSON.stringify(projections.map(r=>Object.fromEntries(fields.map(f=>[f,structuredClone(r[f]??null)])))),
      {status:200,headers:{"content-type":"application/json"}});
  };
  const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test-key"};
  const store=new Map();
  const deltaCache={load:async k=>store.has(k)?JSON.parse(store.get(k)):null,
    save:async(k,v)=>{store.set(k,JSON.stringify(v));return true}};
  try{
    for(let n=0;n<3;n++){
      const result=await studioHealPastDueProactiveArm(env,{nowMs:NOW+n*60000,limit:1,deltaCache});
      assert.equal(result.scanned,2);
      assert.equal(result.matched,0);
      assert.deepEqual(result.healed,[]);
      assert.deepEqual(result.failed,[]);
    }
    assert.equal(fullRows,2);
    assert.equal(requests,3);
    assert.equal(originals[0].error_messages.Platform_Media_ID,"18121736576139610");
    assert.equal(originals[1].error_messages.Platform_Media_ID,"18132209932917943");
  }finally{globalThis.fetch=originalFetch}
});


test("#4874 proactive metadata arm cannot move the scheduling authority's calendar", () => {
  const base = row({ studio_scheduled_at: "2026-12-08T00:29:39.000Z" });
  const patch = scheduled => ({ body: { scheduled_post_date: scheduled } });
  assert.equal(pastDueArmMovesSchedule(base, patch("2026-12-09T00:29:39.000Z")), true);
  assert.equal(pastDueArmMovesSchedule(base, patch(null)), true);
  assert.equal(pastDueArmMovesSchedule(base, patch("not a date")), true);
  assert.equal(pastDueArmMovesSchedule(base, patch("2026-12-08T00:29:39Z")), false);
  assert.equal(pastDueArmMovesSchedule(base, { body: { studio_scheduled_at: base.scheduled_post_date } }), false);
  assert.equal(pastDueArmMovesSchedule(base, { body: { publish_retry_eligible: true } }), false);
});

test("#4874 direct asset-hold rebook defers without writing, while an ordinary same-date arm continues", async () => {
  const due = "2026-12-08T00:29:39.000Z";
  const heldGallery = row({
    airtable_record_id: "recFenceGallery001",
    output_number: 90001,
    platform_output_type: "Instagram Carousel",
    format: "Carousel",
    publish_status: "Ready to Publish",
    ig_carousel_status: "Retry Pending",
    ig_carousel_children_ready_count: 0,
    scheduled_post_date: due, studio_scheduled_at: due,
    error_messages: {
      Publish_Error_Stage: "native_ig_gallery_manifest_incomplete",
      Publish_Error_Message: "IG Carousel AP1C native_ig_gallery_manifest_incomplete",
      Selected_Clip_1_URL: "https://media.chicagoshining.com/a.jpg",
      Selected_Clip_2_URL: "https://media.chicagoshining.com/b.jpg",
    },
    render_clip_list: [{ url: "https://media.chicagoshining.com/a.jpg" },
      { url: "https://media.chicagoshining.com/b.jpg" }],
  });
  const ordinary = row({
    airtable_record_id: "recFenceOrdinary01", output_number: 90002,
    scheduled_post_date: due, studio_scheduled_at: due,
    publish_status: "Ready to Schedule", auto_publish_enabled: true,
  });
  assert.equal(pastDueProactiveArmPatch(heldGallery, NOW).key, "PAST_DUE_ASSET_HOLD_REBOOK");
  assert.equal(pastDueArmMovesSchedule(ordinary, pastDueProactiveArmPatch(ordinary, NOW)), false);
  const originalFetch = globalThis.fetch;
  const originalGallery = structuredClone(heldGallery);
  let rows = [heldGallery, ordinary];
  let requests = 0;
  const writes = [];
  globalThis.fetch = async (url, init = {}) => {
    requests += 1;
    if (String(url).includes("/platform_outputs?")) {
      assert.ok(!init.method || init.method === "GET");
      return new Response(JSON.stringify(rows.map(r => ({ ...r, ...projectedBag(r.error_messages) }))),
        { status: 200, headers: { "content-type": "application/json" } });
    }
    assert.match(String(url), /\/rpc\/studio_past_due_arm_write/);
    writes.push(JSON.parse(init.body));
    return new Response(null, { status: 204 });
  };
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-key",
    STUDIO_SCHEDULE_RESERVATION_AUTHORITY_ENABLED: "true" };
  try {
    const result = await studioHealPastDueProactiveArm(env, { nowMs: NOW, limit: 2, deltaCache: null });
    assert.equal(result.deferred_schedule_move_count, 1);
    assert.deepEqual(result.deferred_schedule_moves, [{
      key: "PAST_DUE_ASSET_HOLD_REBOOK", id: heldGallery.airtable_record_id,
      output_id: heldGallery.output_number, reason: "schedule_reservation_required",
    }]);
    assert.equal(result.healed.length, 1);
    assert.deepEqual(result.dirtyIds, [ordinary.airtable_record_id]);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].p_record_id, ordinary.airtable_record_id);
    assert.equal(writes[0].p_columns.scheduled_post_date, undefined);
    assert.deepEqual(heldGallery, originalGallery);
    assert.equal(requests, 2);
    // An unchanged blocked row cannot create a retry/clock write, even if
    // the authority is unavailable or disabled; the scan cadence is unchanged.
    rows = [heldGallery];
    const next = await studioHealPastDueProactiveArm({ ...env, STUDIO_SCHEDULE_RESERVATION_AUTHORITY_ENABLED: "false" },
      { nowMs: NOW + 60000, limit: 2, deltaCache: null });
    assert.equal(next.deferred_schedule_move_count, 1);
    assert.deepEqual(next.healed, []);
    assert.deepEqual(next.dirtyIds, []);
    assert.equal(writes.length, 1);
    assert.equal(requests, 3);
    assert.deepEqual(heldGallery, originalGallery);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("#4874 overdue scan defers Facebook Story identities and uses only projected canonical post ID", async () => {
  const saved = row({airtable_record_id:"recSavedFbStory001", output_number:11038,
    platform:"Facebook", platform_output_type:"Facebook Story",
    publish_status:"Ready to Publish", error_messages:{Platform_Media_ID:"1185885197546046"}});
  const ordinary = row({airtable_record_id:"recOrdinaryArm001", output_number:90002});
  const originalFetch = globalThis.fetch;
  const writes = [];
  let queries = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes("/platform_outputs?")) {
      queries++;
      const fields = new globalThis.URL(url).searchParams.get("select").split(",");
      assert.ok(!fields.includes("platform_post_id"), "not a physical column");
      assert.ok(fields.some(f => f.endsWith(":error_messages->Platform_Post_ID")));
      assert.ok(!fields.includes("error_messages"));
      return new Response(JSON.stringify([saved, ordinary].map(r => ({...r,...projectedBag(r.error_messages)}))),
        {status:200, headers:{"content-type":"application/json"}});
    }
    assert.match(String(url), /\/rpc\/studio_past_due_arm_write$/);
    writes.push(JSON.parse(init.body));
    return new Response(null,{status:204});
  };
  try {
    const result = await studioHealPastDueProactiveArm({
      SUPABASE_URL:"https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY:"test-key",
    }, {nowMs:NOW, limit:2, deltaCache:null});
    assert.equal(result.deferred_remote_verification_count, 1);
    assert.deepEqual(result.deferred_remote_verification,[{
      id:saved.airtable_record_id, output_id:saved.output_number,
      reason:"facebook_story_saved_identity_requires_remote_verification",
    }]);
    assert.deepEqual(result.dirtyIds,[ordinary.airtable_record_id]);
    assert.equal(writes.length,1);
    assert.equal(writes[0].p_record_id,ordinary.airtable_record_id);
    assert.equal(queries,1);
    assert.equal(saved.error_messages.Platform_Media_ID,"1185885197546046");
    assert.equal(saved.published_at,null);
  } finally {globalThis.fetch = originalFetch;}
});
