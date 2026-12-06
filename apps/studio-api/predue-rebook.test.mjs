import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAE_SUGGEST_LEAD_MS } from "./mae-schedule.mjs";
import {
  PRE_DUE_CLOCK_REASONS,
  PREDUE_CLOCK_RECEIPT,
  PREDUE_SOFT_SCRATCH_RECEIPT,
  PREDUE_CLOCK_OP_PREFIX,
  preDueClockRepairEligible,
  preDueTicketOnlyEligible,
  preDueSoftScratchEligible,
  preDueSoftScratchRepairable,
  preDueDeskFingerprint,
  preDueDeskPayload,
  preDueEntryRepairable,
  preDueCommittedIds,
  runPreDueClockRebook,
  postPreDueDeskIncident,
} from "./predue-rebook.mjs";
import { commitPreDueClockRepair } from "./ordinary-missing-reservation.mjs";

const NOW = Date.parse("2026-12-05T20:00:00.000Z");
const DUE_SAFE = new Date(NOW + 60 * 60 * 1000).toISOString();
const DUE_LEAD = new Date(NOW + 5 * 60 * 1000).toISOString();
const PROFILE = "recProfile0000001";
const OUTPUT = "recPredueClock001";
const UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ROW_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function item(overrides = {}) {
  return {
    id: OUTPUT,
    output: 9001,
    profile: PROFILE,
    platform: "Instagram",
    due: DUE_SAFE,
    window: "2h",
    reasons: ["missing_studio_clock"],
    ...overrides,
  };
}

function entry({ due = DUE_LEAD, studio = null, platform = "Instagram", type = "Instagram Reel" } = {}) {
  const factory = {
    request_id: "factory-1",
    approval_actor_record_id: "recActor000000001",
    scheduled_for: due,
  };
  return {
    profileId: PROFILE,
    profileUuid: UUID,
    profileTimeZone: "America/Los_Angeles",
    row: {
      id: ROW_UUID,
      airtable_record_id: OUTPUT,
      updated_at: "2026-12-05T19:00:00.000Z",
      platform,
      platform_output_type: type,
      content_item_airtable_id: "recContent0000001",
      scheduled_post_date: due,
      studio_scheduled_at: studio,
      publish_method: "Automated",
      review_status: "Approved",
      output_status: "Approved for Publishing",
      do_not_publish: false,
      auto_publish_enabled: true,
      published_at: null,
      platform_post_url: null,
      publish_hold_reason: null,
      error_messages: { SM_Factory_Supabase_Approval_Receipt: factory },
    },
    record: {
      fields: { SM_Factory_Supabase_Approval_Receipt: factory },
    },
  };
}

test("clock-only 2h items are repair-eligible; ticket reasons are not", () => {
  assert.deepEqual([...PRE_DUE_CLOCK_REASONS], ["missing_studio_clock", "schedule_clock_mismatch"]);
  assert.equal(preDueClockRepairEligible(item(), NOW), true);
  assert.equal(preDueClockRepairEligible(item({ reasons: ["schedule_clock_mismatch"] }), NOW), true);
  assert.equal(preDueClockRepairEligible(item({
    reasons: ["missing_studio_clock", "schedule_clock_mismatch"],
  }), NOW), true);
  assert.equal(preDueClockRepairEligible(item({ window: "24h" }), NOW), false);
  assert.equal(preDueClockRepairEligible(item({ reasons: ["approved_caption_missing"] }), NOW), false);
  assert.equal(preDueClockRepairEligible(item({
    reasons: ["missing_studio_clock", "approved_caption_missing"],
  }), NOW), false);
  assert.equal(preDueTicketOnlyEligible(item({ reasons: ["missing_video_pointer"] })), false);
  assert.equal(preDueTicketOnlyEligible(item({ reasons: ["existing_hold"] })), true);
  assert.equal(preDueTicketOnlyEligible(item()), false);
  assert.equal(preDueDeskFingerprint(item({ reasons: ["existing_hold", "tiktok_handoff_reconciliation"] })),
    `predue_risk:recPredueClock001:existing_hold+tiktok_handoff_reconciliation:${DUE_SAFE.replace(/[^0-9TZ:.-]/g, "").slice(0, 32)}`);
  assert.match(preDueDeskPayload(item({ reasons: ["tiktok_handoff_reconciliation"] })).payload.diagnosis, /#4038/);
});

test("entry gate chooses sync_clock vs rebook by MAE lead", () => {
  assert.equal(preDueEntryRepairable(entry({ due: DUE_SAFE, studio: null }), NOW).mode, "sync_clock");
  assert.equal(preDueEntryRepairable(entry({ due: DUE_LEAD, studio: null }), NOW).mode, "rebook");
  assert.ok(Date.parse(DUE_LEAD) <= NOW + MAE_SUGGEST_LEAD_MS);
  assert.equal(preDueEntryRepairable(entry({ due: DUE_SAFE }), NOW, ).ok, true);
  const dirty = entry({ due: DUE_SAFE });
  dirty.row.error_messages.Publish_Attempt_Count = 1;
  dirty.record.fields.Publish_Attempt_Count = 1;
  assert.equal(preDueEntryRepairable(dirty, NOW).ok, false);
});

test("sync_clock preserves the due stamp and stamps #4038 receipt", async () => {
  const e = entry({ due: DUE_SAFE, studio: null });
  let patched = null;
  const result = await runPreDueClockRebook({ STUDIO_MEDIA: {} }, {
    now: () => NOW,
    sourceOk: () => true,
    healthy: () => true,
    readiness: {
      status: "structural_scan_only",
      items: [item({ due: DUE_SAFE, reasons: ["missing_studio_clock"] })],
    },
    rest: async (query, options) => {
      if (options?.method === "PATCH") {
        patched = options.body;
        return [{
          ...e.row,
          studio_scheduled_at: options.body.studio_scheduled_at,
          youtube_scheduled_publish_at: options.body.youtube_scheduled_publish_at || null,
          error_messages: options.body.error_messages,
        }];
      }
      return [];
    },
    read: async () => e,
    lock: async (_id, fn) => fn(),
    reservation: async () => ({ ok: true }),
    ticket: async () => ({ ok: true, fingerprint: "x" }),
  });
  assert.equal(result.status, "repaired");
  assert.equal(result.action, "sync_clock");
  assert.equal(result.scheduled_for, DUE_SAFE);
  assert.equal(patched.studio_scheduled_at, DUE_SAFE);
  assert.equal(patched.scheduled_post_date, undefined);
  assert.equal(patched.error_messages[PREDUE_CLOCK_RECEIPT].action, "sync_clock");
  assert.deepEqual(preDueCommittedIds(result), [OUTPUT]);
});

test("lead-window rebook uses predue-clock operation id and never calls a provider", async () => {
  const e = entry({ due: DUE_LEAD, studio: null });
  const lane = {
    ok: true,
    lane: { content_profile_id: PROFILE, platform: "instagram" },
    recent_reservations: [],
    lock: { owner_operation_id: null, state: "Released" },
  };
  let opId = null;
  const writes = [];
  const booked = await commitPreDueClockRepair({}, e, lane, {
    nowMs: NOW,
    rest: async (query, options) => {
      if (String(query).includes("scheduled_post_date=gt.")) return [];
      if (options?.method === "PATCH") {
        writes.push(options.body);
        return [{
          ...e.row,
          ...options.body,
          published_at: null,
          platform_post_url: null,
          publish_hold_reason: null,
        }];
      }
      if (String(query).includes("select=id,airtable_record_id")) {
        const body = writes[writes.length - 1];
        return [{
          id: e.row.id,
          airtable_record_id: e.row.airtable_record_id,
          scheduled_post_date: body.scheduled_post_date,
          studio_scheduled_at: body.studio_scheduled_at,
          youtube_scheduled_publish_at: body.youtube_scheduled_publish_at || null,
          published_at: null,
          platform_post_url: null,
          publish_status: body.publish_status || "Ready to Schedule",
          publish_hold_reason: null,
          error_messages: body.error_messages,
        }];
      }
      return [];
    },
    atomic: async (_env, args, callbacks) => {
      opId = args.operation_id;
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan);
      await callbacks.verify(written, plan);
      return { ok: true };
    },
  });
  assert.equal(booked.ok, true);
  assert.equal(booked.kind, "predue_clock_rebook");
  assert.equal(booked.action, "rebook");
  assert.equal(booked.provider_calls, 0);
  assert.ok(Date.parse(booked.scheduled_for) > NOW + MAE_SUGGEST_LEAD_MS);
  assert.equal(opId, PREDUE_CLOCK_OP_PREFIX + OUTPUT);
});

test("ticket-only 2h risks post desk_incident and do not mutate schedules", async () => {
  const calls = [];
  const desk = await postPreDueDeskIncident(
    { TASKS_ACTIVITY_URL: "https://tasks.example/agent-activity/log-event" },
    item({ reasons: ["existing_hold"] }),
    { nowMs: NOW, fetchImpl: async (url, opts) => { calls.push({ url, opts }); return { ok: true, status: 200 }; } },
  );
  assert.equal(desk.ok, true);
  assert.equal(JSON.parse(calls[0].opts.body).payload.kind, "predue_risk");

  let writes = 0;
  const puts = [];
  const result = await runPreDueClockRebook({
    STUDIO_MEDIA: {
      get: async () => null,
      put: async (key, body) => { puts.push({ key, body }); return { etag: "1" }; },
    },
  }, {
    now: () => NOW,
    sourceOk: () => true,
    healthy: () => true,
    readiness: {
      status: "structural_scan_only",
      items: [item({ reasons: ["existing_hold"] })],
    },
    rest: async () => { writes += 1; return []; },
    read: async () => null,
    lock: async (_id, fn) => fn(),
    ticket: async (risk) => ({ ok: true, fingerprint: preDueDeskFingerprint(risk) }),
  });
  assert.equal(result.status, "ticketed_only");
  assert.equal(result.ticketed.length, 1);
  assert.equal(result.ticketed[0].skipped, false);
  assert.equal(writes, 0);
  assert.deepEqual(preDueCommittedIds(result), []);
  assert.equal(puts.length, 1);
});

test("soft scratch scrub clears attempt stamps without remotes", async () => {
  assert.equal(preDueSoftScratchEligible(item({
    reasons: ["attempt_history_requires_reconciliation"],
  }), NOW), true);
  assert.equal(preDueSoftScratchEligible(item({
    reasons: ["attempt_history_requires_reconciliation", "approved_caption_missing"],
  }), NOW), false);

  const story = entry({ due: DUE_SAFE, studio: DUE_SAFE, platform: "Instagram", type: "Instagram Story" });
  story.row.error_messages.Publish_Attempt_Count = 1;
  story.record.fields.Publish_Attempt_Count = 1;
  assert.equal(preDueSoftScratchRepairable(story, NOW).ok, true);
  story.row.error_messages.IG_Story_Container_ID = "17841400000000000";
  assert.equal(preDueSoftScratchRepairable(story, NOW).ok, false);

  const clean = entry({ due: DUE_SAFE, studio: DUE_SAFE, platform: "Instagram", type: "Instagram Story" });
  clean.row.error_messages.Publish_Attempt_Count = 1;
  clean.record.fields.Publish_Attempt_Count = 1;
  let patched = null;
  const result = await runPreDueClockRebook({
    STUDIO_MEDIA: { get: async () => null, put: async () => ({ etag: "1" }) },
  }, {
    now: () => NOW,
    sourceOk: () => true,
    healthy: () => true,
    readiness: {
      status: "structural_scan_only",
      items: [item({
        reasons: ["attempt_history_requires_reconciliation"],
        platform: "Instagram",
      })],
    },
    rest: async (_q, options) => {
      if (options?.method === "PATCH") {
        patched = options.body;
        return [{
          ...clean.row,
          error_messages: options.body.error_messages,
        }];
      }
      return [];
    },
    read: async () => clean,
    lock: async (_id, fn) => fn(),
  });
  assert.equal(result.status, "repaired");
  assert.equal(result.scrubs, 1);
  assert.equal(result.action, "scrub_soft_scratch");
  assert.equal(patched.error_messages.Publish_Attempt_Count, 0);
  assert.equal(patched.error_messages[PREDUE_SOFT_SCRATCH_RECEIPT].action, "scrub_soft_scratch");
  assert.deepEqual(preDueCommittedIds(result), [OUTPUT]);
});

test("multi clock-sync in one tick repairs both YouTube clock mismatches", async () => {
  const a = "recPredueClock00A";
  const b = "recPredueClock00B";
  const rows = {
    [a]: entry({ due: DUE_SAFE, studio: null, platform: "YouTube", type: "YouTube Short" }),
    [b]: entry({ due: DUE_SAFE, studio: null, platform: "YouTube", type: "YouTube Short" }),
  };
  rows[a].row.airtable_record_id = a;
  rows[b].row.airtable_record_id = b;
  let patches = 0;
  const result = await runPreDueClockRebook({
    STUDIO_MEDIA: { get: async () => null, put: async () => ({ etag: "1" }) },
  }, {
    now: () => NOW,
    sourceOk: () => true,
    healthy: () => true,
    readiness: {
      status: "structural_scan_only",
      items: [
        item({ id: a, output: 1, due: DUE_SAFE, reasons: ["schedule_clock_mismatch"] }),
        item({ id: b, output: 2, due: DUE_SAFE, reasons: ["schedule_clock_mismatch"] }),
      ],
    },
    rest: async (_query, options) => {
      if (options?.method === "PATCH") {
        patches += 1;
        const id = String(_query).includes(a) ? a : b;
        return [{
          ...rows[id].row,
          studio_scheduled_at: options.body.studio_scheduled_at,
          youtube_scheduled_publish_at: options.body.youtube_scheduled_publish_at,
          error_messages: options.body.error_messages,
        }];
      }
      return [];
    },
    read: async (id) => rows[id],
    lock: async (_id, fn) => fn(),
  });
  assert.equal(result.status, "repaired");
  assert.equal(result.syncs, 2);
  assert.equal(patches, 2);
  assert.deepEqual(preDueCommittedIds(result).sort(), [a, b].sort());
});

test("blocked clock repair desks once and skips re-escalation on later ticks", async () => {
  const b = "recPredueClock00B";
  const blockedEntry = entry({ due: DUE_SAFE, studio: null, platform: "YouTube", type: "YouTube Short" });
  blockedEntry.row.airtable_record_id = b;
  blockedEntry.row.error_messages = {};
  blockedEntry.record.fields = {};
  const tickets = [];
  const first = await runPreDueClockRebook({
    STUDIO_MEDIA: { get: async () => null, put: async () => ({ etag: "1" }) },
  }, {
    now: () => NOW,
    sourceOk: () => true,
    healthy: () => true,
    readiness: {
      status: "structural_scan_only",
      items: [item({ id: b, output: 2, due: DUE_SAFE, reasons: ["schedule_clock_mismatch"] })],
    },
    rest: async () => [],
    read: async () => blockedEntry,
    lock: async (_id, fn) => fn(),
    ticketBlocked: async (risk, reason) => {
      tickets.push({ id: risk.id, reason });
      return { ok: true, fingerprint: `blocked:${risk.id}:${reason}` };
    },
  });
  assert.equal(first.status, "ticketed_only");
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].reason, "approval_unverified");

  const dueKey = DUE_SAFE.replace(/[^0-9TZ:.-]/g, "").slice(0, 32);
  const prior = {
    fingerprints: {
      [`predue_risk:${b}:clock_repair_blocked:approval_unverified:${dueKey}`]: new Date(NOW).toISOString(),
    },
  };
  let blockedCalls = 0;
  const again = await runPreDueClockRebook({
    STUDIO_MEDIA: { get: async () => null, put: async () => ({ etag: "1" }) },
  }, {
    now: () => NOW,
    sourceOk: () => true,
    healthy: () => true,
    readiness: {
      status: "structural_scan_only",
      items: [item({ id: b, output: 2, due: DUE_SAFE, reasons: ["schedule_clock_mismatch"] })],
    },
    rest: async () => [],
    read: async () => blockedEntry,
    lock: async (_id, fn) => fn(),
    ticketBlocked: async () => { blockedCalls += 1; return { ok: true, fingerprint: "x" }; },
    loadDeskSent: async () => prior,
  });
  assert.equal(again.status, "ticketed_only");
  assert.equal(again.ticketed[0].skipped, true);
  assert.equal(blockedCalls, 0);
});

test("worker predue lease may clock-repair but still forbids provider dispatch owners", () => {
  const w = readFileSync(new URL("worker.js", import.meta.url), "utf8");
  const block = w.split("// #3159 preventive readiness inventory")[1].split("const qualityLanes")[0];
  assert.match(block, /runPreDueClockRebook/);
  assert.match(block, /preDueCommittedIds/);
  assert.doesNotMatch(block, /studioDispatchApprovedPublish|runStagedFreshVideoPublish|runOutageMaeRebookCron|factoryBatchCronResume/);
});
