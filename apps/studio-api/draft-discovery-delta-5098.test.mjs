import test from "node:test";
import assert from "node:assert/strict";
import { listSupabaseProductionRequestsByFormula, listSupabaseProductionRequestsByFormulaDelta } from "./supabase-pipeline-reads.mjs";
import { discoverAssetReadyProductionDraftsImpl, ASSET_READY_DRAFT_FORMULA } from "./ready-production-delivery.mjs";

const env = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock-only" };
const id = (n) => "recReq" + String(n).padStart(11, "0");
const row = (n, v) => ({
  id: "00000000-0000-4000-8000-" + String(n).padStart(12, "0"), airtable_record_id: id(n), production_request_id: "PR-" + n,
  organization_id: null, brand_id: null, idea_candidate_id: null, request_status: "Draft", requested_title: null,
  production_notes: "origin=autonomous", master_asset_status: "Ready", output_plan_status: "Ready", variant_status: "Ready",
  master_assets: [{ media_asset_record_id: "recMed" + n, big: "x".repeat(2000) }], output_plan: { v }, variant_manifest: { big: "y".repeat(3000) },
  production_job: null, publish_status: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-1" + (n % 9) + "T00:00:00Z",
  organizations: null, brands: null, idea_candidates: { airtable_record_id: "recIdea" + String(n).padStart(10, "0") },
  studio_row_version: v,
});

function mock(db) {
  const log = [];
  const fetch = async (url) => {
    const u = new URL(String(url)); const select = u.searchParams.get("select") || ""; const ids = u.searchParams.get("airtable_record_id");
    log.push({ select, ids, versioned: select.includes("studio_row_version") });
    let rows = [...db.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    if (ids) { const want = new Set(ids.slice(4, -1).split(",")); rows = rows.filter((r) => want.has(r.airtable_record_id)); }
    const out = rows.map((r) => {
      if (select.startsWith("airtable_record_id,studio_row_version,")) return { airtable_record_id: r.airtable_record_id, studio_row_version: r.studio_row_version, organizations: r.organizations, brands: r.brands, idea_candidates: r.idea_candidates };
      const { studio_row_version, ...rest } = r; return select.includes("studio_row_version") ? r : rest;
    });
    return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { fetch, log };
}
const memCache = () => { const m = new Map(); return { m, load: async (k) => m.has(k) ? JSON.parse(m.get(k)) : null, save: async (k, v) => { m.set(k, JSON.stringify(v)); return true; } }; };

test("delta discovery matches the original read and re-fetches only changed requests", async () => {
  const db = new Map([1, 2, 3, 4].map((n) => [id(n), row(n, 100 + n)]));
  const { fetch, log } = mock(db); const original = globalThis.fetch; globalThis.fetch = fetch;
  const cache = memCache();
  try {
    const plain = await listSupabaseProductionRequestsByFormula(env, ASSET_READY_DRAFT_FORMULA, { limit: 120 });
    log.length = 0;
    assert.deepEqual(await listSupabaseProductionRequestsByFormulaDelta(env, ASSET_READY_DRAFT_FORMULA, { limit: 120, cache }), plain);
    assert.equal(log.length, 1); assert.ok(log[0].versioned && log[0].select.includes("master_assets"));
    assert.match(log[0].select, /^id,airtable_record_id,/); // full REQUEST_SELECT
    log.length = 0;
    assert.deepEqual(await listSupabaseProductionRequestsByFormulaDelta(env, ASSET_READY_DRAFT_FORMULA, { limit: 120, cache }), plain);
    assert.equal(log.length, 1, "unchanged: narrow read only");
    assert.doesNotMatch(log[0].select, /master_assets|variant_manifest|output_plan/);
    db.set(id(2), { ...row(2, 999), output_plan: { changed: true } });
    log.length = 0;
    const after = await listSupabaseProductionRequestsByFormulaDelta(env, ASSET_READY_DRAFT_FORMULA, { limit: 120, cache });
    assert.deepEqual(after, await listSupabaseProductionRequestsByFormula(env, ASSET_READY_DRAFT_FORMULA, { limit: 120 }));
    assert.equal(log.filter((l) => l.ids).length, 1); assert.equal(log.find((l) => l.ids).ids, "in.(" + id(2) + ")");
  } finally { globalThis.fetch = original; }
});

test("delta discovery is unavailable (null) without a cache or on failure", async () => {
  assert.equal(await listSupabaseProductionRequestsByFormulaDelta(env, ASSET_READY_DRAFT_FORMULA, { limit: 120 }), null);
  const original = globalThis.fetch; globalThis.fetch = async () => new Response("boom", { status: 500 });
  try { assert.equal(await listSupabaseProductionRequestsByFormulaDelta(env, ASSET_READY_DRAFT_FORMULA, { limit: 120, cache: memCache() }), null); }
  finally { globalThis.fetch = original; }
});

test("discovery uses delta rows when available and the original read otherwise", async () => {
  const deps = (delta, calls) => ({
    studioSupabaseConfigured: () => true, studioWriteSource: () => "supabase",
    listSupabaseReadyAutomaticLibraryDrafts: async () => [], PRODUCTION_REQUEST_TABLE: "tbl",
    listRecords: async (_e, _t, o) => { calls.push(o.filterFormula); return [{ id: "recOriginal000001", fields: {} }]; },
    listDraftsDelta: delta,
  });
  let calls = [];
  assert.deepEqual((await discoverAssetReadyProductionDraftsImpl(env, {}, deps(async (_e, f, o) => { assert.equal(f, ASSET_READY_DRAFT_FORMULA); assert.equal(o.limit, 120); return [{ id: "recDelta000000001", fields: {} }]; }, calls))).map((r) => r.id), ["recDelta000000001"]);
  assert.equal(calls.length, 0);
  for (const delta of [async () => null, async () => { throw new Error("x"); }, null]) {
    calls = [];
    assert.deepEqual((await discoverAssetReadyProductionDraftsImpl(env, {}, deps(delta, calls))).map((r) => r.id), ["recOriginal000001"]);
    assert.deepEqual(calls, [ASSET_READY_DRAFT_FORMULA]);
  }
});

test("production_requests identity cannot be combined with a profile scope", async () => {
  const { scanDashboardOutputs } = await import("./home-dashboard-delta-scan.mjs");
  await assert.rejects(scanDashboardOutputs({ get: async () => [], scan: async () => [], basePath: "x?", select: "a", ownerPart: "", profileUuid: "p", cacheKey: "p", cache: null, identity: "airtable_record_id" }), /Invalid delta identity/);
});
