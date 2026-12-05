import assert from "node:assert/strict";
import test from "node:test";
import {
  CHICAGO_PAST_DUE_IDS,
  CHICAGO_PAST_DUE_RECEIPT,
  chicagoPastDueMaeEvidence,
  chicagoPastDueMaeQuery,
} from "./chicago-past-due-mae.mjs";
import { scheduleMissClass, commitScheduleMiss } from "./ordinary-missing-reservation.mjs";
import { runExpiredHoldRebook } from "./schedule-miss-rebook.mjs";
import { MIAMI_PAST_DUE_IDS } from "./miami-past-due-mae.mjs";

const NOW = Date.parse("2026-12-05T18:30:00.000Z");
const PROFILE = "recT2rbKX3MF7cVFU";
const PROFILE_UUID = "3d0d5221-9e53-4513-972c-67b70963a97d";

const FIXTURES = {
  2485: {
    rid: "recTaV6Xg4MkJCqwK", platform: "Instagram", type: "Instagram Reel",
    content: "recdVc94z0qkDcMmp", due: "2026-11-26T04:25:00.000Z",
    dispatch: "2026-11-13T00:41:23.587Z",
    final: "https://drive.google.com/file/d/1yzbAiVZ8wc-8ecvS31D-DErJS7WqqigG/view",
    kick: 1, note: "overdue-rescue: skipped: publish_status_not_ready",
    status: "Ready to Publish",
  },
  2059: {
    rid: "recaTOH5IlXi9xdbh", platform: "Instagram", type: "Instagram Story",
    content: "recOpA3EJldubRVE0", due: "2026-11-28T09:31:00.000Z",
    dispatch: "2026-11-13T01:50:36.269Z",
    final: "https://drive.google.com/file/d/1gwQPxhYCOOoIugA9qK-8jTrH5R-EOZ25/view",
    kick: 1, note: "overdue-rescue: skipped: publish_status_not_ready",
    status: "Ready to Publish",
  },
  4869: {
    rid: "recHCEthuFv2vyqvu", platform: "YouTube", type: "YouTube Short",
    content: "reccuHpJ8PKC2pQDp", due: "2026-11-29T09:31:00.000Z",
    dispatch: "2026-11-13T00:41:04.322Z",
    final: "https://drive.google.com/file/d/1VPVzm-yucryfq2iGAlv8zefiIpwbS9Wm/view",
    kick: 2, note: "overdue-rescue: skipped: youtube_stage_not_yt2",
    status: "Publishing",
  },
  5414: {
    rid: "recxkfrJVk9S0ueaA", platform: "Instagram", type: "Instagram Reel",
    content: "recjWl0Ez3Ooysjpv", due: "2026-11-29T09:31:00.000Z",
    dispatch: "2026-11-13T01:50:41.002Z",
    final: "https://drive.google.com/file/d/1EmJGIsEE-wQ83i31Da5FOQtLgXWcT8-p/view",
    kick: 2, note: "overdue-rescue: skipped: publish_status_not_ready",
    status: "Ready to Publish",
  },
  3519: {
    rid: "recKVaCmYRozKBrx9", platform: "Facebook", type: "Facebook Reel",
    content: "recCNTO8EXkzdDzLR", due: "2026-11-30T04:06:00.000Z",
    dispatch: "2026-11-13T00:43:36.709Z",
    final: "https://drive.google.com/file/d/1Hv0BgFlJTp4qP4xDKA-4AEmUIq_sHs2K/view",
    kick: 2, note: "overdue-rescue: skipped: slideshow_status_not_ready",
    status: "Ready to Publish",
  },
  5415: {
    rid: "reca3M6smtxmq5oO3", platform: "Instagram", type: "Instagram Story",
    content: "recjWl0Ez3Ooysjpv", due: "2026-12-04T09:31:00.000Z",
    dispatch: "2026-11-13T01:56:17.508Z",
    final: "https://drive.google.com/file/d/1lktupqh-TF-EMOG2Diim5k-wfx-Q9DrQ/view",
    kick: 2, note: "overdue-rescue: skipped: publish_status_not_ready",
    status: "Ready to Publish",
  },
  2885: {
    rid: "recn2yRe9jK2pc3w9", platform: "YouTube", type: "YouTube Longform",
    content: "recCAfMVMEdGZ74Vy", due: "2026-11-28T09:31:00.000Z",
    dispatch: "2026-11-10T12:45:49.957Z", review: "2026-10-13T05:47:28.035Z",
    final: "https://drive.google.com/file/d/16QcGVqOmLJxqiYaMCFVaNUzZidt7E7AG/view",
    kick: 8, attempts: 1, note: "reconcile: skipped: not_eligible_video_type",
    status: "Ready to Publish",
  },
  5199: {
    rid: "recsYpJIm13zGr5RD", platform: "Facebook", type: "Facebook Reel",
    content: "recFAtK6cHJFyOtpA", due: "2026-12-05T09:31:00.000Z",
    dispatch: "2026-11-15T11:31:24.092Z", review: "2026-10-18T05:45:25.137Z",
    final: "https://drive.google.com/file/d/17UhgACrOFKwrBnsgc93wnNbQMpVBM63_/view",
    kick: 2, attempts: 1, note: "overdue-rescue: skipped: missing_slideshow_public_url",
    status: "Ready to Publish",
  },
  5437: {
    rid: "rec400MhnHObWREzn", platform: "Instagram", type: "Instagram Carousel",
    content: "recmQOZ3Kx3barHRA", due: "2026-12-05T09:31:00.000Z",
    dispatch: "2026-11-16T01:40:22.017Z", review: "2026-10-17T14:49:22.712Z",
    render: "Native Photo Route", final: null,
    kick: 2, note: "overdue-rescue: skipped: missing_parent_container",
    status: "Ready to Publish",
  },
  1023: {
    rid: "rec8okeb4bPKvt6FP", platform: "Instagram", type: "Instagram Carousel",
    content: "recKMSs8Po5dLmtoV", due: "2026-12-05T16:30:00.000Z",
    dispatch: "2026-09-30T12:08:52.492Z", review: "2026-09-27T12:31:34.394Z",
    render: "Native Photo Route", final: null,
    kick: 1, note: "",
    err_stage: "QA_IG_AP3C_UNSUPPORTED_ATTACHMENTS",
    status: "Ready to Publish",
  },
  3541: {
    rid: "recTzbN9jAcIgv7l8", platform: "Facebook", type: "Facebook Story",
    content: "recEkxdd68SeFhRT2", due: "2026-11-28T12:25:00.000Z",
    dispatch: "2026-11-13T14:30:36.091Z", review: "2026-10-15T04:34:57.075Z",
    final: "https://drive.google.com/file/d/10GAbsYBEcQqlJr4YRqvWfgF2WgtVt5qq/view",
    kick: 1,
    note: "overdue-rescue: target=FB-STORY-GRAPH | webhook=FAILED (#4) Application request limit reached",
    err_stage: "FACEBOOK_STORY_RATE_LIMIT_368",
    err_msg: "Meta previously refused Story publishing due to platform request limit; defer once/day until cooldown window",
    status: "Ready to Schedule",
  },
  9954: {
    rid: "rec1FxdkMFliNYcK5", platform: "Facebook", type: "Facebook Photo Set",
    content: "reco5T3TxBrGaR72D", due: "2026-12-01T09:31:00.000Z",
    dispatch: "2026-11-13T00:41:38.843Z",
    render: "Native Photo Route", final: null,
    kick: 2, note: "overdue-rescue: skipped: facebook_not_ready_for_photo_media",
    fb_ids: '["122151612825022170","122151612873022170","122151612921022170","122151612969022170","122151613017022170","122151613065022170","122151613113022170"]',
    status: "Ready to Publish",
  },
  7759: {
    rid: "recKdrUjP2KjjR7YR", platform: "Instagram", type: "Instagram Reel",
    content: "recj6A77R7aSWXQkZ", due: "2026-12-03T09:31:00.000Z",
    dispatch: "2026-12-03T09:33:23.842Z", review: "2026-10-20T23:55:37.747Z",
    final: "https://drive.google.com/file/d/1JHiEQeFNlPYJkujkTDZ9dairLWKtjoCm/view",
    kick: 2, attempts: 2, note: "skipped: container_in_progress",
    err_stage: "RESCUE_SKIP", err_msg: "skipped: container_in_progress",
    media: "17913671943575604",
    status: "Publishing",
  },
  7817: {
    rid: "rec9UMOmPNzkwYk7A", platform: "Instagram", type: "Instagram Reel",
    content: "reczBmJv9oE7jj4AL", due: "2026-12-04T11:30:00.000Z",
    dispatch: "2026-12-04T11:32:27.312Z", review: "2026-10-20T23:58:03.854Z",
    final: "https://drive.google.com/file/d/1YKMczz8NA-acrKzsw02fAQzbJgaO8CDt/view",
    kick: 2, attempts: 2, note: "skipped: container_in_progress",
    err_stage: "RESCUE_SKIP", err_msg: "skipped: container_in_progress",
    media: "17913802263575604",
    status: "Publishing",
  },
  10152: {
    rid: "recUtsS6GMxN8wDs3", platform: "Facebook", type: "Facebook Photo Set",
    content: "rec68vHt7WwmfWxue", due: "2026-12-05T16:30:00.000Z",
    dispatch: null, review: "2026-11-18T20:21:20.739Z",
    render: "Native Photo Route", final: null,
    kick: 2, attempts: 1,
    note: "overdue-rescue: target=FB1 | webhook=ok",
    factory: {
      authority: "supabase", published: false, scheduled: false,
      request_id: "b59cfd6e-18ec-489c-9ada-663f124f917c",
      approved_at: "2026-11-18T20:21:20.739Z",
      output_number: 10152, output_record_id: "recUtsS6GMxN8wDs3",
      profile_record_id: PROFILE,
    },
    status: "Ready to Publish",
  },
};

function entryFor(n, overrides = {}) {
  const x = FIXTURES[n];
  const bag = {
    Studio_Publish_Dispatch_Count: x.kick,
    ...(x.dispatch ? { Studio_Publish_Dispatch_At: x.dispatch } : {}),
    Studio_Publish_Dispatch_Note: x.note,
    ...(x.review ? { Review_Decision_At: x.review } : {}),
    ...(x.attempts ? { Publish_Attempt_Count: x.attempts } : {}),
    ...(x.err_stage ? { Publish_Error_Stage: x.err_stage } : {}),
    ...(x.err_msg ? { Publish_Error_Message: x.err_msg } : {}),
    ...(x.media ? { Platform_Media_ID: x.media } : {}),
    ...(x.fb_ids ? { FB_Photo_IDs_JSON: x.fb_ids, FB_Photo_Count: 7, FB_Last_Checked_At: "2026-11-15T11:02:42Z" } : {}),
    ...(x.factory ? { SM_Factory_Supabase_Approval_Receipt: x.factory } : {}),
  };
  const row = {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    airtable_record_id: x.rid,
    output_number: n,
    platform: x.platform,
    platform_output_type: x.type,
    content_item_airtable_id: x.content,
    content_profile_id: PROFILE_UUID,
    render_status: x.render || "Rendered",
    final_file_url: x.final,
    do_not_publish: false,
    auto_publish_enabled: true,
    publish_method: "Automated",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    publish_status: x.status,
    scheduled_post_date: x.due,
    studio_scheduled_at: x.due,
    updated_at: "2026-12-04T18:00:00.000Z",
    publish_hold_reason: null,
    error_messages: bag,
    ...overrides.row,
  };
  return {
    profileId: PROFILE,
    profileUuid: PROFILE_UUID,
    profileTimeZone: "America/Chicago",
    record: { id: x.rid, fields: { ...bag, ...(overrides.fields || {}) } },
    row,
  };
}

test("exact Chicago Past Due fingerprints are eligible for schedule-miss", () => {
  for (const n of [2485, 2059, 4869, 5414, 3519, 5415, 2885, 5199, 5437, 1023, 3541, 9954, 7759, 7817, 10152]) {
    const entry = entryFor(n);
    const evidence = chicagoPastDueMaeEvidence(entry, NOW);
    assert.equal(evidence?.kind, "chicago_allowlisted", String(n));
    assert.equal(evidence.reset_publish_status, n === 4869 || n === 7759 || n === 7817, String(n));
    assert.equal(evidence.clear_stale_remotes, [9954, 7759, 7817, 10152].includes(n), String(n));
    const miss = scheduleMissClass(entry, NOW);
    assert.equal(miss.ok, true, String(n));
    assert.equal(miss.kind, "chicago_past_due_allowlist", String(n));
    assert.equal(miss.approval.kind, "chicago_allowlisted", String(n));
  }
});

test("remote identity or note drift blocks the Chicago allowlist", () => {
  const remote = entryFor(2485);
  remote.row.error_messages.Instagram_Reel_Container_ID = "1789";
  assert.equal(chicagoPastDueMaeEvidence(remote, NOW), null);
  assert.equal(scheduleMissClass(remote, NOW).reason, "provider_attempt_requires_reconciliation");

  const drifted = entryFor(5414, {
    fields: { Studio_Publish_Dispatch_Note: "overdue-rescue: skipped: scheduled-hold" },
  });
  drifted.row.error_messages.Studio_Publish_Dispatch_Note = "overdue-rescue: skipped: scheduled-hold";
  assert.equal(chicagoPastDueMaeEvidence(drifted, NOW), null);

  const review = entryFor(2059, {
    fields: { Review_Decision_At: "2026-11-01T00:00:00.000Z" },
  });
  review.row.error_messages.Review_Decision_At = "2026-11-01T00:00:00.000Z";
  assert.equal(chicagoPastDueMaeEvidence(review, NOW), null);
});

test("commitScheduleMiss resets Publishing Short 4869 and clears kick", async () => {
  const entry = entryFor(4869);
  const writes = [];
  const lane = {
    ok: true,
    lane: { content_profile_id: PROFILE, platform: "youtube" },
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
          youtube_scheduled_publish_at: body.youtube_scheduled_publish_at,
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
  assert.equal(booked.kind, "chicago_past_due_allowlist");
  assert.equal(writes[0].publish_status, "Ready to Schedule");
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Count, 0);
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Note, "");
  assert.equal(writes[0].error_messages[CHICAGO_PAST_DUE_RECEIPT].state, "committed");
  assert.equal(
    writes[0].error_messages[CHICAGO_PAST_DUE_RECEIPT].owner_directive,
    "owner_chat_resolve_chicago_past_due_2026-12-05",
  );
  assert.equal(writes[0].error_messages[CHICAGO_PAST_DUE_RECEIPT].original_dispatch_count, 2);
  assert.ok(Date.parse(writes[0].scheduled_post_date) > NOW);
  assert.ok(Date.parse(writes[0].youtube_scheduled_publish_at) > NOW);
});

test("schedule-miss cron prefers Chicago Past Due before Miami/NYC/galleries", async () => {
  const current = entryFor(2485);
  let saved = null;
  let miamiSeen = false;
  let nycSeen = false;
  let gallerySeen = false;
  const result = await runExpiredHoldRebook({ STUDIO_MEDIA: {} }, {
    now: () => NOW,
    sourceOk: () => true,
    rest: async (query, options) => {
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
          publish_status: saved.publish_status || "Ready to Publish",
          publish_hold_reason: null,
          publish_hold_set_at: null,
          error_messages: saved.error_messages,
        }];
      }
      if (String(query).includes("held%20until") || String(query).includes("scheduled-hold")) return [];
      if (String(query).includes("airtable_record_id=in.") && CHICAGO_PAST_DUE_IDS.every((id) => String(query).includes(id))) {
        return [{ airtable_record_id: "recTaV6Xg4MkJCqwK" }];
      }
      if (String(query).includes("airtable_record_id=in.") && MIAMI_PAST_DUE_IDS.every((id) => String(query).includes(id))) {
        miamiSeen = true;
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
      assert.equal(args.operation_id, "chicago-past-due:recTaV6Xg4MkJCqwK");
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan);
      await callbacks.verify(written, plan);
      return { ok: true };
    },
  });
  assert.equal(result.status, "reservation_committed");
  assert.equal(result.kind, "chicago_past_due_allowlist");
  assert.equal(result.output_record_id, "recTaV6Xg4MkJCqwK");
  assert.equal(result.batch?.length, 1);
  assert.equal(miamiSeen, false);
  assert.equal(nycSeen, false);
  assert.equal(gallerySeen, false);
  assert.ok(chicagoPastDueMaeQuery(NOW).includes("recTaV6Xg4MkJCqwK"));
  assert.ok(chicagoPastDueMaeQuery(NOW).includes("rec400MhnHObWREzn"));
  assert.ok(chicagoPastDueMaeQuery(NOW).includes("recTzbN9jAcIgv7l8"));
  assert.ok(chicagoPastDueMaeQuery(NOW).includes("recKdrUjP2KjjR7YR"));
  assert.equal(CHICAGO_PAST_DUE_IDS.length, 15);
});

test("10152 keeps its exact Factory receipt while clearing Past Due", () => {
  const entry = entryFor(10152);
  const evidence = chicagoPastDueMaeEvidence(entry, NOW);
  assert.equal(evidence?.kind, "chicago_allowlisted");
  assert.equal(evidence.factory_request_id, "b59cfd6e-18ec-489c-9ada-663f124f917c");
  assert.equal(evidence.clear_stale_remotes, true);
  const drifted = entryFor(10152);
  drifted.row.error_messages.SM_Factory_Supabase_Approval_Receipt = {
    ...drifted.row.error_messages.SM_Factory_Supabase_Approval_Receipt,
    request_id: "00000000-0000-0000-0000-000000000000",
  };
  assert.equal(chicagoPastDueMaeEvidence(drifted, NOW), null);
});

test("batch-4 clears stale IG container media and resets Publishing", async () => {
  const entry = entryFor(7759);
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
  assert.equal(writes[0].error_messages.Platform_Media_ID, "");
  assert.equal(writes[0].error_messages.Publish_Error_Stage, "");
  assert.equal(writes[0].error_messages.Publish_Attempt_Count, 0);
  assert.equal(writes[0].error_messages[CHICAGO_PAST_DUE_RECEIPT].provider_disposition,
    "stale_provider_scratch_cleared_without_confirmed_publication");
});

test("allowlisted Chicago carousel replaces a foreign prior reservation", async () => {
  const entry = entryFor(1023);
  const writes = [];
  const dueMs = Date.parse(entry.row.scheduled_post_date);
  const lane = {
    ok: true,
    lane: { content_profile_id: PROFILE, platform: "instagram" },
    recent_reservations: [{
      platform_output_record_id: entry.row.airtable_record_id,
      scheduled_iso: "2026-12-20T09:31:00.000Z",
    }],
    lock: { owner_operation_id: null, state: "Released" },
  };
  assert.notEqual(Date.parse(lane.recent_reservations[0].scheduled_iso), dueMs);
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
          publish_status: body.publish_status || entry.row.publish_status,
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
  assert.equal(writes[0].error_messages[CHICAGO_PAST_DUE_RECEIPT].state, "committed");
  assert.ok(Date.parse(writes[0].scheduled_post_date) > NOW);
});

test("batch-2 longform and carousel clear dispatch without provider remotes", async () => {
  for (const n of [2885, 5437]) {
    const entry = entryFor(n);
    const writes = [];
    const lane = {
      ok: true,
      lane: { content_profile_id: PROFILE, platform: String(entry.row.platform).toLowerCase() },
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
            youtube_scheduled_publish_at: body.youtube_scheduled_publish_at,
            published_at: null,
            platform_post_url: null,
            publish_status: body.publish_status || entry.row.publish_status,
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
    assert.equal(booked.ok, true, String(n));
    assert.equal(writes[0].error_messages[CHICAGO_PAST_DUE_RECEIPT].state, "committed", String(n));
    assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Count, 0, String(n));
    assert.ok(Date.parse(writes[0].scheduled_post_date) > NOW, String(n));
  }
});
