import test from "node:test";
import assert from "node:assert/strict";
import { applyOwnerOutageMove, outageMoveBlock, outageMovePatch, waitingStampOnly, OUTAGE_MOVE_CANARY, OUTAGE_MOVE_CUTOFF,
  OUTAGE_MOVE_EXPIRES, OUTAGE_MOVE_PLAN, OUTAGE_MOVE_RECEIPT } from "./owner-outage-move-4874.mjs";
import { calendarPastDueMaeEvidence } from "./calendar-past-due-mae.mjs";

const NOW = Date.parse("2026-12-24T23:30:00Z");
const ids = Object.keys(OUTAGE_MOVE_PLAN);
const PROFILE = "recT2rbKX3MF7cVFU", UUID = "3d0d5221-9e53-4513-972c-67b70963a97d";
const post = (id = ids[0], over = {}) => ({ id: UUID, airtable_record_id: id, output_number: OUTAGE_MOVE_PLAN[id].number,
  content_profile_id: UUID, content_item_airtable_id: "recAAAAAAAAAAAAAA", platform: "YouTube", platform_output_type: "YouTube Short",
  output_status: "Approved for Publishing", review_status: "Approved", publish_status: "Ready to Publish",
  publish_method: "Automated", render_status: "Rendered", do_not_publish: false, auto_publish_enabled: true, test_run_id: null,
  published_at: null, platform_post_url: null, final_file_url: "https://drive.google.com/file/d/x/view",
  scheduled_post_date: "2026-12-26T12:00:00+00:00", studio_scheduled_at: null, updated_at: "2026-12-20T00:00:00Z",
  error_messages: { SM_Factory_Supabase_Approval_Receipt: { request_id: "keep", scheduled_for: "2026-12-26T12:00:00Z" } }, ...over });
const entry = (row) => ({ row, record: { id: row.airtable_record_id, fields: {} }, profileId: PROFILE, profileUuid: UUID,
  profileTimeZone: "America/Chicago" });

function harness(rows, { now = NOW, neighbour = false, race = false } = {}) {
  const objects = new Map(); let etag = 0; const patches = [], reservations = [];
  const env = { STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k",
    fence: new Set(), STUDIO_MEDIA: {
      async get(key) { const o = objects.get(key); return o && { etag: o.etag, text: async () => o.body }; },
      async put(key, body) { const o = { body, etag: String(etag += 1) }; objects.set(key, o); return o; },
      async delete(key) { objects.delete(key); },
      async head(key) { return [...env.fence].some((id) => key.includes(id)) ? {} : null; } } };
  const rest = async (_env, query, options) => {
    const id = /airtable_record_id=eq\.(\w+)/.exec(query)?.[1];
    const row = rows.find((r) => r.airtable_record_id === id);
    if (options?.method === "PATCH") {
      assert.match(query, /updated_at=eq\..*published_at=is\.null&platform_post_url=is\.null/);
      if (race) return [];
      Object.assign(row, options.body); patches.push({ id, body: options.body });
      return [{ airtable_record_id: id }];
    }
    if (id) return [{ ...row, receipt: row.error_messages[OUTAGE_MOVE_RECEIPT]?.scheduled_for }];
    if (query.includes("airtable_record_id=neq.")) return neighbour ? [{ airtable_record_id: "recZZZZZZZZZZZZZZ" }] : [];
    if (query.includes("owner_directive=eq.")) return rows.filter((r) => r.error_messages[OUTAGE_MOVE_RECEIPT])
      .slice(0, OUTAGE_MOVE_CANARY).map((r) => ({ planned_at: r.error_messages[OUTAGE_MOVE_RECEIPT].planned_at }));
    return rows.filter((r) => Date.parse(r.scheduled_post_date) < Date.parse(OUTAGE_MOVE_CUTOFF) && !r.published_at).map((r) => ({ ...r }));
  };
  const atomic = async (_env, args, steps) => {
    reservations.push(args);
    const plan = await steps.plan({ occupied_reservations: [] });
    const written = await steps.write(plan, {});
    assert.equal(await steps.verify(written, plan), plan.selectedIso);
    return { atomic_schedule: true };
  };
  const run = (at = now) => applyOwnerOutageMove(env, { nowMs: at, rest, atomic,
    read: async (id) => entry({ ...rows.find((r) => r.airtable_record_id === id) }) });
  return { env, run, patches, reservations };
}

test("the plan covers each post once, after the outage, in daytime hours", () => {
  assert.equal(ids.length, 334);
  assert.equal(new Set(Object.values(OUTAGE_MOVE_PLAN).map((p) => p.number)).size, 334);
  for (const { at } of Object.values(OUTAGE_MOVE_PLAN)) {
    assert.ok(Date.parse(at) > Date.parse(OUTAGE_MOVE_CUTOFF) && Date.parse(at) < Date.parse("2027-01-04T07:00:00Z"));
    // 06:00-22:10 local for every account's zone: never 07:00-11:00 UTC.
    const hour = new Date(at).getUTCHours();
    assert.ok(hour < 7 || hour >= 11, at);
  }
});

test("changes the date, slot, matching receipts and nothing creative", async () => {
  const row = post(), h = harness([row]);
  const [result] = await h.run();
  assert.equal(result.outcome, "moved");
  const at = OUTAGE_MOVE_PLAN[row.airtable_record_id].at, body = h.patches[0].body;
  assert.deepEqual(Object.keys(body).sort(), ["error_messages", "publish_status", "scheduled_post_date", "studio_scheduled_at",
    "updated_at", "youtube_scheduled_publish_at"]);
  assert.equal(body.scheduled_post_date, at);
  assert.equal(body.youtube_scheduled_publish_at, at);
  assert.equal(body.error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_for, at);
  assert.equal(body.error_messages.SM_Factory_Supabase_Approval_Receipt.request_id, "keep");
  assert.equal(h.reservations[0].platform_output_record_id, row.airtable_record_id);
  assert.deepEqual(await h.run(NOW + 60000), []);
});

test("sent, partly sent, failed, held or in-flight posts are left alone", () => {
  const block = (over) => outageMoveBlock(post(ids[0], over), NOW);
  assert.equal(block({}), null);
  assert.equal(block({ published_at: "2026-12-24T22:00:00Z" }), "sent");
  assert.equal(block({ publish_status: "Publishing" }), "in_progress");
  assert.equal(block({ do_not_publish: true }), "not_approved");
  assert.equal(block({ error_messages: { TikTok_Draft_Publish_ID: "v_1" } }), "partly_sent");
  assert.equal(block({ error_messages: { Platform_Media_ID: "2260515241540798" } }), "partly_sent");
  assert.equal(block({ error_messages: { Publish_Error_Stage: "FACEBOOK_STORY_RATE_LIMIT_368" } }), "saved_error");
  assert.equal(block({ scheduled_post_date: "2026-12-24T23:31:00Z" }), "due_now");
  assert.equal(block({ scheduled_post_date: "2026-12-24T22:30:00Z" }), null);
  assert.equal(block({ scheduled_post_date: "2026-12-29T12:00:00Z" }), "not_in_window");
  assert.equal(block({ output_number: 1 }), "identity");
});

test("clears only an approval-time waiting stamp and keeps a copy", () => {
  const stamp = (note, over = {}) => post(ids[0], { error_messages: { Studio_Publish_Dispatch_Count: 1,
    Studio_Publish_Dispatch_At: "2026-11-01T00:00:00Z", Studio_Publish_Dispatch_Note: note, ...over } });
  for (const note of ["", "held until 2026-12-26T12:00:00.000Z", "past-due-create:tiktok_ttd0:fail:Python TTD0 returned HTTP 530"]) {
    const bag = outageMovePatch(entry(stamp(note)), NOW).error_messages;
    assert.equal(bag.Studio_Publish_Dispatch_Count, 0);
    assert.equal(bag[OUTAGE_MOVE_RECEIPT].cleared_waiting_stamp.note, note);
  }
  for (const row of [stamp("target=FB-STORY-GRAPH | webhook=FAILED"), stamp("", { Publish_Attempt_Count: 1 }),
    stamp("", { Studio_Publish_Dispatch_Count: 2 }), stamp("", { Studio_Publish_Dispatch_At: "2026-12-26T12:00:00Z" })]) {
    assert.equal(waitingStampOnly(row), false);
    const bag = outageMovePatch(entry(row), NOW).error_messages;
    assert.equal(bag.Studio_Publish_Dispatch_Count, row.error_messages.Studio_Publish_Dispatch_Count);
  }
});

test("late-post recovery still works on a moved post", () => {
  const row = post(), moved = { ...row, ...outageMovePatch(entry(row), NOW) };
  assert.ok(calendarPastDueMaeEvidence(entry(moved), Date.parse(moved.scheduled_post_date) + 600000));
});

test("a started send, a taken slot or a concurrent change moves nothing", async () => {
  const late = post(ids[0], { scheduled_post_date: "2026-12-24T22:30:00+00:00" });
  const fenced = harness([late]); fenced.env.fence.add(late.airtable_record_id);
  assert.equal((await fenced.run())[0].outcome, "send_started");
  const taken = harness([post()], { neighbour: true });
  assert.equal((await taken.run())[0].outcome, "slot_taken");
  assert.equal(taken.reservations.length, 0);
  const raced = harness([post()], { race: true });
  assert.equal((await raced.run())[0].outcome, "error");
  assert.equal(fenced.patches.length + taken.patches.length + raced.patches.length, 0);
});

test("the first four settle before the rest, one per lane each minute", async () => {
  const rows = ids.slice(0, 12).map((id, i) => post(id, { platform: ["YouTube", "TikTok", "Facebook", "Instagram"][i % 4],
    content_profile_id: i < 6 ? UUID : "63c2e81b-0cd1-423d-a033-11366e69bdee" }));
  const h = harness(rows);
  assert.equal((await h.run()).length, 4);
  assert.deepEqual(await h.run(NOW + 60000), []);
  let at = NOW + 7 * 60000, total = 4;
  for (; total < 12 && at < NOW + 40 * 60000; at += 60000) {
    const lanes = await h.run(at);
    assert.ok(lanes.length <= 8);
    total += lanes.filter((r) => r.outcome === "moved").length;
  }
  assert.equal(total, 12);
});

test("started sends at the front never stop the posts behind them", async () => {
  const other = "63c2e81b-0cd1-423d-a033-11366e69bdee";
  const rows = ids.slice(0, 16).map((id, i) => post(id, { content_profile_id: i % 2 ? UUID : other,
    scheduled_post_date: i < 8 ? `2026-12-24T22:0${i}:00+00:00` : `2026-12-26T12:0${i - 8}:00+00:00` }));
  const h = harness(rows);
  for (const row of rows.slice(0, 8)) h.env.fence.add(row.airtable_record_id);
  for (let minute = 0; minute < 60; minute += 1) await h.run(NOW + minute * 60000);
  assert.deepEqual(h.patches.map((p) => p.id).sort(), rows.slice(8).map((r) => r.airtable_record_id).sort());
});

test("switch and expiry stop it", async () => {
  const h = harness([post()]);
  assert.deepEqual(await h.run(OUTAGE_MOVE_EXPIRES), []);
  h.env.STUDIO_OWNER_OUTAGE_MOVE = "false";
  assert.deepEqual(await h.run(), []);
});
