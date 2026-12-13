import test from "node:test";
import assert from "node:assert/strict";
import {
  fbReelReadyPublicHealCandidate,
  fbReelReadyPublicHealPatch,
  FB_REEL_READY_PUBLIC_HEAL_RECEIPT,
  studioHealFbReelReadyPublic,
} from "./fb-reel-ready-public-heal.mjs";

const NOW = Date.parse("2026-12-07T03:00:00.000Z");
const URL = "https://media.chicagoshining.com/studio/previews/finished-video/recro0qw0grA16hf3/a160c2361fd54235b6.mp4";

function row(overrides = {}) {
  return {
    airtable_record_id: "recZ7rLt6PsMYd5YB",
    output_number: 11422,
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    publish_status: "Ready to Publish",
    do_not_publish: false,
    test_run_id: null,
    published_at: null,
    platform_post_url: null,
    scheduled_post_date: "2026-12-07T00:09:03.000Z",
    publish_asset_url: URL,
    final_file_url: URL,
    error_messages: {
      FB_Slideshow_Status: "Ready to Render",
      FB_Slideshow_Public_URL: URL,
      Publish_Asset_URL: URL,
    },
    ...overrides,
  };
}

test("Ready to Render + CDN URL past due is healable", () => {
  assert.equal(fbReelReadyPublicHealCandidate(row(), NOW), true);
  const patch = fbReelReadyPublicHealPatch(row(), NOW);
  assert.equal(patch.body.error_messages.FB_Slideshow_Status, "Video Ready");
  assert.equal(patch.body.error_messages.FB_Slideshow_Public_URL, URL);
  assert.equal(patch.body.publish_status, "Ready to Publish");
  assert.ok(patch.body.error_messages[FB_REEL_READY_PUBLIC_HEAL_RECEIPT]);
});

test("blank / Not Required statuses with CDN URL heal", () => {
  assert.equal(fbReelReadyPublicHealCandidate(row({
    error_messages: { FB_Slideshow_Public_URL: URL },
  }), NOW), true);
  assert.equal(fbReelReadyPublicHealCandidate(row({
    error_messages: { FB_Slideshow_Status: "Not Required", FB_Slideshow_Public_URL: URL },
  }), NOW), true);
});

test("studio_preview_url alone is enough CDN for Past Due FB Reel", () => {
  const previewOnly = row({
    publish_asset_url: null,
    final_file_url: "https://drive.google.com/uc?id=abc&export=download",
    studio_preview_url: URL,
    error_messages: {},
  });
  assert.equal(fbReelReadyPublicHealCandidate(previewOnly, NOW), true);
  const patch = fbReelReadyPublicHealPatch(previewOnly, NOW);
  assert.equal(patch.body.error_messages.FB_Slideshow_Public_URL, URL);
  assert.equal(patch.body.error_messages.FB_Slideshow_Status, "Video Ready");
});

test("Video Ready accepts a finished-video CDN URL that omits .mp4", () => {
  const job = "https://media.chicagoshining.com/studio/previews/reca7LOdfvRI3SyTs/jobs/job-20261022092018";
  const rowJob = row({
    publish_asset_url: null,
    final_file_url: "https://drive.google.com/file/d/abc/view",
    studio_preview_url: job,
    error_messages: { FB_Slideshow_Status: "Video Ready" },
  });
  assert.equal(fbReelReadyPublicHealCandidate(rowJob, NOW), true);
  assert.equal(fbReelReadyPublicHealPatch(rowJob, NOW).body.error_messages.FB_Slideshow_Public_URL, job);
  const still = row({
    publish_asset_url: null,
    studio_preview_url: "https://media.chicagoshining.com/studio/previews/lettered/0.jpg",
    error_messages: { FB_Slideshow_Status: "Video Ready" },
  });
  assert.equal(fbReelReadyPublicHealCandidate(still, NOW), false);
});

test("Video Ready with a blank or Drive public URL copies the CDN preview", () => {
  const blank = row({
    publish_asset_url: null,
    final_file_url: "https://drive.google.com/file/d/abc/view",
    studio_preview_url: URL,
    error_messages: { FB_Slideshow_Status: "Video Ready" },
  });
  assert.equal(fbReelReadyPublicHealCandidate(blank, NOW), true);
  const blankPatch = fbReelReadyPublicHealPatch(blank, NOW);
  assert.equal(blankPatch.body.error_messages.FB_Slideshow_Public_URL, URL);
  assert.equal(blankPatch.body.publish_asset_url, URL);
  const drive = row({
    studio_preview_url: URL,
    error_messages: {
      FB_Slideshow_Status: "Video Ready",
      FB_Slideshow_Public_URL: "https://drive.google.com/file/d/abc/view",
    },
  });
  assert.equal(fbReelReadyPublicHealCandidate(drive, NOW), true);
  assert.equal(fbReelReadyPublicHealPatch(drive, NOW).body.error_messages.FB_Slideshow_Public_URL, URL);
});

test("Video Ready / Rendering / live Meta id are not healed here", () => {
  assert.equal(fbReelReadyPublicHealCandidate(row({
    error_messages: { FB_Slideshow_Status: "Video Ready", FB_Slideshow_Public_URL: URL },
  }), NOW), false);
  assert.equal(fbReelReadyPublicHealCandidate(row({
    error_messages: { FB_Slideshow_Status: "Rendering", FB_Slideshow_Public_URL: URL },
  }), NOW), false);
  assert.equal(fbReelReadyPublicHealCandidate(row({
    error_messages: {
      FB_Slideshow_Status: "Ready to Render",
      FB_Slideshow_Public_URL: URL,
      Platform_Post_ID: "1155917110521245",
    },
  }), NOW), false);
});

test("studio heal no-ops when Supabase is unavailable", async () => {
  assert.deepEqual(await studioHealFbReelReadyPublic({}), { healed: [], dirtyIds: [] });
});
