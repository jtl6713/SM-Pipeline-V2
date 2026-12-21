import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  youtubeStaleYt2VirginCandidate,
  youtubeStaleYt2VirginPatch,
  YT2_VIRGIN_HEAL_RECEIPT,
} from "./youtube-stale-yt2-virgin-heal.mjs";

const tip = {
  airtable_record_id: "recHCEthuFv2vyqvu",
  output_number: 4869,
  platform: "YouTube",
  platform_output_type: "YouTube Short",
  test_run_id: null,
  published_at: null,
  platform_post_url: null,
  do_not_publish: false,
  auto_publish_enabled: true,
  review_status: "Approved",
  output_status: "Approved for Publishing",
  render_status: "Rendered",
  final_file_url: "https://drive.google.com/file/d/1VPVzm-yucryfq2iGAlv8zefiIpwbS9Wm/view",
  publish_status: "Ready to Schedule",
  scheduled_post_date: "2026-12-06T04:01:25.426Z",
  youtube_stage: "YT2",
  error_messages: {
    Publish_Attempt_Count: 0,
    Studio_Publish_Dispatch_Count: 0,
  },
};

test("youtubeStaleYt2VirginCandidate matches YT2 without job/video", () => {
  const now = Date.parse("2026-12-06T08:00:00Z");
  assert.equal(youtubeStaleYt2VirginCandidate(tip, now), true);
  assert.equal(youtubeStaleYt2VirginCandidate({
    ...tip,
    error_messages: {},
    youtube_upload_job_id: "job-typed",
    youtube_video_id: "video-typed",
    publish_attempt_count: 4,
  }, now), true);
  assert.equal(youtubeStaleYt2VirginCandidate({
    ...tip,
    error_messages: { ...tip.error_messages, Studio_Publish_Dispatch_Count: 1 },
  }, now), false);
  assert.equal(youtubeStaleYt2VirginCandidate({
    ...tip,
    error_messages: { ...tip.error_messages, YouTube_Upload_Job_ID: "job-1" },
  }, now), false);
  assert.equal(youtubeStaleYt2VirginCandidate({
    ...tip,
    youtube_stage: "YT0",
  }, now), false);
});

test("YT2 heal reads bag evidence only and does not select missing typed columns", () => {
  const source = readFileSync(new URL("./youtube-stale-yt2-virgin-heal.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /row\.(youtube_upload_job_id|youtube_video_id|publish_attempt_count)/);
  assert.doesNotMatch(source, /"(youtube_upload_job_id|youtube_video_id|publish_attempt_count)"/);
});

test("youtubeStaleYt2VirginPatch clears youtube_stage", () => {
  const patch = youtubeStaleYt2VirginPatch(tip, Date.parse("2026-12-06T08:00:00Z"));
  assert.ok(patch);
  assert.equal(patch.body.youtube_stage, null);
  assert.equal(patch.body.error_messages[YT2_VIRGIN_HEAL_RECEIPT].prior_youtube_stage, "YT2");
});
