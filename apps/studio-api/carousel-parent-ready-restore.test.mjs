import assert from "node:assert/strict";
import test from "node:test";
import {
  carouselParentReadyRestoreCandidate,
  carouselParentReadyRestorePatch,
  PARENT_READY_RESTORE_PRIORITY_IDS,
  PARENT_READY_RESTORE_RECEIPT,
} from "./carousel-parent-ready-restore.mjs";
import { carouselCronCandidateAdmission } from "./carousel-cron-legacy-admission.mjs";

const NOW = Date.parse("2026-12-06T06:30:00Z");

function tip(overrides = {}) {
  return {
    airtable_record_id: "recsq0S1FeqDP0pZb",
    output_number: 1076,
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    do_not_publish: false,
    auto_publish_enabled: true,
    test_run_id: null,
    published_at: null,
    platform_post_url: null,
    scheduled_post_date: "2026-12-06T03:27:53.126Z",
    ig_carousel_status: "Retry Pending",
    error_messages: {
      IG_Carousel_Parent_Container_ID: "17907047976575604",
    },
    ...overrides,
  };
}

test("#4038 parent-ready restore admits Retry Pending with durable parent", () => {
  assert.equal(carouselParentReadyRestoreCandidate(tip(), NOW), true);
  const patch = carouselParentReadyRestorePatch(tip(), NOW);
  assert.equal(patch.body.ig_carousel_status, "Parent Ready");
  assert.equal(patch.body.do_not_publish, false);
  assert.equal(patch.body.error_messages.IG_Carousel_Parent_Container_ID, "17907047976575604");
  assert.ok(patch.body.error_messages[PARENT_READY_RESTORE_RECEIPT]);
  assert.ok(PARENT_READY_RESTORE_PRIORITY_IDS.includes("recsq0S1FeqDP0pZb"));
});

test("#4038 parent-ready restore clears false Do_Not_Publish on Parent Ready", () => {
  const row = tip({ ig_carousel_status: "Parent Ready", do_not_publish: true });
  assert.equal(carouselParentReadyRestoreCandidate(row, NOW), true);
  assert.equal(carouselParentReadyRestorePatch(row, NOW).body.do_not_publish, false);
});

test("parent-ready restore refuses an ERROR or EXPIRED parent container", () => {
  assert.equal(carouselParentReadyRestoreCandidate(tip({
    error_messages: {
      IG_Carousel_Parent_Container_ID: "17907047976575604",
      IG_Carousel_Parent_Status: "ERROR",
    },
  }), NOW), false);
  assert.equal(carouselParentReadyRestoreCandidate(tip({
    error_messages: {
      IG_Carousel_Parent_Container_ID: "17907047976575604",
      IG_Carousel_Parent_Status: "EXPIRED",
    },
  }), NOW), false);
});

test("#4038 parent-ready restore skips healthy Parent Ready and blank parents", () => {
  assert.equal(carouselParentReadyRestoreCandidate(tip({
    ig_carousel_status: "Parent Ready", do_not_publish: false,
  }), NOW), false);
  assert.equal(carouselParentReadyRestoreCandidate(tip({
    error_messages: {},
  }), NOW), false);
  assert.equal(carouselParentReadyRestoreCandidate(tip({
    published_at: "2026-12-06T04:00:00Z",
  }), NOW), false);
});

test("#4038 AP4C/AP5C continuation skips historical CREATE audit when parent exists", () => {
  const now = Date.parse("2026-11-22T04:00:00Z");
  const row = {
    id: "recsq0S1FeqDP0pZb",
    fields: {
      Platform: "Instagram", Platform_Output_Type: "Instagram Carousel",
      Review_Status: "Approved", Output_Status: "Approved for Publishing",
      Do_Not_Publish: false, Auto_Publish_Enabled: true,
      Scheduled_Post_Date: "2026-10-22T18:30:00Z",
      IG_Carousel_Parent_Container_ID: "17907047976575604",
    },
  };
  assert.equal(carouselCronCandidateAdmission(row, "ap4c", now).eligible, true);
  assert.equal(carouselCronCandidateAdmission(row, "ap5c", now).eligible, true);
  assert.equal(carouselCronCandidateAdmission(row, "ap2c", now).eligible, true);
  assert.equal(carouselCronCandidateAdmission(row, "ap1c", now).eligible, false);
  assert.equal(carouselCronCandidateAdmission(row, "ap3c", now).reason,
    "historical_provider_operations_need_audit");
});
