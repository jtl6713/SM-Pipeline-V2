import test from "node:test";
import assert from "node:assert/strict";
import { homeApprovedCalendarCounts } from "./home-approved-calendar-counts.mjs";
import { homeApprovedExceptionKind, homeOverdueDueAt } from "./profile-summary-classification.mjs";
import { retryableToday, sameDayMissSignature, scheduledDayStillOpen } from "./same-day-publish-grace.mjs";

const now = Date.parse("2026-12-03T19:17:00Z");
const today = "2026-12-03T16:30:00Z";
const yesterday = "2026-12-02T16:30:00Z";
const approved = {
  platform: "Instagram",
  platform_output_type: "Instagram Reel",
  review_status: "Approved",
  output_status: "Approved for Publishing",
  publish_status: "Ready to Schedule",
  auto_publish_enabled: true,
  render_status: "Rendered",
  final_file_url: "https://media.example/video.mp4",
};

test("a missed slot stays in Past Due and is retryable only inside the live five-minute window", () => {
  const late = { ...approved, scheduled_post_date: today };
  assert.equal(scheduledDayStillOpen(Date.parse(today), now), true);
  assert.equal(sameDayMissSignature(late, now), "");
  assert.equal(retryableToday(late, now), false);
  assert.equal(homeApprovedExceptionKind(late, now), "approved_past_due");
  const freshDue = new Date(now - 60_000).toISOString();
  const row = { ...approved, scheduled_post_date: freshDue };
  assert.equal(sameDayMissSignature(row, now), "same_day_slot_miss");
  assert.equal(retryableToday(row, now), true);
  assert.ok(homeOverdueDueAt(row, now) > 0);
  const counts = homeApprovedCalendarCounts([row], now);
  assert.equal(counts.past_due, 1);
  assert.equal(counts.retryable_today, 1);
  assert.equal(homeApprovedCalendarCounts([late], now).past_due, 1);
  assert.equal(homeApprovedCalendarCounts([late], now).retryable_today, 0);
  assert.equal(homeApprovedCalendarCounts([row], Date.parse("2026-12-04T06:00:00Z")).retryable_today, 0);
});

test("defects and prior attempts stay in the Past Due census and are not retryable today", () => {
  const lateMedia = {
    ...approved, scheduled_post_date: today,
    SM_Factory_Supabase_Approval_Receipt: { approved_at: "2026-12-03T17:00:00Z" },
  };
  assert.equal(sameDayMissSignature(lateMedia, now), "");
  const freshLateMedia = {
    ...lateMedia,
    scheduled_post_date: new Date(now - 60_000).toISOString(),
    SM_Factory_Supabase_Approval_Receipt: { approved_at: new Date(now - 30_000).toISOString() },
  };
  assert.equal(sameDayMissSignature(freshLateMedia, now), "media_ready_after_slot");
  assert.equal(homeApprovedExceptionKind(lateMedia, now), "approved_past_due");
  const rebooked = {
    ...approved, scheduled_post_date: today,
    studio_publish_dispatch_count: 1,
    studio_publish_dispatch_at: "2026-12-01T15:00:00Z",
    Studio_Overdue_MAE_Recovery_Receipt: { state: "committed" },
  };
  assert.equal(retryableToday(rebooked, now), false);
  assert.equal(homeApprovedExceptionKind(rebooked, now), "approved_past_due");
  const held = {
    ...approved, platform: "TikTok", platform_output_type: "TikTok Video",
    scheduled_post_date: today, studio_publish_dispatch_count: 1,
    studio_publish_dispatch_note: "held until 2026-12-03T16:30:00.000Z",
    tiktok_draft_status: "Waiting for Schedule",
  };
  assert.equal(retryableToday(held, now), false);
  assert.equal(homeApprovedExceptionKind(held, now), "approved_past_due");
  const gallery = {
    ...approved, platform: "Facebook", platform_output_type: "Facebook Photo Set",
    scheduled_post_date: today, render_status: "Native Photo Route",
    assets_ready_count: 0, image_count: 4,
  };
  assert.equal(retryableToday(gallery, now), false);
  assert.equal(homeApprovedExceptionKind(gallery, now), "approved_past_due");
  const duration = {
    ...approved, scheduled_post_date: today,
    publish_error_message: "Rendered video duration did not match the request",
  };
  assert.equal(retryableToday(duration, now), false);
  assert.equal(homeApprovedExceptionKind(duration, now), "approved_past_due");
  const remote = { ...approved, scheduled_post_date: today, platform_post_id: "1789" };
  assert.equal(retryableToday(remote, now), false);
  assert.equal(homeApprovedExceptionKind(remote, now), "approved_past_due");
  assert.equal(homeApprovedExceptionKind({ ...approved, scheduled_post_date: yesterday }, now), "approved_past_due");
  assert.equal(retryableToday({ ...approved, scheduled_post_date: yesterday }, now), false);
});
