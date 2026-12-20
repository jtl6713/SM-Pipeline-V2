import test from "node:test";
import assert from "node:assert/strict";
import { listSupabaseDeskHealOutputs, resetSupabaseCircuitForTests } from "./supabase-pipeline-reads.mjs";

// #5098: desk heal discovery reuses unchanged lean rows by studio_row_version.
// Every result must equal the original read; only changed outputs are refetched.
const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "synthetic-test", STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase" };
const id = (n) => "recOUT" + String(n).padStart(11, "0");
const out = (n, v) => ({
  id: "00000000-0000-4000-8000-" + String(n).padStart(12, "0"), airtable_record_id: id(n), output_number: 2000 + n,
  platform: "Facebook", output_status: "Approved for Publishing", publish_status: "Pending", do_not_publish: false,
  auto_publish_enabled: true, scheduled_post_date: "2026-12-1" + (n % 9) + "T12:00:00Z", output_title: "Post " + n,
  error_messages: { Output_Notes: "n" + n, Big: "x".repeat(3000), v },
  content_items: { airtable_record_id: "recCONTENT" + String(n).padStart(7, "0"), content_number: n, content_title: "Content " + n },
  content_profiles: { airtable_record_id: "recPROFILE0000001" }, studio_row_version: v,
});
function mock(db) {
  const log = [];
  const fetch = async (url) => {
    const u = new URL(String(url)); const select = u.searchParams.get("select") || ""; const ids = u.searchParams.get("airtable_record_id");
    let rows = [...db.values()].sort((a, b) => b.output_number - a.output_number);
    if (ids) { const want = new Set(ids.slice(4, -1).split(",")); rows = rows.filter((r) => want.has(r.airtable_record_id)); }
    const limit = Number(u.searchParams.get("limit")) || rows.length; rows = rows.slice(0, limit);
    const narrow = select.startsWith("airtable_record_id,studio_row_version,");
    log.push({ narrow, ids, versioned: select.includes("studio_row_version"), limit });
    const body = rows.map((r) => {
      if (narrow) return { airtable_record_id: r.airtable_record_id, studio_row_version: r.studio_row_version, content_items: r.content_items, content_profiles: r.content_profiles };
      const { studio_row_version, ...rest } = r; return select.includes("studio_row_version") ? r : rest;
    });
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { fetch, log };
}
const memCache = () => { const m = new Map(); return { m, load: async (k) => m.has(k) ? JSON.parse(m.get(k)) : null, save: async (k, v) => { m.set(k, JSON.stringify(v)); return true; } }; };
const KIND = "approved_past_due_all";

test("desk heal discovery with row reuse equals the original read and refetches only changed outputs", async () => {
  resetSupabaseCircuitForTests();
  const db = new Map([1, 2, 3, 4, 5].map((n) => [id(n), out(n, 100 + n)]));
  const { fetch, log } = mock(db); const original = globalThis.fetch; globalThis.fetch = fetch;
  const rowCache = memCache();
  const plain = () => listSupabaseDeskHealOutputs(env, { kind: KIND, limit: 4, rowCache: null });
  const delta = () => listSupabaseDeskHealOutputs(env, { kind: KIND, limit: 4, rowCache });
  try {
    const p0 = await plain();
    assert.equal(p0.length, 4);
    log.length = 0;
    assert.deepEqual(await delta(), p0, "first call: full versioned read");
    assert.equal(log.length, 1); assert.ok(log[0].versioned && !log[0].narrow && log[0].limit === 4);
    assert.deepEqual([...rowCache.m.keys()], ["approved-past-due-all"]);
    log.length = 0;
    assert.deepEqual(await delta(), p0, "unchanged");
    assert.equal(log.length, 1); assert.ok(log[0].narrow && log[0].limit === 4);
    db.set(id(4), { ...out(4, 999), output_status: "Failed" });
    db.set(id(6), out(6, 106)); // a new candidate enters the top 4
    log.length = 0;
    const after = await delta();
    assert.deepEqual(after, await plain(), "after changes equals a fresh original read");
    assert.deepEqual(log.filter((l) => l.ids).map((l) => l.ids), ["in.(" + id(6) + "," + id(4) + ")"]);
  } finally { globalThis.fetch = original; resetSupabaseCircuitForTests(); }
});

test("publish-monitor discovery and broken caches keep the original read", async () => {
  resetSupabaseCircuitForTests();
  const db = new Map([1, 2].map((n) => [id(n), out(n, 100 + n)]));
  const { fetch, log } = mock(db); const original = globalThis.fetch; globalThis.fetch = fetch;
  try {
    const plain = await listSupabaseDeskHealOutputs(env, { kind: KIND, limit: 4, rowCache: null });
    const broken = { load: async () => { throw new Error("r2 down"); }, save: async () => { throw new Error("r2 down"); } };
    assert.deepEqual(await listSupabaseDeskHealOutputs(env, { kind: KIND, limit: 4, rowCache: broken }), plain);
    log.length = 0;
    const cache = memCache();
    await listSupabaseDeskHealOutputs(env, { kind: "ttd3_email", limit: 4, publishMonitorDiscoveryOnly: true, rowCache: cache });
    assert.equal(cache.m.size, 0); assert.ok(log.every((l) => !l.versioned));
  } finally { globalThis.fetch = original; resetSupabaseCircuitForTests(); }
});
