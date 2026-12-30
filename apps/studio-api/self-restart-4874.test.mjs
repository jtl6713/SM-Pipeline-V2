import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { staleFbStoryUploadCandidate, rearmStaleFbStoryUpload, fbStoryUploadAwaitingRestart } from "./past-due-guarded-finish.mjs";
import { overdueSkipReceiptFields } from "./overdue-retry-receipt.mjs";
import { makeHomeIssueRows, writeHomeIssueRows, readHomeIssueRows, overlayHomeIssueRows, currentHomeIssueRows } from "./home-issue-counts.mjs";

const NOW = Date.parse("2026-12-30T15:00:00Z"), media = "2242760236615523";
const mark = (phase, minutes, id = media) => `${phase}|${id}|${new Date(NOW - minutes * 60000).toISOString()}`;
const row = (bag = {}, columns = {}) => ({
  airtable_record_id: "rec00000000000001", platform: "Facebook", platform_output_type: "Facebook Story",
  review_status: "Approved", output_status: "Approved for Publishing", publish_status: "Ready to Publish",
  auto_publish_enabled: true, do_not_publish: false, scheduled_post_date: "2026-12-30T13:00:00Z",
  publish_asset_url: "https://media.chicagoshining.com/a/b.mp4",
  error_messages: { Platform_Media_ID: media, Studio_Publish_Dispatch_Count: 1,
    Studio_FB_Story_Upload_v1: mark("uploading", 25), ...bag }, ...columns,
});

test("an old upload that never reached finish restarts", () => {
  assert.equal(staleFbStoryUploadCandidate(row(), NOW), true);
});

test("anything that may already be live, still running or held is refused", () => {
  for (const [why, r] of [
    ["finish may have been called", row({ Studio_FB_Story_Upload_v1: mark("finishing", 90) })],
    ["no mark (older Story)", row({ Studio_FB_Story_Upload_v1: "" })],
    ["mark for another upload", row({ Studio_FB_Story_Upload_v1: mark("uploading", 90, "999999999") })],
    ["still within its window", row({ Studio_FB_Story_Upload_v1: mark("uploading", 10) })],
    ["has a post id", row({ Platform_Post_ID: "123456789" })],
    ["locked", row({ Publish_Locked_By: "runner" })],
    ["three restarts used", row({ Studio_FB_Story_Upload_Restarts_v1: 3 })],
    ["published", row({}, { published_at: "2026-12-30T14:00:00Z" })],
    ["held", row({}, { publish_hold_reason: "owner" })],
    ["not approved", row({}, { review_status: "Ready for Review" })],
    ["remote check pending", row({ Publish_Error_Stage: "FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING" })],
    ["another format", row({}, { platform_output_type: "Facebook Reel" })],
  ]) assert.equal(staleFbStoryUploadCandidate(r, NOW), false, why);
});

test("the restart rereads the exact upload, then clears only the send identity", async () => {
  const calls = [];
  const ok = await rearmStaleFbStoryUpload({}, row(), NOW, async (_env, path, options) => {
    calls.push({ path, options }); return options ? null : [{ airtable_record_id: "rec00000000000001" }]; });
  assert.equal(ok, true);
  assert.match(calls[0].path, new RegExp("Platform_Media_ID=eq." + media));
  assert.match(calls[0].path, /Studio_FB_Story_Upload_v1=eq\.uploading/);
  const body = calls[1].options.body;
  assert.equal(body.p_error_set.Platform_Media_ID, "");
  assert.equal(body.p_error_set.Studio_Publish_Dispatch_Count, 0);
  assert.equal(body.p_error_set.Studio_FB_Story_Upload_Restarts_v1, 1);
  assert.deepEqual(Object.keys(body.p_columns), ["updated_at"]);
  let writes = 0;
  assert.equal(await rearmStaleFbStoryUpload({}, row(), NOW, async (_e, _p, o) => { if (o) writes++; return []; }), false);
  assert.equal(writes, 0);
});

test("the publisher marks finish before calling it and waits for a restart", () => {
  const src = fs.readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("export async function studioPublishFacebookPageStory("), src.indexOf("/*__STUDIO_WORKER_END:studioPublishFacebookPageStory__*/"));
  assert.ok(fn.indexOf("`uploading|") < fn.indexOf("const mediaResponse ="));
  assert.ok(fn.indexOf("await fetch(start.upload_url") < fn.indexOf("`finishing|"));
  assert.ok(fn.indexOf("`finishing|") < fn.indexOf('upload_phase: "finish"'));
  assert.ok(fn.indexOf("upload_finish_mark_not_persisted") < fn.indexOf('upload_phase: "finish"'));
  assert.ok(fn.indexOf("fbStoryUploadAwaitingRestart(record)") < fn.indexOf('Publish_Status: "Failed"'));
  const shaped = (bag) => ({ fields: row(bag).error_messages });
  assert.equal(fbStoryUploadAwaitingRestart(shaped()), true);
  assert.equal(fbStoryUploadAwaitingRestart(shaped({ Studio_FB_Story_Upload_v1: mark("finishing", 25) })), false);
  assert.equal(fbStoryUploadAwaitingRestart(shaped({ Studio_FB_Story_Upload_Restarts_v1: 3 })), false);
  assert.deepEqual(overdueSkipReceiptFields({ note: "target=FB-STORY-GRAPH | skipped:story_upload_unfinished", nowMs: NOW }), {});
});

test("sweep scripts read saved notes as UTF-8", () => {
  for (const name of ["continue", "fbstory", "pulse", "reels-continue"]) {
    const s = fs.readFileSync(new URL(`../../repair/scripts/home-pastdue-auto-${name}-20261206.ps1`, import.meta.url), "utf8");
    assert.match(s, /\$txt=\[IO\.File\]::ReadAllText\(\$tmp\)/);
    assert.doesNotMatch(s, /\$txt=\[string\]\(Get-Content/);
    assert.doesNotMatch(s, /\$obj\|ConvertTo-Json -Compress -Depth [1-9]\)/);
    assert.ok(JSON.stringify({ command: s, confirm: true }).length < 7990, name);
  }
});

test("Issues counts round-trip per profile and expire", async () => {
  const profiles = [{ id: "rec00000000000001" }, { id: "rec00000000000002" }];
  const late = { id: "recOUT00000000001", profileId: profiles[0].id, platform: "Facebook", review_status: "Approved",
    output_status: "Approved for Publishing", publish_status: "Ready to Publish", scheduled_post_date: "2026-12-30T10:00:00Z" };
  const rows = makeHomeIssueRows([late], profiles, NOW);
  assert.equal(rows[0].approved_calendar_slots.Facebook.length, 1);
  assert.equal(rows[1].approved_calendar_slots.Facebook.length, 0);
  let saved; const bucket = { put: async (_k, v) => { saved = v; return {}; }, get: async () => saved && { json: async () => JSON.parse(saved) } };
  const ids = new Set(profiles.map((p) => p.id));
  await writeHomeIssueRows(bucket, [...ids].sort().join(","), rows, NOW);
  const issue = await readHomeIssueRows(bucket, ids, NOW + 60000);
  assert.equal(issue.observedAt, NOW);
  assert.equal(overlayHomeIssueRows([{ id: profiles[0].id, name: "Chicago", failed: 99 }], issue)[0].failed, rows[0].failed);
  const body = { snapshot_at: NOW - 3600000, records: profiles.map((p) => ({ ...p, name: p.id, ideas: 7, failed: 99 })) };
  const carried = await currentHomeIssueRows(bucket, body, NOW + 60000);
  assert.equal(carried.issues_at, NOW);
  assert.equal(carried.records[0].ideas, 7);
  assert.equal(carried.records[0].failed, rows[0].failed);
  assert.equal(await currentHomeIssueRows(bucket, { ...body, snapshot_at: NOW }, NOW + 60000), null);
  assert.equal(await readHomeIssueRows(bucket, ids, NOW + 21 * 60000), null);
  assert.equal(await readHomeIssueRows(bucket, new Set([profiles[0].id]), NOW), null);
});
