import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { problemOf, readNextWorks, shapeNextWorks } from "./studio-next-works.mjs";

const NOW = "2027-01-02T12:00:00Z", at = hours => new Date(Date.parse(NOW) - hours * 3600_000).toISOString();
const row = (extra = {}) => ({ id: "recA", profile_id: "recP", title: "Snack Dash", stage: 2, doing: null, photos: 6, made: 2, posts: 6, started_at: at(1), moved_at: at(1), photo: "recPhoto1", failed: false, number: 2899, ...extra });
const raw = (works, ready = []) => ({ generated_at: NOW, works_total: works.length, ready_total: ready.length, works, ready });

test("a moving video has no problem; a stopped, failed or photo-less one says which", () => {
  const now = Date.parse(NOW);
  assert.equal(problemOf(row(), now), null);
  assert.equal(problemOf(row({ moved_at: at(5.9) }), now), null);
  assert.equal(problemOf(row({ moved_at: at(6) }), now), "quiet");
  assert.equal(problemOf(row({ failed: true, moved_at: at(9) }), now), "failed");
  assert.equal(problemOf(row({ doing: "photos_needed", moved_at: at(0) }), now), "photos");
  assert.equal(problemOf(row({ doing: "video_needed", moved_at: at(0) }), now), "video");
  assert.equal(problemOf(row({ moved_at: null }), now), null);
});
test("an unreadable answer is an error, never an empty list", () => {
  for (const bad of [null, {}, { works: [] }]) assert.throws(() => shapeNextWorks(bad));
  assert.deepEqual(shapeNextWorks(raw([])).works, []);
});
test("rows are cleaned and unknown stages are dropped", () => {
  const out = shapeNextWorks(raw([row({ doing: "odd", photo: "https://x" }), row({ stage: 7 })], [{ id: "recR", profile_id: "recP", title: null, posts: 6 }]));
  assert.deepEqual([out.works.length, out.works[0].doing, out.works[0].photo, out.ready[0].title], [1, null, null, "Untitled"]);
});
test("one RPC for the signed-in organization, behind authorization, read only", async () => {
  const calls = [], env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" };
  await readNextWorks(env, { organization: { record_id: "recOrg" } }, { rest: async (_e, path, o) => { calls.push([path, o.body]); return raw([row()]); } });
  assert.deepEqual(calls, [["rpc/studio_next_works", { p_organization: "recOrg" }]]);
  await assert.rejects(readNextWorks(env, {}, { rest: async () => assert.fail("no read without an organization") }));
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.ok(worker.indexOf("url.pathname === NEXT_WORKS_ROUTE") > worker.indexOf('"Studio membership required"'));
  const sql = readFileSync(new URL("../../supabase/migrations/20270102070000_studio_next_works_upload_6221.sql", import.meta.url), "utf8");
  assert.match(sql, /language sql stable/);
  assert.match(sql, /revoke all on function public\.studio_next_works\(text\) from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /\b(insert into|update public|delete from)\b/i);
  // A saved script is not in the works until its tick.
  assert.match(sql, /i\.production_source = 'script_a_short' and i\.status = 'Approved'/);
});
test("a video on its way names the request it belongs to", () => {
  const [one, odd] = shapeNextWorks(raw([row({ doing: "video_needed", request_id: "recReq1" }), row({ doing: "video_setup", request_id: "../x" })])).works;
  assert.deepEqual([one.request_id, one.problem, odd.request_id, odd.doing, odd.problem], ["recReq1", "video", null, "video_setup", null]);
});
