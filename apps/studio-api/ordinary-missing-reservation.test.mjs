import test from "node:test";
import assert from "node:assert/strict";
import { ordinaryMissingReservationEligible, commitOrdinaryMissingReservation, scheduleMissClass } from "./ordinary-missing-reservation.mjs";
import { freshVideoEntryGate } from "./staged-fresh-video-policy.mjs";
import { runStagedFreshVideoPublish } from "./staged-fresh-video-publish.mjs";

const due = "2026-11-29T08:31:00.000Z";
const late = Date.parse(due) + 2 * 86400000;
const id = "recAAAAAAAAAAAAAA";
const profile = "recBBBBBBBBBBBBBB";
const actor = "recCCCCCCCCCCCCCC";
const parent = "recDDDDDDDDDDDDDD";
const outputUuid = "22222222-2222-4222-8222-222222222222";
const profileUuid = "11111111-1111-4111-8111-111111111111";

function entry() {
  const approval = {
    authority: "supabase", scheduled: true, published: false, output_record_id: id,
    profile_record_id: profile, output_number: 9, request_id: "original",
    approved_at: "2026-11-29T06:30:00Z", scheduled_for: due, scheduled_timezone: "America/Chicago",
    actor_provenance: "authenticated_factory_submission", approval_actor_record_id: actor,
  };
  const row = {
    id: outputUuid, airtable_record_id: id, output_number: 9, content_item_airtable_id: parent,
    platform: "YouTube", platform_output_type: "YouTube Short", render_status: "Rendered",
    final_file_url: "https://media.example/video.mp4", publish_method: "Automated",
    do_not_publish: false, auto_publish_enabled: true, review_status: "Approved",
    output_status: "Approved for Publishing", publish_status: "Ready to Schedule",
    scheduled_post_date: due, studio_scheduled_at: due, youtube_scheduled_publish_at: due,
    updated_at: "2026-11-28T15:00:00Z", published_at: null, platform_post_url: null,
    error_messages: { Keep_Me: "yes", SM_Factory_Supabase_Approval_Receipt: approval },
  };
  const record = {
    id, fields: {
      Platform: row.platform, Platform_Output_Type: row.platform_output_type, Content_Profile: [profile],
      Output_Status: row.output_status, Review_Status: row.review_status, Publish_Status: row.publish_status,
      Render_Status: row.render_status, Publish_Method: row.publish_method, Auto_Publish_Enabled: true,
      Do_Not_Publish: false, Scheduled_Post_Date: due, Studio_Scheduled_At: due, Final_File_URL: row.final_file_url,
      Output_Caption: "approved caption", Output_Title: "approved title",
      SM_Factory_Supabase_Approval_Receipt: approval,
    },
  };
  return { row, record, profileId: profile, profileUuid, profileTimeZone: "America/Chicago" };
}

function openLane() {
  return { ok: true, lane: { content_profile_id: profile, platform: "youtube" }, recent_reservations: [] };
}

test("only an ordinary authenticated first-send with an empty matching lane is eligible", () => {
  const current = entry();
  assert.equal(freshVideoEntryGate(current, late).ordinaryVideo, true);
  assert.equal(ordinaryMissingReservationEligible(current, openLane(), late).ok, true);
  const noted = entry();
  noted.record.fields.Studio_Publish_Dispatch_Note = "dispatch failed: upstream timeout";
  assert.equal(ordinaryMissingReservationEligible(noted, openLane(), late).ok, false);
  const held = entry();
  held.record.fields.Studio_Publish_Dispatch_Note = "held until " + due;
  held.record.fields.Studio_Publish_Dispatch_Count = 1;
  assert.equal(ordinaryMissingReservationEligible(held, openLane(), late).ok, false);
  const carousel = entry();
  carousel.row.platform_output_type = "Instagram Carousel";
  carousel.record.fields.Platform_Output_Type = "Instagram Carousel";
  assert.equal(ordinaryMissingReservationEligible(carousel, openLane(), late).ok, false);
  const reserved = openLane();
  reserved.recent_reservations = [{ platform_output_record_id: id, scheduled_iso: due }];
  assert.equal(ordinaryMissingReservationEligible(current, reserved, late).reason, "reservation_present");
  const other = openLane();
  other.lane.platform = "instagram";
  assert.equal(ordinaryMissingReservationEligible(current, other, late).reason, "reservation_lane_unverified");
  const closed = openLane();
  closed.ok = false;
  assert.equal(ordinaryMissingReservationEligible(current, closed, late).ok, false);
});

test("a missed ordinary first-send is moved to the next slot and never sent", async () => {
  const current = entry();
  const writes = [];
  let atomicCalls = 0;
  const rest = async (query, options) => {
    if (options?.method === "PATCH") {
      writes.push(options.body);
      return [{ ...current.row, ...options.body }];
    }
    if (String(query).includes("id=eq.")) return [{ ...current.row, ...writes.at(-1) }];
    return [];
  };
  const atomic = async (_env, args, callbacks) => {
    atomicCalls += 1;
    assert.equal(args.operation_id, "ordinary-missing-reservation:" + id);
    assert.equal(args.platform, "YouTube");
    const plan = await callbacks.plan({ occupied_reservations: [] });
    const written = await callbacks.write(plan, {});
    assert.equal(await callbacks.verify(written, plan), plan.selectedIso);
    return { atomic_schedule: true };
  };
  const booked = await commitOrdinaryMissingReservation({}, current, openLane(), {
    nowMs: late, rest, atomic, timeZone: "America/Chicago",
  });
  assert.equal(booked.ok, true);
  assert.equal(booked.provider_calls, 0);
  assert.equal(booked.writes, 1);
  assert.equal(atomicCalls, 1);
  assert.ok(Date.parse(booked.scheduled_for) > late);
  assert.notEqual(booked.scheduled_for, due);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].scheduled_post_date, booked.scheduled_for);
  assert.equal(writes[0].studio_scheduled_at, booked.scheduled_for);
  assert.equal(writes[0].youtube_scheduled_publish_at, booked.scheduled_for);
  assert.equal(writes[0].published_at, undefined);
  assert.equal(writes[0].platform_post_url, undefined);
  assert.equal(writes[0].error_messages.Keep_Me, "yes");
  assert.equal(writes[0].error_messages.SM_Factory_Supabase_Approval_Receipt.approval_actor_record_id, actor);
  assert.equal(writes[0].error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_for, booked.scheduled_for);
  assert.equal(String(writes[0].error_messages.Studio_Publish_Dispatch_Note || ""), "");
});

test("unsafe rows and an unreadable occupancy never book", async () => {
  let atomicCalls = 0;
  let patches = 0;
  const atomic = async () => { atomicCalls += 1; throw new Error("should not run"); };
  const rest = async (_query, options) => {
    if (options?.method === "PATCH") patches += 1;
    return null;
  };
  const noted = entry();
  noted.record.fields.Studio_Publish_Dispatch_Count = 1;
  const refused = await commitOrdinaryMissingReservation({}, noted, openLane(), { nowMs: late, rest, atomic });
  assert.equal(refused.ok, false);
  assert.equal(refused.provider_calls, 0);
  assert.equal(atomicCalls, 0);
  const occupied = await commitOrdinaryMissingReservation({}, entry(), openLane(), { nowMs: late, rest, atomic: async (_env, _args, callbacks) => {
    atomicCalls += 1;
    await callbacks.plan({ occupied_reservations: [] });
  } });
  assert.equal(occupied.ok, false);
  assert.equal(patches, 0);
  assert.equal(atomicCalls, 1);
});

test("the publisher commits virgin reservation then dispatches same tick", async () => {
  // #4038 1135: virgin Past Due schedule-move must not stop at reservation_committed.
  const current = entry();
  const writes = [];
  let dispatches = 0;
  const storage = new Map();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const bucket = {
    get: async key => storage.has(key) ? { text: async () => storage.get(key) } : null,
    put: async (key, value, options) => {
      if (options?.onlyIf && storage.has(key)) return null;
      storage.set(key, value);
      return { key };
    },
  };
  const rest = async (query, options) => {
    if (options?.method === "PATCH") {
      writes.push(options.body);
      const iso = options.body.scheduled_post_date;
      current.row.scheduled_post_date = iso;
      current.row.studio_scheduled_at = iso;
      current.row.youtube_scheduled_publish_at = iso;
      current.record.fields.Scheduled_Post_Date = iso;
      current.record.fields.Studio_Scheduled_At = iso;
      current.row.error_messages = { ...(current.row.error_messages || {}), ...(options.body.error_messages || {}) };
      current.record.fields = { ...current.record.fields, ...(options.body.error_messages || {}) };
      return [{ ...current.row, ...options.body }];
    }
    if (String(query).includes("actor_provenance=eq.authenticated_factory_submission"))
      return [{ airtable_record_id: id }];
    if (String(query).includes("id=eq.")) return [{ ...current.row }];
    return [];
  };
  const atomic = async (_env, _args, callbacks) => {
    const plan = await callbacks.plan({ occupied_reservations: [{ scheduled_iso: due }] });
    const written = await callbacks.write(plan, {});
    await callbacks.verify(written, plan);
    return { atomic_schedule: true };
  };
  const result = await runStagedFreshVideoPublish({ STUDIO_MEDIA: bucket }, {
    now: () => late, rest, read: async () => current, reservation: async () => openLane(),
    lock: async (_id, fn) => fn(), target: () => "YT0", backend: () => true,
    dispatch: async () => { dispatches += 1; return { ok: true }; },
    stamp: async () => {}, sourceOk: () => true, atomic,
  });
  assert.equal(result.status, "dispatch_returned");
  assert.equal(dispatches, 1);
  assert.equal(writes.length, 1);
  assert.ok(Math.abs(Date.parse(writes[0].scheduled_post_date) - late) < 180000);
  assert.ok(storage.size >= 1);
  assert.ok(same(writes[0].error_messages?.Studio_Calendar_Past_Due_MAE_Receipt_v1?.state, "committed")
    || writes[0].error_messages?.Studio_Calendar_Past_Due_MAE_Receipt_v1?.state === "committed");
});

test("ordinary gallery writer yields both Chicago legacy alias recoveries to exact owner",()=>{
 for(const [id,platform,type] of [["recbzkRN1wyWoBjOn","Instagram","Instagram Carousel"],["recpycdsTXLBTD5s6","Facebook","Facebook Photo Set"]]){
 const e=entry();Object.assign(e.row,{airtable_record_id:id,platform,platform_output_type:type,render_status:"Native Photo Route"});e.record.id=id;Object.assign(e.record.fields,{Platform:platform,Platform_Output_Type:type,Render_Status:"Native Photo Route"});assert.equal(scheduleMissClass(e,late).reason,"exact_gallery_recovery_owner");}
});
