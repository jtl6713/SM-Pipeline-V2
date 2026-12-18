import test from "node:test";
import assert from "node:assert/strict";
import { resolveOutputProfileForSupabaseSync } from "./supabase-pipeline-reads.mjs";

const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "fake-key" };
const itemId = "recItem123456789";
const directId = "recProfile123456";
const otherId = "recDifferent1234";
const itemUuid = "11111111-1111-4111-8111-111111111111";
const profileUuid = "22222222-2222-4222-8222-222222222222";
const otherUuid = "33333333-3333-4333-8333-333333333333";
const item = {
  id: itemUuid, airtable_record_id: itemId, content_profile_id: profileUuid,
  content_profiles: { id: profileUuid, airtable_record_id: directId },
};
const record = { fields: { Content_Item: [itemId], Content_Profile: [directId] } };

async function run(t, { parent = [item], profile = [{ id: otherUuid }], input = record } = {}) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (href, options) => {
    const url = new URL(href);
    assert.equal(options.method, "GET");
    assert.equal(url.hostname, "example.supabase.co");
    requests.push(url);
    if (url.pathname.endsWith("/content_items")) {
      assert.equal(url.searchParams.get("airtable_record_id"), "eq." + itemId);
      assert.equal(url.searchParams.get("select"), "id,airtable_record_id,content_profile_id,content_profiles(id,airtable_record_id)");
      assert.equal(url.searchParams.get("limit"), "1");
      if (parent instanceof Error) throw parent;
      return Response.json(parent);
    }
    assert.equal(url.pathname, "/rest/v1/content_profiles");
    assert.equal(url.searchParams.get("airtable_record_id"), "eq." + directId);
    assert.equal(url.searchParams.get("limit"), "1");
    if (profile instanceof Error) throw profile;
    return Response.json(profile);
  });
  return { requests, result: await resolveOutputProfileForSupabaseSync(env, input) };
}

test("#5098 exact direct/profile FK embed eliminates one GET and preserves identity", async t => {
  const { requests, result } = await run(t);
  assert.equal(requests.length, 1);
  assert.deepEqual(result, {
    profileUuid, profileAirtableId: directId, contentUuidByAirtableId: new Map([[itemId, itemUuid]]),
  });
});

for (const [name, parent] of [
  ["different profile identity", [{ ...item, content_profiles: { id: profileUuid, airtable_record_id: otherId } }]],
  ["FK/embedded UUID mismatch", [{ ...item, content_profiles: { id: otherUuid, airtable_record_id: directId } }]],
  ["embedded UUID absent", [{ ...item, content_profiles: { airtable_record_id: directId } }]],
  ["null embed", [{ ...item, content_profiles: null }]],
  ["parent identity missing", [{ ...item, airtable_record_id: null }]],
  ["unexpected parent identity", [{ ...item, airtable_record_id: "recWrongItem" }]],
  ["multiple unexpected parent rows", [item, item]],
  ["missing parent", []],
  ["malformed response", null],
  ["parent unavailable", new Error("synthetic unavailable")],
]) {
  test("#5098 direct profile lookup preserved for " + name, async t => {
    const { requests, result } = await run(t, { parent });
    assert.equal(requests.length, 2);
    assert.equal(result.profileUuid, otherUuid);
    assert.equal(result.profileAirtableId, directId);
    if (Array.isArray(parent) && parent[0]?.id)
      assert.equal(result.contentUuidByAirtableId.get(itemId), itemUuid);
  });
}

test("#5098 verified inherited profile remains one GET without direct link", async t => {
  const { requests, result } = await run(t, { input: { fields: { Content_Item: [itemId] } } });
  assert.equal(requests.length, 1);
  assert.equal(result.profileUuid, profileUuid);
  assert.equal(result.profileAirtableId, directId);
});

test("#5098 sparse direct-only patch still resolves direct profile", async t => {
  const { requests, result } = await run(t, { input: { fields: { Content_Profile: [directId] } } });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].pathname, "/rest/v1/content_profiles");
  assert.equal(result.profileUuid, otherUuid);
  assert.equal(result.contentUuidByAirtableId.size, 0);
});

test("#5098 missing direct mapping retains existing parent fallback", async t => {
  const { requests, result } = await run(t, { parent: [{ ...item, content_profiles: { id: profileUuid, airtable_record_id: otherId } }], profile: [] });
  assert.equal(requests.length, 2);
  assert.equal(result.profileUuid, profileUuid);
  assert.equal(result.profileAirtableId, otherId);
});

test("#5098 failed authoritative direct profile request continues to reject", async t => {
  await assert.rejects(run(t, { parent: [], profile: new Error("synthetic failed direct lookup") }), /synthetic failed direct lookup/);
});
