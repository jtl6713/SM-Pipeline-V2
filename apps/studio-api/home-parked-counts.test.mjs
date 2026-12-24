import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homeApprovedCalendarCounts, homeParkedCounts, homeParkedKind } from "./home-approved-calendar-counts.mjs";
import { homeIsUnpublishedFailure } from "./profile-summary-classification.mjs";

const NOW = Date.parse("2026-12-24T16:00:00Z");
const row = (extra = {}) => ({ id: "recAAAAAAAAAAAAAA", platform: "Instagram", review_status: "Approved",
  output_status: "Approved for Publishing", publish_status: "Ready to Publish", studio_state: "Approved",
  auto_publish_enabled: true, scheduled_post_date: "2026-12-20T11:40:00Z", ...extra });
const VERIFY = { platform: "Facebook", publish_status: "Failed", publish_error_stage: "FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING" };

test("parked posts land in one bucket and never overlap Past Due or Failed", () => {
  const cases = [
    [row(), "", 1, false],
    [row({ publish_hold_reason: "Voiceover missing" }), "held", 0, false],
    [row({ auto_publish_enabled: false }), "held", 0, false],
    [row({ publish_error_stage: "RESCUE_SKIP" }), "held", 0, false],
    [row({ platform: "Facebook", publish_status: "Failed", publish_error_stage: "FACEBOOK_STORY_RATE_LIMIT_368" }), "held", 0, false],
    [row(VERIFY), "unconfirmed", 0, false],
    [row({ publish_error_stage: "AP1_IGS_PUBLISHED_UNVERIFIED", publish_hold_reason: "x" }), "unconfirmed", 0, false],
    [row({ publish_status: "Failed" }), "", 0, true],
    [row({ publish_hold_reason: "x", scheduled_post_date: "2026-12-30T00:00:00Z" }), "", 0, false],
    [row({ publish_hold_reason: "x", do_not_publish: true }), "", 0, false],
    [row({ publish_hold_reason: "x", published_at: "2026-12-20T12:00:00Z" }), "", 0, false],
    [row({ publish_hold_reason: "x", review_status: "Changes Requested" }), "", 0, false],
  ];
  for (const [r, kind, pastDue, failed] of cases) {
    assert.equal(homeParkedKind(r, NOW), kind, JSON.stringify(r));
    assert.equal(homeApprovedCalendarCounts([r], NOW).past_due, pastDue, JSON.stringify(r));
    assert.equal(homeIsUnpublishedFailure(r), failed, JSON.stringify(r));
  }
  assert.deepEqual(homeParkedCounts(cases.map(([r]) => r), NOW), { held_past_due: 4, unconfirmed: 2 });
  assert.deepEqual(homeParkedCounts([], NOW), { held_past_due: 0, unconfirmed: 0 });
});

test("Home rows and the issues section both carry the parked counts", () => {
  const source = readFileSync(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(source, /\.\.\.homeParkedCounts\(mappedOutputs, evaluationAtMs\)/);
  assert.match(source, /issues: \[[^\]]*"held_past_due", "unconfirmed"\]/);
});

test("drill-down lists use the same buckets as the Home counts and say why", async () => {
  const { supabaseFocusedExceptionFilter } = await import("./supabase-pipeline-reads.mjs");
  const { homeParkedReason } = await import("./home-approved-calendar-counts.mjs");
  const clock = "2026-12-24T16:00:00Z";
  assert.match(supabaseFocusedExceptionFilter("held_past_due", clock), /review_status=eq\.Approved&do_not_publish=eq\.false&published_at=is\.null&scheduled_post_date=lte\./);
  assert.match(supabaseFocusedExceptionFilter("unconfirmed", clock), /platform=in\.\(Facebook,Instagram\)&or=\(scheduled_post_date\.lte\..*AP1_IGS_PUBLISHED_UNVERIFIED\)\)$/);
  const route = readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  assert.match(route, /focusedMode === "held_past_due" \? row\.home_parked_kind === "held"/);
  assert.match(route, /focusedMode === "unconfirmed" \? row\.home_parked_kind === "unconfirmed"/);
  assert.equal(homeParkedReason(row({ publish_hold_reason: "Voiceover missing" }), "held"), "Voiceover missing");
  assert.match(homeParkedReason(row(VERIFY), "unconfirmed"), /no saved proof/);
  assert.equal(homeParkedReason(row(), ""), "");
});
