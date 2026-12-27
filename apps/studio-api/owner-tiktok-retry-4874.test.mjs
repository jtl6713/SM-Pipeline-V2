import test from "node:test";
import assert from "node:assert/strict";
import { applyOwnerTikTokRetry, tiktokRetryBlock, tiktokRetryPatch, TIKTOK_RETRY_EXPIRES, TIKTOK_RETRY_PLAN,
  TIKTOK_RETRY_RECEIPT } from "./owner-tiktok-retry-4874.mjs";
import { existingScheduledTikTokGate } from "./scheduled-tiktok-inventory.mjs";

const NOW = Date.parse("2026-12-27T05:00:00Z");
const PROFILE = "recAAAAAAAAAAAAAA";
const DUE = "2026-12-23T11:31:00+00:00";
const row = (id, extra = {}, bag = {}) => ({
  airtable_record_id: id, output_number: TIKTOK_RETRY_PLAN[id].number, platform: "TikTok", platform_output_type: "TikTok Video",
  output_status: "Approved for Publishing", review_status: "Approved", publish_status: "Failed", tiktok_draft_status: "Retry Pending",
  publish_method: "Automated", auto_publish_enabled: true, do_not_publish: false, test_run_id: null, publish_hold_reason: null,
  published_at: null, platform_post_url: null, updated_at: "2026-12-23T11:32:02.99+00:00", scheduled_post_date: DUE,
  publish_retry_eligible: true, publish_next_retry_at: "2026-12-23T15:35:02+00:00",
  error_messages: { Publish_Error_Stage: "TTD_CAPACITY", Publish_Attempt_Count: TIKTOK_RETRY_PLAN[id].tries,
    Last_Publish_Attempt_At: TIKTOK_RETRY_PLAN[id].last, Kept: "yes",
    TikTok_Draft_Response_JSON: '{"ok":false,"error":"[spam_risk_too_many_pending_share]"}', ...bag }, ...extra });
const ids = Object.keys(TIKTOK_RETRY_PLAN);
const ID = "recli2x2gt3QBkbB3";
const gate = (value, at) => existingScheduledTikTokGate({ profileId: PROFILE, row: value, record: { id: value.airtable_record_id,
  fields: { Content_Profile: [PROFILE], Platform: "TikTok", Platform_Output_Type: "TikTok Video", Scheduled_Post_Date: DUE } } }, at);

function harness(rows, { claims = [], race = false } = {}) {
  const writes = [];
  const calls = [];
  const rest = async (_env, path, options) => {
    calls.push({ path, method: options?.method || "GET" });
    if (path.startsWith("tiktok_handoff_claims")) return claims;
    if (options?.method === "PATCH") {
      if (race) return [];
      const target = rows.find((value) => path.includes(`eq.${value.airtable_record_id}&`));
      assert.ok(path.includes(encodeURIComponent(target.updated_at)));
      Object.assign(target, options.body); writes.push(options.body);
      return [{ airtable_record_id: target.airtable_record_id }];
    }
    if (path.includes("airtable_record_id=in.")) {
      assert.match(path, /&select=airtable_record_id&limit=3$/);
      return rows.filter((value) => !value.error_messages[TIKTOK_RETRY_RECEIPT])
        .map(({ airtable_record_id }) => ({ airtable_record_id }));
    }
    return rows.filter((value) => path.includes(`eq.${value.airtable_record_id}&`));
  };
  const env = { STUDIO_MEDIA: {}, STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test" };
  const run = (extraEnv = {}, nowMs = NOW) => applyOwnerTikTokRetry({ ...env, ...extraEnv },
    { nowMs, rest, lock: (_bucket, _id, work) => work() });
  return { writes, calls, run };
}

test("rearms the three once, at three different times, and keeps saved history", async () => {
  const rows = ids.map((id) => row(id));
  const h = harness(rows);
  assert.deepEqual((await h.run()).map((value) => value.outcome), ["rearmed", "rearmed", "rearmed"]);
  assert.equal(new Set(rows.map((value) => value.publish_next_retry_at)).size, 3);
  assert.ok(rows.every((value) => value.error_messages.Kept === "yes" && value.scheduled_post_date === DUE));
  assert.equal(h.calls.length, 10);
  assert.deepEqual(await h.run(), []);
  assert.equal(h.calls.length, 11); // idle pass is only the ID-only selector
  assert.equal(h.writes.length, 3);
});

test("the ordinary TikTok scheduler skips the spent row, then accepts it at the new time only", () => {
  const before = row(ID);
  assert.equal(gate(before, NOW).ok, false);
  const after = { ...before, ...tiktokRetryPatch(before, NOW) };
  assert.equal(gate(after, NOW).reason, "provider_retry_backoff");
  assert.equal(gate(after, Date.parse(TIKTOK_RETRY_PLAN[ID].at) + 1000).kind, "capacity");
});

test("a late release retries now, never in the past", () => {
  const late = Date.parse("2026-12-28T12:00:00Z");
  assert.equal(tiktokRetryPatch(row(ID), late).publish_next_retry_at, new Date(late).toISOString());
});

test("anything sent, held, unapproved or changed since review is left alone", () => {
  for (const value of [
    row(ID, { published_at: DUE }), row(ID, { platform_post_url: "https://x" }), row(ID, { publish_hold_reason: "x" }),
    row(ID, { do_not_publish: true }), row(ID, { auto_publish_enabled: false }), row(ID, { output_number: 1 }),
    row(ID, { tiktok_draft_status: "Processing" }), row(ID, {}, { TikTok_Draft_Publish_ID: "p" }),
    row(ID, {}, { Publish_Locked_By: "x" }), row(ID, {}, { Publish_Attempt_Count: 4 }),
    row(ID, {}, { Last_Publish_Attempt_At: "2026-12-26T00:00:00Z" }), row(ID, {}, { TikTok_Draft_Response_JSON: "timeout" }),
    row(ID, {}, { Publish_Error_Stage: "TTD1" }), undefined,
  ]) assert.notEqual(tiktokRetryBlock(value), null);
  assert.equal(tiktokRetryBlock(row(ID)), null);
});

test("an earlier handoff or a concurrent change stops the write", async () => {
  const claimed = harness([row(ID)], { claims: [{ output_record_id: ID }] });
  assert.equal((await claimed.run())[0].outcome, "sent_or_in_progress");
  assert.equal(claimed.writes.length, 0);
  assert.equal((await harness([row(ID)], { race: true }).run())[0].outcome, "changed_during_write");
});

test("kill switch and expiry do nothing", async () => {
  const h = harness([row(ID)]);
  assert.deepEqual(await h.run({ STUDIO_OWNER_TIKTOK_RETRY: "false" }), []);
  assert.deepEqual(await h.run({}, TIKTOK_RETRY_EXPIRES), []);
  assert.equal(h.writes.length, 0);
});

test("idle selector is one ID-only exact-key read; disabled and expired cost nothing", async () => {
  const h = harness([]);
  assert.deepEqual(await h.run(), []);
  assert.equal(h.calls.length, 1);
  assert.match(h.calls[0].path, /airtable_record_id=in\.\(/);
  assert.match(h.calls[0].path, /&select=airtable_record_id&limit=3$/);
  assert.deepEqual(await h.run({ STUDIO_OWNER_TIKTOK_RETRY: "false" }), []);
  assert.deepEqual(await h.run({}, TIKTOK_RETRY_EXPIRES), []);
  assert.equal(h.calls.length, 1);
});
