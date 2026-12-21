/**
 * #4038: guarded YT1/FB0/AP0C desk filters must use PostgREST column=op.value.
 * column.op.value is ignored by PostgREST, so scans returned unrelated rows and
 * Past Due tips (2885 / 10944 / 11045 / 10906) never pulsed under 0.10.1143.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { deskHealOutputFilter } from "./supabase-pipeline-reads.mjs";

function assertColumnEqForm(filter, label) {
  assert.doesNotMatch(filter, /(?:^|&)[a-z_]+\.(?:eq|neq|in|is|lte|gte|lt|gt)\./i,
    `${label} must not use column.op.value (PostgREST ignores it)`);
  assert.match(filter, /(?:^|&)[a-z_]+=(?:eq|neq|in|is|lte)\./i,
    `${label} must use column=op.value`);
}

test("youtube_yt0 uses column=op.value and due unpublished Short gates", () => {
  const f = deskHealOutputFilter("youtube_yt0");
  assertColumnEqForm(f, "youtube_yt0");
  assert.match(f, /platform=eq\.YouTube/);
  assert.match(f, /auto_publish_enabled=eq\.true/);
  assert.match(f, /published_at=is\.null/);
  assert.match(f, /scheduled_post_date=lte\.now\(\)/);
  assert.match(f, /publish_hold_reason\.is\.null/);
  assert.match(f, /youtube_stage\.eq\.YT0/);
  assert.match(f, /Ready%20to%20Publish/);
});

test("youtube_ytp1 uses column=op.value and past-due YT1 gates", () => {
  const f = deskHealOutputFilter("youtube_ytp1");
  assertColumnEqForm(f, "youtube_ytp1");
  assert.match(f, /platform=eq\.YouTube/);
  assert.match(f, /youtube_stage=eq\.YT1/);
  assert.match(f, /published_at=is\.null/);
  assert.match(f, /publish_status=in\.\(/);
  assert.match(f, /scheduled_post_date=lte\.now\(\)/);
  assert.match(f, /Ready%20to%20Publish/);
});

test("facebook_fb0_ready uses column=op.value and quoted or= statuses", () => {
  const f = deskHealOutputFilter("facebook_fb0_ready");
  assertColumnEqForm(f, "facebook_fb0_ready");
  assert.match(f, /platform=eq\.Facebook/);
  assert.match(f, /auto_publish_enabled=eq\.true/);
  assert.match(f, /scheduled_post_date=lte\.now\(\)/);
  assert.match(f, /or\(fb_publish_status\.eq\.%22Ready%20for%20Assets%22/);
  assert.match(f, /fb_publish_status\.eq\.%22Retry%20Pending%22/);
  assert.match(f, /publish_hold_reason\.is\.null/);
});

test("facebook_fb3_finalize selects Pending Finalize rows that already have a post id", () => {
  const f = deskHealOutputFilter("facebook_fb3_finalize");
  assertColumnEqForm(f, "facebook_fb3_finalize");
  assert.match(f, /fb_publish_status=eq\.Published%20Pending%20Finalize/);
  assert.doesNotMatch(f, /fb_publish_status=eq\.%22Published%20Pending%20Finalize%22/);
  assert.match(f, /error_messages->>Platform_Post_ID\.not\.is\.null/);
  assert.match(f, /publish_status=neq\./);
});

test("ig_reel_ambiguous_failed admits only authorized Failed/Publishing Reels with an unreconciled saved media id", () => {
  const f = deskHealOutputFilter("ig_reel_ambiguous_failed");
  assertColumnEqForm(f, "ig_reel_ambiguous_failed");
  assert.match(f, /platform=eq\.Instagram/);
  assert.match(f, /platform_output_type=eq\./);
  assert.match(f, /publish_status=in\.\(Failed,/);
  assert.match(f, /Publishing/);
  // #4874: held/disabled rows remain visible in the Failed inventory,
  // but admitting them to the mutation shortlist can clear a legitimate
  // hold and starve authorized records under the one-row limit.
  assert.match(f, /auto_publish_enabled=eq\.true/);
  assert.match(f, /publish_hold_reason\.is\.null/);
  assert.match(f, /review_status=eq\.Approved/);
  assert.match(f, /publish_method=eq\.Automated/);
  assert.match(f, /publish_retry_eligible\.eq\.true/);
  assert.match(f, /Studio_Publish_Dispatch_Note\.not\.ilike\.\*IG_REEL_AMBIGUOUS_RECONCILE\*/);
  assert.match(f, /Studio_Publish_Dispatch_Note\.not\.ilike\.\*IG_REEL_AMBIGUOUS_REQUEUE\*/);
  assert.match(f, /Platform_Media_ID=not\.is\.null/);
  assert.match(f, /2207076/);
  assert.match(f, /Output_Notes\.ilike/);
});

test("instagram_ap0c_ready uses column=op.value and quoted carousel statuses", () => {
  const f = deskHealOutputFilter("instagram_ap0c_ready");
  assertColumnEqForm(f, "instagram_ap0c_ready");
  assert.match(f, /platform=eq\.Instagram/);
  assert.match(f, /platform_output_type=eq\.Instagram%20Carousel/);
  assert.match(f, /output_status=eq\.Approved%20for%20Publishing/);
  assert.match(f, /publish_status=in\.\(/);
  assert.match(f, /ig_carousel_status\.eq\.%22Not%20Selected%22/);
  assert.match(f, /ig_carousel_status\.eq\.%22Ready%20for%20Asset%20Prep%22/);
  // #4038 1145: Retry Pending + eligible must match Airtable carousel formula.
  assert.match(f, /ig_carousel_status\.eq\.%22Retry%20Pending%22/);
  assert.match(f, /publish_retry_eligible\.eq\.true/);
});

test("instagram_ap1c_ready and ap2c_ready use column=eq form", () => {
  const ap1c = deskHealOutputFilter("instagram_ap1c_ready");
  const ap2c = deskHealOutputFilter("instagram_ap2c_ready");
  assertColumnEqForm(ap1c, "instagram_ap1c_ready");
  assertColumnEqForm(ap2c, "instagram_ap2c_ready");
  assert.match(ap1c, /ig_carousel_status=eq\.Assets%20Ready/);
  assert.match(ap1c, /scheduled_post_date=lte\.now\(\)/);
  // #4038 1150/1152: sticky image_url failures must not own the oldest AP1C
  // slots. Use column.not.ilike inside or=() (not.column.ilike → PGRST100).
  assert.match(ap1c, /error_messages->>IG_Carousel_Error_Message\.not\.ilike/);
  assert.doesNotMatch(ap1c, /not\.error_messages->>IG_Carousel_Error_Message\.ilike/);
  assert.match(ap1c, /image_url%20is%20required/);
  assert.match(ap2c, /ig_carousel_status=eq\.Children%20Processing/);
});

test("ig_poll_failure quotes spaced AP2C messages inside or=()", () => {
  const f = deskHealOutputFilter("ig_poll_failure");
  assert.match(f, /platform=eq\.Instagram/);
  assert.match(f, /or=\(error_messages->>IG_Carousel_Error_Message\.ilike\.%22\*AP2C%20verified%20terminal/);
  assert.match(f, /error_messages->>IG_Carousel_Error_Message\.ilike\.%22\*AP2C%20verified%20child-count/);
  assert.doesNotMatch(f, /ilike\.\*AP2C%20verified%20terminal(?!%22)/);
});

test("instagram_story_container_poll selects a Publishing container with no post id", () => {
  const f = deskHealOutputFilter("instagram_story_container_poll");
  assertColumnEqForm(f, "instagram_story_container_poll");
  assert.match(f, /platform=eq\.Instagram/);
  assert.match(f, /platform_output_type=eq\.Instagram%20Story/);
  assert.match(f, /error_messages->>IG_Story_Status=eq\.Publishing/);
  assert.doesNotMatch(f, /IG_Story_Status=eq\.%22Publishing%22/);
  assert.match(f, /error_messages->>IG_Story_Container_ID\.not\.is\.null/);
  assert.match(f, /error_messages->>IG_Story_Post_ID\.is\.null/);
  assert.match(f, /publish_hold_reason\.is\.null/);
  assert.match(f, /AP1_IGS_PUBLISHED_UNVERIFIED/);
  assert.match(f, /IG_Story_Last_Attempt_At\.lt\./);
});
