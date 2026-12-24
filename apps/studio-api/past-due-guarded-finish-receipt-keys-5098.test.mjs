import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CLOCK_ALIGN_RECEIPT_KEYS, DEAD_STORY_RECEIPT_KEYS, GUARDED_CREATE_RECEIPT_KEYS, foldReceiptKeys, receiptKeySelect,
  igStoryContainerIsDead, pastDueClockAlignPatch, pastDueGuardedCreateLane,
  studioAlignPastDueClocks, studioClearDeadInstagramStoryContainers, studioFinishPastDueGuardedCreates,
} from "./past-due-guarded-finish.mjs";
import { resetSupabaseCircuitForTests } from "./supabase-pipeline-reads.mjs";

// #5098: the minute scans read named receipt keys instead of the ~25 KB bag.
const NOW = Date.parse("2026-12-24T06:00:00Z"), DUE = "2026-12-24T05:00:00+00:00";
const NOISE = { Big_Receipt: "x".repeat(25000), Another: { nested: true } };
const project = (row, keys) => {
  const { error_messages: bag, ...rest } = row;
  return { ...rest, ...Object.fromEntries(keys.map((k) => [k, bag?.[k] ?? null])) };
};
const base = (patch) => ({
  airtable_record_id: "rec00000000000001", output_number: 1, platform: "Instagram", platform_output_type: "Instagram Story",
  studio_output_type: "", review_status: "Approved", output_status: "Approved for Publishing", publish_status: "Ready to Publish",
  do_not_publish: false, test_run_id: null, published_at: null, platform_post_url: null, publish_hold_reason: null, auto_publish_enabled: true,
  scheduled_post_date: DUE, studio_scheduled_at: DUE, publish_next_retry_at: null, publish_asset_url: null, studio_preview_url: null,
  tiktok_draft_status: null, tiktok_draft_type: null, image_output_selected: false, image_count: 1, youtube_stage: null, error_messages: {}, ...patch });
const VALUES = {
  Studio_Publish_Dispatch_Count: [0, 1, "0"], Publish_Asset_URL: ["https://media.chicagoshining.com/a.mp4", "https://media.chicagoshining.com/a.jpg", ""],
  Studio_Preview_URL: ["https://media.chicagoshining.com/b"], Selected_Clip_1_URL: ["https://media.chicagoshining.com/c.mp4"], Clip_1_URL: [""],
  Publish_Error_Stage: ["RESCUE_SKIP", "FBS3_RATE_LIMIT", ""], Publish_Error_Message: ["container_in_progress", ""],
  IG_Story_Error_Message: ["Status HTTP ERROR", "upload has failed", ""], IG_Story_Response_JSON: ["processing failed or expired", ""],
  TikTok_Draft_Status: ["Waiting for Schedule", "Ready for Delivery", "Draft Delivered"], YouTube_Stage: ["YT0", "YT1", "YT2"],
  IG_Story_Status: ["Failed", "Ready", "Publishing"],
};
const SHAPES = [["Instagram", "Instagram Story"], ["Instagram", "Instagram Reel"], ["TikTok", "TikTok Video"], ["TikTok", "TikTok Slideshow"],
  ["Facebook", "Facebook Story"], ["YouTube", "YouTube Short"]];
const ALL = [...new Set([...DEAD_STORY_RECEIPT_KEYS, ...CLOCK_ALIGN_RECEIPT_KEYS, ...GUARDED_CREATE_RECEIPT_KEYS])];
function fixtures(n) {
  let seed = 7; const rnd = (m) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % m; };
  return Array.from({ length: n }, () => {
    const [platform, platform_output_type] = SHAPES[rnd(SHAPES.length)], bag = { ...NOISE };
    for (const key of ALL) if (rnd(4) === 0) { const v = VALUES[key] || ["id-1", ""]; bag[key] = v[rnd(v.length)]; }
    return base({ platform, platform_output_type, error_messages: bag, studio_scheduled_at: rnd(2) ? DUE : null,
      publish_status: rnd(3) ? "Ready to Publish" : "Ready to Schedule", tiktok_draft_status: [null, "Waiting for Schedule", "Ready for Delivery"][rnd(3)],
      image_output_selected: rnd(2) === 1, publish_asset_url: [null, "https://media.chicagoshining.com/r.mp4", "https://media.chicagoshining.com/r.png"][rnd(3)] });
  });
}
const strip = (patch) => {
  if (!patch?.error_messages) return patch;
  const { Big_Receipt, Another, ...bag } = patch.error_messages;
  return { ...patch, error_messages: Object.fromEntries(Object.entries(bag).filter(([k]) => CLOCK_ALIGN_RECEIPT_KEYS.includes(k))) };
};

test("every decision is identical on the full bag and on the projected keys", () => {
  const lanes = new Set(); let dead = 0, aligned = 0;
  for (const row of fixtures(4000)) {
    const via = (keys) => foldReceiptKeys([project(row, keys)], keys)[0];
    const isDead = igStoryContainerIsDead(row), lane = pastDueGuardedCreateLane(row, NOW), patch = pastDueClockAlignPatch(row, NOW);
    assert.equal(igStoryContainerIsDead(via(DEAD_STORY_RECEIPT_KEYS)), isDead);
    assert.equal(pastDueGuardedCreateLane(via(GUARDED_CREATE_RECEIPT_KEYS), NOW), lane);
    assert.deepEqual(pastDueClockAlignPatch(via(CLOCK_ALIGN_RECEIPT_KEYS), NOW), strip(patch));
    lanes.add(lane); dead += isDead; aligned += Boolean(patch?.error_messages);
  }
  assert.deepEqual([...lanes].map(String).sort(), ["fb_story_create", "ig_reel_create", "ig_story_create", "null", "tiktok_ttd0", "tiktok_ttd1"]);
  assert.ok(dead > 20 && aligned > 20, "fixtures exercise the positive paths");
});

test("every receipt key the code touches is in its scan's list", () => {
  const src = readFileSync(new URL("./past-due-guarded-finish.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const body = (name) => { const s = src.search(new RegExp("^(export )?(async )?function " + name + "\\(", "m")); assert.ok(s >= 0, name); return src.slice(s, src.indexOf("\n}\n", s)); };
  const uses = { igStoryContainerIsDead: DEAD_STORY_RECEIPT_KEYS, clearDeadInstagramStoryContainer: DEAD_STORY_RECEIPT_KEYS,
    pastDueClockAlignPatch: CLOCK_ALIGN_RECEIPT_KEYS, approvedDue: GUARDED_CREATE_RECEIPT_KEYS, cdnOf: GUARDED_CREATE_RECEIPT_KEYS,
    pastDueGuardedCreateLane: GUARDED_CREATE_RECEIPT_KEYS, preparePastDueInstagramReelCreate: GUARDED_CREATE_RECEIPT_KEYS,
    preparePastDueInstagramStoryCreate: GUARDED_CREATE_RECEIPT_KEYS };
  for (const [name, keys] of Object.entries(uses)) {
    const used = [...body(name).matchAll(/(?:\b(?:bag|nextBag)|bagOf\(row\))\.([A-Za-z0-9_]+)/g)].map((m) => m[1]);
    assert.ok(used.length, name);
    assert.deepEqual(used.filter((k) => !keys.includes(k)), [], name);
  }
  assert.doesNotMatch(src, /error_messages:studio_home_overview_error_messages|select=\*/);
});

test("a response missing a selected key fails instead of reading it as absent", () => {
  assert.throws(() => foldReceiptKeys([{ airtable_record_id: "x" }], ["Platform_Post_ID"]), /projection_incomplete/);
  assert.equal(foldReceiptKeys(null, []), null);
});

test("the minute scans transfer keys only and write the same minimal delta", async () => {
  const original = globalThis.fetch, writes = [], selects = []; let bytes = 0;
  const env = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "synthetic-test", STUDIO_OVERDUE_SHARED_FENCE: "false" };
  const row = base({ publish_status: "Publishing", error_messages: { ...NOISE, IG_Story_Container_ID: "1", IG_Story_Error_Message: "upload has failed", IG_Story_Last_Attempt_At: DUE } });
  try {
    resetSupabaseCircuitForTests();
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(String(url));
      if (u.pathname.endsWith("/rpc/studio_past_due_arm_write")) { writes.push(JSON.parse(init.body)); return new Response("null", { status: 200 }); }
      const select = u.searchParams.get("select"); selects.push(select);
      const keys = [...select.matchAll(/([A-Za-z0-9_]+):error_messages->\1(?=,|$)/g)].map((m) => m[1]);
      const text = JSON.stringify(u.searchParams.get("limit") === "24" ? [project(row, keys)] : []); bytes += text.length;
      return new Response(text, { status: 200, headers: { "content-type": "application/json" } });
    };
    assert.equal((await studioClearDeadInstagramStoryContainers(env, { nowMs: NOW })).cleared.length, 1);
    assert.deepEqual(writes[0].p_error_remove.sort(), ["IG_Story_Container_ID", "IG_Story_Last_Attempt_At"]);
    assert.deepEqual(Object.keys(writes[0].p_error_set).sort(), ["IG_Story_Error_Message", "IG_Story_Response_JSON", "IG_Story_Status", "Publish_Attempt_Count", "Studio_Publish_Dispatch_Note"]);
    assert.ok(bytes < 2000, "no bag transferred");
    await studioAlignPastDueClocks(env, { nowMs: NOW });
    await studioFinishPastDueGuardedCreates(env, { nowMs: NOW, pulses: {} });
    assert.equal(selects.length, 7);
    assert.ok(selects[1].endsWith(receiptKeySelect(CLOCK_ALIGN_RECEIPT_KEYS)));
    assert.equal(selects.filter((s) => s.endsWith(receiptKeySelect(GUARDED_CREATE_RECEIPT_KEYS))).length, 3);
    for (const s of selects) assert.ok(!s.split(",").some((f) => /^error_messages/.test(f)), "never the whole bag");
  } finally { globalThis.fetch = original; resetSupabaseCircuitForTests(); }
});
