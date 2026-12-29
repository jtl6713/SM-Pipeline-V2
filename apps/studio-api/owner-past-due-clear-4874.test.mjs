import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyOwnerPastDueClear, pastDueClearBlock, pastDueClearPatch, PAST_DUE_CLEAR_BLOCKED, PAST_DUE_CLEAR_EXPIRES, PAST_DUE_CLEAR_PLAN,
  PAST_DUE_CLEAR_RECEIPT, RELEASED_WORDING, wordingFor } from "./owner-past-due-clear-4874.mjs";
import { assessFreshSupabasePublish } from "./approved-publish-flow.mjs";

const NOW = Date.parse("2026-12-27T17:30:00Z"), ids = Object.keys(PAST_DUE_CLEAR_PLAN);
const PROFILE = "recT2rbKX3MF7cVFU", UUID = "3d0d5221-9e53-4513-972c-67b70963a97d";
const post = (id = ids[0], over = {}) => ({ airtable_record_id: id, output_number: PAST_DUE_CLEAR_PLAN[id].number, platform: "Instagram",
  platform_output_type: "Instagram Carousel", output_status: "Approved for Publishing", review_status: "Approved",
  publish_status: "Ready to Schedule", publish_method: "Automated", do_not_publish: false, auto_publish_enabled: false,
  published_at: null, platform_post_url: null, platform_publish_response: null, scheduled_post_date: PAST_DUE_CLEAR_PLAN[id].was,
  updated_at: "2026-12-21T02:34:52.906Z", publish_hold_reason: wordingFor(id), publish_hold_set_at: "2026-12-20T16:45:39Z",
  publish_hold_released_at: "2026-12-20T16:48:45Z", publish_hold_release_actor: "pipeline-native-gallery-4522",
  error_messages: { Publish_Hold_Reason: wordingFor(id), Auto_Publish_Enabled: false,
    Studio_Publish_Dispatch_Note: "past-due-arm: safety hold stays unpublished",
    SM_Factory_Supabase_Approval_Receipt: { request_id: "keep", scheduled_for: PAST_DUE_CLEAR_PLAN[id].was } }, ...over });
const entry = (row) => ({ row, profileId: PROFILE, profileUuid: UUID, profileTimeZone: "America/Chicago" });

function harness(rows, { neighbour = false, race = false, reserved = false } = {}) {
  const objects = new Map(), fence = new Set(), patches = [], refusals = []; let etag = 0;
  const env = { STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", STUDIO_MEDIA: {
    async get(key) { const o = objects.get(key); return o && { etag: o.etag, text: async () => o.body }; },
    async put(key, body) { const o = { body, etag: String(etag += 1) }; objects.set(key, o); return o; },
    async delete(key) { objects.delete(key); },
    async head(key) { return [...fence].some((id) => key.includes(id)) ? {} : null; } } };
  const rest = async (_env, query, options) => {
    const id = /airtable_record_id=eq\.(\w+)/.exec(query)?.[1], row = rows.find((r) => r.airtable_record_id === id);
    if (options?.method === "PATCH" && Object.keys(options.body).join() === "error_messages") {
      assert.match(query, /updated_at=eq\..*publish_hold_reason=eq\..*published_at=is\.null/);
      Object.assign(row, options.body); refusals.push(id); return [];
    }
    if (options?.method === "PATCH") {
      assert.match(query, /updated_at=eq\..*published_at=is\.null&platform_post_url=is\.null&do_not_publish=eq\.false&publish_hold_reason=eq\./);
      if (race) return [];
      Object.assign(row, options.body); patches.push(id); return [{ airtable_record_id: id }];
    }
    if (id) return [{ ...row }];
    if (query.includes("=neq.")) return neighbour ? [{}] : [];
    return rows.filter((r) => r.publish_hold_reason && !r.published_at)
      .map((r) => ({ airtable_record_id: r.airtable_record_id, publish_hold_reason: r.publish_hold_reason }));
  };
  const atomic = async (_env, args, steps) => {
    const plan = await steps.plan({ occupied_reservations: reserved
      ? [{ platform_output_record_id: "recOTHER", scheduled_iso: PAST_DUE_CLEAR_PLAN[args.platform_output_record_id].at }] : [] });
    await steps.write(plan, {}); assert.equal(await steps.verify(), plan.selectedIso); return {};
  };
  return { env, fence, patches, refusals, run: (at = NOW) => applyOwnerPastDueClear(env, { nowMs: at, rest, atomic,
    read: async (id) => entry({ ...rows.find((r) => r.airtable_record_id === id) }) }) };
}

const REPOST = [4999, 5023, 5030, 5036, 5199];
const THIRD = [4999, 5023, 5030, 5036, 5199, 5401, 10834, 10835, 10837, 11131, 11136, 11137, 11251, 11259, 11305, 11310, 11340, 11616, 11650, 11653, 11682, 11686, 11687, 11880, 13544, 13615, 13616, 13617];
test("the exact owner lists, in daytime, each naming its own hold", () => {
  const all = Object.values(PAST_DUE_CLEAR_PLAN), number = (a, b) => a - b;
  assert.deepEqual(all.filter((p) => !p.hold).map((p) => p.number).sort(number), [11811, 11921, 12924, 13169, 13173, 13378]);
  assert.deepEqual(all.filter((p) => p.hold).map((p) => p.number).sort(number), THIRD);
  for (const { at } of all) {
    const hour = (new Date(at).getUTCHours() + 18) % 24;
    assert.ok(hour >= 8 && hour <= 20 && Date.parse(at) <= Date.parse("2027-02-12T00:00:00Z"));
  }
});

test("the third list clears only its own hold and never a possible send", () => {
  for (const id of ids.filter((key) => PAST_DUE_CLEAR_PLAN[key].hold)) {
    assert.equal(pastDueClearBlock(post(id, { publish_hold_released_at: null }), NOW), null);
    assert.equal(pastDueClearBlock(post(id, { publish_hold_reason: RELEASED_WORDING }), NOW), "different_hold");
    for (const name of ["Platform_Post_ID", "YouTube_Video_ID", "FB_Slideshow_Meta_Video_ID", ...(PAST_DUE_CLEAR_PLAN[id].repost ? [] : ["Publish_Attempt_Count"])]) {
      const row = post(id); row.error_messages[name] = "1";
      assert.equal(pastDueClearBlock(row, NOW), "send_evidence");
    }
  }
});

test("an outright Facebook refusal may be sent again, any other error may not", () => {
  const id = ids.find((key) => PAST_DUE_CLEAR_PLAN[key].refused), row = post(id);
  Object.assign(row.error_messages, { Publish_Error_Stage: "FACEBOOK_STORY_RATE_LIMIT_368", Publish_Error_Message: "refused",
    Studio_Publish_Dispatch_Count: 2, Studio_Publish_Dispatch_At: "2026-11-13T21:43:13Z", Studio_Publish_Dispatch_Note: "armed" });
  assert.equal(pastDueClearBlock(row, NOW), null);
  assert.equal(pastDueClearPatch(entry(row), NOW).error_messages.Publish_Error_Stage, "");
  row.error_messages.Platform_Media_ID = "1"; assert.equal(pastDueClearBlock(row, NOW), "send_evidence");
  delete row.error_messages.Platform_Media_ID; row.error_messages.Publish_Error_Stage = "TIMEOUT";
  assert.equal(pastDueClearBlock(row, NOW), "send_evidence");
});

test("a prepared-only YouTube post and a refused Facebook upload may go, but only with that exact proof", () => {
  const yt = ids.find((key) => PAST_DUE_CLEAR_PLAN[key].prepared), fb = ids.find((key) => PAST_DUE_CLEAR_PLAN[key].uploadRefused);
  const a = post(yt); Object.assign(a.error_messages, { Publish_Attempt_Count: 1, YouTube_Upload_Status: "Ready" });
  assert.equal(pastDueClearBlock(a, NOW), null);
  assert.equal(pastDueClearPatch(entry(a), NOW).error_messages.Publish_Attempt_Count, 0);
  assert.equal(pastDueClearBlock({ ...a, error_messages: { ...a.error_messages, YouTube_Upload_Status: "Uploading" } }, NOW), "send_evidence");
  assert.equal(pastDueClearBlock({ ...a, error_messages: { ...a.error_messages, YouTube_Video_ID: "x" } }, NOW), "send_evidence");
  const b = post(fb); Object.assign(b.error_messages, { FB_Slideshow_Meta_Video_ID: "3655",
    FB_Slideshow_Error_Message: "FBS3 FBS3_UPLOAD failed. HTTP 400: Request processing failed" });
  assert.equal(pastDueClearBlock(b, NOW), null);
  const saved = pastDueClearPatch(entry(b), NOW).error_messages;
  assert.equal(saved.FB_Slideshow_Meta_Video_ID, ""); assert.equal(saved.FB_Slideshow_Status, "Video Ready");
  assert.equal(saved.Studio_Owner_Past_Due_Clear_20261227.refused_video_id, "3655");
  assert.equal(pastDueClearBlock({ ...b, error_messages: { ...b.error_messages, FB_Slideshow_Error_Message: "timeout" } }, NOW), "send_evidence");
  assert.equal(pastDueClearBlock({ ...b, error_messages: { ...b.error_messages, Platform_Post_ID: "1" } }, NOW), "send_evidence");
});

test("the publisher refuses each post today and accepts it at the new time", () => {
  for (const id of ids) {
    const row = post(id), at = Date.parse(PAST_DUE_CLEAR_PLAN[id].at) + 60000;
    const shape = (r) => ({ id, fields: { ...r.error_messages, Auto_Publish_Enabled: r.auto_publish_enabled, Review_Status: r.review_status,
      Output_Status: r.output_status, Publish_Status: r.publish_status, Scheduled_Post_Date: r.scheduled_post_date,
      Do_Not_Publish: r.do_not_publish, Platform: "YouTube", Platform_Output_Type: "YouTube Short", Render_Status: "Rendered",
      Final_File_URL: "https://drive.google.com/file/d/x/view", Output_Caption: "Caption" }, publish_hold_reason: r.publish_hold_reason });
    assert.equal(assessFreshSupabasePublish(shape(row), { nowMs: at }).reason, "retained_publish_hold");
    const after = assessFreshSupabasePublish(shape({ ...row, ...pastDueClearPatch(entry(row), NOW) }), { nowMs: at });
    assert.equal(after.eligible, true, after.reason);
  }
});

test("anything sent, changed or held for another reason is left alone", () => {
  const row = post(); assert.equal(pastDueClearBlock(row, NOW), null);
  const bag = row.error_messages;
  for (const [over, reason] of [
    [{ output_number: 1 }, "identity"], [{ scheduled_post_date: "2026-12-30T00:00:00Z" }, "date_changed"],
    [{ published_at: "2026-12-21T00:00:00Z" }, "sent"], [{ platform_post_url: "https://x" }, "sent"],
    [{ review_status: "Changes Requested" }, "not_approved"], [{ publish_status: "Publishing" }, "not_approved"],
    [{ do_not_publish: true }, "different_hold"], [{ publish_hold_reason: "Copyright" }, "different_hold"],
    [{ publish_hold_released_at: null }, "different_hold"], [{ publish_hold_release_actor: "system" }, "different_hold"],
    [{ error_messages: { ...bag, Publish_Hold_Reason: "Legal" } }, "different_hold"],
    [{ error_messages: { ...bag, IG_Story_Attempt_Count: 5 } }, "send_evidence"],
    [{ error_messages: { ...bag, Publish_Locked_By: "AP1" } }, "send_evidence"],
    [{ error_messages: { ...bag, Platform_Media_ID: "1" } }, "send_evidence"],
    [{ error_messages: { ...bag, Studio_Publish_Dispatch_Note: "dispatched" } }, "send_evidence"],
    [{ platform_publish_response: { id: 1 } }, "send_evidence"],
  ]) assert.equal(pastDueClearBlock({ ...row, ...over }, NOW), reason, JSON.stringify(over));
  assert.equal(pastDueClearBlock(row, Date.parse("2027-01-02T15:30:00Z")), "new_time_passed");
});

test("clears and moves every post once, two per run, then stops", async () => {
  const rows = ids.map((id) => post(id)), h = harness(rows);
  for (let i = 0; i < 40; i += 1) assert.ok((await h.run(NOW + i * 60000)).length <= 2);
  assert.deepEqual([...h.patches].sort(), [...ids].sort());
  for (const row of rows) {
    const { at } = PAST_DUE_CLEAR_PLAN[row.airtable_record_id];
    assert.equal(row.scheduled_post_date, at); assert.equal(row.studio_scheduled_at, at);
    assert.equal(row.publish_hold_reason, null); assert.equal(row.auto_publish_enabled, true);
    assert.equal("Publish_Hold_Reason" in row.error_messages, false);
    assert.equal(row.error_messages[PAST_DUE_CLEAR_RECEIPT].cleared_wording, wordingFor(row.airtable_record_id));
    assert.equal(row.error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_for, at);
    assert.equal(row.error_messages.SM_Factory_Supabase_Approval_Receipt.request_id, "keep");
    assert.equal(row.output_status, "Approved for Publishing");
  }
  assert.deepEqual(await h.run(NOW + 41 * 60000), []);
});

test("a busy slot, a started send or a concurrent change moves nothing", async () => {
  const id = ids[0];
  assert.equal((await harness([post(id)], { neighbour: true }).run())[0].outcome, "slot_taken");
  assert.match((await harness([post(id)], { reserved: true }).run())[0].error, /slot_reserved/);
  assert.match((await harness([post(id)], { race: true }).run())[0].error, /changed_during_write/);
  const h = harness([post(id)]); h.fence.add(id);
  assert.equal((await h.run())[0].outcome, "send_started"); assert.equal(h.patches.length, 0);
  assert.deepEqual(await harness([post(id)]).run(PAST_DUE_CLEAR_EXPIRES), []);
});

test("a refusal is saved once on the row and removed when the post moves", async () => {
  const id = ids[0], row = post(id), h = harness([row], { reserved: true });
  await h.run(); await h.run(NOW + 60000);
  assert.deepEqual(h.refusals, [id]); assert.match(row.error_messages[PAST_DUE_CLEAR_BLOCKED], /slot_reserved/);
  assert.equal(row.scheduled_post_date, PAST_DUE_CLEAR_PLAN[id].was); assert.equal(row.publish_hold_reason, RELEASED_WORDING);
  assert.equal(PAST_DUE_CLEAR_BLOCKED in pastDueClearPatch(entry(row), NOW).error_messages, false);
});

test("Ready to Publish is accepted, Failed is not", () => {
  assert.equal(pastDueClearBlock(post(ids[0], { publish_status: "Ready to Publish" }), NOW), null);
  assert.equal(pastDueClearBlock(post(ids[0], { publish_status: "Failed" }), NOW), "not_approved");
});

test("connected once to the scheduled worker", () => {
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.equal(worker.split("applyOwnerPastDueClear(env)").length, 2);
});

test("the four Reels the owner asked to repost start clean, but never over a saved Facebook id", () => {
  assert.deepEqual(ids.filter((id) => PAST_DUE_CLEAR_PLAN[id].repost).map((id) => PAST_DUE_CLEAR_PLAN[id].number).sort((a, b) => a - b), REPOST);
  const row = post(ids.find((id) => PAST_DUE_CLEAR_PLAN[id].repost), { publish_next_retry_at: "2099-01-01T00:00:00Z" });
  Object.assign(row.error_messages, { Publish_Attempt_Count: 1, Studio_Publish_Dispatch_Count: 2, Studio_Publish_Dispatch_At: "2026-11-14T00:49:38Z",
    Studio_Publish_Dispatch_Note: "past-due-arm: unverified prior dispatch stays fenced" });
  assert.equal(pastDueClearBlock(row, NOW), null);
  const patch = pastDueClearPatch(entry(row), NOW);
  assert.equal(patch.publish_next_retry_at, null); assert.equal(patch.publish_retry_eligible, true);
  assert.equal(patch.error_messages.Studio_Publish_Dispatch_Count, 0);
  assert.equal(patch.error_messages[PAST_DUE_CLEAR_RECEIPT].prior_dispatches, 2);
  row.error_messages.Platform_Post_ID = "1"; assert.equal(pastDueClearBlock(row, NOW), "send_evidence");
});
