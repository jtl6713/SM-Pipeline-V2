import assert from "node:assert/strict";
import test from "node:test";
import {
  MIAMI_PAST_DUE_IDS,
  MIAMI_PAST_DUE_RECEIPT,
  MIAMI_AUTHORITY_HOLD,
  miamiPastDueMaeEvidence,
  miamiPastDueMaeQuery,
} from "./miami-past-due-mae.mjs";
import { scheduleMissClass, commitScheduleMiss } from "./ordinary-missing-reservation.mjs";
import { runExpiredHoldRebook } from "./schedule-miss-rebook.mjs";

const NOW = Date.parse("2026-12-05T14:40:00.000Z");
const PROFILE = "recpNlNn6U6eq0M9r";
const PROFILE_UUID = "65e9071a-d2fd-4898-88a4-111bf8a3bfb5";

const FIXTURES = {
  1792: {
    rid: "recNcPJ2XnzJq7Zo2", platform: "Instagram", type: "Instagram Reel",
    content: "recYT7gJ0O3Y8o8Af", due: "2026-12-02T00:55:00.000Z",
    dispatch: "2026-10-30T09:36:33.655Z", review: "2026-10-06T18:52:25.277Z",
    final: "https://drive.google.com/file/d/1iGC4sEJ5sWQxQsJpVbuw5GuTf51GxkY8/view",
    kick: 1, status: "Ready to Schedule",
  },
  1810: {
    rid: "rec7tq3Oi80e8EDv0", platform: "Instagram", type: "Instagram Reel",
    content: "recKUvelgOckL3vwH", due: "2026-11-30T00:55:00.000Z",
    dispatch: "2026-10-31T15:32:03.466Z", review: "2026-10-06T18:56:39.863Z",
    final: "https://drive.google.com/file/d/1sx6MroKPWbFenLLFQVYIzDAo52CWcZbl/view",
    kick: 1, status: "Ready to Schedule",
  },
  5588: {
    rid: "recfY50nIzC5Kq4TZ", platform: "Instagram", type: "Instagram Reel",
    content: "reccAzcmpeS65qLat", due: "2026-11-23T00:58:00.000Z",
    dispatch: "2026-10-28T23:55:24.057Z", review: "2026-10-18T03:34:06.567Z",
    final: "https://drive.google.com/file/d/1olscHU_LVfhhTJRWe7R2FgKNTpUQM7x_/view",
    kick: 2, status: "Publishing",
  },
  11303: {
    rid: "recWAZYeW0AjXRzfU", platform: "Instagram", type: "Instagram Reel",
    content: "recKTD3ZnQpNxxvgH", due: "2026-12-02T03:25:00.000Z",
    dispatch: null, review: "2026-11-26T13:25:45.977Z",
    final: "https://drive.google.com/file/d/1aot32dcUKhOXRLXRfbPGkfV32nDLVlbX/view",
    kick: 0, status: "Ready to Schedule",
    factory: {
      authority: "supabase", published: false, scheduled: true,
      request_id: "c926cf36-e993-42c9-816c-b0366265641f",
      approved_at: "2026-11-26T13:25:45.977Z",
      output_number: 11303, scheduled_for: "2026-12-02T03:25:00.000Z",
      actor_provenance: "authenticated_factory_submission",
      output_record_id: "recWAZYeW0AjXRzfU", profile_record_id: PROFILE,
      scheduled_timezone: "America/New_York",
      approval_actor_record_id: "recaKAksAFrEv21RO",
    },
    hold_set: "2026-11-25T04:00:14.449Z",
    hold_released: "2026-11-25T20:18:31.170Z",
  },
  11311: {
    rid: "recCypRwiZF4xHMgE", platform: "Facebook", type: "Facebook Story",
    content: "recKTD3ZnQpNxxvgH", due: "2026-11-29T19:21:00.000Z",
    dispatch: null, review: "2026-11-29T17:01:59.202Z",
    final: "https://drive.google.com/file/d/1Qe9x1SMEcYA2tqiZSIQO6kQ-Z6NAlSHo/view",
    kick: 0, status: "Ready to Schedule",
    factory: {
      authority: "supabase", published: false, scheduled: true,
      request_id: "45cd739a-9cdb-4e1a-bd04-6a96c2e1168e",
      approved_at: "2026-11-29T17:01:59.202Z",
      output_number: 11311, scheduled_for: "2026-11-29T19:21:00.000Z",
      actor_provenance: "authenticated_factory_submission",
      output_record_id: "recCypRwiZF4xHMgE", profile_record_id: PROFILE,
      scheduled_timezone: "America/New_York",
      approval_actor_record_id: "recaKAksAFrEv21RO",
    },
    hold_set: "2026-11-25T04:00:21.611Z",
    hold_released: "2026-11-29T16:58:19.650Z",
  },
};

function entryFor(n, overrides = {}) {
  const x = FIXTURES[n];
  const bag = {
    Review_Decision_At: x.review,
    ...(x.kick ? { Studio_Publish_Dispatch_Count: x.kick, Studio_Publish_Dispatch_At: x.dispatch } : {}),
    ...(x.factory ? { SM_Factory_Supabase_Approval_Receipt: structuredClone(x.factory) } : {}),
  };
  const row = {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    airtable_record_id: x.rid,
    output_number: n,
    platform: x.platform,
    platform_output_type: x.type,
    content_item_airtable_id: x.content,
    content_profile_id: PROFILE_UUID,
    render_status: "Rendered",
    final_file_url: x.final,
    do_not_publish: false,
    auto_publish_enabled: true,
    publish_method: "Automated",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    publish_status: x.status,
    scheduled_post_date: x.due,
    studio_scheduled_at: x.due,
    updated_at: "2026-11-29T18:00:00.000Z",
    publish_hold_reason: x.factory ? MIAMI_AUTHORITY_HOLD : null,
    publish_hold_set_at: x.hold_set || null,
    publish_hold_released_at: x.hold_released || null,
    error_messages: bag,
    ...overrides.row,
  };
  return {
    profileId: PROFILE,
    profileUuid: PROFILE_UUID,
    profileTimeZone: "America/New_York",
    record: { id: x.rid, fields: { ...bag, ...(overrides.fields || {}) } },
    row,
  };
}

test("exact Miami Past Due fingerprints are eligible for schedule-miss", () => {
  for (const n of [1792, 1810, 5588, 11303, 11311]) {
    const entry = entryFor(n);
    const evidence = miamiPastDueMaeEvidence(entry, NOW);
    assert.equal(evidence?.kind, "miami_allowlisted", String(n));
    const miss = scheduleMissClass(entry, NOW);
    assert.equal(miss.ok, true, String(n));
    assert.equal(miss.kind, "miami_past_due_allowlist", String(n));
    assert.equal(miss.approval.kind, "miami_allowlisted", String(n));
  }
});

test("remote identity or wrong factory blocks the allowlist", () => {
  const remote = entryFor(1792);
  remote.row.error_messages.Instagram_Reel_Container_ID = "1789";
  assert.equal(miamiPastDueMaeEvidence(remote, NOW), null);
  assert.equal(scheduleMissClass(remote, NOW).reason, "provider_attempt_requires_reconciliation");

  const forged = entryFor(1810);
  forged.row.error_messages.SM_Factory_Supabase_Approval_Receipt = { authority: "supabase" };
  assert.equal(miamiPastDueMaeEvidence(forged, NOW), null);

  const wrongFactory = entryFor(11303);
  wrongFactory.row.error_messages.SM_Factory_Supabase_Approval_Receipt.request_id = "deadbeef";
  assert.equal(miamiPastDueMaeEvidence(wrongFactory, NOW), null);
});

test("Metromover without released authority hold is rejected", () => {
  const open = entryFor(11311, { row: { publish_hold_released_at: null } });
  assert.equal(miamiPastDueMaeEvidence(open, NOW), null);
});

test("commitScheduleMiss clears Metromover hold and updates Factory scheduled_for", async () => {
  const entry = entryFor(11303);
  const writes = [];
  const lane = {
    ok: true,
    lane: { content_profile_id: PROFILE, platform: "instagram" },
    recent_reservations: [],
    lock: { owner_operation_id: null, state: "Released" },
  };
  const booked = await commitScheduleMiss({}, entry, lane, {
    nowMs: NOW,
    rest: async (query, options) => {
      if (options?.method === "PATCH") {
        assert.ok(String(query).includes("publish_hold_released_at=not.is.null"));
        assert.ok(String(query).includes(encodeURIComponent(MIAMI_AUTHORITY_HOLD)));
        writes.push(options.body);
        return [{
          ...entry.row,
          ...options.body,
          publish_hold_reason: null,
          publish_hold_set_at: null,
          error_messages: options.body.error_messages,
        }];
      }
      if (String(query).includes("scheduled_post_date=gt.")) return [];
      if (String(query).includes("select=id,airtable_record_id")) {
        const body = writes[writes.length - 1];
        return [{
          id: entry.row.id,
          airtable_record_id: entry.row.airtable_record_id,
          scheduled_post_date: body.scheduled_post_date,
          studio_scheduled_at: body.studio_scheduled_at,
          youtube_scheduled_publish_at: body.youtube_scheduled_publish_at,
          published_at: null,
          platform_post_url: null,
          publish_status: body.publish_status || entry.row.publish_status,
          publish_hold_reason: body.publish_hold_reason ?? null,
          publish_hold_set_at: body.publish_hold_set_at ?? null,
          error_messages: body.error_messages,
        }];
      }
      return [];
    },
    atomic: async (_env, _op, callbacks) => {
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan);
      await callbacks.verify(written, plan);
      return { ok: true };
    },
  });
  assert.equal(booked.ok, true);
  assert.equal(booked.kind, "miami_past_due_allowlist");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].publish_hold_reason, null);
  assert.equal(writes[0].publish_hold_set_at, null);
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Count, 0);
  assert.equal(writes[0].error_messages[MIAMI_PAST_DUE_RECEIPT].state, "committed");
  assert.equal(
    writes[0].error_messages[MIAMI_PAST_DUE_RECEIPT].owner_directive,
    "owner_chat_resolve_miami_past_due_2026-12-05",
  );
  assert.equal(
    writes[0].error_messages.SM_Factory_Supabase_Approval_Receipt.request_id,
    "c926cf36-e993-42c9-816c-b0366265641f",
  );
  assert.equal(
    writes[0].error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_for,
    writes[0].scheduled_post_date,
  );
  assert.ok(Date.parse(writes[0].scheduled_post_date) > NOW);
});

test("commitScheduleMiss resets Little Havana Publishing and clears kick=2", async () => {
  const entry = entryFor(5588);
  const writes = [];
  const lane = {
    ok: true,
    lane: { content_profile_id: PROFILE, platform: "instagram" },
    recent_reservations: [],
    lock: { owner_operation_id: null, state: "Released" },
  };
  const booked = await commitScheduleMiss({}, entry, lane, {
    nowMs: NOW,
    rest: async (query, options) => {
      if (options?.method === "PATCH") {
        writes.push(options.body);
        return [{ ...entry.row, ...options.body, error_messages: options.body.error_messages }];
      }
      if (String(query).includes("scheduled_post_date=gt.")) return [];
      if (String(query).includes("select=id,airtable_record_id")) {
        const body = writes[writes.length - 1];
        return [{
          id: entry.row.id,
          airtable_record_id: entry.row.airtable_record_id,
          scheduled_post_date: body.scheduled_post_date,
          studio_scheduled_at: body.studio_scheduled_at,
          published_at: null,
          platform_post_url: null,
          publish_status: body.publish_status,
          publish_hold_reason: null,
          publish_hold_set_at: null,
          error_messages: body.error_messages,
        }];
      }
      return [];
    },
    atomic: async (_env, _op, callbacks) => {
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan);
      await callbacks.verify(written, plan);
      return { ok: true };
    },
  });
  assert.equal(booked.ok, true);
  assert.equal(writes[0].publish_status, "Ready to Schedule");
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Count, 0);
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_At, "");
  assert.equal(writes[0].error_messages[MIAMI_PAST_DUE_RECEIPT].original_dispatch_count, 2);
});

test("schedule-miss cron prefers Miami Past Due before NYC and galleries", async () => {
  const queries = [];
  const current = entryFor(1792);
  let saved = null;
  let gallerySeen = false;
  let nycSeen = false;
  const result = await runExpiredHoldRebook({ STUDIO_MEDIA: {} }, {
    now: () => NOW,
    sourceOk: () => true,
    rest: async (query, options) => {
      queries.push(String(query));
      if (options?.method === "PATCH") {
        saved = { ...current.row, ...options.body, error_messages: options.body.error_messages };
        return [saved];
      }
      if (String(query).includes("select=id,airtable_record_id")) {
        return [{
          id: current.row.id,
          airtable_record_id: current.row.airtable_record_id,
          scheduled_post_date: saved.scheduled_post_date,
          studio_scheduled_at: saved.studio_scheduled_at,
          published_at: null,
          platform_post_url: null,
          publish_status: saved.publish_status || "Ready to Schedule",
          publish_hold_reason: null,
          publish_hold_set_at: null,
          error_messages: saved.error_messages,
        }];
      }
      if (String(query).includes("held%20until") || String(query).includes("scheduled-hold")) return [];
      if (String(query).includes("airtable_record_id=in.") && MIAMI_PAST_DUE_IDS.every((id) => String(query).includes(id))) {
        return [{ airtable_record_id: "recNcPJ2XnzJq7Zo2" }];
      }
      if (String(query).includes("airtable_record_id=in.") && String(query).includes("reczrPYhxyLKkip6k")) {
        return [];
      }
      if (String(query).includes("airtable_record_id=in.") && String(query).includes("recZ4N4wlmbX4AIOa")) {
        nycSeen = true;
        return [{ airtable_record_id: "recZ4N4wlmbX4AIOa" }];
      }
      if (String(query).includes("Native%20Photo%20Route")) {
        gallerySeen = true;
        return [{ airtable_record_id: "recGALLERYXXXXXXX" }];
      }
      return [];
    },
    read: async () => current,
    lock: async (_id, fn) => fn(),
    reservation: async () => ({
      ok: true,
      lane: { content_profile_id: PROFILE, platform: "instagram" },
      recent_reservations: [],
      lock: { owner_operation_id: null, state: "Released" },
    }),
    atomic: async (_env, args, callbacks) => {
      assert.equal(args.operation_id, "miami-past-due:recNcPJ2XnzJq7Zo2");
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan);
      await callbacks.verify(written, plan);
      return { ok: true };
    },
  });
  assert.equal(result.status, "reservation_committed");
  assert.equal(result.kind, "miami_past_due_allowlist");
  assert.equal(result.output_record_id, "recNcPJ2XnzJq7Zo2");
  assert.equal(result.batch?.length, 1);
  assert.equal(gallerySeen, false);
  assert.equal(nycSeen, false);
  assert.ok(miamiPastDueMaeQuery(NOW).includes("recNcPJ2XnzJq7Zo2"));
  assert.equal(MIAMI_PAST_DUE_IDS.length, 5);
});
