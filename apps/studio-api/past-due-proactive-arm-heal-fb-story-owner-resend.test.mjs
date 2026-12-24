import test from "node:test";
import assert from "node:assert/strict";
import {
  FB_STORY_OWNER_RESEND_RECEIPT as RECEIPT, FB_STORY_OWNER_RESEND_STATE, FB_STORY_OWNER_RESEND_MAX, FB_STORY_PROVEN_UNSENT,
  fbStoryOwnerResendCandidate, fbStoryOwnerResendPatch, releaseFbStoryOwnerResend, selectFbStoryOwnerResend,
} from "./fb-story-owner-resend.mjs";
import { FB_STORY_OWNER_RESEND_IDS } from "./fb-story-owner-resend-cohort.mjs";
import { pastDueProactiveArmPatch, pastDueFbStoryCountedNoMediaCandidate, studioHealPastDueProactiveArm, PAST_DUE_ARM_BAG_KEYS } from "./past-due-proactive-arm-heal.mjs";
import { pastDueGuardedCreateLane } from "./past-due-guarded-finish.mjs";

const NOW = Date.parse("2026-12-24T18:00:00Z");
const IDS = [...FB_STORY_OWNER_RESEND_IDS];
const HOUR = 3600000;
const story = (i = 0, extra = {}, bag = {}) => ({
  airtable_record_id: IDS[i], output_number: 5000 + i, content_profile_id: "p" + (i % 4),
  platform: "Facebook", platform_output_type: "Facebook Story", review_status: "Approved",
  output_status: "Approved for Publishing", publish_status: "Failed", do_not_publish: false,
  test_run_id: null, published_at: null, platform_post_url: null, publish_hold_reason: null,
  scheduled_post_date: "2026-12-20T11:40:00Z", studio_scheduled_at: "2026-12-20T11:40:00Z",
  auto_publish_enabled: false, publish_next_retry_at: null,
  publish_asset_url: "https://media.chicagoshining.com/studio/a.mp4", studio_preview_url: null, ...extra,
  error_messages: { Studio_Publish_Dispatch_Count: 1, Studio_Publish_Dispatch_At: "2026-10-22T19:42:32Z",
    Studio_Publish_Dispatch_Note: "FB-STORY-GRAPH", Publish_Error_Stage: "FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING", ...bag },
});
function bucket(initial) {
  let value = initial ? JSON.stringify(initial) : null, etag = 1;
  return { puts: 0,
    async get(key) { assert.equal(key, FB_STORY_OWNER_RESEND_STATE); if (value === null) return null; const v = value; return { etag: String(etag), json: async () => JSON.parse(v) }; },
    async put(_key, body, { onlyIf }) {
      if (onlyIf.etagMatches ? onlyIf.etagMatches !== String(etag) : value !== null) return null;
      this.puts += 1; value = body; etag += 1; return { etag };
    }, state: () => JSON.parse(value) };
}

test("cohort is the frozen 464 exact records", () => {
  assert.equal(IDS.length, 464);
  assert.ok(IDS.every((id) => /^rec[A-Za-z0-9]{14}$/.test(id)));
  assert.ok(PAST_DUE_ARM_BAG_KEYS.includes(RECEIPT));
});

test("only an eligible frozen Story is a candidate", () => {
  assert.equal(fbStoryOwnerResendCandidate(story(), NOW), true);
  const no = [
    { airtable_record_id: "recAAAAAAAAAAAAAA" }, { publish_hold_reason: "hold" }, { do_not_publish: true },
    { published_at: "2026-12-01T00:00:00Z" }, { platform_post_url: "https://facebook.com/x" },
    { review_status: "Changes Requested" }, { output_status: "Cancelled" }, { publish_status: "Publishing" },
    { scheduled_post_date: "2026-12-25T00:00:00Z" }, { publish_next_retry_at: "2026-12-25T00:00:00Z" },
    { platform_output_type: "Facebook Reel" }, { publish_asset_url: "https://media.chicagoshining.com/a.jpg" },
  ];
  for (const extra of no) assert.equal(fbStoryOwnerResendCandidate(story(0, extra), NOW), false, JSON.stringify(extra));
  for (const bag of [{ Platform_Media_ID: "123456" }, { Platform_Post_ID: "123456" }, { [RECEIPT]: { at: "x" } },
    { Studio_Publish_Dispatch_Count: 8 }, { Studio_Publish_Dispatch_Count: 0 }, { Studio_Publish_Dispatch_At: "2026-12-24T10:00:00Z" },
    { Publish_Error_Stage: "FACEBOOK_STORY_RATE_LIMIT_368" }, { Publish_Locked_By: "x" }])
    assert.equal(fbStoryOwnerResendCandidate(story(0, {}, bag), NOW), false, JSON.stringify(bag));
});

test("a released Story enters the existing first-send lane once and never again", () => {
  const before = story();
  assert.equal(pastDueGuardedCreateLane(before, NOW), null);
  const { body } = fbStoryOwnerResendPatch(before, NOW);
  const after = { ...before, ...body };
  assert.equal(pastDueGuardedCreateLane(after, NOW), "fb_story_create");
  assert.equal(pastDueFbStoryCountedNoMediaCandidate(after, NOW), false);
  assert.equal(pastDueProactiveArmPatch(after, NOW), null);
  assert.equal(after.error_messages[RECEIPT].prior_dispatch_count, 1);
  assert.equal(after.error_messages[RECEIPT].prior_dispatch_at, "2026-10-22T19:42:32Z");
  for (const key of ["scheduled_post_date", "studio_scheduled_at", "published_at", "publish_hold_reason"]) assert.equal(key in body, false);
  // Any later counted or identified attempt stays fenced.
  const sent = { ...after, error_messages: { ...after.error_messages, Platform_Media_ID: "2262059831010681" } };
  assert.equal(pastDueGuardedCreateLane(sent, NOW), null);
  const counted = { ...after, publish_status: "Failed", error_messages: { ...after.error_messages, Studio_Publish_Dispatch_Count: 1, Studio_Publish_Dispatch_At: "2026-12-24T18:01:00Z" } };
  assert.equal(fbStoryOwnerResendCandidate(counted, NOW), false);
  assert.equal(pastDueGuardedCreateLane(counted, NOW), null);
});

test("each Page gets at most one backlog Story per three hours", async () => {
  assert.equal(FB_STORY_OWNER_RESEND_MAX, 465);
  const b = bucket(), written = [];
  let open = Array.from({ length: 80 }, (_, i) => story(i));
  for (let minute = 0; minute < 60 * 24; minute += 10) {
    const out = await releaseFbStoryOwnerResend({ STUDIO_MEDIA: b }, open, { nowMs: NOW + minute * 60000, write: async (row) => { written.push({ ...row, minute }); } });
    if (out) open = open.filter((row) => row.airtable_record_id !== out.id);
  }
  assert.equal(written.length, 32);
  assert.equal(new Set(written.map((row) => row.airtable_record_id)).size, 32);
  for (const page of ["p0", "p1", "p2", "p3"]) {
    const at = written.filter((row) => row.content_profile_id === page).map((row) => row.minute);
    assert.equal(at.length, 8);
    assert.ok(at.every((m, i) => !i || m - at[i - 1] >= 180));
  }
});

test("on-time Stories go first; gaps, rate limits and unconfirmed sends pause a Page", () => {
  const wide = {};
  const old = story(0), fresh = story(4, { scheduled_post_date: "2026-12-24T17:30:00Z" });
  assert.equal(selectFbStoryOwnerResend([old, fresh], [], NOW, wide), fresh);
  const gone = (hours) => [{ id: IDS[8], profile: "p0", at: NOW - hours * HOUR }];
  assert.equal(selectFbStoryOwnerResend([old], gone(2), NOW, wide), null);
  assert.equal(selectFbStoryOwnerResend([old], gone(3), NOW, wide), old);
  assert.equal(selectFbStoryOwnerResend([fresh], gone(1), NOW, wide), fresh);
  assert.equal(selectFbStoryOwnerResend([old, story(8, { publish_status: "Ready to Publish" },
    { Studio_Publish_Dispatch_Count: 0, [RECEIPT]: { at: "x" } })], gone(5), NOW, wide), null);
  const limited = story(12, { publish_next_retry_at: "2026-12-24T20:00:00Z" }, { Publish_Error_Stage: "FACEBOOK_STORY_RATE_LIMIT_368" });
  assert.equal(selectFbStoryOwnerResend([old, limited], [], NOW, wide), null);
});

test("fails closed on kill switch, lost claim, bad state or missing storage", async () => {
  let writes = 0; const write = async () => { writes += 1; };
  const rows = [story()];
  assert.equal(await releaseFbStoryOwnerResend({ STUDIO_MEDIA: bucket(), STUDIO_FB_STORY_OWNER_RESEND: "false" }, rows, { nowMs: NOW, write }), null);
  assert.equal(await releaseFbStoryOwnerResend({}, rows, { nowMs: NOW, write }), null);
  const lost = bucket(); lost.put = async () => null;
  assert.equal(await releaseFbStoryOwnerResend({ STUDIO_MEDIA: lost }, rows, { nowMs: NOW, write }), null);
  await assert.rejects(releaseFbStoryOwnerResend({ STUDIO_MEDIA: bucket({ schema: 2 }) }, rows, { nowMs: NOW, write }));
  const idle = bucket(); idle.get = async () => { throw new Error("no read expected when idle"); };
  assert.equal(await releaseFbStoryOwnerResend({ STUDIO_MEDIA: idle }, [story(0, { platform: "TikTok" })], { nowMs: NOW, write }), null);
  assert.equal(writes, 0);
});

test("the arm pass releases one Story, parks the other and adds no database read", async () => {
  const project = (row) => { const { error_messages: bag, ...rest } = row;
    PAST_DUE_ARM_BAG_KEYS.forEach((key, i) => { rest["b" + i] = bag[key] ?? null; }); return rest; };
  // A counted Story outside the cohort keeps the no-replay fence.
  const outside = story(1, { airtable_record_id: "recAAAAAAAAAAAAAA", publish_status: "Ready to Publish", content_profile_id: "p1" }, { Publish_Error_Stage: "" });
  const calls = [], original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
    return String(url).includes("/platform_outputs?")
      ? new Response(JSON.stringify([project(story()), project(outside)]), { status: 200, headers: { "content-type": "application/json" } })
      : new Response(null, { status: 204 });
  };
  try {
    const b = bucket();
    const result = await studioHealPastDueProactiveArm({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", STUDIO_MEDIA: { ...b, get: async (k) => k === FB_STORY_OWNER_RESEND_STATE ? b.get(k) : null, put: (k, v, o) => k === FB_STORY_OWNER_RESEND_STATE ? b.put(k, v, o) : null } }, { nowMs: NOW, deltaCache: null });
    assert.deepEqual(result.healed.map((h) => h.key), ["FB_STORY_OWNER_RESEND", "PAST_DUE_FB_STORY_COUNTED_NO_MEDIA"]);
    assert.equal(calls.filter((c) => c.url.includes("/platform_outputs?")).length, 1);
    const write = calls.find((c) => c.body?.p_record_id === IDS[0]).body;
    assert.equal(write.p_columns.publish_status, "Ready to Publish");
    assert.equal(write.p_error_set.Studio_Publish_Dispatch_Count, 0);
    assert.deepEqual(write.p_error_remove, ["Studio_Publish_Dispatch_At"]);
    assert.equal(write.p_error_set[RECEIPT].prior_dispatch_count, 1);
  } finally { globalThis.fetch = original; }
});

test("the proven-unsent Story is released once more, and only for its exact stamp", () => {
  const row = (at, extra = {}) => story(0, { airtable_record_id: FB_STORY_PROVEN_UNSENT.id }, {
    Studio_Publish_Dispatch_At: at, [RECEIPT]: { at: "2026-12-24T14:07:52.576Z" }, ...extra });
  const proven = row(FB_STORY_PROVEN_UNSENT.dispatch_at);
  assert.ok(FB_STORY_OWNER_RESEND_IDS.has(FB_STORY_PROVEN_UNSENT.id));
  assert.equal(fbStoryOwnerResendCandidate(proven, NOW), true);
  assert.equal(fbStoryOwnerResendCandidate(row("2026-12-24T15:00:00.000Z"), NOW), false);
  assert.equal(fbStoryOwnerResendCandidate(row(FB_STORY_PROVEN_UNSENT.dispatch_at, { Platform_Media_ID: "123456" }), NOW), false);
  assert.equal(fbStoryOwnerResendCandidate({ ...proven, airtable_record_id: IDS.find((id) => id !== FB_STORY_PROVEN_UNSENT.id) }, NOW), false);
  const after = { ...proven, ...fbStoryOwnerResendPatch(proven, NOW).body };
  assert.equal(after.error_messages[RECEIPT].proven_unsent_release.at, "2026-12-24T14:07:52.576Z");
  assert.equal(fbStoryOwnerResendCandidate(after, NOW), false);
});

test("a proven-unsent Story does not pause its own Page; an unconfirmed one does", () => {
  const unsent = story(0, { airtable_record_id: FB_STORY_PROVEN_UNSENT.id }, {
    Studio_Publish_Dispatch_At: FB_STORY_PROVEN_UNSENT.dispatch_at, [RECEIPT]: { at: "x" } });
  const released = [{ id: unsent.airtable_record_id, profile: "p0", at: NOW - 4 * HOUR }];
  assert.equal(selectFbStoryOwnerResend([unsent], released, NOW), unsent);
  const other = story(IDS[4] === unsent.airtable_record_id ? 8 : 4);
  const unconfirmed = { ...unsent, error_messages: { ...unsent.error_messages, Studio_Publish_Dispatch_At: "2026-12-24T15:00:00Z" } };
  assert.equal(selectFbStoryOwnerResend([unconfirmed, other], released, NOW), null);
});
