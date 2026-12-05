import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  chicagoCalendarDay,
  consecutiveZeroStreakDays,
  nextPastDueZeroStreak,
  recordPastDueZeroStreak,
  PAST_DUE_ZERO_STREAK_DAYS,
  PAST_DUE_ZERO_STREAK_KEY,
} from "./past-due-zero-streak.mjs";

const dayMs = (iso) => Date.parse(iso);

test("Chicago calendar day and consecutive streak math", () => {
  assert.equal(chicagoCalendarDay(dayMs("2026-12-05T18:00:00.000Z")), "2026-12-05");
  assert.equal(consecutiveZeroStreakDays(["2026-12-03", "2026-12-04", "2026-12-05"], "2026-12-05"), 3);
  assert.equal(consecutiveZeroStreakDays(["2026-12-01", "2026-12-05"], "2026-12-05"), 1);
});

test("zero streak tracks consecutive Chicago days and breaks on Past Due > 0", () => {
  let prior = null;
  const samples = [
    "2026-12-01T18:00:00.000Z",
    "2026-12-02T18:00:00.000Z",
    "2026-12-03T18:00:00.000Z",
    "2026-12-04T18:00:00.000Z",
    "2026-12-05T18:00:00.000Z",
    "2026-12-06T18:00:00.000Z",
    "2026-12-07T18:00:00.000Z",
  ];
  for (const iso of samples) {
    prior = nextPastDueZeroStreak(prior, {
      homePastDueCount: 0,
      observedAt: dayMs(iso),
    }, dayMs(iso));
  }
  assert.equal(prior.status, "acceptance_met");
  assert.equal(prior.streak_days, PAST_DUE_ZERO_STREAK_DAYS);
  assert.equal(prior.acceptance_met, true);

  const broken = nextPastDueZeroStreak(prior, {
    homePastDueCount: 2,
    observedAt: dayMs("2026-12-08T18:00:00.000Z"),
  }, dayMs("2026-12-08T18:00:00.000Z"));
  assert.equal(broken.status, "broken");
  assert.equal(broken.streak_days, 0);
  assert.equal(broken.acceptance_met, false);
});

test("recordPastDueZeroStreak persists R2 receipt", async () => {
  const store = new Map();
  const bucket = {
    get: async (key) => {
      const value = store.get(key);
      return value ? { json: async () => JSON.parse(value), text: async () => value } : null;
    },
    put: async (key, body) => {
      store.set(key, body);
      return { etag: "1" };
    },
  };
  const out = await recordPastDueZeroStreak(bucket, {
    homePastDueCount: 0,
    observedAt: dayMs("2026-12-05T18:00:00.000Z"),
  }, { now: dayMs("2026-12-05T18:00:00.000Z") });
  assert.equal(out.status, "tracking");
  assert.equal(out.streak_days, 1);
  assert.ok(store.has(PAST_DUE_ZERO_STREAK_KEY));
});

test("worker dashboard warm records the zero streak", () => {
  const w = readFileSync(new URL("worker.js", import.meta.url), "utf8");
  assert.match(w, /recordPastDueZeroStreak/);
  assert.match(w, /HOME_PAST_DUE_ZERO_STREAK_4038/);
});
