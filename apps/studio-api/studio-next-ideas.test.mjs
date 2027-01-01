import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleNextWrite, ideaFromText, isNextWrite, practiceScope } from "./studio-next-ideas.mjs";
import { resolveAuthorizedContentProfiles } from "./worker-functions-01.mjs";

const PRACTICE = "recPractice000001", REAL = "recT2rbKX3MF7cVFU", IDEA = "recIdea0000000001";
const auth = { authorized: true, organization: { record_id: "recOrg00000000001" }, permissions: {} };
const profile = (extra = {}) => ({ id: PRACTICE, fields: { Studio_Next_Practice: true, Active: false, Organization: ["recOrg00000000001"], ...extra } });
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
function setup(found = profile()) {
  const calls = [];
  const record = name => async (request, env, url) => { calls.push([name, request.method, new URL(request.url).pathname, await request.json(), env.__contentProfilesCache.map(p => p.id), url?.pathname]); return "ok"; };
  return { calls, deps: { HttpError, requirePermission: (_a, p) => calls.push(["need", p]), respond: (_r, _e, data) => data,
    readProfile: async (_e, id) => (id === found?.id ? found : id === REAL ? { id: REAL, fields: { Active: true, Organization: ["recOrg00000000001"] } } : null),
    createIdea: async (request, env) => record("create")(request, env), updateIdea: record("update"), deleteIdea: record("delete"),
    saveTarget: async (_e, input) => { calls.push(["target", input]); return input.target; } } };
}
const run = (method, path, body, s) => {
  const url = new URL("https://studio.test" + path);
  return handleNextWrite(new Request(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), { A: 1 }, url, auth, null, s.deps);
};

test("a real profile can never be changed, whatever ID the browser sends", async () => {
  for (const id of [REAL, "recUnknown0000001", "", "x"]) {
    const s = setup();
    for (const [method, path] of [["POST", "/api/next/ideas"], ["POST", `/api/next/ideas/${IDEA}/approve`], ["DELETE", "/api/next/ideas/" + IDEA], ["PUT", "/api/next/target"]])
      await assert.rejects(run(method, path, { profile_id: id, text: "x", target: 400 }, s), e => e.status === 403);
    assert.deepEqual(s.calls, []);
  }
});
test("the practice scope refuses an active, unmarked or foreign profile", () => {
  assert.equal(practiceScope({}, profile({ Active: true }), auth), null);
  assert.equal(practiceScope({}, profile({ Studio_Next_Practice: "true" }), auth), null);
  assert.equal(practiceScope({}, profile({ Organization: ["recOther000000001"] }), auth), null);
  assert.equal(practiceScope({}, profile(), {}), null);
});
test("the existing authorization sees only the practice profile, and the shared env is untouched", async () => {
  const env = { A: 1 };
  const scope = practiceScope(env, profile(), auth);
  assert.deepEqual((await resolveAuthorizedContentProfiles(scope, auth)).map(p => p.id), [PRACTICE]);
  assert.deepEqual(env, { A: 1 });
});
test("a typed idea is saved waiting for its tick", async () => {
  const s = setup();
  await run("POST", "/api/next/ideas", { profile_id: PRACTICE, text: "Three ways to score sourdough. Show each cut." }, s);
  assert.deepEqual(s.calls, [["need", "ideas_create"], ["create", "POST", "/api/ideas",
    { title: "Three ways to score sourdough", summary: "Three ways to score sourdough. Show each cut.", content_profile_id: PRACTICE, production_mode: "manual" }, [PRACTICE], undefined]]);
});
test("approving uses the existing revision-checked switch", async () => {
  const s = setup();
  await run("POST", `/api/next/ideas/${IDEA}/approve`, { profile_id: PRACTICE, revision: "2027-01-01T00:00:00+00:00" }, s);
  assert.deepEqual(s.calls.at(-1), ["update", "PATCH", "/api/ideas/" + IDEA,
    { content_profile_id: PRACTICE, production_mode: "automatic", expected_revision: "2027-01-01T00:00:00+00:00" }, [PRACTICE], "/api/ideas/" + IDEA]);
  assert.deepEqual(s.calls.slice(0, 2), [["need", "ideas_promote"], ["need", "production_configure"]]);
});
test("targets are 50 to 1,000 in steps of 50", async () => {
  for (const target of [0, 49, 75, 1050, "x", null]) await assert.rejects(run("PUT", "/api/next/target", { profile_id: PRACTICE, target }, setup()), e => e.status === 400);
  assert.deepEqual(await run("PUT", "/api/next/target", { profile_id: PRACTICE, target: 450 }, setup()), { ok: true, target: 450 });
});
test("idea text becomes a short name and keeps every word", () => {
  assert.equal(ideaFromText("  "), null);
  assert.equal(ideaFromText("x".repeat(2001)), null);
  const long = ideaFromText("word ".repeat(80));
  assert.ok(long.title.length <= 160 && long.title.endsWith("…"));
  assert.equal(long.summary, "word ".repeat(80).trim());
  assert.equal(ideaFromText("Why rye? Because.").title, "Why rye?");
});
test("only the intended methods are writes, behind sign-in and the origin check", () => {
  assert.ok(isNextWrite("/api/next/ideas", "POST") && isNextWrite("/api/next/target", "PUT") && isNextWrite("/api/next/ideas/" + IDEA, "DELETE"));
  for (const [path, method] of [["/api/next/home", "POST"], ["/api/next/ideas", "DELETE"], ["/api/next/ideas/" + IDEA, "POST"], ["/api/ideas", "POST"]]) assert.equal(isNextWrite(path, method), false);
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  const at = worker.indexOf("handleNextWrite(request");
  assert.ok(at > worker.indexOf('"Studio membership required"'));
  assert.match(worker.slice(at - 200, at), /assertWriteRequest\(request, env\)/);
  const sql = readFileSync(new URL("../../supabase/migrations/20270101193000_studio_next_ideas_6221.sql", import.meta.url), "utf8");
  assert.match(sql, /and not p\.active and p\.platform_setup->'Studio_Next_Practice' = 'true'::jsonb/);
});
