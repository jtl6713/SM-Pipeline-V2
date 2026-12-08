import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PREDUE_HYGIENE_LIMIT,
  PREDUE_HYGIENE_RECEIPT,
  classifyPreDueHygieneRow,
  predueRecoverableCaption,
  predueRecoverableMediaUrl,
  preDueHygieneRepairable,
  buildPreDueHygienePatch,
  runPreDueStampHygiene,
  preDueHygieneCommittedIds,
} from "./predue-hygiene.mjs";

const NOW = Date.parse("2026-12-06T20:00:00.000Z");
const DUE = new Date(NOW + 60 * 60 * 1000).toISOString();
const OUTPUT = "recHygieneLive001"; // rec + 14
const ROW_UUID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const PROFILE = "recProfile0000001";

function row(overrides = {}) {
  return {
    id: ROW_UUID,
    airtable_record_id: OUTPUT,
    output_number: 9201,
    content_profile_id: PROFILE,
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    do_not_publish: false,
    auto_publish_enabled: true,
    publish_method: "Automated",
    publish_status: "Failed",
    scheduled_post_date: DUE,
    published_at: null,
    platform_post_url: null,
    publish_hold_reason: null,
    test_run_id: null,
    updated_at: "2026-12-06T19:00:00.000Z",
    platform_post_id: "1419429243115702",
    youtube_video_id: "",
    error_messages: {
      SM_Factory_Supabase_Approval_Receipt: {
        request_id: "factory-1",
        approval_actor_record_id: "recActor000000001",
        scheduled_for: DUE,
      },
      Platform_Post_ID: "1419429243115702",
      Publish_Error_Stage: "graph_failed",
    },
    ...overrides,
  };
}

function entry(overrides = {}) {
  const r = row(overrides);
  return {
    profileId: PROFILE,
    profileTimeZone: "America/Chicago",
    row: r,
    record: { fields: { SM_Factory_Supabase_Approval_Receipt: r.error_messages.SM_Factory_Supabase_Approval_Receipt } },
  };
}

test("bag recovery helpers", () => {
  assert.equal(predueRecoverableMediaUrl({}, { Final_File_URL: "https://cdn.example/a.mp4" }),
    "https://cdn.example/a.mp4");
  assert.equal(predueRecoverableMediaUrl({ studio_preview_url: "https://media.chicagoshining.com/p.mp4" }, {}),
    "https://media.chicagoshining.com/p.mp4");
  assert.equal(predueRecoverableCaption({}, { Approved_Caption: "hello city" }), "hello city");
  assert.equal(predueRecoverableCaption({ output_caption: "x" }, { Caption: "y" }), "x");
});

test("classify live-Failed and YT Publishing+video", () => {
  const live = classifyPreDueHygieneRow(row(), NOW);
  assert.equal(live.kind, "live_failed_stamp");

  const yt = classifyPreDueHygieneRow(row({
    platform: "YouTube",
    platform_output_type: "YouTube Short",
    publish_status: "Publishing",
    platform_post_id: "",
    youtube_video_id: "EwRNnNZO0Xc",
    error_messages: {
      SM_Factory_Supabase_Approval_Receipt: row().error_messages.SM_Factory_Supabase_Approval_Receipt,
      YouTube_Video_ID: "EwRNnNZO0Xc",
    },
  }), NOW);
  assert.equal(yt.kind, "yt_video_stuck_publishing");

  assert.equal(classifyPreDueHygieneRow(row({
    publish_status: "Failed", platform_post_id: "", error_messages: {},
  }), NOW), null);
});

test("hygiene patch stamps Published without provider calls", () => {
  const item = classifyPreDueHygieneRow(row(), NOW);
  const gate = preDueHygieneRepairable(entry(), item, NOW);
  assert.equal(gate.ok, true);
  const built = buildPreDueHygienePatch(entry(), item, NOW);
  assert.equal(built.body.publish_status, "Published");
  assert.equal(built.body.error_messages.Publish_Error_Stage, "");
  assert.equal(built.body.error_messages[PREDUE_HYGIENE_RECEIPT].kind, "live_failed_stamp");
  assert.equal(PREDUE_HYGIENE_LIMIT, 4);
});

test("runPreDueStampHygiene caps and never claims provider", async () => {
  let patches = 0;
  const out = await runPreDueStampHygiene({ STUDIO_MEDIA: { get: async () => null, put: async () => true } }, {
    now: () => NOW,
    healthy: () => true,
    sourceOk: () => true,
    loadDeskSent: async () => ({ fingerprints: {} }),
    ticketBlocked: async () => ({ ok: true }),
    lock: async (_id, fn) => fn(),
    inventory: [row()],
    read: async () => entry(),
    rest: async (_q, options) => {
      if (options?.method === "PATCH") {
        patches += 1;
        return [{ ...row(), publish_status: "Published" }];
      }
      return [];
    },
  });
  assert.equal(out.status, "repaired");
  assert.equal(out.provider_calls, 0);
  assert.equal(patches, 1);
  assert.deepEqual(preDueHygieneCommittedIds(out), [OUTPUT]);
});

test("worker lease wires hygiene beside weed", () => {
  const w = readFileSync(new URL("worker.js", import.meta.url), "utf8");
  const block = w.split("// #3159 preventive readiness inventory")[1].split("const qualityLanes")[0];
  assert.match(block, /runPreDueStampHygiene/);
  assert.match(block, /runPreDueWeedRepair/);
  const hygieneAt = block.indexOf("runPreDueStampHygiene");
  const clockAt = block.indexOf("runPreDueClockRebook");
  assert.ok(hygieneAt > 0 && clockAt > hygieneAt);
  const release = w.match(/version: "0\.10\.(\d+)-[^"]+"/);
  assert.ok(release && Number(release[1]) >= 1157, "Worker must retain or exceed the #4038 release baseline");
});
