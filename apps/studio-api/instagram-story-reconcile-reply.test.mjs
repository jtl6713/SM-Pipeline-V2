import test from "node:test";
import assert from "node:assert/strict";
import {
  instagramStoryReplyAllowsContinuation,
  instagramStoryRateLimitScratch,
} from "./instagram-story-reconcile-reply.mjs";

test("queued and still-processing replies continue", () => {
  assert.equal(instagramStoryReplyAllowsContinuation(
    "IG Story container created and queued.\nContainer ID: 1"), true);
  assert.equal(instagramStoryReplyAllowsContinuation(
    "IG Story container still processing.\nContainer ID: 1"), true);
});

test("rate-limit-only reply continues (1159 strand fix)", () => {
  assert.equal(instagramStoryReplyAllowsContinuation(
    "AP1-IGS-POLL Graph GET rate-limited; no media_publish called."), true);
  assert.equal(instagramStoryReplyAllowsContinuation(
    "IG Story container still processing.\nAP1-IGS-POLL Graph GET rate-limited; no media_publish called."), true);
});

test("media_publish / Published Story receipts stay fail-closed", () => {
  assert.equal(instagramStoryReplyAllowsContinuation(
    "media_publish failed: duplicate"), false);
  assert.equal(instagramStoryReplyAllowsContinuation(
    "Published Story ID: 123"), false);
  assert.equal(instagramStoryReplyAllowsContinuation(""), false);
});

test("rate-limit scratch recognizes stage and rescue notes", () => {
  assert.equal(instagramStoryRateLimitScratch("AP1_IGS_POLL_RATE_LIMIT", "", ""), true);
  assert.equal(instagramStoryRateLimitScratch("RESCUE_SKIP", "skipped: graph_container_rate_limited", ""), true);
  assert.equal(instagramStoryRateLimitScratch("", "", "skipped: graph_container_rate_limited"), true);
  assert.equal(instagramStoryRateLimitScratch("RESCUE_SKIP", "skipped: missing_slideshow_public_url", ""), false);
});
