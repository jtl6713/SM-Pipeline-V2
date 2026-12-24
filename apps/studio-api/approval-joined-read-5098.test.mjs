import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";

const src = readFileSync(new URL("./factory-supabase-approval.mjs", import.meta.url), "utf8");
const FIELDS = eval(src.match(/const FACTORY_APPROVAL_SELECT = (\[[\s\S]*?\])\.join/)[1]);
const ENV = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase",
  SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock-only" };
const SEPARATE = { ...ENV, STUDIO_3096_MAE_JOINED_READ_DISABLED: "true" };
const IDS = ["rec00000000000001", "rec00000000000002"];
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "11111111-1111-4111-8111-111111111112";
const C1 = "22222222-2222-4222-8222-222222222221", C2 = "22222222-2222-4222-8222-222222222222";
const profile = (id, n, zone) => ({ id, airtable_record_id: "recProfile000000" + n, market_name: "Chicago", tz_upper: zone, tz_lower: null });

function world() {
  const profiles = [profile(P1, 1, "America/Chicago"), profile(P2, 2, "America/Los_Angeles")];
  const contents = [
    { id: C1, content_profile_id: P1, airtable_record_id: "recContent0000001", production_request_id: null, voiceover_intent: "true", music_intent: null },
    { id: C2, content_profile_id: P2, airtable_record_id: "recContent0000002", production_request_id: null, voiceover_intent: null, music_intent: null },
  ];
  const outputs = IDS.map((id, i) => Object.assign(Object.fromEntries(FIELDS.map(f => [f, null])), {
    id: "33333333-3333-4333-8333-33333333333" + i, airtable_record_id: id, output_number: 100 + i,
    content_item_id: [C1, C2][i], content_profile_id: [P1, P2][i], platform: "Instagram",
    error_messages: { note: i }, selected_assets: { clips: [i] },
  }));
  return { profiles, contents, outputs };
}

function serve(t, data, { embeds = true } = {}) {
  const paths = [];
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async url => {
    const u = new URL(String(url)), table = u.pathname.split("/").at(-1), select = u.searchParams.get("select");
    paths.push(table);
    const wanted = key => String(u.searchParams.get(key)).match(/^in\.\((.*)\)$/)[1].split(",");
    if (table === "content_profiles") return Response.json(data.profiles.filter(p => wanted("id").includes(p.id)));
    if (table === "content_items") return Response.json(data.contents.filter(c => wanted("id").includes(c.id)));
    if (table !== "platform_outputs") throw Error("Unexpected read: " + table);
    const byId = (list, id) => list.find(x => x.id === id) || null;
    return Response.json(data.outputs.filter(o => wanted("airtable_record_id").includes(o.airtable_record_id)).map(o => {
      if (!embeds || !select.includes("approval_content:")) return o;
      const content = byId(data.contents, o.content_item_id);
      return { ...o,
        approval_content: content && { ...content, approval_profile: byId(data.profiles, content.content_profile_id) },
        approval_direct_profile: byId(data.profiles, o.content_profile_id) };
    }));
  };
  return paths;
}
const read = (env, ids = IDS) => factorySupabaseApprovalRows(env, ids, { bagCache: null });

test("one request returns exactly what the three separate reads returned", async t => {
  const paths = serve(t, world());
  const before = await read(SEPARATE);
  assert.deepEqual(paths.splice(0).sort(), ["content_items", "content_profiles", "platform_outputs"]);
  const after = await read(ENV);
  assert.deepEqual(paths, ["platform_outputs"]);
  assert.deepEqual(after, before);
  assert.equal(after.get(IDS[1]).profileTimeZone, "America/Los_Angeles");
  assert.deepEqual(Object.keys(after.get(IDS[0]).row), FIELDS, "the output row never carries its owners");
});

test("every check reads the owners again; nothing is remembered", async t => {
  const data = world();
  const paths = serve(t, data);
  await read(ENV, [IDS[0]]);
  data.profiles[0].tz_upper = "America/New_York";
  assert.equal((await read(ENV, [IDS[0]])).get(IDS[0]).profileTimeZone, "America/New_York");
  assert.equal(paths.length, 2);
});

test("outputs sharing one owner, and outputs without a Content Item, still match", async t => {
  const data = world();
  Object.assign(data.outputs[1], { content_item_id: C1, content_profile_id: P1 });
  serve(t, data);
  assert.deepEqual(await read(ENV), await read(SEPARATE));
  Object.assign(data.outputs[1], { content_item_id: null, content_profile_id: P2 });
  assert.deepEqual(await read(ENV), await read(SEPARATE));
  Object.assign(data.outputs[1], { content_item_id: C2, content_profile_id: null });
  assert.deepEqual(await read(ENV), await read(SEPARATE));
});

for (const [name, breakIt] of [
  ["missing Content Item", d => { d.contents.shift(); }],
  ["missing profile", d => { d.profiles.shift(); }],
  ["profile disagreement", d => { d.outputs[0].content_profile_id = P2; }],
  ["no owner at all", d => { Object.assign(d.outputs[0], { content_item_id: null, content_profile_id: null }); }],
  ["invalid profile identity", d => { d.profiles[0].airtable_record_id = "bad"; }],
]) {
  test("fails closed in both reads: " + name, async t => {
    const data = world(); breakIt(data); serve(t, data);
    const messages = [];
    for (const env of [SEPARATE, ENV]) await assert.rejects(read(env, [IDS[0]]), e => { messages.push(e.message); return true; });
    assert.equal(messages[0], messages[1]);
  });
}

test("an answer without the owner keys uses the separate reads", async t => {
  const paths = serve(t, world(), { embeds: false });
  assert.equal((await read(ENV)).size, 2);
  assert.deepEqual(paths.sort(), ["content_items", "content_profiles", "platform_outputs"]);
});
