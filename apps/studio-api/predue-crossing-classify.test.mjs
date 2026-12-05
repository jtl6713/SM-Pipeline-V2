import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  classifyDeadlineCrossing,
  crossingDeskFingerprint,
  runPreDueCrossingClassify,
} from "./predue-crossing-classify.mjs";

const base = {
  id: "recCrossing000001",
  output: 42,
  profile: "recProfile0000001",
  platform: "Instagram",
  due: "2026-12-05T20:00:00.000Z",
  held: false,
  clock_matches: true,
  attempt_count: 0,
};

test("crossing classifier maps hold / clock / attempts / default tip", () => {
  assert.equal(classifyDeadlineCrossing({ ...base, held: true }).class, "existing_hold");
  assert.equal(classifyDeadlineCrossing({ ...base, clock_matches: false }).class, "schedule_clock_mismatch");
  assert.equal(classifyDeadlineCrossing({ ...base, attempt_count: 2 }).class, "provider_attempt_unresolved");
  assert.equal(classifyDeadlineCrossing({
    ...base,
    platform: "TikTok",
    tiktok_draft_status: "emailed",
  }).class, "tiktok_handoff");
  assert.equal(classifyDeadlineCrossing(base).class, "calendar_tip_without_live_send");
  assert.match(crossingDeskFingerprint(base, classifyDeadlineCrossing(base)), /^predue_crossing:recCrossing000001:/);
});

test("runPreDueCrossingClassify desks each crossing once and aggregates classes", async () => {
  const tickets = [];
  const out = await runPreDueCrossingClassify({}, {
    status: "unresolved_deadline_crossings_only",
    items: [
      base,
      { ...base, id: "recCrossing000002", held: true },
      base, // duplicate fingerprint path skipped after first
    ],
  }, {
    now: () => Date.parse("2026-12-05T20:05:00.000Z"),
    ticket: async (item, classified) => {
      tickets.push({ id: item.id, class: classified.class });
      return { ok: true, fingerprint: crossingDeskFingerprint(item, classified) };
    },
  });
  assert.equal(out.status, "classified");
  assert.equal(out.observed_unresolved_crossings, 3);
  assert.equal(tickets.length, 2);
  assert.equal(out.classes.calendar_tip_without_live_send, 2);
  assert.equal(out.classes.existing_hold, 1);
});

test("worker predue lease classifies crossings without provider owners", () => {
  const w = readFileSync(new URL("worker.js", import.meta.url), "utf8");
  const block = w.split("// #3159 preventive readiness inventory")[1].split("const qualityLanes")[0];
  assert.match(block, /runPreDueCrossingClassify/);
  assert.doesNotMatch(block, /studioDispatchApprovedPublish|runStagedFreshVideoPublish|runOutageMaeRebookCron|factoryBatchCronResume/);
});
