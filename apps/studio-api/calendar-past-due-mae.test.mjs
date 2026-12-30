import test from "node:test";
import assert from "node:assert/strict";
import {
  CALENDAR_PAST_DUE_RECEIPT,
  CALENDAR_PAST_DUE_HORIZON_DAYS,
  CALENDAR_PAST_DUE_LEAD_MS,
  CALENDAR_PAST_DUE_LOOKBACK_MS,
  CALENDAR_PAST_DUE_IMMEDIATE_OFFSET_MS,
  calendarPastDueMaeEvidence,
  calendarPastDueHealthyForImmediate,
  calendarPastDueMaeQuery,
  finishedVideoPublishNow,
} from "./calendar-past-due-mae.mjs";
import { scheduleMissClass, commitScheduleMiss, commitOrdinaryMissingReservation, commitPreDueClockRepair } from "./ordinary-missing-reservation.mjs";
import { MAE_SUGGEST_HORIZON_DAYS, MAE_SUGGEST_LEAD_MS } from "./mae-schedule.mjs";

const NOW = Date.parse("2026-12-05T22:40:00.000Z");
const DUE = "2026-12-05T22:30:00.000Z";

const LIVE = Object.freeze([
  {
    n: 1076, rid: "recsq0S1FeqDP0pZb", pid: "recT2rbKX3MF7cVFU",
    puuid: "3d0d5221-9e53-4513-972c-67b70963a97d",
    plat: "Instagram", type: "Instagram Carousel", status: "Ready to Publish",
    render: "Native Photo Route",
    bag: {
      Studio_Publish_Dispatch_Count: 1,
      Studio_Publish_Dispatch_At: "2026-09-29T17:35:52.897Z",
      Publish_Error_Stage: "QA_IG_AP1C_CHILD_CREATION_STALLED",
    },
  },
  {
    n: 1772, rid: "recg6Kpy2msS5ggpO", pid: "recgtK8Z7eNADNtVy",
    puuid: "63c2e81b-0cd1-423d-a033-11366e69bdee",
    plat: "Instagram", type: "Instagram Story", status: "Ready to Schedule",
    render: "Rendered", bag: {},
  },
  {
    n: 3089, rid: "recG4Bf9cFh6yHqq0", pid: "recF7UAn0LkMZZrWZ",
    puuid: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    plat: "Instagram", type: "Instagram Story", status: "Ready to Schedule",
    render: "Rendered", bag: {},
  },
  {
    n: 5915, rid: "reclLhI0NaIYuRsgU", pid: "recgtK8Z7eNADNtVy",
    puuid: "63c2e81b-0cd1-423d-a033-11366e69bdee",
    plat: "Facebook", type: "Facebook Reel", status: "Ready to Publish",
    render: "Rendered",
    bag: {
      Publish_Attempt_Count: 1,
      Studio_Publish_Dispatch_Count: 2,
      Studio_Publish_Dispatch_At: "2026-11-19T10:30:46.252Z",
      Studio_Publish_Dispatch_Note: "overdue-rescue: target=FBS2 | webhook=FAILED 502 | ap0=failed",
    },
  },
  {
    n: 8059, rid: "rec2vayWtSoOmPps3", pid: "recpNlNn6U6eq0M9r",
    puuid: "65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
    plat: "Instagram", type: "Instagram Carousel", status: "Ready to Schedule",
    render: "Native Photo Route",
    bag: {
      Publish_Attempt_Count: 1,
      Studio_Publish_Dispatch_Count: 2,
      Studio_Publish_Dispatch_At: "2026-10-25T09:40:14.560Z",
    },
  },
  {
    n: 8449, rid: "recrEvZIphlqbBhO2", pid: "recT2rbKX3MF7cVFU",
    puuid: "3d0d5221-9e53-4513-972c-67b70963a97d",
    plat: "YouTube", type: "YouTube Short", status: "Ready to Schedule",
    render: "Rendered",
    bag: {
      Studio_Publish_Dispatch_Count: 1,
      Studio_Publish_Dispatch_At: "2026-10-22T02:03:57.095Z",
    },
  },
  {
    n: 10006, rid: "recSbBoXbYtlYSZ1w", pid: "recgtK8Z7eNADNtVy",
    puuid: "63c2e81b-0cd1-423d-a033-11366e69bdee",
    plat: "Instagram", type: "Instagram Carousel", status: "Ready to Schedule",
    render: "Native Photo Route", due: "2026-12-04T13:35:00.000Z",
    bag: {
      Publish_Attempt_Count: 1,
      Studio_Publish_Dispatch_Count: 1,
    },
  },
]);

function entry(tip, overrides = {}) {
  const due = tip.due || DUE;
  const bag = { ...tip.bag, ...(overrides.bag || {}) };
  return {
    profileId: tip.pid,
    profileUuid: tip.puuid,
    profileTimeZone: tip.plat === "YouTube" || tip.pid === "recT2rbKX3MF7cVFU"
      ? "America/Chicago"
      : "America/New_York",
    record: { id: tip.rid, fields: { ...bag } },
    row: {
      id: "11111111-1111-4111-8111-" + String(100000000000 + tip.n).slice(-12),
      airtable_record_id: tip.rid,
      output_number: tip.n,
      platform: tip.plat,
      platform_output_type: tip.type,
      content_item_airtable_id: "recContentItem0001",
      render_status: tip.render,
      final_file_url: tip.type.includes("Carousel") || tip.type.includes("Photo")
        ? null
        : "https://drive.google.com/file/d/example/view",
      do_not_publish: false,
      auto_publish_enabled: true,
      publish_method: "Automated",
      review_status: "Approved",
      output_status: "Approved for Publishing",
      publish_status: tip.status,
      scheduled_post_date: due,
      studio_scheduled_at: tip.type === "YouTube Short" && tip.n === 8449 ? null : due,
      updated_at: "2026-12-05T22:00:00.000Z",
      error_messages: bag,
      ...overrides.row,
    },
  };
}

test("calendar query covers the Home Past Due lookback window", () => {
  const q = calendarPastDueMaeQuery(NOW);
  assert.match(q, /scheduled_post_date=lte\./);
  assert.match(q, /scheduled_post_date=gt\./);
  assert.match(q, /Instagram%20Carousel/);
  assert.match(q, /limit=20/);
  assert.equal(CALENDAR_PAST_DUE_HORIZON_DAYS, 90);
  assert.equal(CALENDAR_PAST_DUE_LEAD_MS, 2 * 3600000);
  // Home Past Due has no age cap; lookback must reach Oct/Nov tips (5378/2485/8926).
  assert.ok(CALENDAR_PAST_DUE_LOOKBACK_MS >= 90 * 24 * 3600000);
  assert.ok(CALENDAR_PAST_DUE_HORIZON_DAYS >= MAE_SUGGEST_HORIZON_DAYS);
  assert.ok(CALENDAR_PAST_DUE_LEAD_MS > MAE_SUGGEST_LEAD_MS);
});

test("live Home Past Due wave matches calendar evidence (not soft-scratch)", () => {
  for (const tip of LIVE) {
    const e = entry(tip);
    const proof = calendarPastDueMaeEvidence(e, NOW);
    assert.ok(proof, String(tip.n));
    assert.equal(proof.kind, "calendar_allowlisted");
    assert.equal(proof.clear_stale_remotes, true);
    assert.equal(proof.reset_publish_status, true);
    assert.equal(proof.immediate_publish, true, String(tip.n));
    assert.equal(proof.leadMs, 0, String(tip.n));
    assert.equal(proof.receipt.provider_retry_authorized, true, String(tip.n));
    assert.equal(proof.receipt.provider_disposition, "healthy_immediate_publish_retry", String(tip.n));
    assert.equal(calendarPastDueHealthyForImmediate(e), true, String(tip.n));
    const miss = scheduleMissClass(e, NOW);
    assert.equal(miss.ok, true, String(tip.n));
    assert.equal(miss.kind, "calendar_past_due_allowlist", String(tip.n));
  }
});

test("#4038 1146: tips older than 72h still match calendar MAE (Home Past Due has no age cap)", () => {
  const oldDue = "2026-11-16T13:30:00.000Z"; // ~19d before NOW — stranded under the old 72h window
  const tip = {
    n: 5378, rid: "rec4jRwGPN5nI4ZYc", pid: "recF7UAn0LkMZZrWZ",
    puuid: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    plat: "Instagram", type: "Instagram Reel", status: "Ready to Schedule",
    render: "Rendered", due: oldDue,
    bag: {
      Studio_Publish_Dispatch_Count: 1,
      Studio_Publish_Dispatch_Note: "held until 2026-11-16T13:30:00.000Z",
    },
  };
  const e = entry(tip);
  const proof = calendarPastDueMaeEvidence(e, NOW);
  assert.ok(proof, "5378 must rebook after lookback expand");
  assert.equal(proof.kind, "calendar_allowlisted");
  assert.equal(proof.immediate_publish, true);
  assert.ok(NOW - Date.parse(oldDue) > 72 * 3600000);
  assert.ok(NOW - Date.parse(oldDue) < CALENDAR_PAST_DUE_LOOKBACK_MS);
  const miss = scheduleMissClass(e, NOW);
  assert.equal(miss.ok, true);
  assert.equal(miss.kind, "calendar_past_due_allowlist");
});

test("confirmed remotes and already-committed same-due receipts refuse calendar MAE", () => {
  const posted = entry(LIVE[1], { bag: { Platform_Post_ID: "1789" } });
  assert.equal(calendarPastDueMaeEvidence(posted, NOW), null);
  assert.equal(scheduleMissClass(posted, NOW).ok, false);

  const container = entry(LIVE[1], { bag: { IG_Story_Container_ID: "18119889413139610" } });
  assert.equal(calendarPastDueMaeEvidence(container, NOW), null);
  assert.equal(scheduleMissClass(container, NOW).reason, "provider_attempt_requires_reconciliation");

  // In-flight reel/carousel containers stay on exact allowlists, not calendar MAE.
  assert.equal(calendarPastDueMaeEvidence(entry(LIVE[2], {
    bag: { Instagram_Reel_Container_ID: "1789" },
  }), NOW), null);

  const committed = entry(LIVE[1], {
    bag: {
      [CALENDAR_PAST_DUE_RECEIPT]: {
        state: "committed",
        output_record_id: LIVE[1].rid,
        scheduled_for: DUE,
      },
    },
  });
  assert.equal(calendarPastDueMaeEvidence(committed, NOW), null);
});

test("healthy calendar MAE books immediate due (not far MAE) and scrubs soft scratch", async () => {
  const tip = LIVE[3]; // 5915 webhook FAILED, no remotes — media still healthy
  const current = entry(tip);
  const writes = [];
  const lane = {
    ok: true,
    lane: { content_profile_id: tip.pid, platform: "facebook" },
    recent_reservations: [],
  };
  const booked = await commitScheduleMiss({}, current, lane, {
    nowMs: NOW,
    rest: async (query, options = {}) => {
      if (options?.method === "PATCH") {
        writes.push(options.body);
        assert.equal(options.body.publish_status, "Ready to Schedule");
        assert.equal(options.body.error_messages.Studio_Publish_Dispatch_Note, "");
        assert.equal(options.body.error_messages.Studio_Publish_Dispatch_Count, 0);
        assert.equal(options.body.error_messages.Publish_Attempt_Count, 0);
        const receipt = options.body.error_messages[CALENDAR_PAST_DUE_RECEIPT];
        assert.equal(receipt.state, "committed");
        assert.equal(receipt.provider_retry_authorized, true);
        assert.equal(receipt.immediate_publish, true);
        assert.equal(receipt.provider_disposition, "healthy_immediate_publish_retry");
        return [{ ...current.row, ...options.body, airtable_record_id: tip.rid }];
      }
      if (String(query).includes("id=eq.")) {
        const body = writes.at(-1) || {};
        return [{
          ...current.row,
          ...body,
          airtable_record_id: tip.rid,
          error_messages: body.error_messages || current.row.error_messages,
        }];
      }
      return [];
    },
    atomic: async (_env, args, callbacks) => {
      assert.match(args.operation_id, /^calendar-past-due:/);
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const selected = Date.parse(plan.selectedIso);
      assert.ok(selected < NOW);
      assert.ok(selected >= NOW - CALENDAR_PAST_DUE_IMMEDIATE_OFFSET_MS - 2000);
      const written = await callbacks.write(plan, {});
      assert.equal(await callbacks.verify(written, plan), plan.selectedIso);
      return { atomic_schedule: true };
    },
  });
  assert.equal(booked.ok, true);
  assert.equal(booked.kind, "calendar_past_due_allowlist");
  assert.equal(booked.provider_calls, 0);
  assert.ok(Date.parse(booked.scheduled_for) < NOW);
  assert.equal(writes.length, 1);
});

test("rate-limit park is not healthy for immediate publish", () => {
  const tip = LIVE[1];
  const e = entry(tip, {
    bag: { Publish_Error_Stage: "FACEBOOK_STORY_RATE_LIMIT_368" },
    row: {
      publish_asset_url: "https://media.chicagoshining.com/studio/previews/recx/jobs/job-x.mp4",
      platform_output_type: "Facebook Story",
      platform: "Facebook",
    },
  });
  // Force Facebook Story type on the tip clone
  e.row.platform = "Facebook";
  e.row.platform_output_type = "Facebook Story";
  e.row.publish_asset_url = "https://media.chicagoshining.com/studio/previews/recx/jobs/job-x.mp4";
  assert.equal(calendarPastDueHealthyForImmediate(e), false);
});

const FINISHED_URL = "https://media.chicagoshining.com/studio/previews/finished-video/recro0qw0grA16hf3/a160c2361fd54235b6.mp4";
const FINISHED_NOTES = "origin=az-finished-video; ez-input=finished-video. Finished passthrough. az-auto-queue=1. az-publish-mode=immediate.";
function finishedEntry({ bag = {}, row = {} } = {}) {
  const tip = { ...LIVE[3], n: 11422, rid: "recZ7rLt6PsMYd5YB", status: "Ready to Schedule", bag: {} };
  return entry(tip, {
    bag: { Output_Notes: FINISHED_NOTES, FB_Slideshow_Status: "Ready to Render", ...bag },
    row: { final_file_url: FINISHED_URL, publish_asset_url: FINISHED_URL, ...row },
  });
}
function finishedLane(e) {
  return { ok: true, lane: { content_profile_id: e.profileId, platform: "facebook" }, recent_reservations: [] };
}

test("#4208 finished Publish Now calendar recovery writes and verifies Ready to Publish, not Ready to Schedule", async () => {
  const e = finishedEntry({ bag: { Publish_Attempt_Count: 1, Studio_Publish_Dispatch_Count: 1 } });
  const writes = [];
  const result = await commitScheduleMiss({}, e, finishedLane(e), {
    nowMs: NOW,
    rest: async (_query, options = {}) => {
      if (options.method === "PATCH") writes.push(options.body);
      return [{ ...e.row, ...writes.at(-1) }];
    },
    atomic: async (_env, _args, callbacks) => {
      const plan = await callbacks.plan({ occupied_reservations: [] });
      assert.ok(Date.parse(plan.selectedIso) <= NOW);
      const written = await callbacks.write(plan, {});
      assert.equal(await callbacks.verify(written, plan), plan.selectedIso);
      return { atomic_schedule: true };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].publish_status, "Ready to Publish");
  assert.equal(writes[0].error_messages.Output_Notes, FINISHED_NOTES);
  assert.equal(writes[0].error_messages[CALENDAR_PAST_DUE_RECEIPT].immediate_publish, true);
  assert.equal(result.provider_calls, 0);
});

test("#4208 already-committed due reservation repairs status without changing due or media", async () => {
  const e = finishedEntry({ bag: {
    [CALENDAR_PAST_DUE_RECEIPT]: { state: "committed", output_record_id: "recZ7rLt6PsMYd5YB", scheduled_for: DUE, immediate_publish: true },
  } });
  const writes = [];
  assert.equal(finishedVideoPublishNow(e), true);
  assert.ok(calendarPastDueMaeEvidence(e, NOW), "status mismatch must not be deduped");
  const result = await commitScheduleMiss({}, e, finishedLane(e), {
    nowMs: NOW,
    rest: async (query, options = {}) => {
      assert.match(query, /updated_at=eq\./);
      assert.match(query, /scheduled_post_date=eq\./);
      assert.equal(options.method, "PATCH");
      writes.push(options.body);
      return [{ ...e.row, ...options.body }];
    },
    atomic: async () => ({ already_committed: true, reservation: { scheduled_iso: DUE } }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.already_committed, true);
  assert.equal(result.provider_calls, 0);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].publish_status, "Ready to Publish");
  assert.equal(writes[0].scheduled_post_date, undefined);
  assert.equal(writes[0].final_file_url, undefined);
  assert.equal(writes[0].error_messages.Output_Notes, FINISHED_NOTES);
  const armed = finishedEntry({ row: { publish_status: "Ready to Publish" }, bag: writes[0].error_messages });
  assert.equal(calendarPastDueMaeEvidence(armed, NOW), null, "armed immediate row must not be recycled");
});

test("#4208 finished Publish Now blocks future MAE and preserves provider/hold evidence", async () => {
  for (const overrides of [
    { bag: { FB_Slideshow_Meta_Video_ID: "123" } },
    { bag: { FB_Slideshow_Meta_Upload_URL: "https://provider.example/upload" } },
    { bag: { Publish_Locked_By: "FBS3" } },
    { bag: { Publish_Error_Stage: "FBS3_RATE_LIMIT" } },
    { row: { publish_status: "Publishing" } },
    { row: { publish_hold_reason: "operator hold" } },
    { row: { auto_publish_enabled: false } },
  ]) {
    const e = finishedEntry(overrides);
    assert.equal(scheduleMissClass(e, NOW).ok, false);
  }
  const e = finishedEntry({ row: { scheduled_post_date: new Date(NOW + 60000).toISOString() } });
  const forbidden = async () => { throw new Error("must not book future MAE"); };
  assert.equal((await commitOrdinaryMissingReservation({}, e, finishedLane(e), { nowMs: NOW, rest: forbidden, atomic: forbidden })).ok, false);
  assert.equal((await commitPreDueClockRepair({}, e, finishedLane(e), { nowMs: NOW, rest: forbidden, atomic: forbidden })).ok, false);
  const scheduled = finishedEntry({ bag: { Output_Notes: FINISHED_NOTES.replace("immediate", "scheduled") } });
  assert.equal(finishedVideoPublishNow(scheduled), false);
});

const HEALED_REEL_CDN = "https://media.chicagoshining.com/studio/previews/recJTxzoNdLj10Yan/jobs/job-20261023205912-85d84118.mp4";
function healedFacebookReelEntry(overrides = {}) {
  const tip = {
    ...LIVE[3], n: 9109, rid: "recSOZAK2qAEoD1Pr", status: "Ready to Publish",
    bag: {
      FB_Slideshow_Status: "Video Ready",
      FB_Slideshow_Public_URL: HEALED_REEL_CDN,
      Publish_Asset_URL: HEALED_REEL_CDN,
      Studio_Publish_Dispatch_Note: "fb-reel-ready-public: Video Ready",
    },
  };
  return entry(tip, {
    ...overrides,
    bag: { ...tip.bag, ...(overrides.bag || {}) },
    row: { publish_asset_url: HEALED_REEL_CDN, ...(overrides.row || {}) },
  });
}

test("Chicago 9109 calendar MAE keeps healed Facebook Reel Video Ready with public CDN", async () => {
  const current = healedFacebookReelEntry();
  const writes = [];
  const lane = {
    ok: true,
    lane: { content_profile_id: current.profileId, platform: "facebook" },
    recent_reservations: [],
  };
  const booked = await commitScheduleMiss({}, current, lane, {
    nowMs: NOW,
    rest: async (query, options = {}) => {
      if (options?.method === "PATCH") {
        writes.push(options.body);
        return [{ ...current.row, ...options.body, airtable_record_id: current.row.airtable_record_id }];
      }
      if (String(query).includes("id=eq.")) {
        const body = writes.at(-1) || {};
        return [{
          ...current.row,
          ...body,
          airtable_record_id: current.row.airtable_record_id,
          error_messages: body.error_messages || current.row.error_messages,
        }];
      }
      return [];
    },
    atomic: async (_env, args, callbacks) => {
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan, {});
      assert.equal(await callbacks.verify(written, plan), plan.selectedIso);
      return { atomic_schedule: true };
    },
  });
  assert.equal(booked.ok, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].error_messages.FB_Slideshow_Status, "Video Ready");
  assert.equal(writes[0].error_messages.FB_Slideshow_Public_URL, HEALED_REEL_CDN);

  const committed = healedFacebookReelEntry({
    bag: {
      [CALENDAR_PAST_DUE_RECEIPT]: {
        state: "committed", output_record_id: "recSOZAK2qAEoD1Pr", scheduled_for: DUE, immediate_publish: true,
      },
    },
  });
  const alignWrites = [];
  const aligned = await commitScheduleMiss({}, committed, lane, {
    nowMs: NOW,
    rest: async (_query, options = {}) => {
      if (options?.method === "PATCH") {
        alignWrites.push(options.body);
        return [{ ...committed.row, ...options.body }];
      }
      return [{ ...committed.row, error_messages: alignWrites.at(-1)?.error_messages || committed.row.error_messages }];
    },
    atomic: async () => ({ already_committed: true, reservation: { scheduled_iso: DUE } }),
  });
  assert.equal(aligned.ok, true);
  assert.equal(alignWrites.length, 1);
  assert.equal(alignWrites[0].error_messages.FB_Slideshow_Status, "Video Ready");

  const stale = healedFacebookReelEntry({ bag: { FB_Slideshow_Public_URL: "", Publish_Asset_URL: "" }, row: { publish_asset_url: "" } });
  const staleWrites = [];
  const reset = await commitScheduleMiss({}, stale, {
    ok: true,
    lane: { content_profile_id: stale.profileId, platform: "facebook" },
    recent_reservations: [],
  }, {
    nowMs: NOW,
    rest: async (query, options = {}) => {
      if (options?.method === "PATCH") {
        staleWrites.push(options.body);
        return [{ ...stale.row, ...options.body, airtable_record_id: stale.row.airtable_record_id }];
      }
      if (String(query).includes("id=eq.")) {
        const body = staleWrites.at(-1) || {};
        return [{
          ...stale.row,
          ...body,
          airtable_record_id: stale.row.airtable_record_id,
          error_messages: body.error_messages || stale.row.error_messages,
        }];
      }
      return [];
    },
    atomic: async (_env, _args, callbacks) => {
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan, {});
      assert.equal(await callbacks.verify(written, plan), plan.selectedIso);
      return { atomic_schedule: true };
    },
  });
  assert.equal(reset.ok, true);
  assert.equal(staleWrites[0].error_messages.FB_Slideshow_Status, "Ready to Render");
});

test("#4874 committed recovery ignores cleared provider counters without hiding real errors", () => {
  const tip = { ...LIVE[3], n: 9072, status: "Ready to Schedule", bag: {} };
  const receipt = { state: "committed", output_record_id: tip.rid, scheduled_for: DUE };
  const committed = (bag = {}) => entry(tip, {
    bag: { [CALENDAR_PAST_DUE_RECEIPT]: receipt, ...bag },
  });
  for (const zero of [0, "0", " 0 "]) {
    const e = committed({ IG_Story_Attempt_Count: zero, FB_Slideshow_Attempt_Count: zero });
    assert.equal(calendarPastDueMaeEvidence(e, NOW), null, "cleared counters must not rebook");
  }
  const fieldsOnly = committed();
  fieldsOnly.record.fields.IG_Story_Attempt_Count = 0;
  fieldsOnly.record.fields.FB_Slideshow_Attempt_Count = "0";
  assert.equal(calendarPastDueMaeEvidence(fieldsOnly, NOW), null);
  for (const scratch of [
    { IG_Story_Attempt_Count: 1 },
    { FB_Slideshow_Attempt_Count: "2" },
    { FB_Slideshow_Attempt_Count: "invalid" },
    { IG_Story_Attempt_Count: 0, Publish_Error_Stage: "FAILED" },
  ]) {
    assert.equal(calendarPastDueMaeEvidence(committed(scratch), NOW)?.receipt.soft_scratch_present, true);
  }
  assert.equal(calendarPastDueMaeEvidence(committed({ Platform_Post_ID: "1789", FB_Slideshow_Attempt_Count: 2 }), NOW), null);
  assert.equal(calendarPastDueMaeEvidence(entry(tip, { bag: { FB_Slideshow_Attempt_Count: 0 } }), NOW)?.receipt.soft_scratch_present, false);
});
