import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  homeOverdueDueAt,
  homeApprovedExceptionKind,
  homeApprovedUpcomingAt,
} from "./profile-summary-classification.mjs";

const NOW = Date.parse("2026-12-17T23:00:00.000Z");
const due = "2026-12-16T18:00:00.000Z";

function tip(extra = {}) {
  return {
    platform: "TikTok",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    publish_status: "Ready to Publish",
    auto_publish_enabled: true,
    scheduled_post_date: due,
    ...extra,
  };
}

test("publish_hold_reason leaves Home Past Due even when auto_publish stays on", () => {
  const held = tip({
    publish_hold_reason: "Issue #2618 media QA: wrong imagery",
  });
  assert.equal(homeOverdueDueAt(held), 0);
  assert.equal(homeApprovedExceptionKind(held, NOW), "");
  // V6 calendar Past Due is driven by approved_future_at stamps.
  assert.equal(homeApprovedUpcomingAt(held), 0);
  assert.ok(homeApprovedUpcomingAt(tip()) > 0);
  assert.ok(homeOverdueDueAt(tip()) > 0);
  assert.equal(homeApprovedExceptionKind(tip(), NOW), "approved_past_due");
});

test("Home overview select projects typed publish_hold_reason", () => {
  const reads = readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  const overview = reads.slice(
    reads.indexOf("const OVERVIEW_OUTPUT_SELECT = ["),
    reads.indexOf("const OVERVIEW_IDEA_SELECT"),
  );
  assert.match(overview, /"publish_hold_reason"/);
});
