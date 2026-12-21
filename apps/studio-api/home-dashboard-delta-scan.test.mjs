import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { scanDashboardOutputs, makeDashboardRowCache, deltaSelectKey, DELTA_FULL_SCAN_MS, DELTA_COVERED_FULL_SCAN_MS, versionsCoverSelect } from "./home-dashboard-delta-scan.mjs";
import { strictDashboardScan } from "./home-dashboard-source.mjs";
import { overviewOffsetScan } from "./supabase-pipeline-reads.mjs";

const P = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SELECT = "airtable_record_id,content_profile_id,output_status,error_messages:studio_home_overview_error_messages,content_item_id,content_items!fk(id,production_requests!fk2(job_step))";
const OWNER = "content_item_id,content_items!fk(id,production_requests!fk2(job_step))";
const BASE = "platform_outputs?content_profile_id=eq." + P + "&test_run_id=is.null";
const rid = (n) => "rec" + String(n).padStart(14, "0");

function topFields(select) {
  const out = []; let depth = 0, cur = "";
  for (const ch of select) {
    if (ch === "(") depth++; else if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map((f) => { const head = f.split("(")[0]; const [alias, src] = head.includes(":") ? head.split(":") : [head, head]; return { key: alias.split("!")[0], src: src.split("!")[0] }; });
}

/** Minimal PostgREST stand-in: keyset paging, in.() filter, projection, byte meter. */
function fakeDb({ versioned = true } = {}) {
  const rows = new Map();
  const db = { rows, bytes: 0, fullSelectRows: 0, requests: [] };
  db.put = (n, patch = {}) => {
    const id = rid(n), prev = rows.get(id);
    rows.set(id, { airtable_record_id: id, content_profile_id: P, output_status: "Rendered", studio_home_overview_error_messages: { note: "x".repeat(200) }, content_item_id: "c" + n, content_items: { id: "c" + n, production_requests: { job_step: "render" } }, ...prev, ...patch, studio_row_version: (prev?.studio_row_version ?? 100 + n) + (prev ? 1 : 0) });
  };
  db.get = async (path) => {
    db.requests.push(path);
    const q = new URLSearchParams(path.slice(path.indexOf("?") + 1));
    const select = q.get("select");
    if (!versioned && select.includes("studio_row_version")) throw new Error("column platform_outputs.studio_row_version does not exist");
    let list = [...rows.values()].sort((a, b) => a.airtable_record_id.localeCompare(b.airtable_record_id));
    const f = q.get("airtable_record_id");
    if (f?.startsWith("gt.")) list = list.filter((r) => r.airtable_record_id > f.slice(3));
    if (f?.startsWith("in.(")) { const ids = new Set(f.slice(4, -1).split(",")); list = list.filter((r) => ids.has(r.airtable_record_id)); }
    if (q.get("order")?.startsWith("output_number.desc")) list.sort((a, b) => (b.output_number ?? -1) - (a.output_number ?? -1) || a.airtable_record_id.localeCompare(b.airtable_record_id));
    const offset = Number(q.get("offset") || 0);
    list = list.slice(offset, offset + Number(q.get("limit")));
    const fields = topFields(select);
    const page = list.map((r) => Object.fromEntries(fields.map(({ key, src }) => [key, structuredClone(r[src] ?? r[key] ?? null)])));
    if (select.includes("output_status")) db.fullSelectRows += page.length;
    db.bytes += JSON.stringify(page).length;
    return page;
  };
  return db;
}

function memoryCache() {
  const store = new Map();
  return { store, load: async (k) => (store.has(k) ? JSON.parse(store.get(k)) : null), save: async (k, v) => { store.set(k, JSON.stringify(v)); return true; } };
}

const scan = (db, cache, now) => scanDashboardOutputs({ get: db.get, scan: strictDashboardScan, basePath: BASE, select: SELECT, ownerPart: OWNER, profileUuid: P, cache, now });
const truth = (db) => strictDashboardScan(db.get, BASE + "&select=" + SELECT, { profileUuid: P });

test("without a cache the scan is the ordinary full scan", async () => {
  const db = fakeDb(); for (let n = 1; n <= 5; n++) db.put(n);
  const result = await scan(db, null, 1e12);
  assert.equal(result.mode, "full_disabled");
  assert.deepEqual(result.rows, await truth(db));
  assert.ok(db.requests.every((p) => !p.includes("studio_row_version")));
});

test("unchanged rows are reused: no full-column reads and identical rows", async () => {
  const db = fakeDb(), cache = memoryCache(); for (let n = 1; n <= 300; n++) db.put(n);
  const first = await scan(db, cache, 1e12);
  assert.equal(first.mode, "full_refresh");
  assert.ok(first.rows.every((r) => !("studio_row_version" in r)));
  db.bytes = 0; db.fullSelectRows = 0;
  const second = await scan(db, cache, 1e12 + 300000);
  assert.equal(second.mode, "delta");
  assert.equal(second.fetched, 0);
  assert.equal(db.fullSelectRows, 0);
  const deltaBytes = db.bytes;
  assert.deepEqual(second.rows, await truth(db));
  assert.ok(deltaBytes < db.bytes - deltaBytes, "narrow read must be smaller than a full read");
});

test("changed, new, removed and embed-only changes match a full rescan exactly", async () => {
  const db = fakeDb(), cache = memoryCache(); for (let n = 1; n <= 20; n++) db.put(n);
  await scan(db, cache, 1e12);
  db.put(3, { output_status: "Failed", studio_home_overview_error_messages: { Render_Error: "boom" } });
  db.put(21);
  db.rows.delete(rid(7));
  // Ownership/job evidence changes without touching the output row version.
  db.rows.get(rid(9)).content_items = { id: "c9", production_requests: { job_step: "done" } };
  db.fullSelectRows = 0;
  const result = await scan(db, cache, 1e12 + 300000);
  assert.equal(result.mode, "delta");
  assert.equal(result.fetched, 2);
  assert.equal(db.fullSelectRows, 2);
  assert.deepEqual(result.rows, await truth(db));
  assert.equal(result.rows.find((r) => r.airtable_record_id === rid(9)).content_items.production_requests.job_step, "done");
  // The saved cache carries the changes forward to the next cycle.
  db.fullSelectRows = 0;
  const next = await scan(db, cache, 1e12 + 600000);
  assert.equal(next.fetched, 0);
  assert.deepEqual(next.rows, await truth(db));
});

test("a full rescan is forced every six hours when versions cover the select, and on any select change", async () => {
  const db = fakeDb(), cache = memoryCache(); for (let n = 1; n <= 4; n++) db.put(n);
  assert.equal(versionsCoverSelect(SELECT, OWNER), true);
  await scan(db, cache, 1e12);
  await scan(db, cache, 1e12 + 300000); // delta, keeps original savedAt
  assert.equal((await scan(db, cache, 1e12 + DELTA_FULL_SCAN_MS)).mode, "delta");
  assert.equal((await scan(db, cache, 1e12 + DELTA_COVERED_FULL_SCAN_MS - 1)).mode, "delta");
  assert.equal((await scan(db, cache, 1e12 + DELTA_COVERED_FULL_SCAN_MS)).mode, "full_refresh");
  const other = await scanDashboardOutputs({ get: db.get, scan: strictDashboardScan, basePath: BASE, select: SELECT + ",format", ownerPart: OWNER, profileUuid: P, cache, now: 1e12 + DELTA_COVERED_FULL_SCAN_MS + 1000 });
  assert.equal(other.mode, "full_refresh");
  assert.notEqual(deltaSelectKey(SELECT), deltaSelectKey(SELECT + ",format"));
});

test("missing version field falls back to the plain full scan", async () => {
  const db = fakeDb({ versioned: false }), cache = memoryCache(); for (let n = 1; n <= 4; n++) db.put(n);
  const result = await scan(db, cache, 1e12);
  assert.equal(result.mode, "full_unversioned");
  assert.deepEqual(result.rows, await truth(db));
  assert.equal(cache.store.size, 0);
});

test("corrupt, foreign or future cache entries are never trusted", async () => {
  const db = fakeDb(); for (let n = 1; n <= 4; n++) db.put(n);
  for (const bad of [{ schema: 2 }, { schema: 1, profileUuid: OTHER }, "not json",
    { schema: 1, profileUuid: P, selectKey: deltaSelectKey(SELECT), savedAt: 2e12, rows: [] },
    { schema: 1, profileUuid: P, selectKey: deltaSelectKey(SELECT), savedAt: 1e12, rows: [{ airtable_record_id: rid(1), content_profile_id: OTHER, studio_row_version: 1 }] }]) {
    const cache = memoryCache(); cache.store.set(P, typeof bad === "string" ? bad : JSON.stringify(bad));
    cache.load = async (k) => { try { return JSON.parse(cache.store.get(k)); } catch { return null; } };
    const result = await scan(db, cache, 1e12 + 1000);
    assert.equal(result.mode, "full_refresh");
    assert.deepEqual(result.rows, await truth(db));
  }
});

test("a delta page with a foreign or unrequested row fails closed", async () => {
  const db = fakeDb(), cache = memoryCache(); for (let n = 1; n <= 4; n++) db.put(n);
  await scan(db, cache, 1e12);
  db.put(2);
  const realGet = db.get;
  db.get = async (path) => {
    const page = await realGet(path);
    return path.includes("in.(") ? page.map((r) => ({ ...r, content_profile_id: OTHER })) : page;
  };
  await assert.rejects(scan(db, cache, 1e12 + 1000), /Invalid dashboard delta row identity/);
});

test("R2 cache binding: disabled by flag or missing binding, and never throws", async () => {
  assert.equal(makeDashboardRowCache({}), null);
  const bucket = { get: async () => { throw new Error("r2 down"); }, put: async () => { throw new Error("r2 down"); } };
  assert.equal(makeDashboardRowCache({ STUDIO_MEDIA: bucket, STUDIO_HOME_DELTA_SCAN: "false" }), null);
  const cache = makeDashboardRowCache({ STUDIO_MEDIA: bucket });
  assert.equal(await cache.load(P), null);
  assert.equal(await cache.save(P, {}), false);
});

test("Home dashboard source uses the delta scan with the full open filter and owner embed", () => {
  const src = fs.readFileSync(new URL("./home-dashboard-source.mjs", import.meta.url), "utf8");
  assert.match(src, /scanDashboardOutputs\(\{get,scan:strictDashboardScan,basePath:'platform_outputs\?'\+scope\+'&test_run_id=is\.null&or=\(output_status\.is\.null,output_status\.neq\.Published\)&or=\(publish_status\.is\.null,publish_status\.neq\.Published\)'/);
  assert.match(src, /ownerPart:selectedOutputFields===outputSelect\?legacyOwnerEmbed:'content_item_id,'\+ownerSelect/);
  const sql = fs.readFileSync(new URL("./migrations/20261220_home_delta_row_version_5098.sql", import.meta.url), "utf8");
  assert.match(sql, /grant execute on function public\.studio_row_version\(public\.platform_outputs\) to service_role/);
  assert.doesNotMatch(sql, /alter table|create trigger/i);
});

const V1_SELECT = "airtable_record_id,output_number,content_profile_id,output_status,error_messages:studio_home_overview_error_messages,created_at";
const v1Scan = (db, cache, now) => scanDashboardOutputs({ get: db.get, scan: (get, path) => overviewOffsetScan(get, path, { outCeiling: 10000 }), basePath: BASE, select: V1_SELECT, ownerPart: "", profileUuid: P, cache, now });
const v1Truth = (db) => overviewOffsetScan(db.get, BASE + "&select=" + V1_SELECT, { outCeiling: 10000 });

test("v1 overview: delta keeps the original output_number order across pages and changes", async () => {
  const db = fakeDb(), cache = memoryCache();
  for (let n = 1; n <= 600; n++) db.put(n, { output_number: (n * 37) % 613 });
  assert.equal((await v1Scan(db, cache, 1e12)).mode, "full_refresh");
  db.put(5, { output_number: 9999, output_status: "Failed" });
  db.put(601, { output_number: 1 });
  db.rows.delete(rid(400));
  db.fullSelectRows = 0;
  const result = await v1Scan(db, cache, 1e12 + 60000);
  assert.equal(result.mode, "delta");
  assert.equal(result.fetched, 2);
  assert.equal(db.fullSelectRows, 2);
  assert.deepEqual(result.rows, await v1Truth(db));
  assert.equal(result.rows[0].airtable_record_id, rid(5));
  assert.ok(db.requests.some((p) => p.includes("select=airtable_record_id,content_profile_id,studio_row_version&order=output_number.desc")));
});

test("v1 overview ceiling still fails closed", async () => {
  const db = fakeDb(); for (let n = 1; n <= 5; n++) db.put(n, { output_number: n });
  await assert.rejects(overviewOffsetScan(db.get, BASE + "&select=" + V1_SELECT, { outCeiling: 5 }), /exceeded complete-scan safety ceiling/);
});

test("cache namespaces keep the Home and overview caches apart", async () => {
  const keys = [];
  const bucket = { get: async (k) => { keys.push(k); return null; }, put: async (k) => { keys.push(k); return {}; } };
  await makeDashboardRowCache({ STUDIO_MEDIA: bucket }).load(P);
  await makeDashboardRowCache({ STUDIO_MEDIA: bucket }, "overview").load(P);
  assert.deepEqual(keys, ["studio-home-delta-5098/v1/" + P + ".json", "studio-home-delta-5098/v1/overview/" + P + ".json"]);
  assert.throws(() => makeDashboardRowCache({ STUDIO_MEDIA: bucket }, "../x"), /namespace/);
});

test("v1 overview pack uses the delta scan only outside frozen audit observations", () => {
  const src = fs.readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  assert.match(src, /const overviewRowCache = observation \? null : makeDashboardRowCache\(env, "overview"\);/);
  assert.match(src, /if\(!observation\)\{[\s\S]{0,200}scanDashboardOutputs\(\{[\s\S]{0,400}basePath:`platform_outputs\?content_profile_id=eq\.\$\{uuid\}&\$\{openOutputFilter\}`,\s*select:OVERVIEW_OUTPUT_SELECT,ownerPart:"",profileUuid:uuid,cache:overviewRowCache/);
  assert.match(src, /listSupabaseExceptionObservationPage\(env,observation,\{scope:"home",profileId,offset,limit,signal\}\)/);
});

test("an embed the versions do not cover keeps the hourly full rescan", async () => {
  const db = fakeDb(), cache = memoryCache(); for (let n = 1; n <= 4; n++) db.put(n);
  const run = (now) => scanDashboardOutputs({ get: db.get, scan: strictDashboardScan, basePath: BASE, select: SELECT, ownerPart: "content_item_id", profileUuid: P, cache, now });
  assert.equal(versionsCoverSelect(SELECT, "content_item_id"), false);
  await run(1e12);
  assert.equal((await run(1e12 + DELTA_FULL_SCAN_MS - 1)).mode, "delta");
  assert.equal((await run(1e12 + DELTA_FULL_SCAN_MS)).mode, "full_refresh");
});

test("version coverage requires every select embed verbatim in ownerPart and every owner table versioned", () => {
  const src = fs.readFileSync(new URL("./home-dashboard-source.mjs", import.meta.url), "utf8");
  const outputSelect = src.match(/const outputSelect='([^']*)'/)[1], ownerSelect = src.match(/const ownerSelect='([^']*)'/)[1];
  const versions = "studio_owner_versions:content_items!platform_outputs_content_item_id_fkey(studio_row_version,production_requests!content_items_production_request_id_fkey(studio_row_version,idea_candidates!production_requests_idea_candidate_id_fkey(studio_row_version)))";
  assert.equal(versionsCoverSelect("airtable_record_id,output_status,error_messages:studio_home_dashboard_error_messages", ""), true, "row-only select");
  assert.equal(versionsCoverSelect(outputSelect, "content_items(airtable_record_id,content_number,content_title)"), true, "Home legacy");
  assert.equal(versionsCoverSelect("airtable_record_id,content_item_id," + ownerSelect, "content_item_id," + ownerSelect, versions), true, "Home owner mode");
  assert.equal(versionsCoverSelect("a,content_items(x,y)", "content_items(x)"), false, "narrower owner embed");
  assert.equal(versionsCoverSelect("a,content_items(x),brands(z)", "content_items(x)"), false, "extra embed");
  assert.equal(versionsCoverSelect("a,content_items(x,brands(z))", "content_items(x,brands(z))", "v:content_items(studio_row_version)"), false, "unversioned owner table");
});
