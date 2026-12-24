import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  carouselFailedParentRecreateCandidate,
  carouselFailedParentRecreatePatch,
  FAILED_PARENT_RECREATE_RECEIPT,
} from "./carousel-failed-parent-recreate.mjs";
import { leanReceiptExpectedTyped } from "./supabase-pipeline-reads.mjs";

const NOW = Date.parse("2026-12-19T00:53:00Z");

function tip(overrides = {}) {
  return {
    airtable_record_id: "recdQrSqwpeSKnlFa",
    output_number: 10123,
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    do_not_publish: false,
    auto_publish_enabled: true,
    test_run_id: null,
    published_at: null,
    platform_post_url: null,
    scheduled_post_date: "2026-12-19T00:45:14.005Z",
    publish_status: "Ready to Publish",
    publish_hold_reason: null,
    publish_retry_eligible: true,
    ig_carousel_status: "Parent Ready",
    ig_carousel_child_count: 4,
    ig_carousel_children_ready_count: 4,
    error_messages: {
      IG_Carousel_Parent_Container_ID: "18139965643783117",
      IG_Carousel_Parent_Status: "ERROR",
      IG_Carousel_Parent_Response_JSON: "{\"status\":\"Error: Media upload has failed with error code 2207032\",\"status_code\":\"ERROR\"}",
      IG_Carousel_Error_Message: "AP4C media_publish failed. HTTP 400: Fatal",
    },
    ...overrides,
  };
}

test("failed parent 2207032 with finished children is eligible for one parent recreate", () => {
  assert.equal(carouselFailedParentRecreateCandidate(tip(), NOW), true);
  const patch = carouselFailedParentRecreatePatch(tip(), NOW);
  assert.equal(patch.body.ig_carousel_status, "Children Ready");
  assert.equal(patch.body.error_messages.IG_Carousel_Parent_Container_ID, undefined);
  assert.equal(patch.body.error_messages.IG_Carousel_Parent_Status, "Not Created");
  assert.equal(patch.body.error_messages[FAILED_PARENT_RECREATE_RECEIPT].failed_parent_container_id, "18139965643783117");
  assert.equal(patch.body.scheduled_post_date, undefined);
});

test("failed parent recreate refuses a second attempt, unfinished children, and a published row", () => {
  assert.equal(carouselFailedParentRecreateCandidate(tip({
    error_messages: {
      ...tip().error_messages,
      [FAILED_PARENT_RECREATE_RECEIPT]: { failed_parent_container_id: "18139965643783117" },
    },
  }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(tip({
    ig_carousel_children_ready_count: 3,
  }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(tip({
    published_at: "2026-12-19T00:50:00Z",
  }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(tip({
    error_messages: {
      ...tip().error_messages,
      IG_Carousel_Parent_Status: "FINISHED",
    },
  }), NOW), false);
});

test("failed parent recreate scan includes publish_retry_eligible so the lean receipt write can fence it", () => {
  const source = readFileSync(new URL("./carousel-failed-parent-recreate.mjs", import.meta.url), "utf8");
  assert.match(source, /"publish_retry_eligible"/);
  const row = tip();
  const patch = carouselFailedParentRecreatePatch(row, NOW);
  const expected = leanReceiptExpectedTyped(
    "platform_outputs?airtable_record_id=eq.recdQrSqwpeSKnlFa&published_at=is.null",
    row,
    { ...patch.body, error_messages: undefined },
  );
  assert.equal(expected.publish_retry_eligible, true);
  const unscanned = { ...row };
  delete unscanned.publish_retry_eligible;
  assert.throws(
    () => leanReceiptExpectedTyped(
      "platform_outputs?airtable_record_id=eq.recdQrSqwpeSKnlFa&published_at=is.null",
      unscanned,
      { ...patch.body, error_messages: undefined },
    ),
    /missing expected publish_retry_eligible/,
  );
});

test("Meta's own ERROR reply for this exact parent outranks a raced FINISHED label", () => {
  const raced = (reply, extra = {}) => tip({
    parent_publish_attempts: "0",
    error_messages: { ...tip().error_messages, IG_Carousel_Parent_Status: "FINISHED",
      IG_Carousel_Parent_Response_JSON: JSON.stringify(reply) },
    ...extra,
  });
  const reply = { id: "18139965643783117", status: "Error: Media upload has failed with error code 2207032", status_code: "ERROR" };
  assert.equal(carouselFailedParentRecreateCandidate(raced(reply), NOW), true);
  assert.equal(carouselFailedParentRecreateCandidate(raced({ ...reply, id: "18139965643783118" }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(raced({ ...reply, status_code: "FINISHED" }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(raced(reply, { parent_publish_attempts: "1" }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(raced(reply, { parent_publish_attempts: null }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(raced(reply, { do_not_publish: true }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(raced(reply, { publish_hold_reason: "Owner hold" }), NOW), false);
});

test("a used recreate cannot occupy the bounded scan", () => {
  const source = readFileSync(new URL("./carousel-failed-parent-recreate.mjs", import.meta.url), "utf8");
  assert.match(source, /"&error_messages->" \+ FAILED_PARENT_RECREATE_RECEIPT \+ "=is\.null"/);
});
