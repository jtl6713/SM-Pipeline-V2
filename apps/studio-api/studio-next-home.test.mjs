import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { daysOfPosts, ideaSentence, readNextHome, shapeNextHome } from "./studio-next-home.mjs";

const row = (extra = {}) => ({ id: "recA", name: "Chicago", total: 368, producing: 2, approval: 1, scheduled: 365, posts: 1133, next14: 308, target: 400, ...extra });
const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" };

test("counts content items by stage and estimates days from the calendar pace", () => {
  const [p] = shapeNextHome({ profiles: [row()], ideas: [] }).profiles;
  assert.deepEqual([p.count, p.in_production, p.ready_for_approval, p.scheduled, p.target, p.days], [368, 2, 1, 365, 400, 52]);
  assert.equal(daysOfPosts(10, 0), null);
});
test("missing or inconsistent counts are an error, never an empty pipeline", () => {
  assert.throws(() => shapeNextHome(null));
  assert.throws(() => shapeNextHome({ profiles: [row({ scheduled: undefined })], ideas: [] }));
  assert.throws(() => shapeNextHome({ profiles: [row({ total: 9 })], ideas: [] }));
});
test("an idea is one sentence, without shot lists or saved notes", () => {
  assert.equal(ideaSentence("Discover the park. Suggested shots: river. Primary location: X."), "Discover the park.");
  assert.equal(ideaSentence(""), "");
});
test("ideas of unknown profiles are dropped and unknown types are the user's own", () => {
  const { ideas } = shapeNextHome({ profiles: [row()], ideas: [
    { id: "r1", profile_id: "recA", title: "A", summary: "One.", type: "new", held: true },
    { id: "r2", profile_id: "recB", title: "B", type: "new" }, { id: "r3", profile_id: "recA", title: "C", type: "odd" }] });
  assert.deepEqual(ideas.map(i => [i.id, i.type, i.on_hold]), [["r1", "new", true], ["r3", "own", false]]);
});
test("one RPC scoped to the signed-in organization", async () => {
  const calls = [];
  await readNextHome(env, { organization: { record_id: "recOrg" } }, { rest: async (_e, path, o) => { calls.push([path, o.body]); return { profiles: [row()], ideas: [] }; } });
  assert.deepEqual(calls, [["rpc/studio_next_home", { p_organization: "recOrg" }]]);
  await assert.rejects(readNextHome(env, {}, { rest: async () => assert.fail("no read without an organization") }));
});
test("the route sits behind authorization and the function is service-role only and read only", () => {
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.ok(worker.indexOf('"/api/next/home"') > worker.indexOf('"Studio membership required"'));
  const sql = readFileSync(new URL("../../supabase/migrations/20270101230000_studio_next_open_profiles_6221.sql", import.meta.url), "utf8");
  const home = sql.slice(0, sql.indexOf("-- Saves one of two"));
  assert.match(home, /language sql stable/);
  assert.match(sql, /revoke all on function public\.studio_next_home\(text\) from public, anon, authenticated;/);
  assert.doesNotMatch(home, /\b(insert|update|delete)\b (into|from|public)/i);
});
test("only a profile the server opened can be changed, and only its ideas carry full text", () => {
  const idea = id => ({ id: "r" + id, profile_id: id, title: "T", summary: "One. Two." });
  const home = shapeNextHome({ profiles: [row({ can_edit: true, auto_approve: true }), row({ id: "recB" }), row({ id: "recC", can_edit: "true" })], ideas: [idea("recA"), idea("recB"), idea("recC")] });
  assert.deepEqual(home.profiles.map(p => [p.can_edit, p.auto_approve]), [[true, true], [false, false], [false, false]]);
  assert.deepEqual(home.ideas.map(i => i.text), ["One. Two.", undefined, undefined]);
});
