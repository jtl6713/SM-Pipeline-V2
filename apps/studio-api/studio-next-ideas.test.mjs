import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleNextWrite, ideaFromText, isNextWrite, openScope } from "./studio-next-ideas.mjs";
import { resolveAuthorizedContentProfiles } from "./worker-functions-01.mjs";

const PRACTICE = "recPractice000001", REAL = "recT2rbKX3MF7cVFU", IDEA = "recIdea0000000001";
let realFields = {};
const auth = { authorized: true, organization: { record_id: "recOrg00000000001" }, permissions: {} };
const profile = (extra = {}) => ({ id: PRACTICE, fields: { Studio_Next_Practice: true, Active: false, Organization: ["recOrg00000000001"], ...extra } });
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
function setup(found = profile()) {
  const calls = [];
  const record = name => async (request, env, url) => { calls.push([name, request.method, new URL(request.url).pathname, await request.json(), env.__contentProfilesCache.map(p => p.id), url?.pathname]); return "ok"; };
  return { calls, deps: { HttpError, requirePermission: (_a, p) => calls.push(["need", p]), respond: (_r, _e, data) => data,
    readProfile: async (_e, id) => (id === found?.id ? found : id === REAL ? { id: REAL, fields: { Active: true, ...realFields, Organization: ["recOrg00000000001"] } } : null),
    createIdea: async (request, env) => record("create")(request, env), updateIdea: record("update"), deleteIdea: record("delete"),
    saveOption: async (_e, input) => { calls.push([input.option, input.profileId, input.value]); return input.value; } } };
}
const run = (method, path, body, s) => {
  const url = new URL("https://studio.test" + path);
  return handleNextWrite(new Request(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), { A: 1 }, url, auth, null, s.deps);
};

test("a real profile that is not open can never be changed, whatever ID the browser sends", async () => {
  for (const id of [REAL, "recUnknown0000001", "", "x"]) {
    const s = setup();
    for (const [method, path] of [["POST", "/api/next/ideas"], ["POST", `/api/next/ideas/${IDEA}/approve`], ["DELETE", "/api/next/ideas/" + IDEA], ["PUT", "/api/next/target"], ["PUT", "/api/next/auto-approve"], ["POST", "/api/next/find"]])
      await assert.rejects(run(method, path, { profile_id: id, text: "x", target: 400, on: true, new: 5, refresh: 0 }, s), e => e.status === 403);
    assert.deepEqual(s.calls, []);
  }
});
test("only the inactive practice profile or an opened active profile of this organization is reachable", () => {
  assert.equal(openScope({}, profile({ Active: true }), auth), null);
  assert.equal(openScope({}, profile({ Studio_Next_Practice: "true" }), auth), null);
  assert.equal(openScope({}, profile({ Organization: ["recOther000000001"] }), auth), null);
  assert.equal(openScope({}, profile(), {}), null);
  // An open flag on an inactive profile, or a practice flag on an active one, opens nothing.
  assert.equal(openScope({}, profile({ Studio_Next_Practice: undefined, Studio_Next_Open: true }), auth), null);
  for (const value of ["true", 1, undefined]) assert.equal(openScope({}, profile({ Active: true, Studio_Next_Open: value }), auth), null);
  assert.equal(openScope({}, profile({ Active: true, Studio_Next_Open: true }), auth).__contentProfilesCache.length, 1);
});
test("the existing authorization sees only the practice profile, and the shared env is untouched", async () => {
  const env = { A: 1 };
  const scope = openScope(env, profile(), auth);
  assert.deepEqual((await resolveAuthorizedContentProfiles(scope, auth)).map(p => p.id), [PRACTICE]);
  assert.deepEqual(env, { A: 1 });
});
test("a typed idea is saved waiting for its tick", async () => {
  const s = setup();
  await run("POST", "/api/next/ideas", { profile_id: PRACTICE, text: "Three ways to score sourdough. Show each cut." }, s);
  assert.deepEqual(s.calls, [["need", "ideas_create"], ["create", "POST", "/api/ideas",
    { title: "Three ways to score sourdough", summary: "Three ways to score sourdough. Show each cut.", content_profile_id: PRACTICE, production_mode: "manual", waits_for_tick: true }, [PRACTICE], undefined]]);
});
const REV = "2027-01-01T00:00:00+00:00", ACTOR = "recActor000000001";
const waiting = (fields = {}) => ({ id: IDEA, revision: REV, fields: { Content_Profile: [PRACTICE], Candidate_Status: "Generated", Candidate_Title: "Scoring bread",
  Idea_Summary: "Three cuts.", Production_Content_Type: "Vertical Short Video", Studio_Production_Mode: "manual", Studio_Production_Source: "idea", ...fields } });
function approval({ row = waiting(), job = null, text = "Three cuts.", moved = 0 } = {}) {
  const s = setup(), commits = [];
  let reads = 0;
  Object.assign(s.deps, { loadIdea: async env => { s.scope = env.__contentProfilesCache.map(p => p.id); reads++; return { ...row, revision: moved ? `2027-01-01T00:0${reads}:00+00:00` : REV }; }, readJob: async () => job,
    commitApproval: async (_e, input) => { commits.push(input); if (commits.length <= moved) throw new Error("Mode revision changed"); return { idea_id: IDEA, profile_id: PRACTICE, production_mode: "automatic", revision: "2027-01-01T00:00:01+00:00", audit_id: "a" }; } });
  auth.user = { record_id: ACTOR };
  return { s, commits, go: () => run("POST", `/api/next/ideas/${IDEA}/approve`, { profile_id: PRACTICE, text }, s) };
}
test("a tick approves a waiting idea once, when its words are the ones the user read", async () => {
  const a = approval();
  assert.deepEqual(await a.go(), { ok: true, idea_id: IDEA, revision: "2027-01-01T00:00:01+00:00" });
  assert.deepEqual(a.commits, [{ ideaId: IDEA, actor: ACTOR, profileId: PRACTICE, mode: "automatic", revision: REV }]);
  assert.deepEqual(a.s.calls, [["need", "ideas_promote"], ["need", "production_configure"]]);
  assert.deepEqual(a.s.scope, [PRACTICE]);
});
test("approved, changed, held, linked, busy or foreign ideas are refused without a write", async () => {
  for (const bad of [{ row: waiting({ Studio_Production_Mode: "automatic" }) }, { text: "Older words" }, { text: "" },
    { row: waiting({ Studio_Hold_At: "x" }) }, { row: waiting({ "Production Requests": ["recR"] }) }, { job: { status: "running", owner: "x" } },
    { row: waiting({ Content_Profile: [REAL] }) }]) {
    const a = approval(bad);
    await assert.rejects(a.go(), e => e.status === 409);
    assert.deepEqual(a.commits, []);
  }
});
test("background saves do not block a tick; a save in between is retried with the newest copy", async () => {
  const a = approval({ moved: 2 });
  assert.equal((await a.go()).ok, true);
  assert.deepEqual(a.commits.map(c => c.revision), ["2027-01-01T00:01:00+00:00", "2027-01-01T00:02:00+00:00", "2027-01-01T00:03:00+00:00"]);
  const stuck = approval({ moved: 9 });
  await assert.rejects(stuck.go(), e => e.status === 409);
  assert.equal(stuck.commits.length, 3);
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
  const sql = readFileSync(new URL("../../supabase/migrations/20270101230000_studio_next_open_profiles_6221.sql", import.meta.url), "utf8");
  assert.match(sql, /case when p\.active then p\.platform_setup->'Studio_Next_Open' = 'true'::jsonb\s+else p\.platform_setup->'Studio_Next_Practice' = 'true'::jsonb end/);
  assert.match(sql, /revoke all on function public\.studio_next_set_option\(text, text, text, jsonb\) from public, anon, authenticated;/);
});
test("an opened real profile can be used, and only that one is in reach", async () => {
  realFields = { Studio_Next_Open: true };
  try {
    const s = setup();
    await run("POST", "/api/next/ideas", { profile_id: REAL, text: "The river at dusk" }, s);
    assert.deepEqual([s.calls[1][3].content_profile_id, s.calls[1][3].production_mode, s.calls[1][4]], [REAL, "manual", [REAL]]);
  } finally { realFields = {}; }
});
test("auto approve is saved as an exact on or off, by someone who may approve", async () => {
  const s = setup();
  assert.deepEqual(await run("PUT", "/api/next/auto-approve", { profile_id: PRACTICE, on: true }, s), { ok: true, auto_approve: true });
  assert.deepEqual(s.calls, [["need", "production_configure"], ["need", "ideas_promote"], ["auto_approve", PRACTICE, true]]);
  for (const on of ["true", 1, null, undefined]) await assert.rejects(run("PUT", "/api/next/auto-approve", { profile_id: PRACTICE, on }, setup()), e => e.status === 400);
});
test("an idea on hold says so", async () => {
  await assert.rejects(approval({ row: waiting({ Candidate_Status: "On Hold" }) }).go(), e => e.status === 409 && /on hold/.test(e.message));
});
