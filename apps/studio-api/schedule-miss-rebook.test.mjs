import test from "node:test";
import assert from "node:assert/strict";
import { scheduleMissClass, commitScheduleMiss, committedHistoricalMaeReceipt } from "./ordinary-missing-reservation.mjs";
import { HISTORICAL_RECEIPT } from "./historical-backlog-mae.mjs";
import { expiredHoldQuery, unreservedGalleryQuery, runExpiredHoldRebook } from "./schedule-miss-rebook.mjs";

const due = "2026-12-04T16:30:00.000Z";
const late = Date.parse(due) + 86400000;
const id = "recAAAAAAAAAAAAAA";
const profile = "recBBBBBBBBBBBBBB";
const actor = "recCCCCCCCCCCCCCC";
const outputUuid = "22222222-2222-4222-8222-222222222222";
const profileUuid = "11111111-1111-4111-8111-111111111111";

function entry(type, note, extra = {}) {
  const platform = type.startsWith("Facebook") ? "Facebook" : type.startsWith("YouTube") ? "YouTube" : "Instagram";
  const approval = {
    authority: "supabase", scheduled: true, published: false, output_record_id: id,
    profile_record_id: profile, output_number: 9, request_id: "original",
    approved_at: "2026-12-04T12:00:00.000Z", scheduled_for: due,
    actor_provenance: "authenticated_factory_submission", approval_actor_record_id: actor,
  };
  const row = {
    id: outputUuid, airtable_record_id: id, output_number: 9, platform, platform_output_type: type,
    render_status: type.includes("Carousel") || type.includes("Photo") ? "Native Photo Route" : "Rendered",
    publish_method: "Automated", do_not_publish: false, auto_publish_enabled: true,
    review_status: "Approved", output_status: "Approved for Publishing",
    scheduled_post_date: due, studio_scheduled_at: due, updated_at: "2026-12-04T12:00:00.000Z",
    published_at: null, platform_post_url: null,
    error_messages: { SM_Factory_Supabase_Approval_Receipt: approval, Studio_Publish_Dispatch_Note: note, Studio_Publish_Dispatch_Count: note ? 1 : 0 },
    ...extra.row,
  };
  const record = {
    id, fields: {
      Platform: platform, Platform_Output_Type: type, Content_Profile: [profile],
      Output_Status: row.output_status, Review_Status: row.review_status, Publish_Method: row.publish_method,
      Auto_Publish_Enabled: true, Do_Not_Publish: false, Scheduled_Post_Date: due, Studio_Scheduled_At: due,
      Output_Caption: "approved caption", SM_Factory_Supabase_Approval_Receipt: approval,
      Studio_Publish_Dispatch_Note: note, Studio_Publish_Dispatch_Count: note ? 1 : 0,
    },
  };
  return { row, record, profileId: profile, profileUuid, profileTimeZone: "America/Chicago" };
}
function lane(platform) {
  return { ok: true, lane: { content_profile_id: profile, platform }, recent_reservations: [] };
}

test("expired holds and unreserved galleries can be booked; provider notes cannot", () => {
  assert.equal(scheduleMissClass(entry("Instagram Carousel", "held until " + due), late).kind, "expired_hold");
  assert.equal(scheduleMissClass(entry("Facebook Photo Set", "skipped: scheduled-hold"), late).kind, "expired_hold");
  assert.equal(scheduleMissClass(entry("Instagram Reel", "held until " + due), late).kind, "expired_hold");
  assert.equal(scheduleMissClass(entry("Instagram Carousel", ""), late).kind, "gallery_unreserved");
  assert.equal(scheduleMissClass(entry("Facebook Photo Set", ""), late).kind, "gallery_unreserved");
  for (const note of [
    "target=AP1-IG | webhook=FAILED 502 | ap0=failed",
    "target=FB1 | webhook=ok",
    "dispatch failed: upstream timeout",
    "skipped: graph_create_failed",
  ]) assert.equal(scheduleMissClass(entry("Instagram Reel", note), late).reason, "provider_attempt_requires_reconciliation", note);
  const counted = entry("Instagram Reel", "held until " + due);
  counted.record.fields.Studio_Publish_Dispatch_Count = 2;
  assert.equal(scheduleMissClass(counted, late).reason, "provider_attempt_requires_reconciliation");
  const remote = entry("Instagram Carousel", "");
  remote.record.fields.IG_Carousel_Parent_Container_ID = "1789";
  assert.equal(scheduleMissClass(remote, late).reason, "provider_attempt_requires_reconciliation");
  const posted = entry("Facebook Photo Set", "");
  posted.record.fields.Platform_Post_ID = "999";
  assert.equal(scheduleMissClass(posted, late).reason, "provider_attempt_requires_reconciliation");
  // Soft attempt stamps with no remotes are schedule-only MAE (not stuck Past Due).
  const soft = entry("Instagram Story", "");
  soft.record.fields.Publish_Attempt_Count = 1;
  soft.row.error_messages.Publish_Attempt_Count = 1;
  assert.equal(scheduleMissClass(soft, late).kind, "soft_scratch_tip");
  // Expired held-until + attempt (Miami/NYC Stories 7265/7697).
  const softHeld = entry("Instagram Story", "held until " + due);
  softHeld.record.fields.Publish_Attempt_Count = 1;
  softHeld.row.error_messages.Publish_Attempt_Count = 1;
  assert.equal(scheduleMissClass(softHeld, late).kind, "soft_scratch_tip");
  // YouTube handoff skip note (7198/7702) is schedule-only, not provider replay.
  const softYt = entry("YouTube Short", "skipped: youtube_handoff_not_due");
  softYt.record.fields.Publish_Attempt_Count = 1;
  softYt.row.error_messages.Publish_Attempt_Count = 1;
  assert.equal(scheduleMissClass(softYt, late).kind, "soft_scratch_tip");
  const audited = entry("Instagram Reel", "held until 2026-11-17T16:30:00.000Z");
  audited.row.scheduled_post_date = audited.record.fields.Scheduled_Post_Date = "2026-11-17T16:30:00.000Z";
  audited.record.fields.Studio_Publish_Dispatch_At = "2026-11-17T03:33:40.676Z";
  audited.record.fields.Studio_Publish_Dispatch_Count = 1;
  audited.row.error_messages.Studio_Publish_Dispatch_At = "2026-11-17T03:33:40.676Z";
  delete audited.record.fields.SM_Factory_Supabase_Approval_Receipt;
  delete audited.row.error_messages.SM_Factory_Supabase_Approval_Receipt;
  assert.equal(scheduleMissClass(audited, Date.parse("2026-11-18T00:00:00.000Z")).reason, "audited_hold_unchanged");
});

test("an expired hold is moved and the note is cleared without a provider call", async () => {
  const current = entry("Instagram Carousel", "held until " + due);
  const writes = [];
  let atomicCalls = 0;
  const rest = async (query, options) => {
    if (options?.method === "PATCH") {
      writes.push(options.body);
      return [{ ...current.row, ...options.body }];
    }
    if (String(query).includes("id=eq.")) return [{ ...current.row, ...(writes.at(-1) || {}) }];
    return [];
  };
  const atomic = async (_env, args, callbacks) => {
    atomicCalls += 1;
    assert.equal(args.operation_id, "expired-hold:" + id);
    const plan = await callbacks.plan({ occupied_reservations: [] });
    const written = await callbacks.write(plan, {});
    assert.equal(await callbacks.verify(written, plan), plan.selectedIso);
    return { atomic_schedule: true };
  };
  const booked = await commitScheduleMiss({}, current, lane("instagram"), { nowMs: late, rest, atomic });
  assert.equal(booked.ok, true);
  assert.equal(booked.provider_calls, 0);
  assert.equal(atomicCalls, 1);
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Note, "");
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Count, 0);
  assert.equal(writes[0].error_messages.SM_Factory_Supabase_Approval_Receipt.approval_actor_record_id, actor);
  assert.ok(Date.parse(booked.scheduled_for) > late);
});

test("a failed webhook and an unreserved photo set follow their own rules", async () => {
  let patches = 0;
  const rest = async (_query, options) => { if (options?.method === "PATCH") patches += 1; return []; };
  const atomic = async () => { throw new Error("provider note must not book"); };
  const failed = await commitScheduleMiss({}, entry("Facebook Reel", "webhook=FAILED 503"), lane("facebook"), { nowMs: late, rest, atomic });
  assert.equal(failed.reason, "provider_attempt_requires_reconciliation");
  assert.equal(patches, 0);
  const photo = entry("Facebook Photo Set", "");
  const writes = [];
  const booked = await commitScheduleMiss({}, photo, lane("facebook"), {
    nowMs: late,
    rest: async (query, options) => {
      if (options?.method === "PATCH") { writes.push(options.body); return [{ ...photo.row, ...options.body }]; }
      if (String(query).includes("id=eq.")) return [{ ...photo.row, ...(writes.at(-1) || {}) }];
      return [];
    },
    atomic: async (_env, args, callbacks) => {
      assert.equal(args.operation_id, "gallery-unreserved:" + id);
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan, {});
      await callbacks.verify(written, plan);
      return { atomic_schedule: true };
    },
  });
  assert.equal(booked.provider_calls, 0);
  assert.equal(booked.ok, true);
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Note || "", "");
});

test("the hold scan books one expired carousel and does not send", async () => {
  const current = entry("Instagram Carousel", "held until " + due);
  const query = expiredHoldQuery(late);
  assert.match(query, /held%20until/);
  assert.match(query, /Instagram%20Carousel/);
  assert.match(query, /Facebook%20Photo%20Set/);
  let dispatches = 0;
  let saved = null;
  const result = await runExpiredHoldRebook({ STUDIO_MEDIA: {} }, {
    now: () => late, sourceOk: () => true,
    rest: async (path, options) => {
      if (options?.method === "PATCH") { saved = { ...current.row, ...options.body }; return [saved]; }
      if (String(path).includes("id=eq.")) return [saved || current.row];
      if (String(path).includes("held%20until")) return [{ airtable_record_id: id }];
      return [];
    },
    read: async () => current,
    lock: async (_id, fn) => fn(),
    reservation: async () => lane("instagram"),
    atomic: async (_env, _args, callbacks) => {
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan, {});
      await callbacks.verify(written, plan);
      return { atomic_schedule: true };
    },
  });
  assert.equal(result.status, "reservation_committed");
  assert.equal(result.provider_calls, 0);
  assert.equal(dispatches, 0);
});

test("blank-note overdue galleries are discovered after expired holds", () => {
  const query = unreservedGalleryQuery(late);
  assert.match(query, /Native%20Photo%20Route/);
  assert.match(query, /Instagram%20Carousel/);
  assert.match(query, /Facebook%20Photo%20Set/);
  assert.match(query, /Studio_Publish_Dispatch_Note\.is\.null/);
  assert.doesNotMatch(query, /held%20until/);
});

test("a committed historical MAE receipt can clear an expired hold", async () => {
  const current = entry("Facebook Photo Set", "held until 2026-12-01T16:30:00.000Z");
  delete current.record.fields.SM_Factory_Supabase_Approval_Receipt;
  delete current.row.error_messages.SM_Factory_Supabase_Approval_Receipt;
  const hist = {
    state: "committed", version: "3096-historical-mae-v1", platform: "Facebook",
    output_type: "Facebook Photo Set", output_record_id: id, profile_record_id: profile,
    scheduled_for: due, reservation_id: id + "::gallery-10014",
  };
  current.row.error_messages[HISTORICAL_RECEIPT] = hist;
  current.record.fields[HISTORICAL_RECEIPT] = hist;
  assert.equal(committedHistoricalMaeReceipt(current).reservation_id, hist.reservation_id);
  assert.equal(scheduleMissClass(current, late).kind, "expired_hold");
  const writes = [];
  const booked = await commitScheduleMiss({}, current, {
    ...lane("facebook"),
    recent_reservations: [{ platform_output_record_id: id, scheduled_iso: due }],
  }, {
    nowMs: late,
    rest: async (query, options) => {
      if (options?.method === "PATCH") { writes.push(options.body); return [{ ...current.row, ...options.body }]; }
      if (String(query).includes("id=eq.")) return [{ ...current.row, ...(writes.at(-1) || {}) }];
      return [];
    },
    atomic: async (_env, args, callbacks) => {
      assert.equal(args.operation_id, "expired-hold:" + id);
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan, {});
      await callbacks.verify(written, plan);
      return { atomic_schedule: true };
    },
  });
  assert.equal(booked.ok, true);
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Note, "");
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Count, 0);
  assert.equal(writes[0].error_messages[HISTORICAL_RECEIPT].state, "committed");
  assert.ok(Date.parse(writes[0].error_messages[HISTORICAL_RECEIPT].scheduled_for) > late);
  assert.equal(writes[0].error_messages.SM_Factory_Supabase_Approval_Receipt, undefined);
});

test("the gallery scan books one unreserved photo set when holds are empty", async () => {
  const current = entry("Facebook Photo Set", "");
  let saved = null;
  const result = await runExpiredHoldRebook({ STUDIO_MEDIA: {} }, {
    now: () => late, sourceOk: () => true,
    rest: async (path, options) => {
      if (options?.method === "PATCH") { saved = { ...current.row, ...options.body }; return [saved]; }
      if (String(path).includes("id=eq.")) return [saved || current.row];
      if (String(path).includes("held%20until")) return [];
      if (String(path).includes("Native%20Photo%20Route")) return [{ airtable_record_id: id }];
      return [];
    },
    read: async () => current,
    lock: async (_id, fn) => fn(),
    reservation: async () => lane("facebook"),
    atomic: async (_env, args, callbacks) => {
      assert.equal(args.operation_id, "gallery-unreserved:" + id);
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan, {});
      await callbacks.verify(written, plan);
      return { atomic_schedule: true };
    },
  });
  assert.equal(result.status, "reservation_committed");
  assert.equal(result.kind, "unreserved");
  assert.equal(result.provider_calls, 0);
});

test("a released lane lock is idle and does not block schedule-miss booking", async () => {
  const current = entry("Instagram Carousel", "");
  const writes = [];
  const booked = await commitScheduleMiss({}, current, {
    ...lane("instagram"),
    lock: { owner_operation_id: null, state: "Released", reservation_id: "other::done" },
  }, {
    nowMs: late,
    rest: async (query, options) => {
      if (options?.method === "PATCH") { writes.push(options.body); return [{ ...current.row, ...options.body }]; }
      if (String(query).includes("id=eq.")) return [{ ...current.row, ...(writes.at(-1) || {}) }];
      return [];
    },
    atomic: async (_env, _args, callbacks) => {
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan, {});
      await callbacks.verify(written, plan);
      return { atomic_schedule: true };
    },
  });
  assert.equal(booked.ok, true);
  assert.ok(Date.parse(booked.scheduled_for) > late);
  const blocked = await commitScheduleMiss({}, current, {
    ...lane("instagram"),
    lock: { owner_operation_id: "live-owner", state: "Acquired" },
  }, { nowMs: late, rest: async () => [], atomic: async () => { throw new Error("must not book"); } });
  assert.equal(blocked.reason, "reservation_lane_unverified");
});
