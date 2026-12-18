import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { deskHealOutputFilter } from "./supabase-pipeline-reads.mjs";

test("stranded YT1 job discovery is approval-, hold-, identity- and due-fenced", () => {
  const q = new URLSearchParams(deskHealOutputFilter("youtube_yt1_saved_job"));
  for (const [key, expected] of Object.entries({
    test_run_id: "is.null", do_not_publish: "eq.false", platform: "eq.YouTube",
    youtube_stage: "eq.YT1", auto_publish_enabled: "eq.true", review_status: "eq.Approved",
    output_status: "eq.Approved for Publishing", publish_method: "eq.Automated",
    publish_status: "in.(Publishing,Ready to Publish)", published_at: "is.null",
    platform_post_url: "is.null", publish_hold_reason: "is.null", scheduled_post_date: "lte.now()",
  })) assert.equal(q.get(key), expected, key);
  assert.ok(q.getAll("and").includes("(error_messages->>YouTube_Upload_Job_ID.not.is.null,error_messages->>YouTube_Upload_Job_ID.neq.)"));
  for (const key of ["YouTube_Video_ID", "Platform_Post_ID"]) {
    assert.ok(q.getAll("or").includes(`(error_messages->>${key}.is.null,error_messages->>${key}.eq.)`));
  }
  assert.ok(q.getAll("or").includes("(publish_next_retry_at.is.null,publish_next_retry_at.lte.now())"));
  assert.ok(q.getAll("or").some(v => v.startsWith("(error_messages->>YouTube_Last_Checked_At.is.null,") && v.includes("YouTube_Last_Checked_At.lt.")));
});

test("new guarded continuation cannot initiate or clear an upload", () => {
  const src = fs.readFileSync(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  const start = src.indexOf("// An accepted YTP1 upload can persist its job ID");
  const end = src.indexOf("  // Already-published Shorts", start);
  assert.ok(start >= 0 && end > start);
  const lane = src.slice(start, end);
  assert.match(lane, /studioWriteSource\(env\) === "supabase"/);
  assert.match(lane, /kind: "youtube_yt1_saved_job", limit: Math.min\(2, limit\)/);
  assert.match(lane, /studioPulseYtRecord\(env, "yts1", "YTS1", row\)/);
  assert.doesNotMatch(lane, /"yt0"|"ytp1"|airtableFetch|PATCH|clearFreshYoutubeRetryCooldown/);
});
