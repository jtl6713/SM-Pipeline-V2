import test from "node:test";
import assert from "node:assert/strict";
import { applyOwnerLongStoryHolds, ownerLongStoryHoldBlock, OWNER_LONG_STORIES, OWNER_LONG_STORY_HOLD_EXPIRES,
  OWNER_LONG_STORY_HOLD_REASON } from "./owner-long-story-hold-4874.mjs";
import { classifyAdminPublishingHold } from "./admin-publishing-holds.mjs";
import { pastDueProactiveArmPatch } from "./past-due-proactive-arm-heal.mjs";

const NOW = Date.parse("2026-12-24T20:00:00Z");
const ID = "recAaHfnehrJOcO6U";
const story = (id = ID, over = {}) => ({ airtable_record_id: id, output_number: OWNER_LONG_STORIES[id].number,
  platform: OWNER_LONG_STORIES[id].type.split(" ")[0], platform_output_type: OWNER_LONG_STORIES[id].type,
  output_status: "Approved for Publishing", review_status: "Approved", publish_status: "Ready to Schedule",
  publish_method: "Automated", render_status: "Rendered", do_not_publish: false, auto_publish_enabled: true,
  publish_hold_reason: null, publish_hold_set_at: null, test_run_id: null, published_at: null, platform_post_url: null,
  scheduled_post_date: "2027-01-11T00:40:00Z", updated_at: "2026-11-18T21:31:13.944Z", error_messages: {}, ...over });

function harness(rows, { race = false } = {}) {
  const objects = new Map(), patches = [];
  let etag = 0;
  const env = { STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k",
    STUDIO_MEDIA: {
      async get(key) { const o = objects.get(key); return o && { etag: o.etag, text: async () => o.body }; },
      async put(key, body) { const o = { body, etag: String(etag += 1) }; objects.set(key, o); return o; },
      async delete(key) { objects.delete(key); } } };
  const rest = async (_env, query, options) => {
    const id = /airtable_record_id=eq\.(\w+)/.exec(query)?.[1];
    if (options?.method === "PATCH") {
      if (race) return [];
      assert.match(query, /updated_at=eq\..*published_at=is\.null&publish_hold_set_at=is\.null/);
      patches.push({ id, body: options.body });
      Object.assign(rows.find((r) => r.airtable_record_id === id), options.body, { publish_hold_set_at: "2026-12-24T20:00:00Z" });
      return [{ airtable_record_id: id, do_not_publish: true }];
    }
    if (id) return rows.filter((r) => r.airtable_record_id === id).map((r) => ({ ...r }));
    return rows.filter((r) => !r.publish_hold_set_at && !r.published_at).map((r) => ({ airtable_record_id: r.airtable_record_id }));
  };
  return { env, rest, patches };
}

test("holds exactly the listed posts, once, each with its own reason", async () => {
  const rows = Object.keys(OWNER_LONG_STORIES).map((id) => story(id));
  const h = harness(rows);
  const first = await applyOwnerLongStoryHolds(h.env, { nowMs: NOW, rest: h.rest });
  assert.deepEqual(first.map((r) => r.outcome), ["held", "held", "held", "held", "held"]);
  assert.deepEqual(rows.map((r) => r.output_number).sort(), [10096, 10727, 10740, 10825, 9823]);
  assert.match(rows.find((r) => r.output_number === 9823).publish_hold_reason, /trash barrels/);
  assert.equal(rows.find((r) => r.output_number === 10740).publish_hold_reason, OWNER_LONG_STORY_HOLD_REASON);
  for (const row of rows) {
    assert.equal(row.do_not_publish, true);
    assert.equal(row.auto_publish_enabled, false);
    assert.equal(row.review_status, "Approved");
    assert.equal(row.scheduled_post_date, "2027-01-11T00:40:00Z");
  }
  assert.deepEqual(await applyOwnerLongStoryHolds(h.env, { nowMs: NOW, rest: h.rest }), []);
  assert.equal(h.patches.length, 5);
});

test("a hold the owner releases is never put back", async () => {
  const h = harness([story(ID, { publish_hold_set_at: "2026-12-24T20:00:00Z", publish_hold_released_at: "2026-12-26T00:00:00Z" })]);
  assert.deepEqual(await applyOwnerLongStoryHolds(h.env, { nowMs: NOW, rest: h.rest }), []);
  assert.equal(ownerLongStoryHoldBlock(story(ID, { publish_hold_set_at: "2026-12-24T20:00:00Z" })), "already_applied");
});

test("the owner can release it in Administration, with the reason shown", () => {
  const state = classifyAdminPublishingHold(story(ID, { do_not_publish: true, auto_publish_enabled: false,
    publish_hold_reason: OWNER_LONG_STORY_HOLD_REASON, publish_hold_source: "owner_short_version_review" }));
  assert.equal(state.releasable, true);
  assert.equal(state.reason, OWNER_LONG_STORY_HOLD_REASON);
});

test("the past-due repair pass leaves a held Story alone after its date", () => {
  for (const id of Object.keys(OWNER_LONG_STORIES)) {
    const held = story(id, { do_not_publish: true, auto_publish_enabled: false, publish_hold_reason: OWNER_LONG_STORY_HOLD_REASON });
    assert.equal(pastDueProactiveArmPatch(held, Date.parse("2027-02-01T00:00:00Z")) ?? null, null);
  }
});

test("other, sent or changed Stories are refused", async () => {
  assert.equal(ownerLongStoryHoldBlock({ ...story(), airtable_record_id: "recAAAAAAAAAAAAAA" }), "identity");
  assert.equal(ownerLongStoryHoldBlock(story(ID, { output_number: 1 })), "identity");
  assert.equal(ownerLongStoryHoldBlock(story(ID, { published_at: "2026-12-24T00:00:00Z" })), "sent");
  assert.equal(ownerLongStoryHoldBlock(story(ID, { publish_status: "Publishing" })), "sent");
  const h = harness([story()], { race: true });
  assert.equal((await applyOwnerLongStoryHolds(h.env, { nowMs: NOW, rest: h.rest }))[0].outcome, "changed_during_write");
});

test("the switch and the expiry stop it", async () => {
  const h = harness([story()]);
  assert.deepEqual(await applyOwnerLongStoryHolds({ ...h.env, STUDIO_OWNER_LONG_STORY_HOLD: "false" }, { nowMs: NOW, rest: h.rest }), []);
  assert.deepEqual(await applyOwnerLongStoryHolds(h.env, { nowMs: OWNER_LONG_STORY_HOLD_EXPIRES, rest: h.rest }), []);
});
