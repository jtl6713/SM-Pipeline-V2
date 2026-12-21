import test from "node:test";
import assert from "node:assert/strict";
import { topLevelSelectFields, readExactRowsReusingBags } from "./exact-row-bag-reuse-5098.mjs";
import { listSupabaseProductionRequestsByIds } from "./supabase-pipeline-reads.mjs";

const base = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock-only" };
const r2 = () => { const m = new Map(); return { m, get: async (k) => m.has(k) ? { text: async () => m.get(k) } : null, put: async (k, v) => { m.set(k, String(v)); } }; };
const key = (item) => item.includes(":") ? item.slice(0, item.indexOf(":")) : item.replace(/[!(].*$/, "");
const id = (n) => "recReq" + String(n).padStart(11, "0");
function dbRow(n, version, note = "a") {
  return { id: "00000000-0000-4000-8000-" + String(n).padStart(12, "0"), airtable_record_id: id(n), production_request_id: "PR-" + n,
    organization_id: null, brand_id: null, idea_candidate_id: null, request_status: "Draft", requested_title: "t" + n, production_notes: "n",
    master_asset_status: "Ready", output_plan_status: "Ready", variant_status: "Ready",
    master_assets: [{ media_asset_record_id: "recMed" + n, big: "m".repeat(3000), note }], output_plan: { p: note }, variant_manifest: { v: "v".repeat(4000) },
    production_job: { status: "idle" }, publish_status: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z",
    organizations: null, brands: null, idea_candidates: { airtable_record_id: "recIdea" + String(n).padStart(10, "0") }, studio_row_version: version };
}
function install(db) {
  const log = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url)); const select = u.searchParams.get("select"); const filter = u.searchParams.get("airtable_record_id");
    log.push(select);
    const want = filter.startsWith("eq.") ? [filter.slice(3)] : filter.slice(4, -1).split(",");
    const rows = want.filter((w) => db.has(w)).map((w) => Object.fromEntries(topLevelSelectFields(select).map((item) => [key(item), db.get(w)[key(item)]])));
    return Response.json(rows);
  };
  return { log, restore: () => { globalThis.fetch = original; } };
}

test("top-level select split keeps embeds whole", () => {
  assert.deepEqual(topLevelSelectFields("a,b(c,d(e)),f:g->h,i"), ["a", "b(c,d(e))", "f:g->h", "i"]);
});

test("request by-ID read equals the original read and skips unchanged bags", async () => {
  const db = new Map([[id(1), dbRow(1, 10)], [id(2), dbRow(2, 20)]]);
  const { log, restore } = install(db);
  try {
    const want = [id(1), id(2), id(9)];
    const plain = await listSupabaseProductionRequestsByIds(base, want);
    const env = { ...base, STUDIO_MEDIA: r2() };
    log.length = 0;
    assert.deepEqual(await listSupabaseProductionRequestsByIds(env, want), plain);
    assert.equal(log.length, 2);
    assert.doesNotMatch(log[0], /master_assets|variant_manifest|output_plan(?!_)/);
    log.length = 0;
    assert.deepEqual(await listSupabaseProductionRequestsByIds(env, want), plain);
    assert.equal(log.length, 1, "unchanged: one live read without bags");
    db.set(id(2), dbRow(2, 21, "changed")); log.length = 0;
    const after = await listSupabaseProductionRequestsByIds(env, want);
    assert.equal(log.length, 2); assert.match(log[1], /^airtable_record_id,studio_row_version,master_assets/);
    assert.deepEqual(after, await listSupabaseProductionRequestsByIds(base, want));
  } finally { restore(); }
});

test("version change between reads, invalid version or bad ids fall back (null)", async () => {
  const cache = { load: async () => null, save: async () => {} };
  let call = 0;
  const get = async (path) => {
    call++;
    if (call === 1) return [{ airtable_record_id: id(1), studio_row_version: 5, x: 1 }];
    return [{ airtable_record_id: id(1), studio_row_version: 6, big: {} }];
  };
  assert.equal(await readExactRowsReusingBags({ get, table: "t", ids: [id(1)], select: "airtable_record_id,x,big", bags: ["big"], cache, limit: 1 }), null);
  assert.equal(await readExactRowsReusingBags({ get: async () => [{ airtable_record_id: id(1), studio_row_version: 0 }], table: "t", ids: [id(1)], select: "airtable_record_id,big", bags: ["big"], cache, limit: 1 }), null);
  assert.equal(await readExactRowsReusingBags({ get, table: "t", ids: ["bad"], select: "airtable_record_id,big", bags: ["big"], cache, limit: 1 }), null);
  assert.equal(await readExactRowsReusingBags({ get, table: "t", ids: [id(1)], select: "airtable_record_id,big", bags: ["big"], cache: null, limit: 1 }), null);
});
