import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run, validateBatch } from "./ideas-to-production.mjs";
import { airtableShapedIdeaFromSupabase } from "../../apps/studio-api/supabase-pipeline-reads.mjs";
import { ROLE_PERMISSIONS } from "../../apps/studio-api/worker.js";
import { productionRequestDefaultsFromIdea } from "../../apps/studio-api/worker-functions-02.mjs";
import { selectedVoIntentMatches } from "../../apps/studio-api/selected-voiceover-pending.mjs";

const batch = JSON.parse(readFileSync(new URL("../../deploy/ideas-to-production.json", import.meta.url), "utf8"));
const auth = { authorized: true, email: "owner@example.com", permissions: ROLE_PERMISSIONS.Owner,
  user: { record_id: batch.approved_by }, organization: { record_id: "recBBBBBBBBBBBBBB" } };
const PROFILE = "recCCCCCCCCCCCCCC";

function world(edit = () => {}, overrides = {}) {
  const rows = batch.ideas.map((i) => ({
    airtable_record_id: i.id, content_profile_id: "p1", candidate_title: i.title, idea_summary: "", status: "Generated",
    created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-23T04:30:56.656+00:00", production_mode: "automatic", production_source: "idea",
    payload: { Content_Profile: [PROFILE], Studio_Matched_Media_Assets: [...i.photos], Studio_Photo_Wait_Status: "Not Needed",
      Production_Content_Type: "Vertical Short Video", Production_Target_Platforms: ["Instagram", "TikTok", "YouTube", "Facebook"] },
  }));
  edit(rows);
  const calls = [];
  const rest = async (_env, path, options = {}) => {
    const row = rows.find((r) => path.includes(r.airtable_record_id));
    if (options.method !== "PATCH") return [structuredClone(row)];
    calls.push({ path, body: options.body });
    assert.match(path, /updated_at=eq\./, "save must be refused if the idea changed");
    Object.assign(row, structuredClone(options.body));
    return [structuredClone(row)];
  };
  const go = () => run({ batch, env: {}, rest, shape: airtableShapedIdeaFromSupabase, openRequests: async () => [],
    authorize: async () => auth, defaults: productionRequestDefaultsFromIdea, log: () => {}, ...overrides });
  return { rows, calls, go };
}

test("sends every approved idea with the request the Worker expects, and changes nothing else", async () => {
  const w = world();
  const before = structuredClone(w.rows);
  assert.equal(await w.go(), batch.ideas.length);
  assert.equal(w.calls.length, batch.ideas.length);
  w.calls.forEach((call, i) => {
    assert.deepEqual(Object.keys(call.body).sort(), ["payload", "updated_at"]);
    const { Studio_Selected_VO_Pending: intent, ...rest } = call.body.payload;
    assert.deepEqual(rest, before[i].payload);
    assert.ok(selectedVoIntentMatches(intent, auth, batch.ideas[i].photos, batch.ideas[i].id, PROFILE));
  });
});

test("running it twice sends nothing the second time", async () => {
  const w = world();
  await w.go();
  assert.equal(await w.go(), 0);
  assert.equal(w.calls.length, batch.ideas.length);
});

test("an idea with no saved platforms gets the standard four", async () => {
  const w = world((rows) => { delete rows[0].payload.Production_Target_Platforms; });
  assert.equal(await w.go(), batch.ideas.length);
  assert.deepEqual([...w.rows[0].payload.Production_Target_Platforms].sort(), ["Facebook", "Instagram", "TikTok", "YouTube"]);
});

const last = (rows) => rows.at(-1);
for (const [name, edit] of Object.entries({
  "changed photos": (r) => { last(r).payload.Studio_Matched_Media_Assets.reverse(); },
  "changed title": (r) => { last(r).candidate_title = "Other"; },
  "held idea": (r) => { last(r).payload.Studio_Hold_At = "2026-12-27T00:00:00Z"; },
  "waiting for photos": (r) => { last(r).payload.Studio_Photo_Wait_Status = "Waiting"; },
  "manual production": (r) => { last(r).production_mode = "manual"; },
  "existing request": (r) => { last(r).payload["Production Requests"] = ["recDDDDDDDDDDDDDD"]; },
  "promoted idea": (r) => { last(r).status = "Promoted"; },
  "retired platform": (r) => { last(r).payload.Production_Target_Platforms = ["Instagram", "Threads"]; },
})) {
  test(`one bad idea stops the whole batch: ${name}`, async () => {
    const w = world(edit);
    await assert.rejects(w.go());
    assert.equal(w.calls.length, 0);
  });
}

test("stops for an open request or an approver without permission", async () => {
  for (const o of [{ openRequests: async () => [{ id: "recDDDDDDDDDDDDDD" }] }, { openRequests: async () => null },
    { authorize: async () => ({ ...auth, permissions: ROLE_PERMISSIONS.Viewer }) },
    { authorize: async () => ({ ...auth, user: { record_id: "recEEEEEEEEEEEEEE" } }) }]) {
    const w = world(undefined, o);
    await assert.rejects(w.go());
    assert.equal(w.calls.length, 0);
  }
});

test("a failed save is not retried and stops the batch", async () => {
  let saves = 0;
  const w = world();
  await assert.rejects(run({ batch, env: {}, shape: airtableShapedIdeaFromSupabase, openRequests: async () => [], authorize: async () => auth,
    defaults: productionRequestDefaultsFromIdea, log: () => {},
    rest: async (_e, path, o = {}) => { if (o.method === "PATCH") { saves++; return []; } return [structuredClone(w.rows.find((r) => path.includes(r.airtable_record_id)))]; } }));
  assert.equal(saves, 1);
});

test("the approved list is valid", () => {
  validateBatch(batch);
  assert.throws(() => validateBatch({ ...batch, ideas: [batch.ideas[0], batch.ideas[0]] }));
  assert.throws(() => validateBatch({ ...batch, approval: "" }));
});
