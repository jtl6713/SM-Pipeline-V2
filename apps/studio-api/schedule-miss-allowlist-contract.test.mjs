/**
 * #4038 contract: every schedule-miss kind has an explicit operation prefix,
 * clearHold policy, fence bypass policy, and cron preference order.
 * Regression for #4036 gallery-unreserved fallthrough.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  SCHEDULE_MISS_OPERATION_PREFIX,
  scheduleMissOperationPrefix,
  scheduleMissClearsHold,
  scheduleMissBypassesInitialPublishFence,
} from "./ordinary-missing-reservation.mjs";
import {
  runExpiredHoldRebook,
  scheduleMissCommittedIds,
  expiredHoldQuery,
  unreservedGalleryQuery,
  softScratchTipQuery,
} from "./schedule-miss-rebook.mjs";
import { chicagoPastDueMaeQuery } from "./chicago-past-due-mae.mjs";
import { miamiPastDueMaeQuery } from "./miami-past-due-mae.mjs";
import { laMiamiPastDueMaeQuery } from "./la-miami-past-due-mae.mjs";
import { nycAmbiguousDispatchQuery } from "./nyc-ambiguous-dispatch-mae.mjs";
import { calendarPastDueMaeQuery, CALENDAR_PAST_DUE_BATCH_LIMIT, CALENDAR_PAST_DUE_COMMIT_LIMIT } from "./calendar-past-due-mae.mjs";
import fs from "node:fs";

const KINDS = [
  "expired_hold",
  "chicago_past_due_allowlist",
  "miami_past_due_allowlist",
  "la_miami_past_due_allowlist",
  "ambiguous_dispatch_allowlist",
  "calendar_past_due_allowlist",
  "soft_scratch_tip",
  "gallery_unreserved",
];

test("every schedule-miss kind maps to a unique operation prefix (no gallery fallthrough)", () => {
  const prefixes = new Set();
  for (const kind of KINDS) {
    const prefix = scheduleMissOperationPrefix(kind);
    assert.ok(prefix, kind);
    assert.equal(prefix, SCHEDULE_MISS_OPERATION_PREFIX[kind]);
    assert.ok(prefix.endsWith(":"), prefix);
    assert.equal(prefixes.has(prefix), false, prefix);
    prefixes.add(prefix);
  }
  assert.equal(scheduleMissOperationPrefix("not_a_real_kind"), null);
  assert.equal(scheduleMissOperationPrefix("gallery_unreserved"), "gallery-unreserved:");
  assert.equal(scheduleMissOperationPrefix("la_miami_past_due_allowlist"), "la-miami-past-due:");
});

test("clearHold and fence-bypass policies are explicit per kind", () => {
  assert.equal(scheduleMissClearsHold("gallery_unreserved"), false);
  assert.equal(scheduleMissClearsHold("expired_hold"), true);
  assert.equal(scheduleMissClearsHold("la_miami_past_due_allowlist"), true);
  assert.equal(scheduleMissClearsHold("chicago_past_due_allowlist"), true);
  assert.equal(scheduleMissClearsHold("miami_past_due_allowlist"), true);
  assert.equal(scheduleMissClearsHold("ambiguous_dispatch_allowlist"), true);
  assert.equal(scheduleMissClearsHold("soft_scratch_tip"), true);
  assert.equal(scheduleMissOperationPrefix("soft_scratch_tip"), "soft-scratch-tip:");
  assert.equal(scheduleMissClearsHold("calendar_past_due_allowlist"), true);
  assert.equal(scheduleMissOperationPrefix("calendar_past_due_allowlist"), "calendar-past-due:");
  for (const kind of KINDS) {
    assert.equal(scheduleMissBypassesInitialPublishFence(kind), true, kind);
  }
  assert.equal(scheduleMissBypassesInitialPublishFence("unknown"), false);
});

test("scheduleMissCommittedIds extracts batch and single commits for Home dirty", () => {
  assert.deepEqual(scheduleMissCommittedIds({ status: "no_expired_hold" }), []);
  assert.deepEqual(scheduleMissCommittedIds({
    status: "reservation_committed",
    output_record_id: "recOYtHNRakWOu8ZT",
  }), ["recOYtHNRakWOu8ZT"]);
  assert.deepEqual(scheduleMissCommittedIds({
    status: "reservation_committed",
    output_record_id: "recOYtHNRakWOu8ZT",
    batch: [
      { output_record_id: "recOYtHNRakWOu8ZT" },
      { output_record_id: "recCoWqBGxvTPvZfm" },
      { output_record_id: "bad" },
    ],
  }), ["recOYtHNRakWOu8ZT", "recCoWqBGxvTPvZfm"]);
});

test("schedule-miss cron preference order: holds → Chicago → Miami → LA/Miami → NYC → calendar → soft-scratch → galleries", async () => {
  const nowMs = Date.parse("2026-12-05T20:00:00.000Z");
  const seen = [];
  const result = await runExpiredHoldRebook({ STUDIO_MEDIA: { head: async () => null } }, {
    now: () => nowMs,
    sourceOk: () => true,
    rest: async (query) => {
      if (query === expiredHoldQuery(nowMs)) { seen.push("hold"); return []; }
      if (query === chicagoPastDueMaeQuery(nowMs)) { seen.push("chicago"); return []; }
      if (query === miamiPastDueMaeQuery(nowMs)) { seen.push("miami"); return []; }
      if (query === laMiamiPastDueMaeQuery(nowMs)) { seen.push("la_miami"); return []; }
      if (query === nycAmbiguousDispatchQuery(nowMs)) { seen.push("nyc"); return []; }
      if (query === calendarPastDueMaeQuery(nowMs)) { seen.push("calendar"); return []; }
      if (query === softScratchTipQuery(nowMs)) { seen.push("soft_scratch"); return []; }
      if (query === unreservedGalleryQuery(nowMs)) { seen.push("gallery"); return []; }
      throw new Error("unexpected query " + query.slice(0, 80));
    },
    read: async () => null,
    lock: async (_id, fn) => fn(),
    reservation: async () => ({ ok: false }),
  });
  assert.deepEqual(seen, ["hold", "chicago", "miami", "la_miami", "nyc", "calendar", "soft_scratch", "gallery"]);
  assert.equal(result.status, "no_expired_hold");
  assert.equal(result.calendar, 0);
  assert.equal(CALENDAR_PAST_DUE_BATCH_LIMIT, 20);
});

test("#4038 1148 calendar/soft-scratch MAE commits at most 2 real schedule moves per tick", () => {
  assert.equal(CALENDAR_PAST_DUE_COMMIT_LIMIT, 2);
  assert.ok(CALENDAR_PAST_DUE_COMMIT_LIMIT < CALENDAR_PAST_DUE_BATCH_LIMIT);
  const src = fs.readFileSync(new URL("./schedule-miss-rebook.mjs", import.meta.url), "utf8");
  assert.match(src, /CALENDAR_PAST_DUE_COMMIT_LIMIT/);
  assert.match(src, /calendarBatch\.length >= CALENDAR_PAST_DUE_COMMIT_LIMIT/);
  assert.match(src, /softBatch\.length >= CALENDAR_PAST_DUE_COMMIT_LIMIT/);
  assert.match(src, /Number\(booked\.writes \|\| 0\) > 0 && booked\.already_committed !== true/);
});
