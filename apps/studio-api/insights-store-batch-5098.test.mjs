import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { studioInsightsUpsertObservation, studioInsightsUpsertObservationFieldsBatch } from "./worker-functions-02.mjs";
import { resetSupabaseCircuitForTests, studioUpsertSettingOnSupabase } from "./supabase-pipeline-reads.mjs";

// #5098: STUDIO_INSIGHTS_OBSERVATIONS_V1 is one ~2.7 MB settings row. The
// insights sweep now applies a sweep's observations with ONE store read and
// ONE save; the resulting store must equal sequential per-row upserts.
const env = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "synthetic-test" };
const ID = "recVTOjICiS7oERaz";
function settingsDb(initial) {
  let payload = { Setting_Name: "STUDIO_INSIGHTS_OBSERVATIONS_V1", Setting_Value: JSON.stringify(initial), Active: true, Notes: "n", source: "pipeline", Extra_Key: "kept" };
  const log = [], bytes = { n: 0 };
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url)); const method = init.method || "GET";
    if (!u.pathname.endsWith("/engagement_settings")) return new Response("[]", { status: 200 });
    const sansValue = (u.searchParams.get("select") || "").includes("payload:studio_setting_payload_sans_value");
    if (method === "PATCH") { log.push("PATCH"); payload = JSON.parse(init.body).payload; return new Response(null, { status: 204 }); }
    const { Setting_Value, ...rest } = payload;
    const body = JSON.stringify([{ airtable_record_id: ID, payload: sansValue ? rest : payload }]);
    log.push(sansValue ? "GET_SANS_VALUE" : "GET_FULL"); bytes.n += body.length;
    return new Response(body, { status: 200 });
  };
  return { fetch, log, bytes, store: () => JSON.parse(payload.Setting_Value), payload: () => payload };
}
const obs = (k, profile, at) => ({ Observation_Key: k, Profile: profile, Published_At: at, Metric: k.length });
const initial = { old1: { Observation_Key: "old1", Profile: "chicago", Published_At: "2026-01-01T00:00:00Z", Active: true } };
const batch = [obs("a", "chicago", "2026-12-01T00:00:00Z"), obs("b", "nyc", "2026-12-02T00:00:00Z"), obs("old1", "chicago", "2026-01-01T00:00:00Z"), obs("c", "chicago", "2026-12-03T00:00:00Z")];

test("batch upsert equals sequential upserts with one read and one save", async () => {
  const original = globalThis.fetch;
  try {
    resetSupabaseCircuitForTests();
    const seq = settingsDb(initial); globalThis.fetch = seq.fetch;
    for (const fields of batch) await studioInsightsUpsertObservation(env, fields);
    resetSupabaseCircuitForTests();
    const one = settingsDb(initial); globalThis.fetch = one.fetch;
    assert.deepEqual(await studioInsightsUpsertObservationFieldsBatch(env, batch), { upserted: 4 });
    assert.deepEqual(one.store(), seq.store());
    assert.deepEqual(one.payload(), seq.payload(), "other payload keys preserved identically");
    assert.deepEqual(one.log, ["GET_FULL", "GET_SANS_VALUE", "PATCH", "GET_SANS_VALUE"], "one full store read per batch");
    assert.equal(seq.log.filter((m) => m === "GET_FULL").length, 4, "sequential: one full read per row");
    assert.ok(one.bytes.n * 3 < seq.bytes.n, "batch transfers far fewer bytes");
    assert.deepEqual(await studioInsightsUpsertObservationFieldsBatch(env, []), { upserted: 0 });
  } finally { globalThis.fetch = original; resetSupabaseCircuitForTests(); }
});

test("the insights sweep collects observations and saves once, with per-row failure handling", () => {
  const src = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const s = src.indexOf("export async function studioSweepPublishedInsights");
  const sweep = src.slice(s, src.indexOf("/*__STUDIO_WORKER_END:studioSweepPublishedInsights__*/", s));
  assert.match(sweep, /collect: observationBatch,/);
  assert.equal((sweep.match(/studioInsightsUpsertObservationFieldsBatch\(env, observationBatch\)/g) || []).length, 1);
  assert.match(sweep, /for \(const \{ row, profile, attemptedAt \} of batchedRows\) \{\n\s+failed \+= 1;/);
  assert.match(sweep, /Insights_Next_Sync_At: retryAt/);
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.match(worker, /STUDIO_WORKER_EXTRACT:studioInsightsUpsertObservationFieldsBatch__/);
});

test("settings upsert returns the same row while never reading Setting_Value", async () => {
  const original = globalThis.fetch;
  try {
    resetSupabaseCircuitForTests();
    const db = settingsDb(initial); globalThis.fetch = db.fetch;
    const row = await studioUpsertSettingOnSupabase(env, "STUDIO_INSIGHTS_OBSERVATIONS_V1", "{\"x\":1}", "n2");
    assert.deepEqual(row, { id: ID, fields: db.payload() }, "returned row equals the stored row");
    assert.equal(row.fields.Setting_Value, "{\"x\":1}");
    assert.equal(row.fields.Extra_Key, "kept");
    assert.deepEqual(db.log, ["GET_SANS_VALUE", "PATCH", "GET_SANS_VALUE"]);
    const sql = readFileSync(new URL("./migrations/20261221_setting_payload_sans_value_5098.sql", import.meta.url), "utf8");
    assert.match(sql, /s\.payload - 'Setting_Value'/);
    assert.match(sql, /grant execute on function public\.studio_setting_payload_sans_value\(public\.engagement_settings\) to service_role;/);
    assert.match(sql, /revoke all on function public\.studio_setting_payload_sans_value\(public\.engagement_settings\) from public, anon, authenticated;/);
  } finally { globalThis.fetch = original; resetSupabaseCircuitForTests(); }
});
