import test from "node:test";
import assert from "node:assert/strict";
import { listSupabaseFactoryDeskPack, resetSupabaseCircuitForTests } from "./supabase-pipeline-reads.mjs";

// #5098: the Factory desk pack reuses unchanged management rows by
// studio_row_version. The pack must equal the original read on first load,
// unchanged reloads and after a change, refetching only changed outputs.
const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "synthetic-test" };
const PROFILE = "recPROFILE0000001";
const id = (n) => "recOUT" + String(n).padStart(11, "0");
const out = (n, v, status) => ({
  id: "00000000-0000-4000-8000-" + String(n).padStart(12, "0"), airtable_record_id: id(n), output_number: 1000 + n,
  platform: n % 2 ? "Instagram" : "Facebook", output_status: status, review_status: status === "Ready for Review" ? "Pending" : "Approved",
  do_not_publish: false, auto_publish_enabled: true, output_title: "Post " + n, created_at: "2026-12-01T00:00:00Z",
  error_messages: { Output_Notes: "n" + n, Big_Receipt: "x".repeat(4000), Rev: v },
  content_items: { airtable_record_id: "recCONTENT" + String(n).padStart(7, "0"), content_number: n, content_title: "Content " + n },
  content_profiles: { airtable_record_id: PROFILE }, studio_row_version: v,
});

function mock(db) {
  const log = [];
  const fetch = async (url) => {
    const u = new URL(String(url));
    const table = u.pathname.split("/").at(-1);
    if (table !== "platform_outputs") return new Response("[]", { status: 200 });
    const select = u.searchParams.get("select") || "";
    const ids = u.searchParams.get("airtable_record_id");
    const q = u.search;
    let rows = [...db.values()].sort((a, b) => b.output_number - a.output_number);
    if (q.includes("do_not_publish=eq.false")) rows = rows.filter((r) => !r.do_not_publish && r.output_status !== "Published");
    else if (q.includes("Ready%20for%20Review") || q.includes("Ready for Review")) rows = rows.filter((r) => r.output_status === "Ready for Review");
    else return new Response("[]", { status: 200 });
    if (ids) { const want = new Set(ids.slice(4, -1).split(",")); rows = rows.filter((r) => want.has(r.airtable_record_id)); }
    const limit = Number(u.searchParams.get("limit")) || rows.length; const offset = Number(u.searchParams.get("offset")) || 0;
    rows = rows.slice(offset, offset + limit);
    log.push({ list: q.includes("do_not_publish=eq.false") ? "outputs" : "review", narrow: select.startsWith("airtable_record_id,studio_row_version,"), ids, versioned: select.includes("studio_row_version") });
    const body = rows.map((r) => {
      if (select.startsWith("airtable_record_id,studio_row_version,")) return { airtable_record_id: r.airtable_record_id, studio_row_version: r.studio_row_version, content_items: r.content_items, content_profiles: r.content_profiles };
      const { studio_row_version, ...rest } = r; return select.includes("studio_row_version") ? r : rest;
    });
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { fetch, log };
}
const memCache = () => { const m = new Map(); return { load: async (k) => m.has(k) ? JSON.parse(m.get(k)) : null, save: async (k, v) => { m.set(k, JSON.stringify(v)); return true; } }; };
const plainPack = () => listSupabaseFactoryDeskPack(env, { outputLimit: 50, outputCache: null, reviewCache: null });

test("Factory desk pack with row reuse equals the original pack and refetches only changed outputs", async () => {
  resetSupabaseCircuitForTests();
  const db = new Map();
  for (let n = 1; n <= 6; n++) db.set(id(n), out(n, 100 + n, "Approved for Publishing"));
  for (let n = 7; n <= 9; n++) db.set(id(n), out(n, 100 + n, "Ready for Review"));
  const { fetch, log } = mock(db); const original = globalThis.fetch; globalThis.fetch = fetch;
  const outputCache = memCache(), reviewCache = memCache();
  const deltaPack = () => listSupabaseFactoryDeskPack(env, { outputLimit: 50, outputCache, reviewCache });
  try {
    const plain = await plainPack();
    assert.ok(plain.outputs.length >= 6, "fixture reaches the pack");
    log.length = 0;
    assert.deepEqual(await deltaPack(), plain, "first load: full versioned reads");
    assert.ok(log.every((l) => l.versioned && !l.narrow && !l.ids));
    log.length = 0;
    assert.deepEqual(await deltaPack(), plain, "unchanged reload");
    assert.equal(log.length, 2); assert.ok(log.every((l) => l.narrow), "narrow reads only");
    db.set(id(3), { ...out(3, 999, "Approved for Publishing"), output_title: "Changed" });
    db.set(id(8), { ...out(8, 998, "Ready for Review"), output_title: "Changed review" });
    log.length = 0;
    const after = await deltaPack();
    const plainAfter = await plainPack();
    assert.deepEqual(after, plainAfter, "after change equals a fresh original read");
    const fetched = log.filter((l) => l.ids && l.versioned);
    // Linked content retitled: output row version unchanged, embed re-read on the narrow scan.
    db.set(id(5), { ...db.get(id(5)), content_items: { ...db.get(id(5)).content_items, content_title: "Retitled" } });
    log.length = 0;
    const retitled = await deltaPack();
    assert.deepEqual(retitled, await plainPack(), "embed change visible without a full refetch");
    assert.equal(log.filter((l) => l.ids).length, 0);
    log.length = 0;
    await deltaPack();
    assert.deepEqual(fetched.map((l) => l.list + ":" + l.ids).sort(), ["outputs:in.(" + id(8) + "," + id(3) + ")", "review:in.(" + id(8) + ")"], "only the 2 changed outputs (row 8 is in both lists)");
  } finally { globalThis.fetch = original; resetSupabaseCircuitForTests(); }
});

test("without a row cache, or when the delta fails, the pack makes its original reads", async () => {
  resetSupabaseCircuitForTests();
  const db = new Map([[id(1), out(1, 101, "Approved for Publishing")], [id(2), out(2, 102, "Ready for Review")]]);
  const { fetch, log } = mock(db); const original = globalThis.fetch; globalThis.fetch = fetch;
  try {
    const plain = await plainPack();
    assert.ok(log.every((l) => !l.versioned && !l.narrow));
    const broken = { load: async () => { throw new Error("r2 down"); }, save: async () => { throw new Error("r2 down"); } };
    log.length = 0;
    assert.deepEqual(await listSupabaseFactoryDeskPack(env, { outputLimit: 50, outputCache: broken, reviewCache: broken }), plain);
  } finally { globalThis.fetch = original; resetSupabaseCircuitForTests(); }
});
