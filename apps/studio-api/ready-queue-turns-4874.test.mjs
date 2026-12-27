import test from "node:test";
import assert from "node:assert/strict";
import { readyProductionMonitorTurn, readyProductionSelectJobs } from "./ready-production-queue.mjs";
import { item4QueueErrorIsTransient } from "./worker-functions-01.mjs";

const START = Date.parse("2026-12-27T15:00:00Z");
const MIN = 60_000;
const idea = (id, profile, extra = {}) => ({ idea_id: id, profile_id: profile, status: "queued", stage: "discovered", attempts: 0,
  owner: null, lease_expires_ms: 0, next_attempt_ms: 0, created_at: "2026-12-22T15:00:00Z", ...extra });
const check = (id, profile, extra = {}) => ({ idea_id: id, profile_id: profile, status: "awaiting_review", stage: "production_render_qa",
  attempts: 5, owner: null, lease_expires_ms: 0, next_attempt_ms: START - 60 * MIN, created_at: "2026-12-01T00:00:00Z", ...extra });
const pick = (jobs, nowMs) => readyProductionSelectJobs(jobs, { nowMs, maxConcurrency: 2, maxPerProfile: 1 }).map((job) => job.idea_id);

test("a new Idea and an overdue check in the same profile both keep moving", () => {
  const jobs = [idea("new", "nyc"), check("review", "nyc")];
  const counts = { new: 0, review: 0 };
  for (let minute = 0; minute < 600; minute += 1) {
    const chosen = pick(jobs, START + minute * MIN);
    assert.equal(chosen.length, 1, "still one slot per profile");
    counts[chosen[0]] += 1;
  }
  assert.ok(counts.new > 240 && counts.review > 240, JSON.stringify(counts));
});

test("turns cannot line up with the rotating scan, whatever its length", () => {
  for (let period = 1; period <= 40; period += 1) for (let offset = 0; offset < period; offset += 1) {
    const turns = Array.from({ length: 64 }, (_, visit) => readyProductionMonitorTurn(START + (offset + visit * period) * MIN));
    const monitors = turns.filter(Boolean).length;
    assert.ok(monitors >= 12 && monitors <= 52, `period ${period} offset ${offset}: ${monitors}/64`);
  }
});

test("other profiles use the second slot on either turn", () => {
  const jobs = [idea("nyc-new", "nyc"), check("nyc-review", "nyc"), idea("la-new", "la", { created_at: "2026-12-23T00:00:00Z" })];
  const seen = new Set();
  for (let minute = 0; minute < 30; minute += 1) {
    const chosen = pick(jobs, START + minute * MIN);
    assert.equal(chosen.length, 2);
    assert.equal(chosen[1], "la-new");
    seen.add(chosen[0]);
  }
  assert.deepEqual([...seen].sort(), ["nyc-new", "nyc-review"]);
});

test("committed work still goes first, and leases and backoff still hold", () => {
  const committed = idea("bound", "nyc", { status: "retry_wait", stage: "awaiting_i4", attempts: 1, next_attempt_ms: START - MIN,
    production_request_id: "recReadyReq000001" });
  for (let minute = 0; minute < 30; minute += 1) {
    const now = START + minute * MIN;
    assert.deepEqual(pick([committed, check("review", "nyc")], now), ["bound"]);
    assert.deepEqual(pick([idea("later", "nyc", { next_attempt_ms: now + 1 }), check("review", "nyc")], now), ["review"]);
    assert.deepEqual(pick([idea("owned", "nyc", { lease_expires_ms: now + 1 }), check("review", "nyc")], now), ["review"]);
  }
});

test("only an unreadable library record joins the retried crop errors", () => {
  const lookup = (table) => `Supabase record lookup unsupported or unavailable for ${table}/recKAj2nkOkqcvL6i; no Airtable fallback`;
  assert.equal(item4QueueErrorIsTransient(lookup("tblSITCujCsJTNcDe")), true);
  assert.equal(item4QueueErrorIsTransient(lookup("tblAAAAAAAAAAAAAA")), false);
  assert.equal(item4QueueErrorIsTransient("4:5 existing artifact geometry invalid"), false);
});
