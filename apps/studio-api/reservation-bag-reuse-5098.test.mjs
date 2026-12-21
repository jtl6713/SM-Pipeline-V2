import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { factorySupabaseReservationRows } from "./factory-supabase-approval.mjs";

const src = readFileSync(new URL("./factory-supabase-approval.mjs", import.meta.url), "utf8");
const FIELDS = eval(src.match(/const FACTORY_APPROVAL_SELECT = (\[[\s\S]*?\])\.join/)[1]);
const ID = "recbzkRN1wyWoBjOn", PROFILE = "11111111-1111-4111-8111-111111111111", CONTENT = "22222222-2222-4222-8222-222222222222";
const profile = { id: PROFILE, airtable_record_id: "recProfile0000001", market_name: "Chicago", platform_setup: { Timezone: "America/Chicago" } };
function makeRow(version, bagNote = "a") {
  const row = Object.fromEntries(FIELDS.map((f) => [f, null]));
  Object.assign(row, { id: "33333333-3333-4333-8333-333333333333", airtable_record_id: ID, output_number: 11129, content_item_id: CONTENT, content_item_airtable_id: "recContent0000001",
    content_profile_id: PROFILE, platform: "Instagram", output_status: "Approved for Publishing",
    error_messages: { Studio_3096_Historical_Qualification: { big: "q".repeat(80000), note: bagNote } }, selected_assets: { target_total_frames: 1, x: "s".repeat(5000) }, render_clip_list: [{ c: "r".repeat(2000) }] });
  return { row, version };
}
function mock(state) {
  const log = [];
  const rest = async (q) => {
    const u = new URL("https://x/" + q); const select = u.searchParams.get("select"); log.push(select);
    if (state.bumpOnLive && !select.startsWith("airtable_record_id,studio_row_version")) { /* live read sees v; then row changes */ }
    const { row, version } = state.current;
    const top = select.split(",");
    const out = {};
    if (select.startsWith("airtable_record_id,studio_row_version,")) {
      const cur = state.afterLive || state.current;
      return [{ airtable_record_id: ID, studio_row_version: cur.version, error_messages: cur.row.error_messages, selected_assets: cur.row.selected_assets, render_clip_list: cur.row.render_clip_list }];
    }
    for (const f of FIELDS) if (top.includes(f)) out[f] = row[f];
    out.reservation_content = { id: CONTENT, airtable_record_id: "recContent0000001", content_profile_id: PROFILE, reservation_profile: profile };
    out.reservation_direct_profile = profile;
    if (top.includes("studio_row_version")) out.studio_row_version = version;
    return [out];
  };
  return { rest, log };
}
const memCache = () => { const m = new Map(); return { m, load: async (k) => m.has(k) ? JSON.parse(m.get(k)) : null, save: async (k, v) => { m.set(k, JSON.stringify(v)); return true; } }; };
const env = {};
const plain = async (state) => factorySupabaseReservationRows(env, [ID], { rest: mock(state).rest, bagCache: null });

test("bag reuse returns exactly the original read and skips unchanged bags", async () => {
  const state = { current: makeRow(500) }, cache = memCache(), t0 = Date.parse("2026-12-20T16:00:00Z");
  const { rest, log } = mock(state);
  const original = await plain(state);
  assert.deepEqual(await factorySupabaseReservationRows(env, [ID], { rest, bagCache: cache, now: t0 }), original);
  assert.equal(log.length, 2); assert.doesNotMatch(log[0], /error_messages|selected_assets|render_clip_list/);
  log.length = 0;
  assert.deepEqual(await factorySupabaseReservationRows(env, [ID], { rest, bagCache: cache, now: t0 + 60000 }), original);
  assert.equal(log.length, 1, "unchanged: live read without bags only");
  assert.doesNotMatch(log[0], /error_messages/);
  // row updated: new version -> bags fetched again, result equals original read
  state.current = makeRow(501, "b"); log.length = 0;
  assert.deepEqual(await factorySupabaseReservationRows(env, [ID], { rest, bagCache: cache, now: t0 + 120000 }), await plain(state));
  assert.equal(log.length, 2);
  // stored bags expire after an hour
  log.length = 0;
  await factorySupabaseReservationRows(env, [ID], { rest, bagCache: cache, now: t0 + 120000 + 3600000 });
  assert.equal(log.length, 2);
});

test("a change between the two reads uses the original single full read", async () => {
  const state = { current: makeRow(700), afterLive: makeRow(701, "c") }, cache = memCache();
  const { rest, log } = mock(state);
  const result = await factorySupabaseReservationRows(env, [ID], { rest, bagCache: cache, now: Date.now() });
  assert.equal(log.length, 3); assert.match(log[2], /error_messages/); assert.doesNotMatch(log[2], /studio_row_version/);
  assert.deepEqual(result, await plain({ current: makeRow(700) }));
  assert.equal(cache.m.size, 0);
});

test("invalid version or stored mismatch never reuses bags", async () => {
  const state = { current: makeRow(0) }, cache = memCache(); const { rest, log } = mock(state);
  await factorySupabaseReservationRows(env, [ID], { rest, bagCache: cache, now: Date.now() });
  assert.equal(log.length, 2); assert.doesNotMatch(log[1], /studio_row_version/); // fell back to the original read
  cache.m.set(ID, JSON.stringify({ schema: 1, id: ID, version: 800, savedAt: Date.now(), bags: { error_messages: { stale: true }, selected_assets: null, render_clip_list: null } }));
  const s2 = { current: makeRow(801) }; const m2 = mock(s2);
  assert.deepEqual(await factorySupabaseReservationRows(env, [ID], { rest: m2.rest, bagCache: cache, now: Date.now() }), await plain(s2));
});

test("approval read reuses unchanged bags and returns exactly the original result", async () => {
  const { factorySupabaseApprovalRows } = await import("./factory-supabase-approval.mjs");
  const env2 = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock-only" };
  let current = makeRow(900); current.row.content_item_id = null;
  const log = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url)); const select = u.searchParams.get("select") || "";
    if (u.pathname.endsWith("/content_profiles")) {
      assert.equal(select, "id,airtable_record_id,market_name,tz_upper:platform_setup->Timezone,tz_lower:platform_setup->timezone");
      return Response.json([{ id: PROFILE, airtable_record_id: profile.airtable_record_id, market_name: "Chicago", tz_upper: null, tz_lower: "America/Denver" }]);
    }
    if (!u.pathname.endsWith("/platform_outputs")) return Response.json([]);
    log.push(select);
    if (select.startsWith("airtable_record_id,studio_row_version,")) return Response.json([{ airtable_record_id: ID, studio_row_version: current.version, error_messages: current.row.error_messages, selected_assets: current.row.selected_assets, render_clip_list: current.row.render_clip_list }]);
    const top = select.split(","); const out = {};
    for (const f of FIELDS) if (top.includes(f)) out[f] = current.row[f];
    if (top.includes("studio_row_version")) out.studio_row_version = current.version;
    return Response.json([out]);
  };
  try {
    const cache = memCache(), t0 = Date.parse("2026-12-20T17:00:00Z");
    const plainResult = await factorySupabaseApprovalRows(env2, [ID], { bagCache: null });
    log.length = 0;
    assert.deepEqual(await factorySupabaseApprovalRows(env2, [ID], { bagCache: cache, now: t0 }), plainResult);
    assert.equal(log.length, 2);
    log.length = 0;
    assert.deepEqual(await factorySupabaseApprovalRows(env2, [ID], { bagCache: cache, now: t0 + 60000 }), plainResult);
    assert.deepEqual(log.length, 1); assert.doesNotMatch(log[0], /error_messages|selected_assets|render_clip_list/);
    current = makeRow(901, "z"); current.row.content_item_id = null; log.length = 0;
    const changed = await factorySupabaseApprovalRows(env2, [ID], { bagCache: cache, now: t0 + 120000 });
    assert.deepEqual(changed, await factorySupabaseApprovalRows(env2, [ID], { bagCache: null }));
    assert.equal(changed.get(ID).row.error_messages.Studio_3096_Historical_Qualification.note, "z");
    assert.equal(changed.get(ID).profileTimeZone, "America/Denver", "projected lower-case key used when Timezone is null");
  } finally { globalThis.fetch = original; }
});
