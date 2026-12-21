import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { listSupabaseOpenProductionRequestRefsForIdea } from "./supabase-pipeline-reads.mjs";

const env = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock-only" };
const IDEA = "recIdea0000000001";

test("ownership refs use the Idea FK scope and transfer only the record id", async () => {
  const urls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = decodeURIComponent(String(url)); urls.push(href);
    if (href.includes("/idea_candidates?")) return new Response(JSON.stringify([{ id: "11111111-1111-4111-8111-111111111111" }]), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify([{ airtable_record_id: "recReq0000000001A" }, { airtable_record_id: "recReq0000000002B" }]), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    assert.deepEqual(await listSupabaseOpenProductionRequestRefsForIdea(env, IDEA), [{ id: "recReq0000000001A" }, { id: "recReq0000000002B" }]);
  } finally { globalThis.fetch = original; }
  const read = urls.find((u) => u.includes("/production_requests?"));
  assert.match(read, /idea_candidate_id=eq\.11111111-1111-4111-8111-111111111111/);
  assert.match(read, /request_status=in\.\(Draft,Ready,Submitted,Promoted\)/);
  assert.match(read, /select=airtable_record_id&/);
  assert.doesNotMatch(read, /master_assets|output_plan|variant_manifest/);
});

test("ownership refs stay unavailable (null), never empty, when the lookup fails", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("boom", { status: 500 });
  try { assert.equal(await listSupabaseOpenProductionRequestRefsForIdea(env, IDEA), null); } finally { globalThis.fetch = original; }
});

test("only count/ID callers use ownership refs; manifest-reading paths keep the full lookup", () => {
  const read = (f) => readFileSync(new URL("./" + f, import.meta.url), "utf8");
  const media = read("idea-candidate-media.mjs");
  assert.equal((media.match(/deps\.openRequests \|\| listSupabaseOpenProductionRequestRefsForIdea/g) || []).length, 4);
  const wf02 = read("worker-functions-02.mjs");
  // Draft creation / EZ ownership paths may read request fields: unchanged.
  assert.match(wf02, /listRequests:id=>listSupabaseOpenProductionRequestsForIdea\(env,id\)/);
  assert.match(wf02, /automaticEzExistingDraftId\(await listSupabaseOpenProductionRequestsForIdea\(env,ideaRecordId\),idea\)/);
  const wf04 = read("worker-functions-04.mjs");
  assert.match(wf04, /resolveReadyProductionRequest\(env,idea,\{f,linkedRecordIds,listSupabaseOpenProductionRequestsForIdea:listSupabaseOpenProductionRequestRefsForIdea,/);
  // Every injected consumer only compares ids / counts.
  for (const file of ["ready-production-delivery.mjs", "owner-photo-set-plan-4522.mjs"]) {
    const src = read(file);
    for (const m of src.matchAll(/const (\w+)\s*=\s*await listSupabaseOpenProductionRequestsForIdea\([^)]*\)[^;]*;/g)) {
      const name = m[1], after = src.slice(m.index + m[0].length, m.index + m[0].length + 900);
      const uses = [...after.matchAll(new RegExp("\\b" + name + "(\\[0\\]\\??)?\\.(\\w+)", "g"))].map((u) => u[2]);
      assert.ok(uses.every((u) => ["length", "id", "map", "some"].includes(u)), `${file} ${name} uses ${uses}`);
    }
  }
});
