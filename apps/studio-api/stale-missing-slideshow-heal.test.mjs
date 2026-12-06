import test from "node:test";
import assert from "node:assert/strict";
import {
  staleMissingSlideshowHealCandidate,
  staleMissingSlideshowHealPatch,
  STALE_MISSING_SLIDESHOW_HEAL_RECEIPT,
  studioHealStaleMissingSlideshowSkip,
} from "./stale-missing-slideshow-heal.mjs";

const NOW = Date.parse("2026-12-06T17:00:00.000Z");
const URL = "https://media.chicagoshining.com/publish/platform-output-5403/clip.mp4";

function row(overrides = {}) {
  return {
    airtable_record_id: "rec0WdtiYvbuTXOve",
    output_number: 5403,
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    publish_status: "Ready to Publish",
    do_not_publish: false,
    test_run_id: null,
    published_at: null,
    platform_post_url: null,
    scheduled_post_date: "2026-12-06T09:31:00.000Z",
    error_messages: {
      FB_Slideshow_Status: "Video Ready",
      FB_Slideshow_Public_URL: URL,
      Studio_Publish_Dispatch_Note: "overdue-rescue: skipped: missing_slideshow_public_url",
    },
    ...overrides,
  };
}

test("Video Ready + CDN URL + stale missing_slideshow note is healable", () => {
  assert.equal(staleMissingSlideshowHealCandidate(row(), NOW), true);
  const patch = staleMissingSlideshowHealPatch(row(), NOW);
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.equal(patch.body.error_messages.Publish_Error_Stage, "");
  assert.match(patch.body.error_messages.Studio_Publish_Dispatch_Note, /stale-missing-slideshow-cleared/);
  assert.equal(patch.body.error_messages.FB_Slideshow_Public_URL, URL);
  assert.ok(patch.body.error_messages[STALE_MISSING_SLIDESHOW_HEAL_RECEIPT]);
});

test("missing URL or wrong status is not healed", () => {
  assert.equal(staleMissingSlideshowHealCandidate(row({
    error_messages: {
      FB_Slideshow_Status: "Video Ready",
      Studio_Publish_Dispatch_Note: "overdue-rescue: skipped: missing_slideshow_public_url",
    },
  }), NOW), false);
  assert.equal(staleMissingSlideshowHealCandidate(row({
    error_messages: {
      FB_Slideshow_Status: "Rendering",
      FB_Slideshow_Public_URL: URL,
      Studio_Publish_Dispatch_Note: "overdue-rescue: skipped: missing_slideshow_public_url",
    },
  }), NOW), false);
  assert.equal(staleMissingSlideshowHealCandidate(row({
    error_messages: {
      FB_Slideshow_Status: "Video Ready",
      FB_Slideshow_Public_URL: URL,
      Studio_Publish_Dispatch_Note: "facebook-native-reel: accepted",
    },
  }), NOW), false);
});

test("studio heal no-ops when Supabase is unavailable", async () => {
  assert.deepEqual(await studioHealStaleMissingSlideshowSkip({}), { healed: [], dirtyIds: [] });
});
