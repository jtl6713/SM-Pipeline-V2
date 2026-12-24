import test from "node:test";
import assert from "node:assert/strict";
import { GUARDED_CREATE_RECEIPT_KEYS, STORY_VIDEO_STAGE_RECEIPT as RECEIPT, pastDueGuardedCreateLane,
  pastDueStoryVideoStageCandidate, studioFinishPastDueGuardedCreates } from "./past-due-guarded-finish.mjs";

const NOW = Date.parse("2026-12-24T18:00:00Z");
const STILL = "https://media.chicagoshining.com/studio/previews/item4/a-9x16.jpg";
const row = (patch = {}, bag = {}) => ({ airtable_record_id: "rec3HXrgfOpkDjZqH", output_number: 9639, platform: "Instagram",
  platform_output_type: "Instagram Story", studio_output_type: "Story", review_status: "Approved", output_status: "Approved for Publishing",
  publish_status: "Ready to Publish", do_not_publish: false, test_run_id: null, published_at: null, platform_post_url: null,
  publish_hold_reason: null, auto_publish_enabled: true, scheduled_post_date: "2026-12-22T00:43:53Z", publish_next_retry_at: null,
  publish_asset_url: STILL, studio_preview_url: null, final_file_url: "https://drive.google.com/file/d/1abc/view", render_total_frames: 300,
  ...patch, error_messages: { Selected_Clip_1_URL: STILL, Publish_Error_Stage: "ASSET_DURATION", ...bag } });

test("only a short finished Story with a photo attached asks for its video", () => {
  assert.equal(pastDueStoryVideoStageCandidate(row(), NOW), true);
  assert.equal(pastDueGuardedCreateLane(row(), NOW), null);
  for (const patch of [{ render_total_frames: 1836 }, { render_total_frames: null }, { final_file_url: null }, { publish_hold_reason: "x" },
    { publish_asset_url: "https://media.chicagoshining.com/publish/a.mp4" }, { platform_output_type: "Instagram Carousel" },
    { auto_publish_enabled: false }, { scheduled_post_date: "2026-12-30T00:00:00Z" }, { platform: "Facebook" }])
    assert.equal(pastDueStoryVideoStageCandidate(row(patch), NOW), false, JSON.stringify(patch));
  for (const bag of [{ IG_Story_Container_ID: "1" }, { IG_Story_Post_ID: "1" }, { [RECEIPT]: { at: "2026-12-24T17:45:00Z" } }])
    assert.equal(pastDueStoryVideoStageCandidate(row({}, bag), NOW), false, JSON.stringify(bag));
  assert.equal(pastDueStoryVideoStageCandidate(row({}, { [RECEIPT]: { at: "2026-12-24T17:00:00Z" } }), NOW), true);
  // Once the copy lands, the ordinary lane takes it.
  assert.equal(pastDueGuardedCreateLane(row({ publish_asset_url: "https://media.chicagoshining.com/publish/a.mp4" }), NOW), "ig_story_create");
});

test("staging writes its receipt first, copies one file and never creates a Story", async () => {
  const project = (r) => { const { error_messages: bag, ...rest } = r; return { ...rest, ...Object.fromEntries(GUARDED_CREATE_RECEIPT_KEYS.map((k) => [k, bag[k] ?? null])) }; };
  const order = [], original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("studio_past_due_arm_write")) { order.push(Object.keys(JSON.parse(init.body).p_error_set)[0]); return new Response(null, { status: 204 }); }
    const exact = u.searchParams.get("airtable_record_id")?.startsWith("eq.");
    const rows = exact ? [row()] : u.searchParams.get("platform") === "in.(Instagram,TikTok)" ? [project(row()), project(row({ airtable_record_id: "reccouoKE4lkxSMVK" }))] : [];
    return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const result = await studioFinishPastDueGuardedCreates({ STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "k", STUDIO_OVERDUE_SHARED_FENCE: "false" }, { nowMs: NOW, pulses: {
      ig_story_stage: async () => { order.push("copy"); return { ok: true }; }, ig_story_create: async () => { order.push("SEND"); return { ok: true }; } } });
    assert.deepEqual(order, [RECEIPT, "copy"]);
    assert.deepEqual(result.pulsed.map((p) => [p.lane, p.ok]), [["ig_story_stage", true]]);
  } finally { globalThis.fetch = original; }
});
