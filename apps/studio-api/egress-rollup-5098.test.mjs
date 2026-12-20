import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addEgressSummary, persistEgressRollup, compactEgressRollupHour, EGRESS_ROLLUP_PREFIX } from "./egress-rollup-5098.mjs";
import { makeSupabaseEgressSampler } from "./supabase-egress-sample.mjs";

function r2() {
  const m = new Map();
  return { m,
    put: async (k, v) => { m.set(k, String(v)); return {}; },
    get: async (k) => m.has(k) ? { text: async () => m.get(k) } : null,
    head: async (k) => m.has(k) ? {} : null,
    list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
    delete: async (keys) => { for (const k of [].concat(keys)) m.delete(k); },
  };
}
const g = (projection, bytes, rows = 1) => ({ lane: "unattributed", endpoint: "platform_outputs", method: "GET", projection, status: "2xx",
  completed_responses: 1, returned_array_rows: rows, decoded_utf8_lower_bound: bytes, projection_fields: 5, max_limit: 21 });
const HOUR = 499384; // 2026-12-20T16:00Z
const slot = (min) => HOUR * 60 + min;

test("isolate totals persist per hour and compact into one report", async () => {
  const bucket = r2(), env = { STUDIO_MEDIA: bucket };
  const a = new Map(), b = new Map();
  addEgressSummary({ minute_slot: slot(1), groups: [g("projected:aaaa", 600000), g("projected:bbbb", 60000)] }, a);
  addEgressSummary({ minute_slot: slot(2), groups: [g("projected:aaaa", 600000)] }, a);
  addEgressSummary({ minute_slot: slot(2), groups: [g("projected:aaaa", 600000, 3)] }, b); // another isolate, same minute
  addEgressSummary({ minute_slot: slot(60), groups: [g("projected:cccc", 1)] }, b);         // next hour
  assert.equal(await persistEgressRollup(env, { force: true, store: a, now: 1 }), 1);
  assert.equal(await persistEgressRollup(env, { force: true, store: b, now: 2 }), 2);
  assert.equal(a.size + b.size, 0);
  const report = await compactEgressRollupHour(env, HOUR);
  assert.equal(report.raw_objects, 2); assert.equal(report.minutes_observed, 2); assert.equal(report.summaries, 3);
  assert.equal(report.decoded_utf8_lower_bound, 1860000); assert.equal(report.mb_per_minute, 0.03);
  assert.deepEqual(report.groups.map((x) => [x.projection, x.completed_responses, x.returned_array_rows]), [["projected:aaaa", 3, 5], ["projected:bbbb", 1, 1]]);
  assert.ok(bucket.m.has(EGRESS_ROLLUP_PREFIX + "hours/" + HOUR + ".json"));
  assert.equal([...bucket.m.keys()].filter((k) => k.includes("/raw/" + HOUR + "/")).length, 0, "raw objects deleted");
  assert.equal([...bucket.m.keys()].filter((k) => k.includes("/raw/" + (HOUR + 1) + "/")).length, 1, "next hour untouched");
  assert.equal(await compactEgressRollupHour(env, HOUR), null, "compacts once");
});

test("telemetry never throws and respects the kill switch and throttle", async () => {
  addEgressSummary(null); addEgressSummary({ minute_slot: "x", groups: [] }); addEgressSummary({ minute_slot: 5, groups: [null, 7] });
  const s = new Map(); addEgressSummary({ minute_slot: slot(3), groups: [g("p", 1)] }, s);
  assert.equal(await persistEgressRollup({ STUDIO_MEDIA: r2(), STUDIO_EGRESS_ROLLUP_ENABLED: "false" }, { force: true, store: s }), 0);
  assert.equal(await persistEgressRollup({}, { force: true, store: s }), 0);
  const failing = { STUDIO_MEDIA: { put: async () => { throw new Error("r2 down"); } } };
  assert.equal(await persistEgressRollup(failing, { force: true, store: s }), 0);
  assert.equal(await compactEgressRollupHour({ STUDIO_MEDIA: r2(), STUDIO_EGRESS_ROLLUP_ENABLED: "false" }, HOUR), null);
});

test("the sampler's default summary feeds the rollup; Worker persists on cron and fetch", async () => {
  const src = readFileSync(new URL("./supabase-egress-sample.mjs", import.meta.url), "utf8");
  assert.match(src, /summaryLog=entry=>\{console\.info\("SUPABASE_WORKER_EGRESS_SUMMARY_5098",JSON\.stringify\(entry\)\);addEgressSummary\(entry\);\}/);
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.match(worker, /ctx\.waitUntil\(persistEgressRollup\(env\)\.catch\(\(\) => \{\}\)\)/);
  assert.match(worker, /collectorMinute === 10\) \{\s+const hour = Math\.floor\(/);
  // custom summaryLog (tests) is unaffected
  const seen = [];
  const sampler = makeSupabaseEgressSampler({ now: () => 0, summaryLog: (e) => seen.push(e), log: () => {}, laneLog: () => {}, burstLog: () => {} });
  sampler({}, { url: "https://x.supabase.co/rest/v1/platform_outputs?select=id", method: "GET", response: { status: 200, headers: new Headers() }, text: "[]", parsed: [] });
  assert.equal(seen.length, 0);
});
