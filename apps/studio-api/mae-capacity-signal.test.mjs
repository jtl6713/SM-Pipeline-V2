import test from "node:test";
import assert from "node:assert/strict";
import {
  MAE_CAPACITY_KIND,
  maeCapacityReceiptKey,
  maeCapacityDeskFingerprint,
  maeCapacityDeskPayload,
  recordMaeCapacityExhaustion,
} from "./mae-capacity-signal.mjs";
import { MAE_SUGGEST_HORIZON_DAYS, maeScheduleNextSlot } from "./mae-schedule.mjs";
import { commitPreDueClockRepair } from "./ordinary-missing-reservation.mjs";

const PROFILE = "recCapacityProf01";
const OUTPUT = "recCapacityOut0001";
const NOW = Date.parse("2026-12-05T18:00:00.000Z");

test("capacity receipt key and desk fingerprint are profile×platform stable", () => {
  assert.equal(
    maeCapacityReceiptKey(PROFILE, "Instagram"),
    "studio/state/4038-mae-capacity/v1/recCapacityProf01_Instagram.json",
  );
  assert.equal(
    maeCapacityDeskFingerprint(PROFILE, "Instagram"),
    "mae_capacity_exhausted:recCapacityProf01:Instagram",
  );
  const body = maeCapacityDeskPayload({
    profileId: PROFILE,
    platform: "Instagram",
    outputRecordId: OUTPUT,
    horizonDays: 30,
    occupiedCount: 296,
    source: "predue_clock_rebook",
    nowMs: NOW,
  });
  assert.equal(body.type, "desk_incident");
  assert.equal(body.payload.kind, MAE_CAPACITY_KIND);
  assert.equal(body.payload.class, "transient");
  assert.match(body.payload.diagnosis, /measure-only/);
  assert.doesNotMatch(body.payload.diagnosis, /allowlist by default/);
});

test("recordMaeCapacityExhaustion writes R2 receipt and posts desk once", async () => {
  const objects = new Map();
  const tickets = [];
  const env = {
    STUDIO_MEDIA: {
      put: async (key, value) => {
        objects.set(key, value);
        return {};
      },
    },
  };
  const out = await recordMaeCapacityExhaustion(env, {
    profileId: PROFILE,
    platform: "YouTube",
    outputRecordId: OUTPUT,
    horizonDays: MAE_SUGGEST_HORIZON_DAYS,
    occupiedCount: 296,
    source: "schedule_miss",
    nowMs: NOW,
    ticket: async (event) => {
      tickets.push(event);
      return { ok: true, status: 200, fingerprint: maeCapacityDeskFingerprint(event.profileId, event.platform) };
    },
  });
  assert.equal(out.status, "recorded");
  assert.equal(tickets.length, 1);
  const key = maeCapacityReceiptKey(PROFILE, "YouTube");
  assert.ok(objects.has(key));
  const receipt = JSON.parse(objects.get(key));
  assert.equal(receipt.kind, MAE_CAPACITY_KIND);
  assert.equal(receipt.horizon_days, 90);
  assert.equal(receipt.occupied_count, 296);
  assert.equal(receipt.owner_directive, "issue_4038_occupancy_audit_measure_only");
});

test("predue clock rebook surfaces mae_capacity_exhausted without writing a slot", async () => {
  const due = new Date(NOW + 5 * 60 * 1000).toISOString();
  const entry = {
    profileId: PROFILE,
    profileUuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    profileTimeZone: "America/Chicago",
    row: {
      id: "bbbbbbbb-cccc-dddd-eeee-ffffffffffff",
      airtable_record_id: OUTPUT,
      platform: "Instagram",
      platform_output_type: "Instagram Reel",
      scheduled_post_date: due,
      studio_scheduled_at: null,
      updated_at: "2026-12-05T17:00:00.000Z",
      publish_method: "Automated",
      review_status: "Approved",
      output_status: "Approved for Publishing",
      do_not_publish: false,
      auto_publish_enabled: true,
      published_at: null,
      platform_post_url: null,
      publish_hold_reason: null,
      content_item_airtable_id: "recContentItem001",
      error_messages: {
        SM_Factory_Supabase_Approval_Receipt: {
          authority: "supabase",
          output_record_id: OUTPUT,
          profile_record_id: PROFILE,
          scheduled_for: due,
        },
      },
    },
    record: {
      fields: {
        SM_Factory_Supabase_Approval_Receipt: {
          authority: "supabase",
          output_record_id: OUTPUT,
          profile_record_id: PROFILE,
          scheduled_for: due,
        },
      },
    },
  };
  const lane = {
    ok: true,
    bypass: false,
    quarantine: false,
    lock: {},
    lane: { content_profile_id: PROFILE, platform: "instagram" },
    recent_reservations: [],
  };
  const signals = [];
  const env = {
    STUDIO_MEDIA: {
      put: async (key, value) => {
        signals.push({ key, value: JSON.parse(value) });
        return {};
      },
    },
    TASKS_ACTIVITY_URL: "https://example.test/agent-activity/log-event",
  };
  const dense = [];
  for (;;) {
    const slot = maeScheduleNextSlot({
      timeZone: "America/Chicago",
      now: new Date(NOW),
      horizonDays: MAE_SUGGEST_HORIZON_DAYS,
      laneOccupiedMs: dense,
      platformOccupiedMs: dense,
      leadMs: 10 * 60 * 1000,
    });
    if (!slot.ok) break;
    dense.push(Date.parse(slot.iso));
    if (dense.length > 5000) throw new Error("capacity fill did not terminate");
  }
  assert.ok(dense.length > 200, "fixture must exhaust the 90-day MAE horizon");
  const rest = async (query) => {
    if (String(query).includes("scheduled_post_date=gt.")) {
      const page = new URLSearchParams(String(query).split("?")[1]);
      const from = Number(page.get("offset") || 0);
      return dense.map((ms, i) => ({
        airtable_record_id: "recOcc" + String(i).padStart(10, "0"),
        scheduled_post_date: new Date(ms).toISOString(),
      })).slice(from, from + Number(page.get("limit") || 500));
    }
    throw new Error("unexpected rest " + query);
  };
  let patches = 0;
  const atomic = async (_e, _args, callbacks) => {
    await callbacks.plan({ occupied_reservations: [] });
    patches += 1;
    return { atomic_schedule: true };
  };
  const originalFetch = globalThis.fetch;
  const deskPosts = [];
  globalThis.fetch = async (_url, opts) => {
    deskPosts.push(JSON.parse(opts.body));
    return { ok: true, status: 200 };
  };
  try {
    const booked = await commitPreDueClockRepair(env, entry, lane, {
      nowMs: NOW, rest, atomic, timeZone: "America/Chicago",
    });
    assert.equal(booked.ok, false);
    assert.equal(booked.reason, "mae_capacity_exhausted");
    assert.equal(booked.writes, 0);
    assert.equal(patches, 0);
    assert.ok(signals.some((row) => row.key.includes("4038-mae-capacity")));
    assert.equal(deskPosts.length, 1);
    assert.equal(deskPosts[0].payload.kind, MAE_CAPACITY_KIND);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
