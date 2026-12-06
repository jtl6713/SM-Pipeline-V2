import test from "node:test";
import assert from "node:assert/strict";
import {
  staleMusicDurationHoldCandidate,
  staleMusicDurationHoldPatch,
  STALE_MUSIC_HOLD_HEAL_RECEIPT,
} from "./stale-music-duration-hold-heal.mjs";

const tip = {
  airtable_record_id: "reccd3xwNmKogmBRI",
  output_number: 11280,
  test_run_id: null,
  published_at: null,
  platform_post_url: null,
  do_not_publish: false,
  auto_publish_enabled: true,
  review_status: "Approved",
  output_status: "Approved for Publishing",
  render_status: "Rendered",
  final_file_url: "https://drive.google.com/file/d/1xJcIkByaLsAU_U9tZprAA8zfNlaTfYfO/view",
  publish_hold_reason: "Music duration not verified; repair before rendering.",
  error_messages: {},
};

test("staleMusicDurationHoldCandidate requires Rendered + final file + music hold", () => {
  assert.equal(staleMusicDurationHoldCandidate(tip), true);
  assert.equal(staleMusicDurationHoldCandidate({
    ...tip,
    render_status: "Ready for Render",
  }), false);
  assert.equal(staleMusicDurationHoldCandidate({
    ...tip,
    publish_hold_reason: null,
  }), false);
  assert.equal(staleMusicDurationHoldCandidate({
    ...tip,
    final_file_url: "",
  }), false);
});

test("staleMusicDurationHoldPatch clears hold and stamps receipt", () => {
  const patch = staleMusicDurationHoldPatch(tip, Date.parse("2026-12-06T08:00:00Z"));
  assert.ok(patch);
  assert.equal(patch.body.publish_hold_reason, null);
  assert.equal(patch.body.publish_hold_set_at, null);
  assert.ok(patch.body.publish_hold_released_at);
  assert.equal(patch.body.error_messages[STALE_MUSIC_HOLD_HEAL_RECEIPT].output_number, 11280);
});
