import test from "node:test";
import assert from "node:assert/strict";
import { findPlan, searchProgress, startSearch } from "./studio-next-find.mjs";
import { isNextWrite } from "./studio-next-ideas.mjs";

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", PIPELINE_RUNNER_URL: "https://runner.test/", PIPELINE_RUNNER_SHARED_SECRET: "s" };
const city = { id: "recCity0000000001", fields: { Brand_Name: "City" } };
const baking = { id: "recTest0000000001", fields: { Brand_Name: "Test brand", Subject: "Home baking" } };
const ok = { status: 202, json: async () => ({ accepted: true }) };
function setup({ open = [], answers = [], lose = false } = {}) {
  const marks = [], made = [], sent = [], updates = [];
  return { marks, made, sent, updates, go: (profile, body) => startSearch(env, { profile, body, authorization: {} }, { HttpError, rest: async () => open,
    createBatch: async (_e, p, count, _q, _a, mode, extra) => { made.push([p.id, count, mode]); marks.push(extra.Waits_For_Tick === true); return { id: "recBatch000000000" + made.length, fields: lose ? {} : extra }; },
    updateBatch: async (_e, id, fields) => updates.push([id, fields.Status]),
    send: async (url, o) => { sent.push([url, JSON.parse(o.body)]); const a = answers[sent.length - 1] ?? ok; if (a instanceof Error) throw a; return a; } }) };
}

test("requests split into queue-sized jobs and a blend's split is exact", () => {
  assert.deepEqual(findPlan({ new: 5, refresh: 25 }), [{ mode: "existing", count: 10 }, { mode: "existing", count: 10 }, { mode: "existing", count: 5 }, { mode: "explore", count: 5 }]);
  for (const bad of [{ new: 0, refresh: 0 }, { new: 21, refresh: 0 }, { new: 0, refresh: 51 }, { new: 20, refresh: 40 }, { new: 2.5, refresh: 0 }, { new: -5, refresh: 10 }, { new: "5", refresh: 0 }, null]) assert.equal(findPlan(bad), null);
});
test("every job is saved, then queued once, in order", async () => {
  const s = setup();
  assert.deepEqual(await s.go(city, { new: 5, refresh: 15 }), { ok: true, requested: 20, asked: 20 });
  assert.deepEqual(s.made, [[city.id, 10, "existing"], [city.id, 5, "existing"], [city.id, 5, "explore"]]);
  assert.equal(s.sent[0][0], "https://runner.test/jobs/i1-durable");
  assert.deepEqual(s.sent.map(([, b]) => [b.batch_record_id, b.requested_count, b.asset_sourcing_mode]), [["recBatch0000000001", 10, "existing"], ["recBatch0000000002", 5, "existing"], ["recBatch0000000003", 5, "explore"]]);
});
test("a subject profile cannot be refreshed from photos yet, and nothing is saved", async () => {
  const s = setup();
  await assert.rejects(s.go(baking, { new: 5, refresh: 5 }), e => e.status === 409 && /Test brand has no photos/.test(e.message));
  assert.deepEqual(s.made, []);
});
test("a second search waits for the first", async () => {
  const s = setup({ open: [{ status: "Running", requested_count: 10, generated_count: 2, requested_at: new Date().toISOString() }] });
  await assert.rejects(s.go(baking, { new: 5, refresh: 0 }), e => e.status === 409);
  assert.deepEqual(s.made, []);
});
test("an uncertain send is never repeated; a refusal is marked and stops the rest", async () => {
  const lost = setup({ answers: [new Error("timeout")] });
  assert.equal((await lost.go(baking, { new: 20, refresh: 0 })).requested, 20);
  assert.equal(lost.sent.length, 2);
  const refused = setup({ answers: [ok, { status: 503, json: async () => ({}) }] });
  assert.deepEqual(await refused.go(baking, { new: 20, refresh: 0 }), { ok: true, requested: 10, asked: 20 });
  assert.deepEqual(refused.updates, [["recBatch0000000002", "Failed"]]);
  const down = setup({ answers: [{ status: 502, json: async () => null }] });
  await assert.rejects(down.go(baking, { new: 20, refresh: 0 }), e => e.status === 503);
  assert.equal(down.sent.length, 1);
});
test("progress covers the newest request only and a stuck search ends", () => {
  const now = Date.parse("2027-01-01T12:00:00Z"), row = (status, r, g, at) => ({ status, requested_count: r, generated_count: g, requested_at: at });
  const rows = [row("Pending", 5, 0, "2027-01-01T11:59:02Z"), row("Running", 10, 4, "2027-01-01T11:59:00Z"), row("Complete", 10, 10, "2027-01-01T11:30:00Z")];
  const p = searchProgress(rows, now);
  assert.deepEqual([p.searching, p.requested, p.found, p.unfinished], [true, 15, 4, false]);
  const late = searchProgress(rows, now + 30 * 60_000);
  assert.deepEqual([late.searching, late.unfinished], [false, true]);
  assert.deepEqual([searchProgress([], now).searching, searchProgress([], now).requested], [false, 0]);
});
test("finding ideas is a write on its own route", () => {
  assert.equal(isNextWrite("/api/next/find", "POST"), true);
  assert.equal(isNextWrite("/api/next/find", "GET"), false);
});
test("every idea waits for the tick unless Auto approve is saved and asked for, and then only refresh ideas skip it", async () => {
  const pro = { ...city, fields: { ...city.fields, Studio_Next_Auto_Approve: true } };
  for (const [profile, body, marks] of [[city, {}, [true, true]], [city, { auto_approve: true }, [true, true]], [pro, {}, [true, true]], [pro, { auto_approve: "true" }, [true, true]], [pro, { auto_approve: true }, [false, true]]]) {
    const s = setup();
    await s.go(profile, { new: 5, refresh: 5, ...body });
    assert.deepEqual(s.marks, marks);
  }
});
test("a search whose tick marker was not saved is never queued", async () => {
  const s = setup({ lose: true });
  await assert.rejects(s.go(city, { new: 5, refresh: 0 }), e => e.status === 503);
  assert.deepEqual([s.sent.length, s.updates], [0, [["recBatch0000000001", "Failed"]]]);
});
test("progress says how many ideas skipped the tick", () => {
  const now = Date.now(), at = new Date(now).toISOString();
  assert.equal(searchProgress([{ status: "Complete", requested_count: 5, generated_count: 5, requested_at: at, waits: null }, { status: "Complete", requested_count: 5, generated_count: 4, requested_at: at, waits: true }], now).auto, 5);
});
